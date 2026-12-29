import type { ResultadoComparacion, ResultadoContratacion, ResultadoMovilidad } from './monteCarlo';
import { nombreEscenario, total } from './modelo';

export type OrigenBase = 'informe' | 'actual' | 'propia';
export const NOMBRE_BASE: Record<OrigenBase, string> = {
    informe: 'Informe 2026', actual: 'Base de datos', propia: 'Valores propios',
};
export type Ejecucion = { id: string; base: OrigenBase } & (
    | { tipo: 'movilidad'; resultado: ResultadoMovilidad }
    | { tipo: 'comparacion'; resultado: ResultadoComparacion }
    | { tipo: 'contratacion'; resultado: ResultadoContratacion }
);
export type EjecucionDe<T extends Ejecucion['tipo']> = Extract<Ejecucion, { tipo: T }>;

export const decimal = (v: number, digitos = 2) => {
    const redondeado = Number(v.toFixed(digitos));
    return (Object.is(redondeado, -0) ? 0 : redondeado).toLocaleString('es-BO', { minimumFractionDigits: digitos, maximumFractionDigits: digitos });
};
export const entero = (v: number) => v.toLocaleString('es-BO', { maximumFractionDigits: 1 });
export const fechaLectura = (utc: string) => `${new Date(utc).toLocaleString('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'short', timeStyle: 'short', hour12: false })} (hora de Bolivia)`;
export const conSigno = (v: number, digitos = 2) => `${Number(v.toFixed(digitos)) > 0 ? '+' : ''}${decimal(v, digitos)}`;

export function tituloEjecucion(e: Ejecucion): string {
    if (e.tipo === 'movilidad') return nombreEscenario(e.resultado.clave);
    if (e.tipo === 'comparacion') return `${nombreEscenario(e.resultado.a)} frente a ${nombreEscenario(e.resultado.b)}`;
    return `Contratación con q = ${e.resultado.elegida.q} %`;
}

export function detalleEjecucion(e: Ejecucion): string {
    if (e.tipo === 'contratacion') {
        const { empleadores: x, replicas, semilla } = e.resultado;
        return `${NOMBRE_BASE[e.base]} · ${x.alta}, ${x.condicionada} y ${x.sinPrevision} organizaciones · ${entero(replicas)} réplicas · semilla ${semilla}`;
    }
    const p = e.resultado.parametros;
    return `${NOMBRE_BASE[e.base]} · ${entero(total(p.iniciales))} titulados (${p.iniciales.join(', ')}) · ${p.periodos} ${p.periodos === 1 ? 'periodo' : 'periodos'} · ${entero(p.replicas)} réplicas · semilla ${p.semilla}`;
}
