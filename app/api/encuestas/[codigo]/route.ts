import { serverSupabase } from '@/lib/auth/server';
import { DuplicateSubmissionConflict, obtenerInstrumentoPublico, registrarRespuestaPublica, SurveySubmissionError } from '@/lib/encuestas/respuestas';
import { instrumentoDesdeDiccionario } from '@/lib/encuestas/instrumentos';
import { instrumentoEmpleadoresDemo } from '@/lib/encuestas/demoEmpleadores';
import type { EnvioWeb } from '@/lib/encuestas/tipos';
import { readBoundedBodyText, RequestBodyTooLargeError } from '@/lib/encuestas/httpBody';
import { createHash, createHmac } from 'node:crypto';
import { isIP } from 'node:net';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
type RouteParams = { params: Promise<{ codigo: string }> };
function demoInstrument(code: string) {
    const population = code === 'demo-titulados' || code === 'encuesta-titulados' ? 'encuesta_titulados'
        : code === 'demo-empleadores' || code === 'encuesta-empleadores' ? 'encuesta_empleadores' : null;
    if (!population) return null;
    const consentimientoVersion = 'demo-academica-v1';
    const definicion = population === 'encuesta_titulados' ? instrumentoDesdeDiccionario(population, consentimientoVersion) : instrumentoEmpleadoresDemo(consentimientoVersion);
    return { codigoPublico: code, levantamientoId: `demo-${population}`, nombre: population === 'encuesta_titulados' ? 'Encuesta a titulados' : 'Encuesta a empleadores', poblacion: population, fechaCierre: null, instrumentoVersionId: 'demo-academica-v1', numeroVersion: 1, consentimientoVersion, definicion };
}
function collectionConfigured() {
    return process.env.SURVEY_COLLECTION_ENABLED === 'true'
        && Boolean(process.env.SURVEY_INSTITUTIONAL_RESPONSIBLE?.trim())
        && Boolean(process.env.SURVEY_TREATMENT_PURPOSE?.trim())
        && Boolean(process.env.SURVEY_DATA_RETENTION?.trim())
        && Boolean(process.env.SURVEY_INSTITUTIONAL_CONTACT?.trim())
        && Boolean(process.env.SURVEY_CONSENT_TEXT?.trim())
        && Boolean(process.env.SURVEY_CONSENT_VERSION?.trim())
        && Boolean(process.env.SURVEY_GATEWAY_TOKEN?.trim())
        && Boolean(process.env.SURVEY_TRUSTED_PROXY_HEADER?.trim());
}
function demoEnabled() { return process.env.SURVEY_DEMO_MODE !== 'false'; }
function resolveCode(alias: string) {
    if (alias === 'encuesta-titulados' && process.env.SURVEY_GRADUATE_PUBLIC_CODE) return process.env.SURVEY_GRADUATE_PUBLIC_CODE;
    if (alias === 'encuesta-empleadores' && process.env.SURVEY_EMPLOYER_PUBLIC_CODE) return process.env.SURVEY_EMPLOYER_PUBLIC_CODE;
    if (/^[a-f0-9]{32}$/.test(alias)) return alias;
    return undefined;
}
function gatewayContext(request: Request) {
    const token = process.env.SURVEY_GATEWAY_TOKEN?.trim();
    const header = process.env.SURVEY_TRUSTED_PROXY_HEADER?.trim().toLowerCase();
    if (!token || !header || !/^[a-z0-9-]+$/.test(header)) return null;
    // The edge/reverse proxy must strip client-provided values and overwrite this header.
    // Choose the final hop if a trusted proxy appends to a forwarded chain.
    const address = request.headers.get(header)?.split(',').at(-1)?.trim();
    if (!address || !isIP(address)) return null;
    return {
        gatewayTokenHash: createHash('sha256').update(token, 'utf8').digest('hex'),
        ipHash: createHmac('sha256', token).update(address, 'utf8').digest('hex'),
    };
}

export async function GET(_request: Request, context: RouteParams) {
    const { codigo } = await context.params;
    const resolved = resolveCode(codigo);
    if (resolved && collectionConfigured()) {
        try {
            const instrument = await obtenerInstrumentoPublico(await serverSupabase(), resolved);
            if (instrument && instrument.consentimientoVersion !== process.env.SURVEY_CONSENT_VERSION) {
                return Response.json({ error: 'La versión de consentimiento configurada no coincide con la publicada.' }, { status: 503, headers });
            }
            return instrument
                ? Response.json({ encuesta: instrument, privacy: {
                    responsable: process.env.SURVEY_INSTITUTIONAL_RESPONSIBLE,
                    finalidad: process.env.SURVEY_TREATMENT_PURPOSE,
                    conservacion: process.env.SURVEY_DATA_RETENTION,
                    contacto: process.env.SURVEY_INSTITUTIONAL_CONTACT,
                    consentimiento: process.env.SURVEY_CONSENT_TEXT,
                    version: process.env.SURVEY_CONSENT_VERSION,
                } }, { headers })
                : Response.json({ error: 'La encuesta no está disponible.' }, { status: 404, headers });
        } catch { return Response.json({ error: 'No se pudo consultar la encuesta.' }, { status: 503, headers }); }
    }
    const demo = demoEnabled() ? demoInstrument(codigo) : null;
    return demo ? Response.json({ encuesta: demo, demo: true, privacy: null }, { headers })
        : Response.json({ error: 'La encuesta no está disponible.' }, { status: 404, headers });
}

export async function POST(request: Request, context: RouteParams) {
    const { codigo } = await context.params;
    if (!collectionConfigured()) return Response.json({ error: 'La recopilación real no está habilitada.' }, { status: 403, headers });
    const resolved = resolveCode(codigo);
    if (!resolved) return Response.json({ error: 'El instrumento no está autorizado para recibir respuestas.' }, { status: 403, headers });
    const gateway = gatewayContext(request);
    if (!gateway) return Response.json({ error: 'No se pudo verificar el origen de la solicitud.' }, { status: 503, headers });
    const contentLength = Number(request.headers.get('content-length') ?? 0);
    if (contentLength > 64 * 1024) return Response.json({ error: 'El envío supera el tamaño permitido.' }, { status: 413, headers });
    let body: unknown;
    try {
        const raw = await readBoundedBodyText(request, 64 * 1024);
        if (new TextEncoder().encode(raw).byteLength > 64 * 1024) return Response.json({ error: 'El envío supera el tamaño permitido.' }, { status: 413, headers });
        body = JSON.parse(raw);
    } catch (error) {
        if (error instanceof RequestBodyTooLargeError) return Response.json({ error: 'El envío supera el tamaño permitido.' }, { status: 413, headers });
        return Response.json({ error: 'El formato del envío no es válido.' }, { status: 400, headers });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'El formato del envío no es válido.' }, { status: 400, headers });
    const payload = body as Record<string, unknown>;
    try {
        const result = await registrarRespuestaPublica(await serverSupabase(), {
            codigoPublico: resolved, submissionId: String(payload.submissionId ?? ''),
            consentimiento: payload.consentimiento as EnvioWeb['consentimiento'],
            respuestas: payload.respuestas as Record<string, unknown>,
        }, gateway);
        if (!result.ok) return Response.json({ error: result.issues[0]?.mensaje ?? 'Revise sus respuestas.' }, { status: 422, headers });
        return Response.json({ stored: true, duplicate: result.result.duplicate }, { headers });
    } catch (error) {
        if (error instanceof DuplicateSubmissionConflict) return Response.json({ error: error.message }, { status: 409, headers });
        if (error instanceof SurveySubmissionError) return Response.json({ error: error.message }, { status: error.kind === 'closed' ? 410 : error.kind === 'consent' ? 400 : error.kind === 'invalid' ? 422 : error.kind === 'rate_limited' ? 429 : 503, headers });
        return Response.json({ error: 'No se pudo registrar la respuesta. Puede reintentar.' }, { status: 503, headers });
    }
}
