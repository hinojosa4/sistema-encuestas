import { inspectAdminAccess } from '@/lib/auth/access';
import { serverSupabase } from '@/lib/auth/server';
import { inspectRows, marcarReenvios, MAX_ROWS, type Row, type SurveyType } from '@/lib/importPipeline';
import { savePreparedRows, databaseMessage } from '@/lib/surveyRepository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const responseHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const maximumBytes = 8 * 1024 * 1024;

export async function POST(request: Request) {
    try {
        const declaredSize = Number(request.headers.get('content-length') ?? 0);
        if (declaredSize > maximumBytes) return Response.json({ error: 'El lote supera el tamaño permitido. Divídelo y vuelve a validarlo.' }, { status: 413, headers: responseHeaders });
        const client = await serverSupabase();
        const access = await inspectAdminAccess(client);
        if (access.status !== 'admin') {
            const status = access.status === 'anonymous' ? 401 : access.status === 'forbidden' ? 403 : 503;
            return Response.json({ error: status === 401 ? 'Inicia sesión para cargar datos.' : status === 403 ? 'Esta cuenta no tiene permiso para cargar datos.' : 'No se pudo verificar el permiso de carga.' }, { status, headers: responseHeaders });
        }
        const text = await request.text();
        if (new TextEncoder().encode(text).byteLength > maximumBytes) return Response.json({ error: 'El lote supera el tamaño permitido. Divídelo y vuelve a validarlo.' }, { status: 413, headers: responseHeaders });
        let body: unknown;
        try { body = JSON.parse(text); } catch { return Response.json({ error: 'La solicitud de carga no tiene un formato válido.' }, { status: 400, headers: responseHeaders }); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'La solicitud de carga no tiene un formato válido.' }, { status: 400, headers: responseHeaders });
        const input = body as Record<string, unknown>;
        const target = input.target;
        if (target !== 'encuesta_titulados' && target !== 'encuesta_empleadores') return Response.json({ error: 'Selecciona una población válida antes de confirmar la carga.' }, { status: 400, headers: responseHeaders });
        if (!Array.isArray(input.rows) || input.rows.length === 0 || input.rows.length > MAX_ROWS) return Response.json({ error: `La carga debe contener entre 1 y ${MAX_ROWS} registros.` }, { status: 400, headers: responseHeaders });
        if (!Array.isArray(input.sourceHeaders) || input.sourceHeaders.length === 0 || input.sourceHeaders.length > 1000 || input.sourceHeaders.some(header => typeof header !== 'string' || header.length > 2000)) {
            return Response.json({ error: 'No se pudieron verificar los encabezados del archivo original. Vuelve a seleccionarlo y revisa la vista previa.' }, { status: 400, headers: responseHeaders });
        }
        if (typeof input.fileHash !== 'string' || !/^[a-f0-9]{64}$/i.test(input.fileHash) || typeof input.fileName !== 'string' || input.fileName.length > 255 || typeof input.sheetName !== 'string' || input.sheetName.length > 255) return Response.json({ error: 'Faltan datos de procedencia válidos para confirmar la carga.' }, { status: 400, headers: responseHeaders });
        // El navegador los detecta con los contactos del archivo, que no se envían al servidor.
        const reenvios = input.reenvios ?? [];
        if (!Array.isArray(reenvios) || reenvios.length >= input.rows.length || reenvios.some(fila => !Number.isInteger(fila) || fila < 2)) return Response.json({ error: 'La lista de envíos repetidos no es válida. Vuelve a seleccionar el archivo.' }, { status: 400, headers: responseHeaders });

        const records = input.rows as unknown[];
        const rawRows: Row[] = [];
        for (const record of records) {
            if (!record || typeof record !== 'object' || Array.isArray(record)) return Response.json({ error: 'El lote contiene un registro con formato inválido.' }, { status: 400, headers: responseHeaders });
            const row = record as Row;
            if (!row.raw_data || typeof row.raw_data !== 'object' || Array.isArray(row.raw_data)) return Response.json({ error: 'El lote no incluye las respuestas necesarias para validar cada registro.' }, { status: 400, headers: responseHeaders });
            const raw = { ...(row.raw_data as Row) };
            if (Number.isInteger(row.fila_origen) && Number(row.fila_origen) >= 2) raw.__rowNum__ = Number(row.fila_origen) - 1;
            rawRows.push(raw);
        }

        const validation = inspectRows(rawRows, target as SurveyType, 'meses', input.sourceHeaders as string[]);
        if (validation.errors.length) return Response.json({ error: validation.errors[0], errors: validation.errors, warnings: validation.issues.length + validation.unknownHeaders.length }, { status: 422, headers: responseHeaders });
        if (!validation.rows.length) return Response.json({ error: 'No hay respuestas válidas para guardar.' }, { status: 422, headers: responseHeaders });

        const payload = marcarReenvios(validation.rows, reenvios as number[]).map(row => ({ ...row,
            archivo_sha256: input.fileHash,
            archivo_nombre: input.fileName,
            hoja_origen: input.sheetName,
            version_instrumento: null,
            instrumento_origen: target === 'encuesta_titulados' ? 'umss-titulados-microsoft-forms' : 'umss-empleadores-google-forms',
        }));
        const result = await savePreparedRows(client, target as SurveyType, payload);
        return Response.json({ inserted: result.inserted, skipped: result.skipped, warnings: validation.issues.length + validation.unknownHeaders.length }, { headers: responseHeaders });
    } catch (error) {
        return Response.json({ error: databaseMessage(error) }, { status: 503, headers: responseHeaders });
    }
}
