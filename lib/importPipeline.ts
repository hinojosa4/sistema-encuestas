import { codigoOrdinal, mapearFilaEmpleador, mapearFilaTitulado, normalizarTexto, parseLikertValue, type Escala } from './dataMappers';
import { graduateFieldLabels, employerFieldLabels, fieldLabel } from './surveyFields';
import { UserFacingError } from './userMessages';

export type SurveyType = 'encuesta_titulados' | 'encuesta_empleadores';
export type Row = Record<string, unknown>;
export type UnitPolicy = 'sin_definir' | 'meses' | 'anios';
export type Quality = { estado: string; detalle?: string };
export type PreparedRow = Row & { raw_data: Row; respuestas_originales: Row; calidad_datos: Record<string, Quality> };
export type Issue = { fila: number; campo: string; tipo: 'advertencia'; mensaje: string; recomendacion: string };
export const MAX_ROWS = 10000;
export const MAPPING_VERSION = 10;

export const employerScales = [
    'confianza_carrera_formadora', 'consistencia_titulo_competencias', 'consulta_regular_opinion',
    'conocimiento_perfil_egreso', 'coherencia_perfil_desempeno', 'formacion_desempeno_destacado',
    'incorporacion_necesidades_practicas', 'evidencia_competencias_laborales', 'valores_etica_responsabilidad',
    'participacion_evaluacion_desempeno', 'vinculos_oportunidades_laborales', 'participacion_vinculacion_entorno',
    'participacion_difusion_pasantias', 'participacion_intercambio_conocimiento', 'consulta_retroalimentacion_plan',
    'consulta_pertinencia_formacion', 'busqueda_talento_umss', 'consulta_procesos_autoevaluacion',
];
export const graduateScales: Record<string, Escala> = {
    opinion_posgrado_fcyt: 'acuerdo', pertinencia_laboral_carrera: 'acuerdo',
    satisfaccion_global_carrera: 'acuerdo', concordancia_formacion_requerimientos: 'acuerdo',
    satisfaccion_negocio: 'satisfaccion', importancia_formacion_negocio: 'importancia',
};
const multiFields = ['aspectos_utilidad', 'aspectos_mejora', 'asignaturas_ventaja_competitiva', 'asignaturas_menos_utiles', 'cargos_desempenados', 'area_empresa_trabajo'];
const yesNoFields = ['ha_realizado_posgrado', 'interes_futuro_posgrado', 'ha_trabajado_antes', 'es_primer_empleo', 'interes_red_contactos', 'ha_contratado_sistemas'];
export const empty = (value: unknown) => value === null || value === undefined || String(value).trim() === '';
export const cleanString = (value: unknown) => String(value ?? '').normalize('NFC').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

const employerCategoricalFields = new Set([
    'nombre_empresa', 'tipo_organizacion', 'tamano_organizacion', 'rubro_sector',
    'ha_contratado_sistemas', 'probabilidad_incorporacion_futura', 'nivel_formacion_demandado',
    'medio_convocatoria', 'cargos_desempenados',
]);

const graduateCategoricalFields = new Set([
    'edad', 'genero', 'ha_realizado_posgrado', 'nivel_posgrado_cursado',
    'institucion_posgrado_cursado', 'financiamiento_posgrado_cursado', 'financiamiento_posgrado_futuro', 'interes_futuro_posgrado',
    'area_interes_posgrado', 'institucion_optaria_posgrado', 'empresa_trabajo_actual',
    'rubro_empresa_trabajo', 'sector_empresa_trabajo', 'departamento_trabajo', 'area_empresa_trabajo',
    'cargo_actual', 'antiguedad_trabajo_actual', 'medio_obtencion_trabajo', 'remuneracion_mensual',
    'origen_emprendimiento', 'tipo_entregable_negocio', 'financiamiento_negocio', 'es_primer_empleo',
    'ha_trabajado_antes', 'cantidad_empleos_desempenados', 'interes_red_contactos',
]);

function isPlaceholder(value: unknown) {
    return ['-', '.', 'n a', 'na', 'ninguno', 'ninguna', 'prefiero no responder'].includes(normalizarTexto(value));
}

export function normalizeGraduateField(field: string, value: unknown): unknown {
    if (empty(value) || isPlaceholder(value)) return null;
    if (!graduateCategoricalFields.has(field)) return typeof value === 'string' ? cleanString(value) : value;
    const cleaned = cleanString(value);
    if (field === 'origen_emprendimiento') {
        const normalized = normalizarTexto(cleaned);
        if (['spin off', 'spinoff'].includes(normalized)) return 'SPIN-OFF';
        if (['startup', 'start up'].includes(normalized)) return 'STARTUP';
    }
    if (field === 'financiamiento_posgrado_futuro') {
        const normalized = normalizarTexto(cleaned);
        const known: Record<string, string> = {
            'recursos propios': 'RECURSOS PROPIOS', 'beca': 'BECAS', 'becas': 'BECAS',
            'prestamo educativo': 'PRÉSTAMOS EDUCATIVOS', 'prestamos educativos': 'PRÉSTAMOS EDUCATIVOS',
            'credito educativo': 'PRÉSTAMOS EDUCATIVOS', 'apoyo empresarial': 'APOYO EMPRESARIAL',
            'otro': 'OTROS', 'otros': 'OTROS',
        };
        return known[normalized] ?? cleaned;
    }
    return cleaned.toLocaleUpperCase('es-BO');
}

export function normalizeEmployerSize(value: unknown): string | null {
    const normalized = normalizarTexto(value);
    if (!normalized) return null;
    if (normalized.includes('micro')) return 'MICRO';
    if (normalized.includes('pequ') || normalized.includes('small')) return 'PEQUEÑA';
    if (normalized.includes('median')) return 'MEDIANA';
    if (normalized.includes('grand') || normalized.includes('large')) return 'GRANDE';
    return 'NO CLASIFICABLE';
}

export function normalizeEmployerSector(value: unknown): string | null {
    const normalized = normalizarTexto(value);
    if (!normalized) return null;
    if (/analisis de datos|inteligencia de negocios|business intelligence/.test(normalized)) return 'ANÁLISIS DE DATOS';
    if (normalized === 'otros' || normalized === 'otro') return 'OTROS';
    if (/telecom|internet|telefon/.test(normalized)) return 'TELECOMUNICACIONES';
    if (/software|tecnolog|sistemas|informat|comput|digital|startup|start up|emprendimiento/.test(normalized)) return 'TECNOLOGÍA';
    if (/banc|financ|seguro|cooperativ/.test(normalized)) return 'FINANZAS Y SEGUROS';
    if (/public|gobierno|municip|estatal/.test(normalized)) return 'SECTOR PÚBLICO';
    if (/educ|univers|coleg/.test(normalized)) return 'EDUCACIÓN';
    if (/salud|hospital|clinica|medic/.test(normalized)) return 'SALUD';
    if (/comerc|venta|retail|distrib/.test(normalized)) return 'COMERCIO';
    if (/industr|manufact|fabrica|produccion/.test(normalized)) return 'INDUSTRIA';
    if (/ong|fundacion|asociacion|sin fines/.test(normalized)) return 'ORGANIZACIÓN SOCIAL';
    return null;
}

export function normalizeEmployerField(field: string, value: unknown): unknown {
    if (empty(value)) return null;
    if (field === 'tamano_organizacion') return normalizeEmployerSize(value);
    // Keep the source category in the canonical field. Grouping is a separate
    // derived value so the original 15 employer rubros remain recoverable.
    if (field === 'rubro_sector') return cleanString(value).toLocaleUpperCase('es-BO');
    if (employerCategoricalFields.has(field)) return cleanString(value).toLocaleUpperCase('es-BO');
    return typeof value === 'string' ? cleanString(value) : value;
}

export const isPersonalHeader = (header: string) => {
    const normalized = normalizarTexto(header);
    // Match contact-field names, not any question that happens to mention an
    // institution's "Dirección" (e.g. the original postgraduate opinion item).
    return /^(?:correo(?: electronico)?|email(?: address)?|e mail|telefono(?: celular| de contacto)?|numero (?:telefonico|de telefono|de celular)|celular|linkedin(?: url| perfil)?|perfil de linkedin|direccion(?: de contacto)?|domicilio)(?: |$)/.test(normalized) ||
        /^(?:puntos|comentarios)\s*:/.test(header.trim().toLocaleLowerCase('es-BO')) ||
        /^(nombre de la empresa(?: u organizacion)?|nombre empresa|empresa trabajo actual)(?:\b|$)/.test(normalized) ||
        /^(id|nombre|nombres|apellido|apellidos|marca temporal|hora de inicio|hora de finalizacion|rownum)$/.test(normalized) ||
        /^(puntos|comentarios|total de puntos)( |$)/.test(normalized);
};

export function minimizeOriginalRow(raw: Row): Row {
    return Object.fromEntries(Object.entries(raw).filter(([header]) => !isPersonalHeader(header)).map(([header, value]) => [header, minimizePersonalValue(value)]));
}

export function minimizePersonalValue(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    return value
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[contacto omitido]')
        .replace(/https?:\/\/\S*(?:linkedin|lnkd)\S*/gi, '[perfil omitido]')
        .replace(/(?<!\d)(?:\+?\d[\d\s().-]{7,}\d)(?!\d)/g, '[teléfono omitido]');
}

const directPrivateFields = new Set([
    'email_contacto', 'telefono_contacto', 'linkedin_url', 'correo_electronico',
    'correo_microsoft', 'nombre_microsoft', 'marca_temporal_original', 'empresa_trabajo_actual', 'nombre_empresa',
]);

export function parseDuration(value: unknown, kind: 'experiencia' | 'desempleo', policy: UnitPolicy = 'meses') {
    // Keep the legacy parameter for API compatibility; unitless values now
    // follow the fixed field-specific convention (years for experience,
    // months for accumulated unemployment).
    void policy;
    const originalText = cleanString(value).replace(',', '.');
    const text = normalizarTexto(originalText);
    if (empty(value)) return { valor: null, estado: 'sin_respuesta' };
    if (text === 'no sabe' || text === 'no aplica') return { valor: null, estado: text === 'no sabe' ? 'no_sabe' : 'no_aplica' };
    if (kind === 'desempleo' && ['nada', 'ninguna', 'ninguno', 'ninguno siempre estuve con trabajo'].includes(text)) return { valor: 0, estado: 'respondida' };
    if (kind === 'desempleo' && text === 'medio ano') return { valor: 6, estado: 'respondida' };
    // Accept the unambiguous spelled-out response found in the survey export.
    if (/^dos(?:\s|$)/i.test(cleanString(value))) {
        const suffix = text.replace(/^dos\s*/, '');
        const unit: UnitPolicy = suffix.startsWith('mes') ? 'meses' : suffix.startsWith('ano') ? 'anios' : kind === 'experiencia' ? 'anios' : 'meses';
        const result = kind === 'experiencia' ? (unit === 'meses' ? 2 / 12 : 2) : (unit === 'anios' ? 24 : 2);
        return { valor: Number(result.toFixed(4)), estado: 'respondida' };
    }
    // In the unemployment question, bare numbers are months by the documented
    // Activity III convention. A prose prefix and an explanatory suffix are
    // accepted only when a numeric duration and explicit unit remain clear.
    const parseText = kind === 'desempleo' ? originalText.replace(/^unos?\s+/i, '') : originalText;
    const explicitDuration = parseText.match(/^(\d+(?:[.,]\d+)?\s*(?:mes(?:es)?|años?|anios?))\s*[-–—]\s*.+$/i);
    const durationText = explicitDuration?.[1] ?? parseText;
    const match = durationText.match(/^(\d+(?:[.,]\d+)?|dos)\s*(años?|anios?|mes(?:es)?)?$/i);
    if (!match) return { valor: null, estado: 'invalida', detalle: empty(value) ? 'Celda vacía.' : `Valor no interpretable: ${cleanString(value)}.` };
    const n = match[1] === 'dos' ? 2 : Number(match[1].replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return { valor: null, estado: 'invalida', detalle: `Duración no válida: ${cleanString(value)}.` };
    const unit = match[2] ? (match[2].toLowerCase().startsWith('mes') ? 'meses' : 'anios') : kind === 'experiencia' ? 'anios' : 'meses';
    if (n === 0) return { valor: 0, estado: 'respondida' };
    const result = kind === 'experiencia' ? (unit === 'meses' ? n / 12 : n) : (unit === 'anios' ? n * 12 : n);
    if (kind === 'experiencia' && result > 100) return { valor: null, estado: 'invalida', detalle: 'Experiencia fuera del rango de revisión (0–100 años).' };
    return { valor: Number(result.toFixed(4)), estado: 'respondida' };
}

export function normalizarSituacion(value: unknown): string | null {
    const s = normalizarTexto(value);
    if (!s) return null;
    if (s.includes('no trabajo') || s.includes('desempleado')) return 'Desempleado / En Búsqueda';
    if (s.includes('emprendimiento')) return 'Emprendimiento Propio';
    if (s.includes('trabajando') || s === 'empleado en organizacion') return 'Empleado en Organización';
    return null;
}
export function normalizarSector(value: unknown): string | null {
    const s = normalizarTexto(value);
    if (s.includes('public') && s.includes('privad')) return 'Mixto';
    if (s.includes('public')) return 'Sector Público';
    if (s.includes('privad')) return 'Sector Privado';
    if (s === 'mixto') return 'Mixto';
    return null;
}

export const employmentIntervals = ['Ya trabajaba antes de titularse', 'Menos de 1 mes', 'Entre 1 - 4 meses', 'Entre 4 - 8 meses', 'Entre 8 - 12 meses', 'Más de 12 meses'];
export function normalizarPlazo(value: unknown): string | null {
    const n = normalizarTexto(value);
    return employmentIntervals.find(label => normalizarTexto(label) === n) ?? null;
}

// Comas dentro de los parentesis de una opcion de Google Forms no son separadores.
export function splitSelections(value: unknown): string[] {
    if (Array.isArray(value)) return [...new Set(value.map(cleanString).filter(Boolean))];
    const text = cleanString(value);
    if (text.startsWith('[') && text.endsWith(']')) {
        try {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) return [...new Set(parsed.map(cleanString).filter(Boolean))];
        } catch { /* El formulario puede traer texto parecido a JSON. */ }
    }
    let depth = 0, current = '';
    const result: string[] = [];
    for (const char of text) {
        if (char === '(') depth++;
        if (char === ')') depth = Math.max(0, depth - 1);
        if (char === ';' || (char === ',' && depth === 0 && !text.includes(';'))) {
            if (current.trim()) result.push(current.trim());
            current = '';
        } else current += char;
    }
    if (current.trim()) result.push(current.trim());
    return [...new Set(result)];
}

export function isAuxiliary(header: string) {
    return /^(puntos|comentarios|hora de|total de puntos)\b/.test(normalizarTexto(header)) ||
        ['id', 'nombre', 'correo electronico', 'marca temporal'].includes(normalizarTexto(header));
}

function map(row: Row, type: SurveyType) {
    return type === 'encuesta_titulados' ? mapearFilaTitulado(row) : mapearFilaEmpleador(row);
}
const headerCache: Record<SurveyType, Map<string, string | undefined>> = {
    encuesta_titulados: new Map(), encuesta_empleadores: new Map(),
};
function mappedField(header: string, type: SurveyType) {
    const cache = headerCache[type];
    if (!cache.has(header)) cache.set(header, Object.keys(map({ [header]: '' }, type)).find(k => k !== 'raw_data'));
    return cache.get(header);
}

export function prepareRow(raw: Row, type: SurveyType, unit: UnitPolicy = 'meses'): PreparedRow {
    const row: Row = { raw_data: raw };
    const originals: Row = {};
    const quality: Record<string, Quality> = {};
    const ordinals: Row = {};
    const selections: Row = {};
    for (const [header, value] of Object.entries(raw)) {
        const field = mappedField(header, type);
        if (field) { originals[field] = value; row[field] = value; }
    }
    const scales = type === 'encuesta_empleadores'
        ? Object.fromEntries([...employerScales, 'participacion_plan_estrategico'].map(field => [field, 'empleador' as Escala])) : graduateScales;
    for (const [field, value] of Object.entries(row)) {
        if (field === 'raw_data') continue;
        const original = originals[field] ?? value;
        row[field] = type === 'encuesta_empleadores'
            ? normalizeEmployerField(field, value)
            : empty(value) ? null : typeof value === 'string' ? cleanString(value) : value;
        quality[field] = { estado: empty(original) ? 'sin_respuesta' : 'respondida' };
        if (field in scales) {
            row[field] = parseLikertValue(original, scales[field]);
            const code = codigoOrdinal(original, scales[field]);
            ordinals[field] = code;
            quality[field] = { estado: empty(original) ? 'sin_respuesta' : normalizarTexto(original) === 'no sabe' ? 'no_sabe' : row[field] === null ? 'invalida' : 'respondida' };
        }
        if (multiFields.includes(field)) {
            selections[field] = splitSelections(original).map(selection => type === 'encuesta_empleadores'
                ? cleanString(selection).toLocaleUpperCase('es-BO')
                : field === 'area_empresa_trabajo' ? cleanString(selection).toLocaleUpperCase('es-BO') : selection);
            row[field] = (selections[field] as string[]).join('; ') || null;
        }
        if (yesNoFields.includes(field) && !empty(original)) {
            const v = normalizarTexto(original);
            row[field] = v === 'si' || v === 'no' ? v.toUpperCase() : null;
            if (row[field] === null) quality[field] = { estado: 'invalida', detalle: 'Se esperaba Sí o No.' };
        }
        if (/^(otra_|otro_)/.test(field) && ['na', 'n a', 'ninguno', 'ninguna', 'nada', 'no', ''].includes(normalizarTexto(original)) && !empty(original)) {
            row[field] = null;
            quality[field] = { estado: 'invalida', detalle: 'Texto de relleno; el original se conserva.' };
        }
        if (['no sabe', 'no aplica'].includes(normalizarTexto(original))) {
            row[field] = null;
            quality[field] = { estado: normalizarTexto(original) === 'no sabe' ? 'no_sabe' : 'no_aplica' };
        }
    }
    if (type === 'encuesta_titulados') {
        for (const [field, normalize] of [['situacion_laboral_actual', normalizarSituacion], ['sector_empresa_trabajo', normalizarSector], ['tiempo_conseguir_primer_empleo', normalizarPlazo]] as const) {
            row[field] = normalize(originals[field]);
            quality[field] = { estado: empty(originals[field]) ? 'sin_respuesta' : row[field] === null ? 'invalida' : 'respondida' };
        }
        for (const [field, kind, normalized] of [
            ['anios_vida_profesional', 'experiencia', 'anios_vida_profesional_normalizados'],
            ['tiempo_desempleado', 'desempleo', 'tiempo_desempleado_meses'],
        ] as const) {
            const result = parseDuration(originals[field], kind, unit);
            row[`${field}_original`] = empty(originals[field]) ? null : String(originals[field]);
            row[normalized] = result.valor;
            row[field] = result.valor; // Desempleo nuevo siempre en meses; los registros anteriores no se reinterpretan.
            const bareNumber = /^\d+(?:[.,]\d+)?$/.test(cleanString(originals[field]));
            quality[field] = { estado: result.estado, detalle: result.detalle ?? (kind === 'desempleo' && bareNumber
                ? 'Convencion metodologica aplicada a numeros sin unidad: meses.'
                : undefined) };
        }
        // Ausencias justificadas por saltos conocidos. Nunca borrar respuestas historicas.
        const notApplicable = (fields: string[]) => fields.forEach(field => {
            if (empty(originals[field])) quality[field] = { estado: 'no_aplica' };
            else quality[field] = { estado: 'ruta_desconocida', detalle: 'Respuesta fuera de la ruta actual; se conserva por posibles cambios históricos.' };
        });
        if (row.ha_realizado_posgrado === 'NO') notApplicable(['nivel_posgrado_cursado', 'institucion_posgrado_cursado', 'financiamiento_posgrado_cursado', 'nombre_programa_cursado']);
        if (row.interes_futuro_posgrado === 'NO') notApplicable(['area_interes_posgrado', 'institucion_optaria_posgrado']);
        const work = ['empresa_trabajo_actual', 'rubro_empresa_trabajo', 'otro_rubro_trabajo', 'sector_empresa_trabajo', 'departamento_trabajo', 'area_empresa_trabajo', 'otra_area_trabajo', 'cargo_actual', 'otro_cargo_actual', 'pertinencia_laboral_carrera', 'antiguedad_trabajo_actual', 'medio_obtencion_trabajo', 'remuneracion_mensual'];
        const business = ['origen_emprendimiento', 'tipo_entregable_negocio', 'financiamiento_negocio', 'satisfaccion_negocio', 'importancia_formacion_negocio'];
        if (row.situacion_laboral_actual && row.situacion_laboral_actual !== 'Empleado en Organización') notApplicable(work);
        if (row.situacion_laboral_actual && row.situacion_laboral_actual !== 'Emprendimiento Propio') notApplicable(business);
        if (row.situacion_laboral_actual && row.situacion_laboral_actual !== 'Desempleado / En Búsqueda') notApplicable(['razon_desempleo', 'ha_trabajado_antes']);
        if (row.situacion_laboral_actual === 'Desempleado / En Búsqueda' && row.ha_trabajado_antes === 'NO') notApplicable(['tiempo_conseguir_primer_empleo', 'cantidad_empleos_desempenados']);
        if (['Empleado en Organización', 'Emprendimiento Propio'].includes(String(row.situacion_laboral_actual)) || row.ha_trabajado_antes === 'SI') {
            for (const field of ['tiempo_conseguir_primer_empleo', 'cantidad_empleos_desempenados']) {
                if (empty(originals[field])) quality[field] = { estado: 'ruta_desconocida', detalle: 'Falta una respuesta prevista por la ruta actual; puede corresponder a otra versión del formulario.' };
            }
        }
        if (row.interes_red_contactos === 'NO') notApplicable(['email_contacto', 'telefono_contacto', 'linkedin_url']);
        const source = Object.entries(raw).find(([h]) => normalizarTexto(h) === 'id');
        row.respuesta_origen_id = source && !empty(source[1]) ? String(source[1]) : null;
        for (const [header, value] of Object.entries(raw)) {
            const n = normalizarTexto(header);
            if (n === 'hora de inicio') row.hora_inicio_original = String(value);
            if (n === 'hora de finalizacion') row.hora_finalizacion_original = String(value);
            if (n === 'correo electronico') row.correo_microsoft = cleanString(value);
            if (n === 'nombre') row.nombre_microsoft = cleanString(value);
            if (['ano de egreso', 'anio de egreso', 'anio egreso', 'ano egreso', 'anio_egreso', 'ano_egreso'].includes(n)) {
                const year = Number(value);
                row.anio_egreso = Number.isInteger(year) && year >= 1900 && year <= new Date().getFullYear() ? year : null;
                quality.anio_egreso = { estado: empty(value) ? 'sin_respuesta' : row.anio_egreso === null ? 'invalida' : 'respondida' };
            }
        }
        for (const field of graduateCategoricalFields) {
            if (field in row && !['situacion_laboral_actual', 'sector_empresa_trabajo', 'tiempo_conseguir_primer_empleo'].includes(field)) {
                row[field] = normalizeGraduateField(field, row[field]);
            }
        }
    } else {
        const temporal = Object.entries(raw).find(([h]) => normalizarTexto(h) === 'marca temporal');
        row.marca_temporal_original = temporal ? String(temporal[1]) : null;
    }
    if (type === 'encuesta_empleadores') {
        if (!empty(row.rubro_sector)) {
            if (normalizeEmployerSector(row.rubro_sector) === null) quality.rubro_sector = { estado: 'invalida', detalle: 'Rubro original conservado, pero no hay una categoría agrupada verificable.' };
        }
        if (!empty(originals.tamano_organizacion) && row.tamano_organizacion === 'NO CLASIFICABLE') quality.tamano_organizacion = { estado: 'invalida', detalle: 'Tamaño de organización no reconocido; se conserva la respuesta original.' };
    }
    for (const field of directPrivateFields) {
        delete row[field];
        delete originals[field];
        delete quality[field];
    }
    for (const [field, value] of Object.entries(row)) if (typeof value === 'string') row[field] = minimizePersonalValue(value);
    return { ...row, raw_data: minimizeOriginalRow(raw), respuestas_originales: minimizeOriginalRow(originals), codigos_ordinales: ordinals,
        selecciones_multiples: selections, calidad_datos: quality, version_mapeo: MAPPING_VERSION };
}

export function inspectHeaders(headers: string[], type: SurveyType) {
    const detected = new Set(headers.map(h => mappedField(h, type)).filter(Boolean));
    const expected = Object.keys(type === 'encuesta_titulados' ? graduateFieldLabels : employerFieldLabels)
        .filter(field => !['financiamiento_posgrado_futuro', 'participacion_plan_estrategico', 'email_contacto', 'telefono_contacto', 'linkedin_url', 'correo_electronico'].includes(field));
    const missing = expected.filter(field => !detected.has(field));
    const errors = missing.length ? [`El archivo está incompleto para la encuesta seleccionada. Faltan ${missing.length} columnas: ${missing.slice(0, 6).map(fieldLabel).join(', ')}${missing.length > 6 ? ' y otras más' : ''}. Usa la exportación completa del docente o comprueba el tipo de encuesta seleccionado.`] : [];
    const unknownHeaders = headers.filter(h => !isAuxiliary(h) && !/^(nombre|correo electronico|hora de|ano de egreso|anio de egreso|anio egreso)/.test(normalizarTexto(h)) && !mappedField(h, type));
    const destinations = new Set<string>();
    for (const header of headers) {
        const field = mappedField(header, type);
        if (field && destinations.has(field)) errors.push(`Hay dos columnas para «${fieldLabel(field)}». Revisa sus títulos para saber cuál corresponde a cada pregunta.`);
        if (field) destinations.add(field);
    }
    return { errors, missing, unknownHeaders, expected: expected.length, recognized: expected.filter(f => detected.has(f)).length };
}

export function inspectRows(rows: Row[], type: SurveyType, unit: UnitPolicy = 'meses', sourceHeaders?: string[]) {
    if (rows.length > MAX_ROWS) throw new UserFacingError(`Este archivo tiene demasiadas respuestas. Usa archivos con hasta ${MAX_ROWS} respuestas.`);
    const headerReview = inspectHeaders(sourceHeaders ?? Object.keys(rows[0] ?? {}), type);
    const errors = [...headerReview.errors];
    const required = type === 'encuesta_titulados'
        ? ['anios_vida_profesional', 'situacion_laboral_actual', 'sector_empresa_trabajo']
        : ['nombre_empresa', 'tipo_organizacion', 'confianza_carrera_formadora'];
    const prepared: PreparedRow[] = [], issues: Issue[] = [];
    let emptyRows = 0, duplicates = 0, exactDuplicates = 0;
    const signatures = new Set<string>();
    const organizations = new Map<string, number>();
    const sourceIds = new Map<string, string>();
    rows.forEach((raw, index) => {
        const hasAnswers = Object.entries(raw).some(([header, value]) => {
            const field = mappedField(header, type);
            return field && field !== 'correo_electronico' && !empty(value);
        });
        if (!hasAnswers) { emptyRows++; return; }
        const signature = canonicalResponse(raw);
        const row = prepareRow(raw, type, unit);
        if (signatures.has(signature)) exactDuplicates++;
        signatures.add(signature);
        const organizationHeader = type === 'encuesta_empleadores' ? Object.keys(raw).find(header => mappedField(header, type) === 'nombre_empresa') : undefined;
        const organization = normalizarTexto(organizationHeader ? raw[organizationHeader] : '');
        if (organization) organizations.set(organization, (organizations.get(organization) ?? 0) + 1);
        const sourceRow = typeof raw.__rowNum__ === 'number' ? raw.__rowNum__ + 1 : index + 2;
        row.fila_origen = sourceRow;
        if (!empty(row.respuesta_origen_id)) {
            const id = String(row.respuesta_origen_id);
            if (sourceIds.get(id) === signature) { duplicates++; return; }
            if (sourceIds.has(id)) errors.push(`Un identificador de origen aparece con respuestas diferentes (fila ${sourceRow}). Revisa si corresponde a una reimportación o a una corrección autorizada.`);
            sourceIds.set(id, signature);
        }
        prepared.push(row);
        for (const [field, status] of Object.entries(row.calidad_datos)) {
            if (['invalida', 'ruta_desconocida'].includes(status.estado) ||
                (status.estado === 'sin_respuesta' && required.includes(field))) {
                issues.push({ fila: sourceRow, campo: field, tipo: 'advertencia', mensaje: status.detalle ??
                    (status.estado === 'sin_respuesta' ? 'Falta una respuesta para esta pregunta.' :
                        status.estado === 'ruta_desconocida' ? 'Esta respuesta necesita revisión porque el cuestionario pudo cambiar.' :
                            'No se pudo interpretar esta respuesta; el valor original se conserva.'),
                    recomendacion: status.estado === 'sin_respuesta' ? 'Confirmar si la pregunta era aplicable; no completar con cero.' :
                        status.estado === 'ruta_desconocida' ? 'Comparar con el instrumento y revisar la ruta condicional.' :
                            'Comprobar la etiqueta o unidad en la fuente; no sustituir el valor automáticamente.' });
            }
        }
    });
    if (!prepared.length && (!rows.length || !errors.length)) {
        errors.length = 0;
        errors.push('La hoja seleccionada no tiene respuestas. Elige otra hoja o carga un archivo que contenga respuestas debajo de los títulos.');
    }
    return { rows: prepared, issues, errors, unknownHeaders: headerReview.unknownHeaders, emptyRows, duplicates,
        exactDuplicates, repeatedOrganizations: [...organizations.values()].filter(n => n > 1).length,
        expectedFields: headerReview.expected, recognizedFields: headerReview.recognized };
}

/** Clave de calidad_datos que marca un envío anterior de la misma persona. */
export const CLAVE_REENVIO = 'envio_repetido';
export const esReenvioAnterior = (row: Row) => Boolean(row.calidad_datos && typeof row.calidad_datos === 'object' && CLAVE_REENVIO in row.calidad_datos);
export function marcarReenvios(rows: PreparedRow[], filas: readonly number[]): PreparedRow[] {
    const anteriores = new Set(filas);
    return rows.map(row => anteriores.has(Number(row.fila_origen)) ? { ...row, calidad_datos: { ...row.calidad_datos,
        [CLAVE_REENVIO]: { estado: 'reenvio_anterior', detalle: 'La misma persona envió después otra respuesta (coinciden correo y teléfono). Se conserva sin usarla en los análisis.' } } } : row);
}

/**
 * Filas de origen de los envíos sustituidos por otro más reciente de la misma persona.
 * Solo se reconoce a una persona si coinciden a la vez un correo y un teléfono válidos.
 * Debe ejecutarse sobre el archivo original, en el navegador: los contactos no se envían ni se guardan.
 */
export function detectarReenvios(rows: Row[], type: SurveyType): number[] {
    const buscar = (row: Row, campo: string) => Object.entries(row).find(([header]) => !isAuxiliary(header) && mappedField(header, type) === campo)?.[1];
    const numero = (row: Row, nombre: string) => {
        const value = Object.entries(row).find(([header]) => normalizarTexto(header) === nombre)?.[1];
        return empty(value) ? NaN : value instanceof Date ? value.getTime() : Number(value);
    };
    const personas = new Map<string, { fila: number; fin: number; id: number }[]>();
    rows.forEach((row, index) => {
        const correo = cleanString(buscar(row, 'email_contacto')).toLowerCase();
        const telefono = cleanString(buscar(row, 'telefono_contacto')).replace(/\D/g, '').replace(/^(?:00)?591(?=\d{8}$)/, '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || !/^\d{7,15}$/.test(telefono)) return;
        const clave = `${correo}|${telefono}`, envios = personas.get(clave) ?? [];
        envios.push({ fila: typeof row.__rowNum__ === 'number' ? row.__rowNum__ + 1 : index + 2, fin: numero(row, 'hora de finalizacion'), id: numero(row, 'id') });
        personas.set(clave, envios);
    });
    // Sin una hora comparable decide el identificador de Forms, que es creciente; por último, el orden del archivo.
    return [...personas.values()].flatMap(envios => {
        const criterio = (['fin', 'id'] as const).find(k => envios.every(e => Number.isFinite(e[k])));
        return envios.sort((a, b) => (criterio ? a[criterio] - b[criterio] : 0) || a.fila - b.fila).slice(0, -1).map(e => e.fila);
    }).sort((a, b) => a - b);
}

export async function sha256(text: string | ArrayBuffer) {
    if (!globalThis.crypto?.subtle) throw new Error('La carga requiere HTTPS o acceso desde localhost para identificar los archivos de forma segura.');
    const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
export function canonicalResponse(raw: Row) {
    const entries = Object.entries(raw).filter(([h]) => {
        const header = normalizarTexto(h);
        return !/^(puntos|comentarios|total de puntos)\b/.test(header) &&
            !header.includes('marca temporal') && !isPersonalHeader(h);
    })
        .map(([h, v]) => [cleanString(h), typeof v === 'object' && v !== null ? JSON.stringify(v) : cleanString(v)] as const)
        .sort(([a], [b]) => a.localeCompare(b, 'es'));
    return JSON.stringify(entries);
}
export const responseHash = (raw: Row) => sha256(canonicalResponse(raw));

// Identifica un envio o su posicion en un archivo, nunca una persona ni sus respuestas.
export function sourceRecordKey(row: Row, type: SurveyType): string | null {
    const instrument = cleanString(row.instrumento_origen);
    const raw = row.raw_data && typeof row.raw_data === 'object' && !Array.isArray(row.raw_data) ? row.raw_data as Row : {};
    const id = cleanString(row.respuesta_origen_id ?? (type === 'encuesta_titulados'
        ? Object.entries(raw).find(([header]) => normalizarTexto(header) === 'id')?.[1]
        : Object.entries(raw).find(([header]) => normalizarTexto(header).includes('correo electronico'))?.[1]));
    if (instrument && id) return JSON.stringify(['envio-v2', type, instrument, id]);
    if (typeof row.archivo_sha256 === 'string' && /^[a-f0-9]{64}$/.test(row.archivo_sha256) &&
        !empty(row.hoja_origen) && Number.isInteger(row.fila_origen) && Number(row.fila_origen) >= 2) {
        return JSON.stringify(['archivo-fila-v2', type, row.archivo_sha256, row.hoja_origen, row.fila_origen]);
    }
    return null;
}

export function normalizeStored(row: Row, type: SurveyType): Row {
    const originals = row.respuestas_originales && typeof row.respuestas_originales === 'object' && !Array.isArray(row.respuestas_originales)
        ? row.respuestas_originales as Row : null;
    if (originals) {
        const recovered = prepareRow(originals, type);
        const knownFields = type === 'encuesta_titulados' ? Object.keys(graduateFieldLabels) : Object.keys(employerFieldLabels);
        for (const field of knownFields) if (!(field in row) && field in recovered) row[field] = recovered[field];
    }
    if (row.version_mapeo === MAPPING_VERSION) return row;
    if (row.raw_data && typeof row.raw_data === 'object' && !Array.isArray(row.raw_data)) {
        // Historical unit selections cannot override the audited Activity III
        // convention: bare unemployment numbers are months.
        const prepared = prepareRow(row.raw_data as Row, type, 'meses');
        return { ...row, ...prepared };
    }
    return row;
}

// Neutraliza texto interpretable como formula al exportar tablas para Excel/CSV.
export function safeSpreadsheetValue(value: unknown): string | number | boolean {
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return /^\s*[=+@-]/.test(text) ? `'${text}` : text;
}
