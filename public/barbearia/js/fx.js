// Efeitos da vista de cliente.
// Notas e rolos a cair: elementos com animações CSS só de transform/opacity (correm na placa gráfica,
// sem JavaScript por frame). Fumo de charuto: um canvas leve (resolução 1×, sem filtros nem sombras,
// medidas da página em cache). Nada aparece por cima do menu nem apanha cliques.

import { whoosh } from './ui.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX_DROPS = 2;

let layer, canvas, ctx, W = 0, H = 0, running = false;
let smoke = [], smokeDark, smokeLight, noteURLs = [], rollURL = '';
let hb = 64, tip = null, heroVisible = false;
let pointer = null, lastMove = 0, moveAccum = 0, nextDrop = 5000, lastScrollY = 0, scrollAccum = 0, lastIdlePuff = 0, lastCigar = 0, lastT = 0;

const isAdmin = () => document.body.classList.contains('is-admin');

// ---------- imagens das notas (desenhadas uma vez) ----------
function spriteURL(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w * 2; c.height = h * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  draw(g, w, h);
  return c.toDataURL('image/png');
}

function noteURL(value) {
  return spriteURL(58, 28, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#e2e9d6'); bg.addColorStop(0.55, '#c5d3b5'); bg.addColorStop(1, '#aebf9a');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2f4d35'; g.lineWidth = 1; g.strokeRect(2, 2, w - 4, h - 4);
    g.lineWidth = 0.4; g.strokeRect(3.5, 3.5, w - 7, h - 7);
    g.globalAlpha = 0.35;
    for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(41, 14, 8 - k * 1.4, 9 - k * 1.5, 0, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 1;
    g.fillStyle = '#2f4d35';
    g.beginPath(); g.ellipse(41, 14, 5.5, 6.5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(20,40,28,.45)'; g.fillRect(27, 0, 2.2, h);
    g.fillStyle = '#2f4d35';
    g.font = '400 11px "Abril Fatface", Georgia, serif'; g.textBaseline = 'top';
    g.fillText(`${value}€`, 5.5, 5);
    g.font = '4px "Special Elite", monospace';
    g.fillText('JOHNNY KING', 5.5, 19.5);
  });
}

function rollImgURL() {
  return spriteURL(38, 18, (g, w, h) => {
    const body = g.createLinearGradient(0, 2, 0, h - 2);
    body.addColorStop(0, '#d9e3cc'); body.addColorStop(0.35, '#b7c8a4'); body.addColorStop(1, '#5f7a55');
    g.fillStyle = body;
    g.beginPath(); g.roundRect(3, 2, w - 9, h - 4, 3); g.fill();
    g.strokeStyle = 'rgba(47,77,53,.45)'; g.lineWidth = 0.5;
    for (let x = 7; x < w - 8; x += 3) { g.beginPath(); g.moveTo(x, 3); g.lineTo(x, h - 3); g.stroke(); }
    const end = g.createRadialGradient(w - 6, h / 2, 0.5, w - 6, h / 2, 7);
    end.addColorStop(0, '#2f4d35'); end.addColorStop(0.3, '#c5d3b5'); end.addColorStop(0.55, '#7e9870'); end.addColorStop(1, '#c5d3b5');
    g.fillStyle = end;
    g.beginPath(); g.ellipse(w - 6, h / 2, 3.6, h / 2 - 2, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2f4d35'; g.lineWidth = 0.6; g.stroke();
    g.fillStyle = '#0a0c0b'; g.fillRect(w / 2 - 4, 1.4, 3, h - 2.8);
  });
}

// ---------- notas e rolos (DOM + CSS) ----------
function drop(x, y) {
  if (!layer || layer.childElementCount >= MAX_DROPS) return;
  const roll = Math.random() < 0.22;
  const el = document.createElement('div');
  el.className = roll ? 'fx-drop is-roll' : 'fx-drop';
  // coordenadas da página: a nota fica no sítio onde caiu, o scroll não a arrasta
  const dist = Math.max(80, Math.min(document.documentElement.scrollHeight - y - 40, H * 1.3));
  const speed = roll ? 260 + Math.random() * 80 : 70 + Math.random() * 40; // px por segundo
  el.style.cssText = `left:${x}px;top:${y}px;--dist:${dist}px;--dx:${((Math.random() - 0.5) * 120).toFixed(0)}px;--dur:${(dist / speed).toFixed(2)}s;--sw:${(1.2 + Math.random() * 0.9).toFixed(2)}s;--fl:${(1.1 + Math.random() * 1.4).toFixed(2)}s;--r0:${(Math.random() * 360).toFixed(0)}deg`;
  el.innerHTML = `<div class="fx-sway"><div class="fx-flip" style="background-image:url(${roll ? rollURL : noteURLs[(Math.random() * noteURLs.length) | 0]})"></div></div>`;
  el.addEventListener('animationend', (e) => { if (e.target === el) el.remove(); });
  el.addEventListener('pointerdown', (e) => blow(el, e));
  layer.appendChild(el);
}

// Clicar numa nota sopra-a: sai disparada para longe do cursor, a rodar e a virar depressa, com uma lufada de ar.
function blow(el, e) {
  if (el.classList.contains('blown')) return;
  e.preventDefault();
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = cx - e.clientX, dy = cy - e.clientY;
  const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
  dy = Math.min(dy, -0.35); // vai sempre um pouco para cima
  const frozen = getComputedStyle(el).transform;
  const op = getComputedStyle(el).opacity;
  el.style.animation = 'none';
  el.style.transform = frozen === 'none' ? '' : frozen;
  el.style.opacity = op;
  el.classList.add('blown');
  const dist = 260 + Math.random() * 160, spin = (dx >= 0 ? 1 : -1) * (540 + Math.random() * 360);
  requestAnimationFrame(() => {
    el.style.transform = `${frozen === 'none' ? '' : frozen} translate(${(dx * dist).toFixed(0)}px, ${(dy * dist).toFixed(0)}px) rotate(${spin.toFixed(0)}deg) scale(.55)`;
    el.style.opacity = '0';
  });
  el.addEventListener('transitionend', () => el.remove(), { once: true });
  setTimeout(() => el.remove(), 1200);
  const onWhite = cy < (document.querySelector('.hero')?.getBoundingClientRect().bottom ?? 0);
  for (let i = 0; i < 7; i++) {
    setTimeout(() => puff(e.clientX + (Math.random() - 0.5) * 12, e.clientY + (Math.random() - 0.5) * 8, { dark: onWhite, strength: 0.6 }), i * 25);
  }
  whoosh();
}

// ---------- fumo (canvas) ----------
function makeSmoke(rgb) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, `rgba(${rgb}, .9)`); r.addColorStop(0.45, `rgba(${rgb}, .35)`); r.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return c;
}

function puff(x, y, { dark = false, strength = 1 } = {}) {
  if (smoke.length > 60) return;
  smoke.push({
    x, y, vx: (Math.random() - 0.5) * 18, vy: -(27 + Math.random() * 30) * strength,
    r: 5 + Math.random() * 5, grow: 13 + Math.random() * 11, life: 1, decay: 0.36 + Math.random() * 0.24,
    phase: Math.random() * 6.28, sprite: dark ? smokeDark : smokeLight,
  });
  wake();
}

export function smokeBurst(el) {
  if (reduced || !el) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 22; i++) {
    setTimeout(() => puff(r.left + r.width * (0.2 + Math.random() * 0.6), r.top + r.height * 0.4, { dark: true, strength: 1.3 }), i * 35);
  }
}

// posição da ponta do charuto na foto, medida só no scroll/resize (não em cada frame)
function measure() {
  const t = document.getElementById('topbar');
  hb = t ? t.getBoundingClientRect().bottom : 0;
  const img = document.querySelector('.hero-photo img');
  if (!img || isAdmin()) { tip = null; return; }
  const r = img.getBoundingClientRect();
  tip = r.bottom > hb && r.top < H ? { x: r.left + r.width * 0.345, y: r.top + r.height * 0.5 } : null;
}

function wake() { if (!running && !reduced) { running = true; lastT = performance.now(); requestAnimationFrame(frame); } }

function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
  if (isAdmin()) { ctx.clearRect(0, 0, W, H); smoke = []; running = false; return; }

  if (tip && heroVisible && t - lastCigar > 160) { puff(tip.x, tip.y, { dark: true, strength: 0.8 }); lastCigar = t; }
  if (pointer && t - lastMove > 5000 && t - lastIdlePuff > 180 && pointer.cy > hb) {
    puff(pointer.cx + 6, pointer.cy - 6, { dark: pointer.onWhite });
    lastIdlePuff = t;
  }

  ctx.clearRect(0, 0, W, H);
  smoke = smoke.filter((p) => p.life > 0);
  for (const p of smoke) {
    p.x += (p.vx + Math.sin(t * 0.0018 + p.phase) * 20) * dt;
    p.y += p.vy * dt; p.r += p.grow * dt; p.life -= p.decay * dt;
    if (p.y < hb) continue;
    ctx.globalAlpha = Math.max(0, p.life) * 0.28;
    ctx.drawImage(p.sprite, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
  }
  ctx.globalAlpha = 1;

  const busy = smoke.length || (tip && heroVisible) || (pointer && t - lastMove > 4800);
  if (busy) requestAnimationFrame(frame); else { running = false; ctx.clearRect(0, 0, W, H); }
}

function resize() {
  W = innerWidth; H = innerHeight;
  canvas.width = W; canvas.height = H; // 1×: o fumo é difuso, não precisa de retina
  measure();
  wake();
}

export function initFx() {
  if (reduced) return;
  layer = document.createElement('div');
  layer.className = 'fx-drops';
  layer.setAttribute('aria-hidden', 'true');
  canvas = document.createElement('canvas');
  canvas.className = 'fx-layer';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(layer, canvas);
  ctx = canvas.getContext('2d');
  const build = () => { noteURLs = [8, 12, 18].map(noteURL); rollURL = rollImgURL(); };
  build();
  document.fonts?.ready.then(build);
  smokeDark = makeSmoke('120, 126, 122');
  smokeLight = makeSmoke('225, 230, 226');
  resize();
  addEventListener('resize', resize);

  // o cursor larga uma nota de vez em quando (a cada 5 a 9 s de movimento)
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || isAdmin()) return;
    const now = performance.now();
    if (pointer) moveAccum += Math.min(80, now - lastMove);
    pointer = { cx: e.clientX, cy: e.clientY, onWhite: !!e.target.closest?.('.hero') };
    lastMove = now;
    if (moveAccum > nextDrop && e.clientY > hb + 8) {
      drop(e.pageX - 29, e.pageY);
      moveAccum = 0; nextDrop = 5000 + Math.random() * 4000;
    }
    wake();
  }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer = null; });

  // com o scroll cai uma nota ou um rolo a cada ~320 px, logo abaixo do menu
  lastScrollY = scrollY;
  let measuring = false;
  addEventListener('scroll', () => {
    if (!measuring) { measuring = true; requestAnimationFrame(() => { measure(); measuring = false; }); }
    if (isAdmin()) { lastScrollY = scrollY; return; }
    scrollAccum += Math.abs(scrollY - lastScrollY);
    lastScrollY = scrollY;
    if (scrollAccum > 320) { scrollAccum = 0; drop(40 + Math.random() * (W - 120), scrollY + hb - 30); }
  }, { passive: true });

  const hero = document.querySelector('.hero');
  if (hero) new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; measure(); if (heroVisible) wake(); }).observe(hero);
  addEventListener('hashchange', () => setTimeout(() => { measure(); if (isAdmin()) layer.replaceChildren(); else wake(); }, 0));
}
