'use client';
import { useCallback, useEffect, useRef } from 'react';
import type { RespuestaSimulacion, ResultadoDe, SolicitudSimulacion } from '@/lib/simulacion/solicitudes';

type Pendiente = { resolver: (r: RespuestaSimulacion['resultado']) => void; rechazar: (e: Error) => void };

/** Ejecuta los sorteos en segundo plano para que la pantalla siga respondiendo. */
export function useSimulador() {
    const worker = useRef<Worker | null>(null), pendientes = useRef(new Map<number, Pendiente>()), contador = useRef(0);
    useEffect(() => {
        const mapa = pendientes.current;
        return () => { worker.current?.terminate(); worker.current = null; mapa.clear(); };
    }, []);
    return useCallback(<S extends SolicitudSimulacion>(solicitud: S) => new Promise<ResultadoDe<S>>((resolver, rechazar) => {
        if (!worker.current) {
            const nuevo = new Worker(new URL('../../workers/simulacionLaboral.worker.ts', import.meta.url));
            nuevo.onmessage = (event: MessageEvent<RespuestaSimulacion>) => {
                pendientes.current.get(event.data.id)?.resolver(event.data.resultado);
                pendientes.current.delete(event.data.id);
            };
            nuevo.onerror = () => {
                nuevo.terminate(); worker.current = null;
                pendientes.current.forEach(p => p.rechazar(new Error('La simulación se interrumpió.')));
                pendientes.current.clear();
            };
            worker.current = nuevo;
        }
        const id = ++contador.current;
        pendientes.current.set(id, { resolver: r => resolver(r as ResultadoDe<S>), rechazar });
        worker.current.postMessage({ id, solicitud });
    }), []);
}
