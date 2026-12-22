'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from 'lucide-react';
import type { InstrumentoPublico } from '@/lib/encuestas/tipos';
import GraduateQuestionnaire from './GraduateQuestionnaire';

type Phase = 'loading' | 'available' | 'accepted' | 'rejected' | 'error';

export default function ConsentScreen({ codigo }: { codigo: string }) {
    const router = useRouter();
    const [phase, setPhase] = useState<Phase>('loading');
    const [instrument, setInstrument] = useState<InstrumentoPublico | null>(null);
    const [checked, setChecked] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 10_000);
        fetch(`/api/encuestas/${encodeURIComponent(codigo)}`, { cache: 'no-store', signal: controller.signal })
            .then(async response => {
                if (!response.ok) throw new Error('not_available');
                const data = await response.json() as { encuesta: InstrumentoPublico };
                setInstrument(data.encuesta);
                setPhase('available');
            })
            .catch(() => { if (!controller.signal.aborted) setPhase('error'); })
            .finally(() => window.clearTimeout(timeout));
        return () => { window.clearTimeout(timeout); controller.abort(); };
    }, [codigo]);

    const population = instrument?.poblacion ?? (codigo === 'encuesta-empleadores' ? 'encuesta_empleadores' : 'encuesta_titulados');
    const isEmployer = population === 'encuesta_empleadores';
    const title = isEmployer ? 'Encuesta a empleadores' : 'Encuesta a titulados';
    const accept = () => { if (checked && instrument) setPhase('accepted'); };

    return <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-5 sm:px-6">
        {phase === 'loading' && <div role="status" className="flex min-h-48 flex-col items-center justify-center gap-3 text-slate-700"><LoaderCircle aria-hidden="true" className="h-8 w-8 animate-spin text-umss-azul" /><span>Cargando encuesta</span></div>}
        {phase === 'error' && <section role="alert" className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm"><h1 className="text-xl font-bold text-umss-azul">Encuesta no disponible</h1><p className="mt-2 text-slate-600">No se pudo cargar la encuesta. Intente nuevamente más tarde.</p><button type="button" onClick={() => router.push('/encuestas')} className="mt-5 min-h-11 rounded-lg border border-slate-300 px-5 font-semibold">Volver al inicio</button></section>}
        {phase === 'rejected' && <section role="status" className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm"><h1 className="text-xl font-bold text-umss-azul">Gracias por revisar la invitación</h1><p className="mt-2 text-slate-600">No se guardaron respuestas.</p><button type="button" onClick={() => router.push('/encuestas')} className="mt-5 min-h-11 rounded-lg border border-slate-300 px-5 font-semibold">Volver al inicio</button></section>}
        {instrument && phase === 'available' && <section className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm sm:p-7">
            <h1 className="text-2xl font-bold text-umss-azul sm:text-3xl">{title}</h1>
            <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-slate-700">{isEmployer
                ? 'El objetivo de esta encuesta es conocer las competencias profesionales y las necesidades del mercado laboral en Ingeniería de Sistemas.'
                : 'El objetivo de esta encuesta es conocer la situación laboral y las necesidades de formación de los titulados de Ingeniería de Sistemas.'}</p>
            <div className="mt-3 space-y-1 text-sm leading-6 text-slate-600"><p>Su participación es voluntaria.</p><p>Las respuestas no se almacenan.</p></div>
            <label className="mx-auto mt-5 flex max-w-xl cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 text-left text-sm leading-6 text-slate-800"><input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-blue-900" /><span>Acepto participar voluntariamente en esta encuesta.</span></label>
            <div className="mx-auto mt-5 flex w-full max-w-xl flex-col-reverse gap-3 sm:flex-row sm:justify-end"><button type="button" onClick={() => router.push('/encuestas')} className="min-h-11 rounded-lg border border-slate-300 px-5 font-semibold text-slate-700">Cancelar</button><button type="button" disabled={!checked} onClick={accept} className="min-h-11 rounded-lg bg-umss-azul px-5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Comenzar encuesta</button></div>
        </section>}
        {instrument && phase === 'accepted' && <GraduateQuestionnaire definition={instrument.definicion} />}
    </main>;
}
