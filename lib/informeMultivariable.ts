import { normalizarTexto, codigoOrdinal } from './dataMappers';
import { normalizarSector, normalizarSituacion, type Row } from './importPipeline';
import { normalizarAreaPosgrado } from './postgraduate';

export type MultivariableCell = { fila: string; columna: string; cantidad: number; porcentajeFila: number };
export type InformeMultivariable = {
    id: string; titulo: string; descripcion: string; filaLabel: string; columnaLabel: string;
    total: number; excluidos: number; filas: string[]; columnas: string[]; celdas: MultivariableCell[];
};

const clean = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ');
const category = (value: unknown) => clean(value) || null;
const yesNo = (value: unknown) => {
    const normalized = normalizarTexto(value);
    if (normalized === 'si') return 'Sí';
    if (normalized === 'no') return 'No';
    return null;
};
const ordinalLabels: Record<'acuerdo' | 'empleador', string[]> = {
    acuerdo: ['Totalmente en desacuerdo', 'En desacuerdo', 'De acuerdo', 'Totalmente de acuerdo'],
    empleador: ['Totalmente desacuerdo', 'Parcialmente de acuerdo', 'Totalmente de acuerdo'],
};

const ordinal = (value: unknown, scale: 'acuerdo' | 'empleador' = 'acuerdo') => {
    const direct = codigoOrdinal(value, scale);
    if (direct !== null) return ordinalLabels[scale][direct - 1];
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;

    // Las escalas se guardan normalizadas como puntajes (1, 2.3333, 3.6667, 5),
    // pero los cruces necesitan recuperar la categoría ordinal original.
    const labels = ordinalLabels[scale];
    const nearest = labels
        .map((label, index) => ({ label, distance: Math.abs(value - (1 + index * 4 / (labels.length - 1))) }))
        .sort((a, b) => a.distance - b.distance)[0];
    return nearest && nearest.distance < 0.01 ? nearest.label : null;
};
const sector = (value: unknown) => {
    const normalized = normalizarSector(value);
    return normalized === 'Sector Público' ? 'Público' : normalized === 'Sector Privado' ? 'Privado' : normalized;
};
const situation = (value: unknown) => normalizarSituacion(value);
const combo = (...values: (string | null)[]) => values.every(Boolean) ? values.join(' / ') : null;

function build(rows: Row[], config: Omit<InformeMultivariable, 'total' | 'excluidos' | 'filas' | 'columnas' | 'celdas'> & {
    pair: (row: Row) => { fila: string; columna: string } | null;
}): InformeMultivariable {
    const valid = rows.map(config.pair).filter((value): value is { fila: string; columna: string } => Boolean(value?.fila && value.columna));
    const filas = [...new Set(valid.map(value => value.fila))];
    const columnas = [...new Set(valid.map(value => value.columna))];
    const celdas = filas.flatMap(fila => {
        const totalFila = valid.filter(value => value.fila === fila).length;
        return columnas.map(columna => {
            const cantidad = valid.filter(value => value.fila === fila && value.columna === columna).length;
            return { fila, columna, cantidad, porcentajeFila: totalFila ? cantidad / totalFila * 100 : 0 };
        });
    });
    return { ...config, total: valid.length, excluidos: rows.length - valid.length, filas, columnas, celdas };
}

/** Tablas multivariables descriptivas del capítulo 7 del informe. */
export function buildInformeMultivariable(graduates: Row[], employers: Row[]): InformeMultivariable[] {
    return [
        build(employers, {
            id: 'tamano-contratacion-futura', titulo: 'Contratación previa y futura según tamaño de organización',
            descripcion: 'Relaciona el tamaño de la organización con la contratación histórica y la posibilidad de contratación futura.',
            filaLabel: 'Tamaño de organización', columnaLabel: 'Contratación previa / futura',
            pair: row => { const fila = category(row.tamano_organizacion); const previa = yesNo(row.ha_contratado_sistemas); const futura = category(row.probabilidad_incorporacion_futura); return fila && combo(previa, futura) ? { fila, columna: combo(previa, futura)! } : null; },
        }),
        build(employers, {
            id: 'tipo-formacion-convocatoria', titulo: 'Formación requerida y canales de convocatoria según tipo de organización',
            descripcion: 'Compara el nivel de formación solicitado y el medio de convocatoria entre organizaciones públicas y privadas.',
            filaLabel: 'Tipo de organización', columnaLabel: 'Formación requerida / convocatoria',
            pair: row => { const fila = category(row.tipo_organizacion); const formacion = category(row.nivel_formacion_demandado); const medio = category(row.medio_convocatoria); return fila && combo(formacion, medio) ? { fila, columna: combo(formacion, medio)! } : null; },
        }),
        build(graduates, {
            id: 'area-valoracion-formacion-previa', titulo: 'Área de interés y valoración del posgrado según formación previa',
            descripcion: 'Relaciona la formación complementaria previa con el área de interés y la valoración de la oferta de posgrado.',
            filaLabel: 'Formación complementaria previa', columnaLabel: 'Área de interés / valoración',
            pair: row => { const fila = yesNo(row.ha_realizado_posgrado); const area = normalizarTexto(row.interes_futuro_posgrado) === 'si' ? category(normalizarAreaPosgrado(row.area_interes_posgrado)) : null; const valoracion = ordinal(row.opinion_posgrado_fcyt); return fila && combo(area, valoracion) ? { fila, columna: combo(area, valoracion)! } : null; },
        }),
        build(graduates, {
            id: 'sector-formacion-remuneracion', titulo: 'Relación entre formación, empleo y remuneración según sector',
            descripcion: 'Relaciona el sector de empleo, la percepción de pertinencia de la formación y el rango de remuneración.',
            filaLabel: 'Sector laboral', columnaLabel: 'Relación formación-empleo / remuneración',
            pair: row => { if (situation(row.situacion_laboral_actual) !== 'Empleado en Organización') return null; const fila = sector(row.sector_empresa_trabajo); const relacion = ordinal(row.pertinencia_laboral_carrera); const remuneracion = category(row.remuneracion_mensual); return fila && combo(relacion, remuneracion) ? { fila, columna: combo(relacion, remuneracion)! } : null; },
        }),
        build(graduates, {
            id: 'situacion-satisfaccion-concordancia', titulo: 'Satisfacción y adecuación al trabajo según situación laboral',
            descripcion: 'Compara la satisfacción con la carrera y la concordancia de la formación dentro de cada situación laboral.',
            filaLabel: 'Situación laboral', columnaLabel: 'Satisfacción / concordancia',
            pair: row => { const fila = situation(row.situacion_laboral_actual); const satisfaccion = ordinal(row.satisfaccion_global_carrera); const concordancia = ordinal(row.concordancia_formacion_requerimientos); return fila && combo(satisfaccion, concordancia) ? { fila, columna: combo(satisfaccion, concordancia)! } : null; },
        }),
    ];
}
