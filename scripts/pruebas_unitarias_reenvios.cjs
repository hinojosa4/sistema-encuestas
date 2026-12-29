// Envíos repetidos de titulados. La base de datos se simula en memoria: no accede a Supabase.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const XLSX = require('xlsx');

require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(
  fs.readFileSync(filename, 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } },
).outputText, filename);

const p = require('../lib/importPipeline.ts');
const repository = require('../lib/surveyRepository.ts');
const { clasificarTitulados } = require('../lib/simulacion/clasificacion.ts');
const T = 'encuesta_titulados';
const envio = (Id, correo, telefono, fin = Id) => ({ Id, 'Hora de finalización': fin, 'Correo electrónico': 'anonymous', 'Email de contacto:': correo, 'Número telefónico de contacto:': telefono });

test('Reenvíos: exige correo y teléfono iguales y conserva el más reciente', () => {
  assert.deepEqual(p.detectarReenvios([
    envio(1, 'a@example.com', '70000001'), envio(2, ' A@Example.com ', '+591 7000-0001'), envio(3, 'a@example.com', 70000001),
    envio(4, 'a@example.com', '70000009'), envio(5, 'b@example.com', '70000001'),
  ], T), [2, 3]);
  // La hora decide aunque el archivo esté en otro orden.
  assert.deepEqual(p.detectarReenvios([envio(1, 'a@example.com', '70000001', 9), envio(2, 'a@example.com', '70000001', 5)], T), [3]);
});

test('Reenvíos: sin ambos contactos válidos no se identifica a nadie', () => {
  for (const [correo, telefono] of [['', ''], ['a@example.com', ''], ['', '70000001'], ['no tengo', '70000001'], ['a@example.com', '0']])
    assert.deepEqual(p.detectarReenvios([envio(1, correo, telefono), envio(2, correo, telefono)], T), []);
  assert.deepEqual(p.detectarReenvios([{ 'Correo electrónico': 'a@example.com' }, { 'Correo electrónico': 'a@example.com' }], 'encuesta_empleadores'), []);
});

function base(filas, rpc = (nombre, { p_ids }) => ({ data: p_ids.length, error: null })) {
  const registro = { insertadas: [], rpc: [] };
  const client = {
    from: () => {
      const q = { select: () => q, order: () => q, or: () => q, range: async (a, b) => ({ data: filas.slice(a, b + 1), error: null }),
        upsert: async rows => { registro.insertadas.push(...rows); return { error: null, count: rows.length }; } };
      return q;
    },
    rpc: async (nombre, args) => { registro.rpc.push([nombre, args]); return rpc(nombre, args); },
  };
  return { client, registro };
}
const preparar = (filas, reenvios) => p.marcarReenvios(filas.map(raw => p.prepareRow(raw, T)).map((row, i) => ({ ...row, fila_origen: i + 2, instrumento_origen: 'forms' })), reenvios);

test('Reenvíos: una carga nueva guarda todo, marca los anteriores y no guarda contactos', async () => {
  const filas = [envio(1, 'a@example.com', '70000001'), envio(2, 'a@example.com', '70000001')];
  const { client, registro } = base([]);
  await repository.savePreparedRows(client, T, preparar(filas, p.detectarReenvios(filas, T)));
  assert.deepEqual(registro.insertadas.map(p.esReenvioAnterior), [true, false]);
  assert.equal(registro.rpc.length, 0);
  assert.ok(!/example\.com|70000001/.test(JSON.stringify(registro.insertadas)));
  const lectura = await repository.readAnalysisRows(base(registro.insertadas).client, T, 'id,edad');
  assert.equal(lectura.rows.length, 1); assert.equal(lectura.reenvios, 1);
});

test('Reenvíos: repetir la carga marca lo ya guardado una sola vez y avisa si falta la función', async () => {
  const filas = [envio(1, 'a@example.com', '70000001'), envio(2, 'a@example.com', '70000001')];
  const primera = base([]);
  await repository.savePreparedRows(primera.client, T, preparar(filas, []));
  const guardadas = primera.registro.insertadas.map((row, i) => ({ ...row, id: i + 10 }));
  const marcadas = preparar(filas, p.detectarReenvios(filas, T));
  const segunda = base(guardadas);
  assert.deepEqual(await repository.savePreparedRows(segunda.client, T, marcadas), { inserted: 0, skipped: 2 });
  assert.deepEqual(segunda.registro.rpc, [['marcar_reenvios_titulados', { p_ids: [10] }]]);
  const tercera = base(guardadas.map((row, i) => i ? row : { ...row, calidad_datos: marcadas[0].calidad_datos }));
  await repository.savePreparedRows(tercera.client, T, marcadas);
  assert.equal(tercera.registro.rpc.length, 0);
  const sinFuncion = base(guardadas, () => ({ data: null, error: { code: 'PGRST202' } }));
  await assert.rejects(repository.savePreparedRows(sinFuncion.client, T, [...marcadas, ...preparar([envio(3, '', '')], []).map(r => ({ ...r, fila_origen: 4 }))]), /marcar_reenvios_titulados\.sql/);
  assert.equal(sinFuncion.registro.insertadas.length, 0);
});

test('Reenvíos: la función SQL solo la usa un administrador y conserva la calidad previa', async () => {
  const { PGlite } = require('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE TABLE public.sesion(admin BOOLEAN); INSERT INTO public.sesion VALUES (true);
      CREATE FUNCTION public.es_administrador() RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT admin FROM public.sesion $$;
      CREATE TABLE public.encuesta_titulados(id BIGINT PRIMARY KEY, edad TEXT, calidad_datos JSONB);
      INSERT INTO public.encuesta_titulados VALUES (1,'30','{"edad":{"estado":"respondida"}}'),(2,'31',NULL),(3,'32','{}');`);
    const sql = fs.readFileSync(path.join(__dirname, 'marcar_reenvios_titulados.sql'), 'utf8');
    await db.exec(sql); await db.exec(sql);
    assert.equal((await db.query('SELECT public.marcar_reenvios_titulados(ARRAY[1,2]::bigint[]) AS n')).rows[0].n, 2);
    const filas = (await db.query('SELECT * FROM public.encuesta_titulados ORDER BY id')).rows;
    assert.deepEqual(filas.map(p.esReenvioAnterior), [true, true, false]);
    assert.equal(filas[0].calidad_datos.edad.estado, 'respondida'); assert.equal(filas[0].edad, '30');
    await assert.rejects(db.query(`SELECT public.marcar_reenvios_titulados(ARRAY[]::bigint[])`));
    await db.exec('UPDATE public.sesion SET admin = false');
    await assert.rejects(db.query('SELECT public.marcar_reenvios_titulados(ARRAY[3]::bigint[])'), /Acceso denegado/);
  } finally { await db.close(); }
});

const libro = process.env.I310_GRADUATES_XLSX;
test('Reenvíos: el Excel oficial pasa de 184 a 179 titulados con las cifras del informe', { skip: !libro || !fs.existsSync(libro) }, () => {
  const book = XLSX.readFile(libro), filas = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { defval: '' });
  const reenvios = p.detectarReenvios(filas, T), todas = p.marcarReenvios(p.inspectRows(filas, T).rows, reenvios);
  const vigentes = todas.filter(row => !p.esReenvioAnterior(row));
  assert.deepEqual([todas.length, reenvios.length, vigentes.length], [184, 5, 179]);
  assert.deepEqual(clasificarTitulados(vigentes), { recuentos: [136, 27, 16], excluidas: 0 });
  assert.equal(vigentes.filter(r => r.anios_vida_profesional_normalizados !== null).length, 175);
  assert.equal(vigentes.filter(r => r.tiempo_desempleado_meses !== null).length, 177);
});
