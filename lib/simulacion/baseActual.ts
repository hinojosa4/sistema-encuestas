import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeStored } from '../importPipeline';
import { readAnalysisRows } from '../surveyRepository';
import { clasificarEmpleadores, clasificarTitulados, type BaseActual } from './clasificacion';

/** Lee las mismas respuestas que el Dashboard y entrega al navegador solo recuentos. */
export async function cargarBaseActual(client: SupabaseClient): Promise<BaseActual | null> {
    try {
        const comunes = 'id,respuestas_originales,version_mapeo';
        const [titulados, empleadores] = await Promise.all([
            readAnalysisRows(client, 'encuesta_titulados', `${comunes},situacion_laboral_actual`, ['version_mapeo']),
            readAnalysisRows(client, 'encuesta_empleadores', `${comunes},probabilidad_incorporacion_futura`, ['version_mapeo']),
        ]);
        return {
            leidoUTC: new Date().toISOString(),
            reenvios: titulados.reenvios,
            titulados: clasificarTitulados(titulados.rows.map(fila => normalizeStored(fila, 'encuesta_titulados'))),
            empleadores: clasificarEmpleadores(empleadores.rows.map(fila => normalizeStored(fila, 'encuesta_empleadores'))),
        };
    } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? String(error.code ?? 'unknown') : 'unknown';
        console.error('[simulacion/base] unavailable', { code });
        return null;
    }
}
