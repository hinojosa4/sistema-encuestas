import { serverSupabase } from '@/lib/auth/server';
import { obtenerInstrumentoPublico, registrarRespuestaPublica } from '@/lib/encuestas/respuestas';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const MAX_BODY_BYTES = 96 * 1024;
class RequestTooLargeError extends Error {}

async function readJsonLimited(request: Request): Promise<unknown> {
    if (!request.body) throw new Error('El envío está vacío.');
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BODY_BYTES) {
            await reader.cancel();
            throw new RequestTooLargeError();
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder().decode(bytes));
}

type RouteParams = { params: Promise<{ codigo: string }> };

export async function GET(_request: Request, context: RouteParams) {
    const { codigo } = await context.params;
    try {
        const client = await serverSupabase();
        const instrument = await obtenerInstrumentoPublico(client, codigo);
        return instrument
            ? Response.json({ encuesta: instrument }, { headers })
            : Response.json({ error: 'La encuesta no está disponible.' }, { status: 404, headers });
    } catch {
        return Response.json({ error: 'No se pudo consultar la encuesta.' }, { status: 503, headers });
    }
}

export async function POST(request: Request, context: RouteParams) {
    const { codigo } = await context.params;
    const declaredLength = Number(request.headers.get('content-length') ?? 0);
    if (declaredLength > MAX_BODY_BYTES) return Response.json({ error: 'El envío supera el tamaño permitido.' }, { status: 413, headers });
    try {
        const parsed = await readJsonLimited(request);
        const body = parsed as Record<string, unknown>;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return Response.json({ error: 'El formato o tamaño del envío no es válido.' }, { status: 400, headers });
        }
        const consent = body.consentimiento as Record<string, unknown> | null;
        if (!consent || typeof consent.aceptado !== 'boolean' || typeof consent.version !== 'string' ||
            typeof body.submissionId !== 'string' || !body.respuestas || typeof body.respuestas !== 'object' || Array.isArray(body.respuestas)) {
            return Response.json({ error: 'El envío no cumple la estructura esperada.' }, { status: 400, headers });
        }
        const result = await registrarRespuestaPublica(await serverSupabase(), {
            codigoPublico: codigo,
            submissionId: body.submissionId,
            consentimiento: { aceptado: consent.aceptado, version: consent.version },
            respuestas: body.respuestas as Record<string, unknown>,
        });
        if (!result.ok) return Response.json({ error: 'Revisa las respuestas indicadas.', issues: result.issues }, { status: 422, headers });
        return Response.json({ recibido: true, duplicate: result.result.duplicate }, { status: result.result.duplicate ? 200 : 201, headers });
    } catch (error) {
        if (error instanceof RequestTooLargeError) return Response.json({ error: 'El envío supera el tamaño permitido.' }, { status: 413, headers });
        return Response.json({ error: 'No se pudo registrar la respuesta. Verifica que el enlace siga activo.' }, { status: 400, headers });
    }
}
