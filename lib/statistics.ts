// lib/statistics.ts
import * as ss from 'simple-statistics';
import jStat from 'jstat';

// Decisión metodológica, no estimación de la encuesta. Debe fijarse antes del contraste.
export const SIGNIFICANCE_LEVEL = 0.05;

export function describirNominal(values: unknown[]) {
    const normalized = values.filter((v): v is string => typeof v === 'string' && !!v.trim()).map(v => v.trim());
    const frecuencias = calcularDistribucionFrecuencias(normalized).map(r => ({ ...r, frecuenciaRelativa: r.cantidad / normalized.length }));
    const max = frecuencias.length ? Math.max(...frecuencias.map(r => r.cantidad)) : 0;
    return { total: normalized.length, excluidos: values.length - normalized.length, frecuencias, modas: frecuencias.filter(r => r.cantidad === max).map(r => r.nombre) };
}
export function describirOrdinal(values: unknown[], order: string[]) {
    const valid = values.filter((v): v is string => typeof v === 'string' && order.includes(v)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return { ...describirNominal(valid), excluidos: values.length - valid.length,
        frecuencias: order.map(nombre => ({ nombre, cantidad: valid.filter(v => v === nombre).length, porcentaje: valid.length ? valid.filter(v => v === nombre).length / valid.length * 100 : null })),
        // Si las dos categorías centrales difieren, informar ambas; no promediar etiquetas.
        medianas: valid.length ? [...new Set([valid[Math.floor((valid.length - 1) / 2)], valid[Math.floor(valid.length / 2)]])] : [] };
}

// Cuantiles tipo 7: interpolación lineal en (n - 1) p. Sin redondeo intermedio.
export function describirCuantitativa(values: unknown[]) {
    const xs = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
    const n = xs.length;
    const quantile = (p: number) => {
        if (!n) return null;
        const index = (n - 1) * p, lo = Math.floor(index);
        return xs[lo] + (xs[Math.ceil(index)] - xs[lo]) * (index - lo);
    };
    const media = n ? xs.reduce((a, b) => a + b, 0) / n : null;
    const varianza = n > 1 ? xs.reduce((s, x) => s + (x - media!) ** 2, 0) / (n - 1) : null;
    const counts = new Map<number, number>();
    xs.forEach(x => counts.set(x, (counts.get(x) ?? 0) + 1));
    const maxCount = n ? Math.max(...counts.values()) : 0;
    const desviacion = varianza === null ? null : Math.sqrt(varianza);
    return { total: n, excluidos: values.length - n, media, mediana: quantile(.5),
        modas: maxCount > 1 ? [...counts].filter(([, count]) => count === maxCount).map(([x]) => x) : [],
        minimo: n ? xs[0] : null, maximo: n ? xs[n - 1] : null,
        rango: n ? xs[n - 1] - xs[0] : null, varianzaMuestral: varianza, desviacionMuestral: desviacion,
        coeficienteVariacion: media !== null && media > 0 && xs[0] >= 0 && desviacion !== null ? desviacion / media * 100 : null,
        q1: quantile(.25), q3: quantile(.75), p10: quantile(.1), p90: quantile(.9) };
}

// Fisher bilateral, márgenes fijos: suma probabilidades <= probabilidad observada.
// Referencia: https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.fisher_exact.html
export function fisherExacta(matriz: number[][]): number | null {
    if (matriz.length !== 2 || matriz.some(r => r.length !== 2 || r.some(x => !Number.isSafeInteger(x) || x < 0))) return null;
    const [[a, b], [c, d]] = matriz, n = a + b + c + d;
    if (!n || ![a + b, c + d, a + c, b + d].every(x => x > 0)) return null;
    const logFact = [0];
    for (let i = 1; i <= n; i++) logFact[i] = logFact[i - 1] + Math.log(i);
    const choose = (s: number, k: number) => logFact[s] - logFact[k] - logFact[s - k];
    const logP = (x: number) => choose(a + c, x) + choose(b + d, a + b - x) - choose(n, a + b);
    const observed = logP(a);
    let sum = 0;
    for (let x = Math.max(0, a + b - (b + d)); x <= Math.min(a + b, a + c); x++) {
        const probability = logP(x);
        if (probability <= observed + 1e-10) sum += Math.exp(probability);
    }
    return Math.min(1, sum);
}

export type ExactTestResult = {
    pValue: number | null;
    method: 'fisher_freeman_halton_exact' | 'fisher_freeman_halton_monte_carlo' | 'not_computed';
    reason: string;
    enumeratedTables: number;
    simulations: number | null;
    seed: number | null;
    standardError: number | null;
    interval95: [number, number] | null;
    observedProbability: number | null;
};

function validateMargins(matrix: number[][]) {
    if (!Array.isArray(matrix) || matrix.length < 2 || matrix.some(row => !Array.isArray(row) || row.length !== matrix[0]?.length || row.length < 2 || row.some(value => !Number.isSafeInteger(value) || value < 0))) return null;
    const rowTotals = matrix.map(row => row.reduce((sum, value) => sum + value, 0));
    const columnTotals = matrix[0].map((_, column) => matrix.reduce((sum, row) => sum + row[column], 0));
    const total = rowTotals.reduce((sum, value) => sum + value, 0);
    if (!Number.isSafeInteger(total) || total <= 0 || rowTotals.some(total => total === 0) || columnTotals.some(total => total === 0)) return null;
    return { rowTotals, columnTotals, total };
}

function logFactorials(n: number) {
    const values = [0];
    for (let i = 1; i <= n; i++) values[i] = values[i - 1] + Math.log(i);
    return values;
}

function logTableProbability(matrix: number[][], rowTotals: number[], columnTotals: number[], logFact: number[]) {
    let result = rowTotals.reduce((sum, value) => sum + logFact[value], 0) + columnTotals.reduce((sum, value) => sum + logFact[value], 0) - logFact[rowTotals.reduce((sum, value) => sum + value, 0)];
    for (const row of matrix) for (const value of row) result -= logFact[value];
    return result;
}

/** Fisher–Freeman–Halton two-sided test. Extremeness means probability <= observed probability. */
export function fisherFreemanHaltonExact(matriz: number[][], maxTables = 1_000_000): ExactTestResult {
    const margins = validateMargins(matriz);
    if (!margins || !Number.isSafeInteger(maxTables) || maxTables < 1) return { pValue: null, method: 'not_computed', reason: 'Matriz inválida o márgenes nulos/insuficientes.', enumeratedTables: 0, simulations: null, seed: null, standardError: null, interval95: null, observedProbability: null };
    const { rowTotals, columnTotals, total } = margins;
    const logFact = logFactorials(total);
    const observedLogProbability = logTableProbability(matriz, rowTotals, columnTotals, logFact);
    const remainingColumns = [...columnTotals];
    let enumeratedTables = 0;
    let extremeProbability = 0;
    let exceededLimit = false;
    const table = rowTotals.map(() => columnTotals.map(() => 0));
    const enumerateCompositions = (rowIndex: number, columnIndex: number, remaining: number, onComplete: () => void) => {
        if (exceededLimit) return;
        if (columnIndex === columnTotals.length - 1) {
            if (remaining <= remainingColumns[columnIndex]) {
                table[rowIndex][columnIndex] = remaining;
                remainingColumns[columnIndex] -= remaining;
                onComplete();
                remainingColumns[columnIndex] += remaining;
            }
            return;
        }
        const max = Math.min(remaining, remainingColumns[columnIndex]);
        for (let value = 0; value <= max && !exceededLimit; value++) {
            table[rowIndex][columnIndex] = value;
            remainingColumns[columnIndex] -= value;
            enumerateCompositions(rowIndex, columnIndex + 1, remaining - value, onComplete);
            remainingColumns[columnIndex] += value;
        }
    };
    const enumerateRows = (rowIndex: number) => {
        if (exceededLimit) return;
        if (rowIndex === rowTotals.length - 1) {
            if (remainingColumns.every(value => value >= 0)) {
                if (remainingColumns.reduce((sum, value) => sum + value, 0) !== rowTotals[rowIndex]) return;
                table[rowIndex] = [...remainingColumns];
                enumeratedTables++;
                if (enumeratedTables > maxTables) { exceededLimit = true; return; }
                const logProbability = logTableProbability(table, rowTotals, columnTotals, logFact);
                if (logProbability <= observedLogProbability + 1e-10) extremeProbability += Math.exp(logProbability);
            }
            return;
        }
        enumerateCompositions(rowIndex, 0, rowTotals[rowIndex], () => enumerateRows(rowIndex + 1));
    };
    enumerateRows(0);
    if (exceededLimit) return { pValue: null, method: 'not_computed', reason: `La enumeración supera el límite configurado de ${maxTables.toLocaleString('en-US')} tablas.`, enumeratedTables: maxTables, simulations: null, seed: null, standardError: null, interval95: null, observedProbability: Math.exp(observedLogProbability) };
    return { pValue: Math.min(1, extremeProbability), method: 'fisher_freeman_halton_exact', reason: 'Enumeración exhaustiva de tablas con márgenes fijos; bilateral por probabilidad de tabla igual o menor a la observada (tolerancia logarítmica 1e-10).', enumeratedTables, simulations: null, seed: null, standardError: null, interval95: null, observedProbability: Math.exp(observedLogProbability) };
}

/** Conditional Monte Carlo approximation with fixed margins and the same probability-ordering criterion. */
export function fisherFreemanHaltonMonteCarlo(matriz: number[][], simulations = 100_000, seed = 20_261_223): ExactTestResult {
    const margins = validateMargins(matriz);
    if (!margins || !Number.isSafeInteger(simulations) || simulations < 1 || !Number.isSafeInteger(seed)) return { pValue: null, method: 'not_computed', reason: 'Matriz, simulaciones o semilla inválidas.', enumeratedTables: 0, simulations: null, seed: null, standardError: null, interval95: null, observedProbability: null };
    const { rowTotals, columnTotals, total } = margins;
    const logFact = logFactorials(total);
    const observedLogProbability = logTableProbability(matriz, rowTotals, columnTotals, logFact);
    let state = seed >>> 0 || 1;
    const random = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 0x1_0000_0000; };
    let extreme = 0;
    for (let iteration = 0; iteration < simulations; iteration++) {
        const remainingColumns = [...columnTotals];
        const sampled = rowTotals.map(() => columnTotals.map(() => 0));
        for (let row = 0; row < rowTotals.length - 1; row++) {
            let remainingRow = rowTotals[row];
            let remainingPopulation = remainingColumns.reduce((sum, value) => sum + value, 0);
            for (let column = 0; column < columnTotals.length - 1; column++) {
                const successes = remainingColumns[column];
                const allocated = hypergeometricDraw(successes, remainingPopulation, remainingRow, random);
                sampled[row][column] = allocated;
                remainingColumns[column] -= allocated;
                remainingRow -= allocated;
                remainingPopulation -= successes;
            }
            sampled[row][columnTotals.length - 1] = remainingRow;
            remainingColumns[columnTotals.length - 1] -= remainingRow;
        }
        sampled[rowTotals.length - 1] = [...remainingColumns];
        if (logTableProbability(sampled, rowTotals, columnTotals, logFact) <= observedLogProbability + 1e-10) extreme++;
    }
    const pValue = (extreme + 1) / (simulations + 1);
    const standardError = Math.sqrt(pValue * (1 - pValue) / simulations);
    const z = 1.96, denominator = 1 + z * z / simulations;
    const center = (pValue + z * z / (2 * simulations)) / denominator;
    const half = z * Math.sqrt(pValue * (1 - pValue) / simulations + z * z / (4 * simulations * simulations)) / denominator;
    return { pValue, method: 'fisher_freeman_halton_monte_carlo', reason: 'Monte Carlo condicional con márgenes fijos; bilateral por probabilidad de tabla igual o menor a la observada.', enumeratedTables: 0, simulations, seed, standardError, interval95: [Math.max(0, center - half), Math.min(1, center + half)], observedProbability: Math.exp(observedLogProbability) };
}

function hypergeometricDraw(successes: number, population: number, draws: number, random: () => number) {
    let hits = 0, remainingSuccesses = successes, remainingPopulation = population;
    for (let i = 0; i < draws; i++) {
        if (random() < remainingSuccesses / remainingPopulation) { hits++; remainingSuccesses--; }
        remainingPopulation--;
    }
    return hits;
}

// Concentracion descriptiva por conteos originales, sin sumar porcentajes redondeados.
export function calcularConcentracion(categorias: { nombre: string; cantidad: number }[], umbral = 70) {
    const ordenadas = [...categorias].filter(c => Number.isFinite(c.cantidad) && c.cantidad > 0).sort((a, b) => b.cantidad - a.cantidad);
    const total = ordenadas.reduce((n, c) => n + c.cantidad, 0);
    const top2 = ordenadas.slice(0, 2).reduce((n, c) => n + c.cantidad, 0);
    const porcentaje = total ? top2 / total * 100 : 0;
    return { total, top2, porcentaje, superaUmbral: total > 0 && porcentaje > umbral };
}

// 1. Estadísticos descriptivos univariados (Historia de Usuario 1)
export function calcularEstadisticasUnivariadas(valores: number[]) {
    const limpios = valores.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (limpios.length === 0) {
        return { media: 0, mediana: 0, desviacionEstandar: 0, total: 0 };
    }

    const media = ss.mean(limpios);
    const mediana = ss.median(limpios);
    const desviacionEstandar = limpios.length > 1 ? ss.sampleStandardDeviation(limpios) : 0;

    return {
        media: Number(media.toFixed(2)),
        mediana: Number(mediana.toFixed(2)),
        desviacionEstandar: Number(desviacionEstandar.toFixed(2)),
        total: limpios.length,
    };
}

// 2. Frecuencias simples para variables categóricas (Historia de Usuario 2)
export function calcularDistribucionFrecuencias(categorias: string[]) {
    const conteo = new Map<string, number>();
    let total = 0;

    categorias.forEach((cat) => {
        if (!cat) return;
        const key = cat.trim();
        if (!key) return;
        conteo.set(key, (conteo.get(key) ?? 0) + 1);
        total++;
    });

    return Array.from(conteo.entries()).map(([nombre, cantidad]) => ({
        nombre,
        cantidad,
        porcentaje: total > 0 ? Number(((cantidad / total) * 100).toFixed(1)) : 0,
    }));
}

export type ChiSquareResult = {
    fisherP: number | null;
    vCramer: number | null;
    alfa: number;
    chi2: number | null;
    pValor: number | null;
    gradosLibertad: number;
    existeDependencia: boolean | null;
    estado: 'calculada' | 'datos_insuficientes' | 'frecuencias_bajas' | 'error_numerico';
    filas: string[];
    columnas: string[];
    matriz: number[][];
    esperadas: number[][];
    totalesFila: number[];
    totalesColumna: number[];
    total: number;
    excluidos: number;
    celdasMenor5: number;
    minimaEsperada: number | null;
    exactTest: ExactTestResult;
};

// Pearson sin correccion de Yates. Se conserva la tabla aunque no sea posible inferir.
// Criterio conservador de Cochran: ninguna esperada < 1 y al menos 80% >= 5;
// en tablas 2x2 se exige que todas sean >= 5.
// https://itl.nist.gov/div898/software/dataplot/refman1/auxillar/chistest.htm
export function calcularChiCuadrada(
    datos: Array<{ varX: string; varY: string }>,
    ordenFilas?: string[],
    ordenColumnas?: string[],
    allowMonteCarlo = false,
) : ChiSquareResult {
    const pares = datos.map(d => ({ varX: d.varX?.trim(), varY: d.varY?.trim() }))
        .filter(d => d.varX && d.varY);
    const observedRows = [...new Set(pares.map(d => d.varX))];
    const observedColumns = [...new Set(pares.map(d => d.varY))];
    const filas = ordenFilas ? ordenFilas.filter(value => observedRows.includes(value)) : observedRows;
    const columnas = ordenColumnas ? ordenColumnas.filter(value => observedColumns.includes(value)) : observedColumns;
    const indiceFila = new Map(filas.map((v, i) => [v, i]));
    const indiceColumna = new Map(columnas.map((v, i) => [v, i]));
    const matriz = filas.map(() => columnas.map(() => 0));
    for (const par of pares) matriz[indiceFila.get(par.varX)!][indiceColumna.get(par.varY)!]++;
    const total = pares.length;
    const totalesFila = matriz.map(f => f.reduce((a, b) => a + b, 0));
    const totalesColumna = columnas.map((_, j) => matriz.reduce((n, f) => n + f[j], 0));
    const esperadas = matriz.map((f, i) => f.map((_, j) => totalesFila[i] * totalesColumna[j] / total));
    const valoresEsperados = esperadas.flat();
    const celdasMenor5 = valoresEsperados.filter(v => v < 5).length;
    const minimaEsperada = valoresEsperados.length ? Math.min(...valoresEsperados) : null;
    const base: ChiSquareResult = {
        alfa: SIGNIFICANCE_LEVEL,
        filas, columnas, matriz, esperadas, totalesFila, totalesColumna, total,
        excluidos: datos.length - total, celdasMenor5, minimaEsperada,
        gradosLibertad: Math.max(0, filas.length - 1) * Math.max(0, columnas.length - 1),
        chi2: null, pValor: null, fisherP: null, vCramer: null, existeDependencia: null, estado: 'datos_insuficientes',
        exactTest: { pValue: null, method: 'not_computed', reason: 'Tabla 2×2 reservada para la prueba exacta bilateral existente; o datos insuficientes.', enumeratedTables: 0, simulations: null, seed: null, standardError: null, interval95: null, observedProbability: null },
    };
    if (filas.length < 2 || columnas.length < 2) return base;
    const chi2 = matriz.reduce((sum, f, i) => sum + f.reduce((n, obs, j) =>
        n + (obs - esperadas[i][j]) ** 2 / esperadas[i][j], 0), 0);
    base.chi2 = chi2;
    base.vCramer = Math.sqrt(chi2 / (total * Math.min(filas.length - 1, columnas.length - 1)));
    base.fisherP = fisherExacta(matriz);
    if (filas.length > 2 || columnas.length > 2) {
        base.exactTest = fisherFreemanHaltonExact(matriz);
        if (allowMonteCarlo && base.exactTest.method === 'not_computed' && base.exactTest.reason.startsWith('La enumeración supera')) {
            base.exactTest = fisherFreemanHaltonMonteCarlo(matriz);
        }
    }
    if (minimaEsperada! < 1 || celdasMenor5 / valoresEsperados.length > 0.2 ||
        (filas.length === 2 && columnas.length === 2 && celdasMenor5 > 0)) {
        return { ...base, estado: 'frecuencias_bajas' };
    }
    try {
        const pValor = 1 - jStat.chisquare.cdf(chi2, base.gradosLibertad);
        if (!Number.isFinite(pValor) || pValor < 0 || pValor > 1) return { ...base, estado: 'error_numerico' };
        return { ...base, pValor, existeDependencia: pValor < SIGNIFICANCE_LEVEL, estado: 'calculada' };
    } catch {
        return { ...base, estado: 'error_numerico' };
    }
}
