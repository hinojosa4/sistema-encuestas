import { normalizarTexto } from '../dataMappers';
import type { DefinicionInstrumento, EnvioWeb, PreguntaInstrumento } from './tipos';

export type ValidationIssue = { campo: string; codigo: 'desconocido' | 'obligatoria' | 'tipo' | 'opcion' | 'longitud' | 'ruta'; mensaje: string };
export type ValidationResult = { ok: true; respuestas: Record<string, unknown> } | { ok: false; issues: ValidationIssue[] };

const blank = (value: unknown) => value === null || value === undefined || (typeof value === 'string' && !value.trim());
export function questionApplies(question: PreguntaInstrumento, answers: Record<string, unknown>): boolean {
    return !question.visibleCuando || normalizarTexto(answers[question.visibleCuando.campo]) === normalizarTexto(question.visibleCuando.es);
}
export function parseLocalizedNumber(value: unknown): number | null {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string' || !value.trim()) return null;
    const text = value.trim().replace(',', '.');
    if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
}

export function validateSubmission(definition: DefinicionInstrumento, submission: Pick<EnvioWeb, 'respuestas'>): ValidationResult {
    const answers = submission.respuestas;
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return { ok: false, issues: [{ campo: '', codigo: 'tipo', mensaje: 'Las respuestas deben ser un objeto.' }] };
    const issues: ValidationIssue[] = [];
    const questions = new Map<string, PreguntaInstrumento>(definition.preguntas.map(question => [question.campo, question]));
    for (const key of Object.keys(answers)) if (!questions.has(key)) issues.push({ campo: key, codigo: 'desconocido', mensaje: 'El campo no pertenece a esta versiÃ³n del cuestionario.' });
    const normalized: Record<string, unknown> = {};
    for (const question of definition.preguntas) {
        const value = answers[question.campo];
        const visible = questionApplies(question, answers);
        if (!visible) {
            if (!blank(value)) issues.push({ campo: question.campo, codigo: 'ruta', mensaje: 'La pregunta no corresponde a la ruta declarada.' });
            continue;
        }
        if (blank(value)) {
            if (question.obligatoria) issues.push({ campo: question.campo, codigo: 'obligatoria', mensaje: question.tipo === 'opcion' || question.tipo === 'opciones' ? 'Seleccione una opci?n para continuar.' : 'Complete esta respuesta para continuar.' });
            continue;
        }
        if (question.tipo === 'numero') {
            const number = parseLocalizedNumber(value);
            if (number === null || number < (question.validacion?.minimo ?? 0) || (question.validacion?.entero && !Number.isInteger(number))) {
                const message = question.campo === 'anios_vida_profesional' ? 'Ingrese una cantidad v?lida de a?os.' : question.campo === 'tiempo_desempleado' ? 'El tiempo de desempleo no puede ser negativo.' : question.campo === 'edad' ? 'Ingrese una edad entera v?lida.' : 'Ingrese una cantidad num?rica v?lida.';
                issues.push({ campo: question.campo, codigo: 'tipo', mensaje: message });
            } else normalized[question.campo] = number;
        } else if (question.tipo === 'opciones') {
            if (!Array.isArray(value) || !value.every(item => typeof item === 'string')) issues.push({ campo: question.campo, codigo: 'tipo', mensaje: 'Selecciona una lista de opciones vÃ¡lida.' });
            else if (question.opciones.length && value.some(item => !question.opciones.some(option => option.valor === item || (option.codigo === 'OTRO' && item.startsWith('OTRO::') && item.slice(6).trim())))) issues.push({ campo: question.campo, codigo: 'opcion', mensaje: 'Hay una selecci?n que no pertenece al instrumento.' });
            else {
                const unique = [...new Set(value)];
                const exclusive = question.opciones.find(option => option.excluyente)?.valor;
                if (exclusive && unique.includes(exclusive) && unique.length > 1) issues.push({ campo: question.campo, codigo: 'opcion', mensaje: 'Aun no decidido es excluyente.' });
                else normalized[question.campo] = unique;
            }
        } else if (typeof value !== 'string') issues.push({ campo: question.campo, codigo: 'tipo', mensaje: 'Ingresa texto vÃ¡lido.' });
        else if (question.tipo === 'opcion' && question.opciones.length && !question.opciones.some(option => option.valor === value || (option.codigo === 'OTRO' && value.startsWith('OTRO::') && value.slice(6).trim()))) issues.push({ campo: question.campo, codigo: 'opcion', mensaje: 'La opciÃ³n no pertenece al instrumento.' });
        else if (question.tipo === 'texto' && value.length > (question.maxCaracteres ?? 2000)) issues.push({ campo: question.campo, codigo: 'longitud', mensaje: 'La respuesta supera el mÃ¡ximo permitido.' });
        else normalized[question.campo] = value.trim();
    }
    return issues.length ? { ok: false, issues } : { ok: true, respuestas: normalized };
}

export function validateConsent(definition: DefinicionInstrumento, consent: { aceptado: boolean; version: string }): boolean {
    return consent.aceptado === true && consent.version === definition.consentimientoVersion;
}
