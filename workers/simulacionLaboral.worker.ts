import { compararEscenarios, simularContratacion, simularMovilidad } from '../lib/simulacion/monteCarlo';
import type { RespuestaSimulacion, SolicitudSimulacion } from '../lib/simulacion/solicitudes';

self.onmessage = (event: MessageEvent<{ id: number; solicitud: SolicitudSimulacion }>) => {
    const { id, solicitud: s } = event.data;
    const resultado = s.tipo === 'movilidad' ? simularMovilidad(s.clave, s.parametros)
        : s.tipo === 'comparacion' ? compararEscenarios(s.a, s.b, s.parametros)
        : simularContratacion(s.empleadores, s.q, s.replicas, s.semilla);
    self.postMessage({ id, resultado } satisfies RespuestaSimulacion);
};
