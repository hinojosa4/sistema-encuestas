import type { SupabaseClient } from '@supabase/supabase-js';
import { buildReport, type ReportParameters } from './reports';
import { sha256 } from './importPipeline';
import { readAllRows } from './surveyRepository';
import { dashboardAnalysisColumns, dashboardSurveyDto } from './dashboardSurveyDto';

export async function generateReport(client: SupabaseClient, params: ReportParameters) {
    // Se usa la sesión/RLS del solicitante. Nunca una clave de servicio.
    const [t, e, themes] = await Promise.all([
        readAllRows(client, 'encuesta_titulados', dashboardAnalysisColumns('encuesta_titulados'), [], true),
        readAllRows(client, 'encuesta_empleadores', dashboardAnalysisColumns('encuesta_empleadores'), [], true),
        client.from('categorias_temas_empleadores').select('id,nombre,campo'),
    ]);
    const custom = themes.error ? [] : (themes.data ?? []) as {id:string;nombre:string;campo:'areas_emergentes_importantes'|'herramientas_tecnologicas_demandadas'}[];
    const safeT = t.map(dashboardSurveyDto);
    const safeE = e.map(dashboardSurveyDto);
    const report = buildReport(safeT, safeE, params, new Date().toISOString(), custom);
    const datosVersion = await sha256(JSON.stringify({ titulados: safeT, empleadores: safeE }));
    return { ...report, datosVersion, huella: await sha256(JSON.stringify({ ...report, datosVersion })) };
}
