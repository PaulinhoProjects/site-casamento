import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { openDatabase, hash, makeCode, token, passwordHash, validPassword, defaultAttribution, loadPresentation, clearPresentation, readSeed } from './database.mjs';
import { paymentService, paymentError } from './payments.mjs';

const env = process.env;
const demo = process.argv.includes('--demo');
const port = Number(env.PORT || 8788);
const host = demo ? '127.0.0.1' : (env.HOST || '127.0.0.1');
const origin = demo ? 'http://127.0.0.1:' + port : new URL(env.BASE_URL || 'http://127.0.0.1:' + port).origin;
const secure = origin.startsWith('https://');
const allowedOrigins = demo ? [origin, 'http://localhost:' + port] : [origin];
if (!secure && !['127.0.0.1', 'localhost'].includes(new URL(origin).hostname)) {
  throw new Error('BASE_URL deve usar HTTPS para acesso externo.');
}
if (!secure && host !== '127.0.0.1') throw new Error('Acesso externo requer BASE_URL HTTPS.');
const here = file => fileURLToPath(new URL(file, import.meta.url));
const dataDir = resolve(env.DATA_DIR || here('data/'));
mkdirSync(dataDir, { recursive: true });
const db = openDatabase(resolve(dataDir, demo ? 'demo.sqlite' : 'casamento.sqlite'), demo);
// Modo apresentação: dados fictícios e pagamento simulado, ligado e desligado pelo administrador.
const presentation = () => demo || Boolean(getConfig('presentation', { active: false }).active);
const pay = paymentService({ db, origin, demo, env,
  options: () => ({ handle: getConfig('payments', {}).handle, presentation: presentation() }) });
const dummy = passwordHash(token());

function emailOk(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function configureUser(role, email, password, overwrite) {
  if (!email || !password) return;
  email = email.trim().toLowerCase();
  const prefix = role === 'admin' ? 'ADMIN' : 'BRIDE';
  if (!emailOk(email) || password.length < 12) {
    throw new Error('Configure em ' + prefix + '_EMAIL e ' + prefix + '_PASSWORD um e-mail válido e uma senha de pelo menos 12 caracteres.' +
      ' Se a senha tiver #, escreva-a entre aspas no .env (ex.: ' + prefix + "_PASSWORD='minha#senha').");
  }
  if (db.prepare('SELECT 1 FROM users WHERE email=? AND role!=?').get(email, role)) {
    throw new Error('O e-mail de ' + prefix + '_EMAIL já é usado por outra conta. Use e-mails diferentes para administração e noivos.');
  }
  const current = db.prepare('SELECT * FROM users WHERE role=?').get(role);
  if (current && (!overwrite || (current.email === email && validPassword(password, current.secret)))) return;
  db.prepare('INSERT INTO users VALUES(?,?,?) ON CONFLICT(role) DO UPDATE SET email=excluded.email,secret=excluded.secret')
    .run(role, email, passwordHash(password));
  if (current) db.prepare('DELETE FROM sessions WHERE role=?').run(role);
}

// A conta administrativa segue o .env (permite recuperar o acesso); a dos noivos só é criada no primeiro uso.
configureUser('admin', demo ? 'admin@demo.test' : env.ADMIN_EMAIL, demo ? 'AdminDemo2027!' : env.ADMIN_PASSWORD, true);
configureUser('bride', demo ? 'marina@demo.test' : env.BRIDE_EMAIL, demo ? 'MarinaDemo2027!' : env.BRIDE_PASSWORD, false);
if (!db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) {
  throw new Error('Configure ADMIN_EMAIL e ADMIN_PASSWORD antes de iniciar. Para conhecer a aplicação, use npm run demo.');
}

const assets = {
  '/assets/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/assets/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/assets/qrcode.mjs': ['qrcode.mjs', 'text/javascript; charset=utf-8']
};
const favicon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#364532"/>' +
  '<text x="32" y="45" font-size="38" text-anchor="middle" fill="#f7f4ea" font-family="Georgia,serif">&#10047;</text></svg>';
const trustProxy = env.TRUST_PROXY === '1';
// Só é seguro confiar no cabeçalho da Cloudflare quando o servidor escuta apenas em 127.0.0.1 (acesso só pelo túnel).
const trustCloudflare = env.TRUST_PROXY === 'cloudflare' && host === '127.0.0.1';
// Fontes do Google liberadas; scripts continuam só do próprio site.
const contentSecurity = "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; " +
  "img-src 'self' blob: https://images.unsplash.com; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const statusList = ['yes', 'no', 'later'];
const UUID = /^[a-f0-9-]{36}$/;
const cookieName = demo ? 'demo_session' : (secure ? '__Host-wedding_session' : 'wedding_session');
const roles = { bride: 'bride', admin: 'admin' };
const galleryLimit = 20;
const orderStatus = `CASE
  WHEN EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.status='approved') THEN 'approved'
  ELSE COALESCE((SELECT status FROM payments p WHERE p.order_id=o.id ORDER BY updated DESC LIMIT 1),'awaiting')
  END`;
const orderMethod = "(SELECT method FROM payments p WHERE p.order_id=o.id AND p.status='approved' LIMIT 1)";

const getSettings = () => JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get().data);
const getConfig = (key, fallback) => {
  const row = db.prepare('SELECT data FROM config WHERE key=?').get(key);
  return row ? { ...fallback, ...JSON.parse(row.data) } : { ...fallback };
};
const setConfig = (key, value) => db.prepare('INSERT INTO config VALUES(?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data').run(key, JSON.stringify(value));
const isReady = settings => Boolean(settings.first && settings.second);
const field = (object, name, max = 200) => typeof object?.[name] === 'string' ? object[name].trim().slice(0, max) : '';
const photoPath = value => typeof value === 'string' && /^\/photos\/[a-f0-9-]{36}$/.test(value) && db.prepare('SELECT 1 FROM photos WHERE id=?').get(value.slice(8));
const externalPhoto = value => typeof value === 'string' && /^https:\/\/images\.unsplash\.com\/[\w\-./?=&%]+$/.test(value) && value.length <= 500;
const existsPhoto = value => photoPath(value) || externalPhoto(value) ? value : '';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function json(res, body, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function body(req, max = 24_000) {
  if (!String(req.headers['content-type']).startsWith('application/json')) fail(415, 'Formato de dados inválido.');
  if (Number(req.headers['content-length']) > max) fail(413, 'Arquivo ou formulário acima do limite.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > max) fail(413, 'Arquivo ou formulário acima do limite.');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    fail(400, 'Dados inválidos.');
  }
}

function requireRole(session, wanted) {
  if (!session || session.role !== wanted) fail(403, 'Acesso restrito.');
}

const cookie = req => req.headers.cookie?.split(';').map(value => value.trim())
  .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || '';

function currentSession(req) {
  const value = cookie(req);
  if (!/^[a-f0-9]{64}$/.test(value)) return null;
  return db.prepare(`
    SELECT s.* FROM sessions s LEFT JOIN invites i ON i.id=s.invite
    WHERE s.digest=? AND s.expires>? AND (s.role!='guest' OR i.active=1)
  `).get(hash(value), Date.now());
}

function setSession(req, res, role, invite = null) {
  const last = cookie(req);
  if (last) db.prepare('DELETE FROM sessions WHERE digest=?').run(hash(last));
  const value = role ? token() : '';
  const seconds = role === 'guest' ? 60 * 24 * 3600 : 8 * 3600;
  if (role) {
    db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(value), role, invite, Date.now() + seconds * 1000);
  }
  res.setHeader('Set-Cookie', cookieName + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (role ? seconds : 0) + (secure ? '; Secure' : ''));
}

function clientAddress(req) {
  // Atrás do Cloudflare Tunnel todas as conexões chegam de localhost; o IP real vem em CF-Connecting-IP.
  if (trustCloudflare) {
    const real = String(req.headers['cf-connecting-ip'] || '').trim();
    if (real) return real;
  }
  if (trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map(value => value.trim()).filter(Boolean);
    if (forwarded.length) return forwarded.at(-1);
  }
  return req.socket.remoteAddress || '';
}

// Limita tentativas erradas por endereço e no total. Acessos corretos não contam.
const attempts = new Map();
function throttle(req, lane, globalLimit) {
  const now = Date.now();
  if (attempts.size > 300) for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  const buckets = [[lane + ':' + clientAddress(req), 20], [lane + ':global', globalLimit]];
  for (const [key, limit] of buckets) {
    const entry = attempts.get(key);
    if (entry?.until > now && entry.count >= limit) fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
  }
  return () => {
    for (const [key] of buckets) {
      const entry = attempts.get(key);
      if (!entry || entry.until <= now) attempts.set(key, { count: 1, until: now + 10 * 60_000 });
      else entry.count++;
    }
  };
}

const parseCompanions = value => {
  try { const list = JSON.parse(value || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
};
const inviteRecord = row => row && ({ ...row, companions: parseCompanions(row.companions) });
const inviteFor = session => inviteRecord(db.prepare('SELECT * FROM invites WHERE id=?').get(session.invite));
function guestProfile(invite) {
  const { name, phone, attendance, companions, capacity, label } = invite;
  return { name, phone, attendance, companions, capacity, label };
}
function registered(session) {
  requireRole(session, 'guest');
  const invite = inviteFor(session);
  if (!invite?.name) fail(403, 'Preencha seu cadastro.');
  return invite;
}

// Remove fotos que não são mais usadas pelo site nem pelos presentes.
// Envios da última hora são preservados porque o formulário pode ainda não ter sido salvo.
const recentUploads = new Map();
function cleanPhotos() {
  const settings = getSettings();
  const used = new Set([settings.cover, settings.share, ...settings.gallery, ...db.prepare("SELECT photo FROM gifts WHERE photo!=''").all().map(row => row.photo)]
    .filter(value => typeof value === 'string' && value.startsWith('/photos/')).map(value => value.slice(8)));
  const recent = Date.now() - 3600_000;
  for (const [id, time] of recentUploads) if (time < recent || used.has(id)) recentUploads.delete(id);
  const remove = db.prepare('DELETE FROM photos WHERE id=?');
  for (const { id } of db.prepare('SELECT id FROM photos').all()) if (!used.has(id) && !recentUploads.has(id)) remove.run(id);
}

function savePhoto(data) {
  const value = field(data, 'photo', 8_200_000);
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!match) fail(400, 'Envie uma foto JPG, PNG ou WebP.');
  const [, mime, encoded] = match;
  const bytes = Buffer.from(encoded, 'base64');
  const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  const jpeg = bytes.subarray(0, 3).toString('hex') === 'ffd8ff';
  const webp = bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  if (bytes.length > 6_000_000 || !({ 'image/jpeg': jpeg, 'image/png': png, 'image/webp': webp }[mime])) {
    fail(400, 'Foto inválida ou acima de 6 MB.');
  }
  const id = randomUUID();
  db.prepare('INSERT INTO photos VALUES(?,?,?)').run(id, mime, bytes);
  recentUploads.set(id, Date.now());
  return '/photos/' + id;
}

function updateSettings(data) {
  const next = {};
  const limits = { first: 65, second: 65, intro: 440, story: 4000, message: 4000, map: 1200, storyTitle: 100, dress: 200, schedule: 1500, tips: 3000 };
  for (const key of ['first', 'second', 'city', 'venue', 'address', 'intro', 'story', 'message', 'map', 'storyTitle', 'dress', 'schedule', 'tips']) {
    next[key] = field(data, key, limits[key] || 240);
  }
  if (!next.first || !next.second) fail(400, 'Informe os nomes do casal.');
  if (next.map && !/^https:\/\/\S+$/.test(next.map)) fail(400, 'Use um link de mapa que comece com https://');
  next.storyTitle ||= 'Nossa história';
  next.date = field(data, 'date', 10);
  next.time = field(data, 'time', 5);
  const parsed = new Date(next.date + 'T12:00:00Z');
  if (next.date && (!/^\d{4}-\d{2}-\d{2}$/.test(next.date) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== next.date)) fail(400, 'Data inválida.');
  if (next.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(next.time)) fail(400, 'Horário inválido.');
  next.accent = /^#[0-9a-f]{6}$/i.test(data.accent) ? data.accent : '#566247';
  next.cover = existsPhoto(field(data, 'cover', 600));
  // Imagem reduzida da capa usada na prévia do link (WhatsApp, Instagram). Só vale se houver capa.
  next.share = next.cover ? photoPath(field(data, 'share', 600)) ? field(data, 'share', 600) : '' : '';
  if (Array.isArray(data.gallery) && data.gallery.length > galleryLimit) fail(400, 'A galeria comporta até ' + galleryLimit + ' fotos.');
  next.gallery = Array.isArray(data.gallery) ? [...new Set(data.gallery.filter(value => existsPhoto(value)))] : [];
  db.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify(next));
  cleanPhotos();
  return next;
}

function saveGift(data) {
  const title = field(data, 'title', 105);
  const category = field(data, 'category', 50).replace(/\s+/g, ' ');
  const amount = data.amount;
  if (!title || !Number.isInteger(amount) || amount < 100 || amount > 10_000_000) fail(400, 'Informe o nome e um valor entre R$ 1 e R$ 100.000.');
  if (!category) fail(400, 'Escolha ou crie uma categoria.');
  // Reaproveita a grafia de uma categoria já existente ("lua de mel" → "Lua de mel").
  const normalized = value => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const known = db.prepare("SELECT DISTINCT category FROM gifts WHERE category!=''").all().map(row => row.category)
    .find(value => normalized(value) === normalized(category));
  // fixed: valor definido pelos noivos; free: o convidado escolhe o valor (amount é a sugestão).
  const kind = data.kind === 'free' ? 'free' : 'fixed';
  // quota: quantas vezes o presente pode ser dado (0 = sem limite). Ao atingir, aparece como "Presenteado".
  const quota = data.quota === undefined || data.quota === null || data.quota === '' ? 0 : data.quota;
  if (!Number.isInteger(quota) || quota < 0 || quota > 999) fail(400, 'Informe uma quantidade de 0 (sem limite) a 999.');
  const fields = [title, field(data, 'description', 360), amount, existsPhoto(field(data, 'photo', 600)), data.active === false ? 0 : 1, known || category, kind, quota];
  if (data.id) {
    if (!Number.isInteger(data.id) || !db.prepare('UPDATE gifts SET title=?,description=?,amount=?,photo=?,active=?,category=?,kind=?,quota=? WHERE id=?').run(...fields, data.id).changes) {
      fail(404, 'Presente não encontrado.');
    }
  } else {
    db.prepare('INSERT INTO gifts(title,description,amount,photo,active,category,kind,quota) VALUES(?,?,?,?,?,?,?,?)').run(...fields);
  }
  cleanPhotos();
}

function uniqueCode() {
  const exists = db.prepare('SELECT 1 FROM invites WHERE code=?');
  let code;
  do code = makeCode(); while (exists.get(code));
  return code;
}

function readBatch(text) {
  if (typeof text !== 'string') fail(400, 'Cole a lista de convites.');
  const normalized = value => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const seen = new Set(db.prepare('SELECT label FROM invites').all().map(row => normalized(row.label)));
  const rows = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const fields = line.split(/[\t;]/).map(item => item.trim());
    const [label, seats = '1'] = fields;
    if (index === 0 && /^(nome|convidado|convite|família|familia)$/i.test(label) && /^vagas?$/i.test(seats)) continue;
    if (!label || label.length > 140 || fields.length > 2 || !/^\d+$/.test(seats) || Number(seats) < 1 || Number(seats) > 50) {
      fail(400, 'Linha ' + (index + 1) + ': use o nome e de 1 a 50 vagas, separados por ponto e vírgula ou tabulação.');
    }
    if (seen.has(normalized(label))) fail(400, 'Linha ' + (index + 1) + ': já existe um convite chamado "' + label + '".');
    seen.add(normalized(label));
    rows.push({ label, capacity: Number(seats) });
  }
  if (!rows.length || rows.length > 500) fail(400, 'Cole de 1 a 500 convites por vez.');
  return rows;
}

function saveProfile(invite, data) {
  const name = field(data, 'name', 110);
  const rawPhone = field(data, 'phone', 30).replace(/\D/g, '');
  const phone = rawPhone.startsWith('55') && rawPhone.length >= 12 ? rawPhone.slice(2) : rawPhone;
  if (!name || !/^\d{10,11}$/.test(phone)) fail(400, 'Informe seu nome e o WhatsApp com DDD.');
  if (!statusList.includes(data.attendance)) fail(400, 'Selecione uma resposta de presença.');
  const list = Array.isArray(data.companions) ? data.companions : [];
  if (list.length > invite.capacity - 1) fail(400, 'Este convite permite ' + invite.capacity + (invite.capacity === 1 ? ' pessoa.' : ' pessoas.'));
  const companions = list.map(person => ({ name: field(person, 'name', 110), status: person?.status }));
  if (companions.some(person => !person.name || !statusList.includes(person.status))) fail(400, 'Informe o nome e a presença de cada acompanhante.');
  db.prepare("UPDATE invites SET name=?,phone=?,attendance=?,companions=?,updated=datetime('now') WHERE id=? AND active=1")
    .run(name, phone, data.attendance, JSON.stringify(companions), invite.id);
}

const activeCheckouts = new Map();
async function openCheckout(order) {
  if (order.url) return order.url;
  const existing = activeCheckouts.get(order.id);
  if (existing) return existing;
  const pending = pay.checkout(order).then(({ preference, url }) => {
    db.prepare('UPDATE orders SET preference=?, url=? WHERE id=?').run(preference, url, order.id);
    return url;
  }).finally(() => activeCheckouts.delete(order.id));
  activeCheckouts.set(order.id, pending);
  return pending;
}

function sendPhoto(res, photo) {
  // Cada foto tem identificador único e nunca muda: pode ficar no cache do navegador.
  res.writeHead(200, { 'Content-Type': photo.mime, 'Cache-Control': 'private, max-age=31536000, immutable' });
  res.end(photo.bytes);
}

function coupleSummary() {
  const settings = getSettings();
  return { first: settings.first, second: settings.second, date: settings.date, accent: settings.accent, cover: settings.cover ? '/api/cover' : '' };
}

// Presentes com a contagem de vezes que já foram dados (pagamentos aprovados), para cotas e "Presenteado".
function giftList(onlyActive) {
  return db.prepare(`SELECT g.*, (SELECT COUNT(*) FROM orders o WHERE o.gift=g.id AND EXISTS
    (SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.status='approved')) AS taken
    FROM gifts g ${onlyActive ? 'WHERE g.active=1' : ''} ORDER BY g.id ${onlyActive ? '' : 'DESC'}`).all();
}

// Impressão digital dos arquivos do site: muda sozinha sempre que app.js, style.css ou qrcode.mjs mudam.
const assetVersion = hash(['app.js', 'style.css', 'qrcode.mjs'].map(file => readFileSync(here(file), 'utf8')).join('')).slice(0, 12);

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Página inicial com título e prévia (Open Graph) para o link ficar bonito no WhatsApp e nas redes.
function indexPage() {
  const s = getSettings();
  const names = s.first && s.second ? s.first + ' & ' + s.second : '';
  const date = s.date ? new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(s.date + 'T12:00:00Z')) : '';
  const title = names ? 'Casamento de ' + names : 'Convite de casamento';
  const description = [date, s.city].filter(Boolean).join(' · ') || 'Você foi convidado! Abra o convite com o seu código.';
  const image = s.share || s.cover ? origin + '/api/share-image' : '';
  const meta = [
    '<meta property="og:type" content="website">',
    '<meta property="og:title" content="' + escapeHtml(title) + '">',
    '<meta property="og:description" content="' + escapeHtml(description) + '">',
    '<meta property="og:url" content="' + escapeHtml(origin + '/') + '">',
    '<meta property="og:locale" content="pt_BR">',
    image ? '<meta property="og:image" content="' + escapeHtml(image) + '">' : '',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="theme-color" content="' + escapeHtml(s.accent || '#566247') + '">'
  ].filter(Boolean).join('\n  ');
  return readFileSync(here('index.html'), 'utf8')
    // Versão nos endereços: a Cloudflare guarda .js e .css por horas; a cada atualização o endereço muda e o navegador busca o novo.
    .replace('/assets/style.css', '/assets/style.css?v=' + assetVersion)
    .replace('/assets/app.js', '/assets/app.js?v=' + assetVersion)
    .replace(/<title>[^<]*<\/title>/, '<title>' + escapeHtml(title) + '</title>')
    .replace(/<meta name="theme-color"[^>]*>/, '')
    .replace('</head>', '  ' + meta + '\n</head>');
}

// Liga o modo apresentação: completa informações vazias com o conteúdo de exemplo e cria os dados fictícios.
function startPresentation() {
  const seed = readSeed();
  if (seed) {
    const settings = getSettings();
    let changed = false;
    for (const key of ['dress', 'schedule', 'tips']) {
      if (!settings[key] && seed.settings?.[key]) { settings[key] = seed.settings[key]; changed = true; }
    }
    if (changed) db.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify(settings));
    // Presentes de exemplo que ainda não existem (ex.: contribuição livre) entram na vitrine.
    const titles = new Set(db.prepare('SELECT title FROM gifts').all().map(row => row.title));
    const insert = db.prepare('INSERT INTO gifts(title,description,amount,photo,active,category,kind,quota) VALUES(?,?,?,?,1,?,?,?)');
    for (const gift of seed.gifts || []) {
      if (titles.has(gift.title)) continue;
      const photo = externalPhoto(gift.photo) ? gift.photo : (settings.gallery[0] || '');
      insert.run(gift.title, gift.description || '', gift.amount, photo, gift.category || 'Presentes', gift.kind === 'free' ? 'free' : 'fixed', gift.quota || 0);
    }
    for (const gift of seed.gifts || []) {
      if (gift.quota) db.prepare('UPDATE gifts SET quota=? WHERE title=? AND quota=0').run(gift.quota, gift.title);
    }
  }
  loadPresentation(db);
  setConfig('presentation', { active: true, since: new Date().toISOString() });
}

function stopPresentation() {
  clearPresentation(db);
  setConfig('presentation', { active: false });
}

async function route(req, res) {
  const url = new URL(req.url, origin);
  const path = url.pathname;
  const method = req.method;
  const session = currentSession(req);
  if (method === 'GET' && path === '/') {
    // no-transform: impede a Cloudflare de alterar a página (Rocket Loader, scripts de estatística).
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache, no-transform' });
    return res.end(indexPage());
  }
  // Retorno do checkout da InfinitePay: leva o convidado à página do pedido com os dados do pagamento.
  const back = /^\/retorno\/([a-f0-9-]{36})$/.exec(path);
  if (method === 'GET' && back) {
    const extra = url.search ? '&' + url.search.slice(1) : '';
    res.writeHead(302, { Location: '/?pedido=' + back[1] + extra });
    return res.end();
  }
  if (method === 'GET' && path === '/api/share-image') {
    const settings = getSettings();
    const chosen = photoPath(settings.share) ? settings.share : settings.cover;
    if (externalPhoto(chosen)) { res.writeHead(302, { Location: chosen }); return res.end(); }
    const photo = photoPath(chosen) && db.prepare('SELECT * FROM photos WHERE id=?').get(chosen.slice(8));
    if (!photo) fail(404, 'Foto não encontrada.');
    res.writeHead(200, { 'Content-Type': photo.mime, 'Cache-Control': 'public, max-age=3600' });
    return res.end(photo.bytes);
  }
  if (method === 'GET' && Object.hasOwn(assets, path)) {
    const [file, mime] = assets[path];
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
    return res.end(readFileSync(here(file)));
  }
  if (method === 'GET' && (path === '/favicon.svg' || path === '/favicon.ico')) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
    return res.end(favicon);
  }
  // A capa aparece na tela de entrada, antes do código: é a única foto pública.
  if (method === 'GET' && path === '/api/cover') {
    const cover = getSettings().cover;
    if (externalPhoto(cover)) { res.writeHead(302, { Location: cover }); return res.end(); }
    const photo = photoPath(cover) && db.prepare('SELECT * FROM photos WHERE id=?').get(cover.slice(8));
    if (!photo) fail(404, 'Foto não encontrada.');
    return sendPhoto(res, photo);
  }
  if (method === 'GET' && path.startsWith('/photos/')) {
    if (!session) fail(403, 'Acesso restrito.');
    if (session.role === 'guest' && !inviteFor(session)) fail(403, 'Acesso restrito.');
    const photo = db.prepare('SELECT * FROM photos WHERE id=?').get(path.slice(8));
    if (!photo) fail(404, 'Foto não encontrada.');
    return sendPhoto(res, photo);
  }
  if (method === 'POST' && path === '/api/infinitepay') {
    let data = null;
    try { data = await body(req, 20_000); } catch {}
    let status;
    try { status = await pay.notify(data); }
    catch (error) { console.error('Webhook InfinitePay: ' + error.message); status = 502; }
    res.writeHead(status, { 'Content-Type': 'text/plain' });
    return res.end(String(status));
  }
  if (method === 'POST' && !allowedOrigins.includes(req.headers.origin)) fail(403, 'Origem da solicitação inválida.');

  if (method === 'GET' && path === '/api/state') {
    const profile = session?.role === 'guest' ? guestProfile(inviteFor(session)) : null;
    // demo: avisos e atalhos de teste na tela (demonstração local ou modo apresentação).
    return json(res, { demo: presentation(), local: demo, role: session?.role || '', profile, couple: coupleSummary(),
      attribution: getConfig('attribution', defaultAttribution) });
  }
  if (method === 'POST' && path === '/api/invitation') {
    const failed = throttle(req, 'invite', 400);
    const data = await body(req);
    const code = field(data, 'code', 24).replace(/[\s-]/g, '').toUpperCase();
    const invite = code && inviteRecord(db.prepare('SELECT * FROM invites WHERE code=? AND active=1').get(code));
    if (!invite) {
      failed();
      fail(401, 'Código inválido ou desativado. Confira o código do convite.');
    }
    setSession(req, res, 'guest', invite.id);
    return json(res, { profile: guestProfile(invite) });
  }
  if (method === 'POST' && path === '/api/login') {
    const failed = throttle(req, 'login', 90);
    const data = await body(req);
    const role = Object.hasOwn(roles, data.role) ? roles[data.role] : '';
    const user = db.prepare('SELECT * FROM users WHERE role=? AND email=?').get(role, field(data, 'email', 230).toLowerCase());
    if (!validPassword(field(data, 'password', 240), user?.secret || dummy) || !user) {
      failed();
      fail(401, 'E-mail ou senha inválidos.');
    }
    setSession(req, res, role);
    return json(res, { role });
  }
  if (method === 'POST' && path === '/api/logout') {
    setSession(req, res, '');
    return json(res, {});
  }
  if (method === 'POST' && path === '/api/profile') {
    requireRole(session, 'guest');
    const invite = inviteFor(session);
    if (!invite) fail(403, 'Acesso restrito.');
    saveProfile(invite, await body(req));
    return json(res, guestProfile(inviteFor(session)));
  }
  if (method === 'GET' && path === '/api/wedding') {
    registered(session);
    const messages = db.prepare('SELECT id,name,text,created FROM messages WHERE visible=1 ORDER BY created DESC LIMIT 200').all();
    return json(res, { settings: getSettings(), gifts: giftList(true), messages,
      paymentEnabled: pay.enabled, live: pay.live, simulated: pay.simulated });
  }
  if (method === 'POST' && path === '/api/messages') {
    const invite = registered(session);
    const data = await body(req);
    const text = field(data, 'text', 600);
    if (text.length < 2) fail(400, 'Escreva o seu recado.');
    const recent = db.prepare("SELECT COUNT(*) AS total FROM messages WHERE invite=? AND created > datetime('now','-1 day')").get(invite.id).total;
    if (recent >= 5) fail(429, 'Você já deixou vários recados hoje. Volte amanhã!');
    const name = field(data, 'name', 80) || invite.name;
    db.prepare('INSERT INTO messages (invite,name,text,sample) VALUES(?,?,?,?)').run(invite.id, name, text, presentation() && invite.sample ? 1 : 0);
    return json(res, {}, 201);
  }
  if (method === 'POST' && path === '/api/orders') {
    const invite = registered(session);
    if (!pay.enabled) fail(503, 'A lista de presentes ainda está sendo preparada para receber pagamentos.');
    const data = await body(req);
    const id = field(data, 'id');
    if (!UUID.test(id)) fail(400, 'Identificador de pedido inválido.');
    let order = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    if (order && (order.invite !== invite.id || order.gift !== data.gift)) fail(409, 'Este pedido já está em uso.');
    if (!order) {
      if (!Number.isInteger(data.gift)) fail(400, 'Selecione um presente válido.');
      const gift = giftList(true).find(item => item.id === data.gift);
      if (!gift) fail(404, 'Presente indisponível.');
      if (gift.quota && gift.taken >= gift.quota) fail(409, 'Este presente já foi dado. Que tal escolher outro?');
      let amount = gift.amount;
      if (gift.kind === 'free') {
        // Valor livre: o convidado escolhe, entre R$ 10 e R$ 10.000.
        amount = data.amount;
        if (!Number.isInteger(amount) || amount < 1000 || amount > 1_000_000) fail(400, 'Escolha um valor entre R$ 10 e R$ 10.000.');
      }
      // Pedidos feitos durante a apresentação são simulados e apagados ao encerrar.
      db.prepare('INSERT INTO orders(id,invite,gift,title,amount,sender,note,provider,sample) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(id, invite.id, gift.id, gift.title, amount, invite.name, field(data, 'note', 500),
          pay.simulated ? 'demo' : 'infinitepay', pay.simulated ? 1 : 0);
      order = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    } else if (order.provider === 'demo' && !pay.simulated) {
      fail(409, 'Este pedido era de demonstração. Escolha o presente novamente.');
    }
    try { return json(res, { id, url: await openCheckout(order) }); }
    catch (error) {
      console.error('Checkout: ' + error.message);
      fail(502, paymentError(error));
    }
  }
  const orderMatch = /^\/api\/orders\/([a-f0-9-]{36})$/.exec(path);
  if (orderMatch && ['GET', 'POST'].includes(method)) {
    const invite = registered(session);
    const query = db.prepare('SELECT o.id,o.title,o.amount,o.note,o.gift,o.url,' + orderStatus + ' AS status,' + orderMethod +
      ' AS method FROM orders o WHERE o.id=? AND o.invite=?');
    let order = query.get(orderMatch[1], invite.id);
    if (!order) fail(404, 'Presente não encontrado para este convite.');
    if (method === 'GET' && order.status !== 'approved' && pay.live) {
      try {
        await pay.confirm(order.id, { transaction_nsu: url.searchParams.get('transaction_nsu') || undefined,
          slug: url.searchParams.get('slug') || undefined, receipt_url: url.searchParams.get('receipt_url') || undefined });
      } catch (error) { console.error('Consulta InfinitePay: ' + error.message); }
      order = query.get(orderMatch[1], invite.id);
    }
    if (method === 'POST') {
      if (!pay.simulated) fail(404, 'Operação indisponível.');
      const { method: paidWith } = await body(req);
      if (!['pix', 'credit_card'].includes(paidWith)) fail(400, 'Escolha Pix ou cartão para simular.');
      if (order.status !== 'approved') pay.simulate(order, paidWith);
      order = query.get(orderMatch[1], invite.id);
    }
    const gift = db.prepare('SELECT photo FROM gifts WHERE id=?').get(order.gift);
    return json(res, { ...order, url: undefined, photo: gift?.photo || '', live: pay.live, demo: pay.simulated });
  }
  if (path.startsWith('/api/bride/')) {
    requireRole(session, 'bride');
    if (method === 'GET' && path === '/api/bride/data') {
      if (pay.live) {
        // Reconfere pedidos que voltaram do checkout mas ainda não foram confirmados.
        const pending = db.prepare('SELECT o.id FROM orders o WHERE o.slug IS NOT NULL AND ' + orderStatus + "!='approved' ORDER BY o.created DESC LIMIT 10").all();
        await Promise.allSettled(pending.map(row => pay.confirm(row.id)));
      }
      const orders = db.prepare('SELECT o.id,o.title,o.amount,o.sender,o.note,o.created,o.provider,o.sample,' + orderStatus + ' AS status,' + orderMethod + ' AS method,' +
        ' (SELECT phone FROM invites i WHERE i.id=o.invite) AS phone,' +
        " (SELECT SUM(COALESCE(p.paid,p.amount)) FROM payments p WHERE p.order_id=o.id AND p.status='approved') AS gross," +
        " (SELECT CASE WHEN COUNT(*)=COUNT(p.net) THEN SUM(p.net) END FROM payments p WHERE p.order_id=o.id AND p.status='approved') AS net," +
        " (SELECT receipt FROM payments p WHERE p.order_id=o.id AND p.status='approved' LIMIT 1) AS receipt FROM orders o ORDER BY o.created DESC").all();
      const messages = db.prepare('SELECT id,name,text,visible,sample,created FROM messages ORDER BY created DESC').all();
      return json(res, { settings: getSettings(), invites: db.prepare('SELECT * FROM invites ORDER BY id DESC').all().map(inviteRecord),
        gifts: giftList(false), orders, messages, paymentEnabled: pay.enabled, live: pay.live, simulated: pay.simulated,
        presentation: presentation(), origin, galleryLimit });
    }
    if (method === 'POST' && path === '/api/bride/messages') {
      const { id, action } = await body(req);
      if (!Number.isInteger(id) || !['hide', 'show', 'delete'].includes(action)) fail(400, 'Ação inválida.');
      const changes = action === 'delete'
        ? db.prepare('DELETE FROM messages WHERE id=?').run(id).changes
        : db.prepare('UPDATE messages SET visible=? WHERE id=?').run(action === 'show' ? 1 : 0, id).changes;
      if (!changes) fail(404, 'Recado não encontrado.');
      return json(res, {});
    }
    if (method === 'POST' && path === '/api/bride/photo') {
      return json(res, { path: savePhoto(await body(req, 8_200_000)) }, 201);
    }
    if (method === 'POST' && path === '/api/bride/settings') return json(res, updateSettings(await body(req)));
    if (method === 'POST' && path === '/api/bride/gifts') {
      saveGift(await body(req));
      return json(res, {});
    }
    if (method === 'POST' && path === '/api/bride/gifts/delete') {
      const { id } = await body(req);
      if (!Number.isInteger(id) || !db.prepare('SELECT 1 FROM gifts WHERE id=?').get(id)) fail(404, 'Presente não encontrado.');
      if (db.prepare('SELECT 1 FROM orders WHERE gift=?').get(id)) fail(409, 'Este presente já recebeu pedidos. Desmarque "Exibir na lista" para ocultá-lo.');
      db.prepare('DELETE FROM gifts WHERE id=?').run(id);
      cleanPhotos();
      return json(res, {});
    }
    if (method === 'POST' && path === '/api/bride/invites/batch') {
      const rows = readBatch((await body(req, 120_000)).rows);
      const insert = db.prepare('INSERT INTO invites(code,label,capacity) VALUES(?,?,?)');
      const created = [];
      db.exec('BEGIN');
      try {
        for (const row of rows) created.push(Number(insert.run(uniqueCode(), row.label, row.capacity).lastInsertRowid));
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      return json(res, { ids: created }, 201);
    }
    if (method === 'POST' && path === '/api/bride/invites/delete') {
      const { id } = await body(req);
      const current = Number.isInteger(id) && db.prepare('SELECT * FROM invites WHERE id=?').get(id);
      if (!current) fail(404, 'Convite não encontrado.');
      if (current.name || db.prepare('SELECT 1 FROM orders WHERE invite=?').get(id)) {
        fail(409, 'Este convite já foi usado por um convidado. Desmarque "Convite ativo" para desativá-lo.');
      }
      db.prepare('DELETE FROM sessions WHERE invite=?').run(id);
      db.prepare('DELETE FROM invites WHERE id=?').run(id);
      return json(res, {});
    }
    if (method === 'POST' && path === '/api/bride/invites') {
      const data = await body(req);
      const label = field(data, 'label', 140);
      if (!label || !Number.isInteger(data.capacity) || data.capacity < 1 || data.capacity > 50) fail(400, 'Informe o nome do convite e de 1 a 50 vagas.');
      if (data.id) {
        const current = Number.isInteger(data.id) && inviteRecord(db.prepare('SELECT * FROM invites WHERE id=?').get(data.id));
        if (!current) fail(404, 'Convite não encontrado.');
        if (data.capacity < current.companions.length + 1) fail(409, 'Este convite já tem ' + (current.companions.length + 1) + ' pessoas cadastradas.');
        db.prepare('UPDATE invites SET label=?,capacity=?,active=? WHERE id=?').run(label, data.capacity, data.active === false ? 0 : 1, current.id);
        if (data.active === false) db.prepare('DELETE FROM sessions WHERE invite=?').run(current.id);
        return json(res, {});
      }
      const code = uniqueCode();
      const id = Number(db.prepare('INSERT INTO invites(code,label,capacity) VALUES(?,?,?)').run(code, label, data.capacity).lastInsertRowid);
      return json(res, { id, code }, 201);
    }
  }
  if (path.startsWith('/api/admin/')) {
    requireRole(session, 'admin');
    if (method === 'GET' && path === '/api/admin/data') {
      const bride = db.prepare("SELECT email FROM users WHERE role='bride'").get();
      const counts = db.prepare(`SELECT (SELECT COUNT(*) FROM invites WHERE sample=1) AS invites,
        (SELECT COUNT(*) FROM orders WHERE sample=1 OR provider='demo') AS orders, (SELECT COUNT(*) FROM messages WHERE sample=1) AS messages`).get();
      return json(res, { email: bride?.email || '', demo, ready: isReady(getSettings()), attribution: getConfig('attribution', defaultAttribution),
        presentation: { active: presentation(), local: demo, ...counts },
        payments: { enabled: pay.enabled, live: pay.live, simulated: pay.simulated, handle: pay.handle,
          panelHandle: getConfig('payments', {}).handle || '', envHandle: String(env.INFINITEPAY_HANDLE || '').replace(/^\$/, ''),
          hasKey: pay.hasKey, secure: pay.secure, webhook: secure ? origin + '/api/infinitepay' : '' } });
    }
    if (method === 'POST' && path === '/api/admin/presentation') {
      if (demo) fail(400, 'Na demonstração local a apresentação está sempre ligada.');
      const { active } = await body(req);
      if (active === true) { if (!presentation()) startPresentation(); }
      else if (active === false) stopPresentation();
      else fail(400, 'Ação inválida.');
      return json(res, { active: presentation() });
    }
    if (method === 'POST' && path === '/api/admin/payments') {
      const data = await body(req);
      const handle = field(data, 'handle', 61).replace(/^\$/, '');
      if (handle && !/^[a-zA-Z0-9_.-]{2,60}$/.test(handle)) fail(400, 'Informe a InfiniteTag sem o $ (letras, números, ponto, hífen ou sublinhado).');
      setConfig('payments', { handle });
      return json(res, { live: pay.live, handle: pay.handle });
    }
    if (method === 'POST' && path === '/api/admin/bride') {
      const data = await body(req);
      const email = field(data, 'email', 230).toLowerCase();
      const password = field(data, 'password', 240);
      if (!emailOk(email) || password.length < 12) fail(400, 'Informe um e-mail válido e uma senha de pelo menos 12 caracteres.');
      if (password.length > 200) fail(400, 'Use uma senha de até 200 caracteres.');
      if (db.prepare("SELECT 1 FROM users WHERE role='admin' AND email=?").get(email)) fail(409, 'Use um e-mail diferente do administrador.');
      db.prepare("INSERT INTO users VALUES('bride',?,?) ON CONFLICT(role) DO UPDATE SET email=excluded.email,secret=excluded.secret")
        .run(email, passwordHash(password));
      db.prepare("DELETE FROM sessions WHERE role='bride'").run();
      return json(res, {});
    }
    if (method === 'POST' && path === '/api/admin/attribution') {
      const data = await body(req);
      const text = field(data, 'text', 120);
      const digits = field(data, 'whatsapp', 30).replace(/\D/g, '');
      const whatsapp = digits.length === 10 || digits.length === 11 ? '55' + digits : digits;
      if (!text || (whatsapp && !/^55\d{10,11}$/.test(whatsapp))) fail(400, 'Informe a frase e um WhatsApp com DDD.');
      setConfig('attribution', { text, whatsapp });
      return json(res, {});
    }
    if (method === 'POST' && path === '/api/admin/infinitepay-test') {
      if (demo) fail(400, 'A demonstração local não se conecta à InfinitePay.');
      try { return json(res, { url: await pay.test() }); }
      catch (error) {
        if (error.status) throw error;
        console.error('Teste InfinitePay: ' + error.message);
        fail(502, paymentError(error));
      }
    }
  }
  fail(404, 'Página não encontrada.');
}

export async function handleRequest(req, res) {
  res.setHeader('Content-Security-Policy', contentSecurity);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'no-store, no-transform');
  if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    await route(req, res);
  } catch (error) {
    if (!error.status) console.error(error.message);
    if (!res.headersSent) json(res, { error: error.status ? error.message : 'Ocorreu um erro. Tente novamente.' }, error.status || 500);
    else res.end();
  }
}

export const closeDatabase = () => db.close();

if (process.argv[1] && resolve(process.argv[1]) === here('server.mjs')) {
  const server = createServer(handleRequest);
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'A porta ' + port + ' já está em uso (EADDRINUSE).' : error.message);
    process.exit(1);
  });
  server.listen(port, host, () => {
    console.log((demo ? 'Demonstração' : 'Casamento') + ' em ' + origin);
    if (!demo) console.log(pay.live ? 'InfinitePay: cobrança real habilitada (' + pay.handle + ').' : 'InfinitePay: pagamentos desativados. Configure INFINITEPAY_HANDLE e use HTTPS.');
  });
  const stop = () => {
    server.close();
    server.closeAllConnections();
    try { db.close(); } catch {}
    process.exit(0);
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
