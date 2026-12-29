'use client';
import type { BaseActual } from '@/lib/simulacion/clasificacion';
import { entero, fechaLectura, NOMBRE_BASE, type OrigenBase } from '@/lib/simulacion/ejecuciones';
import { COLORES_ESTADO } from '@/lib/simulacion/exportacion';
import { ESTADOS, MAX_PERIODOS, OPCIONES_REPLICAS, total, type Empleadores, type Vector } from '@/lib/simulacion/modelo';
import { campo, Card, NumberField } from './ui';

export type Variables = { baseTitulados: OrigenBase; baseEmpleadores: OrigenBase; iniciales: Vector; empleadores: Empleadores; periodos: number; replicas: number; semilla: number };

const GRUPOS = [['alta', 'Alta intención'], ['condicionada', 'Condicionada al crecimiento'], ['sinPrevision', 'Sin previsión']] as const;

export function VariablesPanel({ variables: v, onChange, onBase, baseActual, modo }: {
    variables: Variables; onChange: (cambio: Partial<Variables>) => void; onBase: (base: OrigenBase) => void;
    baseActual: BaseActual | null; modo: 'titulados' | 'empleadores' | 'sensibilidad';
}) {
    const empleadores = modo === 'empleadores', grupo = empleadores ? baseActual?.empleadores : baseActual?.titulados;
    const base = empleadores ? v.baseEmpleadores : v.baseTitulados;
    const suma = empleadores ? v.empleadores.alta + v.empleadores.condicionada + v.empleadores.sinPrevision : total(v.iniciales);
    return <Card title="Variables de la simulación" description="Elige los recuentos de partida o escribe los tuyos. Los cambios no modifican las encuestas.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-semibold text-slate-700">Base de partida
                <select value={base} onChange={e => onBase(e.target.value as OrigenBase)} className={`${campo} font-normal`}>
                    <option value="actual" disabled={!baseActual}>{NOMBRE_BASE.actual}</option>
                    <option value="informe">{NOMBRE_BASE.informe}</option>
                    <option value="propia">{NOMBRE_BASE.propia}</option>
                </select>
            </label>
            {empleadores ? GRUPOS.map(([clave, nombre]) => <NumberField key={clave} label={nombre} value={v.empleadores[clave]}
                onChange={n => onChange({ baseEmpleadores: 'propia', empleadores: { ...v.empleadores, [clave]: n } })} />)
                : ESTADOS.map((s, i) => <NumberField key={s.sigla} label={s.nombre} swatch={COLORES_ESTADO[i]} value={v.iniciales[i]}
                    onChange={n => onChange({ baseTitulados: 'propia', iniciales: v.iniciales.map((x, j) => j === i ? n : x) as Vector })} />)}
            {modo !== 'sensibilidad' && <>
                <label className="block text-xs font-semibold text-slate-700">Réplicas
                    <select value={v.replicas} onChange={e => onChange({ replicas: Number(e.target.value) })} className={`${campo} font-normal`}>
                        {OPCIONES_REPLICAS.map(n => <option key={n} value={n}>{entero(n)}</option>)}
                    </select>
                </label>
                <NumberField label="Semilla" value={v.semilla} onChange={semilla => onChange({ semilla })} />
            </>}
            {!empleadores && <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                <span className="flex justify-between gap-3">Periodos <span className="font-semibold text-umss-azul">{v.periodos}</span></span>
                <input type="range" min={1} max={MAX_PERIODOS} step={1} value={v.periodos} onChange={e => onChange({ periodos: Number(e.target.value) })} className="mt-4 w-full accent-[#003770]" />
            </label>}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-slate-600">
            Total: <strong className="text-slate-800">{Number.isNaN(suma) ? '—' : entero(suma)} {empleadores ? 'organizaciones' : 'titulados'}</strong>.
            {base === 'informe' && !empleadores && ' Base depurada del informe, sin los cinco envíos repetidos.'}
            {base === 'actual' && baseActual && grupo && ` Respuestas importadas, leídas el ${fechaLectura(baseActual.leidoUTC)}. Sin una categoría reconocida y fuera del cálculo: ${entero(grupo.excluidas)}.${empleadores ? '' : ` Envíos repetidos descontados: ${entero(baseActual.reenvios)}.`}`}
            {!baseActual && ' No se pudo leer la base de datos. Recarga la página, o elige la base del informe o valores propios.'}
        </p>
    </Card>;
}
