// Base de dados local do protótipo (localStorage, com recurso a memória se o browser o bloquear).
// Os dados de demonstração são gerados em relação à data de hoje: 60 dias de histórico + 3 semanas de marcações.

const KEY = 'jkm.db.v1';
const SLOT = 30; // minutos

export const SERVICES = [
  { id: 'cabelo', name: 'Corte de cabelo', short: 'Cabelo', price: 12, dur: 30,
    desc: 'Máquina e tesoura, lavagem e acabamento à navalha na nuca.' },
  { id: 'barba', name: 'Barba', short: 'Barba', price: 8, dur: 30,
    desc: 'Toalha quente, navalha e óleo. Contornos ao milímetro.' },
  { id: 'combo', name: 'Cabelo + barba', short: 'Cabelo + barba', price: 18, dur: 60,
    desc: 'O serviço completo da casa. Sai-se daqui outro homem.' },
];

export const BARBERS = [
  { id: 'joao', name: 'João', title: 'Johnny King', photo: 'img/joao.jpg',
    bio: 'O dono da casa. Degradês, risca ao lado e barba à navalha.' },
  { id: 'bruno', name: 'Bruno', title: 'Barbeiro',
    bio: 'Cortes à tesoura e barbas desenhadas. Faz as segundas à tarde.' },
];

const PRODUCTS = [
  { id: 'pomada', name: 'Pomada Johnny King', cat: 'Cabelo', icon: 'jar', price: 14.5, stock: 18,
    desc: 'Fixação média e brilho natural. Sai com água. 100 ml.' },
  { id: 'cera', name: 'Cera Mate', cat: 'Cabelo', icon: 'jar', price: 13, stock: 12,
    desc: 'Fixação forte, acabamento mate. Aguenta um dia inteiro. 100 ml.' },
  { id: 'oleo', name: 'Óleo de Barba', cat: 'Barba', icon: 'bottle', price: 16, stock: 9,
    desc: 'Cedro e tabaco. Amacia e tira a comichão. 30 ml.' },
  { id: 'balsamo', name: 'Bálsamo de Barba', cat: 'Barba', icon: 'jar', price: 15, stock: 6,
    desc: 'Dá forma sem pesar. Manteiga de karité. 60 ml.' },
  { id: 'champo', name: 'Champô 2 em 1', cat: 'Cabelo', icon: 'bottle', price: 11, stock: 20,
    desc: 'Cabelo e barba no mesmo banho. 250 ml.' },
  { id: 'aftershave', name: 'Aftershave Clássico', cat: 'Barbear', icon: 'bottle', price: 12.5, stock: 3,
    desc: 'O cheiro de barbearia antiga. Fecha os poros. 100 ml.' },
  { id: 'pente', name: 'Pente de Bolso', cat: 'Acessórios', icon: 'comb', price: 6, stock: 30,
    desc: 'Acetato, cabe no bolso do casaco. Para emergências.' },
  { id: 'vale', name: 'Vale-oferta: Corte', cat: 'Vales', icon: 'ticket', price: 12, stock: 999,
    desc: 'Um corte com o João ou o Bruno. Válido 6 meses.' },
];

export const PAY_METHODS = {
  numerario: 'Numerário', mbway: 'MB WAY', cartao: 'Cartão', multibanco: 'Multibanco',
};

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
  'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const CLIENTS = [
  'Rui Moreira', 'Tiago Sousa', 'André Pinto', 'Miguel Ferreira', 'Pedro Costa', 'Nuno Ribeiro',
  'Diogo Santos', 'Ricardo Lopes', 'Hugo Carvalho', 'Filipe Teixeira', 'Gonçalo Martins',
  'Fábio Gomes', 'Carlos Oliveira', 'Vítor Mendes', 'Daniel Rocha', 'Sérgio Almeida',
  'Paulo Barbosa', 'Bruno Pereira', 'Luís Fernandes', 'Marco Azevedo', 'Rafael Cunha',
  'José Magalhães', 'Manuel Correia', 'António Silva', 'Joaquim Neves', 'Duarte Freitas',
  'Tomás Vieira', 'Simão Pacheco', 'Henrique Lima', 'Leandro Castro', 'Ivo Monteiro',
  'Jorge Cardoso', 'Afonso Tavares', 'Rodrigo Brandão', 'Martim Faria', 'Vasco Moura',
];

// ---------- utilitários de datas e números ----------

export const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const toHHMM = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const eur = (v) => v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
export const round2 = (v) => Math.round(v * 100) / 100;
export const fmtDate = (s, opts = { day: 'numeric', month: 'short' }) =>
  parseISO(s).toLocaleDateString('pt-PT', opts).replace('.', '');

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- horário ----------

const day = (open, close, bStart = null, bEnd = null) => ({ on: true, open, close, breakStart: bStart, breakEnd: bEnd });
const off = () => ({ on: false, open: '09:00', close: '19:00', breakStart: null, breakEnd: null });

function defaultSchedule() {
  const week = () => [
    off(), off(),
    day('09:00', '19:00', '13:00', '14:00'), day('09:00', '19:00', '13:00', '14:00'),
    day('09:00', '19:00', '13:00', '14:00'), day('09:00', '20:00', '13:00', '14:00'),
    day('08:30', '14:00'),
  ];
  const joao = week();
  const bruno = week();
  bruno[1] = day('14:00', '19:00'); // o Bruno faz as segundas à tarde
  return { joao, bruno };
}

// Intervalos de trabalho do dia (em minutos), já sem a pausa de almoço.
export function workSegments(db, barber, dateStr) {
  const d = db.schedule[barber][parseISO(dateStr).getDay()];
  if (!d.on) return [];
  const open = toMin(d.open), close = toMin(d.close);
  if (d.breakStart && d.breakEnd) {
    const bs = toMin(d.breakStart), be = toMin(d.breakEnd);
    if (bs > open && be < close && be > bs) return [[open, bs], [be, close]];
  }
  return [[open, close]];
}

export function onVacation(db, barber, dateStr) {
  return db.vacations.find((v) => v.barber === barber && v.from <= dateStr && dateStr <= v.to) || null;
}

const busy = (a) => a.status !== 'cancelled';

// Vagas de um barbeiro num dia para um serviço. Devolve o estado do dia e as horas livres.
export function dayInfo(db, barber, dateStr, serviceId) {
  const dur = SERVICES.find((s) => s.id === serviceId)?.dur ?? SLOT;
  const t0 = iso(today());
  if (dateStr < t0) return { status: 'past', slots: [] };
  const vac = onVacation(db, barber, dateStr);
  if (vac) return { status: 'vacation', slots: [], note: vac.note };
  const segs = workSegments(db, barber, dateStr);
  if (!segs.length) return { status: 'closed', slots: [] };

  const taken = db.appointments
    .filter((a) => a.barber === barber && a.date === dateStr && busy(a))
    .map((a) => [toMin(a.time), toMin(a.time) + a.dur]);
  const now = new Date();
  const nowMin = dateStr === t0 ? now.getHours() * 60 + now.getMinutes() + 15 : -1;

  const slots = [];
  let total = 0;
  for (const [s, e] of segs) {
    for (let t = s; t + SLOT <= e; t += SLOT) {
      total++;
      if (t < nowMin || t + dur > e) continue;
      if (taken.some(([a, b]) => t < b && t + dur > a)) continue;
      slots.push(toHHMM(t));
    }
  }
  const status = slots.length === 0 ? 'full' : slots.length <= Math.max(3, total * 0.2) ? 'few' : 'free';
  return { status, slots };
}

export function nextFree(db, barber, serviceId = 'cabelo', horizon = 45) {
  for (let i = 0; i < horizon; i++) {
    const ds = iso(addDays(today(), i));
    const info = dayInfo(db, barber, ds, serviceId);
    if (info.slots.length) return { date: ds, time: info.slots[0] };
  }
  return null;
}

// ---------- faturas ----------

export function invoiceTotal(lines) {
  return round2(lines.reduce((s, l) => s + l.qty * l.unit, 0));
}

export function newInvoice(db, { date, time, client, nif = '', lines, method, source, apptId = null }) {
  db.seq.inv += 1;
  const year = date.slice(0, 4);
  const inv = {
    id: `inv${db.seq.inv}`,
    number: `FT ${year}/${String(db.seq.inv).padStart(4, '0')}`,
    date, time, client, nif, lines, method, source, apptId,
    total: invoiceTotal(lines),
  };
  db.invoices.push(inv);
  return inv;
}

export const nextId = (db, prefix) => `${prefix}${++db.seq.id}`;

export function defaultIntegrations() {
  return {
    email: { on: true, provider: 'resend', apiKey: 're_••••••••••••', senderName: 'Johnny King Moustache', senderEmail: 'marcacoes@johnnykingmoustache.pt',
      replyTo: 'joao@johnnykingmoustache.pt', domain: { spf: true, dkim: true, dmarc: false }, auto: { confirm: true, reminder: true, thanks: false }, reminderHours: '24' },
    whatsapp: { on: true, number: '+351 91 000 0000', auto: { confirm: true, reminder: true, cancel: true }, reminderHours: '24',
      aiReplies: false, aiMode: 'propose', templates: { lembrete: 'approved', confirmacao: 'approved', remarcar: 'pending' } },
    alexa: { on: false, device: '', code: '', nameMode: 'first', pin: '', perms: { today: true, next: true, tomorrow: true, billing: false, create: false, cancel: false, message: false } },
  };
}

// ---------- dados de demonstração ----------

function seed() {
  const rnd = mulberry32(1983);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const t0 = today();
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const db = {
    version: 1,
    seededAt: iso(t0),
    products: PRODUCTS.map((p) => ({ ...p })),
    schedule: defaultSchedule(),
    vacations: [
      { id: 'v1', barber: 'bruno', from: iso(addDays(t0, -38)), to: iso(addDays(t0, -32)), note: 'Férias no Algarve' },
      { id: 'v2', barber: 'joao', from: iso(addDays(t0, -16)), to: iso(addDays(t0, -16)), note: 'Consulta médica' },
      { id: 'v3', barber: 'joao', from: iso(addDays(t0, 17)), to: iso(addDays(t0, 20)), note: 'Férias de Natal' },
    ],
    appointments: [],
    invoices: [],
    messages: [],
    integrations: defaultIntegrations(),
    seq: { inv: 0, id: 0 },
  };

  // Clientes com frequência desigual: uns vêm de 2 em 2 semanas, outros de vez em quando.
  const weights = CLIENTS.map((_, i) => 1 / (1 + i * 0.12));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const pickClient = () => {
    let r = rnd() * wsum;
    for (let i = 0; i < CLIENTS.length; i++) { r -= weights[i]; if (r <= 0) return CLIENTS[i]; }
    return CLIENTS[0];
  };
  const phoneOf = (name) => {
    let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return `9${[1, 2, 3, 6][h % 4]} ${String(h % 1000).padStart(3, '0')} ${String((h >>> 10) % 10000).padStart(4, '0')}`;
  };
  const pickService = () => { const r = rnd(); return r < 0.5 ? SERVICES[0] : r < 0.83 ? SERVICES[2] : SERVICES[1]; };
  const pickMethod = (online) => {
    const r = rnd();
    if (online) return r < 0.55 ? 'mbway' : r < 0.85 ? 'cartao' : 'multibanco';
    return r < 0.45 ? 'numerario' : r < 0.75 ? 'mbway' : 'cartao';
  };
  const productLine = () => {
    const p = pick(db.products.filter((x) => x.id !== 'vale' || rnd() < 0.3));
    return { desc: p.name, qty: 1, unit: p.price, kind: 'produto', ref: p.id };
  };

  for (let k = -60; k <= 21; k++) {
    const d = addDays(t0, k);
    const ds = iso(d);
    const wd = d.getDay();
    for (const b of BARBERS) {
      if (onVacation(db, b.id, ds)) continue;
      let p;
      if (k < 0 || k === 0) p = 0.55 + (wd === 6 ? 0.3 : 0) + (wd === 5 ? 0.12 : 0) + (b.id === 'joao' ? 0.06 : 0);
      else p = k <= 2 ? 0.9 : k <= 6 ? 0.62 : k <= 12 ? 0.38 : 0.16;
      for (const [s, e] of workSegments(db, b.id, ds)) {
        let t = s;
        while (t + SLOT <= e) {
          if (rnd() >= p) { t += SLOT; continue; }
          let svc = pickService();
          if (t + svc.dur > e) svc = SERVICES[0];
          const client = pickClient();
          const past = k < 0 || (k === 0 && t + svc.dur <= nowMin);
          const status = past ? (rnd() < 0.05 ? 'noshow' : 'done') : (rnd() < 0.03 ? 'cancelled' : 'booked');
          const appt = {
            id: nextId(db, 'a'), barber: b.id, service: svc.id, dur: svc.dur, date: ds, time: toHHMM(t),
            client, phone: phoneOf(client), status, source: rnd() < 0.6 ? 'site' : 'telefone', invoiceId: null,
          };
          db.appointments.push(appt);
          if (status === 'done') {
            const lines = [{ desc: `${svc.name} (${b.name})`, qty: 1, unit: svc.price, kind: 'servico', ref: svc.id, barber: b.id }];
            if (rnd() < 0.16) lines.push(productLine());
            const inv = newInvoice(db, { date: ds, time: toHHMM(t + svc.dur), client, lines,
              nif: rnd() < 0.25 ? String(200000000 + Math.floor(rnd() * 99999999)) : '',
              method: pickMethod(false), source: 'balcao', apptId: appt.id });
            appt.invoiceId = inv.id;
          }
          t += svc.dur;
        }
      }
    }
    // Encomendas da loja online.
    if (k < 0 && rnd() < 0.4) {
      const lines = [productLine()];
      if (rnd() < 0.35) lines.push(productLine());
      newInvoice(db, { date: ds, time: toHHMM(9 * 60 + Math.floor(rnd() * 13) * 60), client: pickClient(),
        lines, method: pickMethod(true), source: 'online' });
    }
  }
  return db;
}

// ---------- persistência ----------

let mem = null;

export function load() {
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.version === 1) { parsed.messages ??= []; parsed.integrations ??= defaultIntegrations(); mem = parsed; return mem; }
    }
  } catch { /* sem localStorage: fica em memória */ }
  mem = seed();
  save();
  return mem;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* memória apenas */ }
  window.dispatchEvent(new CustomEvent('db:change'));
}

export function reset() {
  mem = seed();
  save();
  return mem;
}
