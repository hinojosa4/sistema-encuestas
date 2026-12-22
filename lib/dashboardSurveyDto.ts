import type { Row } from './importPipeline';
import { graduateFieldLabels, employerFieldLabels } from './surveyFields';

const privateFields = new Set([
    'raw_data', 'email_contacto', 'correo_electronico', 'telefono_contacto', 'linkedin_url',
    'correo_microsoft', 'nombre_microsoft', 'marca_temporal_original', 'empresa_trabajo_actual',
    'nombre_empresa', 'respuesta_origen_id',
]);

const privateGraduateColumns = new Set(['email_contacto', 'telefono_contacto', 'linkedin_url', 'empresa_trabajo_actual']);
const privateEmployerColumns = new Set(['correo_electronico', 'nombre_empresa']);
const sharedAnalysisColumns = ['id', 'respuestas_originales', 'codigos_ordinales', 'selecciones_multiples', 'calidad_datos', 'version_mapeo'];

/** Select analytical columns at the database boundary; raw_data/contact fields stay server-side. */
export function dashboardAnalysisColumns(table: 'encuesta_titulados' | 'encuesta_empleadores'): string {
    const labels = table === 'encuesta_titulados' ? graduateFieldLabels : employerFieldLabels;
    const privateColumns = table === 'encuesta_titulados' ? privateGraduateColumns : privateEmployerColumns;
    const analyticalFields = Object.keys(labels).filter(field => !privateColumns.has(field));
    const extras = table === 'encuesta_titulados' ? ['anios_vida_profesional_original', 'anios_vida_profesional_normalizados', 'tiempo_desempleado_original', 'tiempo_desempleado_meses'] : [];
    return [...new Set([...sharedAnalysisColumns, ...analyticalFields, ...extras])].join(',');
}

/** Minimize historical survey rows before they cross the server/client boundary. */
export function dashboardSurveyDto(row: Row): Row {
    const result: Row = {};
    for (const [key, value] of Object.entries(row)) {
        if (privateFields.has(key)) continue;
        if (key === 'respuestas_originales' && value && typeof value === 'object' && !Array.isArray(value)) {
            const originals: Row = {};
            for (const [field, original] of Object.entries(value as Row)) if (!privateFields.has(field)) originals[field] = original;
            result[key] = originals;
        } else result[key] = value;
    }
    return result;
}
