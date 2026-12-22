const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');

require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { validateConsent, validateSubmission } = require('../lib/encuestas/validaciones.ts');

const adminId = '11111111-1111-4111-8111-111111111111';
const outsiderId = '22222222-2222-4222-8222-222222222222';
const definition = {
  poblacion: 'encuesta_titulados', versionEsquema: 1, consentimientoVersion: 'consent-v1',
  preguntas: [
    { campo: 'anios_vida_profesional', etiqueta: 'Experiencia', preguntaOriginal: 'Experiencia', tipo: 'numero', nivel: 'cuantitativo', obligatoria: true, opciones: [] },
    { campo: 'opinion_posgrado_fcyt', etiqueta: 'Opinión', preguntaOriginal: 'Opinión', tipo: 'opcion', nivel: 'ordinal', obligatoria: false, opciones: [{ valor: 'Bajo', etiqueta: 'Bajo', codigoOrdinal: 1 }, { valor: 'Medio', etiqueta: 'Medio', codigoOrdinal: 2 }, { valor: 'Alto', etiqueta: 'Alto', codigoOrdinal: 3 }] },
    { campo: 'situacion_laboral_actual', etiqueta: 'Situación', preguntaOriginal: 'Situación', tipo: 'opcion', nivel: 'ordinal', obligatoria: false, opciones: [{ valor: 'Empleado en Organización', etiqueta: 'Empleado en Organización' }, { valor: 'Desempleado', etiqueta: 'Desempleado' }] },
    { campo: 'sector_empresa_trabajo', etiqueta: 'Sector', preguntaOriginal: 'Sector', tipo: 'opcion', nivel: 'nominal', obligatoria: false, opciones: [{ valor: 'Público', etiqueta: 'Público' }], visibleCuando: { campo: 'situacion_laboral_actual', es: 'Empleado en Organización' } },
  ],
};

async function setupDatabase() {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id UUID PRIMARY KEY,email TEXT UNIQUE,email_confirmed_at TIMESTAMPTZ);
    CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth,public TO anon,authenticated;
    INSERT INTO auth.users VALUES ('${adminId}','admin@example.test',now()),('${outsiderId}','outsider@example.test',now());`);
  for (const path of [
    'scripts/mejorar_base_datos.sql',
    'scripts/habilitar_carga_validada.sql',
    'scripts/configurar_acceso_administrador.sql',
    'supabase/migrations/20261222000100_levantamientos_encuestas.sql',
  ]) await db.exec(fs.readFileSync(path, 'utf8'));
  await db.query("INSERT INTO public.administradores_sistema(usuario_id,habilitado) VALUES ($1,true)", [adminId]);
  return db;
}

test('C4: valida formulario y consentimiento contra la versión publicada', () => {
  assert.equal(validateConsent(definition, { aceptado: true, version: 'consent-v1' }), true);
  assert.equal(validateConsent(definition, { aceptado: false, version: 'consent-v1' }), false);
  assert.equal(validateConsent(definition, { aceptado: true, version: 'old' }), false);
  assert.deepEqual(validateSubmission(definition, { respuestas: { anios_vida_profesional: 9, situacion_laboral_actual: 'Desempleado' } }), {
    ok: true, respuestas: { anios_vida_profesional: 9, situacion_laboral_actual: 'Desempleado' },
  });
  assert.equal(validateSubmission(definition, { respuestas: { anios_vida_profesional: -1 } }).ok, false);
  assert.equal(validateSubmission(definition, { respuestas: { anios_vida_profesional: 4, desconocido: 'x' } }).ok, false);
  assert.equal(validateSubmission(definition, { respuestas: { anios_vida_profesional: 4, situacion_laboral_actual: 'Desempleado', sector_empresa_trabajo: 'Público' } }).ok, false);
});

test('C4: versionado, RLS, envío web atómico, idempotencia y cierre', { timeout: 120000 }, async () => {
  const db = await setupDatabase();
  const identity = async (role, userId = '') => {
    await db.exec('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [userId]);
    await db.exec(`SET ROLE ${role}`);
  };
  try {
    await db.query("INSERT INTO public.encuesta_titulados(edad,raw_data) VALUES ('histórico','{\"edad\":\"histórico\"}'::jsonb)");
    assert.equal((await db.query("SELECT count(*)::int n FROM public.encuesta_titulados WHERE edad='histórico'")).rows[0].n, 1);
    await identity('anon');
    await assert.rejects(db.query('SELECT * FROM public.levantamientos_encuesta'), error => error.code === '42501');
    await assert.rejects(db.query("INSERT INTO public.estudios_encuesta(nombre,creado_por) VALUES ('no autorizado',$1)", [outsiderId]), error => error.code === '42501');
    await assert.rejects(db.query("SELECT public.crear_estudio_encuesta('No autorizado',null,null)"), error => error.code === '42501');

    await identity('authenticated', outsiderId);
    await assert.rejects(db.query("SELECT public.crear_estudio_encuesta('No autorizado',null,null)"), error => error.code === '42501');
    assert.equal((await db.query('SELECT * FROM public.levantamientos_encuesta')).rows.length, 0);

    await identity('authenticated', adminId);
    const study = (await db.query("SELECT public.crear_estudio_encuesta('Estudio C4',null,2026) value")).rows[0].value;
    const version = (await db.query("SELECT public.crear_version_instrumento_borrador('encuesta_titulados','Instrumento C4',$1::jsonb,'consent-v1',null) value", [JSON.stringify(definition)])).rows[0].value;
    await db.query('SELECT public.publicar_version_instrumento($1)', [version.version_id]);
    await assert.rejects(db.query("UPDATE public.instrumentos_encuesta_versiones SET definicion='{}'::jsonb WHERE id=$1", [version.version_id]), error => error.code === '55000');
    const lifting = (await db.query("SELECT public.crear_levantamiento_encuesta($1,$2,'Levantamiento C4',null,2026,'formulario_web',null,null) value", [study.id, version.version_id])).rows[0].value;
    await identity('anon');
    assert.ok((await db.query('SELECT public.obtener_instrumento_publico($1) value', [lifting.codigo_publico])).rows[0].value === null);
    await identity('authenticated', adminId);
    await db.query("SELECT public.cambiar_estado_levantamiento($1,'activo')", [lifting.id]);
    await identity('anon');
    const publicInstrument = (await db.query('SELECT public.obtener_instrumento_publico($1) value', [lifting.codigo_publico])).rows[0].value;
    assert.equal(publicInstrument.consentimiento_version, 'consent-v1');
    const submissionId = '33333333-3333-4333-8333-333333333333';
    const answers = { anios_vida_profesional: 9, opinion_posgrado_fcyt: 'Alto', situacion_laboral_actual: 'Desempleado' };
    await assert.rejects(db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',false,$3::jsonb)", [lifting.codigo_publico, submissionId, JSON.stringify(answers)]), error => error.code === '22023');
    await assert.rejects(db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb)", [lifting.codigo_publico, submissionId, JSON.stringify({ anios_vida_profesional: 9, unlisted: 'x' })]), error => error.code === '22023');
    const inserted = (await db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb) value", [lifting.codigo_publico, submissionId, JSON.stringify(answers)])).rows[0].value;
    assert.equal(inserted.duplicate, false);
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT count(*)::int n FROM public.consentimientos_encuesta')).rows[0].n, 1);
    const row = (await db.query('SELECT anios_vida_profesional,opinion_posgrado_fcyt,codigos_ordinales,raw_data,levantamiento_id,source_kind,estado_procedencia,estado_validacion FROM public.encuesta_titulados WHERE id=$1', [inserted.response_id])).rows[0];
    assert.equal(Number(row.anios_vida_profesional), 9);
    assert.equal(Number(row.opinion_posgrado_fcyt), 5);
    assert.equal(row.codigos_ordinales.opinion_posgrado_fcyt, 3);
    assert.deepEqual(row.raw_data, answers);
    assert.equal(row.levantamiento_id, lifting.id);
    assert.equal(row.source_kind, 'formulario_web');
    assert.equal(row.estado_procedencia, 'verificada');
    assert.equal(row.estado_validacion, 'validada');
    await identity('anon');
    const duplicate = (await db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb) value", [lifting.codigo_publico, submissionId, JSON.stringify(answers)])).rows[0].value;
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.response_id, inserted.response_id);
    await assert.rejects(db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb)", [lifting.codigo_publico, submissionId, JSON.stringify({ anios_vida_profesional: 10 })]), error => error.code === '23505');
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT count(*)::int n FROM public.encuesta_titulados')).rows[0].n, 2);
    assert.equal((await db.query("SELECT count(*)::int n FROM public.encuesta_titulados WHERE edad='histórico'")).rows[0].n, 1);
    await identity('anon');
    await assert.rejects(db.query('SELECT * FROM public.consentimientos_encuesta'), error => error.code === '42501');

    await identity('authenticated', adminId);
    await db.query("SELECT public.cambiar_estado_levantamiento($1,'cerrado')", [lifting.id]);
    await identity('anon');
    assert.equal((await db.query('SELECT public.obtener_instrumento_publico($1) value', [lifting.codigo_publico])).rows[0].value, null);
    await assert.rejects(db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb)", [lifting.codigo_publico, '44444444-4444-4444-8444-444444444444', JSON.stringify(answers)]), error => error.code === '55000');
  } finally { await db.close(); }
});
