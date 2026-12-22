import type { ConsentimientoEnvio, DefinicionInstrumento } from './tipos';

export function comprobarConsentimiento(definition: DefinicionInstrumento, consent: ConsentimientoEnvio) {
    if (consent.aceptado !== true) throw new Error('Se requiere aceptar el consentimiento informado antes de enviar respuestas.');
    if (consent.version !== definition.consentimientoVersion) throw new Error('La versión del consentimiento cambió. Actualiza el cuestionario antes de enviarlo.');
}

export function consentimientoParaRegistro(definition: DefinicionInstrumento, consent: ConsentimientoEnvio) {
    comprobarConsentimiento(definition, consent);
    return { version: consent.version, aceptado: true as const };
}
