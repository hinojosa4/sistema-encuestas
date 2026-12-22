'use client';
import { useState } from 'react';
import { ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, Tooltip } from 'recharts';
import type { CompetencySummary, GraduateScope, MultipleSummary, RatingSummary } from '@/lib/competencies';
import { Distribution, Indicator, percentLabel } from './AnalyticsUI';
import { calcularDistribucionFrecuencias } from '@/lib/statistics';
import { normalizeEmployerSector, type Row } from '@/lib/importPipeline';
import type { ReportProfile } from '@/lib/reportMultivariate';
import { ReportMultivariateProfiles } from './ReportMultivariateProfiles';
import { summarizeEmployerRoles } from '@/lib/employerRoles';

const scoreLabel = (value: number | null) => value === null ? '—' : value.toLocaleString('es-BO', { maximumFractionDigits: 2 });

const topicDescription = (name: string) => {
    const descriptions: Record<string, string> = {
        'Inteligencia artificial y aprendizaje automático': 'IA, aprendizaje automático y aplicaciones inteligentes.',
        'Ciberseguridad y protección de datos': 'Protección de sistemas, redes y datos.',
        'Datos y analítica': 'Bases de datos, información y análisis.',
        'Desarrollo y arquitectura de software': 'Programación, aplicaciones y diseño de sistemas.',
        'Computación en la nube e infraestructura': 'Servicios en la nube, servidores y conectividad.',
        'Automatización, IoT e industria 4.0': 'Automatización, dispositivos conectados y procesos inteligentes.',
        'Gestión, negocio e innovación digital': 'Gestión, innovación y transformación digital.',
        'Habilidades transversales y ética': 'Comunicación, colaboración, responsabilidad y ética.',
        'Formación general y adaptación tecnológica': 'Aprendizaje continuo y adaptación a nuevas tecnologías.',
        'Blockchain y tecnologías descentralizadas': 'Blockchain, registros distribuidos y nuevas plataformas.',
        'Interoperabilidad y estándares sectoriales': 'Integración entre sistemas y uso de estándares.',
    };
    return descriptions[name] ?? 'Tema identificado en las respuestas de los empleadores.';
};

function RatingPanel({ items, title }: { items: RatingSummary[]; title: string }) {
    const [field, setField] = useState(items[0]?.campo ?? '');
    const selected = items.find(r => r.campo === field) ?? items[0];
    if (!selected) return null;
    return <div className="space-y-5">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h3 className="font-semibold text-slate-900">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">Escala original de acuerdo: 1–{selected.maximo}. Las cifras resumen respuestas ordinales; no representan dominio de una habilidad. Cada pregunta tiene su propia base válida.</p>
            <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label={title}>
                <table className="w-full min-w-[650px] text-left text-sm">
                    <caption className="sr-only">{title}. Media, mediana, desviación estándar muestral y desacuerdo por pregunta.</caption>
                    <thead className="border-b border-slate-200 text-xs text-slate-600"><tr><th scope="col" className="p-3">Pregunta</th><th scope="col" className="p-3 text-right">Válidas</th><th scope="col" className="p-3 text-right">Media</th><th scope="col" className="p-3 text-right">Mediana</th><th scope="col" className="p-3 text-right">Desv. muestral</th><th scope="col" className="p-3 text-right">Desacuerdo</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">{items.map(r => <tr key={r.campo} className={r.campo === selected.campo ? 'bg-teal-50' : ''}>
                        <th scope="row" className="p-3 font-medium text-slate-800">{r.titulo}</th><td className="p-3 text-right tabular-nums">{r.validas}</td><td className="p-3 text-right tabular-nums">{scoreLabel(r.media)}</td><td className="p-3 text-right tabular-nums">{scoreLabel(r.mediana)}</td><td className="p-3 text-right tabular-nums">{scoreLabel(r.desviacion)}</td><td className="p-3 text-right tabular-nums">{percentLabel(r.porcentajeDesacuerdo)}</td>
                    </tr>)}</tbody>
                </table>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600">Desacuerdo: {selected.fuente === 'Titulados' ? '«En desacuerdo» y «Totalmente en desacuerdo»' : '«Totalmente en desacuerdo»; «Parcialmente de acuerdo» conserva su categoría propia'}. No se calcula desviación con menos de dos respuestas. Un valor bajo no cuantifica por sí solo una brecha formativa.</p>
            <label className="mt-5 block text-sm font-medium text-slate-800">Ver las respuestas de una pregunta
                <select value={selected.campo} onChange={e => setField(e.target.value)} className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm focus-visible:outline-2 focus-visible:outline-teal-700">{items.map(r => <option key={r.campo} value={r.campo}>{r.titulo}</option>)}</select>
            </label>
        </article>
        <div className="grid items-start gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2"><Distribution title={selected.titulo} description={`Categorías originales en orden de acuerdo; ${selected.validas} de ${selected.base} respuestas de esta población son utilizables.`} data={selected.categorias} tone="teal" /></div>
            <aside aria-live="polite" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
                <h4 className="font-semibold text-slate-900">Base y respuestas excluidas</h4>
                <dl className="mt-4 space-y-3">{[
                    ['Respuestas válidas', selected.validas], ['Sin respuesta', selected.sinRespuesta], ['No sabe', selected.noSabe],
                    ['No aplica', selected.noAplica], ['Valor no interpretable', selected.invalida], ['Ruta no confirmada', selected.rutaDesconocida],
                ].map(([name, value]) => <div key={name} className="flex justify-between gap-3"><dt>{name}</dt><dd className="font-semibold tabular-nums text-slate-900">{value}</dd></div>)}</dl>
                <p className="mt-5 text-xs leading-relaxed">«No sabe», vacíos y valores sin escala original identificable no reciben puntaje cero. La pertinencia del trabajo actual se analiza solo para quienes trabajan en una organización.</p>
            </aside>
        </div>
    </div>;
}

function MultiplePanel({ items, thematic = false }: { items: MultipleSummary[]; thematic?: boolean }) {
    const [field, setField] = useState(items[0]?.campo ?? '');
    const [table, setTable] = useState(false);
    const selected = items.find(r => r.campo === field) ?? items[0];
    if (!selected) return null;
    const formatPct = (value: number) => `${value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
    return <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
            <div><h3 className="font-semibold text-slate-900">{thematic ? 'Necesidades mencionadas por empleadores' : 'Prioridades curriculares señaladas por titulados'}</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">{thematic ? 'Conteo orientativo por palabras clave. Una mención expresa una necesidad, no una insuficiencia demostrada de los titulados.' : 'Cada opción cuenta una vez por persona. Las selecciones históricas se conservan sin exigir un número fijo de opciones.'}</p></div>
            <button type="button" aria-pressed={table} onClick={() => setTable(!table)} className="shrink-0 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-teal-700">{table ? 'Ver gráfico' : 'Ver tabla'}</button>
        </div>
        <label className="mt-5 block text-sm font-medium text-slate-800">Pregunta a analizar
            <select value={selected.campo} onChange={e => setField(e.target.value)} className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm focus-visible:outline-2 focus-visible:outline-teal-700">{items.map(r => <option key={r.campo} value={r.campo}>{r.titulo}</option>)}</select>
        </label>
        <p aria-live="polite" className="mt-4 text-sm leading-relaxed text-slate-600">Base: <strong>{selected.respondieron} personas respondieron esta pregunta</strong> · {selected.totalSelecciones} selecciones válidas · {selected.sinRespuesta} sin respuesta · {selected.noAplica} fuera de ruta.{thematic && ` ${selected.sinClasificar} respuestas no coincidieron con el catálogo.`} Los porcentajes pueden sumar más de 100% porque una persona puede {thematic ? 'mencionar varios temas' : 'elegir varias opciones'}.</p>
        {selected.interpretacion && <p aria-live="polite" className="mt-4 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm leading-relaxed text-teal-950">{selected.interpretacion}</p>}
        {!selected.opciones.length ? <p className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">{selected.respondieron ? 'Hay respuestas, pero no hay coincidencias con el catálogo de temas. No se les asigna un tema por suposición.' : 'No hay respuestas para esta pregunta en la población seleccionada.'}</p> : table ? <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-sm"><caption className="sr-only">{selected.titulo}. Porcentajes sobre {selected.respondieron} personas.</caption><thead className="border-b border-slate-200 text-xs text-slate-600"><tr><th scope="col" className="py-3 pr-3">{thematic ? 'Tema mencionado' : 'Opción'}</th><th scope="col" className="p-3 text-right">Personas</th><th scope="col" className="py-3 pl-3 text-right">% de personas</th></tr></thead><tbody className="divide-y divide-slate-100">{selected.opciones.map(r => <tr key={r.nombre}><th scope="row" className="py-3 pr-3 font-normal text-slate-800">{r.nombre}</th><td className="p-3 text-right tabular-nums">{r.cantidad}</td><td className="py-3 pl-3 text-right tabular-nums">{formatPct(r.porcentaje)}</td></tr>)}</tbody></table>
        </div> : <div className="mt-6 space-y-5" role="list" aria-label={selected.titulo}>{selected.opciones.map(r => <div key={r.nombre} role="listitem"><div className="mb-2 flex items-baseline justify-between gap-4 text-sm"><span className="text-slate-800">{r.nombre}</span><span className="shrink-0 font-semibold tabular-nums">{formatPct(r.porcentaje)} <span className="font-normal text-slate-500">({r.cantidad})</span></span></div><div aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-700" style={{ width: `${r.porcentaje}%` }} /></div></div>)}</div>}
        {thematic && <article className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"><h4 className="font-semibold text-slate-900">Cómo se agrupan las respuestas</h4><p className="mt-2 text-xs leading-relaxed text-slate-600">Los temas se muestran con los mismos nombres usados en la tabla de resultados.</p><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{selected.opciones.map(topic => <div key={topic.nombre} className="rounded-lg border border-slate-200 bg-white p-3"><strong className="block text-teal-800">{topic.nombre}</strong><span className="mt-1 block text-xs text-slate-600">{topicDescription(topic.nombre)}</span></div>)}</div></article>}
    </article>;
}

function EmployerRadar({ items, title, fields }: { items: RatingSummary[]; title: string; fields: { campo: string; label: string }[] }) {
    const data = fields.map(f => ({ etiqueta: f.label, media: items.find(r => r.campo === f.campo)?.media ?? null }));
    if (data.some(r => r.media === null)) return <p className="rounded-xl border border-dashed border-slate-200 p-5 text-sm text-slate-600">{title}: faltan valoraciones válidas en uno o más ejes. Consulta las tablas; no se dibujan ausencias como cero.</p>;
    return <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"><h4 className="text-sm font-semibold text-slate-900">{title}</h4><p className="mt-2 text-xs text-slate-600">Media de acuerdo 1–3; cada eje conserva su propia base. La forma no representa una brecha.</p><div className="mt-4 h-80"><ResponsiveContainer width="100%" height="100%"><RadarChart data={data} outerRadius="60%"><PolarGrid /><PolarAngleAxis dataKey="etiqueta" fontSize={10} /><PolarRadiusAxis domain={[0, 3]} ticks={[1, 2, 3]} fontSize={10} /><Radar name="Media original (1–3)" dataKey="media" stroke="#0f766e" fill="#0f766e" fillOpacity={0.2} /><Tooltip formatter={value => scoreLabel(typeof value === 'number' ? value : null)} /></RadarChart></ResponsiveContainer></div></article>;
}

function CurricularGapSynthesis({ summary: s }: { summary: CompetencySummary }) {
    const ventajas = s.mejoras.find(m => m.campo === 'asignaturas_ventaja_competitiva')?.opciones.slice(0, 4) ?? [];
    const menosUtiles = s.mejoras.find(m => m.campo === 'asignaturas_menos_utiles')?.opciones.slice(0, 4) ?? [];
    const mejoras = s.mejoras.find(m => m.campo === 'aspectos_mejora');
    const emergentes = s.demanda.find(d => d.campo === 'areas_emergentes_importantes')?.opciones.slice(0, 4) ?? [];

    return (
        <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
                <div>
                    <h3 className="font-bold text-slate-900 text-lg">Diagnóstico de brechas formativas para la malla curricular</h3>
                    <p className="text-xs text-slate-500">
                        Síntesis comparativa entre competencias técnicas y transversales adquiridas frente a las demandas del mercado laboral.
                    </p>
                </div>
                <span className="self-start sm:self-auto rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 border border-teal-200">
                    Evidencia para Acreditación
                </span>
            </div>

            <div className="grid gap-4 lg:grid-cols-3 pt-2">
                {/* 1. Fortalezas Consolidadas */}
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-4 flex flex-col justify-between">
                    <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                            <span className="h-2 w-2 rounded-full bg-emerald-600"></span>
                            <span>1. Fortalezas Curriculares Vigentes</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                            Hard skills que brindaron ventaja competitiva directa en el puesto:
                        </p>
                        <ul className="mt-3 space-y-2 text-xs">
                            {ventajas.map((v, i) => (
                                <li key={v.nombre} className="flex justify-between items-center bg-white p-2 rounded-lg border border-emerald-100 shadow-2xs">
                                    <span className="font-medium text-slate-800">{i + 1}. {v.nombre}</span>
                                    <span className="font-bold text-emerald-700">{percentLabel(v.porcentaje)}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                    <p className="mt-3 text-[11px] text-emerald-900 italic">
                        Confirmación de pertinencia en bases de datos, ingeniería de software y redes.
                    </p>
                </div>

                {/* 2. Brecha Formativa por Demanda Emergente */}
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 flex flex-col justify-between">
                    <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800">
                            <span className="h-2 w-2 rounded-full bg-amber-600"></span>
                            <span>2. Brecha por Demanda Emergente</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                            Tecnologías demandadas por empresas con alta exigencia en el puesto:
                        </p>
                        <ul className="mt-3 space-y-2 text-xs">
                            {emergentes.map((e, i) => (
                                <li key={e.nombre} className="flex justify-between items-center bg-white p-2 rounded-lg border border-amber-200 shadow-2xs">
                                    <span className="font-medium text-slate-800">{i + 1}. {e.nombre}</span>
                                    <span className="font-bold text-amber-800">{percentLabel(e.porcentaje)}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                    <p className="mt-3 text-[11px] text-amber-900 italic">
                        Demanda prioritaria de IA aplicada, automatización, cloud y ciberseguridad.
                    </p>
                </div>

                {/* 3. Oportunidad de Optimización Curricular */}
                <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-4 flex flex-col justify-between">
                    <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-800">
                            <span className="h-2 w-2 rounded-full bg-rose-600"></span>
                            <span>3. Oportunidad de Modernización</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                            Asignaturas evaluadas mayoritariamente como menos útiles en la práctica:
                        </p>
                        <ul className="mt-3 space-y-2 text-xs">
                            {menosUtiles.map((m, i) => (
                                <li key={m.nombre} className="flex justify-between items-center bg-white p-2 rounded-lg border border-rose-100 shadow-2xs">
                                    <span className="font-medium text-slate-800">{i + 1}. {m.nombre}</span>
                                    <span className="font-bold text-rose-700">{percentLabel(m.porcentaje)}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                    <p className="mt-3 text-[11px] text-rose-900 italic">
                        Candidatas a modernización de contenidos o sustitución por electivas modernas.
                    </p>
                </div>
            </div>

            {/* Directrices para el Comité de Calidad y Malla */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
                <p className="font-bold text-slate-900 mb-1">Directrices para la Actualización Curricular (Comité ARCUSUR):</p>
                <p className="mt-2" aria-live="polite">{mejoras?.interpretacion ?? 'No hay respuestas válidas para interpretar las mejoras curriculares.'}</p>
            </div>
        </article>
    );
}

function EmployerOrganizationsProfile({ rows }: { rows: Row[] }) {
    const [rubroView, setRubroView] = useState<'original' | 'agrupado'>('original');
    const total = rows.length;
    const cargos = summarizeEmployerRoles(rows);
    const tipoOrg = calcularDistribucionFrecuencias(rows.map(r => String(r.tipo_organizacion ?? '').trim()).filter(Boolean)).sort((a, b) => b.cantidad - a.cantidad);
    const tamanoOrder = [
        'Micro (hasta 10 funcionarios)',
        'Pequeña (entre 11 a 30 funcionarios)',
        'Mediana (entre 31 a 99 funcionarios)',
        'Grande (100 funcionarios o más)',
    ];
    const tamanoOrg = calcularDistribucionFrecuencias(rows.map(r => String(r.tamano_organizacion ?? '').trim()).filter(Boolean)).sort((a, b) => {
        const idxA = tamanoOrder.indexOf(a.nombre);
        const idxB = tamanoOrder.indexOf(b.nombre);
        if (idxA >= 0 && idxB >= 0) return idxA - idxB;
        return b.cantidad - a.cantidad;
    });
    const rubrosOriginales = calcularDistribucionFrecuencias(rows.map(r => String(r.rubro_sector ?? '').trim()).filter(Boolean)).sort((a, b) => b.cantidad - a.cantidad);
    const rubrosAgrupados = calcularDistribucionFrecuencias(rows.map(r => String(r.rubro_sector_categoria ?? normalizeEmployerSector(r.rubro_sector) ?? '').trim()).filter(Boolean)).sort((a, b) => b.cantidad - a.cantidad);
    const rubroOrg = rubroView === 'original' ? rubrosOriginales : rubrosAgrupados;
    const rubrosValidos = rows.filter(r => String(r.rubro_sector ?? '').trim()).length;
    const rubrosAgrupadosValidos = rows.filter(r => Boolean(r.rubro_sector_categoria ?? normalizeEmployerSector(r.rubro_sector))).length;
    const rubrosVistaValidos = rubroView === 'original' ? rubrosValidos : rubrosAgrupadosValidos;
    const contratacionHistorica = calcularDistribucionFrecuencias(rows.map(r => String(r.ha_contratado_sistemas ?? '').trim()).filter(Boolean)).sort((a, b) => b.cantidad - a.cantidad);
    const probabilidadFutura = calcularDistribucionFrecuencias(rows.map(r => String(r.probabilidad_incorporacion_futura ?? '').trim()).filter(Boolean)).sort((a, b) => b.cantidad - a.cantidad);
    const nivelDemandado = calcularDistribucionFrecuencias(rows.map(r => String(r.nivel_formacion_demandado ?? '').trim()).filter(Boolean)).sort((a, b) => b.cantidad - a.cantidad);
    const medioConvocatoria = calcularDistribucionFrecuencias(rows.map(r => String(r.medio_convocatoria ?? '').trim()).filter(Boolean)).sort((a, b) => b.cantidad - a.cantidad);

    if (total === 0) {
        return (
            <article className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No hay respuestas de empleadores cargadas actualmente en el sistema.
            </article>
        );
    }

    return (
        <div className="space-y-6">
            <header className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                        <h3 className="text-lg font-bold text-slate-900">Perfil del Sector Productivo y Demanda Laboral (Informe ARCUSUR)</h3>
                        <p className="mt-1 text-xs sm:text-sm text-slate-500">
                            Caracterización estructural de las {total} organizaciones empleadoras encuestadas, tamaño institucional, sector económico y canales de contratación (Capítulo 4 del informe).
                        </p>
                    </div>
                    <span className="self-start sm:self-auto rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-umss-azul border border-blue-200">
                        {total} Organizaciones
                    </span>
                </div>
            </header>

            <div className="grid gap-4 sm:grid-cols-3">
                <Indicator label="Empleadores encuestados" value={cargos.totalEmpleadores} detail="Base completa de la encuesta de empleadores." />
                <Indicator label="Empleadores que respondieron cargos" value={cargos.respondieron} detail={`${cargos.sinRespuesta} sin respuesta a la pregunta de cargos.`} />
                <Indicator label="Selecciones válidas de cargos" value={cargos.seleccionesValidas} detail="Opciones no vacías y reconocidas; duplicados por empleador se cuentan una vez." />
            </div>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <h3 className="font-semibold text-slate-900">Cargos desempeñados por profesionales titulados</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{cargos.interpretacion}</p>
                <div className="mt-4">
                    <Distribution
                        title="Distribución de cargos"
                        description="Porcentaje de empleadores que mencionó cada cargo; denominador: empleadores que respondieron la pregunta."
                        data={cargos.distribucion}
                        denominator={cargos.respondieron}
                        denominatorLabel={`${cargos.respondieron} empleadores que respondieron`}
                        fractionDigits={2}
                        tone="teal"
                    />
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">{cargos.nota}</p>
            </section>

            <div className="grid gap-5 lg:grid-cols-2">
                <Distribution
                    title="Tipo de organización"
                    description="Distribución entre organizaciones públicas y privadas (Tabla 12 del informe)."
                    data={tipoOrg}
                    tone="blue"
                />
                <Distribution
                    title="Tamaño de la organización"
                    description="Clasificación por número de dependientes o funcionarios (Tabla 13 del informe)."
                    data={tamanoOrg}
                    tone="teal"
                />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div><h3 className="font-semibold text-slate-900">Rubro o sector de actividad</h3><p className="mt-1 text-xs text-slate-600">{rubroView === 'original' ? 'Categorías originales del instrumento.' : 'Vista agrupada adicional; no reemplaza los rubros originales.'} Base válida: {rubrosVistaValidos} de {total}; sin clasificación: {total - rubrosVistaValidos}.</p></div>
                        <div className="flex rounded-lg border border-slate-200 p-1 text-xs" aria-label="Vista de rubros"><button type="button" aria-pressed={rubroView === 'original'} onClick={() => setRubroView('original')} className={`rounded-md px-3 py-2 ${rubroView === 'original' ? 'bg-umss-azul text-white' : 'text-slate-700'}`}>Originales</button><button type="button" aria-pressed={rubroView === 'agrupado'} onClick={() => setRubroView('agrupado')} className={`rounded-md px-3 py-2 ${rubroView === 'agrupado' ? 'bg-umss-azul text-white' : 'text-slate-700'}`}>Agrupados</button></div>
                    </div>
                    <div className="mt-4"><Distribution title={rubroView === 'original' ? 'Rubros originales' : 'Rubros agrupados'} description="Frecuencia y porcentaje sobre respuestas con rubro clasificado." data={rubroOrg} denominator={rubrosVistaValidos} denominatorLabel={`${rubrosVistaValidos} organizaciones clasificadas`} tone="blue" /></div>
                </section>
                <Distribution
                    title="Contratación de ingenieros en los últimos 5 años"
                    description="Histórico de incorporación laboral efectiva de titulados de la carrera (Tabla 15 del informe)."
                    data={contratacionHistorica}
                    tone="teal"
                />
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
                <Distribution
                    title="Probabilidad de contratación futura"
                    description="Proyección de incorporación en los próximos años (Tabla 16 del informe)."
                    data={probabilidadFutura}
                    tone="blue"
                />
                <Distribution
                    title="Nivel de formación demandado"
                    description="Grado académico requerido por las organizaciones (Tabla 17 del informe)."
                    data={nivelDemandado}
                    tone="teal"
                />
                <Distribution
                    title="Medios de convocatoria y selección"
                    description="Canales prioritarios de reclutamiento de talento (Tabla 18 del informe)."
                    data={medioConvocatoria}
                    tone="blue"
                />
            </div>
        </div>
    );
}

export function TabEmpleadores({ summary: s, onScope, empleadores = [], reportProfiles = [] }: { summary: CompetencySummary; onScope: (scope: GraduateScope) => void; empleadores?: Row[]; reportProfiles?: ReportProfile[] }) {
    const [section, setSection] = useState<'titulados' | 'mejoras' | 'organizaciones' | 'empleadores'>('titulados');
    const sections = [
        { id: 'titulados', label: 'Formación y trabajo' },
        { id: 'mejoras', label: 'Mejoras curriculares' },
        { id: 'organizaciones', label: 'Perfil de organizaciones empleadoras' },
        { id: 'empleadores', label: 'Percepción y competencias' },
    ] as const;
    const satisfaction = s.titulados[0];
    return <section className="space-y-6 [&>details]:hidden" aria-labelledby="competencias-title">
        <header><p className="text-xs font-semibold uppercase tracking-widest text-umss-azul">Formación y competencias</p><h2 id="competencias-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-900">¿Qué formación aporta y qué conviene mejorar?</h2><p className="mt-2 text-sm leading-relaxed text-slate-600">Diagnóstico de percepciones de titulados y empleadores. Las dos perspectivas se presentan por separado y conservan sus escalas originales.</p></header>
        <div className="grid gap-4 sm:grid-cols-3">
            <Indicator label="Titulados en este análisis" value={s.tituladosAnalizados} detail={<>De {s.totalTitulados} respuestas; {s.conExperiencia} declaran experiencia laboral.</>} />
            <Indicator label="Satisfacción con la formación" value={scoreLabel(satisfaction.media)} unit="de 4" detail={<>{satisfaction.validas} respuestas válidas. Desviación muestral: {scoreLabel(satisfaction.desviacion)}. Es un índice de acuerdo.</>} />
            <Indicator label="Respuestas de empleadores" value={s.totalEmpleadores} detail="Perspectiva independiente; no cambia con el filtro de titulados." />
        </div>
        <label className="block rounded-xl border border-slate-200 bg-white p-4 text-sm font-medium text-slate-800">Población para formación y mejoras curriculares
            <select value={s.scope} onChange={e => onScope(e.target.value as GraduateScope)} className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 text-sm sm:max-w-md focus-visible:outline-2 focus-visible:outline-teal-700"><option value="experiencia">Con experiencia laboral declarada</option><option value="todos">Todos los titulados · contexto general</option></select>
            <span className="mt-2 block text-xs font-normal leading-relaxed text-slate-600">Experiencia declarada: trabaja en una organización, emprende, afirma haber trabajado antes o declara años de experiencia profesional mayores a cero. No equivale a una categoría de cargo.</span>
        </label>

        {/* Panel consolidado de Diagnóstico de Brechas Formativas para la Malla Curricular */}
        <CurricularGapSynthesis summary={s} />

        <nav className="flex flex-wrap gap-2" aria-label="Perspectivas de formación y competencias">{sections.map(item => <button key={item.id} type="button" aria-pressed={section === item.id} onClick={() => setSection(item.id)} className={`rounded-lg border px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${section === item.id ? 'border-teal-800 bg-teal-800 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{item.label}</button>)}</nav>
        {section === 'titulados' && <RatingPanel items={s.titulados} title="Valoración de la formación desde los titulados" />}
        {section === 'mejoras' && <MultiplePanel items={s.mejoras} />}
        {section === 'organizaciones' && <><EmployerOrganizationsProfile rows={empleadores} /><ReportMultivariateProfiles profiles={reportProfiles} title="Perfil de demanda laboral del informe" /></>}
        {section === 'empleadores' && <div className="space-y-6">
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-semibold text-slate-900">Competencias laborales y ética profesional</h3><p className="text-sm text-slate-600">Distribución íntegra. “No sabe” se conserva y se distingue de vacíos o valores inválidos; los porcentajes usan el total de empleadores.</p><div className="grid gap-4 lg:grid-cols-2">{s.hallazgosI315.map(item => <article key={item.campo} className="rounded-xl border border-slate-200 p-4"><h4 className="font-medium text-slate-900">{item.titulo}</h4><p className="mt-2 text-xs text-slate-600">Total: {item.total} empleadores · Opinión definida: {item.opinionesDefinidas} · Acuerdo: {item.acuerdo} de {item.total} ({item.porcentajeAcuerdo.toFixed(2)} %)</p><p className="my-3 text-sm text-teal-900">{item.interpretacion}</p><div aria-label={`Gráfico de ${item.titulo}`} className="space-y-2">{item.categorias.map(row => <div key={row.nombre}><div className="flex justify-between gap-3 text-sm"><span>{row.nombre}</span><strong>{row.cantidad} ({row.porcentaje.toFixed(2)} %)</strong></div><div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-teal-700" style={{width:`${row.porcentaje}%`}} /></div></div>)}</div><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">Frecuencias y porcentajes de {item.titulo}</caption><thead><tr className="border-b text-xs text-slate-600"><th className="py-2">Respuesta</th><th className="p-2 text-right">Frecuencia</th><th className="p-2 text-right">Porcentaje</th></tr></thead><tbody>{item.categorias.map(row=><tr key={row.nombre} className="border-b border-slate-100"><th scope="row" className="py-2 font-normal">{row.nombre}</th><td className="p-2 text-right">{row.cantidad}</td><td className="p-2 text-right">{row.porcentaje.toFixed(2)} %</td></tr>)}</tbody></table></div></article>)}</div></section>
            <MultiplePanel items={[s.habilidadesBlandas]} thematic />
            <section aria-labelledby="vinculacion-title" className="rounded-2xl border border-slate-200 bg-white p-5"><h3 id="vinculacion-title" className="font-semibold text-slate-900">Vinculación institucional y alianzas</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">Muestra cómo valoran los empleadores la relación con la carrera, las oportunidades laborales, las pasantías y la retroalimentación institucional.</p><article className="mt-4 rounded-xl border border-slate-200 p-4"><h4 className="font-medium text-slate-900">Consulta durante la autoevaluación</h4><p className="mt-1 text-sm text-slate-600">Distribución completa de {s.consultaAutoevaluacion.total} empleadores: {s.consultaAutoevaluacion.opinionesDefinidas} con opinión definida y {s.consultaAutoevaluacion.noSabe} “No sabe”.</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{s.consultaAutoevaluacion.categorias.map(row=><div key={row.nombre} className="flex justify-between rounded-lg bg-slate-50 p-3 text-sm"><span>{row.nombre}</span><strong>{row.cantidad} ({row.porcentaje.toFixed(2)} %)</strong></div>)}</div><p className="mt-3 text-sm text-teal-900">{s.consultaAutoevaluacion.interpretacion}</p></article><div className="mt-5"><RatingPanel items={s.vinculacion} title="Relación con empleadores: contexto institucional" /></div><article className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><h4 className="font-medium text-slate-900">Participación en el Plan Estratégico</h4><p className="mt-1 text-sm text-slate-700">Información no disponible en la encuesta actual. No se reutilizan respuestas sobre autoevaluación como si midieran participación en el Plan Estratégico. La pregunta podrá reconocerse en futuras importaciones cuando el instrumento la incorpore.</p></article></section>
            <section aria-labelledby="radar-percepcion-title" className="rounded-2xl border border-slate-200 bg-white p-5"><div><h3 id="radar-percepcion-title" className="font-semibold text-slate-900">Radares de percepción</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">Compara visualmente cómo valoran los empleadores el perfil profesional y la vinculación institucional. Las escalas se mantienen separadas.</p></div><div className="mt-5 grid gap-5 xl:grid-cols-2">
                <EmployerRadar items={s.perfilEmpleadores} title="Perfil y competencias laborales generales" fields={[{campo:'confianza_carrera_formadora',label:'Confianza'},{campo:'consistencia_titulo_competencias',label:'Título y competencias'},{campo:'coherencia_perfil_desempeno',label:'Perfil y desempeño'},{campo:'evidencia_competencias_laborales',label:'Competencias laborales'},{campo:'valores_etica_responsabilidad',label:'Ética'}]} />
                <EmployerRadar items={s.vinculacion} title="Vinculación institucional" fields={[{campo:'busqueda_talento_umss',label:'Búsqueda de talento'},{campo:'vinculos_oportunidades_laborales',label:'Oportunidades'},{campo:'participacion_difusion_pasantias',label:'Difusión y pasantías'},{campo:'consulta_retroalimentacion_plan',label:'Plan de estudios'},{campo:'consulta_procesos_autoevaluacion',label:'Autoevaluación'}]} />
            </div></section>
        </div>}
    </section>;
}
