import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeStored } from '../importPipeline';
import { readAllRows } from '../surveyRepository';
import { clasificarEmpleadores, clasificarTitulados, type BaseActual } from './clasificacion';

/** Lee las mismas respuestas que el Dashboard y entrega al navegador solo recuentos. */
export async function cargarBaseActual(client: SupabaseClient): Promise<BaseActual | null> {
    try {
        const comunes = 'id,respuestas_originales,version_mapeo';
        const [titulados, empleadores] = await Promise.all([
            readAllRows(client, 'encuesta_titulados', `${comunes},situacion_laboral_actual`, ['version_mapeo'], true),
            readAllRows(client, 'encuesta_empleadores', `${comunes},probabilidad_incorporacion_futura`, ['version_mapeo'], true),
        ]);
        return {
            titulados: clasificarTitulados(titulados.map(fila => normalizeStored(fila, 'encuesta_titulados'))),
            empleadores: clasificarEmpleadores(empleadores.map(fila => normalizeStored(fila, 'encuesta_empleadores'))),
        };
    } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? String(error.code ?? 'unknown') : 'unknown';
        console.error('[simulacion/base] unavailable', { code });
        return null;
    }
}
