const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const XLSX = require('xlsx');

require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(
  fs.readFileSync(filename, 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } },
).outputText, filename);

const statistics = require('../lib/statistics.ts');
const pipeline = require('../lib/importPipeline.ts');
const { buildCrossAnalyses } = require('../lib/crossAnalysis.ts');
const { buildReport } = require('../lib/reports.ts');

test('I4.12 conserva Fisher 2×2 y calcula la matriz 4×3 por enumeración FFH', () => {
  const grouped = statistics.fisherExacta([[77, 3], [34, 5]]);
  const table = [[2, 1, 77], [0, 0, 4], [3, 2, 27], [0, 0, 3]];
  const result = statistics.fisherFreemanHaltonExact(table);
  assert.ok(Math.abs(grouped - 0.11207426412598334) < 1e-12);
  assert.equal(result.method, 'fisher_freeman_halton_exact');
  assert.equal(result.enumeratedTables, 841);
  assert.ok(Math.abs(result.pValue - 0.32407564808028244) < 1e-12);
  assert.ok(Math.abs(result.observedProbability - 0.011301859767115953) < 1e-12);
});

test('I4.12 tablas 2×3 y 3×3, ceros internos, márgenes nulos e inválidos', () => {
  for (const table of [
    [[4, 1, 3], [2, 5, 1]],
    [[4, 1, 0], [2, 3, 1], [1, 0, 4]],
    [[0, 2, 1], [3, 0, 2], [1, 1, 0]],
  ]) {
    const result = statistics.fisherFreemanHaltonExact(table);
    assert.equal(result.method, 'fisher_freeman_halton_exact');
    assert.ok(result.pValue >= 0 && result.pValue <= 1);
    const permuted = statistics.fisherFreemanHaltonExact(table.slice().reverse().map(row => row.slice().reverse()));
    assert.ok(Math.abs(permuted.pValue - result.pValue) < 1e-12);
  }
  for (const table of [[], [[1, 2], [3]], [[1, 0], [0, 0]], [[1.2, 2], [3, 4]], [[-1, 2], [3, 4]]]) {
    assert.equal(statistics.fisherFreemanHaltonExact(table).pValue, null);
  }
  assert.equal(statistics.fisherFreemanHaltonExact([[2, 1, 77], [0, 0, 4], [3, 2, 27], [0, 0, 3]], 10).method, 'not_computed');
});

test('I4.12 Monte Carlo condicional es reproducible y se aproxima al valor exacto', () => {
  const table = [[2, 1, 77], [0, 0, 4], [3, 2, 27], [0, 0, 3]];
  const exact = statistics.fisherFreemanHaltonExact(table).pValue;
  const first = statistics.fisherFreemanHaltonMonteCarlo(table, 100_000, 12_345);
  const second = statistics.fisherFreemanHaltonMonteCarlo(table, 100_000, 12_345);
  assert.deepEqual(first, second);
  assert.equal(first.method, 'fisher_freeman_halton_monte_carlo');
  assert.equal(first.simulations, 100_000);
  assert.equal(first.seed, 12_345);
  assert.ok(first.interval95[0] <= exact && exact <= first.interval95[1]);
});

const graduatesFile = process.env.I310_GRADUATES_XLSX;
test('I4.12 Excel oficial conserva orden, categorías y matriz dinámica 4×3', { skip: !graduatesFile || !fs.existsSync(graduatesFile) }, () => {
  const workbook = XLSX.readFile(graduatesFile);
  const raw = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: '' });
  const graduates = pipeline.inspectRows(raw, 'encuesta_titulados').rows;
  const analysis = buildCrossAnalyses(graduates, []).find(item => item.id === 'A_original');
  assert.deepEqual(analysis.chi.filas, ['Diplomado', 'Especialidad', 'Maestría', 'Doctorado']);
  assert.deepEqual(analysis.chi.columnas, ['Beca parcial', 'Beca total', 'Recursos propios']);
  assert.deepEqual(analysis.chi.matriz, [[2, 1, 77], [0, 0, 4], [3, 2, 27], [0, 0, 3]]);
  assert.equal(analysis.chi.total, 119);
  assert.ok(Math.abs(analysis.chi.exactTest.pValue - 0.32407564808028244) < 1e-12);
  const report = buildReport(graduates, [], { scope: 'todos', corte: 5 }, '2026-12-23T12:00:00.000Z');
  const contrasts = report.tablas.find(item => item.nombre === 'Cruces_Contrastes');
  assert.ok(contrasts.filas.some(row => row.includes('A_original') && row.includes('Fisher–Freeman–Halton exacto')));
  assert.equal(report.tablas.find(item => item.nombre === 'Cruce_A_original_Celdas').filas.length, 12);
  assert.ok(contrasts.filas.some(row => row.includes('A') && row.includes('Fisher bilateral 2×2')));
});
