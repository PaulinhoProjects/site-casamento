import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { once } from 'node:events';
import { openDatabase, loadPresentation, clearPresentation } from './database.mjs';
import { paymentService } from './payments.mjs';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'casamento-'));
process.env.PORT = '8788';
process.argv.push('--demo');
const { handleRequest, closeDatabase } = await import('./server.mjs');

after(() => {
  closeDatabase();
  rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});

function client(origin = 'http://127.0.0.1:8788', address = '127.0.0.1') {
  let cookie = '';
  return async (url, payload, missingOrigin = false) => {
    const req = new PassThrough();
    req.url = url;
    req.method = payload === undefined ? 'GET' : 'POST';
    req.headers = { cookie };
    if (payload !== undefined) {
      req.headers['content-type'] = 'application/json';
      if (!missingOrigin) req.headers.origin = origin;
    }
    req.socket = { remoteAddress: address };
    const res = new PassThrough();
    res.headers = {};
    res.setHeader = (key, value) => { res.headers[key.toLowerCase()] = value; };
    res.writeHead = (status, headers = {}) => {
      res.status = status;
      res.headersSent = true;
      for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
    };
    const chunks = [];
    res.on('data', chunk => chunks.push(chunk));
    const done = once(res, 'end');
    req.end(payload === undefined ? undefined : JSON.stringify(payload));
    await handleRequest(req, res);
    await done;
    if (res.headers['set-cookie']) cookie = res.headers['set-cookie'].split(';', 1)[0];
    const raw = Buffer.concat(chunks);
    const json = res.headers['content-type']?.includes('application/json');
    return { status: res.status, result: json ? JSON.parse(raw.toString('utf8')) : raw, headers: res.headers };
  };
}
const logins = {
  bride: { role: 'bride', email: 'marina@demo.test', password: 'MarinaDemo2027!' },
  admin: { role: 'admin', email: 'admin@demo.test', password: 'AdminDemo2027!' }
};
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cI2sAAAAASUVORK5CYII=';

test('Entrada, cadastro com acompanhantes, páginas e permissões', async () => {
  const guest = client();
  assert.equal((await guest('/')).status, 200);
  assert.equal((await guest('/assets/qrcode.mjs')).status, 200);
  const state = (await guest('/api/state')).result;
  assert.equal(state.couple.first, 'Marina');
  assert.equal(state.couple.cover, '/api/cover');
  assert.equal((await guest('/api/cover')).headers['content-type'], 'image/jpeg');
  assert.equal((await guest('/api/wedding')).status, 403);
  assert.equal((await client('https://example.com')('/api/invitation', { code: 'MARINA27' })).status, 403);
  assert.equal((await guest('/api/invitation', { code: 'MARINA27' }, true)).status, 403);
  assert.equal((await guest('/api/invitation', { code: 'errado' })).status, 401);
  assert.equal((await guest('/api/invitation', { code: 'marina-27' })).result.profile.capacity, 4);
  assert.equal((await guest('/api/wedding')).status, 403, 'precisa preencher o cadastro');

  const profile = { name: 'Mariana', phone: '+55 (11) 90000-0099', attendance: 'yes',
    companions: [{ name: 'Felipe', status: 'yes' }, { name: 'Lucas', status: 'no' }] };
  assert.equal((await guest('/api/profile', { ...profile, companions: [...profile.companions, { name: 'A', status: 'yes' }, { name: 'B', status: 'yes' }] })).status, 400);
  assert.equal((await guest('/api/profile', { ...profile, companions: [{ name: '', status: 'yes' }] })).status, 400);
  const saved = (await guest('/api/profile', profile)).result;
  assert.equal(saved.phone, '11900000099');
  assert.equal(saved.companions.length, 2);

  const wedding = (await guest('/api/wedding')).result;
  assert.equal(wedding.settings.gallery.length, 4);
  assert.equal(wedding.gifts.length, 7);
  assert.ok(wedding.messages.length >= 5, 'recados de exemplo aparecem no mural');
  assert.ok(wedding.gifts.every(gift => gift.category));
  assert.equal((await guest(wedding.settings.gallery[0])).status, 200);
  assert.equal((await client()(wedding.settings.gallery[0])).status, 403, 'fotos da galeria exigem convite');

  const bride = client();
  assert.equal((await bride('/api/login', logins.bride)).status, 200);
  assert.equal((await bride('/api/admin/data')).status, 403);
  const panel = (await bride('/api/bride/data')).result;
  const mariana = panel.invites.find(invite => invite.code === 'MARINA27');
  assert.deepEqual(mariana.companions.map(person => person.name), ['Felipe', 'Lucas']);
  assert.equal((await bride('/api/bride/invites', { id: mariana.id, label: mariana.label, capacity: 2, active: true })).status, 409);
  assert.equal((await bride('/api/bride/invites', { id: mariana.id, label: mariana.label, capacity: 51, active: true })).status, 400);
  await bride('/api/bride/invites', { id: mariana.id, label: mariana.label, capacity: 4, active: false });
  assert.equal((await guest('/api/wedding')).status, 403, 'convite desativado encerra a sessão');
  await bride('/api/bride/invites', { id: mariana.id, label: mariana.label, capacity: 4, active: true });
});

test('Lote de convites, exclusão protegida, categorias e limpeza de fotos', async () => {
  const bride = client();
  await bride('/api/login', logins.bride);
  const bad = await bride('/api/bride/invites/batch', { rows: 'Nome;Vagas\nAna e João;2\nFamília Silva;x' });
  assert.equal(bad.status, 400);
  assert.match(bad.result.error, /Linha 3/);
  assert.equal((await bride('/api/bride/invites/batch', { rows: 'Camila e André;1' })).status, 400, 'nome repetido');
  const batch = await bride('/api/bride/invites/batch', { rows: 'Nome;Vagas\nAna e João;2\nFamília Silva\t5\nBianca Alves' });
  assert.equal(batch.status, 201);
  assert.equal(batch.result.ids.length, 3);
  const invites = (await bride('/api/bride/data')).result.invites;
  const silva = invites.find(invite => invite.label === 'Família Silva');
  assert.equal(silva.capacity, 5);
  assert.match(silva.code, /^[A-Z2-9]{9}$/);
  assert.equal(new Set(invites.map(invite => invite.code)).size, invites.length);
  assert.equal((await bride('/api/bride/invites/delete', { id: silva.id })).status, 200);
  const used = invites.find(invite => invite.code === 'MARINA27');
  assert.equal((await bride('/api/bride/invites/delete', { id: used.id })).status, 409);

  const upload = (await bride('/api/bride/photo', { photo: png })).result.path;
  assert.equal((await bride('/api/bride/gifts', { title: 'Vaso', amount: 5000, category: 'casa nova', photo: upload })).status, 200);
  const gifts = (await bride('/api/bride/data')).result.gifts;
  const vase = gifts.find(gift => gift.title === 'Vaso');
  assert.equal(vase.category, 'Casa nova', 'reaproveita a grafia da categoria existente');
  assert.equal((await bride('/api/bride/gifts', { title: 'Sem categoria', amount: 5000 })).status, 400);
  assert.equal((await bride('/api/bride/gifts/delete', { id: vase.id })).status, 200);
  assert.equal((await bride(upload)).status, 404, 'foto sem uso é removida');

  const settings = (await bride('/api/bride/data')).result.settings;
  assert.equal((await bride('/api/bride/settings', { ...settings, date: '2027-02-31' })).status, 400);
  assert.equal((await bride('/api/bride/settings', { ...settings, gallery: Array(21).fill(settings.gallery[0]) })).status, 400);
  assert.equal((await bride('/api/bride/settings', { ...settings, storyTitle: '', message: 'Obrigado!' })).result.storyTitle, 'Nossa história');
});

test('Presente na demonstração: pedido, simulação e recebimentos', async () => {
  const guest = client();
  await guest('/api/invitation', { code: 'MARINA27' });
  const gift = (await guest('/api/wedding')).result.gifts[0];
  const id = randomUUID();
  const created = await guest('/api/orders', { id, gift: gift.id, note: 'Felicidades!' });
  assert.equal(created.result.url, '/#/checkout/' + id);
  assert.equal((await guest('/api/orders', { id, gift: gift.id + 1 })).status, 409);
  const other = client();
  await other('/api/invitation', { code: 'THIAGO27' });
  await other('/api/profile', { name: 'Beatriz', phone: '11900000077', attendance: 'yes', companions: [] });
  assert.equal((await other('/api/orders/' + id)).status, 404, 'pedido de outro convite');
  assert.equal((await guest('/api/orders/' + id)).result.status, 'awaiting');
  assert.equal((await guest('/api/orders/' + id, { method: 'boleto' })).status, 400);
  const paid = (await guest('/api/orders/' + id, { method: 'pix' })).result;
  assert.equal(paid.status, 'approved');
  assert.equal(paid.method, 'pix');
  const bride = client();
  await bride('/api/login', logins.bride);
  const order = (await bride('/api/bride/data')).result.orders.find(item => item.id === id);
  assert.equal(order.status, 'approved');
  assert.equal(order.note, 'Felicidades!');
  assert.equal(order.sender, 'Mariana');
});

test('Administração: rodapé, acesso dos noivos e limite de tentativas', async () => {
  const admin = client();
  assert.equal((await admin('/api/login', logins.admin)).status, 200);
  assert.equal((await admin('/api/admin/attribution', { text: 'Feito por Fulano', whatsapp: '(11) 90000-0000' })).status, 200);
  assert.equal((await client()('/api/state')).result.attribution.whatsapp, '5511900000000');
  assert.equal((await admin('/api/admin/attribution', { text: '', whatsapp: '1' })).status, 400);
  const bride = client();
  await bride('/api/login', logins.bride);
  assert.equal((await admin('/api/admin/bride', { email: 'admin@demo.test', password: 'SenhaNova2027!' })).status, 409);
  assert.equal((await admin('/api/admin/bride', { email: 'nova@demo.test', password: 'SenhaNova2027!' })).status, 200);
  assert.equal((await bride('/api/bride/data')).status, 403, 'troca de senha encerra sessões');

  const visitor = client(undefined, '10.0.0.9');
  for (let i = 0; i < 25; i++) assert.equal((await visitor('/api/invitation', { code: 'THIAGO27' })).status, 200, 'acertos não contam');
  for (let i = 0; i < 20; i++) assert.equal((await visitor('/api/invitation', { code: 'ERRADO' + i })).status, 401);
  assert.equal((await visitor('/api/invitation', { code: 'THIAGO27' })).status, 429);
});

test('InfinitePay: checkout, webhook não assinado conferido na API e valor divergente', async () => {
  const db = openDatabase(':memory:', false);
  const orderId = randomUUID();
  db.prepare("INSERT INTO invites(id,code,label,capacity) VALUES(1,'TESTE','Teste',1)").run();
  db.prepare("INSERT INTO orders(id,invite,gift,title,amount,sender,note,provider) VALUES(?,1,1,'Jantar',15000,'Ana','','infinitepay')").run(orderId);
  const env = { INFINITEPAY_HANDLE: '$marina-thiago', INFINITEPAY_API_KEY: 'inchk_teste' };
  const service = paymentService({ db, origin: 'https://casamento.example', demo: false, env });
  assert.equal(service.live, true);
  assert.equal(paymentService({ db, origin: 'http://127.0.0.1:8788', demo: false, env }).live, false, 'sem HTTPS não cobra');
  const calls = [];
  let check = { success: true, paid: true, amount: 15000, paid_amount: 15900, installments: 3, capture_method: 'credit_card' };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const payload = JSON.parse(options.body);
    calls.push({ url, payload, key: options.headers['X-Api-Key'] });
    if (url.endsWith('/links')) return new Response(JSON.stringify({ url: 'https://checkout.infinitepay.io/marina-thiago?lenc=abc' }));
    return new Response(JSON.stringify(check));
  };
  try {
    const { url } = await service.checkout({ id: orderId, title: 'Jantar', amount: 15000 });
    assert.equal(url, 'https://checkout.infinitepay.io/marina-thiago?lenc=abc');
    assert.equal(calls[0].payload.handle, 'marina-thiago');
    assert.equal(calls[0].payload.items[0].price, 15000);
    assert.equal(calls[0].payload.order_nsu, orderId);
    assert.equal(calls[0].payload.redirect_url, 'https://casamento.example/retorno/' + orderId);
    assert.equal(calls[0].payload.webhook_url, 'https://casamento.example/api/infinitepay');
    assert.deepEqual(calls[0].payload.options, { single_payment: true });
    assert.equal(calls[0].key, 'inchk_teste');

    assert.equal(await service.notify({ order_nsu: 'inexistente' }), 200);
    assert.equal(await service.notify(null), 400);
    check = { success: true, paid: false };
    assert.equal(await service.notify({ order_nsu: orderId, invoice_slug: 'abc', transaction_nsu: 'tx-1' }), 400, 'não pago: pede nova tentativa');
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM payments').get().c, 0);
    check = { success: true, paid: true, amount: 100, paid_amount: 100 };
    assert.equal(await service.notify({ order_nsu: orderId, invoice_slug: 'abc', transaction_nsu: 'tx-1' }), 200);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM payments').get().c, 0, 'valor divergente não é aprovado');
    check = { success: true, paid: true, amount: 15000, paid_amount: 15900, capture_method: 'credit_card' };
    assert.equal(await service.notify({ order_nsu: orderId, invoice_slug: 'abc', transaction_nsu: 'tx-1', receipt_url: 'https://comprovante.example/1' }), 200);
    const payment = db.prepare('SELECT * FROM payments').get();
    assert.equal(payment.status, 'approved');
    assert.equal(payment.amount, 15000);
    assert.equal(payment.paid, 15900);
    assert.equal(payment.method, 'credit_card');
    const last = calls.at(-1);
    assert.match(last.url, /\/payment_check$/);
    assert.deepEqual(last.payload, { handle: 'marina-thiago', order_nsu: orderId, transaction_nsu: 'tx-1', slug: 'abc' });
    assert.equal(await service.confirm(orderId), 'approved', 'usa slug e transação guardados no pedido');
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM payments').get().c, 1);

    globalThis.fetch = async () => new Response(JSON.stringify({ url: 'https://evil.example/pay' }));
    await assert.rejects(service.checkout({ id: randomUUID(), title: 'X', amount: 1000 }), /inesperado/);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test('Presentes com cota, valor livre e mural de recados', async () => {
  const guest = client();
  await guest('/api/invitation', { code: 'MARINA27' });
  const wedding = (await guest('/api/wedding')).result;
  const passeio = wedding.gifts.find(gift => gift.title === 'Passeio na lua de mel');
  assert.equal(passeio.quota, 2);
  assert.equal(passeio.taken, 1, 'um passeio já foi dado na apresentação');
  const id = randomUUID();
  await guest('/api/orders', { id, gift: passeio.id, note: '' });
  await guest('/api/orders/' + id, { method: 'credit_card' });
  const esgotado = await guest('/api/orders', { id: randomUUID(), gift: passeio.id, note: '' });
  assert.equal(esgotado.status, 409, 'cota atingida');

  const livre = wedding.gifts.find(gift => gift.kind === 'free');
  assert.equal((await guest('/api/orders', { id: randomUUID(), gift: livre.id, amount: 500 })).status, 400, 'mínimo de R$ 10');
  const livreId = randomUUID();
  assert.equal((await guest('/api/orders', { id: livreId, gift: livre.id, amount: 7350, note: 'Valor escolhido' })).status, 200);
  assert.equal((await guest('/api/orders/' + livreId)).result.amount, 7350);

  assert.equal((await guest('/api/messages', { text: '' })).status, 400);
  assert.equal((await guest('/api/messages', { text: 'Felicidades ao casal!' })).status, 201);
  const mural = (await guest('/api/wedding')).result.messages;
  const meu = mural.find(item => item.text === 'Felicidades ao casal!');
  assert.equal(meu.name, 'Mariana');
  for (let i = 0; i < 4; i++) await guest('/api/messages', { text: 'Mais um recado ' + i });
  assert.equal((await guest('/api/messages', { text: 'Recado demais' })).status, 429);

  const bride = client();
  await bride('/api/login', { role: 'bride', email: 'nova@demo.test', password: 'SenhaNova2027!' });
  if ((await bride('/api/bride/data')).status !== 200) await bride('/api/login', logins.bride);
  assert.equal((await bride('/api/bride/messages', { id: meu.id, action: 'hide' })).status, 200);
  assert.ok(!(await guest('/api/wedding')).result.messages.some(item => item.id === meu.id), 'recado oculto some do mural');
  const panel = (await bride('/api/bride/data')).result;
  assert.ok(panel.messages.some(item => item.id === meu.id && item.visible === 0), 'os noivos continuam vendo o recado oculto');
  assert.ok(panel.orders.some(order => order.phone), 'telefone disponível para agradecer pelo WhatsApp');
});

test('Retorno do checkout, prévia do link e imagem de compartilhamento', async () => {
  const visitor = client();
  const id = randomUUID();
  const back = await visitor('/retorno/' + id + '?order_nsu=' + id + '&slug=abc&transaction_nsu=tx9');
  assert.equal(back.status, 302);
  assert.equal(back.headers.location, '/?pedido=' + id + '&order_nsu=' + id + '&slug=abc&transaction_nsu=tx9');
  const page = (await visitor('/')).result.toString();
  assert.match(page, /<title>Casamento de Marina &amp; Thiago<\/title>/);
  assert.match(page, /src="\/assets\/app\.js\?v=[a-f0-9]{12}"/, 'endereço com versão para não usar cópia antiga do cache');
  assert.match(page, /href="\/assets\/style\.css\?v=[a-f0-9]{12}"/);
  assert.equal((await visitor(page.match(/\/assets\/app\.js\?v=[a-f0-9]+/)[0])).status, 200);
  assert.match(page, /og:image" content="http:\/\/127\.0\.0\.1:8788\/api\/share-image"/);
  assert.match(page, /og:description" content="20 de novembro de 2027 · Cidade Exemplo, MG"/);
  assert.equal((await visitor('/api/share-image')).headers['content-type'], 'image/jpeg');
  assert.match((await visitor('/')).headers['cache-control'], /no-transform/);
});

test('Modo apresentação: pagamento simulado, InfiniteTag do painel e limpeza só dos dados fictícios', async () => {
  const db = openDatabase(':memory:', false);
  const config = { handle: '', presentation: false };
  const service = paymentService({ db, origin: 'https://casamento.example', demo: false, env: {}, options: () => config });
  assert.equal(service.enabled, false, 'sem InfiniteTag não cobra');
  config.handle = '$marina-thiago';
  assert.equal(service.live, true, 'InfiniteTag informada no painel ativa a cobrança');
  assert.equal(service.handle, 'marina-thiago');
  config.presentation = true;
  assert.equal(service.live, false);
  assert.equal(service.simulated, true, 'na apresentação o pagamento é simulado mesmo com InfiniteTag');
  assert.equal((await service.checkout({ id: 'x', title: 'Y', amount: 100 })).url, '/#/checkout/x');

  db.prepare("INSERT INTO invites(code,label,capacity,name) VALUES('REAL1','Convidado real',2,'Maria')").run();
  loadPresentation(db);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM invites WHERE sample=1').get().c, 12);
  assert.ok(db.prepare('SELECT COUNT(*) AS c FROM payments').get().c > 0);
  clearPresentation(db);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM invites').get().c, 1, 'o convite real continua');
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM orders').get().c + db.prepare('SELECT COUNT(*) AS c FROM payments').get().c +
    db.prepare('SELECT COUNT(*) AS c FROM messages').get().c, 0);
  db.close();
});
