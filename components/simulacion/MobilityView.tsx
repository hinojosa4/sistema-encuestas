'use client';
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Indicator } from '@/components/dashboard/AnalyticsUI';
import { conSigno, decimal, detalleEjecucion, entero, type EjecucionDe } from '@/lib/simulacion/ejecuciones';
import { COLORES_ESTADO, nombreTramo, tramosDeMatriz } from '@/lib/simulacion/exportacion';
import { cambiarTransicion, ESCENARIOS, ESTADOS, nombreEscenario, reglaEscenario, total, type ClaveEscenario, type Matriz } from '@/lib/simulacion/modelo';
import type { ResultadoMovilidad } from '@/lib/simulacion/monteCarlo';
import { campo, Card, DataTable, EstadoLabel, MatrixTable, NumberField } from './ui';

export function ScenarioPicker({ clave, onClave, matriz, onMatriz, periodos }: {
    clave: ClaveEscenario; onClave: (c: ClaveEscenario) => void; matriz: Matriz; onMatriz: (m: Matriz) => void; periodos: number;
}) {
    return <Card title="Escenario" description="Cinco escenarios del informe y uno propio con probabilidades editables.">
        <label className="block text-xs font-semibold text-slate-700">Escenario que se probará
            <select value={clave} onChange={e => onClave(e.target.value as ClaveEscenario)} className={`${campo} font-normal`}>
                {ESCENARIOS.map(e => <option key={e.clave} value={e.clave}>{e.nombre}</option>)}
            </select>
        </label>
        <p className="mt-3 text-sm leading-relaxed text-slate-700">{reglaEscenario(clave)}</p>
        <div className="mt-4">{clave === 'propio' ? <MatrixEditor matriz={matriz} onChange={onMatriz} /> : <div className="grid gap-4 lg:grid-cols-2">
            {tramosDeMatriz(clave, periodos, matriz).map(t => <div key={t.desde} className="min-w-0"><p className="mb-2 text-xs font-semibold text-slate-700">Probabilidades · {nombreTramo(t)}</p><MatrixTable matriz={t.matriz} caption={`Probabilidades, ${nombreTramo(t)}`} /></div>)}
        </div>}</div>
    </Card>;
}

export function MatrixEditor({ matriz, onChange }: { matriz: Matriz; onChange: (m: Matriz) => void }) {
    return <div>
        <p className="mb-3 text-xs leading-relaxed text-slate-600">Cambia las salidas de cada estado. La permanencia se ajusta sola para que la fila sume 1.</p>
        <div className="grid gap-4 lg:grid-cols-3">{matriz.map((fila, i) => <fieldset key={i} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <legend className="px-1 text-xs font-semibold text-slate-800">Desde <EstadoLabel indice={i} /></legend>
            <div className="grid grid-cols-2 gap-3">
                {fila.map((x, j) => i === j ? null : <NumberField key={j} label={`A ${ESTADOS[j].nombre.toLowerCase()}`} value={x} max={1} step={0.01} onChange={v => onChange(cambiarTransicion(matriz, i, j, v))} />)}
            </div>
            <p className="mt-3 text-xs text-slate-600">Permanece: <strong className="tabular-nums text-slate-900">{Number.isFinite(fila[i]) ? decimal(fila[i]) : '—'}</strong></p>
        </fieldset>)}</div>
    </div>;
}

export function MobilityResults({ ejecucion }: { ejecucion: EjecucionDe<'movilidad'> }) {
    const r = ejecucion.resultado, n = r.parametros.periodos, ultimo = r.periodos[n], inicial = r.parametros.iniciales;
    const diferencia = ultimo.teorica[1] - ultimo.referencia[1], nombre = nombreEscenario(r.clave);
    return <section className="space-y-5" aria-labelledby="resultado-movilidad">
        <header><h2 id="resultado-movilidad" className="text-xl font-bold tracking-tight text-slate-900">Resultado: {nombre}</h2><p className="mt-1 text-sm text-slate-600">{detalleEjecucion(ejecucion)}</p></header>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {ESTADOS.map((s, j) => <Indicator key={s.sigla} label={`${s.nombre} al periodo ${n}`} value={decimal(ultimo.media[j])} unit="personas"
                detail={<>Media teórica: {decimal(ultimo.teorica[j])} · P5 a P95: {entero(ultimo.p5[j])} a {entero(ultimo.p95[j])}<br />Inicio: {entero(inicial[j])}</>} />)}
            <Indicator label="Sin trabajo frente a la referencia" value={conSigno(diferencia)} unit="personas"
                detail={<>Diferencia de medias teóricas. El {decimal(r.mejora, 1)} % de las réplicas termina con menos personas sin trabajo que al inicio.</>} />
        </div>
        <Card title="Trayectoria por estado" description="Personas en cada periodo. Cada gráfico usa su propia escala vertical.">
            <ChartLegend />
            <div className="mt-4 grid gap-5 lg:grid-cols-3">{ESTADOS.map((s, j) => <StateChart key={s.sigla} resultado={r} indice={j} />)}</div>
        </Card>
        <div className="grid items-start gap-5 lg:grid-cols-2">
            <Card title="Distribución del grupo sin trabajo" description={`Número de réplicas que terminan con cada cantidad de personas sin trabajo en el periodo ${n}.`}><FinalDistribution resultado={r} /></Card>
            <Card title="Convergencia" description="Media de personas sin trabajo en el último periodo al aumentar las réplicas.">
                <DataTable caption="Convergencia de la media" minWidth="min-w-[20rem]" headers={['Réplicas', 'Media', 'Error estándar']}
                    rows={[...r.convergencia.map(c => ({ key: String(c.replicas), cells: [entero(c.replicas), decimal(c.media), decimal(c.error)] })), { key: 'teorica', strong: true, cells: ['Media teórica', decimal(ultimo.teorica[1]), '—'] }]} />
                <p className="mt-3 text-xs leading-relaxed text-slate-600">Mayor diferencia entre la media simulada y la teórica, en los tres estados y todos los periodos: {decimal(r.diferenciaMaxima, 4)} personas. En cada réplica se conservan los {entero(total(inicial))} titulados.</p>
            </Card>
        </div>
        <Card title="Valores por periodo" description="Media simulada, percentiles 5 y 95 y media teórica.">
            <DataTable textColumns={2} caption="Valores por periodo y estado" minWidth="min-w-[44rem]" headers={['Periodo', 'Estado', 'Media simulada', 'P5', 'P95', 'Media teórica', 'Referencia', 'Diferencia']}
                rows={r.periodos.flatMap(f => ESTADOS.map((s, j) => ({ key: `${f.periodo}-${s.sigla}`, strong: f.periodo === n, cells: [f.periodo || 'Inicial', <EstadoLabel key="e" indice={j} />, decimal(f.media[j]), entero(f.p5[j]), entero(f.p95[j]), decimal(f.teorica[j]), decimal(f.referencia[j]), conSigno(f.teorica[j] - f.referencia[j])] })))} />
        </Card>
    </section>;
}

const ChartLegend = () => <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700">
    <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-0.5 w-5 bg-slate-700" />Media simulada</span>
    <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3 w-5 rounded-sm bg-slate-200" />Percentiles 5 a 95</span>
    <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-5 border-t-2 border-dashed border-slate-500" />Referencia (media teórica)</span>
</div>;

const tooltip = { contentStyle: { borderRadius: 12, borderColor: '#e2e8f0', fontSize: 12 }, labelStyle: { color: '#0f172a', fontWeight: 600 }, itemStyle: { color: '#334155' } };

function StateChart({ resultado: r, indice: j }: { resultado: ResultadoMovilidad; indice: number }) {
    const color = COLORES_ESTADO[j];
    const datos = r.periodos.map(f => ({ periodo: f.periodo || 'Inicio', banda: [f.p5[j], f.p95[j]], media: f.media[j], referencia: f.referencia[j] }));
    const extremos = datos.flatMap(d => [...d.banda, d.media, d.referencia]), menor = Math.min(...extremos), mayor = Math.max(...extremos);
    const paso = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(p => (mayor - menor) / p <= 6) ?? 2000;
    const inicio = Math.max(0, Math.floor((menor - paso / 4) / paso) * paso), fin = Math.ceil((mayor + paso / 4) / paso) * paso;
    const marcas = Array.from({ length: Math.round((fin - inicio) / paso) + 1 }, (_, i) => inicio + i * paso);
    return <figure className="min-w-0"><figcaption className="mb-2 text-sm font-semibold text-slate-900"><EstadoLabel indice={j} /></figcaption>
        <div className="h-60"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={datos} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="periodo" fontSize={11} tickLine={false} stroke="#64748b" />
            <YAxis fontSize={11} tickLine={false} axisLine={false} stroke="#64748b" domain={[inicio, fin]} ticks={marcas} />
            <Tooltip {...tooltip} labelFormatter={v => v === 'Inicio' ? 'Inicio' : `Periodo ${v}`} formatter={v => Array.isArray(v) ? v.map(x => entero(Number(x))).join(' a ') : decimal(Number(v))} />
            <Area dataKey="banda" name="P5 a P95" stroke="none" fill={color} fillOpacity={0.15} isAnimationActive={false} activeDot={false} />
            <Line dataKey="referencia" name="Referencia" stroke="#64748b" strokeWidth={1.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            <Line dataKey="media" name="Media simulada" stroke={color} strokeWidth={2} dot={{ r: 4, fill: color, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
        </ComposedChart></ResponsiveContainer></div>
    </figure>;
}

function FinalDistribution({ resultado: r }: { resultado: ResultadoMovilidad }) {
    const conteos = new Map(r.distribucion.map(d => [d.valor, d.replicas])), primero = r.distribucion[0].valor, ultimo = r.distribucion.at(-1)!.valor;
    // Con poblaciones grandes se agrupan valores contiguos para que las barras sigan siendo legibles.
    const ancho = Math.max(1, Math.ceil((ultimo - primero + 1) / 60));
    const datos = Array.from({ length: Math.ceil((ultimo - primero + 1) / ancho) }, (_, i) => {
        const desde = primero + i * ancho, valores = Array.from({ length: ancho }, (_, k) => conteos.get(desde + k) ?? 0);
        return { valor: ancho === 1 ? String(desde) : `${desde}–${desde + ancho - 1}`, replicas: valores.reduce((s, x) => s + x, 0) };
    });
    const media = r.periodos[r.parametros.periodos].media[1], posicion = datos[Math.min(datos.length - 1, Math.max(0, Math.floor((Math.round(media) - primero) / ancho)))].valor;
    return <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={datos} margin={{ top: 22, right: 12, bottom: 14, left: -4 }} barCategoryGap={1}>
        <CartesianGrid stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="valor" fontSize={11} tickLine={false} stroke="#64748b" minTickGap={18} label={{ value: 'Personas sin trabajo', position: 'insideBottom', offset: -8, fontSize: 11, fill: '#475569' }} />
        <YAxis fontSize={11} tickLine={false} axisLine={false} stroke="#64748b" allowDecimals={false} tickFormatter={v => entero(Number(v))} />
        <Tooltip {...tooltip} cursor={{ fill: '#f1f5f9' }} labelFormatter={v => `${v} personas sin trabajo`} formatter={v => `${entero(Number(v))} réplicas (${decimal(Number(v) / r.parametros.replicas * 100, 1)} %)`} />
        <Bar dataKey="replicas" name="Frecuencia" fill={COLORES_ESTADO[1]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <ReferenceLine x={posicion} stroke="#475569" strokeWidth={1.5} strokeDasharray="6 4" label={{ value: `Media ${decimal(media)}`, position: 'top', fontSize: 11, fill: '#334155' }} />
    </BarChart></ResponsiveContainer></div>;
}
