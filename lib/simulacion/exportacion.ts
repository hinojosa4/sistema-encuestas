import type { AcademicBlock, AcademicSection } from '../academicReport';
import type { ReportModel } from '../academicPdf';
import type { ReportCell } from '../reports';
import type { BaseActual } from './clasificacion';
import { conSigno, decimal, detalleEjecucion, entero, fechaLectura, NOMBRE_BASE, tituloEjecucion, type Ejecucion, type EjecucionDe } from './ejecuciones';
import {
    ESTADOS, matrizDelPeriodo, MATRIZ_REFERENCIA, NIVELES_DO, NIVELES_OD, nombreEscenario, reglaEscenario, sensibilidadConjunta, sensibilidadLocal, total,
    type Matriz, type Vector,
} from './modelo';
import { GENERADOR } from './monteCarlo';

export const VERSION_SIMULACION = 'simulacion-g16-v2';
export const COLORES_ESTADO = ['#2563a8', '#d97706', '#0d9488'] as const;

const texto = (t: string): AcademicBlock => ({ tipo: 'texto', texto: t });
const subtitulo = (t: string): AcademicBlock => ({ tipo: 'subtitulo', texto: t });

/** Agrupa los periodos consecutivos que usan la misma matriz. */
export function tramosDeMatriz(clave: Parameters<typeof matrizDelPeriodo>[0], periodos: number, propia: Matriz) {
    const tramos: { desde: number; hasta: number; matriz: Matriz }[] = [];
    for (let t = 1; t <= periodos; t++) {
        const matriz = matrizDelPeriodo(clave, t, propia), previo = tramos.at(-1);
        if (previo && JSON.stringify(previo.matriz) === JSON.stringify(matriz)) previo.hasta = t;
        else tramos.push({ desde: t, hasta: t, matriz });
    }
    return tramos;
}
export const nombreTramo = (t: { desde: number; hasta: number }) => t.desde === t.hasta ? `Periodo ${t.desde}` : `Periodos ${t.desde} a ${t.hasta}`;

/** Recuentos leídos de la base de datos; solo se informan si alguna prueba los usa. */
function datosDeLaBase(ejecuciones: Ejecucion[], base: BaseActual | null) {
    if (!base || !ejecuciones.some(e => e.base === 'actual')) return null;
    const { titulados: t, empleadores: { recuentos: x, excluidas } } = base;
    const grupo = (poblacion: string, categorias: [string, number][], fuera: number) => {
        const clasificadas = total(categorias.map(([, cantidad]) => cantidad));
        return { poblacion, clasificadas, excluidas: fuera, categorias: categorias.map(([nombre, cantidad]) => ({ nombre, cantidad, porcentaje: clasificadas ? cantidad / clasificadas * 100 : 0 })) };
    };
    return {
        leido: fechaLectura(base.leidoUTC),
        reenvios: base.reenvios,
        grupos: [
            grupo('Titulados', ESTADOS.map((s, i) => [s.nombre, t.recuentos[i]]), t.excluidas),
            grupo('Empleadores', [['Alta intención', x.alta], ['Condicionada al crecimiento', x.condicionada], ['Sin previsión', x.sinPrevision]], excluidas),
        ],
    };
}

const nombreSeccion = (titulo: string, i: number, n: number) => n > 1 ? `${titulo} (prueba ${i + 1})` : titulo;

export function crearInformeSimulacion(ejecuciones: Ejecucion[], base: BaseActual | null): ReportModel {
    const datos = datosDeLaBase(ejecuciones, base);
    let tabla = 0, figura = 0;
    const crearTabla = (titulo: string, columnas: string[], filas: ReportCell[][], nota: string, anchos?: number[]): AcademicBlock =>
        ({ tipo: 'tabla', titulo: `Tabla ${++tabla}. ${titulo}`, columnas, filas, nota, anchos });
    const de = <T extends Ejecucion['tipo']>(tipo: T) => ejecuciones.filter((e): e is EjecucionDe<T> => e.tipo === tipo);
    const movilidad = de('movilidad'), comparaciones = de('comparacion'), contratacion = de('contratacion');
    const titulos = new Map<string, string>();
    for (const grupo of [movilidad, comparaciones, contratacion] as Ejecucion[][]) for (const e of grupo) {
        const iguales = grupo.filter(x => tituloEjecucion(x) === tituloEjecucion(e));
        titulos.set(e.id, nombreSeccion(tituloEjecucion(e), iguales.indexOf(e), iguales.length));
    }

    const secciones: AcademicSection[] = [{
        titulo: 'Alcance y variables', bloques: [
            texto('Este documento reúne los escenarios probados en el módulo de simulación. El modelo de transición laboral reparte en cada periodo a las personas de tres estados según una matriz de probabilidades. El modelo de contratación supone que cada organización con respuesta condicionada pasa a tener alta intención con probabilidad q.'),
            texto('Las probabilidades son supuestos de diseño y no mediciones del mercado laboral. Un periodo es un paso de cálculo y no equivale a un año. Los recuentos de empleadores indican organizaciones, no vacantes.'),
            ...(datos ? [
                crearTabla('Datos de partida leídos de la base de datos', ['Población', 'Categoría', 'Respuestas', 'Porcentaje'],
                    datos.grupos.flatMap(g => [
                        ...g.categorias.map((c): ReportCell[] => [g.poblacion, c.nombre, entero(c.cantidad), `${decimal(c.porcentaje, 1)} %`]),
                        [g.poblacion, 'Sin categoría reconocida', entero(g.excluidas), 'Fuera del cálculo'],
                    ]), `Respuestas importadas. Lectura: ${datos.leido}. Envíos repetidos de titulados descontados: ${entero(datos.reenvios)}; se conserva el más reciente de cada persona. Los porcentajes se calculan sobre las respuestas clasificadas de cada población.`, [.2, .4, .18, .22]),
            ] : []),
            crearTabla('Escenarios probados', ['Prueba', 'Condiciones'], ejecuciones.map(e => [titulos.get(e.id)!, detalleEjecucion(e)]),
                `Generador aleatorio: ${GENERADOR}. La misma semilla repite los resultados en la aplicación, pero no los sorteos de NumPy usados en el informe.`, [.34, .66]),
            ...(movilidad.length || comparaciones.length ? [
                crearTabla('Probabilidades de referencia por periodo', ['Origen', ...ESTADOS.map(e => `Hacia ${e.nombre.toLowerCase()}`)],
                    MATRIZ_REFERENCIA.map((fila, i) => [ESTADOS[i].nombre, ...fila.map(x => decimal(x))]), 'Cada fila suma uno. Valores supuestos en el diseño del modelo.', [.28, .24, .24, .24]),
            ] : []),
        ],
    }];

    for (const e of movilidad) {
        const r = e.resultado, p = r.parametros, ultimo = r.periodos[p.periodos];
        const tramos = tramosDeMatriz(r.clave, p.periodos, p.matrizPropia);
        secciones.push({
            titulo: `Movilidad laboral: ${titulos.get(e.id)}`, bloques: [
                texto(`${reglaEscenario(r.clave)} ${detalleEjecucion(e)}.`),
                ...(r.clave === 'referencia' ? [] : [crearTabla(`Probabilidades: ${nombreEscenario(r.clave)}`, ['Periodos', 'Origen', ...ESTADOS.map(s => s.nombre)],
                    tramos.flatMap(t => t.matriz.map((fila, i) => [nombreTramo(t), ESTADOS[i].nombre, ...fila.map(x => decimal(x))])), 'Las columnas numéricas indican el estado de destino.', [.22, .24, .18, .18, .18])]),
                {
                    tipo: 'paneles', titulo: `Figura ${++figura}. Trayectoria simulada por estado`,
                    paneles: ESTADOS.map((s, j) => ({
                        nombre: s.nombre, color: COLORES_ESTADO[j],
                        puntos: r.periodos.map(f => ({ periodo: f.periodo, media: f.media[j], p5: f.p5[j], p95: f.p95[j], referencia: f.referencia[j] })),
                    })),
                    nota: 'Personas por periodo. Línea continua: media simulada. Banda: percentiles 5 y 95. Línea discontinua: media teórica de la referencia. Cada panel usa su propia escala.',
                },
                crearTabla(`Medias por periodo: ${nombreEscenario(r.clave)}`, ['Periodo', ...ESTADOS.flatMap(s => [`${s.sigla} teórica`, `${s.sigla} simulada`])],
                    r.periodos.map(f => [f.periodo || 'Inicial', ...ESTADOS.flatMap((_, j) => [decimal(f.teorica[j]), decimal(f.media[j])])]),
                    'Personas. O: organización; D: sin trabajo; A: emprendimiento. La media teórica se obtiene por multiplicación matricial y la simulada, al promediar las réplicas.', [.1, .15, .15, .15, .15, .15, .15]),
                crearTabla(`Percentiles y diferencia con la referencia: ${nombreEscenario(r.clave)}`, ['Periodo', ...ESTADOS.map(s => `${s.sigla} P5 a P95`), ...ESTADOS.map(s => `${s.sigla} diferencia`)],
                    r.periodos.map(f => [f.periodo || 'Inicial', ...ESTADOS.map((_, j) => `${entero(f.p5[j])} a ${entero(f.p95[j])}`), ...ESTADOS.map((_, j) => conSigno(f.teorica[j] - f.referencia[j]))]),
                    'Personas. O: organización; D: sin trabajo; A: emprendimiento. La diferencia compara medias teóricas del mismo periodo.', [.1, .15, .15, .15, .15, .15, .15]),
                crearTabla('Estadísticas del último periodo: personas sin trabajo', ['Indicador', 'Valor'], [
                    ['Media teórica', decimal(ultimo.teorica[1])], ['Media simulada', decimal(ultimo.media[1])],
                    ...r.convergencia.map((c): ReportCell[] => [`Media y error estándar con ${entero(c.replicas)} réplicas`, `${decimal(c.media)} (${decimal(c.error)})`]),
                    ['Réplicas con menos personas sin trabajo que al inicio', `${decimal(r.mejora, 1)} %`],
                    ['Mayor diferencia entre media simulada y teórica', decimal(r.diferenciaMaxima, 4)],
                ], `Base: ${entero(total(p.iniciales))} titulados. La mayor diferencia abarca los tres estados y todos los periodos.`, [.7, .3]),
            ],
        });
    }

    if (comparaciones.length) secciones.push({
        titulo: 'Comparación réplica por réplica', bloques: comparaciones.flatMap(e => {
            const { a, b, estados } = e.resultado;
            return [subtitulo(titulos.get(e.id)!), texto(`${detalleEjecucion(e)}.`),
                ...([a, b].includes('propio') ? [crearTabla('Probabilidades del escenario propio', ['Origen', ...ESTADOS.map(s => `Hacia ${s.nombre.toLowerCase()}`)],
                    e.resultado.parametros.matrizPropia.map((fila, i) => [ESTADOS[i].nombre, ...fila.map(x => decimal(x))]), 'Cada fila suma uno.', [.28, .24, .24, .24])] : []),
                crearTabla(`${nombreEscenario(a)} menos ${nombreEscenario(b)}`, ['Estado', 'Media', 'P5 a P95', 'Menor (%)', 'Igual (%)', 'Mayor (%)'],
                    estados.map((d, j) => [ESTADOS[j].nombre, conSigno(d.media), `${entero(d.p5)} a ${entero(d.p95)}`, decimal(d.menor, 1), decimal(d.igual, 1), decimal(d.mayor, 1)]),
                    `Diferencias de personas al último periodo entre pares de trayectorias independientes. «Menor» indica que ${nombreEscenario(a)} deja menos personas en ese estado que ${nombreEscenario(b)}.`, [.25, .13, .2, .14, .14, .14])];
        }),
    });

    if (contratacion.length) secciones.push({
        titulo: 'Intención de contratación', bloques: contratacion.flatMap(e => {
            const r = e.resultado, x = r.empleadores, n = x.alta + x.condicionada + x.sinPrevision;
            const niveles = r.niveles.some(v => v.q === r.elegida.q) ? r.niveles : [...r.niveles, r.elegida].sort((a, b) => a.q - b.q);
            return [subtitulo(titulos.get(e.id)!),
                texto(`${detalleEjecucion(e)}. Con q = ${r.elegida.q} % se esperan ${decimal(r.elegida.teorica)} organizaciones con alta intención: ${x.alta} iniciales más el ${r.elegida.q} % de las ${x.condicionada} condicionadas.`),
                {
                    tipo: 'barras' as const, titulo: `Figura ${++figura}. Media simulada de organizaciones con alta intención`,
                    categorias: niveles.map(v => ({ nombre: `q = ${v.q} %${v.q === r.elegida.q ? ' (valor elegido)' : ''}`, cantidad: v.media, porcentaje: v.media / n * 100, etiqueta: `${decimal(v.media)} de ${n}` })),
                    nota: `La barra completa representa las ${n} organizaciones clasificadas.`,
                },
                crearTabla('Organizaciones con alta intención según q', ['q', 'Media teórica', 'Media simulada', 'Desviación', 'P5', 'P95'],
                    niveles.map(v => [`${v.q} %`, decimal(v.teorica), decimal(v.media), decimal(v.desviacion), entero(v.p5), entero(v.p95)]), 'Recuento de organizaciones. No indica el número de vacantes.')];
        }),
    });

    const bases = new Map<string, { iniciales: Vector; periodos: number; origen: string }>();
    for (const e of [...movilidad, ...comparaciones]) {
        const { iniciales, periodos } = e.resultado.parametros;
        bases.set(`${iniciales}|${periodos}`, { iniciales, periodos, origen: NOMBRE_BASE[e.base] });
    }
    if (bases.size) secciones.push({
        titulo: 'Sensibilidad de las probabilidades', bloques: [
            texto('Cada probabilidad de referencia se varía hasta cinco puntos y se compensa con la permanencia del mismo estado. Las demás quedan fijas. Los resultados son medias teóricas de personas sin trabajo en el último periodo.'),
            ...[...bases.values()].flatMap(({ iniciales, periodos, origen }) => {
                const condicion = `${origen}: ${iniciales.join(', ')} titulados y ${periodos} ${periodos === 1 ? 'periodo' : 'periodos'}.`;
                return [
                    crearTabla('Efecto de cada probabilidad', ['Transición', 'Base', 'Valor bajo', 'Resultado', 'Valor alto', 'Resultado', 'Amplitud'],
                        sensibilidadLocal(iniciales, periodos).map(f => [`${ESTADOS[f.origen].nombre} a ${ESTADOS[f.destino].nombre.toLowerCase()}`, ...[f.base, f.bajo, f.resultadoBajo, f.alto, f.resultadoAlto, f.amplitud].map(v => decimal(v))]), condicion, [.28, .1, .12, .13, .12, .13, .12]),
                    crearTabla('Personas sin trabajo según dos probabilidades', ['Sin trabajo a organización', ...NIVELES_OD.map(v => decimal(v))],
                        sensibilidadConjunta(iniciales, periodos).map((fila, i) => [decimal(NIVELES_DO[i]), ...fila.map(v => decimal(v))]), `Las columnas indican la probabilidad de pasar de organización a sin trabajo. ${condicion}`, [.3, .14, .14, .14, .14, .14]),
                ];
            }),
        ],
    });

    const n = ejecuciones.length;
    return {
        titulo: 'Resultados de la simulación laboral',
        subtitulo: 'Escenarios hipotéticos de movilidad laboral e intención de contratación',
        resumen: `Se ${n === 1 ? 'incluye 1 prueba' : `incluyen ${n} pruebas`}: ${movilidad.length} de movilidad laboral, ${comparaciones.length} de comparación y ${contratacion.length} de contratación. Los resultados exploran supuestos y no pronostican el mercado laboral.`,
        sections: secciones,
    };
}

/** CSV con separador de punto y coma y coma decimal, para abrirlo en Excel en español. */
export function simulacionACsv(ejecuciones: Ejecucion[], base: BaseActual | null): string {
    const filas: (string | number)[][] = [];
    const n = (v: number, digitos = 4) => String(Number(v.toFixed(digitos))).replace('.', ',');
    const datos = datosDeLaBase(ejecuciones, base);
    if (datos) {
        filas.push(['Datos de partida', NOMBRE_BASE.actual], ['Lectura', datos.leido], ['Envíos repetidos de titulados descontados', datos.reenvios], ['Población', 'Categoría', 'Respuestas', 'Porcentaje']);
        for (const g of datos.grupos) filas.push(...g.categorias.map(c => [g.poblacion, c.nombre, c.cantidad, n(c.porcentaje)]), [g.poblacion, 'Sin categoría reconocida', g.excluidas, '']);
    }
    for (const e of ejecuciones) {
        if (filas.length) filas.push([]);
        filas.push(['Prueba', tituloEjecucion(e)], ['Base', NOMBRE_BASE[e.base]], ['Generador', GENERADOR]);
        if (e.tipo === 'contratacion') {
            const { empleadores: x, replicas, semilla, elegida, niveles } = e.resultado;
            filas.push(['Réplicas', replicas], ['Semilla', semilla], ['Alta', 'Condicionada', 'Sin previsión', 'q elegida (%)', 'Media teórica'], [x.alta, x.condicionada, x.sinPrevision, elegida.q, n(elegida.teorica)],
                ['q (%)', 'Media teórica', 'Media simulada', 'Desviación', 'P5', 'P95']);
            const valores = niveles.some(v => v.q === elegida.q) ? niveles : [...niveles, elegida].sort((a, b) => a.q - b.q);
            filas.push(...valores.map(v => [v.q, n(v.teorica), n(v.media), n(v.desviacion), n(v.p5), n(v.p95)]));
            continue;
        }
        const p = e.resultado.parametros;
        filas.push(['Réplicas', p.replicas], ['Semilla', p.semilla], ['Periodos', p.periodos], ['Titulados iniciales', ...p.iniciales]);
        const claves = e.tipo === 'movilidad' ? [e.resultado.clave] : [e.resultado.a, e.resultado.b];
        filas.push(['Escenario', 'Periodos', 'Origen', ...ESTADOS.map(s => `Hacia ${s.nombre}`)]);
        for (const clave of claves) for (const t of tramosDeMatriz(clave, p.periodos, p.matrizPropia))
            t.matriz.forEach((fila, i) => filas.push([nombreEscenario(clave), nombreTramo(t), ESTADOS[i].nombre, ...fila.map(x => n(x))]));
        if (e.tipo === 'movilidad') {
            filas.push(['Periodo', 'Estado', 'Media teórica', 'Media simulada', 'Error estándar', 'P5', 'P95', 'Referencia teórica', 'Diferencia']);
            for (const f of e.resultado.periodos) ESTADOS.forEach((s, j) => filas.push([f.periodo, s.nombre, n(f.teorica[j]), n(f.media[j]), n(f.error[j]), n(f.p5[j]), n(f.p95[j]), n(f.referencia[j]), n(f.teorica[j] - f.referencia[j])]));
        } else {
            filas.push(['Estado', 'Diferencia media', 'P5', 'P95', 'Menor (%)', 'Igual (%)', 'Mayor (%)']);
            e.resultado.estados.forEach((d, j) => filas.push([ESTADOS[j].nombre, n(d.media), n(d.p5), n(d.p95), n(d.menor), n(d.igual), n(d.mayor)]));
        }
    }
    return `\ufeff${filas.map(f => f.join(';')).join('\r\n')}\r\n`;
}
