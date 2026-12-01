// Integração com o Checkout da InfinitePay (https://www.infinitepay.io/checkout-documentacao).
// O webhook da InfinitePay não é assinado: toda confirmação é conferida na API /payment_check antes de ser registrada.
const api = 'https://api.checkout.infinitepay.io';
const checkoutHosts = /(^|\.)infinitepay\.io$/;
const reference = value => typeof value === 'string' && /^[\w.:-]{1,160}$/.test(value);
const cleanHandle = value => String(value || '').trim().replace(/^\$/, '');

// options(): configuração atual do painel { handle, presentation }. A InfiniteTag do painel tem prioridade sobre a do .env.
export function paymentService({ db, origin, demo, env, options = () => ({}) }) {
  const key = String(env.INFINITEPAY_API_KEY || '').trim();
  const secure = origin.startsWith('https://');

  function current() {
    const config = options() || {};
    const handle = cleanHandle(config.handle) || cleanHandle(env.INFINITEPAY_HANDLE);
    const handleOk = /^[a-zA-Z0-9_.-]{2,60}$/.test(handle);
    // Na demonstração local e no modo apresentação o pagamento é simulado: nada é cobrado.
    const simulated = demo || Boolean(config.presentation);
    // Cobrança real exige a InfiniteTag e, fora do computador local, endereço HTTPS.
    const live = !simulated && handleOk && (secure || env.INFINITEPAY_LOCAL_TEST === '1');
    return { handle: handleOk ? handle : '', handleOk, simulated, live, enabled: simulated || live };
  }

  async function request(path, payload) {
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers['X-Api-Key'] = key;
    const response = await fetch(api + path, {
      method: 'POST', headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(12_000)
    });
    if (!response.ok) throw Object.assign(new Error('InfinitePay HTTP ' + response.status), { upstream: response.status });
    return response.json();
  }

  function checkoutUrl(result) {
    const value = result?.url || result?.link || result?.checkout_url;
    let url;
    try { url = new URL(value); } catch { throw new Error('A InfinitePay não devolveu o endereço do pagamento.'); }
    if (url.protocol !== 'https:' || !checkoutHosts.test(url.hostname) || url.username || url.password || url.port) {
      throw new Error('Endereço de pagamento inesperado.');
    }
    return url.href;
  }

  async function checkout(order) {
    const { simulated, live, handle } = current();
    if (simulated) return { preference: 'demo-' + order.id, url: '/#/checkout/' + order.id };
    if (!live) throw Object.assign(new Error('Os pagamentos ainda não foram ativados.'), { status: 503 });
    const payload = {
      handle,
      order_nsu: order.id,
      items: [{ quantity: 1, price: order.amount, description: order.title.slice(0, 100) }],
      // Endereço de retorno próprio: a InfinitePay acrescenta os dados do pagamento como parâmetros.
      redirect_url: origin + '/retorno/' + order.id
    };
    if (secure) payload.webhook_url = origin + '/api/infinitepay';
    if (key) payload.options = { single_payment: true };
    const url = checkoutUrl(await request('/links', payload));
    return { preference: 'infinitepay', url };
  }

  const save = db.prepare(`
    INSERT INTO payments (id, order_id, status, amount, updated, net, method, paid, receipt) VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status, updated=excluded.updated, method=excluded.method,
      paid=excluded.paid, receipt=COALESCE(excluded.receipt, payments.receipt)
    WHERE payments.order_id=excluded.order_id
  `);
  const findOrder = db.prepare('SELECT * FROM orders WHERE id=?');
  const remember = db.prepare('UPDATE orders SET slug=?, transaction_nsu=? WHERE id=?');
  const checking = new Map();

  // Confere na InfinitePay se o pagamento daquele pedido foi feito e se o valor confere.
  async function confirm(orderId, { transaction_nsu, slug, receipt_url } = {}) {
    const { live, handle } = current();
    if (!live) return 'disabled';
    const order = findOrder.get(orderId);
    if (!order) return 'unknown';
    transaction_nsu ||= order.transaction_nsu;
    slug ||= order.slug;
    if (!reference(transaction_nsu) || !reference(slug)) return 'awaiting';
    remember.run(slug, transaction_nsu, order.id);
    const id = 'ip-' + transaction_nsu;
    if (checking.has(id)) return checking.get(id);
    const running = (async () => {
      const result = await request('/payment_check', { handle, order_nsu: order.id, transaction_nsu, slug });
      if (result?.success !== true || result.paid !== true) return 'awaiting';
      // amount é o valor da cobrança; paid_amount pode ser maior quando o convidado parcela com juros.
      if (result.amount !== order.amount) {
        console.error('InfinitePay: valor divergente no pedido ' + order.id);
        return 'mismatch';
      }
      const receipt = typeof receipt_url === 'string' && /^https:\/\//.test(receipt_url) ? receipt_url.slice(0, 500) : null;
      save.run(id, order.id, 'approved', order.amount, new Date().toISOString(), null,
        typeof result.capture_method === 'string' ? result.capture_method : null,
        Number.isInteger(result.paid_amount) ? result.paid_amount : order.amount, receipt);
      return 'approved';
    })().finally(() => checking.delete(id));
    checking.set(id, running);
    return running;
  }

  // Webhook: a InfinitePay envia order_nsu, invoice_slug e transaction_nsu. Respondemos 200 só depois de conferir.
  async function notify(body) {
    if (!current().live) return 404;
    if (!body || typeof body !== 'object' || !reference(body.order_nsu)) return 400;
    if (!findOrder.get(body.order_nsu)) return 200;
    const status = await confirm(body.order_nsu, { transaction_nsu: body.transaction_nsu, slug: body.invoice_slug, receipt_url: body.receipt_url });
    return status === 'approved' || status === 'mismatch' ? 200 : 400;
  }

  // Gera um link real de R$ 1,00 para o administrador validar a conta (não cobra nada se não for pago).
  async function test() {
    const { handleOk, handle } = current();
    if (!handleOk) throw Object.assign(new Error('Informe a InfiniteTag da conta que vai receber.'), { status: 503 });
    const payload = { handle, order_nsu: 'teste-' + Date.now(), items: [{ quantity: 1, price: 100, description: 'Teste de integração do site de casamento' }] };
    if (key) payload.options = { single_payment: true };
    return checkoutUrl(await request('/links', payload));
  }

  function simulate(order, method) {
    if (!current().simulated) return;
    save.run('demo-' + order.id, order.id, 'approved', order.amount, new Date().toISOString(), order.amount, method, order.amount, null);
  }

  return {
    get enabled() { return current().enabled; },
    get live() { return current().live; },
    get simulated() { return current().simulated; },
    get handle() { return current().handle; },
    hasKey: Boolean(key), secure, checkout, confirm, notify, test, simulate
  };
}

export function paymentError(error) {
  if (error.status === 503) return error.message;
  const dns = ['ENOTFOUND', 'EAI_AGAIN'].includes(error.cause?.code);
  if (dns) return 'O servidor não conseguiu acessar a InfinitePay. Confira a conexão com a internet.';
  if (error.upstream === 401 || error.upstream === 403) return 'A InfinitePay recusou a autenticação. Confira se o Checkout está habilitado e se a chave pertence à InfiniteTag configurada.';
  if (error.upstream) return 'A InfinitePay recusou a solicitação (HTTP ' + error.upstream + ').';
  return 'O pagamento está indisponível no momento. Tente novamente em instantes.';
}
