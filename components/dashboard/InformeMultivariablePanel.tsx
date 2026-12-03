'use client';

import { useState } from 'react';
import type { InformeMultivariable } from '@/lib/informeMultivariable';

const percent = (value: number) => `${value.toLocaleString('es-BO', { maximumFractionDigits: 1 })}%`;

export function InformeMultivariablePanel({ analyses }: { analyses: InformeMultivariable[] }) {
    const [selectedId, setSelectedId] = useState(analyses[0]?.id ?? '');
    const selected = analyses.find(analysis => analysis.id === selectedId) ?? analyses[0];
    if (!selected) return null;
    return <section className="space-y-5" aria-labelledby="informe-multivariable-title">
        <header className="rounded-2xl border border-umss-azul/15 bg-blue-50/50 p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Análisis de resultados</p>
            <h2 id="informe-multivariable-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Relaciones entre formación, empleo y demanda laboral</h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">Tablas descriptivas con frecuencias y porcentajes por fila. Las bases corresponden únicamente a pares completos y no implican causalidad.</p>
        </header>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <label className="block max-w-3xl text-sm font-medium text-slate-800">Cruce a consultar
                <select value={selected.id} onChange={event => setSelectedId(event.target.value)} className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 focus-visible:outline-2 focus-visible:outline-teal-700">
                    {analyses.map(analysis => <option key={analysis.id} value={analysis.id}>{analysis.titulo}</option>)}
                </select>
            </label>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">{selected.descripcion}</p>
            <p className="mt-2 text-xs text-slate-500">Base válida: {selected.total} respuestas · {selected.excluidos} excluidas por datos incompletos.</p>
            <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200" tabIndex={0} role="region" aria-label={selected.titulo}>
                <table className="w-full min-w-[760px] text-left text-sm"><caption className="sr-only">{selected.titulo}. Frecuencias y porcentajes por fila.</caption>
                    <thead className="bg-umss-azul text-white"><tr><th scope="col" className="px-4 py-3">{selected.filaLabel}</th><th scope="col" className="px-4 py-3">{selected.columnaLabel}</th><th scope="col" className="px-4 py-3 text-right">Frecuencia</th><th scope="col" className="px-4 py-3 text-right">% por fila</th></tr></thead>
                    <tbody className="divide-y divide-slate-200">{selected.celdas.filter(cell => cell.cantidad > 0).map(cell => <tr key={`${cell.fila}-${cell.columna}`}><th scope="row" className="px-4 py-3 font-medium text-slate-800">{cell.fila}</th><td className="px-4 py-3 text-slate-700">{cell.columna}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{cell.cantidad}</td><td className="px-4 py-3 text-right tabular-nums">{percent(cell.porcentajeFila)}</td></tr>)}</tbody>
                </table>
            </div>
        </article>
    </section>;
}
