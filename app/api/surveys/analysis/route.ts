import { requireAdministrator } from '@/lib/auth/server';
import { normalizeStored } from '@/lib/importPipeline';
import { dashboardAnalysisColumns, dashboardSurveyDto } from '@/lib/dashboardSurveyDto';
import { databaseMessage, readAnalysisRows } from '@/lib/surveyRepository';

export const runtime = 'nodejs';
export async function GET() {
    try {
        const { client } = await requireAdministrator('/dashboard');
        const [{ rows: graduates }, { rows: employers }] = await Promise.all([
            readAnalysisRows(client, 'encuesta_titulados', dashboardAnalysisColumns('encuesta_titulados'), ['version_mapeo', 'financiamiento_posgrado_futuro']),
            readAnalysisRows(client, 'encuesta_empleadores', dashboardAnalysisColumns('encuesta_empleadores'), ['version_mapeo']),
        ]);
        return Response.json({
            titulados: graduates.map(row => dashboardSurveyDto(normalizeStored(row, 'encuesta_titulados'))),
            empleadores: employers.map(row => dashboardSurveyDto(normalizeStored(row, 'encuesta_empleadores'))),
        }, { headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
    } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code ?? 'unknown') : 'unknown';
        console.error('[surveys/analysis] unavailable', { code });
        const baseMessage = databaseMessage(error);
        const details = error && typeof error === 'object' ? `${String((error as { message?: unknown }).message ?? '')} ${String((error as { details?: unknown }).details ?? '')}` : '';
        const missingColumn = ['42703', 'PGRST204'].includes(code)
            ? details.match(/column\s+(?:[a-z_][a-z0-9_]*\.)?["']?([a-z_][a-z0-9_]*)["']?\s+does not exist|could not find the ['"]([a-z_][a-z0-9_]*)['"] column/i)
            : null;
        const columnName = missingColumn?.[1] ?? missingColumn?.[2];
        return Response.json({ error: columnName ? `${baseMessage} Campo ausente: ${columnName}.` : baseMessage }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    }
}
