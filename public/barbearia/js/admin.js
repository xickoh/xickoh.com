import {
  load, save, reset, SERVICES, BARBERS, WEEKDAYS, WEEKDAYS_SHORT, MONTHS, PAY_METHODS, iso, parseISO, addDays, today,
  eur, fmtDate, workSegments, onVacation, toMin, newInvoice, invoiceTotal, round2,
} from './db.js';
import { $, $$, esc, toast, openModal, closeModal, invoiceDoc, qrSvg } from './ui.js';

const db = () => load();
const main = () => $('#admin-main');
const SOURCES = { balcao: 'Balcão', online: 'Loja online', manual: 'Manual' };
const STATUS = { booked: ['Marcada', 'info'], done: ['Concluída', 'ok'], noshow: ['Faltou', 'bad'], cancelled: ['Cancelada', 'warn'] };
const svcName = (id) => SERVICES.find((s) => s.id === id)?.name ?? id;
const barberName = (id) => BARBERS.find((b) => b.id === id)?.name ?? id;
const nf = (v, d = 0) => v.toLocaleString('pt-PT', { minimumFractionDigits: d, maximumFractionDigits: d });

const state = { period: '30', billMonth: null, billSource: '', billMethod: '', billQuery: '', agendaDate: null, agendaMode: 'dia', schedBarber: 'joao', draft: null, msg: { client: '', channel: 'whatsapp', tpl: 'livre', text: null } };

export function renderAdmin(tab) {
  $$('#admin-nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  const fn = { painel, faturacao, marcacoes, stock, horario, faturas, mensagens, integracoes }[tab] ?? painel;
  fn();
}

$('#reset-db').addEventListener('click', () => {
  const box = openModal(`<div class="modal-head"><h3>Repor dados de demonstração?</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>
    <p>Apaga as marcações, compras e faturas feitas durante a demonstração e volta a gerar 2 meses de dados.</p>
    <div class="done-actions"><button class="btn btn-green" id="do-reset">Repor</button><button class="btn btn-ghost" data-close="modal">Cancelar</button></div>`, { paper: true });
  $('#do-reset', box).addEventListener('click', () => { reset(); closeModal(); toast('Dados de demonstração repostos.'); renderAdmin(location.hash.replace('#admin-', '') || 'painel'); });
});

// ============ períodos ============
function range(period) {
  const t = today();
  if (period === 'mes') return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(t)];
  if (period === 'mespassado') return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))];
  const n = Number(period);
  return [iso(addDays(t, -(n - 1))), iso(t)];
}
function prevRange([from, to]) {
  const a = parseISO(from), b = parseISO(to);
  const len = Math.round((b - a) / 864e5) + 1;
  return [iso(addDays(a, -len)), iso(addDays(a, -1))];
}
const inRange = (d, [a, b]) => d >= a && d <= b;
function daysOf([from, to]) { const out = []; for (let d = parseISO(from); iso(d) <= to; d = addDays(d, 1)) out.push(iso(d)); return out; }

function stats(r) {
  const D = db();
  const inv = D.invoices.filter((i) => inRange(i.date, r));
  const appts = D.appointments.filter((a) => inRange(a.date, r));
  const lines = inv.flatMap((i) => i.lines.map((l) => ({ ...l, inv: i })));
  const revenue = round2(inv.reduce((s, i) => s + i.total, 0));
  const svcRev = round2(lines.filter((l) => l.kind === 'servico').reduce((s, l) => s + l.qty * l.unit, 0));
  const shopRev = round2(revenue - svcRev);
  const done = appts.filter((a) => a.status === 'done');
  const noshow = appts.filter((a) => a.status === 'noshow');
  let avail = 0, used = 0;
  const tt = iso(today());
  for (const d of daysOf(r)) {
    if (d > tt) break;
    for (const b of BARBERS) {
      if (onVacation(D, b.id, d)) continue;
      avail += workSegments(D, b.id, d).reduce((s, [x, y]) => s + (y - x), 0);
    }
  }
  used = [...done, ...noshow].reduce((s, a) => s + a.dur, 0);
  return { inv, appts, lines, revenue, svcRev, shopRev, done, noshow, occupancy: avail ? used / avail : 0, ticket: inv.length ? revenue / inv.length : 0 };
}

function delta(cur, prev, fmt = (v) => `${v > 0 ? '+' : ''}${nf(v * 100)}%`) {
  if (!prev) return '<span class="delta">sem comparação</span>';
  const v = (cur - prev) / prev;
  return `<span class="delta ${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '▲' : '▼'} ${fmt(v)} vs. anterior</span>`;
}

// ============ gráficos (SVG simples) ============
function niceMax(v) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

function stackedBars(days, series, { h = 230 } = {}) {
  const W = 720, pl = 44, pr = 8, pt = 10, pb = 26;
  const totals = days.map((_, i) => series.reduce((s, se) => s + se.values[i], 0));
  const max = niceMax(Math.max(...totals, 1));
  const iw = W - pl - pr, ih = h - pt - pb;
  const bw = iw / days.length;
  const y = (v) => pt + ih - (v / max) * ih;
  let g = '<g class="grid">';
  for (let k = 0; k <= 4; k++) { const v = (max / 4) * k; g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${nf(v)}€</text>`; }
  g += '</g>';
  let bars = '';
  days.forEach((d, i) => {
    let base = 0;
    const x = pl + i * bw + bw * 0.15;
    series.forEach((se) => {
      const v = se.values[i];
      if (v > 0) bars += `<rect class="bar ${se.cls}" x="${x.toFixed(1)}" y="${y(base + v).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${(y(base) - y(base + v)).toFixed(1)}" rx="1.5"><title>${fmtDate(d)} · ${se.name}: ${eur(v)}</title></rect>`;
      base += v;
    });
  });
  const every = Math.ceil(days.length / 8);
  const labels = days.map((d, i) => (i % every === 0 ? `<text x="${pl + i * bw + bw / 2}" y="${h - 8}" text-anchor="middle">${fmtDate(d)}</text>` : '')).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="Faturação diária">${g}${bars}<line class="axis" x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}"/>${labels}</svg>`;
}

function spark(values) {
  const W = 160, H = 30, max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * W},${H - 2 - (v / max) * (H - 4)}`).join(' ');
  const last = pts.split(' ').at(-1).split(',');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polygon points="0,${H} ${pts} ${W},${H}" fill="var(--l-green)" opacity=".12"/><polyline points="${pts}" fill="none" stroke="var(--l-green)" stroke-width="1.5" vector-effect="non-scaling-stroke"/><circle cx="${last[0]}" cy="${last[1]}" r="2.5" fill="var(--l-green)"/></svg>`;
}

function donut(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  let a0 = -Math.PI / 2, arcs = '';
  const R = 60, r = 38, c = 75;
  for (const p of parts) {
    const a1 = a0 + (p.value / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const P = (a, rad) => `${c + rad * Math.cos(a)},${c + rad * Math.sin(a)}`;
    arcs += `<path d="M${P(a0, R)} A${R},${R} 0 ${large} 1 ${P(a1, R)} L${P(a1, r)} A${r},${r} 0 ${large} 0 ${P(a0, r)} Z" fill="${p.color}"><title>${p.label}: ${eur(p.value)}</title></path>`;
    a0 = a1;
  }
  return `<div class="donut-wrap"><svg viewBox="0 0 150 150">${arcs}<text x="75" y="72" text-anchor="middle" style="font:700 17px var(--f-body);fill:var(--l-ink)">${nf(total)}€</text><text x="75" y="90" text-anchor="middle" style="font:10px var(--f-body);fill:var(--l-muted)">total</text></svg>
    <div class="donut-list">${parts.map((p) => `<div><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${p.color};margin-right:.4rem"></i>${p.label}</span><b>${eur(p.value)} <small style="color:var(--l-muted);font-weight:400">${nf((p.value / total) * 100)}%</small></b></div>`).join('')}</div></div>`;
}

function hbars(rows, { light = false, fmt = (v) => v } = {}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return rows.map((r) => `<div class="hbar"><span title="${esc(r.label)}">${esc(r.label)}</span><span class="track"><span class="fill${light ? ' light' : ''}" style="display:block;width:${(r.value / max) * 100}%"></span></span><b>${fmt(r.value)}</b></div>`).join('') || '<p class="empty">Sem dados no período.</p>';
}

function heatmap(appts) {
  const hours = Array.from({ length: 12 }, (_, i) => 8 + i);
  const days = [2, 3, 4, 5, 6, 1];
  const grid = {};
  for (const a of appts) { const k = `${parseISO(a.date).getDay()}-${Math.floor(toMin(a.time) / 60)}`; grid[k] = (grid[k] ?? 0) + 1; }
  const max = Math.max(...Object.values(grid), 1);
  let html = `<div class="heat" style="grid-template-columns: 2.4rem repeat(${hours.length}, minmax(0,1fr))"><span></span>${hours.map((h) => `<span class="lbl">${h}h</span>`).join('')}`;
  for (const d of days) {
    html += `<span class="lbl" style="justify-content:flex-start">${WEEKDAYS_SHORT[d]}</span>`;
    for (const h of hours) { const v = grid[`${d}-${h}`] ?? 0; html += `<span class="cell" style="opacity:${v ? 0.12 + (v / max) * 0.88 : 0.05}" title="${WEEKDAYS[d]} ${h}h: ${v} serviços"></span>`; }
  }
  return html + '</div>';
}

// ============ PAINEL ============
function painel() {
  const r = range(state.period), pr = prevRange(r);
  const s = stats(r), p = stats(pr);
  const D = db();
  const days = daysOf(r);
  const byDay = (kind) => days.map((d) => round2(s.lines.filter((l) => l.inv.date === d && l.kind === kind).reduce((a, l) => a + l.qty * l.unit, 0)));
  const svcDaily = byDay('servico'), shopDaily = byDay('produto');
  const totalDaily = days.map((_, i) => svcDaily[i] + shopDaily[i]);

  const cat = (id) => round2(s.lines.filter((l) => l.kind === 'servico' && l.ref === id).reduce((a, l) => a + l.qty * l.unit, 0));
  const prodAgg = {};
  s.lines.filter((l) => l.kind === 'produto').forEach((l) => { prodAgg[l.desc] ??= { qty: 0, rev: 0 }; prodAgg[l.desc].qty += l.qty; prodAgg[l.desc].rev += l.qty * l.unit; });
  const topProd = Object.entries(prodAgg).sort((a, b) => b[1].qty - a[1].qty).slice(0, 6);
  const byBarber = BARBERS.map((b) => ({ b, rev: round2(s.lines.filter((l) => l.barber === b.id).reduce((a, l) => a + l.qty * l.unit, 0)), n: s.done.filter((a) => a.barber === b.id).length }));
  const methods = Object.keys(PAY_METHODS).map((m) => ({ label: PAY_METHODS[m], value: round2(s.inv.filter((i) => i.method === m).reduce((a, i) => a + i.total, 0)) })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const clients = {};
  s.inv.forEach((i) => { clients[i.client] ??= { n: 0, total: 0 }; clients[i.client].n++; clients[i.client].total += i.total; });
  const topClients = Object.entries(clients).sort((a, b) => b[1].total - a[1].total).slice(0, 6);
  const lowStock = D.products.filter((x) => x.stock <= 6).sort((a, b) => a.stock - b.stock);
  const next7 = D.appointments.filter((a) => a.status === 'booked' && inRange(a.date, [iso(today()), iso(addDays(today(), 6))]));
  const newOnes = D.appointments.filter((a) => a.isNew && a.status === 'booked').length;
  const topSvc = SERVICES.map((x) => ({ label: x.name, value: cat(x.id) })).sort((a, b) => b.value - a.value);

  main().innerHTML = `
    <div class="a-head">
      <div><h1>Painel</h1><p>${fmtDate(r[0], { day: 'numeric', month: 'long' })} a ${fmtDate(r[1], { day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      <div class="seg" id="period">${[['30', '30 dias'], ['mes', 'Este mês'], ['mespassado', 'Mês passado'], ['60', '60 dias']].map(([k, l]) => `<button data-period="${k}" aria-pressed="${state.period === k}">${l}</button>`).join('')}</div>
    </div>
    <div class="kpis">
      <div class="kpi"><small>Faturação</small><b>${eur(s.revenue)}</b>${delta(s.revenue, p.revenue)}${spark(totalDaily)}</div>
      <div class="kpi"><small>Serviços feitos</small><b>${s.done.length}</b>${delta(s.done.length, p.done.length)}</div>
      <div class="kpi"><small>Ticket médio</small><b>${eur(s.ticket)}</b>${delta(s.ticket, p.ticket)}</div>
      <div class="kpi"><small>Ocupação das cadeiras</small><b>${nf(s.occupancy * 100)}%</b>${delta(s.occupancy, p.occupancy)}</div>
      <div class="kpi"><small>Vendas da loja</small><b>${eur(s.shopRev)}</b>${delta(s.shopRev, p.shopRev)}</div>
      <div class="kpi"><small>Faltas</small><b>${nf((s.noshow.length / Math.max(1, s.done.length + s.noshow.length)) * 100, 1)}%</b><span class="delta">${s.noshow.length} clientes não apareceram</span></div>
    </div>
    <div class="grid-3">
      <section class="card"><h3>Faturação diária</h3><p class="sub">Serviços e loja, por dia</p>
        <div class="legend-l"><span><i style="background:var(--l-green)"></i>Serviços ${eur(s.svcRev)}</span><span><i style="background:var(--l-green-2)"></i>Loja ${eur(s.shopRev)}</span></div>
        ${stackedBars(days, [{ name: 'Serviços', cls: 'c-svc', values: svcDaily }, { name: 'Loja', cls: 'c-shop', values: shopDaily }])}
      </section>
      <section class="card"><h3>Principais receitas</h3><p class="sub">Peso de cada fonte no total</p>
        ${donut([
          { label: 'Cabelo + barba', value: cat('combo'), color: 'var(--l-green)' },
          { label: 'Corte de cabelo', value: cat('cabelo'), color: 'var(--l-green-2)' },
          { label: 'Barba', value: cat('barba'), color: '#0f2219' },
          { label: 'Produtos', value: s.shopRev, color: '#d9e6dc' },
        ])}
      </section>
    </div>
    <div class="grid-2">
      <section class="card"><h3>Produtos mais vendidos</h3><p class="sub">Unidades no período (balcão e online)</p>
        ${hbars(topProd.map(([n, v]) => ({ label: n, value: v.qty })), { light: true, fmt: (v) => `${v} un.` })}
      </section>
      <section class="card"><h3>Por barbeiro</h3><p class="sub">Faturação de serviços e nº de clientes atendidos</p>
        ${hbars(byBarber.map((x) => ({ label: `${x.b.name} · ${x.n} clientes`, value: x.rev })), { fmt: eur })}
        <h3 style="margin-top:1.2rem">Serviços que mais faturam</h3>
        ${hbars(topSvc, { fmt: eur })}
      </section>
    </div>
    <div class="grid-2">
      <section class="card"><h3>Horas de ponta</h3><p class="sub">Serviços feitos por dia da semana e hora</p>${heatmap(s.done)}</section>
      <section class="card"><h3>Métodos de pagamento</h3><p class="sub">Valor recebido por método</p>${hbars(methods, { light: true, fmt: eur })}</section>
    </div>
    <div class="grid-2">
      <section class="card"><h3>Melhores clientes</h3><p class="sub">Quem mais gastou no período</p>
        <div class="table-wrap"><table class="ledger"><thead><tr><th>Cliente</th><th class="num">Visitas</th><th class="num">Total</th></tr></thead>
        <tbody>${topClients.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="num">${v.n}</td><td class="num">${eur(v.total)}</td></tr>`).join('')}</tbody></table></div>
      </section>
      <section class="card"><h3>A seguir</h3><p class="sub">Próximos 7 dias e alertas</p>
        <p><b class="big-num">${next7.length}</b> marcações nos próximos 7 dias${newOnes ? ` · <span class="pill info">${newOnes} feitas agora no site</span>` : ''}</p>
        <a class="btn btn-green btn-sm" href="#admin-marcacoes">Abrir agenda</a>
        <h3 style="margin-top:1.2rem">Stock baixo</h3>
        ${lowStock.length ? `<ul class="vac-list">${lowStock.map((x) => `<li><span>${esc(x.name)}</span><span class="pill ${x.stock <= 3 ? 'bad' : 'warn'}">${x.stock} em stock</span></li>`).join('')}</ul>` : '<p class="empty">Tudo com stock.</p>'}
      </section>
    </div>`;
  $('#period').addEventListener('click', (e) => { const b = e.target.closest('[data-period]'); if (b) { state.period = b.dataset.period; painel(); } });
}

// ============ FATURAÇÃO ============
function faturacao() {
  const D = db();
  const months = [...new Set(D.invoices.map((i) => i.date.slice(0, 7)))].sort().reverse();
  state.billMonth ??= months[0];
  const q = state.billQuery.toLowerCase();
  const rows = D.invoices.filter((i) =>
    (!state.billMonth || i.date.startsWith(state.billMonth)) &&
    (!state.billSource || i.source === state.billSource) &&
    (!state.billMethod || i.method === state.billMethod) &&
    (!q || i.client.toLowerCase().includes(q) || i.number.toLowerCase().includes(q) || i.lines.some((l) => l.desc.toLowerCase().includes(q))),
  ).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.number.localeCompare(a.number));
  const total = round2(rows.reduce((s, i) => s + i.total, 0));
  const monthLabel = (m) => { const [y, mm] = m.split('-').map(Number); return `${MONTHS[mm - 1]} ${y}`; };

  main().innerHTML = `
    <div class="a-head"><div><h1>Faturação</h1><p>Registo de tudo o que foi faturado: serviços ao balcão, loja online e faturas manuais.</p></div>
      <button class="btn btn-green btn-sm" id="csv">Exportar CSV</button></div>
    <div class="card">
      <div class="a-tools" style="margin-bottom:1rem">
        <select class="a-select" id="f-month" aria-label="Mês"><option value="">Todos os meses</option>${months.map((m) => `<option value="${m}" ${m === state.billMonth ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select>
        <select class="a-select" id="f-source" aria-label="Origem"><option value="">Todas as origens</option>${Object.entries(SOURCES).map(([k, v]) => `<option value="${k}" ${k === state.billSource ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <select class="a-select" id="f-method" aria-label="Método"><option value="">Todos os métodos</option>${Object.entries(PAY_METHODS).map(([k, v]) => `<option value="${k}" ${k === state.billMethod ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <input class="a-input" id="f-q" type="search" placeholder="Procurar cliente, nº ou artigo" value="${esc(state.billQuery)}">
        <span style="margin-left:auto;font-weight:600">${rows.length} documentos · ${eur(total)}</span>
      </div>
      <div class="table-wrap"><table class="ledger">
        <thead><tr><th>Nº</th><th>Data</th><th>Cliente</th><th>Descrição</th><th>Origem</th><th>Método</th><th class="num">Total</th></tr></thead>
        <tbody>${rows.map((i) => `<tr class="clickable" data-inv="${i.id}"><td>${esc(i.number)}${i.isNew ? ' <span class="pill info">novo</span>' : ''}</td><td>${fmtDate(i.date)} ${i.time ?? ''}</td><td>${esc(i.client)}</td><td class="wrap-cell">${esc(i.lines.map((l) => (l.qty > 1 ? `${l.qty}× ` : '') + l.desc).join(', '))}</td><td>${SOURCES[i.source]}</td><td>${PAY_METHODS[i.method]}</td><td class="num">${eur(i.total)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nada encontrado com estes filtros.</td></tr>'}</tbody>
        <tfoot><tr><td colspan="6">Total</td><td class="num">${eur(total)}</td></tr></tfoot>
      </table></div>
    </div>`;
  const bind = (id, key) => $(id).addEventListener(id === '#f-q' ? 'input' : 'change', (e) => {
    state[key] = e.target.value;
    faturacao();
    if (id === '#f-q') { const el = $('#f-q'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  bind('#f-month', 'billMonth'); bind('#f-source', 'billSource'); bind('#f-method', 'billMethod'); bind('#f-q', 'billQuery');
  main().querySelector('tbody').addEventListener('click', (e) => { const tr = e.target.closest('[data-inv]'); if (tr) showInvoice(D.invoices.find((i) => i.id === tr.dataset.inv)); });
  $('#csv').addEventListener('click', () => {
    const csv = [['Numero', 'Data', 'Hora', 'Cliente', 'NIF', 'Descricao', 'Origem', 'Metodo', 'Total']]
      .concat(rows.map((i) => [i.number, i.date, i.time ?? '', i.client, i.nif, i.lines.map((l) => `${l.qty}x ${l.desc}`).join(' + '), SOURCES[i.source], PAY_METHODS[i.method], String(i.total).replace('.', ',')]))
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `faturacao-${state.billMonth || 'tudo'}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
}

function showInvoice(inv) {
  const box = openModal(`<div class="modal-head"><h3>${esc(inv.number)}</h3><div class="a-tools"><button class="btn btn-green btn-sm" id="print-inv">Imprimir</button><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div></div>${invoiceDoc(inv)}`, { wide: true, paper: true });
  $('#print-inv', box).addEventListener('click', printInvoice);
}

function printInvoice() {
  const doc = $('#modal-box .invoice-doc');
  doc.classList.add('print-target');
  window.print();
  setTimeout(() => doc.classList.remove('print-target'), 500);
}

// ============ MARCAÇÕES ============
function marcacoes() {
  const D = db();
  state.agendaDate ??= iso(today());
  const days = state.agendaMode === 'dia' ? [state.agendaDate] : daysOf([state.agendaDate, iso(addDays(parseISO(state.agendaDate), 6))]);
  const blocks = days.map((d) => {
    const list = D.appointments.filter((a) => a.date === d).sort((a, b) => a.time.localeCompare(b.time) || a.barber.localeCompare(b.barber));
    const vac = BARBERS.map((b) => onVacation(D, b.id, d) && `${b.name} de férias`).filter(Boolean);
    const rev = round2(list.filter((a) => a.status === 'done').reduce((s, a) => s + SERVICES.find((x) => x.id === a.service).price, 0));
    return `<section class="card day-block"><h3>${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      <p class="sub">${list.filter((a) => a.status !== 'cancelled').length} marcações${rev ? ` · ${eur(rev)} em serviços concluídos` : ''}${vac.length ? ` · ${vac.join(', ')}` : ''}</p>
      ${list.length ? `<div class="table-wrap"><table class="ledger"><thead><tr><th>Hora</th><th>Barbeiro</th><th>Cliente</th><th>Telefone</th><th>Serviço</th><th>Origem</th><th>Estado</th><th></th></tr></thead><tbody>
      ${list.map((a) => `<tr><td>${a.time}</td><td>${barberName(a.barber)}</td><td>${esc(a.client)}${a.isNew ? ' <span class="pill info">nova</span>' : ''}</td><td>${esc(a.phone)}</td><td>${svcName(a.service)}${a.note ? `<br><small style="color:var(--l-muted)">Corte: ${esc(a.note)}</small>` : ''}</td><td>${a.source === 'site' ? 'Site' : 'Telefone'}</td>
        <td><span class="pill ${STATUS[a.status][1]}">${STATUS[a.status][0]}</span></td>
        <td>${a.status === 'booked' ? `<div class="row-actions"><button data-act="done" data-id="${a.id}">Concluir e cobrar</button><button data-act="noshow" data-id="${a.id}">Faltou</button><button data-act="cancel" data-id="${a.id}">Cancelar</button></div>` : a.invoiceId ? `<div class="row-actions"><button data-act="inv" data-id="${a.invoiceId}">Fatura</button></div>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Sem marcações.</p>'}</section>`;
  }).join('');

  main().innerHTML = `
    <div class="a-head"><div><h1>Marcações</h1><p>A agenda dos dois barbeiros. As marcações feitas no site aparecem aqui logo.</p></div>
      <div class="a-tools">
        <div class="seg" id="mode"><button data-mode="dia" aria-pressed="${state.agendaMode === 'dia'}">Dia</button><button data-mode="semana" aria-pressed="${state.agendaMode === 'semana'}">7 dias</button></div>
        <button class="btn btn-ghost btn-sm" data-shift="-1" aria-label="Anterior">‹</button>
        <input class="a-input" type="date" id="ag-date" value="${state.agendaDate}">
        <button class="btn btn-ghost btn-sm" data-shift="1" aria-label="Seguinte">›</button>
        <button class="btn btn-ghost btn-sm" data-shift="0">Hoje</button>
      </div></div>${blocks}`;

  $('#mode').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { state.agendaMode = b.dataset.mode; marcacoes(); } });
  $('#ag-date').addEventListener('change', (e) => { if (e.target.value) { state.agendaDate = e.target.value; marcacoes(); } });
  $$('[data-shift]', main()).forEach((b) => b.addEventListener('click', () => {
    const k = Number(b.dataset.shift);
    state.agendaDate = k === 0 ? iso(today()) : iso(addDays(parseISO(state.agendaDate), k * (state.agendaMode === 'dia' ? 1 : 7)));
    marcacoes();
  }));
  main().addEventListener('click', onAgendaAction);
}

function onAgendaAction(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !main().contains(b)) return;
  const D = db();
  if (b.dataset.act === 'inv') { showInvoice(D.invoices.find((i) => i.id === b.dataset.id)); return; }
  const a = D.appointments.find((x) => x.id === b.dataset.id);
  if (b.dataset.act === 'noshow') { a.status = 'noshow'; save(); toast(`${a.client} marcado como falta.`); return marcacoes(); }
  if (b.dataset.act === 'cancel') { a.status = 'cancelled'; save(); toast('Marcação cancelada. A hora volta a ficar livre no site.'); return marcacoes(); }
  if (b.dataset.act === 'done') {
    const svc = SERVICES.find((x) => x.id === a.service);
    const box = openModal(`<div class="modal-head"><h3>Cobrar ${eur(svc.price)}</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>
      <p>${esc(a.client)} · ${svc.name} com o ${barberName(a.barber)}</p>
      <div class="done-actions">${['numerario', 'mbway', 'cartao'].map((m) => `<button class="btn btn-green" data-pay="${m}">${PAY_METHODS[m]}</button>`).join('')}</div>`, { paper: true });
    box.addEventListener('click', (ev) => {
      const p = ev.target.closest('[data-pay]');
      if (!p) return;
      const end = toMin(a.time) + a.dur;
      const inv = newInvoice(D, { date: a.date, time: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`, client: a.client,
        lines: [{ desc: `${svc.name} (${barberName(a.barber)})`, qty: 1, unit: svc.price, kind: 'servico', ref: svc.id, barber: a.barber }],
        method: p.dataset.pay, source: 'balcao', apptId: a.id });
      inv.isNew = true;
      a.status = 'done'; a.invoiceId = inv.id;
      save(); closeModal(); toast(`Fatura ${inv.number} emitida.`); marcacoes();
    });
  }
}

// ============ LOJA E STOCK ============
function stock() {
  const D = db();
  const r = range('60');
  const sold = {};
  D.invoices.filter((i) => inRange(i.date, r)).forEach((i) => i.lines.filter((l) => l.kind === 'produto').forEach((l) => { sold[l.ref] ??= { q: 0, rev: 0 }; sold[l.ref].q += l.qty; sold[l.ref].rev += l.qty * l.unit; }));
  main().innerHTML = `
    <div class="a-head"><div><h1>Loja e stock</h1><p>Preços e quantidades usados na loja do site. As alterações ficam guardadas logo.</p></div></div>
    <div class="card"><div class="table-wrap"><table class="ledger">
      <thead><tr><th>Produto</th><th>Categoria</th><th class="num">Preço</th><th class="num">Stock</th><th class="num">Vendidos (60 dias)</th><th class="num">Receita (60 dias)</th><th>Estado</th></tr></thead>
      <tbody>${D.products.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.cat}</td>
        <td class="num"><input class="a-input" style="width:6rem;text-align:right" type="number" step="0.5" min="0" data-price="${p.id}" value="${p.price}" aria-label="Preço de ${esc(p.name)}"></td>
        <td class="num"><input class="a-input" style="width:5rem;text-align:right" type="number" min="0" data-stock="${p.id}" value="${p.stock}" aria-label="Stock de ${esc(p.name)}"></td>
        <td class="num">${sold[p.id]?.q ?? 0}</td><td class="num">${eur(sold[p.id]?.rev ?? 0)}</td>
        <td>${p.stock === 0 ? '<span class="pill bad">Esgotado</span>' : p.stock <= 6 ? '<span class="pill warn">Repor</span>' : '<span class="pill ok">OK</span>'}</td></tr>`).join('')}</tbody>
    </table></div></div>`;
  main().addEventListener('change', onStockChange);
}
function onStockChange(e) {
  const t = e.target;
  if (!t.dataset.price && !t.dataset.stock) return;
  const D = db();
  const p = D.products.find((x) => x.id === (t.dataset.price || t.dataset.stock));
  const v = Math.max(0, Number(t.value) || 0);
  if (t.dataset.price) p.price = round2(v); else p.stock = Math.floor(v);
  save(); toast(`${p.name} atualizado.`); stock();
}

// ============ HORÁRIO E FÉRIAS ============
function horario() {
  const D = db();
  const b = state.schedBarber;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const t = iso(today());
  const vacs = [...D.vacations].sort((x, y) => y.from.localeCompare(x.from));
  main().innerHTML = `
    <div class="a-head"><div><h1>Horário e férias</h1><p>O calendário de marcações do site usa estas horas. Um dia desligado ou de férias deixa de ter vagas.</p></div></div>
    <div>
      <section class="card">
        <div class="a-head" style="margin-bottom:.8rem"><h3>Horas de trabalho</h3>
          <div class="seg" id="sched-b">${BARBERS.map((x) => `<button data-b="${x.id}" aria-pressed="${x.id === b}">${x.name}</button>`).join('')}</div></div>
        <div class="sched">${order.map((wd) => {
          const d = D.schedule[b][wd];
          return `<span>${WEEKDAYS[wd]}</span>
            <label class="switch"><input type="checkbox" data-wd="${wd}" data-k="on" ${d.on ? 'checked' : ''} aria-label="${WEEKDAYS[wd]} a trabalhar"><span></span></label>
            <span class="times">${d.on ? `
              <input class="a-input" type="time" data-wd="${wd}" data-k="open" value="${d.open}" aria-label="Abre"> às
              <input class="a-input" type="time" data-wd="${wd}" data-k="close" value="${d.close}" aria-label="Fecha">
              · almoço <input class="a-input" type="time" data-wd="${wd}" data-k="breakStart" value="${d.breakStart ?? ''}" aria-label="Início do almoço"> às
              <input class="a-input" type="time" data-wd="${wd}" data-k="breakEnd" value="${d.breakEnd ?? ''}" aria-label="Fim do almoço">` : 'Folga'}</span>`;
        }).join('')}</div>
      </section>
      <section class="card">
        <h3>Férias e ausências</h3><p class="sub">Nesses dias o barbeiro não aparece com vagas no site.</p>
        <form class="form-row" id="vac-form">
          <label>Barbeiro<select class="a-select" id="v-b">${BARBERS.map((x) => `<option value="${x.id}">${x.name}</option>`).join('')}</select></label>
          <label>De<input class="a-input" type="date" id="v-from" required value="${iso(addDays(today(), 7))}"></label>
          <label>Até<input class="a-input" type="date" id="v-to" required value="${iso(addDays(today(), 9))}"></label>
          <label style="flex:1;min-width:9rem">Motivo<input class="a-input" id="v-note" placeholder="Férias" value="Férias"></label>
          <button class="btn btn-green btn-sm" type="submit">Adicionar</button>
        </form>
        <ul class="vac-list">${vacs.map((v) => {
          const affected = D.appointments.filter((a) => a.barber === v.barber && a.status === 'booked' && a.date >= v.from && a.date <= v.to).length;
          return `<li class="${v.to < t ? 'past' : ''}"><span><b>${barberName(v.barber)}</b> · ${fmtDate(v.from)}${v.to !== v.from ? ` a ${fmtDate(v.to)}` : ''} · ${esc(v.note)}</span>
            <span class="row-actions">${affected ? `<span class="pill bad">${affected} marcações por remarcar</span>` : ''}${v.to < t ? '<span class="pill">passou</span>' : `<button data-delvac="${v.id}">Apagar</button>`}</span></li>`;
        }).join('')}</ul>
      </section>
    </div>`;

  $('#sched-b').addEventListener('click', (e) => { const x = e.target.closest('[data-b]'); if (x) { state.schedBarber = x.dataset.b; horario(); } });
  $('.sched').addEventListener('change', (e) => {
    const el = e.target; const d = D.schedule[b][el.dataset.wd];
    if (el.dataset.k === 'on') d.on = el.checked;
    else d[el.dataset.k] = el.value || null;
    if (d.on && toMin(d.close) <= toMin(d.open)) { toast('A hora de fecho tem de ser depois da abertura.'); return horario(); }
    save(); toast(`Horário do ${barberName(b)} guardado.`); horario();
  });
  $('#vac-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const from = $('#v-from').value, to = $('#v-to').value;
    if (!from || !to || to < from) { toast('A data final tem de ser igual ou depois da inicial.'); return; }
    const v = { id: `v${Date.now()}`, barber: $('#v-b').value, from, to, note: $('#v-note').value.trim() || 'Férias' };
    D.vacations.push(v);
    save();
    const affected = D.appointments.filter((a) => a.barber === v.barber && a.status === 'booked' && a.date >= from && a.date <= to).length;
    toast(affected ? `Férias guardadas. Há ${affected} marcações nesses dias para remarcar.` : 'Férias guardadas.');
    horario();
  });
  $('.vac-list').addEventListener('click', (e) => {
    const x = e.target.closest('[data-delvac]');
    if (!x) return;
    D.vacations = D.vacations.filter((v) => v.id !== x.dataset.delvac);
    save(); toast('Ausência apagada.'); horario();
  });
}

// ============ EMITIR FATURA ============
function faturas() {
  const D = db();
  state.draft ??= { client: '', nif: '', method: 'numerario', date: iso(today()), lines: [{ desc: 'Corte de cabelo', qty: 1, unit: 12 }] };
  const dr = state.draft;
  const draftInv = () => ({ number: `FT ${dr.date.slice(0, 4)}/${String(D.seq.inv + 1).padStart(4, '0')} (rascunho)`, date: dr.date, client: dr.client, nif: dr.nif, method: dr.method, source: 'manual', lines: dr.lines.filter((l) => l.desc), total: invoiceTotal(dr.lines.filter((l) => l.desc)) });

  main().innerHTML = `
    <div class="a-head"><div><h1>Emitir fatura</h1><p>Para serviços fora do sistema, vales, empresas ou faturas com NIF pedidas depois.</p></div></div>
    <div class="inv-builder">
      <section class="card">
        <form id="inv-form" novalidate>
          <div class="form-row">
            <label style="flex:2;min-width:12rem">Cliente<input class="a-input" id="d-client" value="${esc(dr.client)}" placeholder="Consumidor final" list="client-list"></label>
            <label style="flex:1;min-width:8rem">NIF<input class="a-input" id="d-nif" inputmode="numeric" maxlength="9" value="${esc(dr.nif)}" placeholder="999999990"></label>
          </div>
          <datalist id="client-list">${[...new Set(D.invoices.map((i) => i.client))].sort().map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
          <div class="form-row" style="margin-top:.6rem">
            <label>Data<input class="a-input" type="date" id="d-date" value="${dr.date}"></label>
            <label>Pagamento<select class="a-select" id="d-method">${Object.entries(PAY_METHODS).map(([k, v]) => `<option value="${k}" ${k === dr.method ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          </div>
          <h3 style="margin-top:1.2rem">Linhas</h3>
          <div class="inv-lines" id="d-lines">${dr.lines.map((l, i) => `<div class="inv-line">
            <input class="a-input" data-i="${i}" data-k="desc" value="${esc(l.desc)}" placeholder="Descrição" aria-label="Descrição">
            <input class="a-input" data-i="${i}" data-k="qty" type="number" min="1" value="${l.qty}" aria-label="Quantidade">
            <input class="a-input" data-i="${i}" data-k="unit" type="number" min="0" step="0.5" value="${l.unit}" aria-label="Preço unitário">
            <button type="button" class="icon-btn" style="width:34px;height:34px;border-color:var(--l-line)" data-rm="${i}" aria-label="Remover linha">✕</button></div>`).join('')}</div>
          <p class="sub" style="margin:.2rem 0 .4rem">Adicionar rápido</p>
          <div class="quick-add">${SERVICES.map((s) => `<button type="button" data-qa="${esc(s.name)}|${s.price}">${s.name}</button>`).join('')}${D.products.map((p) => `<button type="button" data-qa="${esc(p.name)}|${p.price}">${esc(p.name)}</button>`).join('')}<button type="button" data-qa="|0">Linha livre</button></div>
          <div class="done-actions"><button class="btn btn-green" type="submit">Emitir fatura</button><button class="btn btn-ghost btn-sm" type="button" id="d-clear">Limpar</button></div>
        </form>
      </section>
      <section id="d-preview">${invoiceDoc(draftInv())}</section>
    </div>`;

  const refresh = () => { $('#d-preview').innerHTML = invoiceDoc(draftInv()); };
  const form = $('#inv-form');
  form.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'd-client') dr.client = el.value;
    else if (el.id === 'd-nif') dr.nif = el.value.replace(/\D/g, '');
    else if (el.id === 'd-date') dr.date = el.value || iso(today());
    else if (el.id === 'd-method') dr.method = el.value;
    else if (el.dataset.k) { const l = dr.lines[el.dataset.i]; l[el.dataset.k] = el.dataset.k === 'desc' ? el.value : Math.max(0, Number(el.value) || 0); }
    refresh();
  });
  form.addEventListener('change', (e) => { if (e.target.id === 'd-method') { dr.method = e.target.value; refresh(); } });
  form.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]'), qa = e.target.closest('[data-qa]');
    if (rm) { dr.lines.splice(Number(rm.dataset.rm), 1); if (!dr.lines.length) dr.lines.push({ desc: '', qty: 1, unit: 0 }); faturas(); }
    if (qa) { const [desc, unit] = qa.dataset.qa.split('|'); const blank = dr.lines.findIndex((l) => !l.desc); const line = { desc, qty: 1, unit: Number(unit) }; if (blank >= 0) dr.lines[blank] = line; else dr.lines.push(line); faturas(); }
    if (e.target.id === 'd-clear') { state.draft = null; faturas(); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const lines = dr.lines.filter((l) => l.desc && l.qty > 0).map((l) => ({ ...l, kind: SERVICES.some((s) => s.name === l.desc) ? 'servico' : 'produto', ref: (SERVICES.find((s) => s.name === l.desc) ?? D.products.find((p) => p.name === l.desc))?.id ?? null }));
    if (!lines.length) { toast('Acrescenta pelo menos uma linha com descrição.'); return; }
    if (dr.nif && dr.nif.length !== 9) { toast('O NIF tem 9 dígitos.'); return; }
    const inv = newInvoice(D, { date: dr.date, time: new Date().toTimeString().slice(0, 5), client: dr.client.trim() || 'Consumidor final', nif: dr.nif, lines, method: dr.method, source: 'manual' });
    inv.isNew = true;
    save();
    state.draft = null;
    toast(`Fatura ${inv.number} emitida.`);
    showInvoice(inv);
    faturas();
  });
}


// ============ MENSAGENS (email e WhatsApp) ============
// No protótipo o envio é simulado e fica registado. A versão real envia pela API do WhatsApp Business e por um serviço de email.
const TEMPLATES = {
  lembrete: { name: 'Lembrete de marcação', subject: 'Lembrete: {servico} {data} às {hora}',
    text: 'Olá {nome}, lembramos a tua marcação de {servico} com o {barbeiro}, {data} às {hora}. Se não puderes vir, responde a esta mensagem para libertarmos a hora. Johnny King Moustache' },
  confirmacao: { name: 'Marcação confirmada', subject: 'Marcação confirmada: {data} às {hora}',
    text: 'Olá {nome}, está confirmada a tua marcação de {servico} com o {barbeiro}, {data} às {hora}. Rua de Aldoar, 000. Até lá.' },
  remarcar: { name: 'Precisamos de remarcar', subject: 'Precisamos de remarcar a tua marcação',
    text: 'Olá {nome}, tivemos um imprevisto e temos de remarcar o teu {servico} de {data} às {hora}. Escolhe outra hora em xickoh.com/barbearia ou responde a esta mensagem. Pedimos desculpa.' },
  livre: { name: 'Vaga livre', subject: 'Há uma vaga livre na Johnny King Moustache',
    text: 'Olá {nome}, ficou uma vaga livre {data} às {hora} com o {barbeiro}. Se quiseres, responde SIM e ficas com ela.' },
  livre2: { name: 'Mensagem livre', subject: 'Johnny King Moustache', text: 'Olá {nome}, ' },
};

const slug = (n) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');
const emailOf = (n) => `${slug(n)}@exemplo.pt`;
const dayWord = (ds) => {
  const diff = Math.round((parseISO(ds) - today()) / 864e5);
  return diff === 0 ? 'hoje' : diff === 1 ? 'amanhã' : fmtDate(ds, { weekday: 'long', day: 'numeric', month: 'long' });
};

function vars(client, appt) {
  return { nome: client.split(' ')[0], servico: appt ? svcName(appt.service).toLowerCase() : 'corte', barbeiro: appt ? barberName(appt.barber) : 'João',
    data: appt ? dayWord(appt.date) : 'amanhã', hora: appt ? appt.time : '10:00' };
}
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? `{${k}}`);

function logMessage({ channel, client, tpl, text, subject, apptId = null }) {
  const D = db();
  const now = new Date();
  D.messages.push({ id: `m${Date.now()}${Math.floor(Math.random() * 99)}`, channel, client, to: channel === 'whatsapp' ? (D.appointments.find((a) => a.client === client)?.phone ?? '') : emailOf(client),
    tpl, text, subject, apptId, date: iso(now), time: now.toTimeString().slice(0, 5) });
  save();
}

function preview(channel, client, text, subject) {
  if (channel === 'whatsapp') {
    return `<div class="wa-phone"><div class="wa-head"><span class="wa-avatar">${esc(client.slice(0, 1) || '?')}</span><b>${esc(client || 'Cliente')}</b></div>
      <div class="wa-body"><div class="wa-bubble">${esc(text).replace(/\n/g, '<br>')}<span class="wa-time">${new Date().toTimeString().slice(0, 5)} ✓✓</span></div></div></div>`;
  }
  return `<div class="mail-prev"><dl><dt>De</dt><dd>Johnny King Moustache</dd><dt>Para</dt><dd>${esc(client ? emailOf(client) : '')}</dd><dt>Assunto</dt><dd><b>${esc(subject)}</b></dd></dl>
    <div class="mail-body">${esc(text).replace(/\n/g, '<br>')}</div><div class="mail-sign">Johnny King Moustache · Rua de Aldoar, 000, Porto</div></div>`;
}

function sendModal({ channel, client, tpl, apptId, text, subject, onDone }) {
  const box = openModal(`<div class="modal-head"><h3>${channel === 'whatsapp' ? 'WhatsApp' : 'Email'} para ${esc(client)}</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>
    ${preview(channel, client, text, subject)}
    <p class="sub" style="margin:.8rem 0 0">Protótipo: o envio é simulado e fica registado no histórico. Nenhuma mensagem sai.</p>
    <div class="done-actions"><button class="btn btn-green" id="do-send">Enviar</button><button class="btn btn-ghost" data-close="modal">Cancelar</button></div>`, { paper: true });
  $('#do-send', box).addEventListener('click', () => {
    logMessage({ channel, client, tpl, text, subject, apptId });
    closeModal();
    toast(`${channel === 'whatsapp' ? 'WhatsApp' : 'Email'} enviado a ${client.split(' ')[0]} (simulado).`);
    onDone?.();
  });
}

function mensagens() {
  const D = db();
  const m = state.msg;
  const t0 = iso(today());
  // próximo dia com marcações para lembrar
  let remDay = iso(addDays(today(), 1));
  for (let i = 1; i < 8; i++) {
    const d = iso(addDays(today(), i));
    if (D.appointments.some((a) => a.date === d && a.status === 'booked')) { remDay = d; break; }
  }
  const upcoming = D.appointments.filter((a) => a.date === remDay && a.status === 'booked').sort((a, b) => a.time.localeCompare(b.time));
  const sentFor = (id, ch) => D.messages.some((x) => x.apptId === id && x.tpl === 'lembrete' && x.channel === ch);
  const clients = [...new Set(D.appointments.map((a) => a.client))].sort();

  const nextAppt = (c) => D.appointments.filter((a) => a.client === c && a.status === 'booked' && a.date >= t0).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  const tpl = TEMPLATES[m.tpl];
  const v = vars(m.client || 'Cliente', nextAppt(m.client));
  const text = m.text ?? fill(tpl.text, v);
  const subject = fill(tpl.subject, v);
  const log = [...D.messages].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 30);

  main().innerHTML = `
    <div class="a-head"><div><h1>Mensagens</h1><p>Lembretes e avisos aos clientes por WhatsApp e email. No protótipo o envio é simulado.</p></div></div>
    <div class="grid-2">
      <section class="card">
        <h3>Lembretes para ${dayWord(remDay)}</h3><p class="sub">${upcoming.length} marcações. Um clique envia o lembrete.</p>
        <div class="table-wrap rem-list"><table class="ledger"><thead><tr><th>Hora</th><th>Cliente</th><th>Barbeiro</th><th></th></tr></thead><tbody>
        ${upcoming.map((a) => `<tr><td>${a.time}</td><td>${esc(a.client)}</td><td>${barberName(a.barber)}</td><td><div class="row-actions">
          ${['whatsapp', 'email'].map((ch) => sentFor(a.id, ch) ? `<span class="pill ok">${ch === 'whatsapp' ? 'WhatsApp' : 'Email'} enviado</span>` : `<button data-rem="${a.id}" data-ch="${ch}">${ch === 'whatsapp' ? 'WhatsApp' : 'Email'}</button>`).join('')}</div></td></tr>`).join('') || '<tr><td colspan="4" class="empty">Sem marcações nos próximos dias.</td></tr>'}
        </tbody></table></div>
        ${upcoming.some((a) => !sentFor(a.id, 'whatsapp')) ? '<div class="done-actions"><button class="btn btn-green btn-sm" id="rem-all">Enviar a todos por WhatsApp</button></div>' : ''}
      </section>
      <section class="card">
        <h3>Nova mensagem</h3><p class="sub">Escolhe o cliente, o canal e o modelo. Os campos entre chavetas preenchem-se sozinhos.</p>
        <form id="msg-form" class="msg-form">
          <label>Cliente<input class="a-input" id="m-client" list="m-clients" value="${esc(m.client)}" placeholder="Nome do cliente" autocomplete="off"></label>
          <datalist id="m-clients">${clients.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
          <div class="form-row"><div class="seg" id="m-channel"><button type="button" data-ch="whatsapp" aria-pressed="${m.channel === 'whatsapp'}">WhatsApp</button><button type="button" data-ch="email" aria-pressed="${m.channel === 'email'}">Email</button></div>
            <select class="a-select" id="m-tpl" aria-label="Modelo">${Object.entries(TEMPLATES).map(([k, x]) => `<option value="${k}" ${k === m.tpl ? 'selected' : ''}>${x.name}</option>`).join('')}</select></div>
          <label>Mensagem<textarea class="a-input" id="m-text" rows="5">${esc(text)}</textarea></label>
          <button class="btn btn-green" type="submit">Pré-visualizar e enviar</button>
        </form>
        <div id="m-prev" style="margin-top:1rem">${preview(m.channel, m.client, text, subject)}</div>
      </section>
    </div>
    <section class="card"><h3>Histórico</h3><p class="sub">Mensagens enviadas a partir daqui</p>
      <div class="table-wrap"><table class="ledger"><thead><tr><th>Data</th><th>Canal</th><th>Para</th><th>Modelo</th><th>Mensagem</th></tr></thead><tbody>
      ${log.map((x) => `<tr><td>${fmtDate(x.date)} ${x.time}</td><td>${x.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}</td><td>${esc(x.client)}<br><small style="color:var(--l-muted)">${esc(x.to)}</small></td><td>${TEMPLATES[x.tpl]?.name ?? ''}</td><td class="wrap-cell">${esc(x.text.length > 90 ? x.text.slice(0, 90) + '…' : x.text)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Ainda não foi enviada nenhuma mensagem. Envia um lembrete acima.</td></tr>'}
      </tbody></table></div></section>`;

  const repreview = () => { $('#m-prev').innerHTML = preview(m.channel, m.client, $('#m-text').value, fill(TEMPLATES[m.tpl].subject, vars(m.client || 'Cliente', nextAppt(m.client)))); };
  main().querySelector('tbody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rem]');
    if (!b) return;
    const a = D.appointments.find((x) => x.id === b.dataset.rem);
    const vv = vars(a.client, a), T = TEMPLATES.lembrete;
    sendModal({ channel: b.dataset.ch, client: a.client, tpl: 'lembrete', apptId: a.id, text: fill(T.text, vv), subject: fill(T.subject, vv), onDone: mensagens });
  });
  $('#rem-all')?.addEventListener('click', () => {
    let n = 0;
    for (const a of upcoming) if (!sentFor(a.id, 'whatsapp')) { const vv = vars(a.client, a); logMessage({ channel: 'whatsapp', client: a.client, tpl: 'lembrete', text: fill(TEMPLATES.lembrete.text, vv), subject: '', apptId: a.id }); n++; }
    toast(`${n} lembretes enviados por WhatsApp (simulado).`);
    mensagens();
  });
  $('#m-client').addEventListener('input', (e) => { m.client = e.target.value; if (m.text === null) { $('#m-text').value = fill(TEMPLATES[m.tpl].text, vars(m.client || 'Cliente', nextAppt(m.client))); } repreview(); });
  $('#m-text').addEventListener('input', (e) => { m.text = e.target.value; repreview(); });
  $('#m-tpl').addEventListener('change', (e) => { m.tpl = e.target.value; m.text = null; mensagens(); });
  $('#m-channel').addEventListener('click', (e) => { const b = e.target.closest('[data-ch]'); if (b) { m.channel = b.dataset.ch; mensagens(); } });
  $('#msg-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!clients.includes(m.client)) { toast('Escolhe um cliente da lista.'); $('#m-client').focus(); return; }
    const T = TEMPLATES[m.tpl];
    sendModal({ channel: m.channel, client: m.client, tpl: m.tpl, text: $('#m-text').value, subject: fill(T.subject, vars(m.client, nextAppt(m.client))), onDone: () => { m.text = null; mensagens(); } });
  });
}


// ============ INTEGRAÇÕES (configuração de email, WhatsApp e assistente de voz/IA) ============
// Só mostra como ficaria configurado: nada se liga a serviços reais e os dados ficam no browser.
const PROVIDERS = { resend: 'Resend', brevo: 'Brevo', ses: 'Amazon SES' };
const ALEXA_PERMS = [
  ['today', 'Ler as marcações de hoje', 'Quem vem hoje e a que horas.'],
  ['next', 'Dizer a próxima marcação', 'O próximo cliente, serviço e barbeiro.'],
  ['tomorrow', 'Ler as marcações de amanhã', 'Quantas são e a primeira hora.'],
  ['billing', 'Dizer a faturação do dia', 'Pede sempre o PIN falado.'],
  ['create', 'Criar marcações por voz', 'Repete os dados e espera a tua confirmação.'],
  ['cancel', 'Cancelar marcações por voz', 'Repete a marcação e espera a tua confirmação.'],
  ['message', 'Enviar mensagens a clientes', 'Lê a mensagem em voz alta antes de enviar.'],
];
const setPath = (obj, path, val) => { const k = path.split('.'); const last = k.pop(); k.reduce((o, x) => o[x], obj)[last] = val; };

function statusPill(on) { return on ? '<span class="pill ok">Ligado</span>' : '<span class="pill">Por ligar</span>'; }
const sw = (path, on, label) => `<label class="switch-row"><span>${label}</span><span class="switch"><input type="checkbox" data-path="${path}" ${on ? 'checked' : ''}><span></span></span></label>`;

function answerFor(q, cfg) {
  const D = db();
  const t0 = iso(today()), t1 = iso(addDays(today(), 1));
  const who = (a) => cfg.nameMode === 'none' ? 'um cliente' : cfg.nameMode === 'full' ? a.client : a.client.split(' ')[0];
  const day = (d) => D.appointments.filter((a) => a.date === d && a.status === 'booked').sort((a, b) => a.time.localeCompare(b.time));
  const nowHM = new Date().toTimeString().slice(0, 5);
  const say = (a) => `${a.time}, ${who(a)}, ${svcName(a.service).toLowerCase()} com o ${barberName(a.barber)}`;
  if (q === 'hoje') {
    if (!cfg.perms.today) return 'Não tenho permissão para ler as marcações. Podes ativá-la nas definições do assistente.';
    const l = day(t0).filter((a) => a.time >= nowHM);
    return l.length ? `Ainda tens ${l.length} marcações hoje. A seguir: ${say(l[0])}${l[1] ? `; depois ${say(l[1])}` : ''}.` : 'Já não tens mais marcações hoje.';
  }
  if (q === 'proxima') {
    if (!cfg.perms.next) return 'Não tenho permissão para dizer a próxima marcação.';
    const a = D.appointments.filter((x) => x.status === 'booked' && (x.date + x.time) >= (t0 + nowHM)).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))[0];
    return a ? `A próxima marcação é ${a.date === t0 ? 'hoje' : a.date === t1 ? 'amanhã' : dayWord(a.date)}: ${say(a)}.` : 'Não há marcações a seguir.';
  }
  if (q === 'amanha') {
    if (!cfg.perms.tomorrow) return 'Não tenho permissão para ler as marcações de amanhã.';
    const l = day(t1);
    return l.length ? `Amanhã tens ${l.length} marcações. A primeira é às ${l[0].time}, com o ${barberName(l[0].barber)}.` : 'Amanhã não tens marcações.';
  }
  if (!cfg.perms.billing) return 'Não tenho permissão para falar de faturação. Podes ativá-la nas definições do assistente.';
  const v = round2(D.invoices.filter((i) => i.date === t0).reduce((s, i) => s + i.total, 0));
  return `Hoje faturaste ${eur(v).replace(',', ' euros e ').replace(' €', ' cêntimos')}.`.replace('euros e 00 cêntimos', 'euros');
}

function integracoes() {
  const D = db(), I = D.integrations, E = I.email, W = I.whatsapp, A = I.alexa;
  const dom = E.domain;
  main().innerHTML = `
    <div class="a-head"><div><h1>Integrações</h1><p>Como ficam ligados o email, o WhatsApp e o assistente de voz. Neste protótipo só se vê a configuração: nada se liga a serviços reais.</p></div></div>
    <div class="flow" aria-label="Esquema">
      <span class="flow-node">Site e backoffice</span><i>⇄</i><span class="flow-node flow-core">API da barbearia<small>marcações · clientes · faturas</small></span><i>⇄</i>
      <span class="flow-stack"><span class="flow-node">Email</span><span class="flow-node">WhatsApp</span><span class="flow-node">Alexa e IA</span></span>
    </div>

    <section class="card integ">
      <header class="integ-head"><div><h3>Email</h3><p class="sub">Confirmações e lembretes enviados a partir do teu domínio.</p></div>${statusPill(E.on)}</header>
      <div class="form-row" style="margin-bottom:.8rem">
        <label>Serviço de envio<select class="a-select" data-path="email.provider">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}" ${E.provider === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label style="flex:1;min-width:11rem">Chave de API<input class="a-input" type="password" data-path="email.apiKey" value="${esc(E.apiKey)}" autocomplete="off"></label>
      </div>
      <div class="form-row" style="margin-bottom:.8rem">
        <label style="flex:1;min-width:11rem">Nome do remetente<input class="a-input" data-path="email.senderName" value="${esc(E.senderName)}"></label>
        <label style="flex:1;min-width:13rem">Email do remetente<input class="a-input" type="email" data-path="email.senderEmail" value="${esc(E.senderEmail)}"></label>
        <label style="flex:1;min-width:13rem">Respostas vão para<input class="a-input" type="email" data-path="email.replyTo" value="${esc(E.replyTo)}"></label>
      </div>
      <div class="grid-2" style="gap:18px">
        <div><h4 class="integ-sub">Domínio johnnykingmoustache.pt</h4>
          <ul class="dns">${[['spf', 'SPF', 'Diz quem pode enviar em nome do domínio'], ['dkim', 'DKIM', 'Assina cada email'], ['dmarc', 'DMARC', 'Define o que fazer com falsificações']].map(([k, n, d]) => `<li><span class="dns-dot ${dom[k] ? 'ok' : ''}"></span><b>${n}</b><span>${d}</span><em>${dom[k] ? 'Verificado' : 'Em falta'}</em></li>`).join('')}</ul>
          ${dom.dmarc ? '' : '<button class="btn btn-ghost btn-sm" id="verify-dns" style="color:var(--l-ink)">Verificar DMARC</button>'}</div>
        <div><h4 class="integ-sub">Envios automáticos</h4>
          ${sw('email.auto.confirm', E.auto.confirm, 'Confirmação logo após marcar')}
          ${sw('email.auto.reminder', E.auto.reminder, 'Lembrete antes da marcação')}
          ${sw('email.auto.thanks', E.auto.thanks, 'Agradecimento depois do corte')}
          <label class="switch-row"><span>Lembrar com antecedência de</span><select class="a-select" data-path="email.reminderHours">${['2', '24', '48'].map((h) => `<option value="${h}" ${E.reminderHours === h ? 'selected' : ''}>${h} horas</option>`).join('')}</select></label></div>
      </div>
      <div class="done-actions"><button class="btn btn-green btn-sm" id="email-test">Enviar email de teste</button>${E.on ? '<button class="btn btn-ghost btn-sm" id="email-off" style="color:var(--l-ink)">Desligar</button>' : '<button class="btn btn-green btn-sm" id="email-on">Ligar</button>'}</div>
    </section>

    <section class="card integ">
      <header class="integ-head"><div><h3>WhatsApp</h3><p class="sub">Número da barbearia ligado ao WhatsApp Business.</p></div>${statusPill(W.on)}</header>
      ${W.on ? `<div class="form-row" style="margin-bottom:.8rem"><label style="flex:1;min-width:12rem">Número ligado<input class="a-input" data-path="whatsapp.number" value="${esc(W.number)}"></label>
        <button class="btn btn-ghost btn-sm" id="wa-off" style="color:var(--l-ink)">Desligar</button></div>
        <div class="grid-2" style="gap:18px">
          <div><h4 class="integ-sub">Envios automáticos</h4>
            ${sw('whatsapp.auto.confirm', W.auto.confirm, 'Confirmação logo após marcar')}
            ${sw('whatsapp.auto.reminder', W.auto.reminder, 'Lembrete antes da marcação')}
            ${sw('whatsapp.auto.cancel', W.auto.cancel, 'Aviso quando uma marcação é cancelada')}
            <label class="switch-row"><span>Lembrar com antecedência de</span><select class="a-select" data-path="whatsapp.reminderHours">${['2', '24', '48'].map((h) => `<option value="${h}" ${W.reminderHours === h ? 'selected' : ''}>${h} horas</option>`).join('')}</select></label></div>
          <div><h4 class="integ-sub">Modelos de mensagem</h4>
            <p class="sub" style="margin-bottom:.5rem">O WhatsApp só deixa a barbearia começar uma conversa com modelos aprovados pela Meta.</p>
            <ul class="dns">${[['lembrete', 'Lembrete de marcação'], ['confirmacao', 'Marcação confirmada'], ['remarcar', 'Precisamos de remarcar']].map(([k, n]) => `<li><span class="dns-dot ${W.templates[k] === 'approved' ? 'ok' : 'wait'}"></span><b>${n}</b><span></span><em>${W.templates[k] === 'approved' ? 'Aprovado' : 'Em análise'}</em></li>`).join('')}</ul>
            <h4 class="integ-sub" style="margin-top:.9rem">Respostas dos clientes</h4>
            ${sw('whatsapp.aiReplies', W.aiReplies, 'Deixar a IA tratar das respostas')}
            ${W.aiReplies ? `<label class="switch-row"><span>Quando o cliente pede uma hora</span><select class="a-select" data-path="whatsapp.aiMode"><option value="propose" ${W.aiMode === 'propose' ? 'selected' : ''}>Propõe e eu aprovo</option><option value="book" ${W.aiMode === 'book' ? 'selected' : ''}>Marca sozinha se houver vaga</option></select></label>` : ''}</div>
        </div>` : `<p>Para ligar, lê um código QR com o WhatsApp Business do telemóvel da barbearia.</p><div class="done-actions"><button class="btn btn-green btn-sm" id="wa-on">Ligar WhatsApp</button></div>`}
    </section>

    <section class="card integ">
      <header class="integ-head"><div><h3>Assistente de voz e IA</h3><p class="sub">Perguntar à Alexa pelas marcações. Só faz o que autorizares aqui.</p></div>${statusPill(A.on)}</header>
      ${A.on ? `<div class="form-row" style="margin-bottom:1rem"><span><b>Dispositivo</b><br>${esc(A.device)}</span>
          <label>Nomes dos clientes<select class="a-select" data-path="alexa.nameMode"><option value="first" ${A.nameMode === 'first' ? 'selected' : ''}>Só o primeiro nome</option><option value="full" ${A.nameMode === 'full' ? 'selected' : ''}>Nome completo</option><option value="none" ${A.nameMode === 'none' ? 'selected' : ''}>Nenhum (diz "um cliente")</option></select></label>
          <label>PIN falado<input class="a-input" style="width:6rem" inputmode="numeric" maxlength="4" data-path="alexa.pin" value="${esc(A.pin)}" placeholder="4 dígitos"></label>
          <button class="btn btn-ghost btn-sm" id="alexa-off" style="color:var(--l-ink)">Desligar</button></div>
        <div class="grid-2" style="gap:18px">
          <div><h4 class="integ-sub">O que a Alexa pode fazer</h4>
            ${ALEXA_PERMS.map(([k, n, d]) => `<label class="switch-row"><span>${n}<small>${d}</small></span><span class="switch"><input type="checkbox" data-path="alexa.perms.${k}" ${A.perms[k] ? 'checked' : ''}><span></span></span></label>`).join('')}</div>
          <div><h4 class="integ-sub">Experimentar</h4>
            <p class="sub" style="margin-bottom:.5rem">Diz isto à Alexa e vê o que responderia com os dados de agora.</p>
            <div class="try-list">${[['hoje', 'Alexa, pergunta ao Johnny King que marcações tenho hoje'], ['proxima', 'Alexa, pergunta ao Johnny King quem é o próximo'], ['amanha', 'Alexa, pergunta ao Johnny King como está amanhã'], ['fatura', 'Alexa, pergunta ao Johnny King quanto faturei hoje']].map(([k, f]) => `<button class="try-btn" data-try="${k}">“${f}”</button>`).join('')}</div>
            <div class="alexa-bubble" id="alexa-ans" hidden></div></div>
        </div>` : `<p>Para ligar, ativa a skill “Johnny King” na app Alexa e introduz o código que vai aparecer aqui.</p><div class="done-actions"><button class="btn btn-green btn-sm" id="alexa-on">Ligar Alexa</button></div>`}
    </section>`;

  // alterações nos campos e interruptores
  main().addEventListener('change', onIntegChange);
  main().addEventListener('click', onIntegClick);
}

function onIntegChange(e) {
  const el = e.target.closest('[data-path]');
  if (!el || !main().contains(el)) return;
  const D = db();
  let val = el.type === 'checkbox' ? el.checked : el.value;
  if (el.dataset.path === 'alexa.pin') { val = String(val).replace(/\D/g, '').slice(0, 4); el.value = val; }
  setPath(D.integrations, el.dataset.path, val);
  save();
  toast('Guardado.');
  if (el.dataset.path === 'whatsapp.aiReplies') integracoes();
}

function onIntegClick(e) {
  const b = e.target.closest('button');
  if (!b || !main().contains(b)) return;
  const D = db(), I = D.integrations;
  if (b.id === 'verify-dns') {
    b.disabled = true; b.textContent = 'A verificar…';
    setTimeout(() => { I.email.domain.dmarc = true; save(); toast('DMARC verificado.'); integracoes(); }, 1200);
  } else if (b.id === 'email-test') {
    if (!I.email.on) { toast('Liga primeiro o email.'); return; }
    toast(`Email de teste enviado para ${I.email.replyTo} (simulado).`);
  } else if (b.id === 'email-off') { I.email.on = false; save(); integracoes(); }
  else if (b.id === 'email-on') { I.email.on = true; save(); toast('Email ligado.'); integracoes(); }
  else if (b.id === 'wa-off') { I.whatsapp.on = false; save(); integracoes(); }
  else if (b.id === 'alexa-off') { I.alexa.on = false; I.alexa.device = ''; save(); integracoes(); }
  else if (b.id === 'wa-on') connectWhatsApp();
  else if (b.id === 'alexa-on') linkAlexa();
  else if (b.dataset.try) {
    const out = $('#alexa-ans');
    out.hidden = false;
    out.innerHTML = `<small>A Alexa responderia</small>${esc(answerFor(b.dataset.try, I.alexa)) }`;
    if (b.dataset.try === 'fatura' && I.alexa.perms.billing) out.innerHTML += `<small style="margin-top:.4rem;display:block">${I.alexa.pin ? 'Antes pediria o PIN falado.' : 'Define um PIN acima: sem ele a faturação não é lida.'}</small>`;
  }
}

function connectWhatsApp() {
  const box = openModal(`<div class="modal-head"><h3>Ligar o WhatsApp Business</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>
    <div class="qr-step"><div class="qr-big">${qrSvg('whatsapp-link-' + Date.now())}</div>
      <ol><li>Abre o WhatsApp Business no telemóvel da barbearia.</li><li>Toca em Definições, depois em Dispositivos ligados.</li><li>Aponta a câmara para este código.</li></ol></div>
    <p class="sub" style="margin-top:.8rem">Protótipo: o código é decorativo. O botão abaixo simula a leitura.</p>
    <div class="done-actions"><button class="btn btn-green" id="sim-scan">Simular leitura do código</button><button class="btn btn-ghost" data-close="modal">Cancelar</button></div>`, { paper: true });
  $('#sim-scan', box).addEventListener('click', (ev) => {
    ev.target.disabled = true; ev.target.textContent = 'A ligar…';
    setTimeout(() => { db().integrations.whatsapp.on = true; save(); closeModal(); toast('WhatsApp ligado.'); integracoes(); }, 1200);
  });
}

function linkAlexa() {
  const code = `${Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')}-${Math.floor(1000 + Math.random() * 9000)}`;
  const box = openModal(`<div class="modal-head"><h3>Ligar a Alexa</h3><button class="icon-btn" data-close="modal" aria-label="Fechar">✕</button></div>
    <ol class="qr-step-list"><li>Na app Alexa, abre Mais, depois Skills e jogos.</li><li>Procura “Johnny King” e toca em Ativar.</li><li>Quando pedir, introduz este código:</li></ol>
    <div class="link-code">${code}</div>
    <p class="sub">Protótipo: o código não é verdadeiro. O botão abaixo simula a ligação.</p>
    <div class="done-actions"><button class="btn btn-green" id="sim-link">Simular ligação</button><button class="btn btn-ghost" data-close="modal">Cancelar</button></div>`, { paper: true });
  $('#sim-link', box).addEventListener('click', (ev) => {
    ev.target.disabled = true; ev.target.textContent = 'A ligar…';
    setTimeout(() => { const a = db().integrations.alexa; a.on = true; a.device = 'Echo Dot · balcão'; a.code = code; save(); closeModal(); toast('Alexa ligada.'); integracoes(); }, 1200);
  });
}
