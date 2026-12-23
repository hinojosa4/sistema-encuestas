'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DefinicionInstrumento, OpcionInstrumento, PreguntaInstrumento } from '@/lib/encuestas/tipos';
import { questionApplies, validateSubmission } from '@/lib/encuestas/validaciones';
import { employerDemoSections } from '@/lib/encuestas/demoEmpleadores';

type Section = { title: string; fields: readonly string[] };
const graduateSections: Section[] = [
    { title: 'Información académica', fields: ['anio_egreso', 'edad', 'genero', 'satisfaccion_global_carrera', 'concordancia_formacion_requerimientos'] },
    { title: 'Experiencia profesional', fields: ['anios_vida_profesional', 'ha_trabajado_antes'] },
    { title: 'Situación laboral', fields: ['situacion_laboral_actual', 'rubro_empresa_trabajo', 'sector_empresa_trabajo', 'departamento_trabajo', 'area_empresa_trabajo', 'cargo_actual', 'pertinencia_laboral_carrera', 'antiguedad_trabajo_actual', 'remuneracion_mensual', 'medio_obtencion_trabajo'] },
    { title: 'Primer empleo y desempleo', fields: ['es_primer_empleo', 'tiempo_conseguir_primer_empleo', 'tiempo_desempleado', 'cantidad_empleos_desempenados', 'razon_desempleo'] },
    { title: 'Emprendimiento', fields: ['origen_emprendimiento', 'tipo_entregable_negocio', 'financiamiento_negocio', 'satisfaccion_negocio', 'importancia_formacion_negocio'] },
    { title: 'Formación complementaria y posgrado', fields: ['ha_realizado_posgrado', 'nivel_posgrado_cursado', 'nombre_programa_cursado', 'institucion_posgrado_cursado', 'financiamiento_posgrado_cursado', 'interes_futuro_posgrado', 'area_interes_posgrado', 'nivel_posgrado_deseado', 'institucion_optaria_posgrado', 'financiamiento_posgrado_futuro', 'interes_credito_educativo', 'opinion_posgrado_fcyt'] },
    { title: 'Competencias profesionales', fields: ['asignaturas_ventaja_competitiva', 'asignaturas_menos_utiles', 'aspectos_utilidad'] },
    { title: 'Mejoras curriculares', fields: ['aspectos_mejora'] },
    { title: 'Vinculación y opiniones', fields: ['interes_red_contactos', 'sugerencias'] },
];
const longText = /aspectos_|sugerencias|opinion|razon_desempleo|otro_|nombre_programa|areas_emergentes|herramientas_tecnologicas|habilidades_fundamentales/;
const isOther = (option: OpcionInstrumento) => option.codigo === 'OTRO' || /^otro$/i.test(option.valor.trim());

function displayAnswer(question: PreguntaInstrumento, value: unknown): string {
    const label = (raw: string) => raw.startsWith('OTRO::') ? `Otro: ${raw.slice(6) || 'sin especificar'}` : question.opciones.find(option => option.valor === raw)?.etiqueta ?? raw;
    if (Array.isArray(value)) return value.map(item => label(String(item))).join(', ');
    if (typeof value === 'string') return label(value);
    return value === undefined || value === '' ? 'Sin respuesta' : String(value);
}

export default function GraduateQuestionnaire({ definition, codigoPublico, demo = false }: { definition: DefinicionInstrumento; codigoPublico: string; demo?: boolean }) {
    const router = useRouter();
    const [answers, setAnswers] = useState<Record<string, unknown>>({});
    const [step, setStep] = useState(0);
    const [review, setReview] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [saved, setSaved] = useState(false);
    const [submissionId, setSubmissionId] = useState('');
    const sections: Section[] = definition.poblacion === 'encuesta_empleadores' ? employerDemoSections.map(section => ({ title: section.title, fields: section.fields })) : graduateSections;
    const title = definition.poblacion === 'encuesta_empleadores' ? 'Encuesta a empleadores' : 'Encuesta a titulados';
    const byField = useMemo(() => new Map(definition.preguntas.map(question => [question.campo, question])), [definition]);
    const pages = useMemo(() => {
        const known = new Set<string>();
        const result = sections.map(section => ({
            title: section.title,
            questions: section.fields.map(field => byField.get(field)).filter((question): question is PreguntaInstrumento => !!question && !known.has(question.campo) && !!known.add(question.campo)),
        })).filter(section => section.questions.length);
        const remaining = definition.preguntas.filter(question => !known.has(question.campo) && questionApplies(question, answers));
        for (const section of result) section.questions = section.questions.filter(question => questionApplies(question, answers));
        for (let index = result.length - 1; index >= 0; index--) if (!result[index].questions.length) result.splice(index, 1);
        if (remaining.length) result.push({ title: 'Otras preguntas del instrumento', questions: remaining });
        return result;
    }, [definition, byField, answers, sections]);
    const set = (field: string, value: unknown) => setAnswers(previous => {
        const next = { ...previous, [field]: value };
        for (const question of definition.preguntas) if (!questionApplies(question, next)) delete next[question.campo];
        return next;
    });
    const finishSurvey = async () => {
        if (submitting) return;
        if (demo) { setSubmitError('Modo demostrativo: no se enviaron ni almacenaron respuestas.'); return; }
        const validation = validateSubmission(definition, { respuestas: answers });
        if (!validation.ok) { setSubmitError(validation.issues[0]?.mensaje ?? 'Revise las respuestas antes de finalizar.'); return; }
        setSubmitting(true);
        setSubmitError('');
        const id = submissionId || crypto.randomUUID();
        setSubmissionId(id);
        try {
            const response = await fetch(`/api/encuestas/${encodeURIComponent(codigoPublico)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ submissionId: id, consentimiento: { aceptado: true, version: definition.consentimientoVersion }, respuestas: validation.respuestas }),
            });
            const result = await response.json() as { error?: string; stored?: boolean };
            if (!response.ok || result.stored !== true) throw new Error(result.error || 'No se confirmó el almacenamiento. Puede reintentar.');
            setAnswers({});
            setSaved(true);
        } catch (error) {
            setSubmitError(error instanceof Error ? error.message : 'No se pudo enviar. Sus respuestas se conservaron; puede reintentar.');
        } finally { setSubmitting(false); }
    };

    const renderQuestion = (question: PreguntaInstrumento, index: number) => {
        const selected = answers[question.campo];
        const selectedValues = Array.isArray(selected) ? selected as string[] : [];
        const otherValue = selectedValues.find(value => value.startsWith('OTRO::')) ?? (typeof selected === 'string' && selected.startsWith('OTRO::') ? selected : '');
        const setOther = (value: string) => {
            if (question.tipo === 'opciones') {
                const kept = selectedValues.filter(item => !item.startsWith('OTRO::') && !question.opciones.some(option => option.excluyente && option.valor === item));
                set(question.campo, [...kept, `OTRO::${value}`]);
            } else set(question.campo, `OTRO::${value}`);
        };
        return <fieldset key={question.campo} className="space-y-3 border-b border-slate-100 pb-5">
            <legend className="font-semibold text-slate-900">{index + 1}. {question.etiqueta}{question.obligatoria && <span className="text-red-700"> *</span>}</legend>
            {question.preguntaOriginal !== question.etiqueta && <p className="text-sm text-slate-600">{question.preguntaOriginal}</p>}
            {question.tipo === 'numero' && <label className="block max-w-xs text-sm">{question.unidad && <span className="mb-1 block text-slate-600">Unidad: {question.unidad}</span>}<input type="number" min={question.validacion?.minimo} step={question.validacion?.entero ? 1 : 'any'} value={String(selected ?? '')} onChange={event => set(question.campo, event.target.value === '' ? '' : Number(event.target.value))} className="min-h-11 w-full rounded-lg border border-slate-300 px-3" /></label>}
            {question.tipo === 'opciones' && <div className="space-y-2">{question.opciones.map(option => {
                const checked = isOther(option) ? Boolean(otherValue) : selectedValues.includes(option.valor);
                const toggle = (enabled: boolean) => {
                    if (!enabled) return set(question.campo, selectedValues.filter(value => value !== option.valor && !(isOther(option) && value.startsWith('OTRO::'))));
                    if (option.excluyente) return set(question.campo, [option.valor]);
                    const kept = selectedValues.filter(value => !question.opciones.some(item => item.excluyente && item.valor === value));
                    set(question.campo, isOther(option) ? [...kept.filter(value => !value.startsWith('OTRO::')), `OTRO::${otherValue.slice(6)}`] : [...kept, option.valor]);
                };
                return <label key={option.valor} className="flex gap-2 text-sm"><input type="checkbox" checked={checked} onChange={event => toggle(event.target.checked)} />{option.etiqueta}</label>;
            })}{question.opciones.some(isOther) && Boolean(otherValue) && <label className="flex flex-col gap-1 text-sm">Especifique otra fuente<input aria-label="Especifique otra fuente" value={otherValue.slice(6)} onChange={event => setOther(event.target.value)} className="min-h-10 rounded-lg border border-slate-300 px-3" /></label>}</div>}
            {question.tipo === 'opcion' && question.opciones.length > 0 && <div className="space-y-2">{question.opciones.filter(option => !isOther(option)).map(option => <label key={option.valor} className="flex gap-2 text-sm"><input type="radio" name={question.campo} checked={selected === option.valor} onChange={() => set(question.campo, option.valor)} />{option.etiqueta}</label>)}{question.opciones.some(isOther) && <label className="flex flex-col gap-1 text-sm"><span className="flex gap-2"><input type="radio" name={question.campo} checked={Boolean(otherValue)} onChange={() => set(question.campo, 'OTRO::')} />Otro</span>{Boolean(otherValue) && <input aria-label="Especifique otro" value={otherValue.slice(6)} onChange={event => setOther(event.target.value)} className="min-h-10 rounded-lg border border-slate-300 px-3" />}</label>}</div>}
            {question.tipo === 'texto' && (longText.test(question.campo) ? <textarea rows={4} value={String(selected ?? '')} onChange={event => set(question.campo, event.target.value)} className="min-h-24 w-full rounded-lg border border-slate-300 p-3" /> : <input type="text" value={String(selected ?? '')} onChange={event => set(question.campo, event.target.value)} className="min-h-11 w-full rounded-lg border border-slate-300 px-3" />)}
        </fieldset>;
    };

    if (saved) return <section role="status" className="mx-auto max-w-2xl space-y-3 rounded-2xl border border-emerald-200 bg-white p-7 text-center shadow-sm"><h2 className="text-2xl font-bold text-umss-azul">Encuesta registrada correctamente</h2><p className="text-lg text-slate-800">Gracias por su participación.</p><p className="text-sm text-slate-600">El sistema confirmó el almacenamiento de su respuesta.</p><button type="button" onClick={() => router.push('/encuestas')} className="inline-flex min-h-11 items-center rounded-lg bg-umss-azul px-5 font-semibold text-white">Finalizar</button></section>;
    if (review) return <section className="space-y-5"><h2 className="text-2xl font-bold text-umss-azul">Revisar respuestas</h2>{pages.map((section, sectionIndex) => <div key={section.title} className="rounded-lg border border-slate-200 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{section.title}</h3><button disabled={submitting} className="text-sm font-medium text-umss-azul underline disabled:opacity-50" onClick={() => { setStep(sectionIndex); setReview(false); }}>Editar esta sección</button></div><dl className="mt-2 space-y-2">{section.questions.filter(question => answers[question.campo] !== undefined && answers[question.campo] !== '').map(question => <div key={question.campo}><dt className="text-sm font-medium">{question.etiqueta}</dt><dd className="text-sm text-slate-600">{displayAnswer(question, answers[question.campo])}</dd></div>)}</dl></div>)}{demo && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Modo demostrativo: no se almacenarán respuestas.</p>}{submitError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{submitError}</p>}<div className="flex flex-wrap gap-3"><button disabled={submitting} className="min-h-11 rounded-lg border px-4 py-2 disabled:opacity-50" onClick={() => setReview(false)}>Editar respuestas</button>{!demo && <button disabled={submitting} className="min-h-11 rounded-lg bg-umss-azul px-5 py-2 font-semibold text-white disabled:opacity-50" onClick={() => void finishSurvey()}>{submitting ? 'Enviando encuesta…' : submitError ? 'Reintentar envío' : 'Enviar encuesta'}</button>}</div></section>;
    const pageIndex = Math.min(step, pages.length - 1);
    const page = pages[pageIndex];
    if (!page) return <p>No hay preguntas disponibles en esta versión.</p>;
    const progress = (pageIndex + 1) / pages.length * 100;
    return <section className="space-y-5" aria-live="polite"><header><p className="text-sm text-slate-600">Sección {pageIndex + 1} de {pages.length}</p><h2 className="mt-2 text-xl font-bold text-umss-azul sm:text-2xl">{title}</h2><h3 className="mt-1 text-lg font-semibold">{page.title}</h3><div className="mt-3 h-2 rounded-full bg-slate-200" role="progressbar" aria-label="Progreso de la encuesta" aria-valuenow={pageIndex + 1} aria-valuemin={1} aria-valuemax={pages.length}><div className="h-2 rounded-full bg-umss-azul transition-[width]" style={{ width: `${progress}%` }} /></div></header><div className="space-y-5">{page.questions.map(renderQuestion)}</div><nav className="flex flex-wrap justify-between gap-3"><button disabled={step === 0} onClick={() => setStep(current => Math.max(0, current - 1))} className="min-h-11 rounded-lg border px-4 disabled:opacity-40">Anterior</button>{step < pages.length - 1 ? <button onClick={() => setStep(current => Math.min(pages.length - 1, current + 1))} className="min-h-11 rounded-lg bg-umss-azul px-5 font-semibold text-white">Siguiente</button> : <button onClick={() => setReview(true)} className="min-h-11 rounded-lg bg-umss-azul px-5 font-semibold text-white">Revisar respuestas</button>}</nav></section>;
}
