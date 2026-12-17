import { DICT } from './i18n.js';

/* dates, money, and the sums behind every screen */
export const sum = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0),
  r2 = n => Math.round(n * 100) / 100,
  uid = () => Math.random().toString(36).slice(2, 10);
export const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const D = s => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addD = (s, n) => {
  const d = D(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const addM = (s, n, day) => {
  const d = D(s),
    k = day || d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  t.setDate(Math.min(k, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
  return iso(t);
};
export const diff = (a, b) => Math.round((D(b) - D(a)) / 864e5);
export const today = () => iso(new Date());
export const nextOf = r =>
  r.freq === 'Daily'
    ? addD(r.next, 1)
    : r.freq === 'Weekly'
      ? addD(r.next, 7)
      : r.freq === 'Biweekly'
        ? addD(r.next, 14)
        : r.freq === 'Yearly'
          ? addM(r.next, 12, r.day)
          : r.freq === 'Custom'
            ? addD(r.next, Math.max(1, r.every || 14))
            : addM(r.next, 1, r.day);
export const occ = (r, from, to) => {
  const o = [];
  let x = { ...r },
    n = 0;
  while (x.next <= to && n++ < 400) {
    if (x.next >= from) o.push(x.next);
    x.next = nextOf(x);
  }
  return o;
};

export const LANGS = { en: 'English', fr: 'Français', nl: 'Nederlands', et: 'Eesti' };
export const LOC = { en: 'en-CA', fr: 'fr-CA', nl: 'nl-NL', et: 'et-EE' };
export const REG = {
  Canada: ['CAD', 'DD/MM/YYYY', 'en'],
  'United Kingdom': ['GBP', 'DD/MM/YYYY', 'en'],
  France: ['EUR', 'DD/MM/YYYY', 'fr'],
  Netherlands: ['EUR', 'DD-MM-YYYY', 'nl'],
  Estonia: ['EUR', 'DD.MM.YYYY', 'et']
};
export const DEF = {
  lang: 'en',
  region: 'Canada',
  cur: 'CAD',
  num: 'en',
  date: 'DD/MM/YYYY',
  theme: 'auto',
  name: '',
  lock: 15,
  score: true,
  alerts: true,
  bills: true,
  ws: 'personal',
  role: 'Owner',
  prov: '',
  vat: 5,
  pst: 0
};

/* ---------- sales tax ----------
   Each rate is [tax, provincial tax]. The first is GST, HST, QST or VAT, which a business claims back on its costs.
   The second is PST (RST in Manitoba), which it cannot claim back. The usual rate comes first.
   Canada: canada.ca, GST/HST calculator, December 2026. */
const GST = [[5, 0], [0, 0]],
  hst = rate => [[rate, 0], [5, 0], [0, 0]],
  withPst = pst => [[5, pst], [5, 0], [0, 0]];
const PROVINCE = {
  '': [[5, 0], [13, 0], [14, 0], [15, 0], [0, 0]],
  Alberta: GST,
  'British Columbia': withPst(7),
  Manitoba: withPst(7),
  'New Brunswick': hst(15),
  'Newfoundland and Labrador': hst(15),
  'Northwest Territories': GST,
  'Nova Scotia': hst(14),
  Nunavut: GST,
  Ontario: hst(13),
  'Prince Edward Island': hst(15),
  Quebec: [[14.975, 0], [5, 0], [0, 0]],
  Saskatchewan: withPst(6),
  Yukon: GST
};
const COUNTRY = {
  'United Kingdom': [20, 5, 0],
  France: [20, 10, 5.5, 2.1, 0],
  Netherlands: [21, 9, 0],
  Estonia: [24, 13, 9, 0]
};
export const taxRates = (region = S.region, prov = S.prov) =>
  region === 'Canada' ? PROVINCE[prov] || PROVINCE[''] : COUNTRY[region].map(x => [x, 0]);
/* what the tax is called where the person is */
export const taxName = () => {
  if (S.region !== 'Canada') return L('VAT');
  const [first] = taxRates(),
    fr = S.lang === 'fr';
  if (S.prov === 'Quebec') return fr ? 'TPS/TVQ' : 'GST/QST';
  if (!S.prov) return fr ? 'TPS/TVH' : 'GST/HST';
  return first[0] > 5 ? (fr ? 'TVH' : 'HST') : fr ? 'TPS' : 'GST';
};
export const pstName = () => (S.lang === 'fr' ? (S.prov === 'Manitoba' ? 'TVD' : 'TVP') : S.prov === 'Manitoba' ? 'RST' : 'PST');
export const rateName = ([vat, pst]) => {
  if (!vat && !pst) return L('No tax');
  if (S.region !== 'Canada') return `${num(vat)}%`;
  const fr = S.lang === 'fr',
    first = vat === 5 ? (fr ? 'TPS' : 'GST') : S.prov === 'Quebec' ? (fr ? 'TPS + TVQ' : 'GST + QST') : fr ? 'TVH' : 'HST';
  return pst ? `${first} ${num(vat)}% + ${pstName()} ${num(pst)}%` : `${first} ${num(vat)}%`;
};
/* the open book. Screens read these; `set` is the only way to swap one out */
export let S = { ...DEF },
  P = null,
  B = null,
  T = null, // tax totals from the C# service
  demo = false,
  outlook = null; // the C++ result for exactly what is on screen, or null
export const set = x => {
  if ('S' in x) S = x.S;
  if ('P' in x) P = x.P;
  if ('B' in x) B = x.B;
  if ('T' in x) T = x.T;
  if ('demo' in x) demo = x.demo;
  if ('outlook' in x) outlook = x.outlook;
};
export const mem = {},
  store = {
    get(k) {
      try {
        return localStorage.getItem(k) ?? mem[k] ?? null;
      } catch {
        return mem[k] ?? null;
      }
    },
    set(k, v) {
      mem[k] = v;
      try {
        localStorage.setItem(k, v);
        return true;
      } catch {
        return false;
      }
    },
    del(k) {
      delete mem[k];
      try {
        localStorage.removeItem(k);
      } catch {}
    }
  };
export const plain = k => {
  try {
    return JSON.parse(store.get(k));
  } catch {
    return null;
  }
};
/* look and language are readable before login; everything about money goes into the encrypted vault */
export const loadLook = () => {
  S = { ...DEF, ...plain('dst.settings'), name: '', prof: {}, ws: 'personal' };
};
export const blankP = () => ({
  demo: false,
  st: {},
  tx: [],
  acc: [{ id: 'main', name: 'Everyday money', type: 'Bank account', open: 0 }],
  rec: [],
  bud: {},
  plan: { save: 0 },
  cats: [],
  goals: [],
  debts: [],
  splits: [],
  chat: []
});
export const missing = new Set();
export const L = (k, ...a) => {
  let s = k;
  if (S.lang !== 'en') {
    const t = DICT[k];
    if (t) s = t[['fr', 'nl', 'et'].indexOf(S.lang)] || k;
    else missing.add(k);
  }
  if (S.region === 'Canada') s = S.lang === 'fr' ? s.replace(/TVA/g, taxName()) : s.replace(/\bVAT\b/g, taxName());
  return s.replace(/\{(\d)\}/g, (_, i) => a[i]);
};
export const money = (n, dp = 2) => {
  n = Math.abs(n) < 0.005 ? 0 : n;
  return new Intl.NumberFormat(LOC[S.num], {
    style: 'currency',
    currency: S.cur,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: dp,
    maximumFractionDigits: dp
  }).format(n);
};
export const num = n => new Intl.NumberFormat(LOC[S.num], { maximumFractionDigits: 3 }).format(n);
export const date = s => {
  const [y, m, d] = s.split('-');
  return S.date.replace('DD', d).replace('MM', m).replace('YYYY', y);
};
export const dfmt = (s, o) => D(s).toLocaleDateString(LOC[S.lang], o);
export const mon = s => dfmt(s, { month: 'short' }).replace('.', '');
export const PROV = [
  'Alberta',
  'British Columbia',
  'Manitoba',
  'New Brunswick',
  'Newfoundland and Labrador',
  'Northwest Territories',
  'Nova Scotia',
  'Nunavut',
  'Ontario',
  'Prince Edward Island',
  'Quebec',
  'Saskatchewan',
  'Yukon'
];
export const CLAIM_CATS = ['Travel', 'Meals', 'Equipment', 'Print', 'Software', 'Other'];
export const CATS = [
    'Rent',
    'Groceries',
    'Transport',
    'Utilities',
    'Eating out',
    'Entertainment',
    'Shopping',
    'Healthcare',
    'Subscriptions',
    'Education',
    'Debt',
    'Other'
  ],
  INC = ['Salary', 'Part-time job', 'Freelance', 'Business', 'Other'],
  FREQ = ['Daily', 'Weekly', 'Biweekly', 'Monthly', 'Yearly', 'Custom'];
/* spending groups: fixed shades of grey, so green and red only ever mean status */
export const GRP = {
  Housing: ['Rent', 'Utilities'],
  Food: ['Groceries', 'Eating out'],
  'Getting around': ['Transport'],
  Fun: ['Entertainment', 'Shopping', 'Subscriptions'],
  'Health and school': ['Healthcare', 'Education'],
  Other: []
};
export const GK = Object.keys(GRP),
  gOf = k => Math.max(0, GK.findIndex(g => GRP[g].includes(k)) + 1 || 6);
export const cats = () => [...CATS, ...(P?.cats || [])];

/* ---------- the sums ---------- */
export const bal = a =>
  r2(
    a.open +
      sum(
        P.tx.filter(x => x.acc === a.id),
        x => (x.type === 'in' ? x.amt : -x.amt)
      ) +
      sum(
        P.tx.filter(x => x.to === a.id),
        x => x.amt
      )
  );
export const saved = g =>
  r2(
    g.open +
      sum(
        P.tx.filter(x => x.goal === g.id),
        x => x.amt
      )
  );
export const owed = d =>
  Math.max(
    0,
    r2(
      d.open -
        sum(
          P.tx.filter(x => x.debt === d.id),
          x => x.amt
        )
    )
  );
export const between = (a, b, f = x => x.type === 'out') => P.tx.filter(x => x.date >= a && x.date <= b && f(x));
export const spend = (a, b, c) =>
  sum(
    between(a, b, x => x.type === 'out' && (!c || x.cat === c)),
    x => x.amt
  );
export const income = (a, b) =>
  sum(
    between(a, b, x => x.type === 'in'),
    x => x.amt
  );
export const bom = t => t.slice(0, 8) + '01';
export function calc() {
  const t = today(),
    pay = P.rec.find(r => r.payday) || { next: addD(t, 14), amt: 0, freq: 'Monthly', none: true };
  const days = Math.max(1, diff(t, pay.next)),
    end = addD(pay.next, -1);
  const prev =
    pay.freq === 'Weekly'
      ? addD(pay.next, -7)
      : pay.freq === 'Biweekly'
        ? addD(pay.next, -14)
        : pay.freq === 'Monthly'
          ? addM(pay.next, -1, pay.day)
          : addD(pay.next, -(pay.every || 30));
  const wallet = P.acc.filter(a => a.type !== 'Credit card'),
    cash = r2(sum(wallet, bal));
  const up = [];
  P.rec
    .filter(r => r.type === 'out')
    .forEach(r => occ(r, t, addD(t, 45)).forEach(d => up.push({ date: d, name: r.name, amt: r.amt, cat: r.cat, id: r.id })));
  P.debts.forEach(d => {
    if (owed(d) > 0) up.push({ date: d.due < t ? t : d.due, name: d.name, amt: Math.min(d.min, owed(d)), cat: 'Debt', debt: d.id });
  });
  up.sort((a, b) => (a.date < b.date ? -1 : 1));
  const due = up.filter(u => u.date <= end),
    bills = sum(
      due.filter(u => !u.debt),
      u => u.amt
    ),
    debt = sum(
      due.filter(u => u.debt),
      u => u.amt
    );
  const per = pay.freq === 'Weekly' ? 12 / 52 : pay.freq === 'Biweekly' ? 12 / 26 : 1,
    put = sum(
      between(prev, t, x => x.type === 'save'),
      x => x.amt
    ),
    keep = Math.max(0, r2((P.plan?.save || 0) * per - put));
  const free = r2(cash - bills - debt - keep),
    daily = Math.max(0, free / days);
  const span = Math.min(28, Math.max(1, diff(P.tx.length ? P.tx[P.tx.length - 1].date : t, t) + 1));
  const avg =
    sum(
      between(addD(t, -span + 1), t, x => x.type === 'out' && !x.rec && !x.debt),
      x => x.amt
    ) / span;
  const inc = P.rec.filter(r => r.type === 'in');
  const fore = n => {
    const d = addD(t, n);
    return r2(
      cash -
        sum(
          up.filter(u => u.date <= d),
          u => u.amt
        ) -
        avg * n +
        sum(inc, r => r.amt * occ(r, addD(t, 1), d).length)
    );
  };
  let dry = null;
  for (let i = 1; i < days; i++)
    if (fore(i) < 0) {
      dry = addD(t, i);
      break;
    }
  const used = sum(
      between(prev, t, x => x.type === 'out' && !x.rec && !x.debt),
      x => x.amt
    ),
    low = avg * 4,
    endv = fore(days - 1),
    lv = dry || free < 0 ? 'bad' : endv < low ? 'warn' : 'ok';
  const mine = { used, low, lv, t, pay, days, prev, cash, up, due, bills, debt, keep, free, daily, avg, fore, dry, end };
  if (!outlook || outlook.on !== t) return mine;
  return { ...mine, free: outlook.free, daily: outlook.daily, dry: outlook.dry, lv: outlook.lv, fore: n => outlook.fore[n] };
}
export const lvOf = (v, c) => (v < 0 ? 'bad' : v < c.low ? 'warn' : 'ok');
export function bstat(k) {
  const t = today(),
    b = P.bud[k],
    s = spend(bom(t), t, k),
    p = b ? (s / b) * 100 : 0,
    n = new Date(+t.slice(0, 4), +t.slice(5, 7), 0).getDate(),
    pace = (+t.slice(8) / n) * 100;
  return { k, b, s, p, left: r2(b - s), lv: p > 100 ? 'bad' : p >= 80 || (p > pace + 15 && p >= 50) ? 'warn' : 'ok' };
}
export const budDay = () => {
  const b = sum(Object.values(P.bud));
  return b ? b / 30 : null;
};
export const daily = d =>
  sum(
    between(d, d, x => x.type === 'out' && !x.rec && !x.debt),
    x => x.amt
  );
export function alerts(c) {
  const o = [],
    add = (l, t) => o.push({ l, t });
  if (!S.alerts) return o;
  if (c.dry) add('bad', L('At your current pace, money runs out on {0}, before payday.', date(c.dry)));
  Object.keys(P.bud)
    .map(bstat)
    .sort((a, b) => b.p - a.p)
    .forEach(x => {
      const n = (L(x.k));
      if (x.p > 100) add('bad', L('{0}: over budget by {1}.', n, money(-x.left)));
      else if (x.p >= 100) add('warn', L('{0}: budget fully used.', n));
      else if (x.p >= 80) add('warn', L('{0}: 80% of the budget is used.', n));
      else if (x.lv === 'warn') add('warn', L('{0}: spending faster than the month is passing.', n));
      else if (x.p >= 50) add('ok', L('{0}: half of the budget is used.', n));
    });
  c.up.filter(u => diff(c.t, u.date) <= 2).forEach(u => add('warn', L('{0} is due on {1}: {2}.', (L(u.name)), date(u.date), money(u.amt))));
  return o;
}
export function score(c) {
  const a = addM(c.t, -3),
    inc = income(a, c.t) || 1,
    ess =
      sum(
        between(a, c.t, x => x.type === 'out' && ['Rent', 'Utilities', 'Groceries', 'Transport'].includes(x.cat)),
        x => x.amt
      ) / 3 || 1,
    cl = x => Math.round(Math.max(0, Math.min(100, x)));
  const bs = Object.entries(P.bud),
    sv = sum(
      between(a, c.t, x => x.type === 'save'),
      x => x.amt
    ),
    em = P.goals.find(g => /emergency/i.test(g.name));
  const parts = [
    ['Savings habit', cl((sv / inc / 0.1) * 100), 'Saving a tenth of your pay earns full marks.'],
    [
      'Budgets',
      bs.length ? cl((sum(bs, ([k, b]) => Math.min(1, b / Math.max(b, spend(bom(c.t), c.t, k)))) / bs.length) * 100) : 50,
      'How many budgets you are keeping to this month.'
    ],
    [
      'Debt',
      cl(
        100 -
          (sum(
            P.debts.filter(d => owed(d) > 0),
            d => d.min
          ) /
            (inc / 3)) *
            250
      ),
      'The share of your pay that goes to repayments.'
    ],
    ['Spending control', cl(150 - (spend(a, c.t) / inc) * 70), 'What you spend compared with what comes in.'],
    ['Emergency savings', cl(((em ? saved(em) : 0) / (ess * 3)) * 100), 'Three months of your own essential costs is the target.']
  ];
  return { parts, all: Math.round(sum(parts, p => p[1]) / 5) };
}
