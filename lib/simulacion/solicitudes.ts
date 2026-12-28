import type { ClaveEscenario, Empleadores, ParametrosMovilidad } from './modelo';
import type { ResultadoComparacion, ResultadoContratacion, ResultadoMovilidad } from './monteCarlo';

export type SolicitudSimulacion =
    | { tipo: 'movilidad'; clave: ClaveEscenario; parametros: ParametrosMovilidad }
    | { tipo: 'comparacion'; a: ClaveEscenario; b: ClaveEscenario; parametros: ParametrosMovilidad }
    | { tipo: 'contratacion'; empleadores: Empleadores; q: number; replicas: number; semilla: number };
type Resultados = { movilidad: ResultadoMovilidad; comparacion: ResultadoComparacion; contratacion: ResultadoContratacion };
export type ResultadoDe<S extends SolicitudSimulacion> = Resultados[S['tipo']];
export type RespuestaSimulacion = { id: number; resultado: Resultados[keyof Resultados] };
