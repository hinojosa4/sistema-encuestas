const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');

require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { validateConsent, validateSubmission, parseLocalizedNumber, questionApplies } = require('../lib/encuestas/validaciones.ts');
const { dashboardSurveyDto } = require('../lib/dashboardSurveyDto.ts');
const { instrumentoDesdeDiccionario } = require('../lib/encuestas/instrumentos.ts');
const { instrumentoEmpleadoresDemo } = require('../lib/encuestas/demoEmpleadores.ts');

const adminId = '11111111-1111-4111-8111-111111111111';
const outsiderId = '22222222-2222-4222-8222-222222222222';
const definition = {
  poblacion: 'encuesta_titulados', versionEsquema: 1, consentimientoVersion: 'consent-v1',
  preguntas: [
    { campo: 'anios_vida_profesional', etiqueta: 'Experiencia', preguntaOriginal: 'Experiencia', tipo: 'numero', nivel: 'cuantitativo', obligatoria: true, opciones: [] },
    { campo: 'opinion_posgrado_fcyt', etiqueta: 'OpiniÃƒÆ’Ã‚Â³n', preguntaOriginal: 'OpiniÃƒÆ’Ã‚Â³n', tipo: 'opcion', nivel: 'ordinal', obligatoria: false, opciones: [{ valor: 'Bajo', etiqueta: 'Bajo', codigoOrdinal: 1 }, { valor: 'Medio', etiqueta: 'Medio', codigoOrdinal: 2 }, { valor: 'Alto', etiqueta: 'Alto', codigoOrdinal: 3 }] },
    { campo: 'situacion_laboral_actual', etiqueta: 'SituaciÃƒÆ’Ã‚Â³n', preguntaOriginal: 'SituaciÃƒÆ’Ã‚Â³n', tipo: 'opcion', nivel: 'ordinal', obligatoria: false, opciones: [{ valor: 'Empleado en OrganizaciÃƒÆ’Ã‚Â³n', etiqueta: 'Empleado en OrganizaciÃƒÆ’Ã‚Â³n' }, { valor: 'Desempleado', etiqueta: 'Desempleado' }] },
    { campo: 'sector_empresa_trabajo', etiqueta: 'Sector', preguntaOriginal: 'Sector', tipo: 'opcion', nivel: 'nominal', obligatoria: false, opciones: [{ valor: 'PÃƒÆ’Ã‚Âºblico', etiqueta: 'PÃƒÆ’Ã‚Âºblico' }], visibleCuando: { campo: 'situacion_laboral_actual', es: 'Empleado en OrganizaciÃƒÆ’Ã‚Â³n' } },
    { campo: 'interes_futuro_posgrado', etiqueta: 'Interest', preguntaOriginal: 'Interest', tipo: 'opcion', nivel: 'nominal', obligatoria: false, opciones: [{ valor: 'SI', etiqueta: 'Sí' }, { valor: 'NO', etiqueta: 'No' }] },
    { campo: 'nivel_posgrado_deseado', etiqueta: 'Desired level', preguntaOriginal: 'Desired level', tipo: 'opcion', nivel: 'ordinal', obligatoria: false, opciones: [{ valor: 'MAESTRIA', etiqueta: 'Maestría', codigo: 'MAESTRIA' }, { valor: 'ESPECIALIDAD', etiqueta: 'Especialidad', codigo: 'ESPECIALIDAD' }, { valor: 'OTRO', etiqueta: 'Otro', codigo: 'OTRO' }], visibleCuando: { campo: 'interes_futuro_posgrado', es: 'SI' } },
    { campo: 'financiamiento_posgrado_futuro', etiqueta: 'Future funding', preguntaOriginal: 'Future funding', tipo: 'opciones', nivel: 'nominal', obligatoria: false, opciones: [{ valor: 'RECURSOS_PROPIOS', etiqueta: 'Own funds' }, { valor: 'NO_DECIDIDO', etiqueta: 'Not decided', excluyente: true }, { valor: 'OTRO', etiqueta: 'Other', codigo: 'OTRO' }], visibleCuando: { campo: 'interes_futuro_posgrado', es: 'SI' } },
    { campo: 'interes_credito_educativo', etiqueta: 'Credit', preguntaOriginal: 'Credit', tipo: 'opcion', nivel: 'nominal', obligatoria: false, opciones: [{ valor: 'SI', etiqueta: 'Sí' }, { valor: 'NO', etiqueta: 'No' }, { valor: 'TAL_VEZ', etiqueta: 'Tal vez' }], visibleCuando: { campo: 'interes_futuro_posgrado', es: 'SI' } },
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

test('C4: valida formulario y consentimiento contra la versiÃƒÆ’Ã‚Â³n publicada', () => {
  assert.equal(validateConsent(definition, { aceptado: true, version: 'consent-v1' }), true);
  assert.equal(validateConsent(definition, { aceptado: false, version: 'consent-v1' }), false);
  assert.equal(validateConsent(definition, { aceptado: true, version: 'old' }), false);
  assert.deepEqual(validateSubmission(definition, { respuestas: { anios_vida_profesional: 9, situacion_laboral_actual: 'Desempleado' } }), {
    ok: true, respuestas: { anios_vida_profesional: 9, situacion_laboral_actual: 'Desempleado' },
  });
  assert.equal(validateSubmission(definition, { respuestas: { anios_vida_profesional: -1 } }).ok, false);
  assert.equal(validateSubmission(definition, { respuestas: { anios_vida_profesional: 4, desconocido: 'x' } }).ok, false);
  assert.equal(validateSubmission(definition, { respuestas: { anios_vida_profesional: 4, situacion_laboral_actual: 'Desempleado', sector_empresa_trabajo: 'PÃƒÆ’Ã‚Âºblico' } }).ok, false);
});

test('I4.9: DTO analÃƒÆ’Ã‚Â­tico excluye PII y filas originales completas', () => {
  const dto = dashboardSurveyDto({ id: 17, edad: '30', email_contacto: 'persona@example.test', raw_data: { correo: 'persona@example.test' }, empresa_trabajo_actual: 'Empresa identificable', respuestas_originales: { edad: '30', email_contacto: 'persona@example.test', correo_electronico: 'empleador@example.test', situacion_laboral_actual: 'Empleado' } });
  assert.deepEqual(dto, { id: 17, edad: '30', respuestas_originales: { edad: '30', situacion_laboral_actual: 'Empleado' } });
});

test('I4.6/I4.7: nÃƒÆ’Ã‚Âºmeros regionales, cero, obligatoriedad y rutas aplicables', () => {
  assert.equal(parseLocalizedNumber('0,5'), 0.5);
  assert.equal(parseLocalizedNumber('1.5'), 1.5);
  assert.equal(parseLocalizedNumber('-1'), -1);
  assert.equal(parseLocalizedNumber('NaN'), null);
  const rules = { ...definition, preguntas: [
    { campo: 'anios_vida_profesional', tipo: 'numero', nivel: 'cuantitativo', obligatoria: true, opciones: [], etiqueta: 'Experiencia', preguntaOriginal: 'Experiencia', validacion: { minimo: 0 } },
    { campo: 'ha_realizado_posgrado', tipo: 'opcion', nivel: 'nominal', obligatoria: false, opciones: [{ valor: 'SI', etiqueta: 'SÃƒÆ’Ã‚Â­' }, { valor: 'NO', etiqueta: 'No' }], etiqueta: 'Posgrado', preguntaOriginal: 'Posgrado' },
    { campo: 'financiamiento_posgrado_cursado', tipo: 'texto', nivel: 'nominal', obligatoria: true, opciones: [], etiqueta: 'Financiamiento', preguntaOriginal: 'Financiamiento', visibleCuando: { campo: 'ha_realizado_posgrado', es: 'SI' } },
  ] };
  assert.equal(validateSubmission(rules, { respuestas: { anios_vida_profesional: 0 } }).ok, true);
  assert.equal(validateSubmission(rules, { respuestas: { anios_vida_profesional: -0.5 } }).ok, false);
  assert.equal(questionApplies(rules.preguntas[2], { ha_realizado_posgrado: 'NO' }), false);
  assert.equal(validateSubmission(rules, { respuestas: { anios_vida_profesional: '0,5', ha_realizado_posgrado: 'NO' } }).ok, true);
});

test('I4.3/I4.4: ampliaciones C4 versionadas, separadas del histÃƒÆ’Ã‚Â³rico y opciones excluyentes', () => {
  const expanded = instrumentoDesdeDiccionario('encuesta_titulados', 'demo-v2');
  const desired = expanded.preguntas.find(q => q.campo === 'nivel_posgrado_deseado');
  const future = expanded.preguntas.find(q => q.campo === 'financiamiento_posgrado_futuro');
  const credit = expanded.preguntas.find(q => q.campo === 'interes_credito_educativo');
  const interestOptions = expanded.preguntas.find(q => q.campo === 'interes_futuro_posgrado').opciones;
  const interestYes = interestOptions.find(o => o.etiqueta.toLowerCase().startsWith('s')).valor;
  const interestNo = interestOptions.find(o => o.etiqueta.toLowerCase().startsWith('n')).valor;
  assert.equal(desired.origen, 'ampliacion_c4'); assert.equal(desired.aprobacionAcademica, 'pendiente');
  assert.equal(future.origen, 'ampliacion_c4'); assert.equal(future.aprobacionAcademica, 'pendiente');
  assert.equal(credit.origen, 'ampliacion_c4'); assert.equal(credit.aprobacionAcademica, 'pendiente');
  assert.equal(desired.visibleCuando.campo, 'interes_futuro_posgrado');
  assert.notEqual(desired.campo, 'nivel_posgrado_cursado');
  assert.notEqual(desired.opciones.find(o => o.codigo === 'MAESTRIA').valor, desired.opciones.find(o => o.codigo === 'ESPECIALIDAD').valor);
  assert.equal(future.visibleCuando.campo, 'interes_futuro_posgrado');
  assert.ok(future.opciones.some(o => o.codigo === 'CREDITO_EDUCATIVO'));
  assert.equal(future.opciones.find(o => o.codigo === 'NO_DECIDIDO').excluyente, true);
  assert.deepEqual(credit.opciones.map(o => o.codigo), ['SI', 'NO', 'TAL_VEZ']);
  assert.equal(expanded.preguntas.length, 48);
  assert.equal(future.tipo, 'opciones');
  assert.equal(future.opciones.length, 9);
  assert.equal(desired.opciones.find(o => o.codigo === 'MAESTRIA').valor, 'MAESTRIA');
  assert.equal(desired.opciones.find(o => o.codigo === 'ESPECIALIDAD').valor, 'ESPECIALIDAD');
  const invalid = validateSubmission(expanded, { respuestas: { interes_futuro_posgrado: interestYes, financiamiento_posgrado_futuro: ['RECURSOS_PROPIOS', 'NO_DECIDIDO'] } });
  assert.equal(invalid.ok, false);
  assert.equal(validateSubmission(expanded, { respuestas: { interes_futuro_posgrado: interestYes, financiamiento_posgrado_futuro: ['RECURSOS_PROPIOS', 'OTRO::Apoyo externo'], nivel_posgrado_deseado: 'MAESTRIA', interes_credito_educativo: 'TAL_VEZ' } }).ok, true);
  assert.equal(validateSubmission(expanded, { respuestas: { interes_futuro_posgrado: interestYes, financiamiento_posgrado_futuro: ['OTRO::'] } }).ok, false);
  const historical = validateSubmission(expanded, { respuestas: { interes_futuro_posgrado: interestNo } });
  assert.equal(historical.ok, true);
  if (historical.ok) {
    assert.equal('nivel_posgrado_deseado' in historical.respuestas, false);
    assert.equal('financiamiento_posgrado_futuro' in historical.respuestas, false);
    assert.equal('interes_credito_educativo' in historical.respuestas, false);
  }
  assert.equal(validateSubmission(expanded, { respuestas: { interes_futuro_posgrado: interestNo, nivel_posgrado_deseado: 'MAESTRIA' } }).ok, false);
});

test('Encuesta empleadores: 29 preguntas verificables, privacidad, 15 rubros y escala No sabe', () => {
  const employer = instrumentoEmpleadoresDemo('demo-academica-v1');
  assert.equal(employer.poblacion, 'encuesta_empleadores');
  assert.equal(employer.preguntas.length, 29);
  assert.equal(employer.preguntas.some(q => ['correo_electronico', 'nombre_empresa'].includes(q.campo)), false);
  assert.ok(employer.preguntas.every(q => q.obligatoria === false));
  const sectors = employer.preguntas.find(q => q.campo === 'rubro_sector');
  assert.equal(sectors.tipo, 'opcion');
  assert.equal(sectors.opciones.length, 15);
  assert.ok(sectors.opciones.some(o => o.etiqueta === 'Telecomunicaciones y redes'));
  const roles = employer.preguntas.find(q => q.campo === 'cargos_desempenados');
  assert.equal(roles.tipo, 'opciones');
  assert.equal(roles.opciones.length, 9);
  const scale = employer.preguntas.find(q => q.campo === 'confianza_carrera_formadora');
  assert.equal(scale.tipo, 'opcion');
  assert.ok(scale.opciones.some(o => o.valor === 'No sabe'));
  assert.equal(validateSubmission(employer, { respuestas: { rubro_sector: 'Salud', cargos_desempenados: ['Analista'], confianza_carrera_formadora: 'No sabe' } }).ok, true);
});

test('C4: versionado, RLS, envÃƒÆ’Ã‚Â­o web atÃƒÆ’Ã‚Â³mico, idempotencia y cierre', { timeout: 120000 }, async () => {
  const db = await setupDatabase();
  const identity = async (role, userId = '') => {
    await db.exec('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [userId]);
    await db.exec(`SET ROLE ${role}`);
  };
  try {
    await db.query("INSERT INTO public.encuesta_titulados(edad,raw_data) VALUES ('histÃƒÆ’Ã‚Â³rico','{\"edad\":\"histÃƒÆ’Ã‚Â³rico\"}'::jsonb)");
    assert.equal((await db.query("SELECT count(*)::int n FROM public.encuesta_titulados WHERE edad='histÃƒÆ’Ã‚Â³rico'")).rows[0].n, 1);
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
    const futureAnswers = { ...answers, interes_futuro_posgrado: 'SI', nivel_posgrado_deseado: 'MAESTRIA', financiamiento_posgrado_futuro: ['RECURSOS_PROPIOS', 'OTRO::Apoyo externo'], interes_credito_educativo: 'TAL_VEZ' };
    await assert.rejects(db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb)", [lifting.codigo_publico, '55555555-5555-4555-8555-555555555555', JSON.stringify({ ...futureAnswers, financiamiento_posgrado_futuro: ['RECURSOS_PROPIOS', 'NO_DECIDIDO'] })]), error => error.code === '22023');
    await assert.rejects(db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb)", [lifting.codigo_publico, '66666666-6666-4666-8666-666666666666', JSON.stringify({ ...futureAnswers, financiamiento_posgrado_futuro: ['OTRO::'] })]), error => error.code === '22023');
    const futureInserted = (await db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb) value", [lifting.codigo_publico, '77777777-7777-4777-8777-777777777777', JSON.stringify(futureAnswers)])).rows[0].value;
    assert.equal(futureInserted.duplicate, false);
    const noInterestAnswers = { ...answers, interes_futuro_posgrado: 'NO' };
    const noInterestInserted = (await db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb) value", [lifting.codigo_publico, '99999999-9999-4999-8999-999999999999', JSON.stringify(noInterestAnswers)])).rows[0].value;
    assert.equal(noInterestInserted.duplicate, false);
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT count(*)::int n FROM public.consentimientos_encuesta')).rows[0].n, 3);
    const row = (await db.query('SELECT anios_vida_profesional,opinion_posgrado_fcyt,codigos_ordinales,raw_data,levantamiento_id,source_kind,estado_procedencia,estado_validacion FROM public.encuesta_titulados WHERE id=$1', [inserted.response_id])).rows[0];
    assert.equal(Number(row.anios_vida_profesional), 9);
    assert.equal(Number(row.opinion_posgrado_fcyt), 5);
    assert.equal(row.codigos_ordinales.opinion_posgrado_fcyt, 3);
    assert.deepEqual(row.raw_data, answers);
    assert.equal(row.levantamiento_id, lifting.id);
    assert.equal(row.source_kind, 'formulario_web');
    assert.equal(row.estado_procedencia, 'verificada');
    assert.equal(row.estado_validacion, 'validada');
    const noInterestRow = (await db.query('SELECT raw_data,calidad_datos FROM public.encuesta_titulados WHERE id=$1', [noInterestInserted.response_id])).rows[0];
    assert.equal(noInterestRow.raw_data.nivel_posgrado_deseado, undefined);
    assert.equal(noInterestRow.raw_data.financiamiento_posgrado_futuro, undefined);
    assert.equal(noInterestRow.raw_data.interes_credito_educativo, undefined);
    assert.equal(noInterestRow.calidad_datos.nivel_posgrado_deseado.estado, 'no_aplica');
    await identity('anon');
    const duplicate = (await db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb) value", [lifting.codigo_publico, submissionId, JSON.stringify(answers)])).rows[0].value;
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.response_id, inserted.response_id);
    const simultaneousId = '88888888-8888-4888-8888-888888888888';
    const simultaneous = await Promise.all([1, 2].map(() => db.query(
      "SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb) value",
      [lifting.codigo_publico, simultaneousId, JSON.stringify(answers)],
    )));
    assert.deepEqual(simultaneous.map(result => result.rows[0].value.duplicate).sort(), [false, true]);
    await assert.rejects(db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb)", [lifting.codigo_publico, submissionId, JSON.stringify({ anios_vida_profesional: 10 })]), error => error.code === '23505');
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT count(*)::int n FROM public.encuesta_titulados')).rows[0].n, 5);
    assert.equal((await db.query("SELECT count(*)::int n FROM public.encuesta_titulados WHERE edad='histÃƒÆ’Ã‚Â³rico'")).rows[0].n, 1);
    await identity('anon');
    await assert.rejects(db.query('SELECT * FROM public.consentimientos_encuesta'), error => error.code === '42501');

    await identity('authenticated', adminId);
    await db.query("SELECT public.cambiar_estado_levantamiento($1,'cerrado')", [lifting.id]);
    await identity('anon');
    assert.equal((await db.query('SELECT public.obtener_instrumento_publico($1) value', [lifting.codigo_publico])).rows[0].value, null);
    await assert.rejects(db.query("SELECT public.registrar_respuesta_encuesta_publica($1,$2,'consent-v1',true,$3::jsonb)", [lifting.codigo_publico, '44444444-4444-4444-8444-444444444444', JSON.stringify(answers)]), error => error.code === '55000');
  } finally { await db.close(); }
});
