import 'server-only';
import { requireAdministrator } from '../auth/server';
import { normalizeStored, type Row, type SurveyType } from '../importPipeline';
import type { OrigenLevantamiento, PoblacionEncuesta } from './tipos';

export type SurveyScope = { levantamientoIds: string[]; origen?: OrigenLevantamiento; poblacion: PoblacionEncuesta; combinarVersiones?: boolean };

export async function consultarRespuestasPorLevantamiento(scope: SurveyScope): Promise<Row[]> {
    const ids = [...new Set(scope.levantamientoIds)];
    if (!ids.length || ids.length > 100) throw new Error('Selecciona entre 1 y 100 levantamientos.');
    const { client } = await requireAdministrator('/dashboard');
    const { data: liftingRows, error: liftingError } = await client.from('levantamientos_encuesta')
        .select('id,poblacion,instrumento_version_id,origen').in('id', ids);
    if (liftingError || !liftingRows || liftingRows.length !== ids.length) throw new Error('No todos los levantamientos seleccionados están disponibles para esta cuenta.');
    if (liftingRows.some(row => row.poblacion !== scope.poblacion)) throw new Error('No se pueden combinar poblaciones distintas.');
    if (!scope.combinarVersiones && new Set(liftingRows.map(row => row.instrumento_version_id)).size > 1) throw new Error('Los instrumentos son incompatibles; selecciona una sola versión o separa los análisis.');
    const table = scope.poblacion as SurveyType;
    const result: Row[] = [];
    for (const id of ids) {
        let from = 0;
        while (true) {
            let query = client.from(table).select('*').eq('levantamiento_id', id).range(from, from + 999).order('id');
            if (scope.origen) query = query.eq('source_kind', scope.origen);
            const { data, error } = await query;
            if (error) throw new Error('No se pudieron consultar las respuestas del levantamiento.');
            const page = (data ?? []) as Row[];
            result.push(...page.map(row => normalizeStored(row, table)));
            if (page.length < 1000) break;
            from += 1000;
        }
    }
    return result;
}

export async function resumenLevantamiento(scope: SurveyScope) {
    const rows = await consultarRespuestasPorLevantamiento(scope);
    return { poblacion: scope.poblacion, levantamientos: [...new Set(scope.levantamientoIds)], origen: scope.origen ?? null, respuestas: rows.length, rows };
}
