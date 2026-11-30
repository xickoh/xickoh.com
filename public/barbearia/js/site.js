import {
  load, save, SERVICES, BARBERS, WEEKDAYS, MONTHS, dayInfo, nextFree, iso, parseISO,
  addDays, today, eur, fmtDate, newInvoice, nextId, toMin, toHHMM, round2, workSegments, onVacation,
} from './db.js';
import { $, $$, esc, toast, openModal, closeModal, snip, sound, store, productArt, svcArt, invoiceDoc } from './ui.js';
import { renderAdmin } from './admin.js';
import { initFx, smokeBurst } from './fx.js';
import { initWall, setCuts } from './wall.js';
import { CUT_LIST, PAGE_CREDITS } from './cortes.js';

const db = () => load();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ============ pré-carregamento ============
function hidePreloader() {
  const p = $('#preloader');
  if (!p) return;
  p.classList.add('done');
  setTimeout(() => p.remove(), 450);
}
window.addEventListener('load', () => setTimeout(hidePreloader, reduced ? 0 : 1150));
setTimeout(hidePreloader, 3000);

// ============ som ============
const soundBtn = $('#sound-btn');
soundBtn.setAttribute('aria-pressed', String(sound.on));
soundBtn.addEventListener('click', () => {
  sound.on = !sound.on;
  store.set('jkm.sound', sound.on);
  soundBtn.setAttribute('aria-pressed', String(sound.on));
  toast(sound.on ? 'Som da tesoura ligado' : 'Som desligado');
  snip();
});

// ============ botão bigode ============
// A navalha corta o botão na largura toda, ao meio do bigode e do texto; a metade de baixo de cada um cai a desvanecer.
function fallPiece(el, r) {
  const isSvg = el.classList.contains('stache-svg');
  const clone = isSvg ? el.cloneNode(true) : document.createElement('span');
  if (isSvg) clone.setAttribute('class', 'piece-fall piece-svg frozen');
  else { clone.className = 'piece-fall piece-label'; clone.textContent = el.textContent; }
  clone.setAttribute('aria-hidden', 'true');
  clone.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;--p:${el.style.getPropertyValue('--p')}`;
  document.body.appendChild(clone);
  const dist = innerHeight - r.top + 90;
  const rot = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 10);
  const dx = (Math.random() - 0.5) * 50;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    clone.style.transition = 'transform 1.2s cubic-bezier(.45,0,.85,.45), opacity 1s .25s ease-in';
    clone.style.transform = `translate(${dx}px, ${dist}px) rotate(${rot}deg)`;
    clone.style.opacity = '0';
  }));
  setTimeout(() => clone.remove(), 1600);
}

function stacheButton() {
  const btn = $('#stache-btn');
  const label = btn.querySelector('.stache-label');
  const svg = btn.querySelector('.stache-svg');
  btn.addEventListener('click', () => {
    if (btn.classList.contains('cutting')) return;
    const br = btn.getBoundingClientRect(), sr = svg.getBoundingClientRect(), lr = label.getBoundingClientRect();
    const cy = sr.top + sr.height / 2; // o corte passa a meio do bigode, que está centrado no botão
    btn.style.setProperty('--cut-y', `${(cy - br.top).toFixed(1)}px`);
    svg.style.setProperty('--p', `${(((cy - sr.top) / sr.height) * 100).toFixed(1)}%`);
    label.style.setProperty('--p', `${(((cy - lr.top) / lr.height) * 100).toFixed(1)}%`);
    btn.classList.add('cutting');
    snip(2);
    setTimeout(() => {
      btn.classList.add('is-cut');
      if (!reduced) { fallPiece(label, lr); fallPiece(svg, sr); }
    }, reduced ? 0 : 480);
    setTimeout(() => { $('#marcar').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); }, reduced ? 0 : 900);
    setTimeout(() => {
      btn.classList.remove('cutting', 'is-cut');
      [label, svg].forEach((el) => { el.classList.add('back'); setTimeout(() => el.classList.remove('back'), 600); });
    }, 2200);
  });
}

// ============ faixa de informação e próxima vaga ============
const SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function openNow(D) {
  const now = new Date();
  const ds = iso(now), m = now.getHours() * 60 + now.getMinutes();
  const ends = BARBERS.filter((b) => !onVacation(D, b.id, ds))
    .flatMap((b) => workSegments(D, b.id, ds)).filter(([a, e]) => m >= a && m < e).map(([, e]) => e);
  if (ends.length) return { open: true, until: toHHMM(Math.max(...ends)) };
  for (let i = 0; i < 14; i++) {
    const d = addDays(today(), i), dd = iso(d);
    const starts = BARBERS.filter((b) => !onVacation(D, b.id, dd))
      .flatMap((b) => workSegments(D, b.id, dd)).map(([a]) => a).filter((a) => i > 0 || a > m);
    if (starts.length) return { open: false, next: `${i === 0 ? 'hoje' : i === 1 ? 'amanhã' : WEEKDAYS[d.getDay()].toLowerCase()} às ${toHHMM(Math.min(...starts))}` };
  }
  return { open: false, next: null };
}

function firstSlot(D) {
  return BARBERS.map((b) => ({ b, nf: nextFree(D, b.id, 'cabelo') })).filter((x) => x.nf)
    .sort((x, y) => (x.nf.date + x.nf.time).localeCompare(y.nf.date + y.nf.time))[0];
}

function daysSummary(D) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const on = order.filter((wd) => BARBERS.some((b) => D.schedule[b.id][wd].on));
  const runs = [];
  for (const wd of on) {
    const last = runs.at(-1);
    if (last && order.indexOf(wd) === order.indexOf(last.at(-1)) + 1) last.push(wd); else runs.push([wd]);
  }
  const days = runs.map((r) => (r.length > 2 ? `${SHORT[r[0]]} a ${SHORT[r.at(-1)]}` : r.map((x) => SHORT[x]).join(', '))).join(', ');
  const solo = on.map((wd) => ({ wd, who: BARBERS.filter((b) => D.schedule[b.id][wd].on) })).filter((x) => x.who.length === 1)
    .map((x) => `${SHORT[x.wd]} só com o ${x.who[0].name}`);
  return { days, solo: solo.join(' · ') || 'Os dois barbeiros todos os dias' };
}

function renderInfo() {
  const D = db();
  const st = openNow(D);
  const fs = firstSlot(D);
  const sum = daysSummary(D);
  $('#info-band').innerHTML = `
    <div class="info-item"><small>Agora</small><b><span class="status-dot${st.open ? ' open' : ''}"></span>${st.open ? `Aberto até às ${st.until}` : 'Fechado'}</b><span>${st.open ? 'Sem marcação, espera-se pela vez' : st.next ? `Abre ${st.next}` : 'Sem horário definido'}</span></div>
    <div class="info-item"><small>Próxima vaga</small><b>${fs ? `${relDay(fs.nf.date)} às ${fs.nf.time}` : 'Sem vagas'}</b><span>${fs ? `com o ${fs.b.name} · <a href="#marcar">marcar</a>` : 'Liga para o 22 000 0000'}</span></div>
    <div class="info-item"><small>Dias</small><b>${sum.days}</b><span>${sum.solo}</span></div>
    <div class="info-item"><small>Pagamento</small><b>Numerário, MB WAY ou cartão</b><span>Na loja online também Multibanco</span></div>`;
  $('#next-slot').innerHTML = fs ? `<small>Próxima vaga</small><b>${relDay(fs.nf.date)} às ${fs.nf.time} com o ${fs.b.name}</b>` : '<small>Agenda cheia</small><b>Liga para o 22 000 0000</b>';
}

// ============ notas (serviços) ============
const WORDS = { 8: 'Oito euros', 12: 'Doze euros', 18: 'Dezoito euros' };
const INCLUDES = {
  cabelo: ['Lavagem', 'Corte à máquina e à tesoura', 'Acabamento à navalha na nuca', 'Penteado com pomada'],
  barba: ['Toalha quente', 'Barbear ou aparar à navalha', 'Contornos e bigode', 'Óleo de barba'],
  combo: ['Tudo o que o corte inclui', 'Tudo o que a barba inclui', 'Toalha fria no fim'],
};

// Guilhoché: rosetas (hipotrocoides) e ondas finas, como nas notas a sério.
function guilloche(i, back = false) {
  const rose = (cx, cy, R, r, d, turns, op) => {
    let dd = '';
    const n = 900;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2 * turns;
      const x = cx + (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t);
      const y = cy + (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t);
      dd += `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return `<path d="${dd}" fill="none" stroke="#2f4d35" stroke-width=".45" opacity="${op}"/>`;
  };
  let waves = '';
  for (let k = 0; k < 16; k++) {
    let dd = '';
    for (let x = 0; x <= 410; x += 4) dd += `${x ? 'L' : 'M'}${x} ${(150 + k * 2.4 + Math.sin(x / 22 + k * 0.4 + i) * 7).toFixed(1)}`;
    waves += `<path d="${dd}" fill="none" stroke="#2f4d35" stroke-width=".35" opacity=".28"/>`;
  }
  const roses = back
    ? rose(205, 100, 60, 13 + i, 30, 13, 0.18) + rose(60, 160, 34, 7, 16, 7, 0.22)
    : rose(295, 100, 64, 12 + i, 34, 12, 0.22) + rose(48, 46, 30, 7, 15, 7, 0.25) + rose(380, 168, 26, 6, 12, 6, 0.3);
  return `<svg class="guil" viewBox="0 0 410 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${waves}${roses}</svg>`;
}

function notes() {
  const micro = 'BANDIDO BONITO É BANDIDO FELIZ · '.repeat(8);
  $('#notes').innerHTML = SERVICES.map((s, i) => {
    const serial = `JK ${String(19830 + s.price * 37).padStart(6, '0')} ${'ABC'[i]}`;
    return `
    <div class="note-wrap" tabindex="0" data-svc="${s.id}" aria-label="${s.name}, ${eur(s.price)}">
      <div class="note-inner">
        <div class="note-face note-front" aria-hidden="true">
          ${guilloche(i)}
          <span class="frame"></span>
          <span class="micro top">${micro}</span>
          <span class="bank">Banco Johnny King · Aldoar</span>
          <span class="serial a">${serial}</span>
          <span class="denom tl">${s.price}€</span>
          <span class="words">${WORDS[s.price] ?? ''}</span>
          <span class="svc">${s.name}</span>
          <span class="thread"><span>${'JKM · '.repeat(12)}</span></span>
          <span class="portrait"><img src="img/joao-retrato.jpg" alt="" loading="lazy"></span>
          <span class="seal">JKM<br>${new Date().getFullYear()}</span>
          <span class="sign">Johnny King</span>
          <span class="denom br">${s.price}</span>
          <span class="micro">${micro}</span>
        </div>
        <div class="note-face note-back">
          ${guilloche(i, true)}
          <span class="frame"></span>
          <span class="micro top">${micro}</span>
          <div class="back-in">
            <div><h3>${s.name}</h3><p>${s.desc}</p><ul>${INCLUDES[s.id].map((x) => `<li>${x}</li>`).join('')}</ul></div>
            <div class="back-side"><span class="big">${s.price}€</span><span class="meta">${s.dur} minutos<br>João ou Bruno</span><button class="btn btn-mint" data-book="${s.id}">Marcar este</button></div>
          </div>
          <span class="micro">${micro}</span>
        </div>
      </div>
    </div>`;
  }).join('');
  $('#notes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-book]');
    if (b) {
      e.stopPropagation();
      booking.service = b.dataset.book;
      booking.step = booking.barber ? 3 : 1;
      renderBooking();
      $('#marcar').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const n = e.target.closest('.note-wrap');
    if (n && matchMedia('(hover: none)').matches) n.classList.toggle('flipped');
  });
  $('#notes').addEventListener('keydown', (e) => {
    const n = e.target.closest('.note-wrap');
    if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); n.classList.toggle('flipped'); }
  });
}

// ============ marcação ============
const booking = { step: 1, barber: null, service: null, date: null, time: null, month: null, lastAppt: null, ref: null };

const relDay = (ds) => {
  const diff = Math.round((parseISO(ds) - today()) / 864e5);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'amanhã';
  return fmtDate(ds, { weekday: 'short', day: 'numeric', month: 'short' });
};

function renderRef() {
  const el = $('#ref-chip');
  el.hidden = !booking.ref;
  if (booking.ref) el.innerHTML = `Corte pedido: <b>${esc(booking.ref)}</b><button type="button" data-clear-ref aria-label="Tirar o corte pedido">✕</button>`;
}

// "Quero este corte": escolhe o serviço certo e leva à marcação com o corte anexado.
function wantCut(c) {
  booking.ref = c.name;
  booking.service = c.service ?? 'cabelo';
  booking.date = null; booking.month = null; booking.time = null;
  booking.step = booking.barber ? 3 : 1;
  renderBooking();
  $('#marcar').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  toast(`Corte «${c.name}» anexado à marcação.`);
}

function renderCrumbs() {
  const b = BARBERS.find((x) => x.id === booking.barber);
  const s = SERVICES.find((x) => x.id === booking.service);
  const items = [
    ['Barbeiro', b?.name],
    ['Serviço', s?.short],
    ['Dia e hora', booking.date && booking.time ? `${relDay(booking.date)}, ${booking.time}` : null],
    ['Os teus dados', null],
  ];
  $('#crumbs').innerHTML = items.map(([label, val], i) => {
    const n = i + 1;
    const state = booking.step === 5 ? 'done' : n === booking.step ? 'active' : n < booking.step ? 'done' : '';
    return `<li><button class="crumb ${state}" data-go="${n}" ${state === 'done' && booking.step !== 5 ? '' : 'disabled'}><span class="n">${state === 'done' ? '✓' : n}</span>${val ? esc(val) : label}</button></li>`;
  }).join('');
}

// Ao mudar de passo, traz o formulário para o topo do ecrã (sobretudo no telemóvel, onde ficava a meio).
function focusBooking() {
  const el = $('#booking');
  const r = el.getBoundingClientRect();
  if (r.top < 60 || r.top > innerHeight * 0.35) el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
}

function renderBooking() {
  if (booking.shownStep != null && booking.shownStep !== booking.step) requestAnimationFrame(focusBooking);
  booking.shownStep = booking.step;
  renderCrumbs();
  renderRef();
  const stage = $('#step-stage');
  const D = db();
  if (booking.step === 1) {
    stage.innerHTML = `<div class="step"><h3>Quem te corta o cabelo?</h3><div class="barbers">${BARBERS.map((b) => {
      const nf = nextFree(D, b.id, booking.service ?? 'cabelo');
      return `<button class="barber-card" data-barber="${b.id}">
        <span class="card-art">${b.photo ? `<img src="${b.photo}" alt="">` : `<b>${b.name[0]}</b><svg viewBox="0 0 200 70"><use href="#i-stache"/></svg>`}</span>
        <span class="card-body"><em>${b.title}</em><strong>${b.name}</strong><p>${b.bio}</p>
        <span class="next">${nf ? `Próxima vaga: <b>${relDay(nf.date)} às ${nf.time}</b>` : 'Sem vagas nas próximas semanas'}</span></span>
      </button>`;
    }).join('')}</div></div>`;
  } else if (booking.step === 2) {
    stage.innerHTML = `<div class="step"><h3>O que vai ser?</h3><div class="svc-opts">${SERVICES.map((s) => `
      <button class="svc-opt" data-service="${s.id}">${svcArt[s.id]}<strong>${s.name}</strong><span class="price">${s.price}€</span><small>${s.dur} minutos</small></button>`).join('')}</div></div>`;
  } else if (booking.step === 3) {
    renderWhen(stage);
  } else if (booking.step === 4) {
    const b = BARBERS.find((x) => x.id === booking.barber), s = SERVICES.find((x) => x.id === booking.service);
    const saved = store.get('jkm.me', {});
    stage.innerHTML = `<div class="step details">
      <form id="book-form" novalidate>
        <h3>Como te chamas?</h3>
        <div class="field"><label for="bk-name">Nome</label><input id="bk-name" autocomplete="name" required placeholder="Ex.: Rui Moreira" value="${esc(saved.name ?? '')}"></div>
        <div class="field"><label for="bk-phone">Telemóvel</label><input id="bk-phone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="9X XXX XXXX" value="${esc(saved.phone ?? '')}"></div>
        <button class="btn btn-mint" type="submit">Confirmar marcação</button>
        <p class="lede" style="font-size:.85rem">Recebes um SMS de lembrete na véspera (simulado no protótipo).</p>
      </form>
      <div class="ticket-wrap">${ticketHtml(b, s)}</div>
    </div>`;
    $('#bk-name').focus({ preventScroll: true });
  } else if (booking.step === 5) {
    const b = BARBERS.find((x) => x.id === booking.barber), s = SERVICES.find((x) => x.id === booking.service);
    stage.innerHTML = `<div class="step details">
      <div><h3>Está marcado, ${esc(booking.lastAppt.client.split(' ')[0])}.</h3>
        <p class="lede">O ${b.name} fica à tua espera ${relDay(booking.date)} às ${booking.time}. Se não puderes vir, liga para o 22 000 0000.</p>
        <div class="done-actions">
          <button class="btn btn-mint" id="bk-again">Fazer outra marcação</button>
          <button class="btn btn-ghost" id="bk-admin">Ver na agenda (admin)</button>
        </div>
      </div>
      ${ticketHtml(b, s, true)}
    </div>`;
    requestAnimationFrame(() => { $('.stamp').classList.add('hit'); $('.ticket').classList.add('shake'); snip(1); setTimeout(() => smokeBurst($('.stamp')), 350); });
  }
}

function ticketHtml(b, s, stamped = false) {
  return `<div class="ticket">
    <h4>Senha de cadeira</h4>
    <dl><dt>Barbeiro</dt><dd>${b.name}</dd><dt>Serviço</dt><dd>${s.name}</dd>
    <dt>Dia</dt><dd>${fmtDate(booking.date, { weekday: 'long', day: 'numeric', month: 'long' })}</dd><dt>Hora</dt><dd>${booking.time}</dd><dt>Duração</dt><dd>${s.dur} min</dd>${booking.ref ? `<dt>Corte</dt><dd>${esc(booking.ref)}</dd>` : ''}</dl>
    <div class="total"><span>A pagar na casa</span><b>${eur(s.price)}</b></div>
    ${stamped ? '<span class="stamp">Marcado</span>' : ''}
  </div>`;
}

function renderWhen(stage) {
  const D = db();
  if (!booking.date) {
    const nf = nextFree(D, booking.barber, booking.service);
    booking.date = nf?.date ?? iso(today());
  }
  if (!booking.month) { const d = parseISO(booking.date); booking.month = new Date(d.getFullYear(), d.getMonth(), 1); }
  const m = booking.month;
  const t0 = today();
  const first = new Date(m.getFullYear(), m.getMonth(), 1);
  const daysIn = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // semana começa à segunda
  const minMonth = new Date(t0.getFullYear(), t0.getMonth(), 1);
  const maxMonth = new Date(t0.getFullYear(), t0.getMonth() + 2, 1);

  let cells = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => `<span class="cal-dow">${d}</span>`).join('');
  cells += '<span class="cal-day blank"></span>'.repeat(lead);
  for (let d = 1; d <= daysIn; d++) {
    const ds = iso(new Date(m.getFullYear(), m.getMonth(), d));
    const info = dayInfo(D, booking.barber, ds, booking.service);
    const clickable = info.status === 'free' || info.status === 'few';
    const label = { free: 'com vagas', few: 'poucas vagas', full: 'cheio', closed: 'fechado', vacation: 'férias', past: 'passado' }[info.status];
    cells += `<button class="cal-day ${info.status}${ds === booking.date ? ' sel' : ''}${ds === iso(t0) ? ' today' : ''}" data-date="${ds}" ${clickable ? '' : 'disabled'} aria-label="${d}, ${label}">${d}${['free', 'few', 'full'].includes(info.status) ? '<span class="dot"></span>' : ''}</button>`;
  }

  const info = dayInfo(D, booking.barber, booking.date, booking.service);
  const morning = info.slots.filter((s) => toMin(s) < 13 * 60), afternoon = info.slots.filter((s) => toMin(s) >= 13 * 60);
  const group = (title, list) => list.length ? `<p class="slot-group">${title}</p><div class="slots">${list.map((s) => `<button class="slot${s === booking.time ? ' sel' : ''}" data-time="${s}">${s}</button>`).join('')}</div>` : '';
  const b = BARBERS.find((x) => x.id === booking.barber);

  stage.innerHTML = `<div class="step step-when"><h3>Quando dá jeito?</h3><div class="when">
    <div>
      <div class="cal-head">
        <button class="icon-btn" data-month="-1" ${m <= minMonth ? 'disabled' : ''} aria-label="Mês anterior">‹</button>
        <h4>${MONTHS[m.getMonth()]} ${m.getFullYear()}</h4>
        <button class="icon-btn" data-month="1" ${m >= maxMonth ? 'disabled' : ''} aria-label="Mês seguinte">›</button>
      </div>
      <div class="cal-grid">${cells}</div>
      <div class="legend"><span><i style="background:var(--mint)"></i>Com vagas</span><span><i style="box-shadow:inset 0 0 0 1.5px var(--mint)"></i>Poucas vagas</span><span><i style="background:#56605a"></i>Cheio</span><span><i style="background:var(--muted);opacity:.4"></i>Fechado</span></div>
    </div>
    <div>
      <p class="slots-head">${fmtDate(booking.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <p class="slots-sub">${info.slots.length ? `${info.slots.length} ${info.slots.length === 1 ? 'hora livre' : 'horas livres'} com o ${b.name}` : 'Sem horas livres neste dia.'}</p>
      ${group('Manhã', morning)}${group('Tarde', afternoon)}
    </div>
  </div></div>`;
}

function bookingEvents() {
  $('#booking').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.go) { booking.step = Number(t.dataset.go); if (booking.step <= 3) booking.time = null; renderBooking(); return; }
    if (t.dataset.barber) {
      t.classList.add('picked');
      booking.barber = t.dataset.barber; booking.date = null; booking.month = null; booking.time = null;
      setTimeout(() => { booking.step = booking.service ? 3 : 2; renderBooking(); }, reduced ? 0 : 420);
      return;
    }
    if (t.dataset.service) { booking.service = t.dataset.service; booking.date = null; booking.month = null; booking.step = 3; renderBooking(); return; }
    if (t.dataset.month) {
      const m = booking.month;
      booking.month = new Date(m.getFullYear(), m.getMonth() + Number(t.dataset.month), 1);
      renderBooking(); return;
    }
    if (t.dataset.date) {
      booking.date = t.dataset.date; booking.time = null; renderBooking();
      if (matchMedia('(max-width: 700px)').matches) $('.slots-head')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
      return;
    }
    if (t.dataset.time) { booking.time = t.dataset.time; snip(1); booking.step = 4; renderBooking(); return; }
    if (t.dataset.clearRef !== undefined) { booking.ref = null; renderBooking(); return; }
    if (t.id === 'bk-again') { Object.assign(booking, { step: 1, barber: null, service: null, date: null, time: null, month: null, ref: null }); renderBooking(); return; }
    if (t.id === 'bk-admin') { location.hash = '#admin-marcacoes'; }
  });
  $('#booking').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#bk-name').value.trim(), phone = $('#bk-phone').value.replace(/\s/g, '');
    if (name.length < 2) { toast('Escreve o teu nome.'); $('#bk-name').focus(); return; }
    if (!/^9\d{8}$/.test(phone)) { toast('O telemóvel deve ter 9 dígitos e começar por 9.'); $('#bk-phone').focus(); return; }
    const D = db();
    const info = dayInfo(D, booking.barber, booking.date, booking.service);
    if (!info.slots.includes(booking.time)) { toast('Essa hora acabou de ser ocupada. Escolhe outra.'); booking.step = 3; renderBooking(); return; }
    const s = SERVICES.find((x) => x.id === booking.service);
    const appt = { id: nextId(D, 'a'), barber: booking.barber, service: s.id, dur: s.dur, date: booking.date, time: booking.time,
      client: name, phone: phone.replace(/(\d{2})(\d{3})(\d{4})/, '$1 $2 $3'), status: 'booked', source: 'site', invoiceId: null, isNew: true, note: booking.ref || '' };
    D.appointments.push(appt);
    save();
    store.set('jkm.me', { name, phone });
    booking.lastAppt = appt;
    booking.step = 5;
    renderBooking();
  });
}

// ============ loja ============
let cart = store.get('jkm.cart', {});
let shopCat = 'Tudo';

function renderShop() {
  const D = db();
  const cats = ['Tudo', ...new Set(D.products.map((p) => p.cat))];
  $('#shop-filters').innerHTML = cats.map((c) => `<button class="chip" role="tab" aria-selected="${c === shopCat}" data-cat="${c}">${c}</button>`).join('');
  $('#products').innerHTML = D.products.filter((p) => shopCat === 'Tudo' || p.cat === shopCat).map((p) => {
    const stockTag = p.stock === 0 ? '<span class="stock-tag">Esgotado</span>' : p.stock <= 5 ? `<span class="stock-tag">Últimas ${p.stock}</span>` : '';
    return `<article class="product">
      <div class="product-art">${productArt(p.icon)}${stockTag}</div>
      <div class="product-body"><small>${p.cat}</small><strong>${esc(p.name)}</strong><p>${esc(p.desc)}</p>
        <div class="product-foot"><b>${eur(p.price)}</b><button class="btn btn-mint btn-sm" data-add="${p.id}" ${p.stock === 0 ? 'disabled' : ''}>Adicionar</button></div>
      </div></article>`;
  }).join('');
  renderCart();
}

function cartItems() {
  const D = db();
  return Object.entries(cart).map(([id, qty]) => ({ p: D.products.find((x) => x.id === id), qty })).filter((x) => x.p && x.qty > 0);
}

function renderCart() {
  const items = cartItems();
  const count = items.reduce((s, x) => s + x.qty, 0);
  const total = round2(items.reduce((s, x) => s + x.qty * x.p.price, 0));
  $('#cart-count').textContent = count;
  $('#cart-count').hidden = count === 0;
  $('#cart-total').textContent = eur(total);
  $('#checkout-btn').disabled = count === 0;
  $('#cart-lines').innerHTML = items.length ? items.map(({ p, qty }) => `
    <div class="cart-line"><strong>${esc(p.name)}</strong><b>${eur(p.price * qty)}</b>
      <span class="qty"><button data-dec="${p.id}" aria-label="Menos">−</button>${qty}<button data-inc="${p.id}" aria-label="Mais">+</button></span><small style="color:var(--muted)">${eur(p.price)} / un.</small></div>`).join('')
    : '<p class="cart-empty">O saco está vazio.<br>Escolhe qualquer coisa na loja.</p>';
  store.set('jkm.cart', cart);
}

function addToCart(id) {
  const p = db().products.find((x) => x.id === id);
  if ((cart[id] ?? 0) >= p.stock) { toast(`Só há ${p.stock} em stock.`); return; }
  cart[id] = (cart[id] ?? 0) + 1;
  renderCart();
  const c = $('#cart-count'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
  toast(`${p.name} no saco.`);
}

function shopEvents() {
  $('#shop-filters').addEventListener('click', (e) => { const c = e.target.closest('[data-cat]'); if (c) { shopCat = c.dataset.cat; renderShop(); } });
  $('#products').addEventListener('click', (e) => { const a = e.target.closest('[data-add]'); if (a) addToCart(a.dataset.add); });
  $('#cart-btn').addEventListener('click', () => { $('#cart').hidden = false; });
  $('#cart').addEventListener('click', (e) => {
    if (e.target === $('#cart') || e.target.closest('[data-close="cart"]')) { $('#cart').hidden = true; return; }
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
    if (inc) addToCart(inc.dataset.inc);
    if (dec) { cart[dec.dataset.dec] -= 1; if (cart[dec.dataset.dec] <= 0) delete cart[dec.dataset.dec]; renderCart(); }
  });
  $('#checkout-btn').addEventListener('click', () => { $('#cart').hidden = true; checkout(); });
}

// ============ pagamento ============
function checkout() {
  const items = cartItems();
  const total = round2(items.reduce((s, x) => s + x.qty * x.p.price, 0));
  const me = store.get('jkm.me', {});
  let method = 'mbway';
  const box = openModal(`
    <div class="modal-head"><h3>Pagamento</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>
    <form id="pay-form" novalidate>
      <div class="field"><label for="pay-name">Nome</label><input id="pay-name" required value="${esc(me.name ?? '')}" placeholder="Para a fatura e o levantamento"></div>
      <div class="field"><label for="pay-nif">NIF (opcional)</label><input id="pay-nif" inputmode="numeric" maxlength="9" placeholder="Contribuinte"></div>
      <p class="eyebrow" style="margin-top:1.2rem">Método · ${eur(total)}</p>
      <div class="pay-tabs">
        <button type="button" class="pay-tab" data-method="mbway" aria-pressed="true"><span class="logo-pay mbw">MB WAY</span>Telemóvel</button>
        <button type="button" class="pay-tab" data-method="multibanco" aria-pressed="false"><span class="logo-pay mb">MB</span>Referência</button>
        <button type="button" class="pay-tab" data-method="cartao" aria-pressed="false"><span class="logo-pay">VISA · MC</span>Cartão</button>
      </div>
      <div id="pay-detail"></div>
    </form>`);

  const detail = () => {
    const ref = `${Math.floor(100 + Math.random() * 900)} ${Math.floor(100 + Math.random() * 900)} ${Math.floor(100 + Math.random() * 900)}`;
    $('#pay-detail').innerHTML = {
      mbway: `<div class="field"><label for="pay-phone">Número MB WAY</label><input id="pay-phone" type="tel" inputmode="tel" value="${esc(me.phone ?? '')}" placeholder="9X XXX XXXX"></div>
              <button class="btn btn-mint" style="width:100%" type="submit">Enviar pedido de ${eur(total)}</button>`,
      multibanco: `<dl class="mb-ref"><dt>Entidade</dt><dd>21 312</dd><dt>Referência</dt><dd>${ref}</dd><dt>Valor</dt><dd>${eur(total)}</dd></dl>
              <p class="lede" style="font-size:.85rem">A referência é válida 48 horas. No protótipo, o pagamento é simulado.</p>
              <button class="btn btn-mint" style="width:100%" type="submit">Simular pagamento no multibanco</button>`,
      cartao: `<div class="card-fields"><div class="field"><label for="cc-n">Número do cartão</label><input id="cc-n" inputmode="numeric" value="4242 4242 4242 4242"></div>
              <div class="field"><label for="cc-e">Validade</label><input id="cc-e" value="12/29"></div><div class="field"><label for="cc-c">CVC</label><input id="cc-c" value="123"></div></div>
              <button class="btn btn-mint" style="width:100%" type="submit">Pagar ${eur(total)}</button>`,
    }[method];
  };
  detail();

  box.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-method]');
    if (tab) { method = tab.dataset.method; $$('.pay-tab', box).forEach((b) => b.setAttribute('aria-pressed', String(b === tab))); detail(); }
  });
  $('#pay-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#pay-name').value.trim();
    if (name.length < 2) { toast('Escreve o teu nome para a fatura.'); return; }
    const nif = $('#pay-nif').value.replace(/\D/g, '');
    if (nif && nif.length !== 9) { toast('O NIF tem 9 dígitos.'); return; }
    if (method === 'mbway') {
      const ph = ($('#pay-phone').value || '').replace(/\s/g, '');
      if (!/^9\d{8}$/.test(ph)) { toast('Número MB WAY inválido.'); return; }
      $('#pay-detail').innerHTML = `<div class="phone-wait"><span class="ring"></span><div><b>Pedido enviado para ${ph.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3')}</b><br><small>Aceita na app MB WAY… (<span id="cd">4</span>s)</small></div></div>`;
      let n = 4;
      const iv = setInterval(() => { n--; const cd = $('#cd'); if (cd) cd.textContent = n; if (n <= 0) { clearInterval(iv); paid(name, nif, method, items); } }, 700);
    } else {
      $('#pay-detail').innerHTML = '<div class="phone-wait"><span class="ring"></span><b>A processar o pagamento…</b></div>';
      setTimeout(() => paid(name, nif, method, items), 1300);
    }
  });
}

function paid(name, nif, method, items) {
  const D = db();
  const now = new Date();
  const lines = items.map(({ p, qty }) => ({ desc: p.name, qty, unit: p.price, kind: 'produto', ref: p.id }));
  items.forEach(({ p, qty }) => { const prod = D.products.find((x) => x.id === p.id); prod.stock = Math.max(0, prod.stock - qty); });
  const inv = newInvoice(D, { date: iso(now), time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, client: name, nif, lines, method, source: 'online' });
  inv.isNew = true;
  save();
  cart = {};
  renderShop();
  snip(2);
  const box = $('#modal-box');
  box.innerHTML = `<div class="pay-ok">
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 12.5l3.2 3L17 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
    <p class="big">Pagamento recebido</p>
    <p>Fatura <b>${inv.number}</b> · ${eur(inv.total)}<br><span style="color:var(--muted)">Levanta na barbearia a partir de amanhã.</span></p>
    <div class="done-actions" style="justify-content:center"><button class="btn btn-mint" id="see-inv">Ver fatura</button><button class="btn btn-ghost" data-close="modal">Fechar</button></div>
  </div>`;
  $('#see-inv').addEventListener('click', () => {
    openModal(`<div class="modal-head"><h3>Fatura</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>${invoiceDoc(inv)}`, { wide: true, paper: true });
  });
}

// ============ horário (secção Visita) ============
function renderHours() {
  const D = db();
  const todayWd = new Date().getDay();
  const order = [1, 2, 3, 4, 5, 6, 0];
  $('#hours').innerHTML = order.map((wd) => {
    const on = BARBERS.map((b) => ({ b, d: D.schedule[b.id][wd] })).filter((x) => x.d.on);
    let txt = '<span class="closed">Fechado</span>';
    if (on.length) {
      const open = on.map((x) => x.d.open).sort()[0], close = on.map((x) => x.d.close).sort().at(-1);
      txt = `${open}–${close}${on.length === 1 ? ` <small>(só ${on[0].b.name})</small>` : ''}`;
    }
    return `<tr class="${wd === todayWd ? 'now' : ''}"><td>${WEEKDAYS[wd]}</td><td>${txt}</td></tr>`;
  }).join('');
}

// ============ poste de barbeiro (sob o menu) ============
function pole() {
  const bar = $('#pole-bar');
  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, scrollY / max) : 0;
    bar.style.width = `${(p * 100).toFixed(2)}%`;
    bar.style.backgroundPosition = `0 0, ${(scrollY * 0.6).toFixed(1)}px 0`;
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();
}

// ============ easter egg ============
function easterEggs() {
  const toggle = () => {
    const on = document.body.classList.toggle('narcos');
    const ban = $('#narcos-banner');
    ban.textContent = on ? 'Modo Narcos · Bandido bonito é bandido feliz' : '';
    ban.hidden = !on;
    snip(3);
    if (on) setTimeout(() => { ban.hidden = true; }, 3500);
  };
  const seq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let pos = 0;
  addEventListener('keydown', (e) => { pos = e.key === seq[pos] ? pos + 1 : e.key === seq[0] ? 1 : 0; if (pos === seq.length) { pos = 0; toggle(); } });
  let clicks = [];
  $('#logo').addEventListener('click', (e) => {
    const now = Date.now();
    clicks = clicks.filter((t) => now - t < 2000); clicks.push(now);
    if (clicks.length >= 5) { e.preventDefault(); clicks = []; toggle(); }
  });
}

// ============ vistas e rotas ============
function route() {
  const h = location.hash;
  const admin = h.startsWith('#admin');
  document.body.classList.toggle('is-admin', admin);
  $('#view-client').hidden = admin;
  $('#view-admin').hidden = !admin;
  $$('.role-switch button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.role === 'admin') === admin)));
  if (admin) {
    const tab = h.replace('#admin-', '').replace('#admin', '') || 'painel';
    renderAdmin(tab);
    scrollTo(0, 0);
  } else {
    refreshClient();
    const target = h && $(h);
    if (target) requestAnimationFrame(() => target.scrollIntoView());
  }
}

function refreshClient() {
  renderInfo();
  renderShop();
  renderHours();
  if (booking.step === 1 || booking.step === 3) renderBooking();
}

$$('.role-switch button').forEach((b) => b.addEventListener('click', () => {
  location.hash = b.dataset.role === 'admin' ? '#admin-painel' : '#inicio';
}));
document.addEventListener('click', (e) => { if (e.target.closest('[data-close="modal"]')) closeModal(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeModal(); $('#cart').hidden = true; } });
addEventListener('hashchange', route);

// arranque
initFx();
setCuts(CUT_LIST);
initWall(wantCut);
$('#cut-credits').innerHTML = [...CUT_LIST.map((c) => `<li><b>${esc(c.name)}</b>: ${esc(c.credit)}, ${esc(c.lic)}</li>`), ...PAGE_CREDITS.map((x) => `<li>${esc(x)}</li>`)].join('');
stacheButton();
notes();
bookingEvents();
shopEvents();
pole();
easterEggs();
renderBooking();
route();
