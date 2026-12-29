'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpenCheck, Briefcase, Download, FileText, FlaskConical, GitCompare, SlidersHorizontal, Trash2, Users } from 'lucide-react';
import { triggerDownload } from '@/lib/cleanDatasetExport';
import { sha256 } from '@/lib/importPipeline';
import type { BaseActual } from '@/lib/simulacion/clasificacion';
import { detalleEjecucion, tituloEjecucion, type Ejecucion, type EjecucionDe, type OrigenBase } from '@/lib/simulacion/ejecuciones';
import { crearInformeSimulacion, simulacionACsv, VERSION_SIMULACION } from '@/lib/simulacion/exportacion';
import {
    BASE_INFORME, copiarMatriz, erroresContratacion, erroresMovilidad, MATRIZ_REFERENCIA, SEMILLA_INFORME,
    type ClaveEscenario, type Matriz, type ParametrosMovilidad,
} from '@/lib/simulacion/modelo';
import type { SolicitudSimulacion } from '@/lib/simulacion/solicitudes';
import { MobilityResults, ScenarioPicker } from './MobilityView';
import { AssumptionsView, ComparePicker, CompareResults, HiringPicker, HiringResults, SensitivityView } from './OtherViews';
import { Errors, RunButton, StaleNotice } from './ui';
import { useSimulador } from './useSimulador';
import { VariablesPanel, type Variables } from './VariablesPanel';

const VISTAS = [
    { id: 'movilidad', label: 'Movilidad laboral', icon: Users },
    { id: 'comparacion', label: 'Comparar escenarios', icon: GitCompare },
    { id: 'contratacion', label: 'Contratación', icon: Briefcase },
    { id: 'sensibilidad', label: 'Sensibilidad', icon: SlidersHorizontal },
    { id: 'supuestos', label: 'Supuestos y control', icon: BookOpenCheck },
] as const;
type Vista = typeof VISTAS[number]['id'];
type Resultados = { [T in Ejecucion['tipo']]?: EjecucionDe<T> };
const MAX_PRUEBAS = 30;

/** Parte de la base de datos. Sin lectura no se sustituyen los recuentos: el usuario decide qué otra base usar. */
const variablesIniciales = (base: BaseActual | null): Variables => ({
    baseTitulados: 'actual', baseEmpleadores: 'actual',
    iniciales: base?.titulados.recuentos ?? [0, 0, 0], empleadores: base?.empleadores.recuentos ?? { alta: 0, condicionada: 0, sinPrevision: 0 },
    periodos: 5, replicas: 10_000, semilla: SEMILLA_INFORME,
});
const parametrosDe = (v: Variables, claves: ClaveEscenario[], matriz: Matriz): ParametrosMovilidad => ({
    iniciales: v.iniciales, periodos: v.periodos, replicas: v.replicas, semilla: v.semilla,
    matrizPropia: claves.includes('propio') ? matriz : MATRIZ_REFERENCIA,
});
const claveEjecucion = (base: OrigenBase, solicitud: SolicitudSimulacion) => JSON.stringify([base, solicitud]);

export function SimulationScreen({ baseActual }: { baseActual: BaseActual | null }) {
    const simular = useSimulador();
    const [vista, setVista] = useState<Vista>('movilidad');
    const [variables, setVariables] = useState<Variables>(() => variablesIniciales(baseActual));
    const [clave, setClave] = useState<ClaveEscenario>('referencia');
    const [par, setPar] = useState<[ClaveEscenario, ClaveEscenario]>(['incorporacion', 'referencia']);
    const [matriz, setMatriz] = useState<Matriz>(() => copiarMatriz(MATRIZ_REFERENCIA));
    const [q, setQ] = useState(40);
    const [resultados, setResultados] = useState<Resultados>({});
    const [pruebas, setPruebas] = useState<Ejecucion[]>([]);
    const [busy, setBusy] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState('');

    const probar = useCallback(async (base: OrigenBase, solicitud: SolicitudSimulacion) => {
        setBusy(true); setError('');
        try {
            const resultado = await simular(solicitud);
            const ejecucion = { id: claveEjecucion(base, solicitud), base, tipo: solicitud.tipo, resultado } as Ejecucion;
            setResultados(previos => ({ ...previos, [ejecucion.tipo]: ejecucion }));
            setPruebas(previas => previas.some(p => p.id === ejecucion.id) ? previas : [...previas, ejecucion].slice(-MAX_PRUEBAS));
        } catch {
            setError('No se pudo completar la simulación. Vuelve a intentarlo.');
        } finally { setBusy(false); }
    }, [simular]);

    // La primera vista simula la referencia con los datos de la base, si hay respuestas clasificadas.
    const iniciada = useRef(false);
    useEffect(() => {
        if (iniciada.current) return;
        iniciada.current = true;
        const parametros = parametrosDe(variablesIniciales(baseActual), ['referencia'], MATRIZ_REFERENCIA);
        if (erroresMovilidad(parametros, ['referencia']).length) return;
        void Promise.resolve().then(() => probar('actual', { tipo: 'movilidad', clave: 'referencia', parametros }));
    }, [probar, baseActual]);

    const cambiarBase = (base: OrigenBase) => setVariables(v => ({
        ...v,
        ...(vista === 'contratacion' ? {
            baseEmpleadores: base,
            ...(base === 'informe' && { empleadores: BASE_INFORME.empleadores }),
            ...(base === 'actual' && baseActual && { empleadores: baseActual.empleadores.recuentos }),
        } : {
            baseTitulados: base,
            ...(base === 'informe' && { iniciales: BASE_INFORME.titulados }),
            ...(base === 'actual' && baseActual && { iniciales: baseActual.titulados.recuentos }),
        }),
    }));

    const solicitud: SolicitudSimulacion | null = vista === 'movilidad' ? { tipo: 'movilidad', clave, parametros: parametrosDe(variables, [clave], matriz) }
        : vista === 'comparacion' ? { tipo: 'comparacion', a: par[0], b: par[1], parametros: parametrosDe(variables, par, matriz) }
        : vista === 'contratacion' ? { tipo: 'contratacion', empleadores: variables.empleadores, q, replicas: variables.replicas, semilla: variables.semilla } : null;
    const errores = !solicitud ? (vista === 'sensibilidad' ? erroresMovilidad(parametrosDe(variables, [], matriz), []) : [])
        : solicitud.tipo === 'movilidad' ? erroresMovilidad(solicitud.parametros, [solicitud.clave])
        : solicitud.tipo === 'comparacion' ? [...erroresMovilidad(solicitud.parametros, [solicitud.a, solicitud.b]), ...(solicitud.a === solicitud.b ? ['Elige dos escenarios distintos.'] : [])]
        : erroresContratacion(solicitud.empleadores, solicitud.q, solicitud.replicas, solicitud.semilla);
    const actual = solicitud && resultados[solicitud.tipo];
    const baseEnUso = vista === 'contratacion' ? variables.baseEmpleadores : variables.baseTitulados;
    const desactualizado = Boolean(solicitud && actual && actual.id !== claveEjecucion(baseEnUso, solicitud));

    const descargar = async (formato: 'pdf' | 'csv') => {
        setExporting(true); setError('');
        try {
            const generadoUTC = new Date().toISOString();
            const huella = await sha256(JSON.stringify({ pruebas, baseActual }));
            const nombre = `Simulacion_Laboral_UMSS_${generadoUTC.slice(0, 10)}_${huella.slice(0, 12)}`;
            if (formato === 'csv') { triggerDownload(simulacionACsv(pruebas, baseActual), 'text/csv;charset=utf-8', `${nombre}.csv`); return; }
            const { reportModelToPdf } = await import('@/lib/academicPdf');
            const escudo = await fetch('/brand/escudo-umss.jpg');
            if (!escudo.ok) throw new Error('No se pudo cargar el escudo institucional.');
            const bytes = await reportModelToPdf(crearInformeSimulacion(pruebas, baseActual), {
                generadoUTC, huella, version: VERSION_SIMULACION,
                portada: 'Informe de simulación', pie: 'Resultados hipotéticos para el informe del equipo', encabezado: 'Simulación laboral',
                asunto: 'Escenarios simulados de movilidad laboral y contratación',
                palabrasClave: ['UMSS', 'simulación', 'Monte Carlo', 'cadenas de Markov', 'movilidad laboral'],
                nota: 'Las probabilidades son supuestos de diseño. Los resultados deben leerse junto con el alcance del modelo.',
                productor: figuras => `Sistema de Encuestas - ${figuras} figuras de simulación`,
            }, new Uint8Array(await escudo.arrayBuffer()));
            triggerDownload(new Uint8Array(bytes), 'application/pdf', `${nombre}.pdf`);
        } catch {
            setError('No se pudo preparar la descarga. Las pruebas siguen disponibles; vuelve a intentarlo.');
        } finally { setExporting(false); }
    };

    const sinDescarga = exporting || busy || pruebas.length === 0;
    return <div className="mx-auto max-w-7xl space-y-6 px-3 py-6 sm:px-6 sm:py-8 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
                <h1 className="flex items-center gap-2 text-xl font-extrabold text-umss-azul sm:text-2xl"><FlaskConical aria-hidden="true" className="h-6 w-6 shrink-0 text-umss-rojo sm:h-7 sm:w-7" />Simulación laboral</h1>
                <p className="mt-1 text-xs text-slate-600 sm:text-sm">Prueba escenarios de empleo y contratación a partir de las respuestas importadas en la base de datos.</p>
            </div>
            <div className="flex gap-2">
                <button type="button" disabled={sinDescarga} onClick={() => void descargar('csv')} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-400 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:flex-initial sm:text-sm"><Download aria-hidden="true" className="h-4 w-4" />CSV</button>
                <button type="button" disabled={sinDescarga} onClick={() => void descargar('pdf')} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-umss-azul px-4 py-2.5 text-xs font-bold text-white shadow transition-colors hover:bg-blue-900 disabled:opacity-50 sm:flex-initial sm:text-sm"><FileText aria-hidden="true" className="h-4 w-4" />{exporting ? 'Preparando…' : 'Descargar PDF'}</button>
            </div>
        </header>

        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-slate-800"><strong>Resultados hipotéticos.</strong> Las probabilidades son supuestos del equipo, no mediciones del mercado laboral. Un periodo no equivale a un año.</p>

        <nav aria-label="Secciones de la simulación" className="sticky top-[4.75rem] z-20 grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-md backdrop-blur max-sm:static sm:grid-cols-3 lg:flex">
            {VISTAS.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={vista === id ? 'page' : undefined} onClick={() => { setVista(id); setError(''); }}
                className={`flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-xl border px-2 py-3 text-center text-xs font-semibold transition-colors sm:px-3 sm:text-sm lg:flex-1 ${vista === id ? 'border-umss-azul bg-umss-azul text-white shadow-sm' : 'border-transparent bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-950'}`}>
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" /><span>{label}</span>
            </button>)}
        </nav>

        {vista !== 'supuestos' && <VariablesPanel variables={variables} onChange={c => setVariables(v => ({ ...v, ...c }))} onBase={cambiarBase} baseActual={baseActual}
            modo={vista === 'contratacion' ? 'empleadores' : vista === 'sensibilidad' ? 'sensibilidad' : 'titulados'} />}
        {vista === 'movilidad' && <ScenarioPicker clave={clave} onClave={setClave} matriz={matriz} onMatriz={setMatriz} periodos={variables.periodos} />}
        {vista === 'comparacion' && <ComparePicker a={par[0]} b={par[1]} onA={a => setPar([a, par[1]])} onB={b => setPar([par[0], b])} matriz={matriz} onMatriz={setMatriz} />}
        {vista === 'contratacion' && <HiringPicker q={q} onQ={setQ} />}
        <Errors items={errores} />
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        {solicitud && <RunButton busy={busy} disabled={errores.length > 0} onClick={() => void probar(baseEnUso, solicitud)}>{vista === 'comparacion' ? 'Comparar escenarios' : vista === 'contratacion' ? 'Simular contratación' : 'Simular escenario'}</RunButton>}
        {desactualizado && !busy && <StaleNotice />}

        <div aria-live="polite" aria-busy={busy} className={busy ? 'opacity-60' : undefined}>
            {vista === 'movilidad' && resultados.movilidad && <MobilityResults ejecucion={resultados.movilidad} />}
            {vista === 'comparacion' && resultados.comparacion && <CompareResults ejecucion={resultados.comparacion} />}
            {vista === 'contratacion' && resultados.contratacion && <HiringResults ejecucion={resultados.contratacion} />}
        </div>
        {vista === 'sensibilidad' && errores.length === 0 && <SensitivityView iniciales={variables.iniciales} periodos={variables.periodos} />}
        {vista === 'supuestos' && <AssumptionsView simular={simular} baseActual={baseActual} />}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="pruebas-title">
            <h2 id="pruebas-title" className="font-semibold text-slate-900">Escenarios probados ({pruebas.length})</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">El PDF y el CSV incluyen todas estas pruebas. Se conservan mientras la página siga abierta, hasta un máximo de {MAX_PRUEBAS}.</p>
            {pruebas.length === 0 ? <p className="mt-4 text-sm text-slate-600">Simula un escenario para añadirlo.</p> : <ul className="mt-3 divide-y divide-slate-100">{pruebas.map(p => <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0"><p className="text-sm font-medium text-slate-900">{tituloEjecucion(p)}</p><p className="mt-0.5 text-xs leading-relaxed text-slate-600">{detalleEjecucion(p)}</p></div>
                <button type="button" onClick={() => setPruebas(previas => previas.filter(x => x.id !== p.id))} aria-label={`Quitar ${tituloEjecucion(p)}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-red-700"><Trash2 aria-hidden="true" className="h-4 w-4" /></button>
            </li>)}</ul>}
        </section>
    </div>;
}
