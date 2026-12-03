const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);

const { buildInformeMultivariable } = require('../lib/informeMultivariable.ts');

test('informe multivariable: construye los cinco cruces del capítulo 7', () => {
  const graduates = [
    { ha_realizado_posgrado: 'Sí', interes_futuro_posgrado: 'Sí', area_interes_posgrado: 'IA', opinion_posgrado_fcyt: 'De acuerdo', situacion_laboral_actual: 'Empleado en Organización', sector_empresa_trabajo: 'Privado', pertinencia_laboral_carrera: 'De acuerdo', remuneracion_mensual: 'Entre Bs. 2.500 - Bs. 3.500', satisfaccion_global_carrera: 'De acuerdo', concordancia_formacion_requerimientos: 'De acuerdo' },
    { ha_realizado_posgrado: 'No', interes_futuro_posgrado: 'Sí', area_interes_posgrado: 'Ingeniería de Software', opinion_posgrado_fcyt: 'En desacuerdo', situacion_laboral_actual: 'Desempleado / En Búsqueda', satisfaccion_global_carrera: 'En desacuerdo', concordancia_formacion_requerimientos: 'En desacuerdo' },
  ];
  const employers = [
    { tamano_organizacion: 'Micro', ha_contratado_sistemas: 'Sí', probabilidad_incorporacion_futura: 'Alta probabilidad' },
    { tamano_organizacion: 'Grande', ha_contratado_sistemas: 'No', probabilidad_incorporacion_futura: 'Sin contratación prevista' },
    { tipo_organizacion: 'Privado', nivel_formacion_demandado: 'Licenciatura', medio_convocatoria: 'Internet y Redes sociales' },
  ];
  const analyses = buildInformeMultivariable(graduates, employers);
  assert.deepEqual(analyses.map(analysis => analysis.id), ['tamano-contratacion-futura', 'tipo-formacion-convocatoria', 'area-valoracion-formacion-previa', 'sector-formacion-remuneracion', 'situacion-satisfaccion-concordancia']);
  assert.deepEqual(analyses.map(analysis => analysis.total), [2, 1, 2, 1, 2]);
  assert.equal(analyses[4].celdas.filter(cell => cell.cantidad > 0).reduce((sum, cell) => sum + cell.cantidad, 0), 2);
});
