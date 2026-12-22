import { calcularDistribucionFrecuencias, calcularEstadisticasUnivariadas, describirCuantitativa } from './statistics';
import { normalizarPlazo, normalizarSector, normalizarSituacion, type Row } from './importPipeline';
import { normalizarTexto } from './dataMappers';

export const employmentCountCategories = ['1 empleo', '2 empleos', '3 empleos', 'Más de 3 empleos'] as const;
export const tenureCategories = ['Menos de 1 año', 'Entre 1 a 2 años', 'Entre 2 a 5 años', 'Entre 5 a 8 años', 'Entre 8 a 11 años', 'Entre 11 a 15 años', 'Entre 15 a 20 años', 'Entre 20 a 25 años', 'Más de 25 años'] as const;
const businessQuestionDefinitions = [
    { key: 'origen', field: 'origen_emprendimiento', order: ['Idea conjunta con compañeros', 'Idea propia', 'Otro', 'StartUp', 'Spin-off'] },
    { key: 'entregable', field: 'tipo_entregable_negocio', order: ['Producto', 'Servicio', 'Ambos'] },
    { key: 'financiamiento', field: 'financiamiento_negocio', order: ['Financiamiento propio', 'Inversores', 'Préstamos bancarios'] },
    { key: 'satisfaccion', field: 'satisfaccion_negocio', order: ['Satisfecho', 'Algo satisfecho', 'Insatisfecho'] },
] as const;

function normalizeEmploymentCount(value: unknown): string | null {
    const text = normalizarTexto(value);
    if (text === '1' || text === '1 empleo' || text === '1 empleos') return employmentCountCategories[0];
    if (text === '2' || text === '2 empleo' || text === '2 empleos') return employmentCountCategories[1];
    if (text === '3' || text === '3 empleo' || text === '3 empleos') return employmentCountCategories[2];
    if (/^(mas de 3|mas de tres)(?: empleo(?:s)?)?$/.test(text)) return employmentCountCategories[3];
    return null;
}

function normalizeBusinessCategory(field: string, value: unknown): string | null {
    const text = normalizarTexto(value);
    if (!text) return null;
    if (field === 'origen_emprendimiento') {
        if (text.includes('idea conjunta')) return 'Idea conjunta con compañeros';
        if (text.includes('idea propia')) return 'Idea propia';
        if (text === 'otro' || text.startsWith('otro ')) return 'Otro';
        if (text === 'startup' || text === 'start up') return 'StartUp';
        if (text === 'spin off' || text === 'spinoff') return 'Spin-off';
    } else if (field === 'tipo_entregable_negocio') {
        if (text === 'producto') return 'Producto';
        if (text === 'servicio') return 'Servicio';
        if (text === 'ambos') return 'Ambos';
    } else if (field === 'financiamiento_negocio') {
        if (text.includes('financiamiento propio')) return 'Financiamiento propio';
        if (text.includes('inversor')) return 'Inversores';
        if (text.includes('prestam') && text.includes('banc')) return 'Préstamos bancarios';
    } else if (field === 'satisfaccion_negocio') {
        if (text === 'satisfecho') return 'Satisfecho';
        if (text === 'algo satisfecho') return 'Algo satisfecho';
        if (text === 'insatisfecho') return 'Insatisfecho';
    }
    return String(value).trim().replace(/[.]+$/, '') || null;
}

function describeBusinessFrequency(valid: Array<{ nombre: string; cantidad: number; porcentaje: number }>, total: number) {
    if (!total) return 'Sin respuestas válidas para esta pregunta.';
    const maximum = Math.max(...valid.map(row => row.cantidad));
    const mostCommon = valid.filter(row => row.cantidad === maximum);
    return `${mostCommon.map(row => `${row.nombre}: ${row.cantidad} (${row.porcentaje.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%)`).join('; ')} ${mostCommon.length === 1 ? 'es la respuesta más frecuente' : 'son las respuestas más frecuentes'} entre ${total} respuestas válidas.`;
}

export function resumirEmpleabilidad(rows: Row[], limiteExperiencia = 3, anioReferencia = new Date().getFullYear()) {
    const years = rows.map(r => r.anios_vida_profesional_normalizados)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const experienceFrequency = calcularDistribucionFrecuencias(years.map(v => `${v} años`))
        .sort((a, b) => Number.parseFloat(a.nombre) - Number.parseFloat(b.nombre));
    const experienceDescription = describirCuantitativa(years);
    const unemployment = rows.map(r => r.tiempo_desempleado_meses)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const unemploymentDistribution = calcularDistribucionFrecuencias(unemployment.map(v => `${v} meses`))
        .sort((a, b) => Number.parseFloat(a.nombre) - Number.parseFloat(b.nombre));
    const unemploymentZero = unemployment.filter(v => v === 0).length;
    const unemploymentUnderThree = unemployment.filter(v => v < 3).length;
    const unemploymentSum = unemployment.reduce((sum, value) => sum + value, 0);
    const tenureByNormalized = new Map(tenureCategories.map(category => [normalizarTexto(category), category]));
    const tenureValues = rows.map(row => {
        const raw = (row.respuestas_originales as Row | undefined)?.antiguedad_trabajo_actual ?? row.antiguedad_trabajo_actual;
        return tenureByNormalized.get(normalizarTexto(raw)) ?? null;
    });
    const tenureValid = tenureValues.filter((value): value is typeof tenureCategories[number] => value !== null);
    const tenureDistribution = tenureCategories.map(nombre => ({
        nombre,
        cantidad: tenureValid.filter(value => value === nombre).length,
        porcentaje: tenureValid.length ? Number((tenureValid.filter(value => value === nombre).length / tenureValid.length * 100).toFixed(2)) : 0,
    })).filter(item => item.cantidad > 0);
    const employmentCountValues = rows.map(row => normalizeEmploymentCount(row.cantidad_empleos_desempenados));
    const employmentCountValid = employmentCountValues.filter((value): value is string => value !== null);
    const employmentCountDistribution = employmentCountCategories.map(nombre => {
        const cantidad = employmentCountValid.filter(value => value === nombre).length;
        return { nombre, cantidad, porcentaje: employmentCountValid.length ? Number((cantidad / employmentCountValid.length * 100).toFixed(2)) : 0 };
    });
    const employmentCountLeaderCount = Math.max(0, ...employmentCountDistribution.map(item => item.cantidad));
    const employmentCountLeaders = employmentCountDistribution.filter(item => item.cantidad === employmentCountLeaderCount && item.cantidad > 0);
    const employmentCountInterpretation = employmentCountLeaders.length
        ? `${employmentCountLeaders.map(item => `${item.nombre} (${item.cantidad}; ${item.porcentaje.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%)`).join(' y ')} ${employmentCountLeaders.length === 1 ? 'es la categoría más frecuente' : 'son las categorías más frecuentes'} entre ${employmentCountValid.length} respuestas válidas.`
        : 'No hay respuestas válidas para interpretar la cantidad de empleos desde la titulación.';
    const entrepreneurs = rows.filter(row => normalizarSituacion(row.situacion_laboral_actual) === 'Emprendimiento Propio');
    const entrepreneurPercent = rows.length ? Number((entrepreneurs.length / rows.length * 100).toFixed(2)) : null;
    const businessDistributions = Object.fromEntries(businessQuestionDefinitions.map(definition => {
        const values = entrepreneurs.map(row => {
            const original = (row.respuestas_originales as Row | undefined)?.[definition.field];
            return normalizeBusinessCategory(definition.field, original ?? row[definition.field]);
        });
        const validValues = values.filter((value): value is string => value !== null);
        const otherValues = [...new Set(validValues)].filter(value => !(definition.order as readonly string[]).includes(value)).sort((a, b) => a.localeCompare(b, 'es-BO'));
        const categories = [...definition.order.filter(category => validValues.includes(category)), ...otherValues];
        const distribution = categories.map(nombre => {
            const cantidad = validValues.filter(value => value === nombre).length;
            return { nombre, cantidad, porcentaje: Number((cantidad / validValues.length * 100).toFixed(2)) };
        });
        return [definition.key, {
            total: entrepreneurs.length,
            validas: validValues.length,
            sinRespuesta: entrepreneurs.length - validValues.length,
            distribucion: distribution,
            interpretacion: describeBusinessFrequency(distribution, validValues.length),
        }];
    })) as Record<(typeof businessQuestionDefinitions)[number]['key'], {
        total: number; validas: number; sinRespuesta: number;
        distribucion: Array<{ nombre: string; cantidad: number; porcentaje: number }>;
        interpretacion: string;
    }>;
    const spinOffCount = businessDistributions.origen.distribucion.find(row => row.nombre === 'Spin-off')?.cantidad ?? 0;
    const situation = rows.map(r => normalizarSituacion(r.situacion_laboral_actual));
    const validStatus = situation.filter((v): v is string => v !== null);
    const employed = validStatus.filter(v => v !== 'Desempleado / En Búsqueda').length;
    const sectors = rows.filter(r => normalizarSituacion(r.situacion_laboral_actual) === 'Empleado en Organización')
        .map(r => normalizarSector(r.sector_empresa_trabajo)).filter((v): v is string => v !== null);
    const intervals = rows.map(r => normalizarPlazo(r.tiempo_conseguir_primer_empleo))
        .filter((v): v is string => v !== null);
    const early = intervals.filter(s => ['Ya trabajaba antes de titularse', 'Menos de 1 mes', 'Entre 1 - 4 meses'].includes(s)).length;
    const pct = (n: number, total: number) => total ? Number((n / total * 100).toFixed(1)) : null;
    const pct2 = (n: number, total: number) => total ? Number((n / total * 100).toFixed(2)) : null;
    const juniorCount = years.filter(v => v <= limiteExperiencia).length;
    const groups = [['0–3 años', (v: number) => v <= 3], ['Más de 3–10 años', (v: number) => v > 3 && v <= 10], ['Más de 10 años', (v: number) => v > 10]] as const;
    const cohortRows = rows.filter(r => typeof r.anio_egreso === 'number' && Number.isInteger(r.anio_egreso) && r.anio_egreso >= 1900 && r.anio_egreso <= anioReferencia);
    const cohorts = calcularDistribucionFrecuencias(cohortRows.map(r => String(r.anio_egreso)));
    const ocupacionPorCohorte = [...cohorts].sort((a,b)=>Number(a.nombre)-Number(b.nombre)).map(cohort => {
        const group = cohortRows.filter(r=>String(r.anio_egreso)===cohort.nombre);
        const valid = group.map(r=>normalizarSituacion(r.situacion_laboral_actual)).filter((v):v is string=>v!==null);
        const working = valid.filter(v=>v!=='Desempleado / En Búsqueda').length;
        return { anio: Number(cohort.nombre), respuestas: group.length, ocupados: working, base: valid.length, excluidos: group.length-valid.length, porcentaje: pct(working,valid.length) };
    });

    // Perfil demográfico y remuneración salarial (Tablas 4, 5 y 22 del informe)
    const rawEdades = rows.map(r => String(r.edad ?? '').trim()).filter(Boolean);
    const edad = calcularDistribucionFrecuencias(rawEdades).sort((a, b) => (parseFloat(a.nombre) || 0) - (parseFloat(b.nombre) || 0));
    
    const rawGeneros = rows.map(r => String(r.genero ?? '').trim()).filter(Boolean);
    const genero = calcularDistribucionFrecuencias(rawGeneros).sort((a, b) => b.cantidad - a.cantidad);

    const remOrder = [
        'Menor a Bs. 2500',
        'Entre Bs. 2.500 - Bs. 3.500',
        'Entre Bs. 3.501 - Bs. 5.000',
        'Entre Bs. 5.001 - Bs. 7.000',
        'Entre Bs. 7.001 - Bs. 10.000',
        'Más de Bs. 10.000',
    ];
    const employedRows = rows.filter(r => normalizarSituacion(r.situacion_laboral_actual) === 'Empleado en Organización');
    const rawRem = employedRows.map(r => String(r.remuneracion_mensual ?? '').trim()).filter(Boolean);
    const remuneracion = calcularDistribucionFrecuencias(rawRem).sort((a, b) => {
        const idxA = remOrder.indexOf(a.nombre);
        const idxB = remOrder.indexOf(b.nombre);
        if (idxA >= 0 && idxB >= 0) return idxA - idxB;
        return b.cantidad - a.cantidad;
    });

    return {
        experiencia: {
            ...calcularEstadisticasUnivariadas(years),
            modas: experienceDescription.modas,
            minimo: experienceDescription.minimo,
            maximo: experienceDescription.maximo,
            rango: experienceDescription.rango,
            varianzaMuestral: experienceDescription.varianzaMuestral === null ? null : Number(experienceDescription.varianzaMuestral.toFixed(2)),
        },
        desempleo: calcularEstadisticasUnivariadas(unemployment),
        experienciaFrecuencias: experienceFrequency,
        desempleoDistribucion: unemploymentDistribution,
        desempleoSuma: Number(unemploymentSum.toFixed(2)),
        desempleoCero: { cantidad: unemploymentZero, porcentaje: pct2(unemploymentZero, unemployment.length) },
        desempleoMenosTres: { cantidad: unemploymentUnderThree, porcentaje: pct2(unemploymentUnderThree, unemployment.length) },
        antiguedadLaboral: { total: rows.length, validas: tenureValid.length, sinRespuesta: rows.length - tenureValid.length, distribucion: tenureDistribution },
        cantidadEmpleos: {
            total: rows.length,
            validas: employmentCountValid.length,
            sinRespuesta: rows.length - employmentCountValid.length,
            distribucion: employmentCountDistribution,
            interpretacion: employmentCountInterpretation,
        },
        emprendimientos: {
            totalTitulados: rows.length,
            cantidad: entrepreneurs.length,
            porcentaje: entrepreneurPercent,
            spinOffCount,
            spinOffEstado: spinOffCount ? `${spinOffCount} registro${spinOffCount === 1 ? '' : 's'} identificado${spinOffCount === 1 ? '' : 's'}` : 'Sin registros identificados',
            ...businessDistributions,
        },
        experienciaExcluidos: rows.length - years.length, desempleoExcluidos: rows.length - unemployment.length,
        situaciones: calcularDistribucionFrecuencias(validStatus), sectores: calcularDistribucionFrecuencias(sectors),
        plazos: calcularDistribucionFrecuencias(intervals), experienciaGrupos: groups.map(([nombre, test]) => ({ nombre, cantidad: years.filter(test).length })),
        ocupacion: { cantidad: employed, validos: validStatus.length, excluidos: rows.length - validStatus.length, porcentaje: pct(employed, validStatus.length) },
        insercion: { cantidad: early, validos: intervals.length, excluidos: rows.length - intervals.length, porcentaje: pct(early, intervals.length) },
        segmentacion: { juniorCount, consolidadoCount: years.length - juniorCount, juniorPct: pct(juniorCount, years.length) ?? 0,
            consolidadoPct: pct(years.length - juniorCount, years.length) ?? 0 },
        cohortes: cohorts,
        egreso: { anioReferencia, estadisticas: calcularEstadisticasUnivariadas(cohortRows.map(r=>anioReferencia-Number(r.anio_egreso))), excluidos: rows.length-cohortRows.length },
        ocupacionPorCohorte,
        edad,
        genero,
        remuneracion,
    };
}
export type EmployabilitySummary = ReturnType<typeof resumirEmpleabilidad>;
