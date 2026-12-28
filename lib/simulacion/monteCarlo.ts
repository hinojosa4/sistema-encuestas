import {
    ESCENARIOS, matrizDelPeriodo, mediaContratacion, trayectoriaTeorica,
    type ClaveEscenario, type Empleadores, type ParametrosMovilidad, type Vector,
} from './modelo';

export const GENERADOR = 'sfc32 (JavaScript)';

/**
 * Generador sfc32. Cada experimento usa un flujo propio derivado de la semilla: su
 * resultado no depende de los demás experimentos ejecutados. No reproduce los
 * sorteos de NumPy; las distribuciones son las mismas.
 */
export function crearGenerador(semilla: number, flujo: number) {
    let mezcla = (semilla ^ Math.imul(flujo + 1, 0x9e3779b9)) >>> 0;
    const siguiente = () => {
        mezcla = (mezcla + 0x9e3779b9) >>> 0;
        let z = mezcla;
        z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
        z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
        return (z ^ (z >>> 16)) >>> 0;
    };
    let a = siguiente(), b = siguiente(), c = siguiente(), contador = 1;
    const azar = () => {
        const t = (((a + b) | 0) + contador) | 0;
        contador = (contador + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (c << 21) | (c >>> 11);
        c = (c + t) | 0;
        return (t >>> 0) / 0x1_0000_0000;
    };
    for (let i = 0; i < 15; i++) azar();
    return azar;
}

/** Percentil con interpolación lineal, igual que numpy.percentile. */
export function percentil(ordenados: ArrayLike<number>, p: number) {
    const posicion = (ordenados.length - 1) * p / 100, abajo = Math.floor(posicion), arriba = Math.ceil(posicion);
    return ordenados[abajo] + (ordenados[arriba] - ordenados[abajo]) * (posicion - abajo);
}

function resumir(valores: Int32Array) {
    let suma = 0;
    for (const v of valores) suma += v;
    const media = suma / valores.length;
    let cuadrados = 0;
    for (const v of valores) cuadrados += (v - media) ** 2;
    const desviacion = valores.length > 1 ? Math.sqrt(cuadrados / (valores.length - 1)) : 0;
    const ordenados = Int32Array.from(valores).sort();
    return { media, desviacion, error: desviacion / Math.sqrt(valores.length), p5: percentil(ordenados, 5), p95: percentil(ordenados, 95) };
}

/** Recuentos [periodo][estado][réplica]. Se sortean los tres orígenes y después se actualiza el vector. */
export function generarTrayectorias(clave: ClaveEscenario, p: ParametrosMovilidad): Int32Array[][] {
    const azar = crearGenerador(p.semilla, ESCENARIOS.findIndex(e => e.clave === clave));
    const matrices = Array.from({ length: p.periodos }, (_, t) => matrizDelPeriodo(clave, t + 1, p.matrizPropia));
    const salida = matrices.map(() => [0, 1, 2].map(() => new Int32Array(p.replicas)));
    for (let r = 0; r < p.replicas; r++) {
        let actual: number[] = [...p.iniciales];
        for (let t = 0; t < p.periodos; t++) {
            const llegada = [0, 0, 0];
            for (let origen = 0; origen < 3; origen++) {
                const [haciaO, haciaD] = matrices[t][origen], corte = haciaO + haciaD;
                for (let persona = 0; persona < actual[origen]; persona++) {
                    const u = azar();
                    llegada[u < haciaO ? 0 : u < corte ? 1 : 2]++;
                }
            }
            for (let j = 0; j < 3; j++) salida[t][j][r] = llegada[j];
            actual = llegada;
        }
    }
    return salida;
}

export type ResumenPeriodo = { periodo: number; teorica: Vector; referencia: Vector; media: Vector; error: Vector; p5: Vector; p95: Vector };
export type ResultadoMovilidad = {
    clave: ClaveEscenario; parametros: ParametrosMovilidad; periodos: ResumenPeriodo[];
    /** Recuento de réplicas por número de personas sin trabajo en el último periodo. */
    distribucion: { valor: number; replicas: number }[];
    /** Porcentaje de réplicas que terminan con menos personas sin trabajo que al inicio. */
    mejora: number;
    convergencia: { replicas: number; media: number; error: number }[];
    diferenciaMaxima: number;
};

export function simularMovilidad(clave: ClaveEscenario, parametros: ParametrosMovilidad): ResultadoMovilidad {
    const { iniciales, periodos: n, replicas, matrizPropia } = parametros;
    const muestras = generarTrayectorias(clave, parametros);
    const teorica = trayectoriaTeorica(clave, iniciales, n, matrizPropia);
    const referencia = trayectoriaTeorica('referencia', iniciales, n);
    const periodos: ResumenPeriodo[] = [{
        periodo: 0, teorica: teorica[0], referencia: referencia[0], media: [...iniciales], error: [0, 0, 0], p5: [...iniciales], p95: [...iniciales],
    }];
    let diferenciaMaxima = 0;
    muestras.forEach((estados, t) => {
        const r = estados.map(resumir);
        const campo = (k: 'media' | 'error' | 'p5' | 'p95') => r.map(x => x[k]) as Vector;
        periodos.push({ periodo: t + 1, teorica: teorica[t + 1], referencia: referencia[t + 1], media: campo('media'), error: campo('error'), p5: campo('p5'), p95: campo('p95') });
        r.forEach((x, j) => { diferenciaMaxima = Math.max(diferenciaMaxima, Math.abs(x.media - teorica[t + 1][j])); });
    });
    const finales = muestras[n - 1][1], conteos = new Map<number, number>();
    let menores = 0;
    for (const v of finales) { conteos.set(v, (conteos.get(v) ?? 0) + 1); if (v < iniciales[1]) menores++; }
    return {
        clave, parametros, periodos, diferenciaMaxima,
        distribucion: [...conteos].map(([valor, cantidad]) => ({ valor, replicas: cantidad })).sort((a, b) => a.valor - b.valor),
        mejora: menores / replicas * 100,
        convergencia: [100, 1_000, 10_000].filter(k => k <= replicas).map(k => {
            const { media, error } = resumir(finales.subarray(0, k));
            return { replicas: k, media, error };
        }),
    };
}

export type DiferenciaEstado = { media: number; p5: number; p95: number; menor: number; igual: number; mayor: number };
export type ResultadoComparacion = { a: ClaveEscenario; b: ClaveEscenario; parametros: ParametrosMovilidad; estados: DiferenciaEstado[] };

/** Tabla 5F: resta A − B entre pares de trayectorias generadas de forma independiente. */
export function compararEscenarios(a: ClaveEscenario, b: ClaveEscenario, parametros: ParametrosMovilidad): ResultadoComparacion {
    const [finalA, finalB] = [a, b].map(clave => generarTrayectorias(clave, parametros)[parametros.periodos - 1]);
    const estados = [0, 1, 2].map(j => {
        const d = finalA[j].map((v, r) => v - finalB[j][r]);
        const { media, p5, p95 } = resumir(d);
        let menor = 0, igual = 0;
        for (const v of d) { if (v < 0) menor++; else if (v === 0) igual++; }
        const pct = (x: number) => x / d.length * 100;
        return { media, p5, p95, menor: pct(menor), igual: pct(igual), mayor: pct(d.length - menor - igual) };
    });
    return { a, b, parametros, estados };
}

export type ResumenContratacion = { q: number; teorica: number; media: number; desviacion: number; p5: number; p95: number };
export type ResultadoContratacion = { empleadores: Empleadores; replicas: number; semilla: number; elegida: ResumenContratacion; niveles: ResumenContratacion[] };

function simularQ(e: Empleadores, q: number, replicas: number, semilla: number): ResumenContratacion {
    const azar = crearGenerador(semilla, 100 + q), y = new Int32Array(replicas);
    for (let r = 0; r < replicas; r++) {
        let cumplen = 0;
        for (let i = 0; i < e.condicionada; i++) if (azar() < q / 100) cumplen++;
        y[r] = e.alta + cumplen;
    }
    const { media, desviacion, p5, p95 } = resumir(y);
    return { q, teorica: mediaContratacion(e, q), media, desviacion, p5, p95 };
}

/** Apartado 4.8: H = alta + Binomial(condicionada, q). Incluye los seis niveles de la tabla 5E. */
export function simularContratacion(empleadores: Empleadores, q: number, replicas: number, semilla: number): ResultadoContratacion {
    return {
        empleadores, replicas, semilla,
        elegida: simularQ(empleadores, q, replicas, semilla),
        niveles: [0, 20, 40, 60, 80, 100].map(nivel => simularQ(empleadores, nivel, replicas, semilla)),
    };
}
