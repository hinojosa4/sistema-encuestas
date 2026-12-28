/**
 * Modelo de transición laboral e intención de contratación del Informe G16
 * (apartados 4.7 a 4.14 y 5.9). Las probabilidades son supuestos del grupo.
 */
export type Vector = [number, number, number];
export type Matriz = [Vector, Vector, Vector];
export type ClaveEscenario = 'referencia' | 'incorporacion' | 'perdida' | 'emprendimiento' | 'recuperacion' | 'propio';
export type Empleadores = { alta: number; condicionada: number; sinPrevision: number };
export type ParametrosMovilidad = {
    iniciales: Vector; periodos: number; replicas: number; semilla: number; matrizPropia: Matriz;
};

export const ESTADOS = [
    { sigla: 'O', nombre: 'Organización', descripcion: 'Trabaja en una organización' },
    { sigla: 'D', nombre: 'Sin trabajo', descripcion: 'Declaró que no trabaja' },
    { sigla: 'A', nombre: 'Emprendimiento', descripcion: 'Se dedica a un emprendimiento' },
] as const;

/** Tabla 4C: base depurada de 179 titulados y 80 empleadores. */
export const BASE_INFORME: { titulados: Vector; empleadores: Empleadores } = {
    titulados: [136, 27, 16],
    empleadores: { alta: 23, condicionada: 45, sinPrevision: 12 },
};
/** Tabla 4A. Cada fila es el estado de origen. */
export const MATRIZ_REFERENCIA: Matriz = [[0.90, 0.07, 0.03], [0.30, 0.60, 0.10], [0.10, 0.10, 0.80]];
export const SEMILLA_INFORME = 160264;
export const OPCIONES_REPLICAS = [100, 1_000, 10_000] as const;
export const MAX_PERIODOS = 5;
/** Límite para que el cálculo siga siendo breve en el navegador. */
export const MAX_POBLACION = 5_000;
const TOLERANCIA = 1e-9;

/** Tabla 4B. */
export const ESCENARIOS: { clave: ClaveEscenario; nombre: string; regla: string }[] = [
    { clave: 'referencia', nombre: 'Referencia', regla: 'Se conservan las probabilidades de referencia en todos los periodos.' },
    { clave: 'incorporacion', nombre: 'Incorporación', regla: 'El paso de sin trabajo a organización sube de 0,30 a 0,40 y la permanencia sin trabajo baja de 0,60 a 0,50.' },
    { clave: 'perdida', nombre: 'Pérdida de empleo', regla: 'El paso de organización a sin trabajo sube de 0,07 a 0,12 y la permanencia en la organización baja de 0,90 a 0,85.' },
    { clave: 'emprendimiento', nombre: 'Emprendimiento', regla: 'El paso de sin trabajo a emprendimiento sube de 0,10 a 0,20 y la permanencia sin trabajo baja de 0,60 a 0,50.' },
    { clave: 'recuperacion', nombre: 'Recuperación', regla: 'Se aplica la regla de pérdida de empleo en los dos primeros periodos y la de incorporación desde el tercero.' },
    { clave: 'propio', nombre: 'Escenario propio', regla: 'Se usan las probabilidades definidas por el usuario en todos los periodos.' },
];
export const nombreEscenario = (clave: ClaveEscenario) => ESCENARIOS.find(e => e.clave === clave)!.nombre;
export const reglaEscenario = (clave: ClaveEscenario) => ESCENARIOS.find(e => e.clave === clave)!.regla;

export const copiarMatriz = (m: Matriz): Matriz => m.map(fila => [...fila]) as Matriz;
export const total = (v: readonly number[]) => v.reduce((suma, x) => suma + x, 0);

export function matrizDelPeriodo(clave: ClaveEscenario, periodo: number, propia: Matriz = MATRIZ_REFERENCIA): Matriz {
    if (clave === 'propio') return copiarMatriz(propia);
    const p = copiarMatriz(MATRIZ_REFERENCIA);
    if (clave === 'incorporacion' || (clave === 'recuperacion' && periodo > 2)) p[1] = [0.40, 0.50, 0.10];
    if (clave === 'perdida' || (clave === 'recuperacion' && periodo <= 2)) p[0] = [0.85, 0.12, 0.03];
    if (clave === 'emprendimiento') p[1] = [0.30, 0.50, 0.20];
    return p;
}

/** Cambia una transición y compensa la permanencia del mismo estado (apartado 4.14). */
export function cambiarTransicion(matriz: Matriz, origen: number, destino: number, valor: number): Matriz {
    const p = copiarMatriz(matriz);
    if (origen === destino) return p;
    p[origen][destino] = valor;
    const salidas = p[origen].reduce((suma, x, j) => j === origen ? suma : suma + x, 0);
    p[origen][origen] = Number((1 - salidas).toFixed(10));
    return p;
}

export function erroresMatriz(matriz: Matriz): string[] {
    return matriz.flatMap((fila, i) => {
        if (fila.some(x => !Number.isFinite(x))) return [`Completa las probabilidades de la fila ${ESTADOS[i].nombre}.`];
        if (fila.some((x, j) => j !== i && (x < 0 || x > 1))) return [`En la fila ${ESTADOS[i].nombre}, cada probabilidad debe estar entre 0 y 1.`];
        if (fila[i] < -TOLERANCIA || Math.abs(total(fila) - 1) > 1e-6) return [`En la fila ${ESTADOS[i].nombre}, las salidas suman más de 1. Reduce alguna de ellas.`];
        return [];
    });
}

const conteoValido = (n: number) => Number.isSafeInteger(n) && n >= 0;
export function erroresMovilidad(p: ParametrosMovilidad, claves: ClaveEscenario[]): string[] {
    const errores: string[] = [];
    if (!p.iniciales.every(conteoValido)) errores.push('Los titulados iniciales deben ser números enteros desde 0.');
    else if (total(p.iniciales) < 1) errores.push('Indica al menos un titulado para simular.');
    else if (total(p.iniciales) > MAX_POBLACION) errores.push(`El total de titulados no puede superar ${MAX_POBLACION.toLocaleString('es-BO')}.`);
    if (!Number.isInteger(p.periodos) || p.periodos < 1 || p.periodos > MAX_PERIODOS) errores.push(`Los periodos deben estar entre 1 y ${MAX_PERIODOS}.`);
    if (!(OPCIONES_REPLICAS as readonly number[]).includes(p.replicas)) errores.push('Elige 100, 1.000 o 10.000 réplicas.');
    if (!semillaValida(p.semilla)) errores.push('La semilla debe ser un entero entre 0 y 4.294.967.295.');
    if (claves.includes('propio')) errores.push(...erroresMatriz(p.matrizPropia));
    return errores;
}
export const semillaValida = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;

export function erroresContratacion(e: Empleadores, q: number, replicas: number, semilla: number): string[] {
    const conteos = [e.alta, e.condicionada, e.sinPrevision], errores: string[] = [];
    if (!conteos.every(conteoValido)) errores.push('Los recuentos de empleadores deben ser números enteros desde 0.');
    else if (total(conteos) < 1) errores.push('Faltan organizaciones clasificadas para calcular la contratación.');
    else if (total(conteos) > MAX_POBLACION) errores.push(`El total de empleadores no puede superar ${MAX_POBLACION.toLocaleString('es-BO')}.`);
    if (!Number.isInteger(q) || q < 0 || q > 100) errores.push('q debe estar entre 0 y 100 %.');
    if (!(OPCIONES_REPLICAS as readonly number[]).includes(replicas)) errores.push('Elige 100, 1.000 o 10.000 réplicas.');
    if (!semillaValida(semilla)) errores.push('La semilla debe ser un entero entre 0 y 4.294.967.295.');
    return errores;
}

export const multiplicar = (x: Vector, p: Matriz): Vector =>
    [0, 1, 2].map(j => x[0] * p[0][j] + x[1] * p[1][j] + x[2] * p[2][j]) as Vector;

/** Media teórica desde el periodo 0 hasta el último, sin redondear. */
export function trayectoriaTeorica(clave: ClaveEscenario, iniciales: Vector, periodos: number, propia?: Matriz): Vector[] {
    const filas: Vector[] = [[...iniciales]];
    for (let t = 1; t <= periodos; t++) filas.push(multiplicar(filas[t - 1], matrizDelPeriodo(clave, t, propia)));
    return filas;
}

const sinTrabajoFinal = (matriz: Matriz, iniciales: Vector, periodos: number) =>
    trayectoriaTeorica('propio', iniciales, periodos, matriz)[periodos][1];

export type SensibilidadLocal = {
    origen: number; destino: number; base: number; bajo: number; resultadoBajo: number; alto: number; resultadoAlto: number; amplitud: number;
};
/** Tabla 4F: cada probabilidad ± 5 puntos, con las demás fijas. */
export function sensibilidadLocal(iniciales: Vector, periodos: number): SensibilidadLocal[] {
    const pares = [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]];
    return pares.map(([origen, destino]) => {
        const base = MATRIZ_REFERENCIA[origen][destino];
        const bajo = Math.max(0, base - 0.05), alto = Math.min(base + MATRIZ_REFERENCIA[origen][origen], base + 0.05);
        const [resultadoBajo, resultadoAlto] = [bajo, alto].map(v => sinTrabajoFinal(cambiarTransicion(MATRIZ_REFERENCIA, origen, destino, v), iniciales, periodos));
        return { origen, destino, base, bajo, resultadoBajo, alto, resultadoAlto, amplitud: Math.abs(resultadoAlto - resultadoBajo) };
    });
}

export const NIVELES_DO = [0.20, 0.25, 0.30, 0.35, 0.40];
export const NIVELES_OD = [0.03, 0.05, 0.07, 0.09, 0.12];
/** Tabla 4G: filas D → O y columnas O → D. */
export function sensibilidadConjunta(iniciales: Vector, periodos: number): number[][] {
    return NIVELES_DO.map(d => NIVELES_OD.map(o =>
        sinTrabajoFinal(cambiarTransicion(cambiarTransicion(MATRIZ_REFERENCIA, 1, 0, d), 0, 1, o), iniciales, periodos)));
}

export const mediaContratacion = (e: Empleadores, q: number) => e.alta + e.condicionada * q / 100;
