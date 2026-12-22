import * as XLSX from 'xlsx';
import { normalizarTexto } from './dataMappers';
import { graduateScales, employerScales, minimizePersonalValue, normalizeEmployerField, normalizeEmployerSector, normalizeEmployerSize, safeSpreadsheetValue, type Row } from './importPipeline';
import { fieldLabel } from './surveyFields';

export const EXCLUDED_INTERNAL_KEYS = new Set([
    'raw_data',
    'respuestas_originales',
    'codigos_ordinales',
    'selecciones_multiples',
    'calidad_datos',
    'version_mapeo',
    'fila_origen',
    'hora_inicio_original',
    'hora_finalizacion_original',
    'correo_microsoft',
    'nombre_microsoft',
    'marca_temporal_original',
    'id',
    'created_at',
    'updated_at',
    'importacion_id',
    'archivo_sha256',
    'archivo_nombre',
    'hoja_origen',
    'version_instrumento',
    'instrumento_origen',
    'email_contacto',
    'telefono_contacto',
    'linkedin_url',
    'empresa_trabajo_actual',
    'nombre_empresa',
    'nombre_empresa_normalizado',
    'correo_electronico',
    'respuesta_origen_id',
]);

const EMPLOYER_CATEGORICAL_FIELDS = new Set([
    'nombre_empresa',
    'tipo_organizacion',
    'tamano_organizacion',
    'rubro_sector',
    'ha_contratado_sistemas',
    'probabilidad_incorporacion_futura',
    'nivel_formacion_demandado',
    'medio_convocatoria',
    'cargos_desempenados',
]);

const cleanEmployerLabel = (value: unknown) => {
    const text = String(value ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    return text ? text.toLocaleUpperCase('es-BO') : null;
};

function normalizeCompanyKey(value: unknown) {
    const normalized = normalizarTexto(value);
    return normalized ? normalized.toLocaleUpperCase('es-BO') : null;
}

function reportedEmployeeCount(value: unknown): number | null {
    const text = String(value ?? '').replace(/\u00a0/g, ' ').trim();
    const match = text.match(/\b\d+(?:[.,]\d+)?\b/);
    if (!match) return null;
    const count = Number(match[0].replace(',', '.'));
    return Number.isFinite(count) && count >= 0 ? count : null;
}

function prepareEmployerExportRow(row: Row): Row {
    if (!('nombre_empresa' in row) && !('tipo_organizacion' in row) && !('tamano_organizacion' in row)) return row;
    const prepared = { ...row };
    for (const field of EMPLOYER_CATEGORICAL_FIELDS) {
        if (field in prepared && field !== 'nombre_empresa') prepared[field] = normalizeEmployerField(field, prepared[field]);
    }
    if ('nombre_empresa' in prepared) {
        prepared.nombre_empresa = cleanEmployerLabel(prepared.nombre_empresa);
        prepared.nombre_empresa_normalizado = normalizeCompanyKey(row.nombre_empresa);
    }
    if ('tamano_organizacion' in row) {
        const originalSize = row.raw_data && typeof row.raw_data === 'object' ? (row.raw_data as Row).tamano_organizacion : row.tamano_organizacion;
        prepared.tamano_organizacion = normalizeEmployerSize(row.tamano_organizacion);
        prepared.numero_empleados_reportado = reportedEmployeeCount(originalSize);
    }
    if ('rubro_sector' in row) {
        prepared.rubro_sector = cleanEmployerLabel(row.rubro_sector);
        prepared.rubro_sector_categoria = normalizeEmployerSector(row.rubro_sector);
    }
    return prepared;
}

export function cleanRowForExport(row: Row): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(prepareEmployerExportRow(row))) {
        if (EXCLUDED_INTERNAL_KEYS.has(k)) continue;
        result[k] = safeSpreadsheetValue(minimizePersonalValue(v));
    }
    const originals = row.respuestas_originales && typeof row.respuestas_originales === 'object' ? row.respuestas_originales as Row : {};
    const codes = row.codigos_ordinales && typeof row.codigos_ordinales === 'object' ? row.codigos_ordinales as Row : {};
    for (const [field, original] of Object.entries(originals)) {
        if (EXCLUDED_INTERNAL_KEYS.has(field) || /correo|telefono|linkedin|contacto/i.test(field)) continue;
        const code = codes[field] ?? row[`${field}_codigo_original`];
        if (code !== undefined) {
            result[`${field}_codigo_original`] = safeSpreadsheetValue(code);
            result[`${field}_etiqueta_original`] = safeSpreadsheetValue(minimizePersonalValue(original));
            const scale = field in graduateScales ? graduateScales[field] : employerScales.includes(field) || field === 'participacion_plan_estrategico' ? 'empleador' : 'no_identificada';
            result[`${field}_escala_origen`] = safeSpreadsheetValue(row[`${field}_escala_origen`] ?? scale);
            result[`${field}_valor_transformado`] = safeSpreadsheetValue(row[`${field}_valor_transformado`] ?? row[field]);
        }
    }
    const quality = row.calidad_datos && typeof row.calidad_datos === 'object' ? row.calidad_datos as Record<string, { estado?: unknown }> : {};
    for (const [field, status] of Object.entries(quality)) {
        if (EXCLUDED_INTERNAL_KEYS.has(field) || /correo|telefono|linkedin|contacto/i.test(field)) continue;
        result[`${field}_estado`] = safeSpreadsheetValue(status.estado ?? 'sin_clasificar');
    }
    return result;
}

export function cleanRowsToCsv(rows: Row[]): string {
    if (!rows.length) return '';
    const cleaned = rows.map(cleanRowForExport);
    const headers = [...new Set(cleaned.flatMap(row => Object.keys(row)))];
    const escapeCsv = (val: unknown) => {
        if (val === null || val === undefined) return '""';
        const s = String(val).replace(/"/g, '""');
        return `"${s}"`;
    };
    const lines = [
        headers.map(h => `"${String(safeSpreadsheetValue(exportColumnLabel(h, cleaned))).replace(/"/g, '""')}"`).join(','),
        ...cleaned.map(row => headers.map(h => escapeCsv(row[h])).join(',')),
    ];
    return '\ufeff' + lines.join('\r\n');
}

function exportColumnLabel(header: string, rows: Record<string, unknown>[]): string {
    const suffixes: Array<[string, string]> = [
        ['_codigo_original', ' (código original)'], ['_etiqueta_original', ' (etiqueta original)'],
        ['_escala_origen', ' (escala de origen)'], ['_valor_transformado', ' (valor derivado explícito)'], ['_estado', ' (estado de respuesta)'],
    ];
    for (const [suffix, label] of suffixes) if (header.endsWith(suffix)) return `${fieldLabel(header.slice(0, -suffix.length))}${label}`;
    if (header === 'rubro_sector_categoria') return 'Rubro agrupado (vista derivada)';
    if (header === 'rubro_sector') return 'Rubro original de la organización';
    if (rows.some(row => `${header}_codigo_original` in row)) return `${fieldLabel(header)} (valor derivado para análisis)`;
    return fieldLabel(header);
}

export function createCleanDatasetWorkbook(titulados: Row[], empleadores: Row[]) {
    const wb = XLSX.utils.book_new();
    const cleanTitulados = titulados.map(cleanRowForExport);
    const cleanEmpleadores = empleadores.map(cleanRowForExport);

    const wsTitulados = XLSX.utils.json_to_sheet(cleanTitulados);
    wsTitulados['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: cleanTitulados.length, c: Object.keys(cleanTitulados[0] || {}).length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, wsTitulados, 'Titulados_Limpios');

    const wsEmpleadores = XLSX.utils.json_to_sheet(cleanEmpleadores);
    wsEmpleadores['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: cleanEmpleadores.length, c: Object.keys(cleanEmpleadores[0] || {}).length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, wsEmpleadores, 'Empleadores_Limpios');

    const wsMeta = XLSX.utils.json_to_sheet([
        { Indicador: 'Dataset', Detalle: 'Encuestas Depuradas de Titulados y Empleadores (ARCUSUR - UMSS)' },
        { Indicador: 'Objetivo de Acreditación', Detalle: 'Evidencia empírica para la Guía Metodológica de Análisis de Mercado y Autoevaluación ARCUSUR' },
        { Indicador: 'Total Titulados Depurados', Detalle: titulados.length },
        { Indicador: 'Total Empleadores Depurados', Detalle: empleadores.length },
        { Indicador: 'Fase Metodológica', Detalle: 'Data Wrangling / Limpieza y Normalización ETL' },
        { Indicador: 'Protección de Privacidad', Detalle: 'Datos de contacto y metadatos técnicos de formularios excluidos' },
        { Indicador: 'Fecha de Extracción (UTC)', Detalle: new Date().toISOString() },
    ]);
    XLSX.utils.book_append_sheet(wb, wsMeta, 'Metadatos_Limpieza');

    const dictionaryRows = [
        ['Conjunto', 'Campo', 'Nombre comprensible', 'Qué representa', 'Transformación aplicada'],
        ...buildDataDictionary(cleanTitulados, 'Titulados'),
        ...buildDataDictionary(cleanEmpleadores, 'Empleadores'),
    ];
    const wsDictionary = XLSX.utils.aoa_to_sheet(dictionaryRows);
    wsDictionary['!cols'] = [{ wch: 16 }, { wch: 34 }, { wch: 38 }, { wch: 58 }, { wch: 58 }];
    wsDictionary['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: dictionaryRows.length - 1, c: 4 } }) };
    XLSX.utils.book_append_sheet(wb, wsDictionary, 'Guia_de_datos');

    return wb;
}

function buildDataDictionary(rows: Record<string, unknown>[], source: string): unknown[][] {
    const fields = [...new Set(rows.flatMap(row => Object.keys(row)))].sort();
    return fields.map(field => [
        source,
        field,
        fieldLabel(field),
        `Respuesta registrada en la encuesta de ${source.toLowerCase()}.`,
        transformationFor(field),
    ]);
}

function transformationFor(field: string): string {
    if (field.endsWith('_codigo_original')) return 'Código ordinal nativo conservado; se exporta junto a etiqueta y escala de origen.';
    if (field.endsWith('_etiqueta_original')) return 'Etiqueta fuente conservada sin sustituir el código ordinal.';
    if (field.endsWith('_escala_origen')) return 'Identifica la escala fuente; los valores derivados se separan en su propia columna.';
    if (field.endsWith('_valor_transformado')) return 'Valor calculado para análisis/presentación; no es el código original.';
    if (field.endsWith('_estado')) return 'Estado de calidad: respondida, sin_respuesta, no_aplica, no_sabe, invalida o ruta_desconocida.';
    if (field === 'rubro_sector_categoria') return 'Agrupación derivada; rubro_sector conserva la categoría original.';
    if (field === 'rubro_sector') return 'Categoría original conservada; rubro_sector_categoria contiene la agrupación derivada.';
    if (field === 'nombre_empresa' || field === 'empresa_trabajo_actual') return 'Identificador organizacional omitido de exportaciones para reducir exposición.';
    if (field === 'opinion_posgrado_fcyt' || field === 'pertinencia_laboral_carrera' || field === 'satisfaccion_global_carrera' || field === 'concordancia_formacion_requerimientos' || field === 'satisfaccion_negocio' || field === 'importancia_formacion_negocio' || /^(confianza|consistencia|consulta|conocimiento|coherencia|formacion|incorporacion|evidencia|valores|participacion|vinculos|busqueda)_/.test(field)) return 'Valor derivado para análisis/presentación; el código y la etiqueta nativos se exportan en columnas separadas.';
    if (field.endsWith('_normalizado')) return 'Se agrega una versión estandarizada para facilitar agrupaciones y búsquedas.';
    if (field.endsWith('_categoria')) return 'Se agrupa en una categoría común para resumir respuestas equivalentes.';
    if (field === 'numero_empleados_reportado') return 'Se extrae el número cuando estaba incluido dentro del texto original.';
    if (field.includes('anios_') || field.includes('tiempo_') || field.includes('remuneracion')) return 'Se conserva como valor numérico cuando la respuesta permite interpretarlo.';
    return 'Se conserva la respuesta útil y se excluyen identificadores internos y datos de contacto.';
}

export function triggerDownload(content: BlobPart, mime: string, filename: string) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

