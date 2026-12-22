import { serverSupabase } from '@/lib/auth/server';
import { obtenerInstrumentoPublico } from '@/lib/encuestas/respuestas';
import { instrumentoDesdeDiccionario } from '@/lib/encuestas/instrumentos';
import { instrumentoEmpleadoresDemo } from '@/lib/encuestas/demoEmpleadores';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

type RouteParams = { params: Promise<{ codigo: string }> };
function demoInstrument(code: string) {
    const graduateCodes = new Set(['encuesta-titulados', 'demo-titulados']);
    const employerCodes = new Set(['encuesta-empleadores', 'demo-empleadores']);
    const poblacion = graduateCodes.has(code) ? 'encuesta_titulados' : employerCodes.has(code) ? 'encuesta_empleadores' : null;
    if (!poblacion) return null;
    const consentimientoVersion = 'demo-academica-v1';
    const definicion = poblacion === 'encuesta_titulados' ? instrumentoDesdeDiccionario(poblacion, consentimientoVersion) : instrumentoEmpleadoresDemo(consentimientoVersion);
    return { codigoPublico: code, levantamientoId: `demo-${poblacion}`, nombre: poblacion === 'encuesta_titulados' ? 'Encuesta a titulados' : 'Encuesta a empleadores', poblacion, fechaCierre: null, instrumentoVersionId: 'demo-academica-v1', numeroVersion: 1, consentimientoVersion, demo: true, definicion };
}

export async function GET(_request: Request, context: RouteParams) {
    const { codigo } = await context.params;
    const demo = demoInstrument(codigo);
    if (demo) return Response.json({ encuesta: demo, demo: true }, { headers });
    if (codigo === 'prueba-titulados') return Response.json({ error: 'No disponible.' }, { status: 404, headers });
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

export async function POST(_request: Request, context: RouteParams) {
    const { codigo } = await context.params;
    if (demoInstrument(codigo) || codigo === 'prueba-titulados') return Response.json({ error: 'La demostración es solo de presentación y no almacena respuestas.' }, { status: 403, headers });
    return Response.json({ error: 'La recopilación de respuestas web no está habilitada.' }, { status: 403, headers });
}
