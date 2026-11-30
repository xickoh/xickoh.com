import { eur, fmtDate, PAY_METHODS, round2 } from './db.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const store = {
  get(k, fallback = null) { try { const v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignorado */ } },
};

let toastTimer;
export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

export function openModal(html, { wide = false, paper = false } = {}) {
  const box = $('#modal-box');
  box.className = `modal-box${wide ? ' wide' : ''}${paper ? ' paper' : ''}`;
  box.innerHTML = html;
  $('#modal').hidden = false;
  document.body.style.overflow = 'hidden';
  return box;
}
export function closeModal() {
  $('#modal').hidden = true;
  $('#modal-box').innerHTML = '';
  document.body.style.overflow = '';
}

// ---------- som de tesoura (sintetizado, desligado por omissão) ----------
let audioCtx = null;
export const sound = { on: store.get('jkm.sound', false) };
export function snip(times = 2) {
  if (!sound.on) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const t = audioCtx.currentTime + i * 0.09;
      const len = 0.045;
      const buf = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * len), audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let j = 0; j < data.length; j++) data[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / data.length, 3);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 3800 + i * 900; bp.Q.value = 1.4;
      const g = audioCtx.createGain(); g.gain.value = 0.5;
      src.connect(bp).connect(g).connect(audioCtx.destination);
      src.start(t);
    }
  } catch { /* sem áudio */ }
}

// Sopro: ruído filtrado com o filtro a subir, para quando se sopra uma nota.
export function whoosh() {
  if (!sound.on) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime, len = 0.45;
    const buf = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * len), audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let j = 0; j < data.length; j++) { const u = j / data.length; data[j] = (Math.random() * 2 - 1) * Math.sin(Math.PI * u) ** 1.5; }
    const src = audioCtx.createBufferSource(); src.buffer = buf;
    const bp = audioCtx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(2600, t + len);
    const g = audioCtx.createGain(); g.gain.value = 0.6;
    src.connect(bp).connect(g).connect(audioCtx.destination);
    src.start(t);
  } catch { /* sem áudio */ }
}

// ---------- fatura (documento) ----------
export function invoiceDoc(inv) {
  const net = round2(inv.total / 1.23);
  const vat = round2(inv.total - net);
  const rows = inv.lines.map((l) => `
    <tr><td>${esc(l.desc)}</td><td class="num">${l.qty}</td><td class="num">${eur(l.unit)}</td><td class="num">23%</td><td class="num">${eur(l.qty * l.unit)}</td></tr>`).join('');
  const origin = { balcao: 'Balcão', online: 'Loja online', manual: 'Emissão manual' }[inv.source] ?? '';
  return `
  <article class="invoice-doc" id="invoice-doc">
    <header class="inv-top">
      <div class="inv-brand">
        <img src="img/logo.png" alt="Johnny King Moustache">
        <small>Barbearia · Rua de Aldoar, 000 · 4100-000 Porto<br>NIF 500 000 000 (exemplo)</small>
      </div>
      <div class="inv-num"><small>Fatura-recibo</small><b>${esc(inv.number)}</b><small>${fmtDate(inv.date, { day: 'numeric', month: 'long', year: 'numeric' })}${inv.time ? ` · ${inv.time}` : ''}</small></div>
    </header>
    <div class="inv-meta">
      <div><small>Cliente</small>${esc(inv.client || 'Consumidor final')}<br>NIF ${esc(inv.nif || '999 999 990')}</div>
      <div><small>Pagamento</small>${PAY_METHODS[inv.method] ?? esc(inv.method)}<br><small style="display:inline">${origin}</small></div>
    </div>
    <table>
      <thead><tr><th>Descrição</th><th class="num">Qtd.</th><th class="num">Preço</th><th class="num">IVA</th><th class="num">Total</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="inv-sum">
      <span>Base tributável</span><span>${eur(net)}</span>
      <span>IVA (23%)</span><span>${eur(vat)}</span>
      <span class="grand">Total</span><span class="grand">${eur(inv.total)}</span>
    </div>
    <footer class="inv-foot">
      <span>Documento de demonstração, sem validade fiscal.<br>Processado por programa não certificado.</span>
      ${qrSvg(inv.number)}
    </footer>
  </article>`;
}

// Padrão tipo QR (decorativo), estável para cada número de fatura.
export function qrSvg(seedStr) {
  let h = 2166136261;
  for (const c of seedStr) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const n = 21; let cells = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const finder = (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
    let on;
    if (finder) {
      const fx = x < 7 ? x : x - (n - 7), fy = y < 7 ? y : y - (n - 7);
      on = fx === 0 || fy === 0 || fx === 6 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4);
    } else { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; on = (h >>> 0) % 2 === 0; }
    if (on) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  }
  return `<svg class="inv-qr" viewBox="0 0 ${n} ${n}" fill="#1a1a1a" aria-label="Código QR (exemplo)">${cells}</svg>`;
}

// Ilustrações dos produtos.
export function productArt(icon) {
  const gold = 'var(--mint)', paper = 'var(--white)', ink = 'var(--ink)', red = 'var(--green)';
  switch (icon) {
    case 'jar': return `<svg viewBox="0 0 100 100"><rect x="18" y="30" width="64" height="56" rx="8" fill="${paper}"/><rect x="14" y="18" width="72" height="16" rx="4" fill="${gold}"/><rect x="18" y="48" width="64" height="20" fill="${ink}"/><path d="M34 58c6-5 13-5 16-1 3-4 10-4 16 1-4 4-10 5-16 2-6 3-12 2-16-2z" fill="${gold}"/></svg>`;
    case 'bottle': return `<svg viewBox="0 0 100 100"><rect x="42" y="6" width="16" height="14" rx="2" fill="${gold}"/><path d="M40 20h20v10c10 4 14 12 14 22v34a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V52c0-10 4-18 14-22z" fill="${paper}"/><rect x="26" y="54" width="48" height="24" fill="${ink}"/><path d="M38 66c5-4 10-4 12-1 2-3 7-3 12 1-3 3-8 4-12 2-4 2-9 1-12-2z" fill="${gold}"/></svg>`;
    case 'comb': return `<svg viewBox="0 0 100 100"><g transform="rotate(-20 50 50)"><rect x="10" y="36" width="80" height="14" rx="4" fill="${gold}"/>${Array.from({ length: 13 }, (_, i) => `<rect x="${14 + i * 5.8}" y="48" width="3" height="${i < 6 ? 22 : 16}" fill="${gold}"/>`).join('')}</g></svg>`;
    case 'ticket': return `<svg viewBox="0 0 100 100"><path d="M8 30h84v12a8 8 0 0 0 0 16v12H8V58a8 8 0 0 0 0-16z" fill="${paper}"/><path d="M64 30v40" stroke="${ink}" stroke-dasharray="3 3"/><text x="36" y="56" text-anchor="middle" font-family="Abril Fatface, serif" font-size="16" fill="${red}">VALE</text><circle cx="78" cy="50" r="7" fill="${gold}"/></svg>`;
    default: return '';
  }
}

export const svcArt = {
  cabelo: '<svg viewBox="0 0 64 64"><use href="#i-scissors"/></svg>',
  barba: '<svg viewBox="0 0 120 30" style="width:80px"><use href="#i-razor"/></svg>',
  combo: '<svg viewBox="0 0 200 70" style="width:80px;fill:currentColor"><use href="#i-stache"/></svg>',
};
