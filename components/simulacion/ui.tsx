'use client';
import type { ReactNode } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { ESTADOS, type Matriz } from '@/lib/simulacion/modelo';
import { decimal } from '@/lib/simulacion/ejecuciones';
import { COLORES_ESTADO } from '@/lib/simulacion/exportacion';

export const campo = 'mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';

export function Card({ title, description, children, action }: { title: string; description?: ReactNode; children: ReactNode; action?: ReactNode }) {
    return <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1"><h3 className="font-semibold text-slate-900">{title}</h3>{description && <p className="mt-1 text-xs leading-relaxed text-slate-600">{description}</p>}</div>
            {action}
        </div>
        <div className="mt-4">{children}</div>
    </article>;
}

export function NumberField({ label, value, onChange, min = 0, max, step = 1, disabled, swatch }: {
    label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; disabled?: boolean; swatch?: string;
}) {
    return <label className="block text-xs font-semibold text-slate-700">
        <span className="flex items-center gap-1.5">{swatch && <Swatch color={swatch} />}{label}</span>
        <input type="number" inputMode={step < 1 ? 'decimal' : 'numeric'} min={min} max={max} step={step} disabled={disabled}
            value={Number.isNaN(value) ? '' : value} onChange={e => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
            className={`${campo} font-normal tabular-nums disabled:bg-slate-100 disabled:text-slate-500`} />
    </label>;
}

export const Swatch = ({ color }: { color: string }) => <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />;
export const EstadoLabel = ({ indice }: { indice: number }) => <span className="inline-flex items-center gap-2"><Swatch color={COLORES_ESTADO[indice]} />{ESTADOS[indice].nombre}</span>;

export function DataTable({ caption, headers, rows, minWidth = 'min-w-[34rem]', textColumns = 1 }: { textColumns?: number; caption: string; headers: ReactNode[]; rows: { key: string; cells: ReactNode[]; strong?: boolean }[]; minWidth?: string }) {
    return <div className="custom-scrollbar overflow-x-auto rounded-xl border border-slate-300" tabIndex={0} role="region" aria-label={caption}>
        <table className={`w-full text-sm text-slate-900 ${minWidth}`}>
            <caption className="sr-only">{caption}</caption>
            <thead className="bg-umss-azul text-white"><tr>{headers.map((h, i) => <th key={i} scope="col" className={`px-3 py-3 text-xs font-semibold ${i < textColumns ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr></thead>
            <tbody>{rows.map(r => <tr key={r.key} className={`border-t border-slate-200 ${r.strong ? 'bg-blue-50 font-semibold' : ''}`}>
                {r.cells.map((c, i) => i ? <td key={i} className={`px-3 py-2.5 ${i < textColumns ? 'text-left' : 'text-right tabular-nums'}`}>{c}</td> : <th key={i} scope="row" className="px-3 py-2.5 text-left font-medium">{c}</th>)}
            </tr>)}</tbody>
        </table>
    </div>;
}

export const MatrixTable = ({ matriz, caption }: { matriz: Matriz; caption: string }) => <DataTable caption={caption} minWidth="min-w-[22rem]"
    headers={['Desde', ...ESTADOS.map(s => `A ${s.nombre.toLowerCase()}`)]}
    rows={matriz.map((fila, i) => ({ key: ESTADOS[i].sigla, cells: [<EstadoLabel key="e" indice={i} />, ...fila.map(x => decimal(x))] }))} />;

export function RunButton({ children, busy, disabled, onClick }: { children: ReactNode; busy: boolean; disabled: boolean; onClick: () => void }) {
    return <button type="button" onClick={onClick} disabled={busy || disabled} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-umss-azul px-5 py-2.5 text-sm font-bold text-white shadow transition-colors hover:bg-blue-900 disabled:opacity-50 sm:w-auto">
        {busy ? <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Play aria-hidden="true" className="h-4 w-4" />}{busy ? 'Calculando…' : children}
    </button>;
}

export const StaleNotice = () => <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">Cambiaste las variables. Los resultados de abajo corresponden a la simulación anterior.</p>;

export const Errors = ({ items }: { items: string[] }) => items.length === 0 ? null :
    <ul role="alert" className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{items.map(e => <li key={e}>{e}</li>)}</ul>;
