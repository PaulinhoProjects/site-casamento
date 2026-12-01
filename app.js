import { QrCode, Ecc } from './qrcode.mjs';

/* =====================================================================
   Site de casamento — interface (convidados, noivos e administração)
   ===================================================================== */

const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const s = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));
const money = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const dateLabel = (value, weekday = false) => value ? new Intl.DateTimeFormat('pt-BR', {
  ...(weekday ? { weekday: 'long' } : {}), day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
}).format(new Date(value + 'T12:00:00Z')) : '';
const monthLabel = value => value ? new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(value + 'T12:00:00Z')) : '';
const timeLabel = value => value ? value.replace(':', 'h') : '';
const toDate = value => new Date(value.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? '' : 'Z'));
const dateTime = value => value ? new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
}).format(toDate(value)) : '';
function timeAgo(value) {
  if (!value) return '';
  const minutes = Math.round((Date.now() - toDate(value).getTime()) / 60000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return 'há ' + minutes + ' min';
  const hours = Math.round(minutes / 60);
  if (hours < 24) return 'há ' + hours + (hours === 1 ? ' hora' : ' horas');
  const days = Math.round(hours / 24);
  if (days < 30) return 'há ' + days + (days === 1 ? ' dia' : ' dias');
  return dateTime(value).slice(0, 10);
}
const phoneLabel = value => {
  const digits = String(value || '');
  if (digits.length === 11) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 7) + '-' + digits.slice(7);
  if (digits.length === 10) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 6) + '-' + digits.slice(6);
  return digits;
};
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
const firstName = name => String(name || '').trim().split(/\s+/)[0];
const answerLabels = { yes: 'Confirmado', no: 'Não vai', later: 'Pendente' };
const paymentMethods = { pix: 'Pix', credit_card: 'Cartão' };
const rsvpOptions = [['later', 'Respondo depois'], ['yes', 'Estarei presente'], ['no', 'Não poderei ir']];
const routes = { inicio: 'Início', historia: 'Nossa história', galeria: 'Galeria', presentes: 'Presentes', recados: 'Recados' };
const restricted = { 'painel-dos-noivos': 'bride', 'painel-da-noiva': 'bride', 'gestao-admin': 'admin', admin: 'admin' };
const quickAmounts = [5000, 10000, 20000, 50000];
const whatsappLink = (phone, text) => 'https://wa.me/' + (phone ? '55' + phone : '') + '?text=' + encodeURIComponent(text);

/* ---------- Ícones (traço fino, herdam a cor do texto) ---------- */
const iconPaths = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  gift: 'M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
  wallet: 'M21 12V7H5a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h16v-5M18 12a2 2 0 0 0 0 4h4v-4z',
  message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M18 6 6 18M6 6l12 12',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  pin: 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  dress: 'M9 3h6l-1 4 4 14H6l4-14zM10 7h4',
  whatsapp: 'M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z',
  copy: 'M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v3M14 20h7',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  check: 'M20 6 9 17l-5-5',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  down: 'M6 9l6 6 6-6',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  sparkle: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  card: 'M2 7h20v12H2zM2 11h20',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15',
  eyeOff: 'M3 3l18 18M10.6 5.1A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a18.6 18.6 0 0 1-3.2 4.1M6.6 6.6A18.4 18.4 0 0 0 1 12s4 7 11 7a10.7 10.7 0 0 0 5.4-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'
};
const icon = (name, extra = '') => '<svg class="icon ' + extra + '" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' + iconPaths[name] + '"/></svg>';

/* ---------- Estado ---------- */
let state;
let data;
let mode = 'home';
let tab = 'home';
let editing = null;
let inviteTool = '';
let giftTool = false;
let inviteSearch = '';
let inviteFilter = 'all';
let batchDraft = '';
let companionDraft = [];
let giftFilters = { search: '', category: '', price: '', order: 'default' };
let checkoutReturn = null;
let previewing = false;
let lightboxIndex = 0;
let orderPoll;
let messageTimeout;
const selectedInvites = new Set();
let printAddress = location.origin + '/';

const route = () => location.hash.startsWith('#/') ? decodeURIComponent(location.hash.slice(2).split('?')[0]) || 'inicio' : 'inicio';
const go = path => { if (location.hash !== '#/' + path) location.hash = '/' + path; };

async function api(path, payload) {
  let response;
  try {
    response = await fetch('/api' + path, payload === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
  } catch {
    throw new Error('Sem conexão com o servidor. Verifique sua internet e tente novamente.');
  }
  let result = {};
  try { result = await response.json(); } catch {}
  if (!response.ok) throw Object.assign(new Error(result.error || 'Ocorreu um erro. Tente novamente.'), { status: response.status });
  return result;
}

function announce(text, error = false) {
  clearTimeout(messageTimeout);
  notice.className = error ? 'visible error' : 'visible';
  notice.innerHTML = icon(error ? 'info' : 'check') + '<span>' + s(text) + '</span>';
  messageTimeout = setTimeout(() => { notice.className = ''; }, error ? 7000 : 4200);
}

function applyAccent(color) {
  if (/^#[0-9a-f]{6}$/i.test(color || '')) document.documentElement.style.setProperty('--accent', color);
}

const coupleName = (joiner = ' & ') => [state.couple.first, state.couple.second].filter(Boolean).join(joiner);
const photo = (url, alt = '', extra = '') => url ? '<img src="' + s(url) + '" alt="' + s(alt) + '" ' + extra + '>' : '';
const demoMark = () => state.demo ? '<span class="demo-mark">' + icon('sparkle') + 'Demonstração</span>' : '';

function monogram(first = state.couple.first, second = state.couple.second) {
  return '<span class="monogram" aria-hidden="true">' + s((first || 'N')[0]) + '<i>&amp;</i>' + s((second || 'N')[0]) + '</span>';
}

function signature() {
  const { text, whatsapp } = state.attribution || {};
  if (!text && !whatsapp) return '';
  const message = encodeURIComponent('Olá! Vi o site de casamento' + (coupleName() ? ' de ' + coupleName() : '') + ' e gostaria de saber como ter um assim.');
  return '<div class="signature"><span>' + s(text) + '</span>' +
    (/^55\d{10,11}$/.test(whatsapp || '') ? '<a href="https://wa.me/' + whatsapp + '?text=' + message +
      '" target="_blank" rel="noopener noreferrer">Quer um site assim? <strong>Fale no WhatsApp</strong></a>' : '') + '</div>';
}

/* ---------- Campos de formulário ---------- */
function input(name, label, value = '', type = 'text', attrs = '', hint = '') {
  return '<label class="field"><span class="label">' + s(label) + '</span><input type="' + type + '" name="' + name + '" value="' + s(value) + '" ' + attrs + '>' +
    (hint ? '<small class="hint">' + hint + '</small>' : '') + '</label>';
}
function textarea(name, label, value, attrs = '', hint = '') {
  return '<label class="field"><span class="label">' + s(label) + '</span><textarea name="' + name + '" ' + attrs + '>' + s(value) + '</textarea>' +
    (hint ? '<small class="hint">' + hint + '</small>' : '') + '</label>';
}
function select(name, label, options, value, hint = '') {
  return '<label class="field"><span class="label">' + s(label) + '</span><span class="select"><select name="' + name + '">' +
    options.map(([key, title]) => '<option value="' + s(key) + '"' + (String(value) === String(key) ? ' selected' : '') + '>' + s(title) + '</option>').join('') +
    '</select>' + icon('down') + '</span>' + (hint ? '<small class="hint">' + hint + '</small>' : '') + '</label>';
}
function fileField(name, label, value = '', multiple = false, hint = '') {
  return '<div class="field"><span class="label">' + label + '</span>' +
    (value ? '<div class="image-preview">' + photo(value, 'Foto atual') +
      '<label class="check"><input type="checkbox" name="remove_' + name + '"> Remover foto atual</label></div>' : '') +
    '<label class="upload">' + icon('upload') + '<span>' + (multiple ? 'Escolher fotos' : value ? 'Trocar foto' : 'Escolher foto') + '</span>' +
    '<input type="file" name="' + name + '" accept="image/*"' + (multiple ? ' multiple' : '') + '></label>' +
    (hint ? '<small class="hint">' + hint + '</small>' : '') + '</div>';
}
const help = (title, items) => '<details class="help"><summary>' + icon('info') + s(title) + icon('down', 'chev') + '</summary><ul>' +
  items.map(item => '<li>' + item + '</li>').join('') + '</ul></details>';

/* =====================================================================
   Entrada (código do convite, login e cadastro)
   ===================================================================== */

function gateShell(content, kind = 'invite') {
  const cover = state.couple.cover;
  app.innerHTML = '<div class="gate gate-' + kind + (cover ? ' has-cover' : '') + '">' +
    (cover ? '<img class="gate-bg" src="' + s(cover) + '" alt="" fetchpriority="high">' : '') + '<div class="gate-shade"></div>' +
    '<header class="gate-top"><a href="#/inicio" class="gate-brand">' + monogram() + '</a>' + demoMark() + '</header>' +
    '<main class="gate-main"><section class="gate-card">' + content + '</section></main>' +
    '<footer class="gate-foot">' + signature() + '</footer></div>';
}

function renderGate(code = '') {
  document.title = coupleName() ? 'Convite · ' + coupleName() : 'Convite de casamento';
  const { first, second, date } = state.couple;
  gateShell('<p class="kicker">Convite de casamento</p>' +
    (first && second ? '<h1 class="gate-names">' + s(first) + ' <i>&amp;</i> ' + s(second) + '</h1>' : '<h1 class="gate-names">Seu convite</h1>') +
    (date ? '<p class="gate-date">' + s(dateLabel(date)) + '</p>' : '') +
    '<div class="ornament" aria-hidden="true"><span></span>' + icon('heart') + '<span></span></div>' +
    '<p class="gate-text">Digite o código que veio no seu convite para ver todos os detalhes do grande dia.</p>' +
    '<form id="invite" class="stack">' +
    '<label class="field"><span class="label">Código do convite</span><input id="code" class="code-input" name="code" value="' + s(code) +
    '" placeholder="EX.: ABC12XYZ" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>' +
    '<button class="btn btn-primary btn-block">Abrir meu convite</button>' +
    (state.demo ? '<p class="demo-hint">Para testar, use <button class="link" type="button" data-action="demo-code">MARINA27</button></p>' : '') +
    '</form>');
}

function renderLogin(area) {
  const admin = area === 'admin';
  document.title = (admin ? 'Administração' : 'Painel dos noivos') + ' · ' + (coupleName() || 'Casamento');
  gateShell('<p class="kicker">' + (admin ? 'Acesso restrito' : 'Área dos noivos') + '</p>' +
    '<h1 class="gate-title">' + (admin ? 'Administração' : 'Painel dos noivos') + '</h1>' +
    '<p class="gate-text">' + (admin ? 'Configure pagamentos, acesso dos noivos e o modo apresentação.' :
      'Personalize o site, envie os convites, acompanhe as presenças e os presentes.') + '</p>' +
    '<form id="login" data-role="' + (admin ? 'admin' : 'bride') + '" class="stack">' +
    input('email', 'E-mail', '', 'email', 'autocomplete="username" required') +
    input('password', 'Senha', '', 'password', 'autocomplete="current-password" required') +
    '<button class="btn btn-primary btn-block">Entrar</button>' +
    '<a class="link center" href="#/inicio">Voltar ao convite</a>' +
    (state.demo ? '<p class="demo-hint">Demonstração: <b>' + (admin ? 'admin@demo.test' : 'marina@demo.test') + '</b> · <b>' +
      (admin ? 'AdminDemo2027!' : 'MarinaDemo2027!') + '</b></p>' : '') + '</form>', 'login');
}

function companionFields() {
  const room = state.profile.capacity - 1;
  if (room < 1) return '<div id="companions"></div>';
  return '<div id="companions" class="companions">' + companionDraft.map((person, index) =>
    '<fieldset class="companion"><legend>' + icon('users') + 'Pessoa ' + (index + 2) + '</legend>' +
    input('companion_name', 'Nome', person.name, 'text', 'required maxlength="110"') +
    select('companion_status', 'Presença', rsvpOptions, person.status) +
    '<button type="button" class="link danger" data-action="remove-companion" data-id="' + index + '">Remover</button></fieldset>').join('') +
    (companionDraft.length < room ? '<button type="button" class="btn btn-soft btn-block" data-action="add-companion">' + icon('plus') +
      'Adicionar acompanhante <small>(' + (room - companionDraft.length) + (room - companionDraft.length === 1 ? ' vaga' : ' vagas') + ')</small></button>' : '') + '</div>';
}

function readCompanions(form) {
  const values = new FormData(form);
  const statuses = values.getAll('companion_status');
  return values.getAll('companion_name').map((name, index) => ({ name: String(name).trim(), status: statuses[index] }));
}

function renderProfile() {
  const profile = state.profile;
  const repeat = Boolean(profile.name);
  companionDraft = (profile.companions || []).map(person => ({ ...person }));
  document.title = 'Sua presença · ' + (coupleName() || 'Casamento');
  gateShell('<p class="kicker">' + (repeat ? 'Confirmação de presença' : 'Bem-vindo ao convite') + '</p>' +
    '<h1 class="gate-title">' + (repeat ? 'Sua presença' : 'Que bom ter você aqui') + '</h1>' +
    '<p class="gate-text">Este convite é para <strong>' + profile.capacity + (profile.capacity === 1 ? ' pessoa' : ' pessoas') +
    '</strong>. Se ainda não sabe, pode responder depois.</p>' +
    '<form id="profile" class="stack">' +
    input('name', 'Seu nome', profile.name, 'text', 'required maxlength="110" autocomplete="name"') +
    input('phone', 'WhatsApp com DDD', phoneLabel(profile.phone), 'tel', 'required maxlength="22" autocomplete="tel" inputmode="tel" placeholder="(35) 99999-9999"',
      'Só os noivos veem. Usado para avisos sobre o casamento.') +
    select('attendance', 'Você vai?', rsvpOptions, profile.attendance) +
    companionFields() +
    '<button class="btn btn-primary btn-block">' + (repeat ? 'Salvar resposta' : 'Continuar para o convite') + icon('right') + '</button>' +
    (repeat ? '<button class="link center" type="button" data-action="home">Voltar ao site</button>' :
      (state.demo ? '<p class="demo-hint"><button class="link" type="button" data-action="demo-profile">Preencher com dados de teste</button></p>' : '') +
      '<button class="link center" type="button" data-action="logout">Não sou eu · sair</button>') +
    '</form>', 'profile');
}

/* =====================================================================
   Site do convidado
   ===================================================================== */

function eventDate(w) {
  if (!w.date) return null;
  const [year, month, day] = w.date.split('-').map(Number);
  const [hour, minute] = (w.time || '12:00').split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

function countdownParts(target) {
  const diff = Math.max(0, target - Date.now());
  return { dias: Math.floor(diff / 86_400_000), horas: Math.floor(diff / 3_600_000) % 24, min: Math.floor(diff / 60_000) % 60, seg: Math.floor(diff / 1000) % 60 };
}

function countdown(w) {
  const target = eventDate(w);
  if (!target) return '';
  if (target < Date.now() - 86_400_000) return '<p class="hero-after">Obrigado por celebrar com a gente! ♥</p>';
  const parts = countdownParts(target);
  return '<div class="countdown" data-countdown="' + target.getTime() + '">' + Object.entries(parts).map(([key, value]) =>
    '<div><strong data-unit="' + key + '">' + String(value).padStart(key === 'dias' ? 1 : 2, '0') + '</strong><span>' + key + '</span></div>').join('') + '</div>';
}

// Atualiza a contagem regressiva a cada segundo, sem redesenhar a página.
setInterval(() => {
  const box = document.querySelector('[data-countdown]');
  if (!box) return;
  const parts = countdownParts(Number(box.dataset.countdown));
  for (const [key, value] of Object.entries(parts)) {
    const cell = box.querySelector('[data-unit="' + key + '"]');
    if (cell) cell.textContent = String(value).padStart(key === 'dias' ? 1 : 2, '0');
  }
}, 1000);

function calendarInfo(w) {
  if (!w.date) return null;
  const compact = w.date.replaceAll('-', '');
  const title = 'Casamento de ' + w.first + ' & ' + w.second;
  const place = [w.venue, w.address, w.city].filter(Boolean).join(', ');
  const nextDay = days => {
    const value = new Date(w.date + 'T12:00:00Z');
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10).replaceAll('-', '');
  };
  let start, end;
  const allDay = !w.time;
  if (allDay) {
    start = compact;
    end = nextDay(1);
  } else {
    const [hour, minute] = w.time.split(':').map(Number);
    const finish = hour + 6;
    start = compact + 'T' + w.time.replace(':', '') + '00';
    end = nextDay(finish >= 24 ? 1 : 0) + 'T' + String(finish % 24).padStart(2, '0') + String(minute).padStart(2, '0') + '00';
  }
  const google = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: title, dates: start + '/' + end, location: place, ctz: 'America/Sao_Paulo'
  });
  return { title, place, start, end, allDay, google };
}

function saveFile(name, type, content) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function downloadIcs(w) {
  const info = calendarInfo(w);
  if (!info) return;
  const text = value => String(value).replace(/[\\;,]/g, match => '\\' + match).replace(/\r?\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const when = info.allDay
    ? ['DTSTART;VALUE=DATE:' + info.start, 'DTEND;VALUE=DATE:' + info.end]
    : ['DTSTART;TZID=America/Sao_Paulo:' + info.start, 'DTEND;TZID=America/Sao_Paulo:' + info.end];
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Convite de casamento//PT-BR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    'UID:' + info.start + '-casamento@convite', 'DTSTAMP:' + stamp, ...when, 'SUMMARY:' + text(info.title),
    info.place ? 'LOCATION:' + text(info.place) : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  saveFile('casamento.ics', 'text/calendar;charset=utf-8', ics);
}

const soldOut = gift => gift.quota > 0 && gift.taken >= gift.quota;
const giftPrice = gift => gift.kind === 'free' ? 'Valor livre' : money(gift.amount);
function giftBadge(gift) {
  if (soldOut(gift)) return '<span class="badge badge-done">' + icon('heart') + 'Presenteado</span>';
  if (gift.quota > 1) return '<span class="badge">' + (gift.quota - gift.taken) + ' de ' + gift.quota + ' disponíveis</span>';
  if (gift.kind === 'free') return '<span class="badge badge-accent">Você escolhe o valor</span>';
  return '';
}

function filteredGifts() {
  const { search, category, price, order } = giftFilters;
  const query = normalize(search.trim());
  const found = data.gifts.filter(gift => normalize([gift.title, gift.description, gift.category].join(' ')).includes(query) &&
    (!category || gift.category === category) &&
    (!price || (price === '150' ? gift.amount <= 15000 : price === '300' ? gift.amount > 15000 && gift.amount <= 30000 : gift.amount > 30000)));
  if (order !== 'default') found.sort((a, b) => order === 'low' ? a.amount - b.amount : b.amount - a.amount);
  return found.sort((a, b) => Number(soldOut(a)) - Number(soldOut(b)));
}

function giftCard(gift, index = 0) {
  return '<article class="gift-card' + (soldOut(gift) ? ' is-done' : '') + '">' +
    '<button class="gift-media tone-' + (index % 3) + '" data-action="gift" data-id="' + gift.id + '" aria-label="Ver ' + s(gift.title) + '">' +
    (gift.photo ? photo(gift.photo, '', 'loading="lazy"') : '<span class="gift-placeholder">' + icon('gift') + '</span>') + giftBadge(gift) + '</button>' +
    '<div class="gift-body"><p class="gift-cat">' + s(gift.category || 'Presentes') + '</p><h3>' + s(gift.title) + '</h3>' +
    (gift.description ? '<p class="gift-desc">' + s(gift.description) + '</p>' : '') +
    '<div class="gift-foot"><strong class="price">' + giftPrice(gift) + '</strong>' +
    '<button class="btn ' + (soldOut(gift) ? 'btn-ghost' : 'btn-primary') + ' btn-sm" data-action="gift" data-id="' + gift.id + '">' +
    (soldOut(gift) ? 'Ver' : 'Presentear') + '</button></div></div></article>';
}

function giftCards() {
  const found = filteredGifts();
  return (found.length ? '<div class="gift-grid">' + found.map(giftCard).join('') + '</div>' :
    '<div class="empty-state">' + icon('gift') + '<p>' + (data.gifts.length ? 'Nenhum presente encontrado com esses filtros.' : 'A lista de presentes está sendo preparada.') + '</p>' +
    (data.gifts.length ? '<button class="btn btn-ghost btn-sm" data-action="clear-gift-filters">Limpar filtros</button>' : '') + '</div>');
}

function giftCategories(gifts) {
  const categories = new Map();
  for (const { category } of gifts) if (category) categories.set(normalize(category), category);
  return [...categories.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function pageHead(kicker, title, text = '') {
  return '<header class="page-head reveal"><p class="kicker">' + s(kicker) + '</p><h1>' + s(title) + '</h1>' +
    '<div class="ornament" aria-hidden="true"><span></span>' + icon('heart') + '<span></span></div>' + (text ? '<p>' + text + '</p>' : '') + '</header>';
}

function giftStore() {
  const categories = giftCategories(data.gifts);
  if (giftFilters.category && !categories.includes(giftFilters.category)) giftFilters.category = '';
  return '<section class="container page">' +
    pageHead('Lista de presentes', 'Presenteie os noivos', 'Os presentes são simbólicos: ao escolher um item, você envia uma contribuição em dinheiro para o casal começar a nova vida.') +
    (data.paymentEnabled ? '' : '<p class="alert">' + icon('info') + 'Os pagamentos ainda serão liberados pelo casal. Você já pode conhecer a lista.</p>') +
    '<div class="toolbar store-filters">' +
    '<label class="search">' + icon('search') + '<input type="search" name="search" value="' + s(giftFilters.search) + '" placeholder="Buscar presente" autocomplete="off" aria-label="Buscar presente"></label>' +
    '<span class="select select-inline">' + '<select name="order" aria-label="Ordenar">' +
      [['default', 'Ordem da lista'], ['low', 'Menor valor'], ['high', 'Maior valor']].map(([key, label]) =>
        '<option value="' + key + '"' + (giftFilters.order === key ? ' selected' : '') + '>' + label + '</option>').join('') + '</select>' + icon('down') + '</span>' +
    '<span class="select select-inline"><select name="price" aria-label="Faixa de valor">' +
      [['', 'Qualquer valor'], ['150', 'Até R$ 150'], ['300', 'R$ 150 a R$ 300'], ['more', 'Acima de R$ 300']].map(([key, label]) =>
        '<option value="' + key + '"' + (giftFilters.price === key ? ' selected' : '') + '>' + label + '</option>').join('') + '</select>' + icon('down') + '</span>' +
    '</div>' +
    (categories.length > 1 ? '<div class="pills" role="group" aria-label="Categorias">' + [['', 'Todos'], ...categories.map(value => [value, value])].map(([value, label]) =>
      '<button type="button" class="pill' + (giftFilters.category === value ? ' active' : '') + '" data-action="gift-category" data-value="' + s(value) + '">' + s(label) + '</button>').join('') + '</div>' : '') +
    '<div id="gift-results">' + giftCards() + '</div></section>';
}

function siteShell(content, current) {
  const w = data.settings;
  const nav = Object.entries(routes).map(([key, label]) => '<a href="#/' + key + '"' + (current === key ? ' aria-current="page"' : '') + '>' +
    (key === 'historia' ? s(w.storyTitle || label) : label) + '</a>').join('');
  const banner = previewing ? '<div class="preview-bar">' + icon('eye') + '<span>Pré-visualização: é assim que os convidados veem o site.</span>' +
    '<button class="btn btn-light btn-sm" data-action="exit-preview">Voltar ao painel</button></div>' : '';
  app.innerHTML = banner + '<div class="site">' +
    '<header class="site-header" id="site-header"><div class="container header-row">' +
    '<a class="brand" href="#/inicio">' + monogram(w.first, w.second) + '<span class="brand-names">' + s(w.first) + ' <i>&amp;</i> ' + s(w.second) + '</span></a>' +
    '<nav class="site-nav" aria-label="Páginas do casamento">' + nav +
      '<button type="button" class="nav-extra" data-action="profile">' + icon('check') + 'Minha presença</button>' +
      (previewing ? '' : '<button type="button" class="nav-extra" data-action="logout">' + icon('logout') + 'Sair</button>') + '</nav>' +
    '<div class="header-actions"><button type="button" class="btn btn-primary btn-sm hide-mobile" data-action="profile">Minha presença</button>' +
      (previewing ? '' : '<button type="button" class="icon-btn hide-mobile" data-action="logout" aria-label="Sair" title="Sair">' + icon('logout') + '</button>') +
      '<button type="button" class="icon-btn show-mobile" data-action="menu" aria-label="Abrir menu" aria-expanded="false">' + icon('menu') + '</button></div>' +
    '</div></header>' +
    '<main>' + content + '</main>' +
    '<footer class="site-footer"><div class="container">' + monogram(w.first, w.second) +
    '<p class="footer-names">' + s(w.first) + ' <i>&amp;</i> ' + s(w.second) + '</p>' +
    (w.date ? '<p class="footer-date">' + s(dateLabel(w.date)) + (w.city ? ' · ' + s(w.city) : '') + '</p>' : '') +
    '<nav class="footer-nav">' + nav + '</nav>' + signature() + '</div></footer>' +
    '</div><dialog id="gift-dialog"></dialog>';
}

function rsvpCard() {
  const profile = state.profile;
  const people = [{ name: profile.name, status: profile.attendance }, ...(profile.companions || [])];
  const pending = people.some(person => person.status === 'later');
  return '<section class="container section reveal" id="presenca"><div class="rsvp-card">' +
    '<div class="rsvp-text"><p class="kicker">Confirmação</p><h2>' + (pending ? 'Você vem?' : 'Obrigado por responder!') + '</h2>' +
    '<p>' + (pending ? 'Ajude os noivos a organizar tudo com carinho: confirme sua presença assim que puder.' :
      'Sua resposta está registrada. Se algo mudar, é só atualizar.') + '</p>' +
    '<button type="button" class="btn ' + (pending ? 'btn-primary' : 'btn-ghost') + '" data-action="profile">' + (pending ? 'Confirmar presença' : 'Alterar resposta') + '</button></div>' +
    '<ul class="rsvp-people">' + people.map(person => '<li><span class="avatar">' + s(initials(person.name)) + '</span><span>' + s(person.name) +
      '</span><span class="status status-' + s(person.status) + '">' + s(answerLabels[person.status]) + '</span></li>').join('') + '</ul></div></section>';
}

function renderWedding() {
  const w = data.settings;
  applyAccent(w.accent);
  const name = [w.first, w.second].filter(Boolean).join(' & ');
  const current = Object.hasOwn(routes, route()) ? route() : 'inicio';
  const calendar = calendarInfo(w);
  const hero = '<section class="hero' + (w.cover ? ' has-cover' : '') + '">' +
    (w.cover ? photo(w.cover, name, 'class="hero-bg" fetchpriority="high"') : '') + '<div class="hero-shade"></div>' +
    '<div class="hero-content container">' +
    '<p class="hero-kicker">' + (w.intro ? s(w.intro) : 'Vamos nos casar') + '</p>' +
    '<h1 class="hero-names"><span>' + s(w.first) + '</span><i>&amp;</i><span>' + s(w.second) + '</span></h1>' +
    (w.date ? '<p class="hero-date">' + s(dateLabel(w.date, true)) + (w.city ? '<span>' + s(w.city) + '</span>' : '') + '</p>' : '') +
    countdown(w) +
    '<div class="hero-cta"><button class="btn btn-light" data-action="profile">' + icon('check') + 'Confirmar presença</button>' +
    '<a class="btn btn-outline-light" href="#/presentes">' + icon('gift') + 'Lista de presentes</a></div></div>' +
    '<a class="hero-scroll" href="#detalhes" aria-label="Ver detalhes">' + icon('down') + '</a></section>';

  const infoCards = [
    w.date || w.time ? '<article class="info-card">' + icon('calendar', 'info-icon') + '<h3>Quando</h3><p class="big">' + s(dateLabel(w.date, true)) + '</p>' +
      (w.time ? '<p>' + s(timeLabel(w.time)) + '</p>' : '') +
      (calendar ? '<div class="card-actions"><a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="' + s(calendar.google) + '">Google Agenda</a>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="ics">Outra agenda</button></div>' : '') + '</article>' : '',
    w.venue || w.address || w.city ? '<article class="info-card">' + icon('pin', 'info-icon') + '<h3>Onde</h3>' +
      (w.venue ? '<p class="big">' + s(w.venue) + '</p>' : '') + (w.address ? '<p>' + s(w.address) + '</p>' : '') + (w.city ? '<p class="muted">' + s(w.city) + '</p>' : '') +
      (/^https:\/\/\S+$/i.test(w.map || '') ? '<div class="card-actions"><a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="' + s(w.map) + '">' + icon('pin') + 'Abrir no mapa</a></div>' : '') + '</article>' : '',
    w.dress ? '<article class="info-card">' + icon('dress', 'info-icon') + '<h3>Traje</h3><p class="big">' + s(w.dress) + '</p></article>' : ''
  ].filter(Boolean);
  const details = infoCards.length ? '<section class="container section reveal" id="detalhes">' +
    '<header class="section-head"><p class="kicker">O grande dia</p><h2>Quando e onde</h2></header>' +
    '<div class="info-grid cols-' + infoCards.length + '">' + infoCards.join('') + '</div></section>' : '';

  const schedule = String(w.schedule || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [time, ...rest] = line.split('|');
    return rest.length ? { time: time.trim(), text: rest.join('|').trim() } : { time: '', text: line };
  });
  const program = schedule.length ? '<section class="section band reveal"><div class="container narrow">' +
    '<header class="section-head"><p class="kicker">Programação</p><h2>Como vai ser o dia</h2></header>' +
    '<ol class="timeline">' + schedule.map(item => '<li><time>' + s(item.time ? timeLabel(item.time) : '•') + '</time><span>' + s(item.text) + '</span></li>').join('') +
    '</ol></div></section>' : '';
  const tips = w.tips ? '<section class="container section reveal"><div class="note-card">' + icon('info', 'info-icon') +
    '<div><h3>Informações úteis</h3><p>' + s(w.tips) + '</p></div></div></section>' : '';
  const featured = data.gifts.filter(gift => !soldOut(gift)).slice(0, 3);
  const giftTeaser = featured.length ? '<section class="container section reveal"><header class="section-head"><p class="kicker">Lista de presentes</p>' +
    '<h2>Um carinho para os noivos</h2></header><div class="gift-grid">' + featured.map(giftCard).join('') + '</div>' +
    '<div class="center-actions"><a class="btn btn-ghost" href="#/presentes">Ver todos os presentes' + icon('right') + '</a></div></section>' : '';
  const wallTeaser = '<section class="section band reveal"><div class="container"><header class="section-head"><p class="kicker">Mural de recados</p><h2>Palavras de carinho</h2></header>' +
    (data.messages.length ? '<div class="message-wall">' + data.messages.slice(0, 3).map(messageCard).join('') + '</div>' : '<p class="center muted">Seja o primeiro a deixar um recado para o casal.</p>') +
    '<div class="center-actions"><a class="btn btn-ghost" href="#/recados">' + icon('message') + 'Deixar um recado</a></div></div></section>';

  const story = '<section class="container page">' + pageHead('Sobre nós', w.storyTitle || 'Nossa história') +
    '<div class="story' + (w.gallery[0] ? ' has-photo' : '') + ' reveal">' +
    (w.gallery[0] ? '<figure class="story-photo">' + photo(w.gallery[0], name, 'loading="lazy"') + '</figure>' : '') +
    '<div class="story-text">' + (w.story ? '<p class="lead">' + s(w.story) + '</p>' : '<p class="muted">Em breve.</p>') +
    (w.message ? '<blockquote class="quote"><p>' + s(w.message) + '</p><cite>— ' + s(name) + '</cite></blockquote>' : '') + '</div></div>' +
    (w.gallery.length > 1 ? '<div class="center-actions"><a class="btn btn-ghost" href="#/galeria">' + icon('image') + 'Ver a galeria de fotos</a></div>' : '') + '</section>';
  const gallery = '<section class="container page">' + pageHead('Momentos', 'Galeria de fotos') +
    (w.gallery.length ? '<div class="gallery reveal">' + w.gallery.map((url, index) => '<button class="gallery-item" data-action="lightbox" data-id="' + index +
      '" aria-label="Ampliar foto ' + (index + 1) + '">' + photo(url, 'Foto ' + (index + 1), 'loading="lazy"') + '</button>').join('') + '</div>' :
      '<div class="empty-state">' + icon('image') + '<p>As fotos serão adicionadas em breve.</p></div>') + '</section>';
  const wall = '<section class="container page">' + pageHead('Mural de recados', 'Deixe seu carinho', 'Escreva uma mensagem para ' + s(coupleName(' e ')) + '. Ela aparece aqui para todos os convidados.') +
    '<form id="message" class="message-form reveal">' +
    '<div class="message-author"><span class="avatar">' + s(initials(state.profile.name)) + '</span><span>Escrevendo como <b>' + s(state.profile.name) + '</b></span></div>' +
    '<textarea name="text" required maxlength="600" rows="3" placeholder="Escreva algo especial para ' + s(coupleName(' e ')) + '…" aria-label="Seu recado"></textarea>' +
    '<div class="form-actions"><small class="muted">Até 600 caracteres</small><button class="btn btn-primary">' + icon('heart') + 'Publicar recado</button></div></form>' +
    (data.messages.length ? '<div class="message-wall">' + data.messages.map(messageCard).join('') + '</div>' :
      '<div class="empty-state">' + icon('message') + '<p>Seja o primeiro a deixar um recado!</p></div>') + '</section>';

  const content = {
    inicio: () => hero + details + program + rsvpCard() + giftTeaser + wallTeaser + tips,
    historia: () => story, galeria: () => gallery, presentes: giftStore, recados: () => wall
  };
  document.title = (current === 'inicio' ? name : routes[current] + ' · ' + name);
  siteShell(content[current](), current);
}

function messageCard(item) {
  return '<figure class="message-card"><blockquote>' + s(item.text) + '</blockquote><figcaption><span class="avatar sm">' + s(initials(item.name)) + '</span>' +
    '<span><b>' + s(item.name) + '</b><small>' + s(timeAgo(item.created)) + '</small></span></figcaption></figure>';
}

function dialog() {
  return document.querySelector('#gift-dialog');
}

function showDialog(html, style = '', label = 'Detalhes') {
  const panel = dialog();
  if (!panel) return;
  panel.className = style;
  panel.setAttribute('aria-label', label);
  panel.innerHTML = '<button type="button" class="dialog-close" data-action="close" aria-label="Fechar">' + icon('close') + '</button>' + html;
  if (!panel.open) panel.showModal();
}

function renderGift(id) {
  const gift = data.gifts.find(item => item.id === id);
  if (!gift) return;
  const free = gift.kind === 'free';
  const amountField = free ? '<fieldset class="amount-picker"><legend>Quanto você quer dar?</legend><div class="amount-chips">' +
    quickAmounts.map(value => '<button type="button" class="chip' + (value === gift.amount ? ' selected' : '') + '" data-action="pick-amount" data-value="' + value + '">' + money(value) + '</button>').join('') +
    '</div>' + input('amount', 'Ou digite outro valor (R$)', (gift.amount / 100).toFixed(2), 'number', 'min="10" max="10000" step="0.01" required inputmode="decimal"') + '</fieldset>' : '';
  showDialog('<div class="gift-detail">' +
    '<div class="gift-detail-media">' + (gift.photo ? photo(gift.photo, gift.title) : '<span class="gift-placeholder">' + icon('gift') + '</span>') + giftBadge(gift) + '</div>' +
    '<div class="gift-detail-body"><p class="gift-cat">' + s(gift.category || 'Presentes') + '</p><h2>' + s(gift.title) + '</h2>' +
    '<p class="price big">' + giftPrice(gift) + '</p>' + (gift.description ? '<p class="muted">' + s(gift.description) + '</p>' : '') +
    (soldOut(gift) ? '<p class="alert success">' + icon('heart') + 'Este presente já foi dado. Obrigado! Que tal escolher outro?</p>' :
    data.paymentEnabled ? '<form id="order" class="stack" data-id="' + crypto.randomUUID() + '" data-gift="' + id + '">' + amountField +
      textarea('note', 'Recado para os noivos (opcional)', '', 'maxlength="500" rows="3" placeholder="Os noivos vão receber junto com o presente."') +
      '<button class="btn btn-primary btn-block">' + icon('lock') + 'Continuar para o pagamento</button>' +
      '<p class="secure-note">' + icon('shield') + (data.live ? 'Pix ou cartão em até 12x pela InfinitePay. Seus dados de pagamento não passam por este site.' :
        'Pagamento de demonstração: nada será cobrado.') + '</p></form>' :
      '<p class="alert">' + icon('info') + 'Os pagamentos ainda serão liberados pelo casal.</p>') + '</div></div>', 'sheet gift-dialog', gift.title);
}

function renderLightbox() {
  const list = data.settings.gallery;
  const url = list[lightboxIndex];
  if (!url) return;
  showDialog('<figure class="lightbox">' + photo(url, 'Foto ' + (lightboxIndex + 1) + ' de ' + list.length) +
    '<figcaption>' + (lightboxIndex + 1) + ' / ' + list.length + '</figcaption></figure>' +
    (list.length > 1 ? '<button class="lightbox-nav prev" data-action="lightbox-step" data-value="-1" aria-label="Foto anterior">' + icon('left') + '</button>' +
      '<button class="lightbox-nav next" data-action="lightbox-step" data-value="1" aria-label="Próxima foto">' + icon('right') + '</button>' : ''), 'lightbox-dialog', 'Foto ampliada');
}

async function renderCheckout(id, attempt = 0) {
  clearTimeout(orderPoll);
  let order;
  let warning = '';
  const query = checkoutReturn?.pedido === id
    ? '?' + new URLSearchParams(Object.entries(checkoutReturn).filter(([key, value]) => key !== 'pedido' && value)) : '';
  try { order = await api('/orders/' + encodeURIComponent(id) + query); }
  catch (error) { warning = error.message; }
  if (route() !== 'checkout/' + id) return;
  const w = data.settings;
  document.title = 'Pagamento · ' + w.first + ' e ' + w.second;
  const approved = order?.status === 'approved';
  const method = paymentMethods[order?.method];
  const returned = checkoutReturn?.pedido === id;
  const simulation = '<p class="alert">' + icon('sparkle') + 'Demonstração: nenhum valor será cobrado.</p><form id="simulate-order" class="stack" data-id="' + s(id) + '">' +
    '<fieldset class="pay-methods"><legend>Como você prefere pagar?</legend>' +
    '<label class="pay-option"><input type="radio" name="method" value="pix" checked><span>' + icon('sparkle') + '<b>Pix</b><small>Aprovação na hora</small></span></label>' +
    '<label class="pay-option"><input type="radio" name="method" value="credit_card"><span>' + icon('card') + '<b>Cartão de crédito</b><small>Em até 12x</small></span></label></fieldset>' +
    '<button class="btn btn-primary btn-block">Confirmar pagamento simulado</button></form>';
  const live = returned
    ? '<div class="waiting"><span class="spinner" aria-hidden="true"></span><p>Estamos confirmando o pagamento com a InfinitePay. Pix e cartão costumam ser confirmados em poucos segundos.</p></div>' +
      '<button class="btn btn-ghost btn-block" data-action="refresh-order" data-id="' + s(id) + '">Consultar novamente</button>'
    : '<p>Finalize com Pix ou cartão na página segura da InfinitePay. Ao terminar, você volta automaticamente para o convite.</p>' +
      '<button class="btn btn-primary btn-block" data-action="start-payment" data-id="' + s(id) + '" data-gift="' + s(order?.gift) + '">' + icon('lock') + 'Ir para o pagamento seguro</button>';
  const result = approved ? '<div class="success">' + icon('heart', 'success-icon') + '<h2>Obrigado pelo carinho!</h2><p>' +
    (order.demo ? 'Pagamento simulado' : 'Pagamento confirmado') + (method ? ' via ' + s(method) : '') + '. ' +
    s(coupleName(' e ')) + ' vão receber o seu presente' + (order.note ? ' e o seu recado' : '') + '.</p>' +
    '<div class="card-actions center"><a class="btn btn-primary" href="#/presentes">Voltar aos presentes</a><a class="btn btn-ghost" href="#/recados">Deixar um recado</a></div></div>' :
    order?.demo ? simulation : live;
  siteShell('<section class="container page checkout">' +
    (order ? '<div class="checkout-grid"><div class="panel-card">' + (approved ? '' : '<p class="kicker">' + (order.demo ? 'Demonstração' : 'Pagamento seguro') + '</p><h1 class="checkout-title">Finalizar presente</h1>') +
      result + '</div><aside class="panel-card summary"><p class="kicker">Seu presente</p>' + (order.photo ? photo(order.photo, '', 'loading="lazy"') : '') +
      '<h3>' + s(order.title) + '</h3>' + (order.note ? '<blockquote>“' + s(order.note) + '”</blockquote>' : '') +
      '<div class="total"><span>Total</span><strong>' + money(order.amount) + '</strong></div></aside></div>' :
      '<div class="panel-card"><p>' + s(warning) + '</p><a class="btn btn-ghost" href="#/presentes">Voltar aos presentes</a></div>') + '</section>', 'presentes');
  if (order && !approved && returned && attempt < 8) orderPoll = setTimeout(() => renderCheckout(id, attempt + 1), 3000 + attempt * 2000);
}

/* =====================================================================
   Painel dos noivos
   ===================================================================== */

const panelTabs = {
  home: ['Início', 'home'], invites: ['Convidados', 'users'], site: ['Personalizar', 'edit'],
  gifts: ['Presentes', 'gift'], orders: ['Recebidos', 'wallet'], messages: ['Recados', 'message']
};

function panelShell(title, subtitle, content, { tabs = panelTabs, current = tab, actions = '' } = {}) {
  document.title = title + ' · ' + (coupleName() || 'Casamento');
  const names = coupleName();
  const nav = Object.entries(tabs).map(([key, [label, iconName]]) => '<button type="button" class="side-link' + (current === key ? ' active' : '') +
    '" data-action="tab" data-tab="' + key + '"' + (current === key ? ' aria-current="page"' : '') + '>' + icon(iconName) + '<span>' + label + '</span>' +
    (key === 'messages' && data.messages?.length ? '<em>' + data.messages.length + '</em>' : '') + '</button>').join('');
  app.innerHTML = '<div class="admin">' +
    '<aside class="admin-side"><div class="side-brand">' + monogram() + '<div><strong>' + s(names || 'Casamento') + '</strong><small>' +
    (state.role === 'admin' ? 'Administração' : 'Painel dos noivos') + '</small></div></div>' +
    '<nav class="side-nav" aria-label="Seções do painel">' + nav + '</nav>' +
    '<div class="side-foot">' + (state.role === 'bride' ? '<button type="button" class="side-link" data-action="preview">' + icon('eye') + '<span>Ver o site</span></button>' : '') +
    '<button type="button" class="side-link" data-action="logout">' + icon('logout') + '<span>Sair</span></button></div></aside>' +
    '<main class="admin-main"><header class="admin-head"><div><h1>' + s(title) + '</h1>' + (subtitle ? '<p>' + subtitle + '</p>' : '') + '</div>' +
    '<div class="admin-head-actions">' + demoMark() + actions + '</div></header>' + content + '</main></div><dialog id="gift-dialog"></dialog>';
  // A política de segurança não permite style="" no HTML: larguras e cores são aplicadas aqui.
  app.querySelectorAll('[data-width]').forEach(element => { element.style.width = element.dataset.width + '%'; });
  app.querySelectorAll('[data-color]').forEach(element => { element.style.background = element.dataset.color; });
}

function stat(label, value, sub = '', iconName = '') {
  return '<div class="stat">' + (iconName ? icon(iconName, 'stat-icon') : '') + '<span class="stat-label">' + s(label) + '</span><strong>' + s(value) + '</strong>' +
    (sub ? '<small>' + sub + '</small>' : '') + '</div>';
}
const card = (title, content, extra = '') => '<section class="panel-card">' + (title ? '<header class="card-head"><h2>' + title + '</h2>' + extra + '</header>' : '') + content + '</section>';

function renderBride() {
  applyAccent(data.settings.accent);
  const titles = {
    home: ['Olá, ' + s(coupleName(' e ')) + '!', data.settings.date ? daysLeftText() : 'Tudo o que vocês precisam, num só lugar.'],
    invites: ['Convidados', 'Envie os convites, acompanhe as confirmações e baixe os cartões.'],
    site: ['Personalizar o site', 'Textos, fotos, data, local e programação. As mudanças aparecem na hora para os convidados.'],
    gifts: ['Lista de presentes', 'Monte a vitrine com fotos, valores, cotas e presentes de valor livre.'],
    orders: ['Presentes recebidos', 'Acompanhe as contribuições, leia os recados e agradeça pelo WhatsApp.'],
    messages: ['Mural de recados', 'Os recados aparecem no site. Você pode ocultar ou apagar qualquer um.']
  };
  const content = { home: homePanel, invites: invitePanel, site: sitePanel, gifts: giftPanel, orders: orderPanel, messages: messagePanel }[tab]();
  const banner = data.presentation ? '<p class="alert presentation">' + icon('sparkle') + '<span><b>Modo apresentação.</b> Convidados, presentes e recados fictícios aparecem para mostrar como tudo funciona. Pagamentos simulados.</span></p>' : '';
  panelShell(titles[tab][0], titles[tab][1], banner + content, {
    actions: '<button type="button" class="btn btn-ghost btn-sm" data-action="preview">' + icon('eye') + 'Ver o site</button>'
  });
}

function daysLeftText() {
  const target = eventDate(data.settings);
  const days = Math.ceil((target - Date.now()) / 86_400_000);
  return days > 1 ? 'Faltam <b>' + days.toLocaleString('pt-BR') + ' dias</b> para o grande dia.' : days === 1 ? 'É amanhã!' : days === 0 ? 'É hoje! Aproveitem cada momento.' : 'Que dia lindo foi esse!';
}

function guestCounts() {
  const valid = data.invites.filter(item => item.active);
  const total = valid.reduce((sum, item) => sum + item.capacity, 0);
  const count = status => valid.reduce((sum, item) => sum + Number(item.attendance === status && Boolean(item.name)) +
    (item.companions || []).filter(person => person.status === status).length, 0);
  return { total, yes: count('yes'), no: count('no'), opened: valid.filter(item => item.name).length, invites: valid.length };
}

function setupSteps() {
  const w = data.settings;
  return [
    ['Nomes, data e local', 'Comece pelo básico: quem, quando e onde.', Boolean(w.first && w.second && w.date && w.venue), 'site'],
    ['Capa e galeria', 'Uma foto de capa bonita e pelo menos 3 fotos na galeria.', Boolean(w.cover && w.gallery.length >= 3), 'site'],
    ['História e programação', 'Contem como se conheceram e o roteiro do dia.', Boolean(w.story && w.schedule), 'site'],
    ['Lista de presentes', 'Cadastrem pelo menos 5 presentes, com fotos.', data.gifts.filter(gift => gift.active).length >= 5, 'gifts'],
    ['Convidados', 'Criem os convites, um por família ou casal.', data.invites.length > 0, 'invites'],
    ['Enviar os convites', 'Mandem pelo WhatsApp: cada um recebe o seu link.', data.invites.some(invite => invite.name), 'invites'],
    ['Pagamentos ativos', data.presentation ? 'Durante a apresentação os pagamentos são simulados.' : 'O administrador ativa a InfinitePay para receber os presentes.', Boolean(data.live), '']
  ];
}

function homePanel() {
  const { total, yes, no, opened, invites } = guestCounts();
  const approved = data.orders.filter(order => order.status === 'approved');
  const raised = approved.reduce((sum, order) => sum + order.amount, 0);
  const steps = setupSteps();
  const done = steps.filter(step => step[2]).length;
  const percent = Math.round(done / steps.length * 100);
  const activity = [
    ...data.invites.filter(invite => invite.name && invite.updated).map(invite => ({ when: invite.updated, icon: 'users',
      text: '<b>' + s(invite.name) + '</b> ' + (invite.attendance === 'yes' ? 'confirmou presença' : invite.attendance === 'no' ? 'avisou que não poderá ir' : 'abriu o convite') +
        ((invite.companions || []).length ? ' (+' + invite.companions.length + ')' : '') })),
    ...approved.map(order => ({ when: order.created, icon: 'gift', text: '<b>' + s(order.sender) + '</b> deu <b>' + s(order.title) + '</b> · ' + money(order.amount) })),
    ...data.messages.map(item => ({ when: item.created, icon: 'message', text: '<b>' + s(item.name) + '</b> deixou um recado no mural' }))
  ].sort((a, b) => toDate(b.when) - toDate(a.when)).slice(0, 8);
  return '<div class="stats">' +
    stat('Confirmados', yes, 'de ' + total + ' vagas', 'check') + stat('Abriram o convite', opened, 'de ' + invites + ' convites', 'users') +
    stat('Presentes', approved.length, money(raised) + ' recebidos', 'gift') + stat('Recados', data.messages.length, 'no mural', 'message') + '</div>' +
    '<div class="home-grid">' +
    card('Primeiros passos', '<div class="progress"><span data-width="' + percent + '"></span></div><p class="muted small">' + done + ' de ' + steps.length + ' concluídos</p>' +
      '<ol class="steps">' + steps.map(([title, text, ok, target], index) => '<li class="' + (ok ? 'done' : '') + '"><span class="step-mark">' + (ok ? icon('check') : index + 1) + '</span>' +
        '<div><b>' + title + '</b><small>' + text + '</small></div>' + (!ok && target ? '<button type="button" class="btn btn-ghost btn-sm" data-action="tab" data-tab="' + target + '">Fazer</button>' : '') + '</li>').join('') + '</ol>',
      '<span class="badge">' + percent + '%</span>') +
    card('Atividade recente', activity.length ? '<ul class="activity">' + activity.map(item => '<li>' + icon(item.icon) + '<span>' + item.text + '</span><small>' + s(timeAgo(item.when)) + '</small></li>').join('') + '</ul>' :
      '<div class="empty-state small">' + icon('clock') + '<p>As confirmações, presentes e recados vão aparecer aqui.</p></div>') +
    '</div>' +
    card('Dicas para um convite inesquecível', '<ul class="tips-list">' +
      '<li>' + icon('whatsapp') + '<span><b>Envie pelo WhatsApp.</b> Em Convidados, cada convite tem o botão "Enviar". A pessoa recebe um link que abre direto, sem digitar código.</span></li>' +
      '<li>' + icon('eye') + '<span><b>Confira como ficou.</b> Use "Ver o site" para ver exatamente o que os convidados veem.</span></li>' +
      '<li>' + icon('gift') + '<span><b>Varie os valores.</b> Presentes de R$ 50 a R$ 500 e um de valor livre agradam todo mundo.</span></li>' +
      '<li>' + icon('clock') + '<span><b>Lembre quem não respondeu.</b> O filtro "Com pendência" mostra quem falta, com o botão "Lembrar".</span></li></ul>');
}

/* ---------- Convidados ---------- */
const invitePeople = row => [row.name ? { name: row.name, status: row.attendance } : null, ...(row.companions || [])].filter(Boolean);
const inviteState = row => !row.active ? 'off' : !row.name ? 'none' : invitePeople(row).some(person => person.status === 'later') ? 'pending' : 'answered';
const inviteStateLabel = { none: 'Não abriu', pending: 'Pendente', answered: 'Respondeu', off: 'Desativado' };
function inviteMatches(row) {
  if (inviteFilter !== 'all' && inviteFilter !== inviteState(row)) return false;
  return normalize([row.label, row.name, row.phone, phoneLabel(row.phone), row.code, ...(row.companions || []).map(person => person.name)].join(' '))
    .includes(normalize(inviteSearch.trim()));
}
const inviteLink = row => (data.origin || location.origin) + '/?convite=' + row.code;
const coupleNames = () => [data.settings.first, data.settings.second].filter(Boolean).join(' e ');
function inviteMessage(row) {
  return 'Olá, ' + row.label + '! 💍\n\n' + coupleNames() + ' vão se casar e querem muito você por perto' +
    (data.settings.date ? ', no dia ' + dateLabel(data.settings.date) : '') + '.\n\nSeu convite está aqui, com todos os detalhes e a confirmação de presença:\n' +
    inviteLink(row) + '\n\nSe pedir, o código do convite é ' + row.code + '.';
}
function reminderMessage(row) {
  return 'Oi, ' + firstName(row.name) + '! Tudo bem? 😊\n\nEstamos organizando os últimos detalhes do casamento de ' + coupleNames() +
    ' e falta a confirmação de algumas pessoas do seu convite. Consegue responder por aqui?\n' + inviteLink(row);
}

function inviteRows(records) {
  if (!records.length) return '<div class="empty-state">' + icon('users') + '<p>' + (data.invites.length ? 'Nenhum convite encontrado.' : 'Nenhum convite ainda. Comece em "Novo convite" ou importe uma lista.') + '</p></div>';
  return '<ul class="guest-list">' + records.map(row => {
    const people = invitePeople(row);
    const confirmed = people.filter(person => person.status === 'yes').length;
    const status = inviteState(row);
    const whatsapp = status === 'none' ? '<a class="btn btn-whats btn-sm" target="_blank" rel="noopener noreferrer" href="' + s(whatsappLink('', inviteMessage(row))) + '">' + icon('whatsapp') + 'Enviar</a>' :
      status === 'pending' && row.phone ? '<a class="btn btn-whats-soft btn-sm" target="_blank" rel="noopener noreferrer" href="' + s(whatsappLink(row.phone, reminderMessage(row))) + '">' + icon('whatsapp') + 'Lembrar</a>' :
      row.phone && status !== 'off' ? '<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="https://wa.me/55' + s(row.phone) + '">' + icon('whatsapp') + 'Conversar</a>' : '';
    return '<li class="guest' + (status === 'off' ? ' is-off' : '') + '">' +
      '<label class="guest-check"><input type="checkbox" name="select_invite" value="' + s(row.id) + '" aria-label="Selecionar ' + s(row.label) + '"' +
      (row.active ? '' : ' disabled') + (selectedInvites.has(String(row.id)) && row.active ? ' checked' : '') + '></label>' +
      '<div class="guest-main"><div class="guest-title"><strong>' + s(row.label) + '</strong><span class="status status-' + status + '">' + inviteStateLabel[status] + '</span></div>' +
      '<p class="guest-meta"><code>' + s(row.code) + '</code><span>' + row.capacity + (row.capacity === 1 ? ' vaga' : ' vagas') + '</span>' +
      (people.length ? '<span>' + confirmed + ' confirmado' + (confirmed === 1 ? '' : 's') + '</span>' : '') +
      (row.phone ? '<span>' + s(phoneLabel(row.phone)) + '</span>' : '') + '</p>' +
      (people.length ? '<ul class="people">' + people.map(person => '<li class="dot-' + s(person.status) + '">' + s(person.name) + '</li>').join('') + '</ul>' : '') + '</div>' +
      '<div class="guest-actions">' + whatsapp +
      '<details class="menu"><summary aria-label="Mais ações">' + icon('more') + '</summary><div class="menu-pop">' +
      '<button type="button" data-action="edit" data-id="' + s(row.id) + '">' + icon('edit') + 'Editar</button>' +
      (row.active ? '<button type="button" data-action="copy-link" data-id="' + s(row.id) + '">' + icon('copy') + 'Copiar convite</button>' +
        '<button type="button" data-action="print" data-id="' + s(row.id) + '">' + icon('qr') + 'Cartão com QR (PDF)</button>' : '') +
      '</div></details></div></li>';
  }).join('') + '</ul>';
}

function selectionActions() {
  const count = data.invites.filter(row => row.active && selectedInvites.has(String(row.id))).length;
  return count ? '<div class="selection-bar"><span>' + count + (count === 1 ? ' convite selecionado' : ' convites selecionados') + '</span>' +
    '<button class="btn btn-primary btn-sm" data-action="print-selected">' + icon('download') + 'Baixar cartões A4</button>' +
    '<button class="btn btn-ghost btn-sm" data-action="clear-selection">Limpar</button></div>' : '';
}

function invitePanel() {
  const { total, yes, no } = guestCounts();
  const close = '<button type="button" class="btn btn-ghost" data-action="cancel-edit">Cancelar</button>';
  const form = '<form id="invite-edit" class="form-grid">' +
    input('label', 'Nome do convite', editing?.label, 'text', 'required maxlength="140" placeholder="Ex.: Família Silva"', 'Aparece na mensagem do WhatsApp e no cartão.') +
    input('capacity', 'Quantas pessoas', editing?.capacity || 1, 'number', 'required min="1" max="50" step="1" inputmode="numeric"', 'Incluindo o titular. Os convidados preenchem os nomes.') +
    (editing ? '<label class="check wide"><input type="checkbox" name="active"' + (editing.active ? ' checked' : '') + '> Convite ativo (desmarque para bloquear o acesso)</label>' : '') +
    '<div class="form-actions wide"><button class="btn btn-primary">' + (editing ? 'Salvar alterações' : 'Criar convite') + '</button>' + close +
    (editing && !editing.name ? '<button type="button" class="btn btn-danger-ghost" data-action="delete" data-id="' + s(editing.id) + '">' + icon('trash') + 'Excluir</button>' : '') + '</div></form>';
  const batch = '<form id="invite-batch" class="stack">' +
    textarea('rows', 'Um convite por linha: nome ; vagas', batchDraft, 'rows="6" required placeholder="Ana e João;2&#10;Família Silva;4&#10;Bianca Alves"',
      'Dica: copie duas colunas de uma planilha (nome e vagas) e cole aqui. Um nome sozinho vale 1 vaga.') +
    '<div class="form-actions"><button class="btn btn-primary">' + icon('upload') + 'Criar convites</button>' + close + '</div></form>';
  const cards = '<div class="stack">' +
    input('print_address', 'Endereço do site no cartão', printAddress, 'url', 'required maxlength="150"', 'Cada cartão tem um QR que abre o convite daquela pessoa.') +
    '<p class="muted small">PDF em A4 com até 10 cartões de 90 × 50 mm por folha. Imprima em tamanho real (100%).' +
    (/^http:\/\/(127\.0\.0\.1|localhost)/.test(printAddress) ? ' <b>Atenção:</b> este endereço só funciona neste computador.' : '') + '</p>' +
    '<div class="form-actions"><button class="btn btn-primary" data-action="print-all">' + icon('download') + 'Baixar cartões de todos</button>' + close + '</div></div>';
  const tools = { single: [editing ? 'Editar convite' : 'Novo convite', form], batch: ['Importar lista', batch], cards: ['Cartões para imprimir', cards] };
  const counts = key => key === 'all' ? data.invites.length : data.invites.filter(row => inviteState(row) === key).length;
  return '<div class="stats compact">' + stat('Vagas', total) + stat('Confirmados', yes) + stat('Sem resposta', total - yes - no) + stat('Não vão', no) + '</div>' +
    '<div class="actions-bar">' +
    '<button type="button" class="btn btn-primary" data-action="invite-tool" data-tool="single">' + icon('plus') + 'Novo convite</button>' +
    '<button type="button" class="btn btn-ghost" data-action="invite-tool" data-tool="batch">' + icon('upload') + 'Importar lista</button>' +
    '<button type="button" class="btn btn-ghost" data-action="invite-tool" data-tool="cards">' + icon('qr') + 'Cartões</button>' +
    (data.invites.length ? '<button type="button" class="btn btn-ghost" data-action="csv">' + icon('download') + 'Planilha</button>' : '') + '</div>' +
    (tools[inviteTool] ? '<section class="panel-card tool-card" id="invite-tool-panel" tabindex="-1"><header class="card-head"><h2>' + tools[inviteTool][0] + '</h2></header>' + tools[inviteTool][1] + '</section>' : '') +
    help('Como enviar os convites', [
      '<b>Enviar</b> abre o WhatsApp com a mensagem pronta e o link pessoal. É só escolher o contato.',
      'Quando o convidado abre e se cadastra, o status muda para <b>Pendente</b> ou <b>Respondeu</b>.',
      '<b>Lembrar</b> aparece para quem ainda não confirmou todas as pessoas.',
      'Prefere papel? Use <b>Cartões</b> para baixar um PDF com QR Code de cada convite.']) +
    '<section class="panel-card"><div class="list-tools">' +
    '<div class="pills">' + [['all', 'Todos'], ['none', 'Não abriram'], ['pending', 'Pendentes'], ['answered', 'Responderam']].map(([key, label]) =>
      '<button type="button" class="pill' + (inviteFilter === key ? ' active' : '') + '" data-action="invite-filter" data-value="' + key + '">' + label + ' <em>' + counts(key) + '</em></button>').join('') + '</div>' +
    '<label class="search">' + icon('search') + '<input type="search" name="invite_search" value="' + s(inviteSearch) + '" placeholder="Buscar por nome, telefone ou código" aria-label="Buscar convite"></label></div>' +
    '<div id="invite-selection">' + selectionActions() + '</div>' +
    '<div id="invite-records">' + inviteRows(data.invites.filter(inviteMatches)) + '</div></section>';
}

function exportGuests() {
  const cell = value => {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  const lines = [['Convite', 'Código', 'Vagas', 'Situação', 'Pessoa', 'Tipo', 'WhatsApp', 'Presença', 'Link']];
  for (const row of data.invites) {
    const base = [row.label, row.code, row.capacity, row.active ? 'Ativo' : 'Desativado'];
    if (!row.name) { lines.push([...base, '', '', '', 'Sem cadastro', inviteLink(row)]); continue; }
    lines.push([...base, row.name, 'Titular', phoneLabel(row.phone), answerLabels[row.attendance], inviteLink(row)]);
    for (const person of row.companions || []) lines.push([...base, person.name, 'Acompanhante', '', answerLabels[person.status], '']);
  }
  saveFile('convidados.csv', 'text/csv;charset=utf-8', '\ufeff' + lines.map(line => line.map(cell).join(';')).join('\r\n'));
}

/* ---------- Personalizar o site ---------- */
const siteFields = ['first', 'second', 'accent', 'intro', 'date', 'time', 'venue', 'city', 'address', 'map', 'storyTitle', 'story', 'message', 'dress', 'schedule', 'tips'];
const palette = ['#566247', '#7a8b6f', '#8c6a5d', '#b07d62', '#6d5a7a', '#4f6d7a', '#9a7b4f', '#3f4a5a'];

function editorSection(iconName, title, text, body, open = false) {
  return '<details class="editor-section"' + (open ? ' open' : '') + '><summary>' + icon(iconName, 'section-icon') + '<span><b>' + title + '</b><small>' + text + '</small></span>' + icon('down', 'chev') + '</summary>' +
    '<div class="editor-body">' + body + '</div></details>';
}

function sitePanel() {
  const w = data.settings;
  return '<form id="site-edit" class="editor">' +
    editorSection('sparkle', 'Capa e identidade', 'Nomes, frase de abertura, foto principal e cor', '<div class="form-grid">' +
      input('first', 'Primeiro nome', w.first, 'text', 'required maxlength="65"') + input('second', 'Segundo nome', w.second, 'text', 'required maxlength="65"') +
      '<div class="wide">' + input('intro', 'Frase de abertura', w.intro, 'text', 'maxlength="440" placeholder="Ex.: Vamos nos casar!"', 'Aparece acima dos nomes, na capa.') + '</div>' +
      '<div class="wide">' + fileField('cover', 'Foto de capa', w.cover, false, 'Use uma foto horizontal ou quadrada, de boa qualidade. Ela também aparece quando o link é compartilhado.') + '</div>' +
      '<div class="wide field"><span class="label">Cor principal</span><div class="swatches">' + palette.map(color => '<button type="button" class="swatch' +
        (w.accent?.toLowerCase() === color ? ' active' : '') + '" data-action="pick-color" data-value="' + color + '" data-color="' + color + '" aria-label="Cor ' + color + '"></button>').join('') +
        '<label class="swatch-custom" title="Outra cor"><input type="color" name="accent" value="' + s(w.accent) + '" aria-label="Escolher outra cor"></label></div>' +
        '<small class="hint">Usada nos botões e destaques. Escolha um tom que combine com a decoração.</small></div>' +
      '</div>', true) +
    editorSection('calendar', 'Data, local e programação', 'Quando, onde, traje e roteiro do dia', '<div class="form-grid">' +
      input('date', 'Data', w.date, 'date') + input('time', 'Horário da cerimônia', w.time, 'time') +
      input('venue', 'Local', w.venue, 'text', 'maxlength="240" placeholder="Ex.: Capela do Jardim"') + input('city', 'Cidade', w.city, 'text', 'maxlength="240" placeholder="Ex.: Cidade Exemplo, MG"') +
      input('address', 'Endereço', w.address, 'text', 'maxlength="240"') +
      input('map', 'Link do mapa', w.map, 'url', 'maxlength="1200" placeholder="https://maps.app.goo.gl/…"', 'No Google Maps, toque em Compartilhar e copie o link.') +
      '<div class="wide">' + input('dress', 'Traje', w.dress, 'text', 'maxlength="200" placeholder="Ex.: Esporte fino"') + '</div>' +
      '<div class="wide">' + textarea('schedule', 'Programação', w.schedule, 'maxlength="1500" rows="5" placeholder="16:30 | Cerimônia&#10;18:00 | Recepção&#10;21:00 | Festa"',
        'Uma linha por momento, no formato <b>horário | o que acontece</b>.') + '</div>' +
      '<div class="wide">' + textarea('tips', 'Informações úteis', w.tips, 'maxlength="3000" rows="4" placeholder="Estacionamento, hospedagem, crianças, presentes…"') + '</div></div>') +
    editorSection('book', 'Nossa história', 'O texto da página de vocês e uma mensagem aos convidados', '<div class="stack">' +
      input('storyTitle', 'Título da página', w.storyTitle, 'text', 'maxlength="100"', 'Também é o nome no menu. Ex.: "Nossa história", "Como tudo começou".') +
      textarea('story', 'A história de vocês', w.story, 'maxlength="4000" rows="6"', 'Como se conheceram, o pedido, o que esperam do futuro. Pode quebrar em parágrafos.') +
      textarea('message', 'Mensagem aos convidados', w.message, 'maxlength="4000" rows="4"', 'Aparece em destaque, assinada por vocês.') + '</div>') +
    editorSection('image', 'Galeria de fotos', w.gallery.length + ' de ' + data.galleryLimit + ' fotos', '<div class="stack">' +
      '<p id="gallery-count" class="muted small" role="status">' + w.gallery.length + ' de ' + data.galleryLimit + ' fotos</p>' +
      (w.gallery.length ? '<div class="edit-gallery">' + w.gallery.map((url, index) => '<label class="thumb">' + photo(url, 'Foto ' + (index + 1)) +
        '<span class="check"><input type="checkbox" name="remove_gallery" value="' + index + '"> Remover</span></label>').join('') + '</div>' : '') +
      fileField('gallery', 'Adicionar fotos', '', true, 'Pode escolher várias de uma vez. As fotos são otimizadas automaticamente. A primeira também aparece na página da história.') + '</div>') +
    '<div class="save-bar"><span class="muted small">' + icon('info') + 'As alterações aparecem para os convidados assim que vocês salvam.</span>' +
    '<button type="button" class="btn btn-ghost" data-action="preview">' + icon('eye') + 'Ver o site</button><button class="btn btn-primary">' + icon('check') + 'Salvar alterações</button></div></form>';
}

/* ---------- Presentes (vitrine) ---------- */
function giftPanel() {
  const categories = giftCategories(data.gifts);
  const form = '<form id="gift-edit" class="form-grid" data-id="' + (editing?.id || '') + '">' +
    '<div class="wide">' + input('title', 'Nome do presente', editing?.title, 'text', 'required maxlength="105" placeholder="Ex.: Jantar romântico na lua de mel"') + '</div>' +
    select('kind', 'Tipo de valor', [['fixed', 'Valor fixo'], ['free', 'Valor livre (o convidado escolhe)']], editing?.kind || 'fixed') +
    input('amount', 'Valor (R$)', editing ? (editing.amount / 100).toFixed(2) : '', 'number', 'min="1" max="100000" step="0.01" required inputmode="decimal"', 'No valor livre, é o valor sugerido.') +
    select('gift_category', 'Categoria', [['', 'Escolha…'], ...categories.map(value => [value, value]), ['__new__', '+ Nova categoria']], editing?.category || '') +
    input('quota', 'Quantas vezes pode ser dado', editing?.quota ?? 0, 'number', 'min="0" max="999" step="1" inputmode="numeric"', '0 = sem limite. Ex.: 3 jantares → "2 de 3 disponíveis".') +
    '<div class="wide" id="new-category-field" hidden>' + input('new_category', 'Nome da nova categoria', '', 'text', 'maxlength="50" placeholder="Ex.: Viagem"') + '</div>' +
    '<div class="wide">' + textarea('description', 'Descrição', editing?.description, 'rows="3" maxlength="360" placeholder="Uma frase carinhosa sobre o presente."') + '</div>' +
    '<div class="wide">' + fileField('photo', 'Foto', editing?.photo, false, 'Fotos deixam a lista muito mais bonita.') + '</div>' +
    '<label class="check wide"><input type="checkbox" name="active"' + (editing?.active === 0 ? '' : ' checked') + '> Mostrar na lista de presentes</label>' +
    '<div class="form-actions wide"><button class="btn btn-primary">' + icon('check') + 'Salvar presente</button>' +
    '<button class="btn btn-ghost" type="button" data-action="cancel-edit">Cancelar</button>' +
    (editing ? '<button type="button" class="btn btn-danger-ghost" data-action="delete" data-id="' + editing.id + '">' + icon('trash') + 'Excluir</button>' : '') + '</div></form>';
  const visible = data.gifts.filter(gift => gift.active).length;
  return '<div class="actions-bar"><button type="button" class="btn btn-primary" data-action="new-gift">' + icon('plus') + 'Novo presente</button>' +
    '<span class="muted small">' + visible + ' visíveis · ' + (data.gifts.length - visible) + ' ocultos</span></div>' +
    (giftTool ? '<section class="panel-card tool-card"><header class="card-head"><h2>' + (editing ? 'Editar presente' : 'Novo presente') + '</h2></header>' + form + '</section>' : '') +
    help('Dicas para a lista de presentes', [
      'Os presentes são <b>simbólicos</b>: o convidado paga e o valor vai para a conta dos noivos.',
      '<b>Valor livre</b> deixa o convidado escolher quanto dar (a partir de R$ 10).',
      '<b>Quantidade</b> limita quantas vezes o item pode ser dado. Ao acabar, aparece como "Presenteado".',
      'Desmarque "Mostrar na lista" para esconder um presente sem perder o histórico.']) +
    (data.gifts.length ? '<div class="admin-gifts">' + data.gifts.map(gift => '<article class="admin-gift' + (gift.active ? '' : ' is-off') + '">' +
      '<div class="admin-gift-media">' + (gift.photo ? photo(gift.photo, '', 'loading="lazy"') : icon('gift')) + giftBadge(gift) + '</div>' +
      '<div class="admin-gift-body"><p class="gift-cat">' + s(gift.category || '—') + (gift.active ? '' : ' · <b>oculto</b>') + '</p><h3>' + s(gift.title) + '</h3>' +
      '<p class="price">' + (gift.kind === 'free' ? 'Valor livre · sugestão ' + money(gift.amount) : money(gift.amount)) + '</p>' +
      '<p class="muted small">' + (gift.quota ? gift.taken + ' de ' + gift.quota + ' dados' : gift.taken + (gift.taken === 1 ? ' vez dado' : ' vezes dado')) + '</p>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="' + gift.id + '">' + icon('edit') + 'Editar</button></div></article>').join('') + '</div>' :
      '<div class="empty-state">' + icon('gift') + '<p>Nenhum presente ainda. Clique em "Novo presente".</p></div>');
}

/* ---------- Recebidos ---------- */
function thanksMessage(order) {
  return 'Oi, ' + firstName(order.sender) + '! 💛\n\nRecebemos o seu presente "' + order.title + '"' + (order.note ? ' e o seu recado lindo' : '') +
    '. Muito obrigado pelo carinho! Vai ser muito especial ter você com a gente.\n\n' + coupleNames();
}

function orderPanel() {
  const approved = data.orders.filter(order => order.status === 'approved');
  const open = data.orders.length - approved.length;
  const total = approved.reduce((sum, order) => sum + order.amount, 0);
  return '<div class="stats">' + stat('Total recebido', money(total), approved.length + (approved.length === 1 ? ' presente' : ' presentes'), 'wallet') +
    stat('Média por presente', approved.length ? money(Math.round(total / approved.length)) : '—', '', 'gift') +
    stat('Com recado', approved.filter(order => order.note).length, 'mensagens carinhosas', 'heart') + '</div>' +
    '<div class="actions-bar"><button class="btn btn-ghost btn-sm" type="button" data-action="reload">' + icon('clock') + 'Atualizar</button>' +
    (open ? '<span class="muted small">' + open + (open === 1 ? ' pessoa abriu' : ' pessoas abriram') + ' o pagamento sem concluir.</span>' : '') + '</div>' +
    (approved.length ? '<ul class="order-list">' + approved.map(order => '<li class="order">' +
      '<span class="avatar">' + s(initials(order.sender)) + '</span>' +
      '<div class="order-main"><p><b>' + s(order.sender) + '</b> deu <b>' + s(order.title) + '</b></p>' +
      '<p class="muted small">' + dateTime(order.created) + ' · ' + s(paymentMethods[order.method] || 'InfinitePay') +
      (order.gross && order.gross !== order.amount ? ' · pago ' + money(order.gross) + ' com juros do parcelamento' : '') +
      (order.sample || order.provider === 'demo' ? ' · <span class="status status-none">simulado</span>' : '') + '</p>' +
      (order.note ? '<blockquote>“' + s(order.note) + '”</blockquote>' : '') + '</div>' +
      '<div class="order-side"><strong class="price">' + money(order.amount) + '</strong>' +
      (order.phone ? '<a class="btn btn-whats-soft btn-sm" target="_blank" rel="noopener noreferrer" href="' + s(whatsappLink(order.phone, thanksMessage(order))) + '">' + icon('whatsapp') + 'Agradecer</a>' : '') +
      (order.receipt ? '<a class="link small" target="_blank" rel="noopener noreferrer" href="' + s(order.receipt) + '">Comprovante</a>' : '') + '</div></li>').join('') + '</ul>' :
      '<div class="empty-state">' + icon('wallet') + '<p>Os presentes confirmados aparecem aqui, com o recado de cada convidado.</p></div>') +
    '<p class="muted small center">As taxas seguem o plano da conta InfinitePay. O valor líquido aparece no aplicativo da InfinitePay.</p>';
}

/* ---------- Recados ---------- */
function messagePanel() {
  const visible = data.messages.filter(item => item.visible).length;
  return '<div class="stats compact">' + stat('No mural', visible) + stat('Ocultos', data.messages.length - visible) + '</div>' +
    (data.messages.length ? '<ul class="message-admin">' + data.messages.map(item => '<li class="' + (item.visible ? '' : 'is-off') + '">' +
      '<span class="avatar sm">' + s(initials(item.name)) + '</span><div class="message-admin-body"><p><b>' + s(item.name) + '</b> <small class="muted">' + s(timeAgo(item.created)) +
      (item.visible ? '' : ' · oculto') + (item.sample ? ' · fictício' : '') + '</small></p><blockquote>' + s(item.text) + '</blockquote></div>' +
      '<div class="row-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="message-action" data-id="' + item.id + '" data-value="' + (item.visible ? 'hide' : 'show') + '">' +
      icon(item.visible ? 'eyeOff' : 'eye') + (item.visible ? 'Ocultar' : 'Mostrar') + '</button>' +
      '<button type="button" class="icon-btn danger" data-action="message-action" data-id="' + item.id + '" data-value="delete" aria-label="Apagar recado" title="Apagar">' + icon('trash') + '</button></div></li>').join('') + '</ul>' :
      '<div class="empty-state">' + icon('message') + '<p>Ainda não há recados. Eles aparecem aqui assim que os convidados escreverem.</p></div>');
}

/* =====================================================================
   Administração
   ===================================================================== */
function renderAdmin() {
  const p = data.payments;
  const show = data.presentation;
  const check = (ok, text) => '<li class="' + (ok ? 'ok' : 'warn') + '">' + icon(ok ? 'check' : 'info') + '<span>' + text + '</span></li>';
  const presentation = card('Modo apresentação', show.local ? '<p class="muted">Na demonstração local a apresentação fica sempre ligada.</p>' :
    show.active ? '<p class="alert presentation">' + icon('sparkle') + '<span><b>Ligado.</b> ' + show.invites + ' convites, ' + show.orders + ' presentes e ' + show.messages +
      ' recados fictícios. Pagamentos simulados. Para ver como convidado, use o código <b>MARINA27</b>.</span></p>' +
      '<p class="muted">Ao encerrar, todos os dados fictícios e os presentes feitos durante a apresentação são apagados. Textos, fotos, presentes da vitrine e convites reais continuam.</p>' +
      '<button class="btn btn-primary" data-action="presentation" data-value="off">' + icon('trash') + 'Encerrar e apagar dados fictícios</button>' :
      '<p class="muted">Mostre o site ao casal como se o casamento já estivesse acontecendo: convidados confirmados, presentes recebidos com recados e um mural cheio. Os pagamentos ficam simulados enquanto estiver ligado.</p>' +
      '<button class="btn btn-primary" data-action="presentation" data-value="on">' + icon('sparkle') + 'Ligar modo apresentação</button>',
    '<span class="status ' + (show.active ? 'status-pending' : 'status-answered') + '">' + (show.active ? 'Ligado' : 'Desligado') + '</span>');
  const payments = card('Pagamentos (InfinitePay)', show.local ? '<p class="muted">Na demonstração local, o pagamento é simulado.</p>' :
    '<form id="payments-edit" class="inline-form">' +
    input('handle', 'InfiniteTag de quem recebe (sem o $)', p.panelHandle || p.envHandle, 'text', 'maxlength="61" placeholder="ex.: marina-thiago" autocomplete="off"') +
    '<button class="btn btn-primary">Salvar</button></form>' +
    '<ul class="checklist">' +
    check(Boolean(p.handle), 'InfiniteTag: ' + (p.handle ? '<b>' + s(p.handle) + '</b>' : 'informe a dos noivos')) +
    check(p.hasKey, 'Chave da API no .env: ' + (p.hasKey ? 'configurada (cada link vale um pagamento)' : 'opcional')) +
    check(p.secure, 'Endereço HTTPS: ' + (p.secure ? 'sim' : 'necessário para cobrar')) +
    check(p.live, 'Cobrança real: ' + (p.live ? 'ativa' : show.active ? 'pausada durante a apresentação' : 'desativada')) + '</ul>' +
    (p.webhook ? '<p class="muted small">Confirmações automáticas em <code>' + s(p.webhook) + '</code></p>' : '') +
    '<div class="form-actions"><button class="btn btn-ghost" data-action="test-infinitepay"' + (p.handle ? '' : ' disabled') + '>' + icon('card') + 'Gerar link de teste de R$ 1,00</button></div>' +
    '<div id="infinitepay-test-result" role="status"></div>',
    '<span class="status ' + (p.live ? 'status-answered' : 'status-none') + '">' + (p.live ? 'Ativo' : show.active ? 'Simulado' : 'Inativo') + '</span>');
  const access = card('Acesso dos noivos', '<p class="muted">Os noivos entram em <code>/?area=noivos</code>. Ao trocar a senha, as sessões abertas são encerradas.</p>' +
    '<form id="bride-account" class="form-grid">' + input('email', 'E-mail', data.email, 'email', 'required autocomplete="off"') +
    input('password', 'Nova senha', '', 'password', 'minlength="12" maxlength="200" required autocomplete="new-password"', 'Mínimo de 12 caracteres.') +
    '<div class="form-actions wide"><button class="btn btn-primary">Salvar acesso</button></div></form>');
  const footer = card('Rodapé "Quer um site assim?"', '<form id="attribution-edit" class="form-grid">' +
    input('whatsapp', 'WhatsApp com DDD', phoneLabel(String(data.attribution.whatsapp || '').replace(/^55/, '')), 'tel', 'maxlength="22"') +
    input('text', 'Frase', data.attribution.text, 'text', 'required maxlength="120"') +
    '<div class="form-actions wide"><button class="btn btn-primary">Salvar rodapé</button></div></form>');
  panelShell('Administração', 'Configuração do site, pagamentos e apresentação.',
    '<div class="stats compact">' + stat('Site', data.ready ? 'Configurado' : 'Em preparação', '', 'home') +
    stat('Pagamentos', show.active ? 'Simulados' : p.live ? 'Ativos' : 'Inativos', '', 'wallet') + '</div>' +
    '<div class="admin-grid">' + presentation + payments + access + footer + '</div>',
    { tabs: { admin: ['Administração', 'sliders'] }, current: 'admin' });
}

/* =====================================================================
   Fotos, imagem de compartilhamento e cartões em PDF
   ===================================================================== */
async function prepareImage(file) {
  const max = 2200;
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error('Não foi possível abrir "' + file.name + '". Use uma foto JPG, PNG ou WebP.'); }
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 1_500_000 && ['image/jpeg', 'image/webp', 'image/png'].includes(file.type)) { bitmap.close(); return file; }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  if (!blob) throw new Error('Não foi possível preparar a foto "' + file.name + '".');
  return blob;
}

async function upload(file) {
  if (!file?.size) return '';
  const prepared = await prepareImage(file);
  if (prepared.size > 6_000_000) throw new Error('A foto "' + file.name + '" ficou acima de 6 MB. Escolha uma imagem menor.');
  const content = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a foto.'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(prepared);
  });
  return (await api('/bride/photo', { photo: content })).path;
}

// Imagem 1200×630 recortada da capa, leve, para a prévia do link no WhatsApp e nas redes sociais.
async function shareImage(source) {
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const scale = Math.max(1200 / bitmap.width, 630 / bitmap.height);
  const width = bitmap.width * scale, height = bitmap.height * scale;
  canvas.getContext('2d').drawImage(bitmap, (1200 - width) / 2, (630 - height) / 2.6, width, height);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  return upload(new File([blob], 'compartilhar.jpg', { type: 'image/jpeg' }));
}

async function ensureShareImage() {
  const w = data.settings;
  if (!w.cover || w.share || !w.cover.startsWith('/photos/') || ensureShareImage.running) return;
  ensureShareImage.running = true;
  try {
    const share = await shareImage(await (await fetch(w.cover)).blob());
    const fields = Object.fromEntries(siteFields.map(key => [key, w[key] ?? '']));
    await api('/bride/settings', { ...fields, cover: w.cover, gallery: w.gallery, share });
    w.share = share;
  } catch {} finally { ensureShareImage.running = false; }
}

function cardAddress(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Informe o endereço completo do site, por exemplo https://seu-dominio.com.br/'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.href.length > 120) {
    throw new Error('Informe um endereço de até 120 caracteres, sem parâmetros.');
  }
  return url.href;
}

const points = mm => mm * 72 / 25.4;
function pdfText(value, max = 150) {
  return String(value).slice(0, max).replace(/[\x00-\x1f\\()]/g, c => '\\' + c.charCodeAt(0).toString(8).padStart(3, '0'))
    .replace(/[^\x20-\x7e]/g, c => c.charCodeAt(0) <= 255 ? '\\' + c.charCodeAt(0).toString(8).padStart(3, '0') : '?');
}

// PDF A4 com até 10 cartões de 90 × 50 mm. Cada QR já leva o código daquele convite.
function pdfCards(records, address, names) {
  const objects = ['', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>'];
  const pageIds = [];
  const shown = address.replace(/^https?:\/\//, '').replace(/\/$/, '');
  for (let offset = 0; offset < records.length; offset += 10) {
    let stream = '';
    for (const [index, record] of records.slice(offset, offset + 10).entries()) {
      const qr = QrCode.encodeText(address + '?convite=' + record.code, Ecc.MEDIUM);
      const x = points(12 + (index % 2) * 96);
      const y = points(297 - 13 - 50 - Math.floor(index / 2) * 54);
      const left = x + points(4), width = points(90), height = points(50);
      const textAt = (font, size, yOffset, value) => 'BT /F' + font + ' ' + size + ' Tf 1 0 0 1 ' + left.toFixed(2) + ' ' + (y + yOffset).toFixed(2) + ' Tm (' + pdfText(value) + ') Tj ET\n';
      stream += '0.99 0.98 0.94 rg 0.65 0.66 0.58 RG 0.5 w ' + [x, y, width, height].map(n => n.toFixed(2)).join(' ') + ' re B\n';
      stream += '0.24 0.33 0.22 rg\n' + textAt(2, 7.5, 125, 'CONVITE DE CASAMENTO') +
        textAt(3, names.length > 22 ? 13 : 18, 103, names.length > 30 ? names.slice(0, 29) + '.' : names) +
        textAt(1, 9, 82, record.label.length > 26 ? record.label.slice(0, 25) + '.' : record.label) +
        textAt(2, 15, 58, record.code) + textAt(1, 7, 44, 'Aponte a câmera para o QR Code') + textAt(1, 7, 35, 'ou acesse e digite o código:');
      for (let start = 0; start < shown.length && start < 56; start += 28) stream += textAt(2, 7, 25 - (start / 28) * 8, shown.slice(start, start + 28));
      const side = points(30), cell = side / (qr.size + 8), qx = x + width - side - points(3), qy = y + points(10);
      stream += '1 1 1 rg ' + [qx, qy, side, side].map(n => n.toFixed(3)).join(' ') + ' re f\n0 0 0 rg\n';
      for (let row = 0; row < qr.size; row++) for (let col = 0; col < qr.size; col++) {
        if (qr.getModule(col, row)) stream += [qx + (col + 4) * cell, qy + (qr.size + 3 - row) * cell, cell, cell].map(n => n.toFixed(3)).join(' ') + ' re\n';
      }
      stream += 'f\n';
    }
    const contents = objects.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream');
    pageIds.push(objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ' + contents + ' 0 R >>'));
  }
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = '<< /Type /Pages /Count ' + pageIds.length + ' /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] >>';
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) { offsets.push(pdf.length); pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n'; }
  const xref = pdf.length;
  pdf += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' + offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += 'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return new Blob([Uint8Array.from(pdf, character => character.charCodeAt(0) & 255)], { type: 'application/pdf' });
}

function downloadCards(records) {
  if (!records.length) throw new Error('Selecione pelo menos um convite ativo.');
  const address = cardAddress(document.querySelector('[name="print_address"]')?.value || printAddress);
  const names = [data.settings.first, data.settings.second].filter(Boolean).join(' & ') || 'Nosso casamento';
  const file = 'convites-' + normalize(names).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.pdf';
  saveFile(file, 'application/pdf', pdfCards(records, address, names));
  announce(records.length + (records.length === 1 ? ' cartão gerado.' : ' cartões gerados.'));
}

/* =====================================================================
   Navegação
   ===================================================================== */

// Os noivos podem ver o site como um convidado, com os dados do painel.
async function renderPreview() {
  const panel = await api('/bride/data');
  data = { ...panel, gifts: panel.gifts.filter(gift => gift.active).sort((a, b) => a.id - b.id), messages: panel.messages.filter(item => item.visible),
    paymentEnabled: panel.paymentEnabled, live: panel.live };
  state.profile = { name: 'Convidado de exemplo', attendance: 'later', companions: [], capacity: 2, phone: '' };
  renderWedding();
}

async function load() {
  clearTimeout(orderPoll);
  const area = restricted[route()];
  if (area && state.role !== area) {
    previewing = false;
    renderLogin(area);
    return;
  }
  if (area === 'bride') {
    previewing = false;
    data = await api('/bride/data');
    renderBride();
    ensureShareImage();
  } else if (area === 'admin') {
    data = await api('/admin/data');
    renderAdmin();
  } else if (state.role === 'bride' && previewing) {
    await renderPreview();
  } else if (state.role === 'guest' && state.profile) {
    if (state.profile.name && mode !== 'profile') {
      data = await api('/wedding');
      const checkout = /^checkout\/([a-f0-9-]{36})$/.exec(route());
      if (checkout) await renderCheckout(checkout[1]);
      else renderWedding();
    } else renderProfile();
  } else if (state.role === 'bride' || state.role === 'admin') {
    go(state.role === 'bride' ? 'painel-dos-noivos' : 'gestao-admin');
  } else renderGate();
}

async function enterWithCode(code) {
  const result = await api('/invitation', { code });
  Object.assign(state, { role: 'guest', profile: result.profile });
  mode = 'home';
  await load();
}

const previewBlocked = () => { announce('Na pré-visualização nada é salvo. Os convidados fazem isso pelo próprio convite.'); };

async function submit(form) {
  const values = new FormData(form);
  const info = Object.fromEntries(values);
  if (previewing && ['profile', 'message', 'order', 'simulate-order'].includes(form.id)) return previewBlocked();
  if (form.id === 'invite') await enterWithCode(info.code);
  if (form.id === 'login') {
    const result = await api('/login', { email: info.email, password: info.password, role: form.dataset.role });
    state.role = result.role;
    state.profile = null;
    tab = 'home';
    editing = null;
    await load();
  }
  if (form.id === 'profile') {
    const first = !state.profile.name;
    state.profile = await api('/profile', { name: info.name, phone: info.phone, attendance: info.attendance, companions: readCompanions(form) });
    mode = 'home';
    await load();
    window.scrollTo(0, 0);
    announce(first ? 'Cadastro salvo. Seja bem-vindo!' : 'Resposta salva. Obrigado!');
  }
  if (form.id === 'message') {
    await api('/messages', { text: info.text });
    data = await api('/wedding');
    renderWedding();
    announce('Recado publicado. Obrigado pelo carinho!');
  }
  if (form.id === 'order') {
    const payload = { id: form.dataset.id, gift: Number(form.dataset.gift), note: info.note };
    if (info.amount !== undefined) {
      payload.amount = Math.round(Number(String(info.amount).replace(',', '.')) * 100);
      if (!Number.isFinite(payload.amount) || payload.amount < 1000) throw new Error('Escolha um valor a partir de R$ 10.');
    }
    const result = await api('/orders', payload);
    dialog()?.close();
    if (result.url.startsWith('/')) go('checkout/' + result.id);
    else location.assign(result.url);
  }
  if (form.id === 'simulate-order') {
    await api('/orders/' + encodeURIComponent(form.dataset.id), { method: info.method });
    await renderCheckout(form.dataset.id);
  }
  if (form.id === 'invite-batch') {
    const result = await api('/bride/invites/batch', { rows: info.rows });
    selectedInvites.clear();
    for (const id of result.ids) selectedInvites.add(String(id));
    batchDraft = '';
    inviteTool = '';
    await load();
    announce(result.ids.length + (result.ids.length === 1 ? ' convite criado.' : ' convites criados.') + ' Eles já estão selecionados para baixar os cartões.');
  }
  if (form.id === 'invite-edit') {
    const result = await api('/bride/invites', { id: editing?.id || 0, label: info.label,
      capacity: Number(info.capacity), active: editing ? values.has('active') : true });
    editing = null;
    inviteTool = '';
    await load();
    announce(result.code ? 'Convite criado. Agora é só enviar pelo WhatsApp.' : 'Convite atualizado.');
  }
  if (form.id === 'site-edit') {
    const removed = new Set(values.getAll('remove_gallery'));
    const gallery = data.settings.gallery.filter((_, index) => !removed.has(String(index)));
    const files = values.getAll('gallery').filter(file => file.size);
    if (files.length + gallery.length > data.galleryLimit) throw new Error('A galeria comporta até ' + data.galleryLimit + ' fotos. Remova algumas antes de adicionar novas.');
    announce(files.length || info.cover?.size ? 'Enviando fotos…' : 'Salvando…');
    const cover = await upload(info.cover) || (values.has('remove_cover') ? '' : data.settings.cover);
    for (const file of files) gallery.push(await upload(file));
    const fields = Object.fromEntries(siteFields.map(key => [key, info[key] ?? '']));
    let share = cover === data.settings.cover ? data.settings.share || '' : '';
    if (info.cover?.size) share = await shareImage(info.cover).catch(() => '');
    await api('/bride/settings', { ...fields, cover, gallery, share });
    state.couple = (await api('/state')).couple;
    await load();
    announce('Site atualizado.');
  }
  if (form.id === 'gift-edit') {
    const category = info.gift_category === '__new__' ? info.new_category : info.gift_category;
    if (!String(category || '').trim()) throw new Error('Escolha ou crie uma categoria.');
    const amount = Math.round(Number(String(info.amount).replace(',', '.')) * 100);
    if (!Number.isFinite(amount)) throw new Error('Informe um valor válido.');
    const picture = await upload(info.photo) || (values.has('remove_photo') ? '' : editing?.photo || '');
    const active = values.has('active');
    const quota = Number(info.quota || 0);
    if (!Number.isInteger(quota) || quota < 0) throw new Error('Informe uma quantidade inteira (0 = sem limite).');
    await api('/bride/gifts', { id: Number(form.dataset.id) || 0, title: info.title, category, description: info.description,
      photo: picture, amount, active, kind: info.kind, quota });
    editing = null;
    giftTool = false;
    await load();
    announce(active ? 'Presente publicado na lista.' : 'Presente salvo como oculto.');
  }
  if (form.id === 'payments-edit') {
    const result = await api('/admin/payments', { handle: info.handle });
    await load();
    announce(result.live ? 'InfiniteTag salva. A cobrança real está ativa.' : 'InfiniteTag salva.');
  }
  if (form.id === 'attribution-edit') {
    await api('/admin/attribution', info);
    state.attribution = (await api('/state')).attribution;
    await load();
    announce('Rodapé atualizado.');
  }
  if (form.id === 'bride-account') {
    await api('/admin/bride', info);
    await load();
    announce('Acesso salvo.');
  }
}

function closeMenus(except) {
  document.querySelectorAll('details.menu[open]').forEach(menu => { if (menu !== except) menu.removeAttribute('open'); });
}

async function act(button) {
  const id = button.dataset.id;
  switch (button.dataset.action) {
    case 'logout': {
      const area = restricted[route()];
      await api('/logout', {});
      Object.assign(state, { role: '', profile: null });
      data = null;
      editing = null;
      previewing = false;
      mode = 'home';
      if (!area) go('inicio');
      await load();
      break;
    }
    case 'menu': {
      const header = document.querySelector('#site-header');
      const open = header.classList.toggle('menu-open');
      button.setAttribute('aria-expanded', String(open));
      button.innerHTML = icon(open ? 'close' : 'menu');
      break;
    }
    case 'demo-code': {
      const field = document.querySelector('#code');
      field.value = 'MARINA27';
      field.focus();
      break;
    }
    case 'demo-profile': {
      const form = document.querySelector('#profile');
      form.elements.name.value = 'Mariana Costa';
      form.elements.phone.value = '(11) 90000-0099';
      form.elements.attendance.value = 'yes';
      companionDraft = ['Felipe Gomes', 'Lucas Gomes', 'Lívia Gomes'].slice(0, state.profile.capacity - 1)
        .map((name, index) => ({ name, status: index === 2 ? 'later' : 'yes' }));
      document.querySelector('#companions').outerHTML = companionFields();
      break;
    }
    case 'add-companion':
    case 'remove-companion': {
      companionDraft = readCompanions(document.querySelector('#profile'));
      if (button.dataset.action === 'remove-companion') companionDraft.splice(Number(id), 1);
      else if (companionDraft.length < state.profile.capacity - 1) companionDraft.push({ name: '', status: 'later' });
      document.querySelector('#companions').outerHTML = companionFields();
      if (button.dataset.action === 'add-companion') document.querySelector('#companions fieldset:last-of-type input')?.focus();
      break;
    }
    case 'lightbox':
      lightboxIndex = Number(id);
      renderLightbox();
      break;
    case 'lightbox-step': {
      const total = data.settings.gallery.length;
      lightboxIndex = (lightboxIndex + Number(button.dataset.value) + total) % total;
      renderLightbox();
      break;
    }
    case 'profile':
      if (previewing) return previewBlocked();
      mode = 'profile';
      renderProfile();
      window.scrollTo(0, 0);
      break;
    case 'home':
      mode = 'home';
      await load();
      window.scrollTo(0, 0);
      break;
    case 'ics':
      downloadIcs(data.settings);
      break;
    case 'gift-category':
      giftFilters.category = button.dataset.value;
      document.querySelectorAll('.store-filters + .pills .pill, .pills .pill[data-action="gift-category"]').forEach(pill =>
        pill.classList.toggle('active', pill.dataset.value === giftFilters.category));
      document.querySelector('#gift-results').innerHTML = giftCards();
      break;
    case 'clear-gift-filters':
      giftFilters = { search: '', category: '', price: '', order: 'default' };
      renderWedding();
      break;
    case 'gift':
      renderGift(Number(id));
      break;
    case 'pick-amount': {
      const form = button.closest('form');
      form.elements.amount.value = (Number(button.dataset.value) / 100).toFixed(2);
      form.querySelectorAll('.chip').forEach(chip => chip.classList.toggle('selected', chip === button));
      break;
    }
    case 'close':
      dialog()?.close();
      break;
    case 'start-payment': {
      if (previewing) return previewBlocked();
      const result = await api('/orders', { id, gift: Number(button.dataset.gift) });
      if (result.url.startsWith('/')) await renderCheckout(id);
      else location.assign(result.url);
      break;
    }
    case 'refresh-order':
      await renderCheckout(id);
      break;
    case 'preview':
      previewing = true;
      if (route() === 'inicio') await load(); else go('inicio');
      window.scrollTo(0, 0);
      break;
    case 'exit-preview':
      previewing = false;
      go('painel-dos-noivos');
      break;
    case 'test-infinitepay': {
      const result = await api('/admin/infinitepay-test', {});
      const area = document.querySelector('#infinitepay-test-result');
      if (area) area.innerHTML = '<p class="alert success">' + icon('check') + 'Conexão validada. <a target="_blank" rel="noopener noreferrer" href="' +
        s(result.url) + '">Abrir o link de R$ 1,00</a></p>';
      break;
    }
    case 'tab':
      if (state.role === 'admin') break;
      tab = button.dataset.tab;
      editing = null;
      inviteTool = '';
      giftTool = false;
      renderBride();
      window.scrollTo(0, 0);
      break;
    case 'invite-tool':
      editing = null;
      inviteTool = inviteTool === button.dataset.tool ? '' : button.dataset.tool;
      renderBride();
      document.querySelector('#invite-tool-panel')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      document.querySelector('#invite-tool-panel input, #invite-tool-panel textarea')?.focus({ preventScroll: true });
      break;
    case 'new-gift':
      editing = null;
      giftTool = true;
      renderBride();
      document.querySelector('#gift-edit input')?.focus();
      break;
    case 'edit':
      closeMenus();
      editing = data[tab].find(item => String(item.id) === id);
      if (tab === 'invites') inviteTool = 'single';
      if (tab === 'gifts') giftTool = true;
      renderBride();
      document.querySelector('.tool-card')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      document.querySelector('.tool-card input')?.focus({ preventScroll: true });
      break;
    case 'cancel-edit':
      editing = null;
      inviteTool = '';
      giftTool = false;
      renderBride();
      break;
    case 'delete': {
      const gift = tab === 'gifts';
      if (!confirm('Excluir ' + (gift ? 'este presente' : 'este convite') + '? Esta ação não pode ser desfeita.')) break;
      await api(gift ? '/bride/gifts/delete' : '/bride/invites/delete', { id: Number(id) });
      selectedInvites.delete(id);
      editing = null;
      inviteTool = '';
      giftTool = false;
      await load();
      announce(gift ? 'Presente excluído.' : 'Convite excluído.');
      break;
    }
    case 'reload':
      await load();
      announce('Dados atualizados.');
      break;
    case 'csv':
      exportGuests();
      break;
    case 'pick-color': {
      const field = document.querySelector('[name="accent"]');
      field.value = button.dataset.value;
      document.querySelectorAll('.swatch').forEach(swatch => swatch.classList.toggle('active', swatch === button));
      applyAccent(button.dataset.value);
      break;
    }
    case 'presentation': {
      const on = button.dataset.value === 'on';
      if (!on && !confirm('Encerrar a apresentação? Todos os convidados, presentes e recados fictícios serão apagados.')) break;
      await api('/admin/presentation', { active: on });
      Object.assign(state, await api('/state'));
      await load();
      announce(on ? 'Modo apresentação ligado. Abra o site com o código MARINA27.' : 'Apresentação encerrada. Os dados fictícios foram apagados.');
      break;
    }
    case 'invite-filter':
      inviteFilter = button.dataset.value;
      renderBride();
      break;
    case 'clear-selection':
      selectedInvites.clear();
      renderBride();
      break;
    case 'copy-link': {
      closeMenus();
      const row = data.invites.find(item => String(item.id) === id);
      if (!row) break;
      try { await navigator.clipboard.writeText(inviteMessage(row)); announce('Convite copiado. Cole no WhatsApp, e-mail ou onde preferir.'); }
      catch { prompt('Copie o convite:', inviteLink(row)); }
      break;
    }
    case 'message-action': {
      if (button.dataset.value === 'delete' && !confirm('Apagar este recado? Esta ação não pode ser desfeita.')) break;
      await api('/bride/messages', { id: Number(id), action: button.dataset.value });
      await load();
      announce({ hide: 'Recado ocultado do mural.', show: 'Recado visível no mural.', delete: 'Recado apagado.' }[button.dataset.value]);
      break;
    }
    case 'print':
      closeMenus();
      downloadCards(data.invites.filter(invite => invite.active && String(invite.id) === id));
      break;
    case 'print-all':
      downloadCards(data.invites.filter(invite => invite.active).reverse());
      break;
    case 'print-selected':
      downloadCards(data.invites.filter(invite => invite.active && selectedInvites.has(String(invite.id))).reverse());
      break;
  }
}

/* ---------- Eventos ---------- */
app.addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  if (button) button.disabled = true;
  try { await submit(event.target); }
  catch (error) { announce(error.message, true); }
  finally { if (button) button.disabled = false; }
});
app.addEventListener('click', async event => {
  const menu = event.target.closest('details.menu');
  closeMenus(menu);
  if (event.target.closest('.site-nav a')) document.querySelector('#site-header')?.classList.remove('menu-open');
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  button.disabled = true;
  try { await act(button); }
  catch (error) { announce(error.message, true); }
  finally { button.disabled = false; }
});
// Clique no fundo escurecido fecha o diálogo.
app.addEventListener('click', event => {
  if (!(event.target instanceof HTMLDialogElement) || !event.clientX) return;
  const box = event.target.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) event.target.close();
});
document.addEventListener('keydown', event => {
  if (!dialog()?.open || !dialog().classList.contains('lightbox-dialog')) return;
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    const total = data.settings.gallery.length;
    lightboxIndex = (lightboxIndex + (event.key === 'ArrowRight' ? 1 : -1) + total) % total;
    renderLightbox();
  }
});
function updateGifts(event) {
  const field = event.target;
  const results = document.querySelector('#gift-results');
  if (results && field.closest('.store-filters') && Object.hasOwn(giftFilters, field.name)) {
    giftFilters[field.name] = field.value;
    results.innerHTML = giftCards();
  }
}
app.addEventListener('input', event => {
  if (event.target.name === 'invite_search') {
    inviteSearch = event.target.value;
    document.querySelector('#invite-records').innerHTML = inviteRows(data.invites.filter(inviteMatches));
  }
  if (event.target.name === 'rows') batchDraft = event.target.value;
  if (event.target.name === 'print_address') printAddress = event.target.value;
  if (event.target.name === 'accent') {
    applyAccent(event.target.value);
    document.querySelectorAll('.swatch').forEach(swatch => swatch.classList.remove('active'));
  }
  if (event.target.name === 'amount' && event.target.closest('.amount-picker')) {
    const cents = Math.round(Number(String(event.target.value).replace(',', '.')) * 100);
    event.target.closest('form').querySelectorAll('.chip').forEach(chip => chip.classList.toggle('selected', Number(chip.dataset.value) === cents));
  }
  updateGifts(event);
});
app.addEventListener('change', event => {
  updateGifts(event);
  const target = event.target;
  if (target.type === 'file' && target.closest('.upload')) {
    const count = target.files.length;
    target.closest('.upload').querySelector('span').textContent = count ? (count === 1 ? target.files[0].name : count + ' fotos escolhidas') : 'Escolher foto';
    target.closest('.upload').classList.toggle('chosen', count > 0);
  }
  if (target.name === 'gift_category') {
    const field = document.querySelector('#new-category-field');
    field.hidden = target.value !== '__new__';
    const input = field.querySelector('input');
    input.required = !field.hidden;
    if (input.required) input.focus();
  }
  if (['gallery', 'remove_gallery'].includes(target.name)) {
    const form = target.form;
    const values = new FormData(form);
    const count = data.settings.gallery.length - values.getAll('remove_gallery').length +
      values.getAll('gallery').filter(file => file.size).length;
    form.querySelector('#gallery-count').textContent = count + ' de ' + data.galleryLimit + ' fotos' +
      (count > data.galleryLimit ? ' · Remova algumas para salvar.' : '');
  }
  if (target.name !== 'select_invite') return;
  if (target.checked) selectedInvites.add(target.value);
  else selectedInvites.delete(target.value);
  document.querySelector('#invite-selection').innerHTML = selectionActions();
});
app.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement) {
    event.target.hidden = true;
    event.target.closest('.gift-media')?.classList.add('no-photo');
  }
}, true);
window.addEventListener('hashchange', async () => {
  mode = 'home';
  editing = null;
  try { await load(); } catch (error) { announce(error.message, true); }
  window.scrollTo(0, 0);
});

/* ---------- Início ---------- */
try {
  state = await api('/state');
  applyAccent(state.couple.accent);
  const query = new URLSearchParams(location.search);
  const area = query.get('area');
  const code = query.get('convite');
  if (query.has('pedido')) {
    // Retorno do checkout da InfinitePay: guarda os dados para conferir o pagamento no servidor.
    checkoutReturn = Object.fromEntries(['pedido', 'order_nsu', 'transaction_nsu', 'slug', 'receipt_url', 'capture_method']
      .map(key => [key, query.get(key) || '']));
    history.replaceState(null, '', '/#/checkout/' + checkoutReturn.pedido);
  } else if (area) {
    history.replaceState(null, '', '/#/' + (area === 'admin' ? 'gestao-admin' : 'painel-dos-noivos'));
  } else if (code) {
    history.replaceState(null, '', '/#/inicio');
  }
  if (code) {
    try { await enterWithCode(code); }
    catch (error) { renderGate(code); announce(error.message, true); }
  } else {
    await load();
  }
} catch (error) {
  app.innerHTML = '<main class="container page"><h1>Convite indisponível</h1><p>' + s(error.message) + '</p><a class="btn btn-primary" href="/">Tentar novamente</a></main>';
}
