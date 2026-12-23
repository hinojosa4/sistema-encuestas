import 'server-only';
import { assertInstrumentDefinition } from './instrumentos';
import { validateSubmission, validateConsent } from './validaciones';
import type { DefinicionInstrumento, EnvioWeb, InstrumentoPublico } from './tipos';

export type SurveyRpcClient = {
    rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

export class DuplicateSubmissionConflict extends Error {
    readonly kind = 'duplicate_conflict';
    constructor() { super('El identificador de envío ya fue usado con otras respuestas.'); }
}

export class SurveySubmissionError extends Error {
    constructor(readonly kind: 'invalid' | 'consent' | 'closed' | 'storage' | 'rate_limited') {
        super(kind === 'consent' ? 'El consentimiento vigente no coincide.' : kind === 'closed' ? 'El levantamiento está cerrado.' : kind === 'invalid' ? 'El envío no cumple las reglas del instrumento.' : kind === 'rate_limited' ? 'Se alcanzó el límite temporal de envíos. Intente más tarde.' : 'No se pudo guardar el envío.');
    }
}

export async function obtenerInstrumentoPublico(client: SurveyRpcClient, codigoPublico: string): Promise<InstrumentoPublico | null> {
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

export async function registrarRespuestaPublica(client: SurveyRpcClient, input: EnvioWeb, gateway: { gatewayTokenHash: string; ipHash: string }) {
    const instrument = await obtenerInstrumentoPublico(client, input.codigoPublico);
    if (!instrument) throw new Error('La encuesta no está disponible.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.submissionId)) throw new SurveySubmissionError('invalid');
    if (!validateConsent(instrument.definicion, input.consentimiento)) throw new SurveySubmissionError('consent');
    const validation = validateSubmission(instrument.definicion, { respuestas: input.respuestas });
    if (!validation.ok) return { ok: false as const, issues: validation.issues };
    const { data, error } = await client.rpc('registrar_respuesta_encuesta_gateway', {
        p_gateway_token_hash: gateway.gatewayTokenHash,
        p_ip_hash: gateway.ipHash,
        p_codigo_publico: input.codigoPublico,
        p_submission_id: input.submissionId,
        p_consent_version: input.consentimiento.version,
        p_consent_accepted: input.consentimiento.aceptado,
        p_answers: validation.respuestas,
    });
    if (error?.code === '23505') throw new DuplicateSubmissionConflict();
    if (error?.code === '53300') throw new SurveySubmissionError('rate_limited');
    if (error?.code === '55000') throw new SurveySubmissionError('closed');
    if (error?.code === '22023') throw new SurveySubmissionError('consent');
    if (error) throw new SurveySubmissionError('storage');
    return { ok: true as const, result: data as { response_id: number; duplicate: boolean } };
}
