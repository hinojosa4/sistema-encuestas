import type { SupabaseClient } from '@supabase/supabase-js';
import { buildReport, type ReportParameters } from './reports';
import { sha256 } from './importPipeline';
import { readAllRows } from './surveyRepository';

export async function generateReport(client: SupabaseClient, params: ReportParameters) {
    // Se usa la sesión/RLS del solicitante. Nunca una clave de servicio.
    const [t, e, themes] = await Promise.all([readAllRows(client,'encuesta_titulados'), readAllRows(client,'encuesta_empleadores'), client.from('categorias_temas_empleadores').select('id,nombre,campo')]);
    const custom = themes.error ? [] : (themes.data ?? []) as {id:string;nombre:string;campo:'areas_emergentes_importantes'|'herramientas_tecnologicas_demandadas'}[];
    const report = buildReport(t, e, params, new Date().toISOString(), custom);
    const datosVersion = await sha256(JSON.stringify({ titulados: t, empleadores: e }));
    return { ...report, datosVersion, huella: await sha256(JSON.stringify({ ...report, datosVersion })) };
}
