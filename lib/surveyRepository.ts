import type { SupabaseClient } from '@supabase/supabase-js';
import { canonicalResponse, esReenvioAnterior, minimizeOriginalRow, sha256, sourceRecordKey, type Row, type SurveyType } from './importPipeline';
import { UserFacingError } from './userMessages';
import type { ContextoImportacionLevantamiento } from './encuestas/tipos';

const optionalLegacyColumns = new Set(['version_mapeo', 'financiamiento_posgrado_futuro']);
function missingOptionalColumn(error: unknown, candidates: Iterable<string>) {
    const issue = error as { code?: string; message?: string; details?: string };
    if (!['42703', 'PGRST204'].includes(issue?.code ?? '')) return null;
    const description = `${issue.message ?? ''} ${issue.details ?? ''}`;
    return [...candidates].find(column => optionalLegacyColumns.has(column) &&
        new RegExp(`(^|[^a-z0-9_])${column}([^a-z0-9_]|$)`, 'i').test(description)) ?? null;
}

export async function readAllRows(client: SupabaseClient, table: SurveyType, columns = '*', optionalColumns: readonly string[] = [], historicalOnly = false): Promise<Row[]> {
    let requested = columns.split(',').map(column => column.trim()).filter(Boolean);
    const optional = new Set(optionalColumns);
    for (;;) {
        const rows: Row[] = [];
        const size = 1000;
        try {
            for (let from = 0; ; from += size) {
                let query = client.from(table).select(requested.join(',')).order('id');
                if (historicalOnly) query = query.or('source_kind.is.null,source_kind.eq.excel_importado');
                const pagedQuery = query.range(from, from + size - 1);
                const { data, error } = await pagedQuery;
                if (error) throw error;
                const page = (data ?? []) as unknown as Row[];
                rows.push(...page);
                if (page.length < size) return rows;
            }
        } catch (error) {
            const missingOptional = missingOptionalColumn(error, requested.filter(column => optional.has(column)));
            if (!missingOptional) throw error;
            requested = requested.filter(column => column !== missingOptional);
        }
    }
}
/** Respuestas importadas que entran en los análisis, sin los envíos anteriores de una misma persona. */
export async function readAnalysisRows(client: SupabaseClient, table: SurveyType, columns: string, optionalColumns: readonly string[] = []) {
    const requested = columns.split(',').map(column => column.trim());
    const rows = await readAllRows(client, table, [...new Set([...requested, 'calidad_datos'])].join(','), optionalColumns, true);
    const vigentes = rows.filter(row => !esReenvioAnterior(row));
    return { rows: vigentes, reenvios: rows.length - vigentes.length };
}
async function markStoredResubmissions(client: SupabaseClient, ids: unknown[]) {
    const { data, error } = await client.rpc('marcar_reenvios_titulados', { p_ids: ids });
    if (error && ['PGRST202', '42883'].includes(error.code)) throw new UserFacingError('El archivo contiene envíos repetidos que ya están guardados sin marcar. El responsable de Supabase debe ejecutar scripts/marcar_reenvios_titulados.sql y después repetir la carga. No se guardó ningún cambio.');
    if (error) throw error;
    if (data !== ids.length) throw new UserFacingError('No se pudo confirmar la marca de los envíos repetidos. Repite la carga del mismo archivo.');
}
async function scopedSourceKey(row: Row, table: SurveyType) {
    const instrument = String(row.instrumento_origen ?? '').trim();
    const raw = row.raw_data && typeof row.raw_data === 'object' && !Array.isArray(row.raw_data) ? row.raw_data as Row : {};
    const sourceId = String(row.respuesta_origen_id ?? Object.entries(raw).find(([header]) => /^id$/i.test(header))?.[1] ?? '').trim();
    const storedHash = String(row.respuesta_origen_id_hash ?? (/^sha256:[a-f0-9]{64}$/i.test(sourceId) ? sourceId.slice(7) : '')).trim();
    const idHash = storedHash || (sourceId ? await sha256(`source-id-v1:${sourceId}`) : '');
    const key = instrument && idHash ? JSON.stringify(['envio-v3', table, instrument, idHash]) : sourceRecordKey(row, table);
    return key && row.levantamiento_id
        ? JSON.stringify(['levantamiento-origen-v1', row.levantamiento_id, row.source_kind ?? 'excel_importado', key])
        : key;
}

export async function savePreparedRows(client: SupabaseClient, table: SurveyType, payload: Row[], context?: ContextoImportacionLevantamiento) {
    const columns = 'id,raw_data,respuesta_origen_id,instrumento_origen,archivo_sha256,hoja_origen,fila_origen,calidad_datos' + (context ? ',levantamiento_id,source_kind' : '');
    const stored = await readAllRows(client, table, columns);
    const known = new Map<string, Row>();
    for (const row of stored) {
        const key = await scopedSourceKey(row, table);
        if (key) known.set(key, row);
    }
    const fresh: Row[] = [], porMarcar: unknown[] = [];
    for (const row of payload) {
        // Keep source identifiers only as a one-way hash; strip direct contact
        // fields and the full source row before persistence.
        const minimized: Row = { ...row, raw_data: minimizeOriginalRow(row.raw_data && typeof row.raw_data === 'object' ? row.raw_data as Row : {}) };
        const sourceId = String(row.respuesta_origen_id ?? '').trim();
        if (sourceId) minimized.respuesta_origen_id = /^sha256:[a-f0-9]{64}$/i.test(sourceId)
            ? sourceId.toLowerCase()
            : `sha256:${await sha256(`source-id-v1:${sourceId}`)}`;
        delete minimized.email_contacto;
        delete minimized.telefono_contacto;
        delete minimized.linkedin_url;
        delete minimized.correo_electronico;
        delete minimized.correo_microsoft;
        delete minimized.nombre_microsoft;
        if (minimized.respuestas_originales && typeof minimized.respuestas_originales === 'object') minimized.respuestas_originales = minimizeOriginalRow(minimized.respuestas_originales as Row);
        const enriched: Row = context ? {
            ...minimized,
            levantamiento_id: context.levantamientoId,
            source_kind: 'excel_importado',
            instrumento_version_id: context.instrumentoVersionId,
            instrumento_origen: `${String(row.instrumento_origen ?? table)}:levantamiento:${context.levantamientoId}`,
        } : minimized;
        const key = await scopedSourceKey(enriched, table);
        const previous = key ? known.get(key) : undefined;
        if (previous) {
            if (!previous.raw_data || !enriched.raw_data ||
                canonicalResponse(previous.raw_data as Row) !== canonicalResponse(enriched.raw_data as Row)) {
                throw new UserFacingError('Hay un envío ya registrado con información diferente. Revisa el archivo con el docente. No se reemplazó ningún dato.');
            }
            if (table === 'encuesta_titulados' && previous.id != null && esReenvioAnterior(enriched) && !esReenvioAnterior(previous)) porMarcar.push(previous.id);
            continue;
        }
        // Sin origen identificable cada fila se conserva, aunque su contenido sea igual.
        fresh.push({ ...enriched, respuesta_hash: await sha256(key ?? `sin-identificador:${crypto.randomUUID()}`) });
        if (key) known.set(key, enriched);
    }
    if (!fresh.length) {
        if (porMarcar.length) await markStoredResubmissions(client, porMarcar);
        return { inserted: 0, skipped: payload.length };
    }
    if (new TextEncoder().encode(JSON.stringify(fresh)).byteLength > 8 * 1024 * 1024) throw new UserFacingError('El archivo contiene demasiada información para guardarla de una vez. Divídelo en archivos más pequeños y vuelve a intentar.');
    if (porMarcar.length) await markStoredResubmissions(client, porMarcar);
    let writeRows = fresh;
    for (;;) {
        const { error, count } = await client.from(table).upsert(writeRows, {
            onConflict: 'respuesta_hash', ignoreDuplicates: true, count: 'exact', defaultToNull: false,
        });
        if (!error) return { inserted: count, skipped: count == null ? null : payload.length - count };
        const missingOptional = missingOptionalColumn(error, Object.keys(writeRows[0] ?? {}));
        if (!missingOptional) throw error;
        // The original answer remains in respuestas_originales/raw_data; only
        // the optional denormalized column is omitted for older table schemas.
        writeRows = writeRows.map(row => Object.fromEntries(Object.entries(row).filter(([column]) => column !== missingOptional)));
    }
}
export type ReplacementPreview = { version: string; empleadores: number; titulados: number };
export async function previewEmployerReplacement(client: SupabaseClient): Promise<ReplacementPreview> {
    const { data, error } = await client.rpc('previsualizar_reemplazo_empleadores');
    if (error) throw error;
    if (!data || typeof data.version !== 'string' || !Number.isSafeInteger(data.empleadores) || !Number.isSafeInteger(data.titulados)) throw new UserFacingError('No se pudo validar el resumen de reemplazo.');
    return data;
}
export async function replaceEmployerRows(client: SupabaseClient, payload: Row[], preview: ReplacementPreview) {
    if (!payload.length) throw new UserFacingError('No se puede reemplazar con un archivo vacío.');
    const rows = await Promise.all(payload.map(async row => {
        const key = sourceRecordKey(row, 'encuesta_empleadores');
        if (!key) throw new UserFacingError('Cada fila necesita procedencia verificable antes del reemplazo.');
        return { ...row, respuesta_hash: await sha256(key) };
    }));
    const { data, error } = await client.rpc('reemplazar_encuesta_empleadores', { p_filas: rows, p_version_esperada: preview.version });
    if (error) throw error;
    if (!data || data.inserted !== rows.length || typeof data.sin_cambios !== 'boolean' || (!data.sin_cambios && typeof data.respaldo_id !== 'string')) throw new UserFacingError('No se pudo confirmar el resultado. Revisa la base y el historial antes de repetir.');
    return data as { inserted: number; sin_cambios: boolean; respaldo_id: string | null };
}
export function databaseMessage(error: unknown): string {
    if (error instanceof UserFacingError) return error.message;
    const info = error as { code?: string; message?: string };
    if (['PGRST202', '42883'].includes(info?.code ?? '')) return 'La función solicitada no está instalada. El responsable debe aplicar scripts/reemplazo_seguro_empleadores.sql en Supabase y recargar esta página.';
    if (info?.code === '40001') return 'Los datos cambiaron desde la vista previa. Recarga y revisa el resumen antes de confirmar nuevamente.';
    if (info?.code === '23503') return 'Hay relaciones con otras tablas que impiden el reemplazo seguro. El responsable debe revisar esas relaciones. No se reemplazó ningún dato.';
    if (info?.code === '22023') return 'La operación contiene filas o una revisión inválidas. Revisa el archivo y vuelve a preparar la vista previa.';
    if (info?.code === '42703' || info?.code === 'PGRST204') return 'Faltan columnas necesarias para la carga. El responsable de Supabase debe ejecutar scripts/habilitar_carga_validada.sql. Referencia: CARGA-COLUMNAS.';
    if (info?.code === '42P10') return 'Falta el índice para evitar respuestas duplicadas. El responsable de Supabase debe ejecutar scripts/habilitar_carga_validada.sql. Referencia: CARGA-INDICE.';
    if (info?.code === 'PGRST205') return 'La tabla de encuestas no está disponible en la API. Revisa el proyecto conectado y el esquema en Supabase. Referencia: CARGA-TABLA.';
    if (info?.code === '42501') return 'Tu sesión no tiene autorización para completar esta acción. Solicita acceso a quien administra la aplicación. No se borró ningún registro.';
    if (/api key|jwt/i.test(info?.message ?? '')) return 'El sistema no pudo conectarse al almacenamiento. Si el problema continúa, comunícalo a quien administra la aplicación.';
    if (info?.code === '23505') return 'Se detectó una respuesta duplicada o una carga simultánea. Actualice la vista e intente nuevamente.';
    return 'No se pudo completar la operación. Comprueba tu conexión e inténtalo nuevamente. Los registros anteriores se conservan.';
}
