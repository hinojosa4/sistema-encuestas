import type { ClaveEscenario } from './modelo';

/** Tabla H1 del informe: personas sin trabajo en el quinto periodo, con 179 titulados. */
export const TABLA_H1: { clave: ClaveEscenario; teorica: number; simulada: number }[] = [
    { clave: 'referencia', teorica: 28.16, simulada: 28.17 },
    { clave: 'incorporacion', teorica: 23.32, simulada: 23.33 },
    { clave: 'perdida', teorica: 39.98, simulada: 39.89 },
    { clave: 'emprendimiento', teorica: 23.63, simulada: 23.56 },
    { clave: 'recuperacion', teorica: 24.48, simulada: 24.58 },
];
/** Diferencia admitida entre la media simulada y la teórica con 10.000 réplicas (apartado 4.11). */
export const TOLERANCIA_MEDIA = 0.35;
