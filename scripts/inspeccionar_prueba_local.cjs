const { PGlite } = require('@electric-sql/pglite');
const path = require('node:path');

async function main() {
  const directory = path.resolve(process.cwd(), '.local-survey-test', 'pgdata');
  const db = new PGlite(directory);
  try {
    const control = await db.query("SELECT control_value FROM public.local_test_control WHERE control_key='titulados-v1'");
    if (!control.rows[0]) throw new Error('No existe el levantamiento local de prueba. Inicie la ruta de prueba una vez.');
    const { levantamientoId } = control.rows[0].control_value;
    const responses = await db.query(
      `SELECT count(*)::int AS cantidad,
        count(*) FILTER (WHERE raw_data ? 'nivel_posgrado_deseado')::int AS nivel_deseado,
        count(*) FILTER (WHERE raw_data ? 'financiamiento_posgrado_futuro')::int AS financiamiento_futuro,
        count(*) FILTER (WHERE raw_data ? 'interes_credito_educativo')::int AS interes_credito,
        count(*) FILTER (WHERE calidad_datos->'nivel_posgrado_deseado'->>'estado'='no_aplica')::int AS nivel_no_aplica,
        count(*) FILTER (WHERE raw_data->>'nivel_posgrado_deseado'='MAESTRIA')::int AS codigo_maestria,
        count(*) FILTER (WHERE raw_data->>'nivel_posgrado_deseado'='ESPECIALIDAD')::int AS codigo_especialidad,
        count(*) FILTER (WHERE jsonb_typeof(raw_data->'financiamiento_posgrado_futuro')='array')::int AS financiamiento_es_lista
       FROM public.encuesta_titulados WHERE levantamiento_id=$1 AND source_kind='formulario_web'`,
      [levantamientoId],
    );
    const consents = await db.query('SELECT count(*)::int AS cantidad, COALESCE(array_agg(DISTINCT consentimiento_version), ARRAY[]::text[]) AS versiones FROM public.consentimientos_encuesta WHERE levantamiento_id=$1', [levantamientoId]);
    const submissions = await db.query(`SELECT count(*)::int AS cantidad,
        count(DISTINCT submission_id)::int AS ids_unicos,
        count(*) FILTER (WHERE source_kind='formulario_web')::int AS formulario_web
      FROM public.envios_encuesta WHERE levantamiento_id=$1`, [levantamientoId]);
    const versions = await db.query("SELECT count(DISTINCT instrumento_version_id)::int AS versiones FROM public.encuesta_titulados WHERE levantamiento_id=$1 AND source_kind='formulario_web'", [levantamientoId]);
    process.stdout.write(JSON.stringify({ entorno: 'PGlite local aislado', poblacion: 'titulados', fuente: 'formulario_web', codigoPublico: control.rows[0].control_value.codigoPublico, levantamientoId, instrumentoVersionId: control.rows[0].control_value.instrumentoVersionId, respuestasWeb: responses.rows[0], consentimientos: consents.rows[0].cantidad, versionesDeConsentimiento: consents.rows[0].versiones, envios: submissions.rows[0], versionesEnRespuestas: versions.rows[0].versiones }, null, 2) + '\n');
  } finally { await db.close(); }
}

main().catch(error => { process.stderr.write(`No se pudo inspeccionar la prueba local: ${error.message}\n`); process.exitCode = 1; });
