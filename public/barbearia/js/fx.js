// Efeitos da vista de cliente: pelos que caem (cursor e scroll), ficam no "chão" de cada secção e são varridos
// pela vassoura no fim da página; fumo de charuto (foto do João, cursor parado, marcação confirmada).
// Tudo numa camada fixa por baixo do menu, sem tocar nos cliques.

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX_RESTING = 450;

let canvas, ctx, W = 0, H = 0, dpr = 1, running = false;
let falling = [], resting = [], smoke = [];
let hairSprites = [], smokeDark, smokeLight;
let pointer = null, lastMove = 0, moveAccum = 0, nextDrop = 2200, lastScrollY = 0, scrollAccum = 0, lastIdlePuff = 0, lastCigar = 0;

const headerBottom = () => { const t = document.getElementById('topbar'); return t ? t.getBoundingClientRect().bottom : 0; };
const isAdmin = () => document.body.classList.contains('is-admin');

// ---------- sprites (desenhados uma vez) ----------
function makeHair(len, bend) {
  const c = document.createElement('canvas');
  const s = Math.ceil(len + 8);
  c.width = c.height = s * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  const x0 = 4, y0 = s - 4, x1 = s - 4, y1 = 4;
  const cx = (x0 + x1) / 2 + bend, cy = (y0 + y1) / 2 + bend;
  const N = 12, L = [], R = [];
  const pt = (u) => [(1 - u) ** 2 * x0 + 2 * (1 - u) * u * cx + u * u * x1, (1 - u) ** 2 * y0 + 2 * (1 - u) * u * cy + u * u * y1];
  for (let k = 0; k <= N; k++) {
    const u = k / N, a = pt(Math.max(0, u - 0.02)), b = pt(Math.min(1, u + 0.02)), p = pt(u);
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const n = Math.hypot(nx, ny) || 1; nx /= n; ny /= n;
    const hw = (2.4 * (1 - u) ** 0.7 + 0.35) / 2;
    L.push([p[0] + nx * hw, p[1] + ny * hw]); R.push([p[0] - nx * hw, p[1] - ny * hw]);
  }
  const grad = g.createLinearGradient(x0, y0, x1, y1);
  grad.addColorStop(0, '#0c0806'); grad.addColorStop(0.5, '#2c1d12'); grad.addColorStop(1, '#6d4c2f');
  g.beginPath(); g.moveTo(L[0][0], L[0][1]);
  for (const p of L) g.lineTo(p[0], p[1]);
  for (let k = R.length - 1; k >= 0; k--) g.lineTo(R[k][0], R[k][1]);
  g.closePath(); g.fillStyle = grad; g.fill();
  return { img: c, size: s };
}

function makeSmoke(rgb) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, `rgba(${rgb}, .9)`); r.addColorStop(0.45, `rgba(${rgb}, .35)`); r.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return c;
}

// ---------- chão: fundo da secção onde o pelo caiu ----------
function floorFor(docY) {
  const els = document.querySelectorAll('#view-client main > section, #view-client .tapes');
  for (const el of els) {
    const r = el.getBoundingClientRect();
    const top = r.top + scrollY, bottom = r.bottom + scrollY;
    if (docY >= top - 2 && docY < bottom) return bottom - 3;
  }
  return document.documentElement.scrollHeight - 3;
}

// ---------- pelos ----------
function dropHair(docX, docY, n) {
  for (let i = 0; i < n; i++) {
    falling.push({
      x: docX + (Math.random() - 0.5) * 14, y: docY + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 0.8, vy: Math.random() * 0.6,
      rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.05,
      phase: Math.random() * 6.28, sprite: hairSprites[(Math.random() * hairSprites.length) | 0],
      floor: floorFor(docY) - Math.random() * 4,
    });
  }
  wake();
}

export function sweep() {
  for (const r of resting) { r.sweep = true; r.vx = 6 + Math.random() * 8; r.life = 1; }
  wake();
}

// ---------- fumo ----------
function puff(docX, docY, { dark = false, strength = 1 } = {}) {
  smoke.push({
    x: docX, y: docY, vx: (Math.random() - 0.5) * 0.3, vy: -(0.45 + Math.random() * 0.5) * strength,
    r: 5 + Math.random() * 5, grow: 0.22 + Math.random() * 0.18, life: 1, decay: 0.006 + Math.random() * 0.004,
    phase: Math.random() * 6.28, sprite: dark ? smokeDark : smokeLight,
  });
  wake();
}

export function smokeBurst(el) {
  if (reduced || !el) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 26; i++) {
    setTimeout(() => puff(r.left + r.width * (0.2 + Math.random() * 0.6) + scrollX, r.top + r.height * 0.4 + scrollY, { dark: true, strength: 1.3 }), i * 35);
  }
}

function cigarTip() {
  const img = document.querySelector('.hero-photo img');
  if (!img) return null;
  const r = img.getBoundingClientRect();
  if (r.bottom < headerBottom() || r.top > H) return null;
  // ponta do charuto na foto (proporções medidas na imagem de 640×640)
  return { x: r.left + r.width * 0.345 + scrollX, y: r.top + r.height * 0.5 + scrollY };
}

// ---------- ciclo ----------
function wake() { if (!running && !reduced) { running = true; requestAnimationFrame(frame); } }

function frame(t) {
  if (isAdmin()) { ctx.clearRect(0, 0, W, H); running = false; return; }
  const sy = scrollY, sx = scrollX, hb = headerBottom();

  // fontes contínuas de fumo
  const tip = cigarTip();
  if (tip && t - lastCigar > 150) { puff(tip.x, tip.y, { dark: true, strength: 0.8 }); lastCigar = t; }
  if (pointer && t - lastMove > 5000 && t - lastIdlePuff > 170 && pointer.cy > hb) {
    const onWhite = !!document.elementFromPoint(pointer.cx, pointer.cy)?.closest('.hero');
    puff(pointer.cx + sx + 6, pointer.cy + sy - 6, { dark: onWhite });
    lastIdlePuff = t;
  }

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, hb, W, H - hb); ctx.clip(); // nunca por cima do menu

  // pelos no chão
  resting = resting.filter((r) => !r.sweep || r.life > 0);
  for (const r of resting) {
    if (r.sweep) { r.x += r.vx; r.vx *= 0.97; r.rot += 0.08; r.life -= 0.02; }
    const y = r.y - sy;
    if (y < hb - 40 || y > H + 40) continue;
    drawHair(r, r.x - sx, y, r.sweep ? r.life : 1);
  }

  // pelos a cair
  const landed = [];
  falling = falling.filter((f) => {
    f.vy = Math.min(f.vy + 0.05, 1.7);
    f.x += f.vx + Math.sin(t * 0.003 + f.phase) * 0.6;
    f.y += f.vy; f.rot += f.vr;
    if (f.y >= f.floor) { landed.push({ x: f.x, y: f.floor, rot: (Math.random() - 0.5) * 0.5 + (Math.random() < 0.5 ? 0 : Math.PI), sprite: f.sprite }); return false; }
    drawHair(f, f.x - sx, f.y - sy, 1);
    return true;
  });
  if (landed.length) { resting.push(...landed); if (resting.length > MAX_RESTING) resting.splice(0, resting.length - MAX_RESTING); }

  // fumo
  smoke = smoke.filter((p) => p.life > 0);
  for (const p of smoke) {
    p.x += p.vx + Math.sin(t * 0.0018 + p.phase) * 0.35;
    p.y += p.vy; p.vy *= 0.995; p.r += p.grow; p.life -= p.decay;
    ctx.globalAlpha = Math.max(0, p.life) * 0.28;
    ctx.drawImage(p.sprite, p.x - sx - p.r, p.y - sy - p.r, p.r * 2, p.r * 2);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  const busy = falling.length || smoke.length || resting.some((r) => r.sweep) || cigarTip() || (pointer && t - lastMove > 4800);
  if (busy) requestAnimationFrame(frame); else running = false;
}

function drawHair(h, x, y, alpha) {
  const s = h.sprite;
  ctx.globalAlpha = alpha;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(h.rot);
  ctx.drawImage(s.img, -s.size / 2, -s.size / 2, s.size, s.size);
  ctx.restore();
  ctx.globalAlpha = 1;
}

function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  wake();
}

export function initFx() {
  if (reduced) return;
  canvas = document.createElement('canvas');
  canvas.className = 'fx-layer';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  hairSprites = Array.from({ length: 12 }, (_, i) => makeHair(12 + (i % 6) * 3.5, (Math.random() - 0.5) * 10));
  smokeDark = makeSmoke('120, 126, 122');
  smokeLight = makeSmoke('225, 230, 226');
  resize();
  addEventListener('resize', resize);

  // 1. o cursor larga pelos de vez em quando enquanto se mexe
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || isAdmin()) return;
    const now = performance.now();
    if (pointer) moveAccum += Math.min(80, now - lastMove);
    pointer = { cx: e.clientX, cy: e.clientY };
    lastMove = now;
    if (moveAccum > nextDrop && e.clientY > headerBottom() + 8) {
      dropHair(e.clientX + scrollX, e.clientY + scrollY, 2 + ((Math.random() * 2) | 0));
      moveAccum = 0; nextDrop = 1800 + Math.random() * 1600;
    }
    wake();
  }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer = null; });

  // 2. com o scroll caem pelos do topo do ecrã (logo abaixo do menu); mais rápido, mais pelos
  lastScrollY = scrollY;
  addEventListener('scroll', () => {
    if (isAdmin()) { lastScrollY = scrollY; return; }
    scrollAccum += Math.abs(scrollY - lastScrollY);
    lastScrollY = scrollY;
    let n = Math.min(4, Math.floor(scrollAccum / 110));
    if (n) {
      scrollAccum -= n * 110;
      const hb = headerBottom();
      while (n--) dropHair(Math.random() * W + scrollX, hb + scrollY + Math.random() * 20, 1);
    }
    wake();
  }, { passive: true });

  // 3. a vassoura no fim da página varre tudo quando se passa por ela
  const broom = document.getElementById('broom');
  if (broom) {
    const go = () => {
      if (broom.classList.contains('sweeping')) return;
      broom.classList.add('sweeping');
      sweep();
      setTimeout(() => broom.classList.remove('sweeping'), 1100);
    };
    broom.addEventListener('pointerenter', go);
    broom.addEventListener('click', go);
  }

  // fumo do charuto da foto quando o cartaz está à vista
  const hero = document.querySelector('.hero');
  if (hero) new IntersectionObserver(([en]) => { if (en.isIntersecting) wake(); }).observe(hero);
}
