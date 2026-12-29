import { normalizarTexto } from '../dataMappers';
import { normalizarSituacion, type Row } from '../importPipeline';
import type { Empleadores, Vector } from './modelo';

export type BaseActual = {
    /** Momento en que se leyó la base de datos. */
    leidoUTC: string;
    /** Envíos anteriores de un mismo titulado, ya descontados de los recuentos. */
    reenvios: number;
    titulados: { recuentos: Vector; excluidas: number };
    empleadores: { recuentos: Empleadores; excluidas: number };
};

export function clasificarTitulados(filas: Row[]): BaseActual['titulados'] {
    const recuentos: Vector = [0, 0, 0];
    let excluidas = 0;
    for (const fila of filas) {
        const situacion = normalizarSituacion(fila.situacion_laboral_actual);
        const indice = ['Empleado en Organización', 'Desempleado / En Búsqueda', 'Emprendimiento Propio'].indexOf(situacion ?? '');
        if (indice < 0) excluidas++; else recuentos[indice]++;
    }
    return { recuentos, excluidas };
}

/** Una respuesta que no indica una sola categoría (por ejemplo, solo «Sí») queda fuera del cálculo. */
export function clasificarEmpleadores(filas: Row[]): BaseActual['empleadores'] {
    const recuentos: Empleadores = { alta: 0, condicionada: 0, sinPrevision: 0 };
    let excluidas = 0;
    for (const fila of filas) {
        const texto = normalizarTexto(fila.probabilidad_incorporacion_futura);
        const categorias = ([
            ['alta', 'alta probabilidad'], ['condicionada', 'dependiendo del crecimiento'], ['sinPrevision', 'no se tiene prevista'],
        ] as const).filter(([, clave]) => texto.includes(clave));
        if (categorias.length !== 1) excluidas++; else recuentos[categorias[0][0]]++;
    }
    return { recuentos, excluidas };
}
