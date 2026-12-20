'use client';
import type { FormationSummary } from '@/lib/postgraduate';
import type { FormationRelation } from '@/lib/formationAnalysis';
import type { ReportProfile } from '@/lib/reportMultivariate';
import { Distribution, Indicator, percentLabel } from './AnalyticsUI';
import { FormationRelations } from './FormationRelations';
import { ReportMultivariateProfiles } from './ReportMultivariateProfiles';

export function TabTitulados({ summary: s, relations, reportProfiles }: { summary: FormationSummary; relations: FormationRelation[]; reportProfiles: ReportProfile[] }) {
    const areas = s.areas;
    const levels = s.niveles;
    const concentration = s.concentracion;
    const leader = areas[0];
    const levelsTotal = levels.reduce((n, row) => n + row.cantidad, 0);
    const lugaresCursadosTotal = s.lugaresCursados.reduce((n, r) => n + r.cantidad, 0);
    const lugaresPreferidosTotal = s.lugaresPreferidos.reduce((n, r) => n + r.cantidad, 0);

    return <section className="space-y-6 [&>details]:hidden" aria-labelledby="hu2-title">
        <header>
            <p className="text-xs font-semibold uppercase tracking-widest text-umss-azul">Formación continua</p>
            <h2 id="hu2-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-900">¿En qué quieren especializarse?</h2>
            <p className="mt-2 text-sm text-slate-500">Preferencias temáticas para orientar el estudio de nuevas ofertas académicas.</p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Indicator label="Interés en estudiar un posgrado" value={s.interesados + s.sinInteres ? percentLabel(s.interesados / (s.interesados + s.sinInteres) * 100) : '—'} detail={<>{s.interesados} de {s.interesados + s.sinInteres} respuestas Sí/No válidas · {s.interesNoUtilizable} sin respuesta utilizable.</>} />
            <Indicator label="Interesados con área declarada" value={concentration.total} detail={<>{s.sinArea} interesados sin área. Base de los porcentajes temáticos.</>} />
            <Indicator label="Área con más preferencias" value={leader ? percentLabel(leader.cantidad / concentration.total * 100) : '—'} detail={leader ? <>{leader.nombre} · {leader.cantidad} respuestas</> : 'No hay áreas declaradas.'} />
            <Indicator label="Concentración en las dos primeras áreas" value={concentration.total ? percentLabel(concentration.porcentaje) : '—'} detail={concentration.total ? `${concentration.superaUmbral ? 'Supera' : 'No supera'} el umbral orientativo del 70%.` : 'Se necesitan respuestas para calcularla.'} />
        </div>

        <p className="text-sm leading-relaxed text-slate-600">Interés en posgrado: <strong className="text-slate-800">{s.interesados} sí</strong> · {s.sinInteres} no{s.interesNoUtilizable > 0 && ` · ${s.interesNoUtilizable} sin respuesta válida`}. Las preferencias por área se calculan sobre {concentration.total} personas interesadas con área declarada.{s.areasFueraRuta > 0 && ` Se excluyen ${s.areasFueraRuta} áreas declaradas fuera de esa condición.`}</p>

        <div className="grid items-start gap-5 xl:grid-cols-3">
            <div className="xl:col-span-2">
                <Distribution title="Áreas de interés futuro" description="De mayor a menor preferencia. Escala común de 0 a 100%; la tabla incluye el porcentaje acumulado." data={areas} cumulative />
            </div>
            <aside className="space-y-5">
                <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                    <p className="text-xs font-semibold uppercase tracking-wider text-umss-azul">Lectura para la decisión</p>
                    <h3 className="mt-3 font-semibold text-slate-900">{concentration.total ? 'Temas que conviene estudiar primero' : 'Pendiente de datos'}</h3>
                    {concentration.total ? <>
                        <ol className="mt-3 space-y-2 text-sm text-slate-700">
                            {areas.slice(0, 2).map((area, i) => (
                                <li key={area.nombre} className="flex items-baseline gap-2">
                                    <span className="font-bold text-umss-azul">{i + 1}.</span>{area.nombre}
                                </li>
                            ))}
                        </ol>
                        <p className="mt-4 text-xs leading-relaxed text-slate-600">
                            En conjunto reúnen {percentLabel(concentration.porcentaje)} de las preferencias declaradas. Para abrir un programa también deben evaluarse costos, cupos y demanda efectiva.
                        </p>
                    </> : <p className="mt-3 text-sm text-slate-600">Carga las respuestas oficiales para identificar las áreas prioritarias.</p>}
                </article>
                <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                    <h3 className="text-sm font-semibold text-slate-800">Nivel de posgrado deseado</h3>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">
                        La encuesta disponible recoge áreas de interés, pero no el nivel de posgrado deseado. Por eso esta vista no presenta una distribución de preferencias entre Maestría, Especialidad y Doctorado. La formación ya cursada se muestra aparte como antecedente.
                    </p>
                </article>
            </aside>
        </div>

        {/* Antecedentes de posgrado cursado e instituciones preferidas (Tablas 8 y 10 del informe) */}
        <div className="border-t border-slate-200 pt-6">
            <div className="mb-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Contexto y preferencias institucionales</p>
                <h3 className="mt-2 text-lg font-semibold text-slate-900">Instituciones de posgrado y antecedentes académicos</h3>
                <p className="mt-1 text-sm text-slate-500">
                    Instituciones donde cursaron posgrados previos y organizaciones donde desearían cursar futuros programas (Tablas 8 y 10 del informe).
                </p>
            </div>
            <div className="grid gap-5 lg:grid-cols-3">
                <Distribution
                    title="Nivel de posgrado cursado o en curso"
                    description={`${levelsTotal} respuestas con un nivel reconocido (Tabla 7 del informe).`}
                    data={levels}
                    tone="teal"
                />
                <Distribution
                    title="Institución donde cursó posgrado"
                    description={`Base: ${lugaresCursadosTotal} titulados con formación cursada (Tabla 8 del informe).`}
                    data={s.lugaresCursados}
                />
                <Distribution
                    title="Organización preferida para posgrado"
                    description={`Base: ${lugaresPreferidosTotal} titulados interesados en posgrado (Tabla 10 del informe).`}
                    data={s.lugaresPreferidos}
                    tone="teal"
                />
            </div>
        </div>

        <FormationRelations relations={relations} />
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="red-egresados-title"><h3 id="red-egresados-title" className="font-semibold text-slate-900">Red oficial de egresados</h3><p className="mt-1 text-sm text-slate-600">Interés declarado en formar parte de una red de contactos; no representa membresía ni participación real.</p><div className="mt-4 grid gap-3 sm:grid-cols-3"><Indicator label="Participantes" value={s.redEgresados.total} detail={`${s.redEgresados.validas} respuestas Sí/No válidas`} /><Indicator label="Interesados" value={s.redEgresados.si} detail="Respondieron Sí" /><Indicator label="Porcentaje de interés" value={`${s.redEgresados.porcentajeSi.toFixed(2)} %`} detail={`Base: ${s.redEgresados.validas} respuestas válidas`} /></div><p className="my-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-950">El {s.redEgresados.porcentajeSi.toFixed(2)} % de los titulados manifestó interés en formar parte de una red oficial de contactos de la carrera.</p><div className="grid gap-2">{s.redEgresados.distribucion.map(row => <div key={row.nombre}><div className="flex justify-between text-sm"><span>{row.nombre}</span><strong>{row.cantidad} ({row.porcentaje.toFixed(2)} %)</strong></div><div className="mt-1 h-3 rounded bg-slate-100"><div className="h-3 rounded bg-teal-700" style={{width:`${row.porcentaje}%`}} /></div></div>)}</div></section>
        <ReportMultivariateProfiles profiles={reportProfiles} title="Perfiles de formación del informe" />

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            <strong>Cómo se calculan las preferencias:</strong>
            <p className="mt-3 leading-relaxed">
                Cada frecuencia relativa divide la cantidad de respuestas de un área entre el total con área declarada. El porcentaje acumulado sigue el orden de mayor a menor frecuencia. El umbral del 70% es orientativo y no demuestra por sí solo viabilidad técnica o financiera.
            </p>
        </div>
    </section>;
}
