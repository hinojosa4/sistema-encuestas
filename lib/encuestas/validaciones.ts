import { normalizarTexto } from '../dataMappers';
import type { DefinicionInstrumento, EnvioWeb, PreguntaInstrumento } from './tipos';

export type ValidationIssue = { campo: string; codigo: 'desconocido' | 'obligatoria' | 'tipo' | 'opcion' | 'longitud' | 'ruta'; mensaje: string };
export type ValidationResult = { ok: true; respuestas: Record<string, unknown> } | { ok: false; issues: ValidationIssue[] };

const blank = (value: unknown) => value === null || value === undefined || (typeof value === 'string' && !value.trim());

export function validateSubmission(definition: DefinicionInstrumento, submission: Pick<EnvioWeb, 'respuestas'>): ValidationResult {
    const answers = submission.respuestas;
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return { ok: false, issues: [{ campo: '', codigo: 'tipo', mensaje: 'Las respuestas deben ser un objeto.' }] };
    const issues: ValidationIssue[] = [];
    const questions = new Map<string, PreguntaInstrumento>(definition.preguntas.map(question => [question.campo, question]));
    for (const key of Object.keys(answers)) if (!questions.has(key)) issues.push({ campo: key, codigo: 'desconocido', mensaje: 'El campo no pertenece a esta versión del cuestionario.' });
    const normalized: Record<string, unknown> = {};
    for (const question of definition.preguntas) {
        const value = answers[question.campo];
        const visible = !question.visibleCuando || normalizarTexto(answers[question.visibleCuando.campo]) === normalizarTexto(question.visibleCuando.es);
        if (!visible) {
            if (!blank(value)) issues.push({ campo: question.campo, codigo: 'ruta', mensaje: 'La pregunta no corresponde a la ruta declarada.' });
            continue;
        }
        if (blank(value)) {
            if (question.obligatoria) issues.push({ campo: question.campo, codigo: 'obligatoria', mensaje: 'Responde esta pregunta.' });
            continue;
        }
        if (question.tipo === 'numero') {
            if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) issues.push({ campo: question.campo, codigo: 'tipo', mensaje: 'Ingresa un número válido y no negativo.' });
        } else if (question.tipo === 'opciones') {
            if (!Array.isArray(value) || !value.every(item => typeof item === 'string')) issues.push({ campo: question.campo, codigo: 'tipo', mensaje: 'Selecciona una lista de opciones válida.' });
            else if (question.opciones.length && value.some(item => !question.opciones.some(option => option.valor === item))) issues.push({ campo: question.campo, codigo: 'opcion', mensaje: 'Hay una selección que no pertenece al instrumento.' });
            else normalized[question.campo] = [...new Set(value)];
        } else if (typeof value !== 'string') issues.push({ campo: question.campo, codigo: 'tipo', mensaje: 'Ingresa texto válido.' });
        else if (question.tipo === 'opcion' && question.opciones.length && !question.opciones.some(option => option.valor === value)) issues.push({ campo: question.campo, codigo: 'opcion', mensaje: 'La opción no pertenece al instrumento.' });
        else if (question.tipo === 'texto' && value.length > (question.maxCaracteres ?? 2000)) issues.push({ campo: question.campo, codigo: 'longitud', mensaje: 'La respuesta supera el máximo permitido.' });
        else normalized[question.campo] = value.trim();
        if (question.tipo === 'numero' && typeof value === 'number' && Number.isFinite(value) && value >= 0) normalized[question.campo] = value;
    }
    return issues.length ? { ok: false, issues } : { ok: true, respuestas: normalized };
}

export function validateConsent(definition: DefinicionInstrumento, consent: { aceptado: boolean; version: string }): boolean {
    return consent.aceptado === true && consent.version === definition.consentimientoVersion;
}
