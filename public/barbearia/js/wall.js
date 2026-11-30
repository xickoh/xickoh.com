// A parede: palmarés (certificados, medalhas e taça, maquete) e galeria de cortes com "Quero este corte".
import { $, $$, esc, openModal, closeModal, toast } from './ui.js';

// ---------- palmarés (dados de exemplo até o João enviar os verdadeiros) ----------
export const PALMARES = [
  { id: 'p1', kind: 'cert', year: 2024, event: 'Concurso Regional de Barbearia', category: 'Corte livre', place: 1, rot: -3 },
  { id: 'p2', kind: 'medal', year: 2024, event: 'Concurso Regional de Barbearia', category: 'Degradê', place: 2, rot: 4 },
  { id: 'p3', kind: 'cert', year: 2023, event: 'Encontro de Barbeiros do Norte', category: 'Barba clássica', place: 1, rot: 2 },
  { id: 'p4', kind: 'trophy', year: 2023, event: 'Taça Cortes Livres', category: 'Freestyle', place: 1, rot: -2 },
  { id: 'p5', kind: 'cert', year: 2022, event: 'Torneio de Barbearia do Porto', category: 'Corte criativo', place: 3, rot: 3 },
  { id: 'p6', kind: 'medal', year: 2022, event: 'Torneio de Barbearia do Porto', category: 'Tape e degradê', place: 2, rot: -4 },
];
const PLACE = { 1: '1.º lugar', 2: '2.º lugar', 3: '3.º lugar' };

const medalSvg = (place) => {
  const c = { 1: ['#f2dd8f', '#b8923a'], 2: ['#e8ecee', '#9aa3a8'], 3: ['#e0b48a', '#9c6a3c'] }[place];
  return `<svg viewBox="0 0 80 110" class="medal-svg" aria-hidden="true"><path d="M24 0h14l8 38H32z" fill="#1d1f1e"/><path d="M42 0h14L48 38H34z" fill="#2f6b4a"/>
    <circle cx="40" cy="70" r="30" fill="${c[1]}"/><circle cx="40" cy="70" r="26" fill="${c[0]}"/><circle cx="40" cy="70" r="20" fill="none" stroke="${c[1]}" stroke-width="1.5" stroke-dasharray="2 2.5"/>
    <text x="40" y="79" text-anchor="middle" font-family="Abril Fatface, serif" font-size="26" fill="${c[1]}">${place}</text></svg>`;
};
const trophySvg = () => `<svg viewBox="0 0 100 130" class="trophy-svg" aria-hidden="true"><defs><linearGradient id="gold" x1="0" x2="1"><stop offset="0" stop-color="#b8923a"/><stop offset=".45" stop-color="#f6e9a8"/><stop offset="1" stop-color="#a47f2c"/></linearGradient></defs>
  <path d="M28 10h44v28c0 20-10 32-22 32S28 58 28 38z" fill="url(#gold)"/><path d="M28 18H12c0 20 6 30 18 34M72 18h16c0 20-6 30-18 34" fill="none" stroke="url(#gold)" stroke-width="5"/>
  <rect x="45" y="70" width="10" height="22" fill="url(#gold)"/><path d="M30 92h40l4 12H26z" fill="url(#gold)"/><rect x="22" y="104" width="56" height="16" rx="2" fill="#1d1f1e"/>
  <text x="50" y="116" text-anchor="middle" font-family="Special Elite, monospace" font-size="7" fill="#f6e9a8" letter-spacing=".1em">JKM 2023</text></svg>`;

function certHtml(p) {
  return `<div class="cert-in"><small>Certificado</small><b>${esc(p.event)}</b><span class="cert-cat">${esc(p.category)}</span>
    <span class="cert-name">Johnny King</span><span class="cert-place">${PLACE[p.place]} · ${p.year}</span><span class="cert-seal" aria-hidden="true">JKM</span></div>`;
}

function renderPalmares() {
  const podios = PALMARES.filter((p) => p.place <= 3).length;
  const concursos = new Set(PALMARES.map((p) => p.event)).size;
  $('#pal-count').innerHTML = `<b>${PALMARES.length}</b> prémios <span>·</span> <b>${concursos}</b> concursos <span>·</span> <b>${podios}</b> pódios`;
  $('#pal-wall').innerHTML = PALMARES.map((p) => `
    <button class="pal-item pal-${p.kind}" style="--rot:${p.rot}deg" data-pal="${p.id}" aria-label="${esc(p.event)}, ${esc(p.category)}, ${PLACE[p.place]}, ${p.year}">
      <span class="tape-bit tl" aria-hidden="true"></span>
      ${p.kind === 'cert' ? certHtml(p) : p.kind === 'medal' ? `<div class="medal-in">${medalSvg(p.place)}<span>${esc(p.category)}<br>${p.year}</span></div>` : `<div class="trophy-in">${trophySvg()}<span>${esc(p.category)}<br>${p.year}</span></div>`}
      <span class="exemplo" aria-hidden="true">exemplo</span>
    </button>`).join('');
  $('#pal-wall').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pal]');
    if (!b) return;
    const p = PALMARES.find((x) => x.id === b.dataset.pal);
    const box = openModal(`<div class="modal-head"><h3>${esc(p.event)}</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>
      <div class="pal-ficha"><div class="pal-ficha-art">${p.kind === 'cert' ? `<div class="pal-cert pal-ficha-cert">${certHtml(p)}</div>` : p.kind === 'medal' ? medalSvg(p.place) : trophySvg()}</div>
        <dl><dt>Ano</dt><dd>${p.year}</dd><dt>Categoria</dt><dd>${esc(p.category)}</dd><dt>Classificação</dt><dd>${PLACE[p.place]}</dd><dt>Concorrente</dt><dd>João, o Johnny King</dd></dl></div>
      <p class="sub" style="margin:.9rem 0 0">Dados de exemplo. Aqui entram a foto do momento e o nome verdadeiro do concurso.</p>`);
    box.classList.add('ficha');
  });
}

// ---------- galeria de cortes ----------
export const CUTS = [];

let filter = 'todos';
export function setCuts(list) { CUTS.splice(0, CUTS.length, ...list); }

function cutsHtml(list) {
  return list.map((c, n) => `
    <figure class="cut" data-cut="${c.id}" style="--i:${n}">
      <button class="cut-img" data-open="${c.id}" aria-label="Ver ${esc(c.name)} em grande"><img src="img/cortes/${c.file}" alt="${esc(c.alt)}" loading="lazy" width="${c.w}" height="${c.h}"></button>
      <figcaption><span><b>${esc(c.name)}</b><small>${esc(c.tag)}</small></span><button class="cut-want" data-want="${c.id}">Quero este corte</button></figcaption>
    </figure>`).join('');
}
const visible = () => CUTS.filter((c) => filter === 'todos' || c.tag === filter);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let animating = false;

function renderFilters() {
  const tags = ['todos', ...new Set(CUTS.map((c) => c.tag))];
  $('#cut-filters').innerHTML = tags.map((t) => `<button class="chip" role="tab" aria-selected="${t === filter}" data-tag="${esc(t)}">${t === 'todos' ? 'Todos' : esc(t)}</button>`).join('');
}

function renderGallery() {
  renderFilters();
  $('#cut-grid').innerHTML = cutsHtml(visible());
}

// Troca de filtro sem saltos: as fotos saem a desvanecer, a altura da grelha anima até à nova altura e as novas entram em cascata.
function changeFilter(tag) {
  if (tag === filter || animating) return;
  filter = tag;
  renderFilters();
  const grid = $('#cut-grid');
  if (reducedMotion) { grid.innerHTML = cutsHtml(visible()); return; }
  animating = true;
  const h0 = grid.offsetHeight;
  grid.style.height = `${h0}px`;
  grid.classList.add('leaving');
  setTimeout(() => {
    grid.classList.remove('leaving');
    grid.innerHTML = cutsHtml(visible());
    grid.style.transition = 'none';
    grid.style.height = 'auto';
    const h1 = grid.offsetHeight;
    grid.style.height = `${h0}px`;
    void grid.offsetHeight;
    grid.style.transition = '';
    grid.style.height = `${h1}px`;
    $$('.cut', grid).forEach((el) => el.classList.add('entering'));
    setTimeout(() => { grid.style.height = ''; animating = false; }, 560);
  }, 230);
}

function openCut(c, onWant) {
  const box = openModal(`<div class="modal-head"><h3>${esc(c.name)}</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>
    <img class="cut-big" src="img/cortes/${c.file}" alt="${esc(c.alt)}">
    <p class="cut-credit">Foto: ${esc(c.credit)}, ${esc(c.lic)}. <a href="${esc(c.src)}" target="_blank" rel="noopener">Origem</a></p>
    <div class="done-actions"><button class="btn btn-mint" id="cut-book">Quero este corte</button><button class="btn btn-ghost" data-close="modal">Fechar</button></div>`);
  box.classList.add('wide');
  $('#cut-book', box).addEventListener('click', () => { closeModal(); onWant(c); });
}

export function initWall(onWant) {
  renderPalmares();
  renderGallery();
  $('#cut-filters').addEventListener('click', (e) => { const b = e.target.closest('[data-tag]'); if (b) changeFilter(b.dataset.tag); });
  $('#cut-grid').addEventListener('click', (e) => {
    const w = e.target.closest('[data-want]'), o = e.target.closest('[data-open]');
    if (w) onWant(CUTS.find((c) => c.id === w.dataset.want));
    else if (o) openCut(CUTS.find((c) => c.id === o.dataset.open), onWant);
  });
}
