'use client';
import type { EmployabilitySummary } from '@/lib/employability';
import type { EmployabilityRelation, MultivariateProfile } from '@/lib/employabilityAnalysis';
import { employmentIntervals } from '@/lib/importPipeline';
import { Distribution, Indicator, numberLabel, percentLabel } from './AnalyticsUI';
import { EmployabilityRelations } from './EmployabilityRelations';

export function HU1Overview({ summary: s, limite, onLimite, relations = [], profiles = [] }: {
    summary: EmployabilitySummary; limite: number; onLimite: (value: number) => void;
    relations?: EmployabilityRelation[]; profiles?: MultivariateProfile[];
}) {
    const plazos = [...s.plazos].sort((a, b) => employmentIntervals.indexOf(a.nombre) - employmentIntervals.indexOf(b.nombre));
    const edadTotal = s.edad.reduce((n, r) => n + r.cantidad, 0);
    const generoTotal = s.genero.reduce((n, r) => n + r.cantidad, 0);
    const remTotal = s.remuneracion.reduce((n, r) => n + r.cantidad, 0);
    const percent2 = (value: number | null) => value === null ? 'Sin datos' : `${value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
    const number2 = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    return <section className="space-y-6 [&>details]:hidden" aria-labelledby="hu1-title">
        <header>
            <p className="text-xs font-semibold uppercase tracking-widest text-umss-azul">Perfil profesional</p>
            <h2 id="hu1-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-900">Experiencia y empleabilidad</h2>
            <p className="mt-2 text-sm text-slate-500">Cuánta experiencia declara la muestra y cómo participa en el mercado laboral.</p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Indicator label="Media de experiencia profesional" value={s.experiencia.total ? number2(s.experiencia.media) : '—'} unit="años" detail={<>{s.experiencia.total} respuestas válidas · {s.experienciaExcluidos} excluidas</>} />
            <Indicator label="Mediana de experiencia" value={s.experiencia.total ? numberLabel(s.experiencia.mediana) : '—'} unit="años" detail={<>Desviación estándar muestral: {s.experiencia.total > 1 ? `${number2(s.experiencia.desviacionEstandar)} años` : 'requiere al menos 2 respuestas'}</>} />
            <Indicator label="Ocupación actual" value={percentLabel(s.ocupacion.porcentaje)} detail={<>{s.ocupacion.cantidad} de {s.ocupacion.validos} trabajan en organización o emprendimiento · {s.ocupacion.excluidos} excluidas</>} />
            <Indicator label="Primer empleo temprano" value={percentLabel(s.insercion.porcentaje)} detail={<>{s.insercion.cantidad} de {s.insercion.validos}: antes de titularse o hasta 4 meses · {s.insercion.excluidos} sin plazo utilizable</>} />
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
            <Distribution title="Situación laboral actual" description="Estados laborales reconocidos, de mayor a menor frecuencia." data={[...s.situaciones].sort((a, b) => b.cantidad - a.cantidad)} />
            <Distribution title="Tiempo hasta el primer empleo" description="Plazos en orden temporal hasta el primer empleo relacionado con la carrera." data={plazos} tone="teal" />
            <Distribution title="Experiencia profesional" description="Grupos fijos para comparar la composición de la muestra." data={s.experienciaGrupos} />
            <Distribution title="Sector de desempeño" description="Solo quienes trabajan en una organización y declaran un sector válido." data={[...s.sectores].sort((a, b) => b.cantidad - a.cantidad)} tone="teal" />
        </div>

        <Distribution title="Desempleo acumulado declarado" description={`Meses totales sin empleo a lo largo de la vida profesional. Los números sin unidad se interpretan como meses; base válida ${s.desempleo.total}, excluidas ${s.desempleoExcluidos}. No es el plazo hasta el primer empleo, que se muestra por separado.`} data={s.desempleoDistribucion} tone="teal" />
        <Distribution title="Frecuencias exactas de experiencia profesional" description={`Respuestas válidas por años declarados. Los valores numéricos sin unidad se interpretan como años; base válida ${s.experiencia.total}, excluidas ${s.experienciaExcluidos}.`} data={s.experienciaFrecuencias} />

        <details className="rounded-2xl border border-slate-200 bg-white p-5">
            <summary className="cursor-pointer font-semibold text-slate-900">Antigüedad en el trabajo actual</summary>
            <p className="mt-2 text-sm text-slate-600">Intervalos declarados por quienes trabajan actualmente. Base válida: {s.antiguedadLaboral.validas} de {s.antiguedadLaboral.total}; {s.antiguedadLaboral.sinRespuesta} sin categoría reconocida. No se calcula una media porque los intervalos no representan duraciones exactas.</p>
            <div className="mt-4"><Distribution title="Distribución de antigüedad laboral" description="Frecuencias y porcentajes sobre respuestas válidas; ordenados por intervalo declarado." data={s.antiguedadLaboral.distribucion} tone="teal" /></div>
        </details>

        <section className="space-y-4" aria-labelledby="employment-count-title">
            <header>
                <h3 id="employment-count-title" className="text-xl font-bold text-slate-900">Cantidad de empleos desde la titulación</h3>
                <p className="mt-1 text-sm text-slate-500">Incluye el empleo actual si corresponde. “Más de 3” se mantiene como categoría abierta; no se asigna un valor numérico ni se calcula una media.</p>
            </header>
            <div className="grid gap-4 sm:grid-cols-3">
                <Indicator label="Respuestas válidas" value={s.cantidadEmpleos.validas} detail={`De ${s.cantidadEmpleos.total} registros; porcentajes sobre esta pregunta.`} />
                <Indicator label="Sin respuesta" value={s.cantidadEmpleos.sinRespuesta} detail="Registros sin una categoría de cantidad de empleos reconocida." />
                <Indicator label="Interpretación" value="Frecuencia más alta" detail={s.cantidadEmpleos.interpretacion} />
            </div>
            <Distribution title="Cantidad de empleos desde la titulación" description="Frecuencia y porcentaje sobre las respuestas válidas, en el orden ordinal de las categorías." data={s.cantidadEmpleos.distribucion} />
        </section>

        <section className="space-y-5 border-t border-slate-200 pt-6" aria-labelledby="entrepreneurship-title">
            <header>
                <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Empleabilidad y actividad independiente</p>
                <h3 id="entrepreneurship-title" className="mt-2 text-xl font-bold tracking-tight text-slate-900">Caracterización de emprendimientos</h3>
                <p className="mt-1 text-sm text-slate-600">Las características se calculan únicamente entre quienes declararon emprendimiento propio; cada pregunta muestra su propia base válida.</p>
            </header>
            <div className="grid gap-4 sm:grid-cols-3">
                <Indicator label="Emprendimientos propios" value={s.emprendimientos.cantidad} detail={`De ${s.emprendimientos.totalTitulados} titulados; indicador general de la muestra.`} />
                <Indicator label="Porcentaje de titulados" value={percent2(s.emprendimientos.porcentaje)} detail="Denominador: total de titulados, no las respuestas de las preguntas específicas del emprendimiento." />
                <Indicator label="Categoría Spin-off" value={s.emprendimientos.spinOffCount} detail={s.emprendimientos.spinOffEstado} />
            </div>
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">{s.emprendimientos.origen.interpretacion}</p>
            <div className="grid gap-5 lg:grid-cols-2">
                <Distribution title="Origen del emprendimiento" description={`Base válida: ${s.emprendimientos.origen.validas} de ${s.emprendimientos.cantidad} emprendedores; ${s.emprendimientos.origen.sinRespuesta} sin respuesta. StartUp y Spin-off se mantienen como categorías diferentes. ${s.emprendimientos.spinOffEstado}.`} data={s.emprendimientos.origen.distribucion} />
                <Distribution title="Tipo de entregable" description={`Producto, servicio o ambos. Base válida: ${s.emprendimientos.entregable.validas} de ${s.emprendimientos.cantidad}; ${s.emprendimientos.entregable.sinRespuesta} sin respuesta.`} data={s.emprendimientos.entregable.distribucion} tone="teal" />
                <Distribution title="Financiamiento del negocio" description={`Base válida: ${s.emprendimientos.financiamiento.validas} de ${s.emprendimientos.cantidad}; ${s.emprendimientos.financiamiento.sinRespuesta} sin respuesta.`} data={s.emprendimientos.financiamiento.distribucion} fractionDigits={2} />
                <Distribution title="Satisfacción con el rendimiento del negocio" description={`Base válida: ${s.emprendimientos.satisfaccion.validas} de ${s.emprendimientos.cantidad}; ${s.emprendimientos.satisfaccion.sinRespuesta} sin respuesta.`} data={s.emprendimientos.satisfaccion.distribucion} tone="teal" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <p className="text-xs leading-relaxed text-slate-600">{s.emprendimientos.entregable.interpretacion}</p>
                <p className="text-xs leading-relaxed text-slate-600">{s.emprendimientos.financiamiento.interpretacion}</p>
                <p className="text-xs leading-relaxed text-slate-600">{s.emprendimientos.satisfaccion.interpretacion}</p>
            </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-3">
            <Indicator label="Varianza muestral de experiencia" value={s.experiencia.varianzaMuestral === null ? 'Sin datos' : number2(s.experiencia.varianzaMuestral)} unit="años²" detail={`Base: ${s.experiencia.total} válidas; ${s.experienciaExcluidos} excluidas.`} />
            <Indicator label="Moda de experiencia" value={s.experiencia.modas.length ? s.experiencia.modas.map(numberLabel).join(', ') : 'Sin moda'} unit={s.experiencia.modas.length ? 'años' : undefined} detail="Valor o valores con mayor frecuencia en las respuestas válidas." />
            <Indicator label="Mínimo, máximo y rango" value={s.experiencia.minimo === null ? 'Sin datos' : `${numberLabel(s.experiencia.minimo)}–${numberLabel(s.experiencia.maximo!)} (${numberLabel(s.experiencia.rango!)})`} unit={s.experiencia.minimo === null ? undefined : 'años'} detail="Mínimo–máximo (rango), calculados sin imputar respuestas excluidas." />
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
            <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-2">
                <h3 className="font-semibold text-slate-900">Explorar la experiencia de la muestra</h3>
                <p className="mt-1 text-xs text-slate-500">Ajusta el corte para comparar dos grupos. No determina cargos ni jerarquías.</p>
                <label htmlFor="experience-cut" className="mt-5 flex items-center justify-between gap-3 text-sm text-slate-700">Umbral de experiencia <span className="rounded-lg bg-blue-50 px-3 py-1 font-semibold text-umss-azul">{limite} años</span></label>
                <input id="experience-cut" aria-valuetext={`${limite} años`} type="range" min="0" max="30" step="1" value={limite} onChange={e => onLimite(Number(e.target.value))} className="my-4 w-full accent-[#003770]" />
                <div aria-live="polite" className="grid grid-cols-2 gap-4 text-sm">
                    <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-slate-500">Hasta {limite} años</p>
                        <p className="mt-1 font-semibold text-slate-900">{s.segmentacion.juniorCount} personas <span className="font-normal text-slate-500">{s.experiencia.total ? percentLabel(s.segmentacion.juniorPct) : 'Sin datos'}</span></p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-slate-500">Más de {limite} años</p>
                        <p className="mt-1 font-semibold text-slate-900">{s.segmentacion.consolidadoCount} personas <span className="font-normal text-slate-500">{s.experiencia.total ? percentLabel(s.segmentacion.consolidadoPct) : 'Sin datos'}</span></p>
                    </div>
                </div>
                <p className="mt-3 text-xs text-slate-500">Base: {s.experiencia.total} respuestas con experiencia válida.</p>
            </article>
            <div className="space-y-4">
                <Indicator label="Desempleo acumulado medio" value={s.desempleo.total ? number2(s.desempleo.media) : '—'} unit="meses" detail={<>Mediana: {s.desempleo.total ? `${numberLabel(s.desempleo.mediana)} meses` : 'sin datos'} · suma: {number2(s.desempleoSuma)} meses<br />{s.desempleo.total} respuestas válidas de {s.desempleo.total + s.desempleoExcluidos}; {s.desempleoExcluidos} excluidas. Los números sin unidad se interpretan como meses.</>} />
                <Indicator label="Personas con cero meses acumulados" value={s.desempleoCero.cantidad} unit="personas" detail={<>{percent2(s.desempleoCero.porcentaje)} de las respuestas válidas. Cero se conserva como respuesta válida.</>} />
                <Indicator label="Personas con menos de 3 meses acumulados" value={s.desempleoMenosTres.cantidad} unit="personas" detail={<>{percent2(s.desempleoMenosTres.porcentaje)} de las respuestas válidas.</>} />
            </div>
        </div>

        {/* Perfil demográfico y remuneración salarial (Tablas 4, 5 y 22 del informe) */}
        <div className="border-t border-slate-200 pt-6">
            <div className="mb-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Composición demográfica y nivel salarial</p>
                <h3 className="mt-2 text-xl font-bold tracking-tight text-slate-900">Perfil demográfico e ingresos promedio</h3>
                <p className="mt-1 text-sm text-slate-500">
                    Estructura por edad, género y remuneración mensual percibida por graduados empleados en organizaciones (Informe ARCUSUR).
                </p>
            </div>
            <div className="grid gap-5 lg:grid-cols-3">
                <Distribution
                    title="Distribución por edad"
                    description={`Base: ${edadTotal} titulados con edad declarada (Tabla 4 del informe).`}
                    data={s.edad}
                />
                <Distribution
                    title="Distribución por género"
                    description={`Base: ${generoTotal} titulados (Tabla 5 del informe).`}
                    data={s.genero}
                    tone="teal"
                />
                <Distribution
                    title="Remuneración mensual promedio"
                    description={`Base: ${remTotal} titulados que trabajan en organizaciones (Tabla 22 del informe).`}
                    data={s.remuneracion}
                />
            </div>
        </div>

        {s.cohortes.length > 0 && <section className="space-y-5" aria-labelledby="graduation-title">
            <div><h3 id="graduation-title" className="text-lg font-semibold text-slate-900">Perfil por año de egreso</h3><p className="mt-1 text-sm text-slate-600">Referencia: {s.egreso.anioReferencia}. Diferencia entre años calendario; no mide la fecha exacta de titulación.</p></div>
            <div className="grid gap-4 sm:grid-cols-3">
                <Indicator label="Tiempo medio desde el egreso" value={numberLabel(s.egreso.estadisticas.media)} unit="años" detail={`${s.egreso.estadisticas.total} años de egreso válidos · ${s.egreso.excluidos} respuestas excluidas`} />
                <Indicator label="Mediana desde el egreso" value={numberLabel(s.egreso.estadisticas.mediana)} unit="años" detail="Se calcula a partir del año declarado, independientemente de la experiencia laboral." />
                <Indicator label="Dispersión desde el egreso" value={s.egreso.estadisticas.total>1?numberLabel(s.egreso.estadisticas.desviacionEstandar):'—'} unit="años" detail="Desviación estándar muestral; requiere al menos dos respuestas." />
            </div>
            <Distribution title="Año de egreso declarado" description="Solo años explícitos y válidos; no se infieren a partir de la experiencia." data={[...s.cohortes].sort((a, b) => Number(a.nombre) - Number(b.nombre))} />
            <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"><h3 className="font-semibold text-slate-900">Ocupación actual por cohorte de egreso</h3><p className="mt-2 text-xs leading-relaxed text-slate-600">Compara a quienes respondieron; no mide inserción dentro de un plazo ni seguimiento longitudinal. Las cohortes pequeñas requieren cautela.</p><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">Ocupación por año de egreso con bases y exclusiones</caption><thead className="border-b border-slate-200 text-slate-600"><tr>{['Egreso','Ocupados','Estado válido','Sin estado válido','Ocupación'].map(h=><th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{s.ocupacionPorCohorte.map(r=><tr key={r.anio}><th scope="row" className="p-3 font-medium">{r.anio}</th><td className="p-3">{r.ocupados}</td><td className="p-3">{r.base}</td><td className="p-3">{r.excluidos}</td><td className="p-3 font-semibold">{percentLabel(r.porcentaje)}</td></tr>)}</tbody></table></div></article>
        </section>}
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600"><strong>Cómo leer estos datos:</strong> cada indicador usa las respuestas válidas de su pregunta. Los datos ausentes o ambiguos se excluyen; el valor cero sí se conserva.</p>
        {relations.length > 0 && profiles.length > 0 && <EmployabilityRelations relations={relations} profiles={profiles} />}
    </section>;
}
