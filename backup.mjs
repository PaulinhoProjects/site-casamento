// Cópia de segurança consistente do banco (funciona com o site no ar).
// Uso: node backup.mjs   → grava em data/backups/ e mantém as 30 cópias mais recentes.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dataDir = resolve(process.env.DATA_DIR || fileURLToPath(new URL('data/', import.meta.url)));
const source = resolve(dataDir, 'casamento.sqlite');
if (!existsSync(source)) {
  console.error('Banco não encontrado em ' + source);
  process.exit(1);
}
const folder = resolve(dataDir, 'backups');
mkdirSync(folder, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const target = resolve(folder, 'casamento-' + stamp + '.sqlite');
const db = new DatabaseSync(source);
db.exec('PRAGMA busy_timeout = 10000');
db.prepare('VACUUM INTO ?').run(target);
db.close();
const copies = readdirSync(folder).filter(name => /^casamento-.*\.sqlite$/.test(name)).sort();
for (const old of copies.slice(0, -30)) rmSync(resolve(folder, old));
console.log('Backup criado: ' + target);
