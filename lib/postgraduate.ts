import { normalizarTexto } from './dataMappers';
import type { Row } from './importPipeline';
import { calcularChiCuadrada, calcularConcentracion, calcularDistribucionFrecuencias } from './statistics';

// Catálogos explícitos: no adivinar un nivel o una fuente a partir de texto parcial.
const levels = ['Diplomado', 'Especialidad', 'Maestría', 'Doctorado', 'Posdoctorado'];
export function normalizarNivelPosgrado(value: unknown): string | null {
    const key = normalizarTexto(value).replace(/^(post doctorado|pos doctorado|postdoctorado)$/, 'posdoctorado');
    return levels.find(label => normalizarTexto(label) === key) ?? null;
}

const financing = new Map([
    ['financiado con recursos propios', 'Recursos propios'],
    ['recursos propios', 'Recursos propios'],
    ['total financiamiento por medio de una beca', 'Beca total'],
    ['beca total', 'Beca total'],
    ['financiado parcialmente por medio de una beca', 'Beca parcial'],
    ['beca parcial', 'Beca parcial'],
]);
export const normalizarFinanciamiento = (value: unknown) => financing.get(normalizarTexto(value)) ?? null;
const futureFunding = new Map([
    ['recursos propios', 'Recursos propios'], ['becas', 'Becas'], ['beca', 'Becas'],
    ['prestamos educativos', 'Préstamos educativos'], ['credito educativo', 'Préstamos educativos'],
    ['apoyo empresarial', 'Apoyo empresarial'], ['otros', 'Otros'], ['otro', 'Otros'],
]);
export const normalizarFinanciamientoFuturo = (value: unknown) => futureFunding.get(normalizarTexto(value)) ?? null;
const yes = (value: unknown) => normalizarTexto(value) === 'si';
const sortedFrequency = (values: string[]) => calcularDistribucionFrecuencias(values).sort((a, b) => b.cantidad - a.cantidad);
const thematicAreas = ['IA', 'Ingeniería de Software', 'Redes de Datos y Seguridad', 'Base de Datos', 'Robótica'];
export const normalizarAreaPosgrado = (value: unknown) => {
    const original = String(value ?? '').trim().replace(/\s+/g, ' ');
    return thematicAreas.find(label => normalizarTexto(label) === normalizarTexto(original)) ?? original;
};

export function resumirFormacion(rows: Row[]) {
    const interested = rows.filter(r => yes(r.interes_futuro_posgrado));
    const areas = sortedFrequency(interested.map(r => normalizarAreaPosgrado(r.area_interes_posgrado)).filter(Boolean));
    const levelsDone = rows.filter(r => yes(r.ha_realizado_posgrado))
        .map(r => normalizarNivelPosgrado(r.nivel_posgrado_cursado)).filter((v): v is string => v !== null);
    const sinInteres = rows.filter(r => normalizarTexto(r.interes_futuro_posgrado) === 'no').length;
    const redSi = rows.filter(r => normalizarTexto(r.interes_red_contactos) === 'si').length;
    const redNo = rows.filter(r => normalizarTexto(r.interes_red_contactos) === 'no').length;
    const redBase = redSi + redNo;
    const conArea = areas.reduce((n, r) => n + r.cantidad, 0);

    // Lugares cursados (Tabla 8 del informe, n=98) y preferidos (Tabla 10 del informe, n=123)
    const lugaresCursados = sortedFrequency(
        rows.filter(r => yes(r.ha_realizado_posgrado))
            .map(r => String(r.institucion_posgrado_cursado ?? '').trim())
            .filter(Boolean)
    );
    const lugaresPreferidos = sortedFrequency(
        interested
            .map(r => String(r.institucion_optaria_posgrado ?? '').trim())
            .filter(Boolean)
    );

    return {
        total: rows.length, interesados: interested.length, sinInteres,
        redEgresados: { total: rows.length, validas: redBase, sinRespuesta: rows.length - redBase, si: redSi, no: redNo, porcentajeSi: redBase ? Number((redSi / redBase * 100).toFixed(2)) : 0, distribucion: [{ nombre: 'Sí', cantidad: redSi, porcentaje: redBase ? Number((redSi / redBase * 100).toFixed(2)) : 0 }, { nombre: 'No', cantidad: redNo, porcentaje: redBase ? Number((redNo / redBase * 100).toFixed(2)) : 0 }] },
        interesNoUtilizable: rows.length - interested.length - sinInteres,
        areas, niveles: sortedFrequency(levelsDone), concentracion: calcularConcentracion(areas),
        sinArea: interested.length - conArea,
        areasFueraRuta: rows.filter(r => !yes(r.interes_futuro_posgrado) && String(r.area_interes_posgrado ?? '').trim()).length,
        lugaresCursados,
        lugaresPreferidos,
    };
}
export type FormationSummary = ReturnType<typeof resumirFormacion>;

export function resumirFinanciamiento(rows: Row[]) {
    const pares: { varX: string; varY: string }[] = [];
    const fuentes: string[] = [];
    const exclusiones = { sinPosgrado: 0, rutaNoConfirmada: 0, incompletas: 0, noReconocidas: 0 };
    for (const row of rows) {
        const route = normalizarTexto(row.ha_realizado_posgrado);
        if (route === 'no') { exclusiones.sinPosgrado++; continue; }
        if (route !== 'si') { exclusiones.rutaNoConfirmada++; continue; }
        const nivel = normalizarNivelPosgrado(row.nivel_posgrado_cursado);
        const fuente = normalizarFinanciamiento(row.financiamiento_posgrado_cursado);
        if (fuente) fuentes.push(fuente);
        if (!String(row.nivel_posgrado_cursado ?? '').trim() || !String(row.financiamiento_posgrado_cursado ?? '').trim()) {
            exclusiones.incompletas++; continue;
        }
        if (!nivel || !fuente) { exclusiones.noReconocidas++; continue; }
        pares.push({ varX: nivel, varY: fuente });
    }
    pares.sort((a, b) => levels.indexOf(a.varX) - levels.indexOf(b.varX) || a.varY.localeCompare(b.varY, 'es'));
    const pct2 = (n: number) => Number((fuentes.length ? n / fuentes.length * 100 : 0).toFixed(2));
    const distribucion = sortedFrequency(fuentes).map(row => ({ ...row, porcentaje: pct2(row.cantidad) }));
    const totalBecas = fuentes.filter(f => f === 'Beca total' || f === 'Beca parcial').length;
    const propias = fuentes.filter(f => f === 'Recursos propios').length;
    const distribucionAgrupada = [
        { nombre: 'Recursos propios', cantidad: propias, porcentaje: pct2(propias) },
        { nombre: 'Becas parciales y totales', cantidad: totalBecas, porcentaje: pct2(totalBecas) },
    ].filter(row => row.cantidad > 0);
    const fmtPct = (n: number) => (fuentes.length ? n / fuentes.length * 100 : 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const interpretacion = fuentes.length
        ? `De los ${fuentes.length} titulados que respondieron esta pregunta, ${propias} financiaron sus estudios con recursos propios (${fmtPct(propias)} %) y ${totalBecas} accedieron a becas parciales o totales (${fmtPct(totalBecas)} %).`
        : 'No hay respuestas válidas sobre financiamiento de estudios cursados.';
    const futureRows = rows.map(row => normalizarFinanciamientoFuturo(row.financiamiento_posgrado_futuro)).filter((v): v is string => v !== null);
    const financiamientoFuturo = sortedFrequency(futureRows).map(row => ({ ...row, porcentaje: Number((row.cantidad / futureRows.length * 100).toFixed(2)) }));
    const notaFinanciamientoFuturo = financiamientoFuturo.length
        ? 'Distribución de fuentes previstas declaradas para futuros estudios.'
        : 'La encuesta actual no dispone de información específica sobre el financiamiento previsto para futuros estudios de posgrado';
    const conBeca = fuentes.filter(f => f === 'Beca total' || f === 'Beca parcial').length;
    
    // Versión agrupada (2x2) para contraste y Test Exacto de Fisher (Cruce A de ARCUSUR)
    const paresAgrupados = pares.map(p => ({
        varX: p.varX === 'Diplomado' ? 'Diplomado' : 'Posgrado superior',
        varY: p.varY === 'Recursos propios' ? 'Recursos propios' : 'Con beca',
    }));

    return {
        total: rows.length, fuentesValidas: fuentes.length, distribucion, distribucionAgrupada, interpretacion,
        financiamientoFuturo, financiamientoFuturoValidas: futureRows.length, notaFinanciamientoFuturo,
        conBeca, porcentajeBeca: fuentes.length ? conBeca / fuentes.length * 100 : null,
        chi: calcularChiCuadrada(pares),
        chiAgrupada: calcularChiCuadrada(paresAgrupados),
        exclusiones,
        excluidosCruce: rows.length - pares.length,
    };
}
export type FinancingSummary = ReturnType<typeof resumirFinanciamiento>;

export function filasCruceFinanciamiento(summary: FinancingSummary) {
    const c = summary.chi;
    return c.filas.flatMap((nivel, i) => c.columnas.map((fuente, j) => ({
        nivel_cursado: nivel, financiamiento_utilizado: fuente, cantidad: c.matriz[i][j],
        porcentaje_del_nivel: c.matriz[i][j] / c.totalesFila[i] * 100,
        frecuencia_esperada: c.esperadas[i][j], total_nivel: c.totalesFila[i],
        base_cruce: c.total,
    })));
}
