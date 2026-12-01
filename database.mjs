import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const hash = value => createHash('sha256').update(value).digest('hex');
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const makeCode = () => Array.from({ length: 9 }, () => alphabet[randomInt(alphabet.length)]).join('');
export const token = () => randomBytes(32).toString('hex');

export function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}

export function validPassword(password, encoded) {
  const calculated = Buffer.from(passwordHash(password, encoded.split(':')[0]));
  const stored = Buffer.from(encoded);
  return calculated.length === stored.length && timingSafeEqual(calculated, stored);
}

export const defaultSettings = {
  first: '', second: '', date: '', time: '', city: '', venue: '', address: '', map: '',
  intro: '', storyTitle: 'Nossa história', story: '', message: '', cover: '', share: '', gallery: [], accent: '#566247',
  dress: '', schedule: '', tips: ''
};
export const defaultAttribution = { text: 'Feito com amor para celebrar o amor.', whatsapp: '' };

const seedDir = new URL('./seed/', import.meta.url);
function readSeed() {
  const file = new URL('casal.json', seedDir);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

const mimeOf = name => name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';

// Cria as tabelas, migra bancos antigos e, em um banco novo, carrega o conteúdo de seed/casal.json.
export function openDatabase(path, demo) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (role TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, secret TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS invites (
      id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, label TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 50), active INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', attendance TEXT NOT NULL DEFAULT 'later',
      companions TEXT NOT NULL DEFAULT '[]', updated TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, role TEXT NOT NULL, invite INTEGER REFERENCES invites(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS gifts (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL,
      photo TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, category TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, invite INTEGER NOT NULL REFERENCES invites(id), gift INTEGER NOT NULL REFERENCES gifts(id),
      title TEXT NOT NULL, amount INTEGER NOT NULL, sender TEXT NOT NULL, note TEXT NOT NULL,
      preference TEXT, url TEXT, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      provider TEXT NOT NULL DEFAULT 'infinitepay', slug TEXT, transaction_nsu TEXT
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, invite INTEGER REFERENCES invites(id) ON DELETE CASCADE, name TEXT NOT NULL,
      text TEXT NOT NULL, visible INTEGER NOT NULL DEFAULT 1, sample INTEGER NOT NULL DEFAULT 0,
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), status TEXT NOT NULL,
      amount INTEGER NOT NULL, updated TEXT NOT NULL, net INTEGER, method TEXT, paid INTEGER, receipt TEXT
    );
  `);
  migrate(db);
  db.exec(`
    CREATE INDEX IF NOT EXISTS payments_order ON payments(order_id);
    CREATE INDEX IF NOT EXISTS orders_invite ON orders(invite);
    CREATE INDEX IF NOT EXISTS sessions_invite ON sessions(invite);
  `);
  const seed = readSeed();
  const inserted = db.prepare('INSERT OR IGNORE INTO settings VALUES(1,?)').run(JSON.stringify(defaultSettings));
  if (inserted.changes && seed) loadSeed(db, seed, demo);
  if (!db.prepare("SELECT 1 FROM config WHERE key='attribution'").get()) {
    db.prepare("INSERT INTO config VALUES('attribution',?)").run(JSON.stringify({ ...defaultAttribution, ...seed?.attribution }));
  }
  return db;
}

function columns(db, table) {
  return db.prepare('PRAGMA table_info(' + table + ')').all().map(column => column.name);
}

function migrate(db) {
  // Versão anterior: convites limitados a 1 ou 2 pessoas, com um único acompanhante.
  const inviteSql = db.prepare("SELECT sql FROM sqlite_master WHERE name='invites'").get().sql;
  if (/capacity IN \(1,2\)/.test(inviteSql)) {
    db.exec('PRAGMA foreign_keys = OFF; BEGIN;');
    try {
      db.exec(`
        CREATE TABLE invites_new (
          id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, label TEXT NOT NULL,
          capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 50), active INTEGER NOT NULL DEFAULT 1,
          name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', attendance TEXT NOT NULL DEFAULT 'later',
          companions TEXT NOT NULL DEFAULT '[]', updated TEXT
        );
        INSERT INTO invites_new (id,code,label,capacity,active,name,phone,attendance,companions)
          SELECT id,code,label,capacity,active,name,phone,attendance,
            CASE WHEN partner!='' THEN json_array(json_object('name',partner,'status',partner_status)) ELSE '[]' END FROM invites;
        DROP TABLE invites;
        ALTER TABLE invites_new RENAME TO invites;
      `);
      db.exec('COMMIT; PRAGMA foreign_keys = ON;');
    } catch (error) {
      db.exec('ROLLBACK; PRAGMA foreign_keys = ON;');
      throw error;
    }
  }
  const add = (table, column, definition) => {
    if (!columns(db, table).includes(column)) db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + definition);
  };
  add('gifts', 'category', "TEXT NOT NULL DEFAULT ''");
  add('orders', 'provider', "TEXT NOT NULL DEFAULT 'mercadopago'");
  add('orders', 'slug', 'TEXT');
  add('orders', 'transaction_nsu', 'TEXT');
  add('payments', 'method', 'TEXT');
  add('payments', 'paid', 'INTEGER');
  add('payments', 'receipt', 'TEXT');
  add('invites', 'sample', 'INTEGER NOT NULL DEFAULT 0');
  add('orders', 'sample', 'INTEGER NOT NULL DEFAULT 0');
  add('gifts', 'kind', "TEXT NOT NULL DEFAULT 'fixed'");
  add('gifts', 'quota', 'INTEGER NOT NULL DEFAULT 0');
  const settings = db.prepare('SELECT data FROM settings WHERE id=1').get();
  if (settings) {
    const current = JSON.parse(settings.data);
    // Fotos de demonstração de versões antigas que não existem mais.
    if (/^\/assets\//.test(current.cover || '')) current.cover = '';
    db.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify({ ...defaultSettings, ...current }));
  }
}

export { readSeed, seedDir };

function loadSeed(db, seed, demo) {
  const stored = new Map();
  const photo = name => {
    if (!name) return '';
    if (/^https:\/\/images\.unsplash\.com\//.test(name)) return name;
    if (stored.has(name)) return stored.get(name);
    const file = new URL(name, seedDir);
    if (!/^[\w.-]+$/.test(name) || !existsSync(file)) return '';
    const id = randomUUID();
    db.prepare('INSERT INTO photos VALUES(?,?,?)').run(id, mimeOf(name), readFileSync(fileURLToPath(file)));
    stored.set(name, '/photos/' + id);
    return '/photos/' + id;
  };
  const settings = { ...defaultSettings, ...seed.settings };
  settings.cover = photo(settings.cover);
  settings.share = photo(settings.share);
  settings.gallery = (settings.gallery || []).map(photo).filter(Boolean);
  db.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify(settings));
  const gift = db.prepare('INSERT INTO gifts (title,description,amount,photo,category,kind,quota) VALUES(?,?,?,?,?,?,?)');
  for (const item of seed.gifts || []) {
    gift.run(item.title, item.description || '', item.amount, photo(item.photo), item.category || 'Presentes', item.kind === 'free' ? 'free' : 'fixed', item.quota || 0);
  }
  if (demo) loadPresentation(db);
}

// ---------- Modo apresentação: dados fictícios para mostrar o site ao casal ----------

function readPresentation() {
  const file = new URL('apresentacao.json', seedDir);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { invites: [], orders: [], messages: [] };
}

// Insere convidados, presentes recebidos e recados fictícios (marcados com sample=1 para poderem ser apagados depois).
export function loadPresentation(db) {
  const data = readPresentation();
  const gifts = db.prepare('SELECT id,title,amount,kind FROM gifts WHERE active=1 ORDER BY id').all();
  db.exec('BEGIN');
  try {
    const invite = db.prepare(`INSERT OR IGNORE INTO invites (code,label,capacity,name,phone,attendance,companions,updated,sample)
      VALUES(?,?,?,?,?,?,?,datetime('now',?),1)`);
    const ids = new Map();
    for (const [index, item] of (data.invites || []).entries()) {
      invite.run(item.code, item.label, item.capacity, item.name || '', item.phone || '', item.attendance || 'later',
        JSON.stringify(item.companions || []), '-' + (index * 7 + 3) + ' hours');
      const row = db.prepare('SELECT id FROM invites WHERE code=?').get(item.code);
      if (row) ids.set(item.code, row.id);
    }
    const order = db.prepare(`INSERT OR IGNORE INTO orders (id,invite,gift,title,amount,sender,note,provider,created,sample)
      VALUES(?,?,?,?,?,?,?,'demo',datetime('now',?),1)`);
    const payment = db.prepare(`INSERT OR IGNORE INTO payments (id,order_id,status,amount,updated,net,method,paid)
      VALUES(?,?,'approved',?,datetime('now'),?,?,?)`);
    for (const [index, item] of (data.orders || []).entries()) {
      const gift = gifts.find(row => row.title === item.gift) || gifts[index % Math.max(gifts.length, 1)];
      const inviteId = ids.get(item.invite);
      if (!gift || !inviteId) continue;
      const amount = gift.kind === 'free' ? (item.amount || gift.amount) : gift.amount;
      const id = randomUUID();
      order.run(id, inviteId, gift.id, gift.title, amount, item.sender, item.note || '', '-' + (index * 19 + 5) + ' hours');
      if (item.paid !== false) payment.run('demo-' + id, id, amount, amount, item.method || 'pix', amount);
    }
    const message = db.prepare(`INSERT INTO messages (invite,name,text,sample,created) VALUES(?,?,?,1,datetime('now',?))`);
    for (const [index, item] of (data.messages || []).entries()) {
      const inviteId = ids.get(item.invite);
      if (inviteId) message.run(inviteId, item.name, item.text, '-' + (index * 23 + 2) + ' hours');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// Apaga tudo o que foi criado durante a apresentação: dados fictícios e pagamentos simulados.
export function clearPresentation(db) {
  db.exec('BEGIN');
  try {
    db.exec(`
      DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE sample=1 OR invite IN (SELECT id FROM invites WHERE sample=1));
      DELETE FROM orders WHERE sample=1 OR invite IN (SELECT id FROM invites WHERE sample=1);
      DELETE FROM messages WHERE sample=1 OR invite IN (SELECT id FROM invites WHERE sample=1);
      DELETE FROM sessions WHERE invite IN (SELECT id FROM invites WHERE sample=1);
      DELETE FROM invites WHERE sample=1;
    `);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
