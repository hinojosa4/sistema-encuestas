'use client';
import type { FinancingSummary } from '@/lib/postgraduate';
import { Distribution, Indicator, percentLabel } from './AnalyticsUI';

export function TabChiCuadrada({ summary: s }: { summary: FinancingSummary }) {
    const leader = s.distribucion[0];

    return <section className="space-y-6" aria-labelledby="financiamiento-title">
        <header>
            <p className="text-xs font-semibold uppercase tracking-widest text-umss-azul">Financiamiento</p>
            <h2 id="financiamiento-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-900">¿Cómo financiaron su posgrado?</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">Antecedentes de programas concluidos o en curso. El análisis describe a quienes declaran haber realizado formación complementaria.</p>
        </header>

        <div className="grid gap-4 sm:grid-cols-3">
            <Indicator label="Personas que indicaron cómo pagaron su posgrado" value={s.fuentesValidas} detail={<>De {s.total} titulados encuestados, este grupo cursó o cursa formación complementaria y declaró una fuente de financiamiento reconocida.</>} />
            <Indicator label="Fuente más frecuente" value={leader ? percentLabel(leader.cantidad / s.fuentesValidas * 100) : '—'} detail={leader ? `${leader.nombre} · ${leader.cantidad} respuestas` : 'Sin fuentes reconocidas.'} />
            <Indicator label="Beca total o parcial" value={percentLabel(s.porcentajeBeca)} detail={<>{s.conBeca} de {s.fuentesValidas} fuentes válidas. No mide acceso actual a becas ni necesidad futura.</>} />
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-3">
            <div className="space-y-5 lg:col-span-2">
                <Distribution title="Fuentes utilizadas en programas cursados" description="Distribución detallada de las tres categorías de la Actividad III; porcentajes sobre las respuestas válidas." data={s.distribucion} fractionDigits={2} />
                <Distribution title="Financiamiento agrupado" description="Comparación entre recursos propios y becas parciales o totales, calculada desde las mismas respuestas válidas." data={s.distribucionAgrupada} fractionDigits={2} tone="teal" />
            </div>
            <aside className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <h3 className="font-semibold text-slate-900">Resumen del financiamiento declarado</h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-700">{leader ? `${leader.cantidad} de ${s.fuentesValidas} personas (${percentLabel(leader.cantidad / s.fuentesValidas * 100)}) utilizaron ${leader.nombre.toLowerCase()}, la fuente más frecuente de esta muestra.` : 'No hay fuentes reconocidas para identificar la más frecuente.'}</p>
                <p className="mt-3 text-sm leading-relaxed text-slate-700">{s.fuentesValidas ? `${s.conBeca} personas declararon beca total o parcial. ${s.total-s.fuentesValidas} respuestas no aportan una fuente válida para esta distribución.` : `${s.total} respuestas quedan fuera de esta distribución.`}</p>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">Describe estudios cursados. No estima cómo se pagarán futuros programas.</p>
            </aside>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600"><h3 className="font-medium text-slate-800">Cómo se obtuvieron estos resultados</h3>
                <ul className="mt-3 space-y-2"><li>{s.exclusiones.sinPosgrado} declaran no haber realizado formación complementaria.</li><li>{s.exclusiones.rutaNoConfirmada} no permiten confirmar esa condición.</li><li>{s.exclusiones.incompletas} no tienen nivel o fuente respondidos.</li><li>{s.exclusiones.noReconocidas} tienen categorías que no se pudieron reconocer.</li></ul>
                <p className="mt-3 text-xs">Las razones se cuentan una sola vez por respuesta. Los originales se conservan; no se asigna «Recursos propios» a los vacíos ni se incorpora interés futuro como un nivel cursado.</p>
        </section>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
            <h3 className="font-semibold text-slate-900">Interpretación del financiamiento histórico</h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">{s.interpretacion}</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">La fuente histórica describe programas cursados y no permite concluir qué opciones de crédito o apoyo futuro se utilizaron o estarán disponibles.</p>
        </article>

        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-relaxed text-slate-700"><h3 className="font-semibold text-slate-900">Financiamiento futuro de estudios</h3><p className="mt-3">{s.notaFinanciamientoFuturo}</p><p className="mt-2 text-xs">Para futuras encuestas o importaciones se admite la variable opcional de fuente prevista, con categorías Recursos propios, Becas, Préstamos educativos, Apoyo empresarial y Otros. Esta variable es distinta del financiamiento de emprendimientos, que se informa en la sección de empleabilidad.</p></section>
    </section>;
}
