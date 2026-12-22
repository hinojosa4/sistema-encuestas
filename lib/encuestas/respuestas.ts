import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { assertInstrumentDefinition } from './instrumentos';
import { validateSubmission, validateConsent } from './validaciones';
import type { DefinicionInstrumento, EnvioWeb, InstrumentoPublico } from './tipos';

export async function obtenerInstrumentoPublico(client: SupabaseClient, codigoPublico: string): Promise<InstrumentoPublico | null> {
    if (!/^[a-f0-9]{32}$/.test(codigoPublico)) return null;
    const { data, error } = await client.rpc('obtener_instrumento_publico', { p_codigo_publico: codigoPublico });
    if (error) throw new Error('No se pudo consultar la encuesta.');
    if (!data || typeof data !== 'object') return null;
    const value = data as Record<string, unknown>;
    const definition = value.definicion as DefinicionInstrumento;
    assertInstrumentDefinition(definition);
    return {
        codigoPublico: String(value.codigo_publico), levantamientoId: String(value.levantamiento_id), nombre: String(value.nombre),
        poblacion: definition.poblacion, fechaCierre: value.fecha_cierre == null ? null : String(value.fecha_cierre),
        instrumentoVersionId: String(value.instrumento_version_id), numeroVersion: Number(value.numero_version),
        consentimientoVersion: String(value.consentimiento_version), definicion: definition,
    };
}

export async function registrarRespuestaPublica(client: SupabaseClient, input: EnvioWeb) {
    const instrument = await obtenerInstrumentoPublico(client, input.codigoPublico);
    if (!instrument) throw new Error('La encuesta no está disponible.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.submissionId)) throw new Error('El identificador del envío no es válido.');
    if (!validateConsent(instrument.definicion, input.consentimiento)) throw new Error('Debes aceptar la versión vigente del consentimiento para enviar la encuesta.');
    const validation = validateSubmission(instrument.definicion, { respuestas: input.respuestas });
    if (!validation.ok) return { ok: false as const, issues: validation.issues };
    const { data, error } = await client.rpc('registrar_respuesta_encuesta_publica', {
        p_codigo_publico: input.codigoPublico,
        p_submission_id: input.submissionId,
        p_consent_version: input.consentimiento.version,
        p_consent_accepted: input.consentimiento.aceptado,
        p_answers: validation.respuestas,
    });
    if (error) throw new Error('No se pudo registrar la respuesta. Comprueba que la encuesta siga activa e inténtalo una sola vez más con el mismo identificador.');
    return { ok: true as const, result: data as { response_id: number; duplicate: boolean } };
}
