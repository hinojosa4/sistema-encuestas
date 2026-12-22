const { PGlite } = require('@electric-sql/pglite');
const path = require('node:path');

async function main() {
  if (process.argv[2] !== '--confirmar-eliminar-solo-prueba-local') {
    throw new Error('Confirme explícitamente: npm run local-survey:reset -- --confirmar-eliminar-solo-prueba-local');
  }
  const directory = path.resolve(process.cwd(), '.local-survey-test', 'pgdata');
  const expectedPrefix = path.resolve(process.cwd(), '.local-survey-test') + path.sep;
  if (!directory.startsWith(expectedPrefix)) throw new Error('Ruta local no permitida.');
  const db = new PGlite(directory);
  try {
    const control = await db.query("SELECT control_value FROM public.local_test_control WHERE control_key='titulados-v1'");
    if (!control.rows[0]) throw new Error('No existe el levantamiento local de prueba.');
    const { levantamientoId } = control.rows[0].control_value;
    await db.transaction(async tx => {
      await tx.query('DELETE FROM public.consentimientos_encuesta WHERE levantamiento_id=$1', [levantamientoId]);
      await tx.query("DELETE FROM public.encuesta_titulados WHERE levantamiento_id=$1 AND source_kind='formulario_web'", [levantamientoId]);
      await tx.query("DELETE FROM public.envios_encuesta WHERE levantamiento_id=$1 AND source_kind='formulario_web'", [levantamientoId]);
    });
    process.stdout.write('Se eliminaron únicamente respuestas, consentimientos y envíos del levantamiento sintético local de titulados.\n');
  } finally { await db.close(); }
}

main().catch(error => { process.stderr.write(`No se pudo reiniciar la prueba local: ${error.message}\n`); process.exitCode = 1; });
