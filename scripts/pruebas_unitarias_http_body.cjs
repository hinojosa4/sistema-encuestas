const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { readBoundedBodyText, RequestBodyTooLargeError } = require('../lib/encuestas/httpBody.ts');

test('bounded body reader accepts UTF-8 content and enforces bytes without Content-Length', async () => {
  assert.equal(await readBoundedBodyText(new Request('http://local.test', { method: 'POST', body: JSON.stringify({ texto: 'encuesta á' }) }), 128), '{"texto":"encuesta á"}');
  const oversized = new Request('http://local.test', { method: 'POST', body: 'x'.repeat(257) });
  await assert.rejects(readBoundedBodyText(oversized, 256), RequestBodyTooLargeError);
});

test('bounded body reader rejects invalid UTF-8', async () => {
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([0xc3, 0x28])); controller.close(); } });
  await assert.rejects(readBoundedBodyText(new Request('http://local.test', { method: 'POST', body, duplex: 'half' }), 8), TypeError);
});
