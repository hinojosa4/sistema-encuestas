const fs = require('node:fs');
const crypto = require('node:crypto');

const file = process.argv[2] || '.env.local';
if (!fs.existsSync(file)) throw new Error(`No existe el archivo local indicado: ${file}`);
const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find(value => /^\s*SURVEY_GATEWAY_TOKEN\s*=/.test(value));
const token = line?.slice(line.indexOf('=') + 1).trim().replace(/^(["'])(.*)\1$/, '$2');
if (!token || token.length < 32) throw new Error('SURVEY_GATEWAY_TOKEN debe tener al menos 32 caracteres; no se imprimió su valor.');
process.stdout.write(`${crypto.createHash('sha256').update(token, 'utf8').digest('hex')}\n`);
