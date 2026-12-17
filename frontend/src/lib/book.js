/* questions the book can answer: periods, comparisons, savings tips and the assistant */
import { CATS, D, GK, L, LANGS, P, S, addD, addM, bal, between, bom, calc, cats, diff, gOf, income, money, owed, r2, saved, spend, sum, today } from './core.js';
import { ui } from './ui.js';

export const groups = (a, b) => {
  const g = GK.map(() => 0);
  between(a, b).forEach(x => (g[gOf(x.cat) - 1] += x.amt));
  return g;
};
/* money in every wallet at the start of a day */
export const net = d =>
  r2(
    sum(P.acc, bal) -
      sum(
        P.tx.filter(x => x.date >= d && x.type !== 'move'),
        x => (x.type === 'in' ? x.amt : -x.amt)
      )
  );
export function range(p, o) {
  const t = today();
  let a, b;
  if (p === 'Day') {
    a = b = addD(t, o);
  } else if (p === 'Week') {
    a = addD(t, -((D(t).getDay() + 6) % 7) + o * 7);
    b = addD(a, 6);
  } else if (p === 'Month') {
    a = addM(bom(t), o);
    b = addD(addM(a, 1), -1);
  } else if (p === 'Year') {
    a = +t.slice(0, 4) + o + '-01-01';
    b = a.slice(0, 4) + '-12-31';
  } else {
    a = ui.from || addD(t, -13);
    b = ui.to || t;
  }
  return [a, b];
}
export function pair() {
  const t = today(),
    [a, b] = range(ui.per, ui.off),
    e2 = b > t ? t : b,
    len = diff(a, e2);
  let pa;
  if (ui.per === 'Custom') pa = addD(a, -diff(a, b) - 1);
  else pa = range(ui.per, ui.off - 1)[0];
  let pb = addD(pa, len);
  if (ui.per !== 'Custom') {
    const full = range(ui.per, ui.off - 1)[1];
    if (pb > full || b <= t) pb = full;
  }
  return { a, b, e: e2, pa, pb };
}
export const pct = (n, o) => (o ? Math.round(((n - o) / o) * 100) : null);
export const cmp = (n, o) => {
  const p = pct(n, o);
  return p === null
    ? L('Nothing to compare with yet')
    : p === 0
      ? L('Same as the period before')
      : L(p > 0 ? '{0}% more than before ({1})' : '{0}% less than before ({1})', Math.abs(p), money(o));
};
export const monthly = r =>
  ({ Daily: 30.4, Weekly: 52 / 12, Biweekly: 26 / 12, Yearly: 1 / 12, Custom: 30.4 / (r.every || 14) })[r.freq] * r.amt || r.amt;
export function tips(c) {
  const o = [],
    m = bom(c.t),
    pm = addM(m, -1),
    pe = addM(c.t, -1);
  P.rec
    .filter(r => r.sub && r.unused)
    .forEach(r => o.push([L('Cancel {0}', L(r.name)), L('You marked it as not used. That frees {0} a year.', money(monthly(r) * 12))]));
  const up = cats()
    .filter(k => k !== 'Rent' && k !== 'Debt')
    .map(k => [k, spend(m, c.t, k), spend(pm, pe, k)])
    .filter(x => x[1] > x[2] + 5)
    .sort((a, b) => b[1] - b[2] - (a[1] - a[2]))[0];
  if (up) o.push([L('Ease back on {0}', L(up[0]).toLowerCase()), L('It is {0} higher than at this point last month.', money(up[1] - up[2]))]);
  const av = r2(c.avg * 30 * 0.1);
  if (av > 5) o.push([L('Try saving {0} more next month', money(Math.round(av / 5) * 5, 0)), L('That is about a tenth of your everyday spending.')]);
  return o;
}

/* ---- assistant ---- */
export const ASK = [
  'Can I afford a new laptop?',
  'How much did I spend on food this month?',
  'How can I save 100 more next month?',
  'Why did I spend more this month?',
  'Can I afford a vacation?'
];
export function answer(q) {
  const k = ASK.findIndex(x => L(x) === q || x === q),
    c = calc(),
    m = bom(c.t),
    n = parseFloat((q.match(/\d[\d.,]*/) || [''])[0].replace(/,/g, '')),
    low = q.toLowerCase();
  const left = r2(Math.max(0, c.free - c.avg * c.days));
  const afford = (name, cost, have) => {
    const need = Math.max(0, cost - have),
      per = Math.max(20, P.plan?.save || 0);
    return need <= 0
      ? { t: L('Yes. You have {0} saved for it and it costs about {1}.', money(have), money(cost, 0)) }
      : need <= left
        ? { t: L('Yes, with care. You would use {0} of the {1} that is spare before payday.', money(need), money(left)) }
        : {
            t: L(
              'Not yet. {0} costs about {1} and you have {2} saved. Putting your whole {3} a month towards it, you would get there in about {4} months.',
              name,
              money(cost, 0),
              money(have),
              money(per, 0),
              Math.ceil(need / per)
            )
          };
  };
  const goal = rx => P.goals.find(g => rx.test(g.name));
  if (k === 0) {
    const g = goal(/laptop/i);
    return afford(L('A new laptop'), n || g?.target || 1000, g ? saved(g) : 0);
  }
  if (k === 4) {
    const g = goal(/trip|vacation|holiday/i);
    return afford(L('A vacation'), n || g?.target || 900, g ? saved(g) : 0);
  }
  if (k === 1 || (S.lang === 'en' && /food|grocer/.test(low) && /how much/.test(low))) {
    const a = spend(m, c.t, 'Groceries'),
      b = spend(m, c.t, 'Eating out');
    return { t: L('You spent {0} on food this month: {1} on groceries and {2} on eating out.', money(a + b), money(a), money(b)) };
  }
  if (k === 2 || (S.lang === 'en' && /save/.test(low) && n)) {
    const per = P.plan?.save || 0,
      want = k === 2 || /more|extra/.test(low) ? per + (n || 100) : n,
      a = ['Eating out', 'Shopping', 'Entertainment', 'Groceries']
        .map(x => [x, P.bud[x] || Math.round(spend(addM(c.t, -1), c.t, x))])
        .sort((x, y) => y[1] - x[1])
        .filter(x => x[1] > 20),
      top = a.find(x => x[0] !== 'Groceries') || a[0];
    if (!top) return { t: L('Add a few weeks of spending first, then I can suggest where to save.') };
    const un = sum(
        P.rec.filter(r => r.unused),
        r => r.amt
      ),
      cut = Math.max(5, Math.min(Math.floor((top[1] * 0.6) / 5) * 5, Math.ceil((want - per - un) / 5) * 5));
    if (want <= per) return { t: L('You already set aside {0} a month, so {1} is covered.', money(per, 0), money(want, 0)) };
    return {
      t:
        L(
          'You already set aside {0} a month. To reach {1}, find {2} more: lower {3} by {4}, and drop subscriptions you marked as not used for {5}.',
          money(per, 0),
          money(want, 0),
          money(Math.max(0, want - per), 0),
          L(top[0]).toLowerCase(),
          money(cut, 0),
          money(un)
        ) +
        ' ' +
        L('Together that is {0}.', money(cut + un)) +
        '\n\n' +
        L('Shall I set the {0} budget to {1}?', L(top[0]).toLowerCase(), money(top[1] - cut, 0)),
      act: { cat: top[0], to: top[1] - cut }
    };
  }
  if (k === 3) {
    const pe = addM(c.t, -1),
      pm = bom(pe),
      a = spend(m, c.t),
      b = spend(pm, pe),
      d = cats()
        .map(x => [x, spend(m, c.t, x) - spend(pm, pe, x)])
        .sort((x, y) => y[1] - x[1])
        .filter(x => x[1] > 1)
        .slice(0, 2);
    return {
      t:
        (a > b
          ? L('You have spent {0} this month, {1} more than at this point last month.', money(a), money(a - b))
          : L('You have not spent more. It is {0} this month, {1} less than at this point last month.', money(a), money(b - a))) +
        (d.length ? '\n\n' + L('The biggest rises are {0}.', d.map(x => L(x[0]).toLowerCase() + ' (+' + money(x[1]) + ')').join(', ')) : '')
    };
  }
  return null;
}
let sampleP = null;
/* Claude, when the app runs inside Claude */
export const getSample = () =>
  (sampleP ??= self.claude?.use
    ? Promise.race([self.claude.use('sample'), new Promise(r => setTimeout(() => r(null), 8000))]).catch(() => null)
    : Promise.resolve(null));
export async function askClaude(q) {
  const s = await getSample();
  if (!s) return null;
  const c = calc(),
        m = bom(c.t),
        ctx = {
          currency: S.cur,
          today: c.t,
          balance: c.cash,
          nextPayday: c.pay.next,
          pay: c.pay.amt,
          billsBeforePayday: c.due,
          safeToSpendPerDay: r2(c.daily),
          usualSpendPerDay: r2(c.avg),
          thisMonth: Object.fromEntries(cats().map(k => [k, r2(spend(m, c.t, k))])),
          samePointLastMonth: Object.fromEntries(cats().map(k => [k, r2(spend(bom(addM(c.t, -1)), addM(c.t, -1), k))])),
          budgets: P.bud,
          goals: P.goals.map(g => ({ name: g.name, saved: saved(g), target: g.target, by: g.by })),
          debts: P.debts.map(d => ({ name: d.name, owed: owed(d), rate: d.rate, min: d.min, due: d.due })),
          regular: P.rec.map(x => ({ name: x.name, amt: x.amt, freq: x.freq, next: x.next, unused: x.unused }))
        };

  return (await s(`You are the assistant in a budgeting app called DST Finance. Answer in ${LANGS[S.lang]}, plain text, at most 90 words, warm and direct. Use only these records and say when they cannot answer. Never claim to move money or change anything. Do not recommend specific investments.\nRecords: ${JSON.stringify(ctx)}\nQuestion: ${q}`, { cache: false })).text;
}

/* the category for a name: the one used last time, or a guess for well-known shops */
const KNOWN = [
  ['Groceries', /\b(?:walmart|superstore|safeway|sobeys|no frills|costco|save.?on|loblaws|metro|food basics|co-?op|grocer|market)/],
  ['Eating out', /\b(?:tim horton|starbucks|mcdonald|subway|a&w|pizza|restaurant|caf[eé]|coffee|skip|doordash|uber eats)/],
  ['Transport', /\b(?:petro|esso|shell|husky|gas station|transit|uber|taxi|parking|via rail)/],
  ['Subscriptions', /\b(?:netflix|spotify|disney|icloud|prime|crave)/],
  ['Utilities', /\b(?:hydro|rogers|bell|telus|shaw|koodo|fido|freedom|internet|phone)/],
  ['Healthcare', /\b(?:shoppers|rexall|pharma|dent|clinic)/],
  ['Rent', /^rent\b|landlord/]
];
export function guessCategory(name, type) {
  const n = name.trim().toLowerCase();
  if (n.length < 3) return null;
  const before = P.tx.find(x => x.type === type && [x.name, L(x.name)].some(y => y.toLowerCase() === n));
  if (before) return before.cat;
  return type === 'out' ? KNOWN.find(([, words]) => words.test(n))?.[0] || null : null;
}
