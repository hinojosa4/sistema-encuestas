const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const X = require('xlsx');
require.extensions['.ts'] = (m, f) => m._compile(ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, f);
const { classifyTheme, summarizeThemesForField } = require('../lib/emergingAreas.ts');
const { buildReport } = require('../lib/reports.ts');
const { buildResultsReport } = require('../lib/academicReport.ts');

test('I3.14: sinónimos, límites de palabras, varias tecnologías y deduplicación', () => {
  const result = classifyTheme('IA, AI, inteligencia artificial; Python, JavaScript, Java; AWS, Amazon Web Services, Azure; Git, Docker, Kubernetes; seguridad informática y ciberseguridad');
  assert.deepEqual(result.etiquetas, ['ia','seguridad','desarrollo','nube']);
  assert.equal(classifyTheme('Ingeniería de sistemas').etiquetas.length, 0); // no falso positivo por “ia” dentro de “ingeniería”.
  assert.equal(classifyTheme('No requerimos IA, sí seguridad informática').etiquetas.includes('ia'), false);
  assert.equal(classifyTheme('No requerimos IA, sí seguridad informática').etiquetas.includes('seguridad'), true);
});

test('I3.14: estados explícitos preservan respuestas sin tema e inválidas', () => {
  assert.equal(classifyTheme('').estado, 'sin_respuesta');
  assert.equal(classifyTheme('respuesta sin catálogo').estado, 'sin_coincidencia_tematica');
  assert.equal(classifyTheme('N/A').estado, 'invalida');
  assert.equal(classifyTheme('N/A').valida, false);
  assert.equal(classifyTheme('ll').estado, 'invalida');
  assert.equal(classifyTheme('no hay términos').estadoRevision, 'pendiente_revision');
  const reviewed = classifyTheme('respuesta sin catálogo', { original:'respuesta sin catálogo', etiquetas:['ia','ia'], nota:'revisión manual', revisado_por:'admin', revisado_utc:'2026-12-19T00:00:00Z' });
  assert.deepEqual(reviewed.etiquetas, ['ia']); assert.equal(reviewed.estado, 'clasificada_manualmente'); assert.equal(reviewed.revisadoPor, 'admin');
});

test('I3.14: comparación transparente de las tablas 9 y 10 contra el Excel original', { skip: ![process.env.I314_EMPLOYERS_XLSX,'C:/Users/bryan/Downloads/ENCUESTA EMPLEADORES II SISTEMAS (respuestas) (1) (2).xlsx','datos/empleadores-80-referencia.xlsx'].filter(Boolean).some(fs.existsSync) }, () => {
  const file = [process.env.I314_EMPLOYERS_XLSX,'C:/Users/bryan/Downloads/ENCUESTA EMPLEADORES II SISTEMAS (respuestas) (1) (2).xlsx','datos/empleadores-80-referencia.xlsx'].filter(Boolean).find(fs.existsSync);
  const workbook = X.readFile(file), raw = X.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval:'' });
  const original = raw.map((row, i) => ({ id:i+1, fila_origen:i+2, areas_emergentes_importantes:Object.values(row)[11], herramientas_tecnologicas_demandadas:Object.values(row)[12] }));
  const expected = {
    areas_emergentes_importantes: {ia:53,seguridad:23,desarrollo:23,datos:16,gestion:12,nube:10,sin_coincidencia:3,infraestructura:2},
    herramientas_tecnologicas_demandadas: {desarrollo:47,ia:43,nube:17,gestion:12,seguridad:9,datos:5,infraestructura:3,sin_coincidencia:1},
  };
  for (const field of Object.keys(expected)) {
    const s = summarizeThemesForField(original, field);
    assert.equal(s.total,80); assert.equal(s.respondieron,79); assert.equal(s.validas,77); assert.equal(s.invalidas,2); assert.equal(s.sinRespuesta,1);
    assert.ok(s.interpretacion.includes(String(s.validas)));
    const map = Object.fromEntries(s.categorias.map(c => [c.id,c.cantidad]));
    console.log(`\n${field} · base válida ${s.validas} · diferencias Actividad III:`);
    for (const [id, target] of Object.entries(expected[field])) console.log(`${id}: esperado ${target}; obtenido ${map[id] ?? 0}; diferencia ${(map[id] ?? 0)-target}`);
    assert.equal(s.respuestas.filter(r => r.estado === 'sin_coincidencia_tematica').length, s.sinCoincidencia);
    assert.ok(s.respuestas.every(r => r.original !== undefined));
  }
  const report = buildReport([], original, {scope:'todos',corte:5}, '2026-12-19T00:00:00Z');
  const areas = report.tablas.find(t => t.nombre === 'Areas_Emergentes');
  const tools = report.tablas.find(t => t.nombre === 'Herramientas_Solicitadas');
  assert.ok(areas && tools);
  const assertSame = (table, summary) => { const i=table.columnas.indexOf('id'), p=table.columnas.indexOf('porcentaje'); assert.equal(table.filas.find(r=>r[i]==='ia')[p],summary.categorias.find(r=>r.id==='ia').porcentaje); };
  assertSame(areas,summarizeThemesForField(original,'areas_emergentes_importantes'));
  assertSame(tools,summarizeThemesForField(original,'herramientas_tecnologicas_demandadas'));
  const interpretations=report.tablas.find(t=>t.nombre==='Temas_Interpretaciones');
  assert.ok(interpretations); assert.equal(interpretations.filas.length,2);
  const subset=original.slice(0,20), filtered=summarizeThemesForField(subset,'herramientas_tecnologicas_demandadas');
  assert.equal(filtered.total,20); assert.notEqual(filtered.validas,77);
  assert.notEqual(filtered.interpretacion,summarizeThemesForField(original,'herramientas_tecnologicas_demandadas').interpretacion);
  const filteredReport=buildReport([],subset,{scope:'todos',corte:5},'2026-12-19T00:00:00Z');
  const filteredTable=filteredReport.tablas.find(t=>t.nombre==='Herramientas_Solicitadas');
  const i=filteredTable.columnas.indexOf('id'),p=filteredTable.columnas.indexOf('porcentaje');
  assert.equal(filteredTable.filas.find(r=>r[i]==='ia')[p],filtered.categorias.find(r=>r.id==='ia').porcentaje);
  const printable=buildResultsReport(report).sections.flatMap(section=>section.bloques);
  assert.ok(printable.some(block=>block.tipo==='barras' && block.titulo.includes('Herramientas')));
  assert.ok(printable.some(block=>block.tipo==='tabla' && block.titulo.includes('Herramientas solicitadas')));
  assert.ok(printable.some(block=>block.tipo==='barras' && block.titulo.includes('Herramientas') && block.nota.includes('Desarrollo y programación')));
});
