const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(
  fs.readFileSync(filename, 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } },
).outputText, filename);

const m = require('../lib/simulacion/modelo.ts');
const mc = require('../lib/simulacion/monteCarlo.ts');
const { TABLA_H1, TOLERANCIA_MEDIA } = require('../lib/simulacion/publicados.ts');
const { clasificarTitulados, clasificarEmpleadores } = require('../lib/simulacion/clasificacion.ts');

const { crearInformeSimulacion, simulacionACsv } = require('../lib/simulacion/exportacion.ts');
const { reportModelToPdf } = require('../lib/academicPdf.ts');

const base = m.BASE_INFORME.titulados;
const parametros = (cambios = {}) => ({ iniciales: [...base], periodos: 5, replicas: 10_000, semilla: m.SEMILLA_INFORME, matrizPropia: m.copiarMatriz(m.MATRIZ_REFERENCIA), ...cambios });
const claves = ['referencia', 'incorporacion', 'perdida', 'emprendimiento', 'recuperacion'];
const cerca = (a, b, tolerancia) => assert.ok(Math.abs(a - b) <= tolerancia, `${a} no está a ${tolerancia} de ${b}`);

test('Simulación: las matrices conservan filas que suman uno en los cinco escenarios', () => {
  for (const clave of claves) for (let t = 1; t <= 5; t++) for (const fila of m.matrizDelPeriodo(clave, t)) {
    cerca(m.total(fila), 1, 1e-12); assert.ok(fila.every(x => x >= 0));
  }
});

test('Simulación: la media teórica reproduce el primer periodo y la tabla H1 del informe', () => {
  cerca(m.trayectoriaTeorica('referencia', base, 1)[1][1], 27.32, 1e-9);
  for (const fila of TABLA_H1) {
    const ultimo = m.trayectoriaTeorica(fila.clave, base, 5)[5];
    assert.equal(ultimo[1].toFixed(2), fila.teorica.toFixed(2));
    cerca(m.total(ultimo), 179, 1e-9);
  }
  assert.equal(m.trayectoriaTeorica('referencia', [139, 28, 17], 5)[5][1].toFixed(2), '28.98');
});

test('Simulación: la sensibilidad reproduce las tablas 4F y 4G', () => {
  const local = m.sensibilidadLocal(base, 5).map(f => [f.resultadoBajo, f.resultadoAlto, f.amplitud].map(x => x.toFixed(2)));
  assert.deepEqual(local, [['13.82', '39.98', '26.16'], ['27.58', '29.03', '1.45'], ['31.27', '25.54', '5.73'], ['31.05', '25.72', '5.34'], ['28.32', '28.03', '0.29'], ['25.59', '30.30', '4.72']]);
  assert.deepEqual(m.sensibilidadConjunta(base, 5).map(f => f.map(x => x.toFixed(2))), [
    ['21.97', '28.73', '34.95', '40.68', '48.42'], ['19.19', '25.47', '31.27', '36.62', '43.87'], ['16.91', '22.76', '28.16', '33.17', '39.98'],
    ['15.05', '20.49', '25.54', '30.23', '36.63'], ['13.52', '18.59', '23.32', '27.72', '33.76']]);
});

test('Simulación: Monte Carlo conserva la población y respeta la tolerancia del informe', () => {
  // Tabla 5D: P5 y P95 del grupo sin trabajo. Se admite una persona por el cambio de generador.
  const bandas = { referencia: [20, 36], incorporacion: [16, 31], perdida: [31, 49], emprendimiento: [16, 31], recuperacion: [17, 32] };
  for (const clave of claves) {
    for (const estados of mc.generarTrayectorias(clave, parametros())) {
      for (let r = 0; r < 10_000; r++) if (estados[0][r] + estados[1][r] + estados[2][r] !== 179) assert.fail('No se conservó la población');
    }
    const resultado = mc.simularMovilidad(clave, parametros());
    assert.ok(resultado.diferenciaMaxima < TOLERANCIA_MEDIA, `${clave}: ${resultado.diferenciaMaxima}`);
    cerca(resultado.periodos[5].p5[1], bandas[clave][0], 1); cerca(resultado.periodos[5].p95[1], bandas[clave][1], 1);
    assert.equal(resultado.distribucion.reduce((n, x) => n + x.replicas, 0), 10_000);
    assert.deepEqual(resultado.convergencia.map(x => x.replicas), [100, 1_000, 10_000]);
  }
});

test('Simulación: el error estándar coincide con el ejemplo del informe y la semilla repite el resultado', () => {
  const uno = mc.simularMovilidad('referencia', parametros());
  assert.deepEqual(uno, mc.simularMovilidad('referencia', parametros()));
  assert.notDeepEqual(uno.periodos, mc.simularMovilidad('referencia', parametros({ semilla: 1 })).periodos);
  cerca(uno.convergencia[2].error, 0.0485, 0.002);
  cerca(uno.mejora, 37, 2);
});

test('Simulación: la comparación por pares se aproxima a la tabla 5F', () => {
  for (const [a, b, estado, media, menor, mayor] of [
    ['incorporacion', 'referencia', 1, -4.84, 74.2, 21.0], ['perdida', 'referencia', 1, 11.72, 5.1, 93.6],
    ['recuperacion', 'perdida', 1, -15.31, 98.0, 1.4], ['incorporacion', 'emprendimiento', 0, 7.86, 16.5, 80.6],
  ]) {
    const d = mc.compararEscenarios(a, b, parametros()).estados[estado];
    cerca(d.media, media, 0.35); cerca(d.menor, menor, 2); cerca(d.mayor, mayor, 2); cerca(d.menor + d.igual + d.mayor, 100, 1e-9);
  }
});

test('Simulación: la contratación respeta los extremos y la tabla 5E', () => {
  const { niveles, elegida } = mc.simularContratacion(m.BASE_INFORME.empleadores, 40, 10_000, m.SEMILLA_INFORME);
  assert.deepEqual(niveles.map(n => n.teorica), [23, 32, 41, 50, 59, 68]);
  assert.deepEqual([niveles[0].p5, niveles[0].p95, niveles[5].p5, niveles[5].p95], [23, 23, 68, 68]);
  niveles.forEach((n, i) => { cerca(n.media, n.teorica, 0.2); cerca(n.p5, [23, 28, 36, 44, 54, 68][i], 1); cerca(n.p95, [23, 37, 46, 55, 63, 68][i], 1); });
  assert.deepEqual(elegida, niveles[2]);
});

test('Simulación: rechaza entradas inválidas antes del sorteo', () => {
  const todas = [...claves, 'propio'];
  assert.deepEqual(m.erroresMovilidad(parametros(), todas), []);
  for (const cambio of [{ iniciales: [0, 0, 0] }, { iniciales: [1.5, 1, 1] }, { iniciales: [-1, 2, 2] }, { iniciales: [NaN, 1, 1] }, { iniciales: [5001, 0, 0] }, { periodos: 6 }, { periodos: 0 }, { replicas: 500 }, { semilla: -1 }, { semilla: NaN },
    { matrizPropia: m.cambiarTransicion(m.MATRIZ_REFERENCIA, 0, 1, 0.98) }, { matrizPropia: m.cambiarTransicion(m.MATRIZ_REFERENCIA, 0, 1, -0.1) }]) {
    assert.equal(m.erroresMovilidad(parametros(cambio), todas).length, 1, JSON.stringify(cambio));
  }
  assert.deepEqual(m.erroresMatriz(m.cambiarTransicion(m.MATRIZ_REFERENCIA, 0, 1, 0.97)), []);
  assert.equal(m.erroresContratacion({ alta: 0, condicionada: 0, sinPrevision: 0 }, 40, 100, 1).length, 1);
  assert.equal(m.erroresContratacion(m.BASE_INFORME.empleadores, 101, 100, 1).length, 1);
});

test('Simulación: clasifica las categorías de la encuesta y separa las no reconocidas', () => {
  const t = ['Empleado en Organización', 'Desempleado / En Búsqueda', 'Emprendimiento Propio', '', null, 'Otra'].map(situacion_laboral_actual => ({ situacion_laboral_actual }));
  assert.deepEqual(clasificarTitulados(t), { recuentos: [1, 1, 1], excluidas: 3 });
  const e = ['Sí, existe una alta probabilidad de contratación', 'Sí, dependiendo del crecimiento o nuevos proyectos de la organización', 'Dependiendo del crecimiento o nuevos proyectos de la organización',
    'No se tiene prevista la contratación actualmente', 'Sí', null].map(probabilidad_incorporacion_futura => ({ probabilidad_incorporacion_futura }));
  assert.deepEqual(clasificarEmpleadores(e), { recuentos: { alta: 1, condicionada: 2, sinPrevision: 1 }, excluidas: 2 });
});

test('Simulación: el PDF y el CSV incluyen todas las pruebas con sus parámetros', async () => {
  const p = parametros({ replicas: 1_000, periodos: 3 });
  const propia = m.cambiarTransicion(m.MATRIZ_REFERENCIA, 0, 1, 0.05);
  const pruebas = [
    { id: '1', base: 'informe', tipo: 'movilidad', resultado: mc.simularMovilidad('recuperacion', p) },
    { id: '2', base: 'propia', tipo: 'movilidad', resultado: mc.simularMovilidad('propio', { ...p, matrizPropia: propia }) },
    { id: '3', base: 'informe', tipo: 'comparacion', resultado: mc.compararEscenarios('propio', 'referencia', { ...p, matrizPropia: propia }) },
    { id: '4', base: 'informe', tipo: 'contratacion', resultado: mc.simularContratacion(m.BASE_INFORME.empleadores, 55, 1_000, 7) },
  ];
  const modelo = crearInformeSimulacion(pruebas, null), contenido = JSON.stringify(modelo);
  assert.deepEqual(modelo.sections.map(s => s.titulo), ['Alcance y variables', 'Movilidad laboral: Recuperación', 'Movilidad laboral: Escenario propio', 'Comparación réplica por réplica', 'Intención de contratación', 'Sensibilidad de las probabilidades']);
  assert.ok(!/NaN|undefined|null/.test(contenido));
  assert.ok(contenido.includes('47,75') && contenido.includes('0,92') && contenido.includes('semilla 7'));
  const pdf = await reportModelToPdf(modelo, { generadoUTC: '2026-12-28T12:00:00.000Z', huella: 'a'.repeat(64), version: 'v1', portada: 'P', pie: 'P', encabezado: 'E', asunto: 'A', palabrasClave: [], nota: 'N', productor: n => String(n) });
  const documento = await require('pdf-lib').PDFDocument.load(pdf, { updateMetadata: false });
  assert.equal(documento.getTitle(), 'Resultados de la simulación laboral'); assert.equal(documento.getProducer(), '3');
  const csv = simulacionACsv(pruebas, null);
  assert.ok(csv.startsWith('\ufeffPrueba;Recuperación\r\n')); assert.equal(csv.match(/^\ufeff?Prueba;|\nPrueba;/g).length, 4);
  assert.ok(csv.includes('55;47,75;') && csv.includes('Periodos 1 a 2;Organización;0,85;0,12;0,03'));
});

test('Simulación: los recuentos leídos de la base de datos llegan al PDF y al CSV', async () => {
  const Module = require('node:module'), cargar = Module._load;
  Module._load = function (id, ...resto) { return id === 'server-only' ? {} : cargar.call(this, id, ...resto); };
  let cargarBaseActual;
  try { ({ cargarBaseActual } = require('../lib/simulacion/baseActual.ts')); } finally { Module._load = cargar; }
  const situaciones = [...Array(7).fill('Empleado en Organización'), ...Array(3).fill('Desempleado / En Búsqueda'), ...Array(2).fill('Emprendimiento Propio'), null];
  const intenciones = [...Array(4).fill('Sí, existe una alta probabilidad de contratación'), ...Array(5).fill('Dependiendo del crecimiento o nuevos proyectos de la organización'), 'No se tiene prevista la contratación actualmente'];
  const tablas = {
    encuesta_titulados: situaciones.map((situacion_laboral_actual, id) => ({ id, situacion_laboral_actual })).concat({ id: 99, situacion_laboral_actual: 'Empleado en Organización', calidad_datos: { envio_repetido: { estado: 'reenvio_anterior' } } }),
    encuesta_empleadores: intenciones.map((probabilidad_incorporacion_futura, id) => ({ id, probabilidad_incorporacion_futura })),
  };
  const filtros = [];
  const cliente = { from: tabla => { const q = { select: () => q, order: () => q, or: f => { filtros.push(f); return q; }, range: async (a, b) => ({ data: tablas[tabla].slice(a, b + 1), error: null }) }; return q; } };
  const leida = await cargarBaseActual(cliente);
  assert.deepEqual(leida.titulados, { recuentos: [7, 3, 2], excluidas: 1 });
  assert.equal(leida.reenvios, 1);
  assert.deepEqual(leida.empleadores, { recuentos: { alta: 4, condicionada: 5, sinPrevision: 1 }, excluidas: 0 });
  assert.deepEqual(filtros, Array(2).fill('source_kind.is.null,source_kind.eq.excel_importado'));

  const prueba = { id: '1', base: 'actual', tipo: 'movilidad', resultado: mc.simularMovilidad('referencia', parametros({ iniciales: leida.titulados.recuentos, replicas: 100 })) };
  const fija = { ...leida, leidoUTC: '2026-12-29T15:00:00.000Z' };
  const contenido = JSON.stringify(crearInformeSimulacion([prueba], fija)), csv = simulacionACsv([prueba], fija);
  assert.ok(contenido.includes('Datos de partida leídos de la base de datos') && contenido.includes('["Titulados","Organización","7","58,3 %"]') && contenido.includes('Base de datos · 12 titulados (7, 3, 2)'));
  assert.ok(contenido.includes('11:00') && !/NaN|undefined/.test(contenido));
  assert.ok(csv.startsWith('\ufeffDatos de partida;Base de datos\r\n') && csv.includes('Empleadores;Condicionada al crecimiento;5;50') && csv.includes('Titulados iniciales;7;3;2') && csv.includes('Envíos repetidos de titulados descontados;1'));
  // Una prueba con otra base no debe presentar los recuentos de la base de datos como propios.
  assert.ok(!simulacionACsv([{ ...prueba, base: 'informe' }], fija).includes('Datos de partida'));
});
