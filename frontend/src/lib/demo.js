import { CLAIM_CATS, S, addD, addM, bom, D, r2, sum, today, uid } from './core.js';

/* sample data, always written relative to today */
export function seedP() {
  let s = 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647,
    t = today(),
    pd = addD(t, 8);
  const tx = [],
    push = (date, type, amt, cat, name, acc, x = {}) =>
      tx.push({
        id: uid(),
        date,
        time: String(8 + Math.floor(rnd() * (date === t ? 1 : 13))).padStart(2, '0') + ':' + String(Math.floor(rnd() * 60)).padStart(2, '0'),
        type,
        amt: r2(amt),
        cat,
        name,
        acc,
        note: '',
        ...x
      });
  const R = (name, amt, cat, off, x = {}) => {
    const first = addD(pd, off),
      day = D(first).getDate();
    return { id: uid(), type: 'out', name, amt, cat, freq: 'Monthly', next: first <= t ? addM(first, 1, day) : first, day, acc: 'main', ...x };
  };
  const pay = {
    id: uid(),
    type: 'in',
    payday: true,
    name: 'Pay',
    amt: 1480,
    cat: 'Salary',
    freq: 'Biweekly',
    next: pd,
    day: D(pd).getDate(),
    acc: 'main'
  };
  const rec = [
    pay,
    R('Rent', 1150, 'Rent', 7),
    R('Hydro', 74, 'Utilities', -12),
    R('Internet', 65, 'Utilities', -5),
    R('Phone plan', 45, 'Utilities', -3),
    R('Music streaming', 11.99, 'Subscriptions', -6, { sub: true }),
    R('Movie streaming', 16.99, 'Subscriptions', -1, { sub: true }),
    R('Gym', 34.99, 'Subscriptions', 3, { sub: true, unused: true }),
    R('Cloud storage', 3.99, 'Subscriptions', 10, { sub: true })
  ];
  for (let i = 1; i <= 24; i++) push(addD(pd, -14 * i), 'in', 1480, 'Salary', 'Pay', 'main', { rec: pay.id });
  rec.slice(1).forEach(r => {
    for (let i = 1; i <= 12; i++) {
      const d = addM(r.next, -i, r.day);
      if (d >= addM(t, -11) && d <= t) push(d, r.type, r.amt, r.cat, r.name, r.acc, { rec: r.id });
    }
  });
  const shop = {
    Groceries: [
      ['Corner store', 8, 24],
      ['Farmers market', 22, 64]
    ],
    Transport: [
      ['City bus', 3.35, 6.7],
      ['Gas station', 28, 52]
    ],
    'Eating out': [
      ['Noodle bar', 16, 29],
      ['Coffee shop', 4, 8]
    ],
    Entertainment: [
      ['Movie theatre', 14, 24],
      ['Concert hall', 38, 62]
    ],
    Shopping: [
      ['Clothing store', 24, 68],
      ['Book store', 14, 32]
    ],
    Healthcare: [['Pharmacy', 9, 24]]
  };
  for (let i = 330; i >= 0; i--) {
    const d = addD(t, -i),
      wd = D(d).getDay();
    const go = (c, p, k) => {
      if (rnd() < p) {
        const a = shop[c][rnd() < k ? 0 : 1] || shop[c][0];
        push(d, 'out', a[1] + rnd() * (a[2] - a[1]), c, a[0], rnd() < 0.14 ? 'cash' : rnd() < 0.16 ? 'credit' : 'main');
      }
    };
    go('Groceries', 0.4, 0.45);
    go('Transport', 0.42, 0.82);
    go('Eating out', i < 17 ? 0.48 : 0.34, 0.5);
    go('Entertainment', wd > 4 || !wd ? 0.28 : 0.05, 0.7);
    go('Shopping', 0.08, 0.5);
    go('Healthcare', 0.04, 1);
  }
  for (let i = 1; i <= 20; i++) {
    const d = addD(pd, -14 * i);
    push(d, 'save', 90, 'Savings', 'Emergency fund', 'main', { goal: 'g1' });
    push(d, 'save', 40, 'Savings', 'Summer trip', 'main', { goal: 'g2' });
  }
  for (let i = 1; i <= 10; i++) push(addM(pd, -i), 'out', 85, 'Debt', 'Student loan', 'main', { debt: 'd1' });
  const mk = (id, name, type, target, x = {}) => {
    const f = sum(
      tx.filter(y => y.acc === id),
      y => (y.type === 'in' ? y.amt : -y.amt)
    );
    return { id, name, type, open: r2(target - f), ...x };
  };
  tx.sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
  const sp = k =>
      sum(
        tx.filter(x => x.type === 'out' && x.cat === k && x.date >= bom(t)),
        x => x.amt
      ),
    pace = +t.slice(8) / 30;
  return {
    demo: true,
    tx,
    rec,
    acc: [
      mk('main', 'Everyday money', 'Bank account', 612.4),
      mk('cash', 'Cash jar', 'Cash', 48.5),
      mk('credit', 'Credit card', 'Credit card', -236.8, { due: addD(pd, 3), limit: 2000 })
    ],
    bud: {
      Groceries: Math.max(420, Math.ceil(sp('Groceries') / Math.min(0.9, pace) / 20) * 20),
      'Eating out': Math.max(60, Math.floor((sp('Eating out') * 0.9) / 10) * 10 || 160),
      Transport: Math.max(40, Math.round(sp('Transport') / 0.79 / 10) * 10),
      Entertainment: 100,
      Shopping: 140
    },
    plan: { save: 260 },
    cats: [],
    goals: [
      { id: 'g1', name: 'Emergency fund', target: 4000, open: 400, by: addM(t, 10) },
      { id: 'g2', name: 'Summer trip', target: 1600, open: 120, by: addM(t, 7) },
      { id: 'g3', name: 'New laptop', target: 1400, open: 420, by: addM(t, 12) }
    ],
    debts: [
      { id: 'd1', name: 'Student loan', kind: 'Student loan', open: 11800, rate: 0, min: 85, due: pd },
      { id: 'd2', name: 'Headphones', kind: 'Buy now, pay later', open: 120, rate: 0, min: 40, due: addD(pd, -2) }
    ],
    splits: [
      {
        id: uid(),
        name: 'Hydro, shared apartment',
        total: 111,
        date: addD(t, -6),
        ppl: [
          { n: 'You', paid: true },
          { n: 'Priya', paid: true },
          { n: 'Tom', paid: false }
        ]
      },
      {
        id: uid(),
        name: 'Birthday dinner',
        total: 168.4,
        date: addD(t, -12),
        ppl: [
          { n: 'You', paid: true },
          { n: 'Priya', paid: false },
          { n: 'Tom', paid: true },
          { n: 'Lena', paid: false }
        ]
      }
    ],
    chat: []
  };
}
export function seedB() {
  const t = today(),
    v = S.vat,
    pst = S.pst;
  let k = 0;
  const C = (who, dept, name, gross, ago, st, cat) => ({ id: 'c' + ++k, who, dept, name, gross, vat: v, pst, date: addD(t, -ago), st, cat });
  return {
    demo: true,
    name: 'Northgate Studio',
    emp: [
      ['Mara Ellison', 'Owner', 'Operations'],
      ['Joonas Tamm', 'Administrator', 'IT'],
      ['Claire Dubois', 'Accountant', 'Operations'],
      ['Sam Okafor', 'Manager', 'Marketing'],
      ['Lotte de Vries', 'Employee', 'Marketing'],
      ['Ben Hart', 'Employee', 'Sales']
    ].map((x, i) => ({ id: 'e' + i, name: x[0], role: x[1], dept: x[2] })),
    claims: [
      C('Lotte de Vries', 'Marketing', 'Trade show train', 84.6, 1, 'Waiting', 'Travel'),
      C('Ben Hart', 'Sales', 'Client lunch', 56.2, 2, 'Waiting', 'Meals'),
      C('Joonas Tamm', 'IT', 'USB-C docks', 238.8, 3, 'Waiting', 'Equipment'),
      C('Lotte de Vries', 'Marketing', 'Poster printing', 312, 6, 'Approved', 'Print'),
      C('Ben Hart', 'Sales', 'Parking', 18, 9, 'Approved', 'Travel'),
      C('Sam Okafor', 'Marketing', 'Hotel upgrade', 140, 11, 'Rejected', 'Travel'),
      C('Joonas Tamm', 'IT', 'Software licences', 540, 13, 'Approved', 'Software')
    ],
    inv: [
      ['INV-1042', 'Harbour Café', 1860, -9, 0],
      ['INV-1043', 'Linden School', 3240, 6, 0],
      ['INV-1044', 'Okello Architects', 4150, 18, 0],
      ['INV-1041', 'Fenwick Cycles', 2280, -14, 1],
      ['INV-1040', 'Harbour Café', 1490, -25, 1]
    ].map(x => ({ id: x[0], to: x[1], net: x[2], vat: v, pst, due: addD(t, x[3]), paid: !!x[4]})),
    bud: { Marketing: 1400, 'Human resources': 600, Sales: 900, IT: 1100, Operations: 1500 },
    other: { Marketing: 742, 'Human resources': 210, Sales: 388, IT: 465, Operations: 1080 },
    cats: [...CLAIM_CATS],
    log: [
      ['Mara Ellison', 'Signed in', 0],
      ['Sam Okafor', 'Rejected claim: Hotel upgrade', 10],
      ['Claire Dubois', 'Recorded payment: INV-1041', 12],
      ['Mara Ellison', 'Changed role: Sam Okafor to Manager', 15]
    ].map(x => ({ who: x[0], what: x[1], at: addD(t, -x[2]) + ' 09:' + (12 + x[2]) }))
  };
}
