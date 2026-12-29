'use client';
import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Indicator } from '@/components/dashboard/AnalyticsUI';
import type { BaseActual } from '@/lib/simulacion/clasificacion';
import { conSigno, decimal, detalleEjecucion, entero, type EjecucionDe } from '@/lib/simulacion/ejecuciones';
import {
    BASE_INFORME, copiarMatriz, ESCENARIOS, ESTADOS, MATRIZ_REFERENCIA, mediaContratacion, NIVELES_DO, NIVELES_OD, nombreEscenario, SEMILLA_INFORME,
    sensibilidadConjunta, sensibilidadLocal, type ClaveEscenario, type Matriz, type Vector,
} from '@/lib/simulacion/modelo';
import { GENERADOR, type ResultadoMovilidad } from '@/lib/simulacion/monteCarlo';
import { TABLA_H1, TOLERANCIA_MEDIA } from '@/lib/simulacion/publicados';
import { MatrixEditor } from './MobilityView';
import { campo, Card, DataTable, EstadoLabel, MatrixTable, RunButton } from './ui';
import type { useSimulador } from './useSimulador';

export function ComparePicker({ a, b, onA, onB, matriz, onMatriz }: { a: ClaveEscenario; b: ClaveEscenario; onA: (c: ClaveEscenario) => void; onB: (c: ClaveEscenario) => void; matriz: Matriz; onMatriz: (m: Matriz) => void }) {
    return <Card title="Escenarios que se comparan" description="Se empareja cada trayectoria del primero con una del segundo, generadas de forma independiente, y se restan los recuentos finales.">
        <div className="grid gap-4 sm:grid-cols-2">{([['Primer escenario', a, onA], ['Segundo escenario', b, onB]] as const).map(([label, valor, cambiar]) => <label key={label} className="block text-xs font-semibold text-slate-700">{label}
            <select value={valor} onChange={e => cambiar(e.target.value as ClaveEscenario)} className={`${campo} font-normal`}>{ESCENARIOS.map(e => <option key={e.clave} value={e.clave}>{e.nombre}</option>)}</select>
        </label>)}</div>
        {(a === 'propio' || b === 'propio') && <div className="mt-5"><MatrixEditor matriz={matriz} onChange={onMatriz} /></div>}
    </Card>;
}

export function CompareResults({ ejecucion }: { ejecucion: EjecucionDe<'comparacion'> }) {
    const { a, b, estados, parametros } = ejecucion.resultado, [na, nb] = [a, b].map(nombreEscenario), d = estados[1];
    return <section className="space-y-5" aria-labelledby="resultado-comparacion">
        <header><h2 id="resultado-comparacion" className="text-xl font-bold tracking-tight text-slate-900">Resultado: {na} frente a {nb}</h2><p className="mt-1 text-sm text-slate-600">{detalleEjecucion(ejecucion)}</p></header>
        <p className="rounded-xl border-l-4 border-umss-azul bg-blue-50 p-4 text-sm leading-relaxed text-slate-900">«{na}» deja menos personas sin trabajo que «{nb}» en el {decimal(d.menor, 1)} % de los pares, la misma cantidad en el {decimal(d.igual, 1)} % y más en el {decimal(d.mayor, 1)} %.</p>
        <Card title={`Diferencia en el periodo ${parametros.periodos}`} description={`Personas de «${na}» menos personas de «${nb}».`}>
            <DataTable caption="Diferencias entre pares de trayectorias" headers={['Estado', 'Media', 'P5 a P95', 'Menor', 'Igual', 'Mayor']}
                rows={estados.map((x, j) => ({ key: ESTADOS[j].sigla, cells: [<EstadoLabel key="e" indice={j} />, conSigno(x.media), `${entero(x.p5)} a ${entero(x.p95)}`, ...[x.menor, x.igual, x.mayor].map(v => `${decimal(v, 1)} %`)] }))} />
        </Card>
    </section>;
}

export function HiringPicker({ q, onQ }: { q: number; onQ: (q: number) => void }) {
    return <Card title="Probabilidad de que se cumpla la condición (q)" description="Las organizaciones con respuesta condicionada contratarían si crecen o tienen nuevos proyectos. q es un supuesto común a todas ellas.">
        <label className="flex items-center justify-between gap-3 text-sm text-slate-700" htmlFor="q-contratacion">Valor de q <span className="rounded-lg bg-blue-50 px-3 py-1 font-semibold text-umss-azul">{q} %</span></label>
        <input id="q-contratacion" type="range" min={0} max={100} step={1} value={q} aria-valuetext={`${q} %`} onChange={e => onQ(Number(e.target.value))} className="mt-4 w-full accent-[#003770]" />
    </Card>;
}

export function HiringResults({ ejecucion }: { ejecucion: EjecucionDe<'contratacion'> }) {
    const { empleadores: x, elegida: e, niveles } = ejecucion.resultado, n = x.alta + x.condicionada + x.sinPrevision;
    const filas = niveles.some(v => v.q === e.q) ? niveles : [...niveles, e].sort((a, b) => a.q - b.q);
    return <section className="space-y-5" aria-labelledby="resultado-contratacion">
        <header><h2 id="resultado-contratacion" className="text-xl font-bold tracking-tight text-slate-900">Resultado: q = {e.q} %</h2><p className="mt-1 text-sm text-slate-600">{detalleEjecucion(ejecucion)}</p></header>
        <div className="grid gap-4 sm:grid-cols-3">
            <Indicator label="Media teórica" value={decimal(e.teorica)} unit="organizaciones" detail={`${entero(x.alta)} con alta intención más el ${e.q} % de ${entero(x.condicionada)} condicionadas.`} />
            <Indicator label="Media simulada" value={decimal(e.media)} unit="organizaciones" detail={`Desviación estándar entre réplicas: ${decimal(e.desviacion)}.`} />
            <Indicator label="Percentiles 5 a 95" value={`${entero(e.p5)} a ${entero(e.p95)}`} detail={`De ${entero(n)} organizaciones clasificadas. Límites posibles: ${entero(x.alta)} y ${entero(x.alta + x.condicionada)}.`} />
        </div>
        <Card title="Organizaciones con alta intención según q" description="Barra: media simulada sobre el total de organizaciones. No indica cuántas vacantes se abrirán.">
            <div className="space-y-4" aria-hidden="true">{filas.map(f => <div key={f.q}>
                <div className="mb-1.5 flex justify-between gap-3 text-sm"><span className={f.q === e.q ? 'font-semibold text-slate-900' : 'text-slate-700'}>q = {f.q} %{f.q === e.q && ' · elegido'}</span><span className="font-semibold tabular-nums text-slate-900">{decimal(f.media)}</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${f.q === e.q ? 'bg-umss-azul' : 'bg-teal-600'}`} style={{ width: `${f.media / n * 100}%` }} /></div>
            </div>)}</div>
            <div className="mt-6"><DataTable caption="Organizaciones con alta intención según q" headers={['q', 'Media teórica', 'Media simulada', 'Desviación', 'P5', 'P95']}
                rows={filas.map(f => ({ key: String(f.q), strong: f.q === e.q, cells: [`${f.q} %`, decimal(f.teorica), decimal(f.media), decimal(f.desviacion), entero(f.p5), entero(f.p95)] }))} /></div>
        </Card>
    </section>;
}

export function SensitivityView({ iniciales, periodos }: { iniciales: Vector; periodos: number }) {
    const local = sensibilidadLocal(iniciales, periodos), conjunta = sensibilidadConjunta(iniciales, periodos);
    const extremos = local.flatMap(f => [f.resultadoBajo, f.resultadoAlto]), min = Math.min(...extremos), max = Math.max(...extremos), rango = max - min || 1;
    const valores = conjunta.flat(), cmin = Math.min(...valores), crango = Math.max(...valores) - cmin || 1;
    const mayor = local.reduce((a, b) => b.amplitud > a.amplitud ? b : a);
    const transicion = (f: { origen: number; destino: number }) => `${ESTADOS[f.origen].nombre} a ${ESTADOS[f.destino].nombre.toLowerCase()}`;
    const textoPeriodo = `en el periodo ${periodos}`;
    return <div className="space-y-5">
        <Card title="Efecto de cada probabilidad" description={`Personas sin trabajo ${textoPeriodo} al variar cada probabilidad de referencia hasta cinco puntos. El cambio se compensa con la permanencia del mismo estado. Medias teóricas.`}>
            <p className="mb-5 rounded-xl border-l-4 border-umss-azul bg-blue-50 p-4 text-sm text-slate-900">La transición con mayor efecto es «{transicion(mayor)}»: cambia el resultado en {decimal(mayor.amplitud)} personas.</p>
            <div className="space-y-4" aria-hidden="true">{local.map(f => {
                const desde = Math.min(f.resultadoBajo, f.resultadoAlto), hasta = Math.max(f.resultadoBajo, f.resultadoAlto);
                return <div key={transicion(f)}><div className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-700">{transicion(f)}</span><span className="tabular-nums text-slate-900">{decimal(desde)} a {decimal(hasta)}</span></div>
                    <div className="relative h-2.5 rounded-full bg-slate-100"><div className="absolute h-full min-w-1 rounded-full bg-umss-azul" style={{ left: `${(desde - min) / rango * 99}%`, width: `${(hasta - desde) / rango * 99}%` }} /></div></div>;
            })}</div>
            <div className="mt-6"><DataTable caption="Sensibilidad de cada probabilidad" minWidth="min-w-[42rem]" headers={['Transición', 'Base', 'Valor bajo', 'Resultado', 'Valor alto', 'Resultado', 'Amplitud']}
                rows={local.map(f => ({ key: transicion(f), strong: f === mayor, cells: [transicion(f), ...[f.base, f.bajo, f.resultadoBajo, f.alto, f.resultadoAlto, f.amplitud].map(v => decimal(v))] }))} /></div>
        </Card>
        <Card title="Dos probabilidades a la vez" description={`Personas sin trabajo ${textoPeriodo}. Un tono más oscuro indica más personas sin trabajo.`}>
            <div className="custom-scrollbar overflow-x-auto rounded-xl border border-slate-300" tabIndex={0} role="region" aria-label="Sensibilidad conjunta"><table className="w-full min-w-[36rem] text-sm text-slate-900">
                <caption className="sr-only">Personas sin trabajo según la incorporación y la pérdida de empleo</caption>
                <thead className="bg-umss-azul text-white"><tr><th scope="col" rowSpan={2} className="px-3 py-3 text-left text-xs">De sin trabajo a organización</th><th scope="colgroup" colSpan={5} className="px-3 pt-3 text-center text-xs">De organización a sin trabajo</th></tr>
                    <tr>{NIVELES_OD.map(v => <th key={v} scope="col" className="px-3 py-2 text-center text-xs">{decimal(v)}</th>)}</tr></thead>
                <tbody>{conjunta.map((fila, i) => <tr key={i} className="border-t border-white"><th scope="row" className="bg-slate-100 px-3 py-3 text-left">{decimal(NIVELES_DO[i])}</th>
                    {fila.map((v, j) => {
                        const nivel = (v - cmin) / crango, base = NIVELES_DO[i] === MATRIZ_REFERENCIA[1][0] && NIVELES_OD[j] === MATRIZ_REFERENCIA[0][1];
                        return <td key={j} className={`px-3 py-3 text-center tabular-nums ${nivel > 0.6 ? 'text-white' : 'text-slate-900'} ${base ? 'font-bold ring-2 ring-inset ring-umss-rojo' : ''}`} style={{ backgroundColor: `rgb(${Math.round(230 - 230 * nivel)} ${Math.round(238 - 183 * nivel)} ${Math.round(247 - 135 * nivel)})` }}>{decimal(v)}{base && <span className="sr-only"> (referencia)</span>}</td>;
                    })}</tr>)}</tbody>
            </table></div>
            <p className="mt-3 text-xs text-slate-600">El recuadro rojo señala las probabilidades de referencia.</p>
        </Card>
    </div>;
}

export function AssumptionsView({ simular, baseActual }: { simular: ReturnType<typeof useSimulador>; baseActual: BaseActual | null }) {
    const [filas, setFilas] = useState<ResultadoMovilidad[] | null>(null), [extremos, setExtremos] = useState<number[]>([]);
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    const comprobar = async () => {
        setBusy(true); setError('');
        try {
            const parametros = { iniciales: [...BASE_INFORME.titulados] as Vector, periodos: 5, replicas: 10_000, semilla: SEMILLA_INFORME, matrizPropia: copiarMatriz(MATRIZ_REFERENCIA) };
            const [contratacion, ...movilidad] = await Promise.all([
                simular({ tipo: 'contratacion', empleadores: BASE_INFORME.empleadores, q: 40, replicas: 10_000, semilla: SEMILLA_INFORME }),
                ...TABLA_H1.map(f => simular({ tipo: 'movilidad', clave: f.clave, parametros })),
            ]);
            setFilas(movilidad); setExtremos([contratacion.niveles[0].media, contratacion.niveles[5].media]);
        } catch { setError('No se pudo completar la comprobación. Vuelve a intentarlo.'); } finally { setBusy(false); }
    };
    const { alta, condicionada } = BASE_INFORME.empleadores;
    const contratacionCorrecta = extremos[0] === alta && extremos[1] === alta + condicionada;
    const t = baseActual?.titulados.recuentos, x = baseActual?.empleadores.recuentos;
    return <div className="space-y-5">
        <Card title="Comprobación con el informe" description={`No usa la base de datos: ejecuta los cinco escenarios con 179 titulados, 10.000 réplicas y semilla ${SEMILLA_INFORME}, y los contrasta con la tabla H1. Se admite una diferencia de ${decimal(TOLERANCIA_MEDIA)} personas entre la media simulada y la teórica.`}>
            <RunButton busy={busy} disabled={false} onClick={comprobar}>Comprobar el modelo</RunButton>
            {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
            {filas && <div className="mt-5 space-y-3" aria-live="polite">
                <DataTable caption="Personas sin trabajo en el quinto periodo" minWidth="min-w-[46rem]" headers={['Escenario', 'Teórica (informe)', 'Teórica (aplicación)', 'Simulada (informe)', 'Simulada (aplicación)', 'Mayor diferencia', 'Control']}
                    rows={TABLA_H1.map((p, i) => {
                        const r = filas[i], d = r.periodos[5], correcto = r.diferenciaMaxima < TOLERANCIA_MEDIA && d.teorica[1].toFixed(2) === p.teorica.toFixed(2);
                        return { key: p.clave, cells: [nombreEscenario(p.clave), decimal(p.teorica), decimal(d.teorica[1]), decimal(p.simulada), decimal(d.media[1]), decimal(r.diferenciaMaxima, 4), <Control key="c" ok={correcto} />] };
                    })} />
                <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">Contratación con q de 0 % y 100 %: {entero(extremos[0])} y {entero(extremos[1])} organizaciones. <Control ok={contratacionCorrecta} /></p>
            </div>}
            <p className="mt-4 text-xs leading-relaxed text-slate-600">Las medias simuladas varían unas décimas respecto al informe porque la aplicación usa el generador {GENERADOR} y el informe usó NumPy. Las medias teóricas no dependen de los sorteos.</p>
        </Card>
        <div className="grid items-start gap-5 lg:grid-cols-2">
            <Card title="Probabilidades de referencia" description="Valores supuestos por periodo. Cada fila suma 1."><MatrixTable matriz={MATRIZ_REFERENCIA} caption="Probabilidades de referencia" /></Card>
            <Card title="Origen de los valores"><ul className="space-y-3 text-sm leading-relaxed text-slate-700">
                <li><strong>De la base de datos:</strong> {t && x ? `${t[0]}, ${t[1]} y ${t[2]} titulados; ${x.alta}, ${x.condicionada} y ${x.sinPrevision} empleadores.` : 'no se pudo leer.'}</li>
                <li><strong>Del Informe 2026, para la comprobación:</strong> 136, 27 y 16 titulados; 23, 45 y 12 empleadores.</li>
                <li><strong>Supuestos del equipo:</strong> las probabilidades de cambio, los escenarios y el valor de q.</li>
                <li><strong>Decisiones de diseño:</strong> cinco periodos, 10.000 réplicas y la semilla.</li>
            </ul></Card>
        </div>
        <Card title="Cómo interpretar los resultados"><ul className="space-y-3 text-sm leading-relaxed text-slate-700">
            <li>Cada réplica sortea el destino de las personas de los tres estados y luego actualiza los totales. Nadie cambia de estado dos veces en un periodo.</li>
            <li>Un periodo es un paso de cálculo. No equivale a un año.</li>
            <li>La encuesta se tomó en un solo momento, por lo que no permite estimar las transiciones reales. Los resultados comparan supuestos y no pronostican el mercado laboral.</li>
            <li>«Sin trabajo» conserva el sentido de la pregunta y no exige que la persona busque empleo.</li>
            <li>La contratación se calcula como alta intención + condicionadas × q.{x && ` Con los datos actuales y q = 40 % se esperan ${entero(mediaContratacion(x, 40))} organizaciones, sin asignarles vacantes.`}</li>
        </ul></Card>
    </div>;
}

const Control = ({ ok }: { ok: boolean }) => <span className={`inline-flex items-center gap-1 text-xs font-semibold ${ok ? 'text-emerald-800' : 'text-red-800'}`}>{ok ? <CheckCircle2 aria-hidden="true" className="h-4 w-4" /> : <XCircle aria-hidden="true" className="h-4 w-4" />}{ok ? 'Conforme' : 'Revisar'}</span>;
