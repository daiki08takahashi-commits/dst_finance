/* Business records. With the backend, every change goes to the C# service and comes back checked.
   Without it, the same changes are made here. */
import { B, L, P, S, demo, r2, set, sum, today, uid } from './core.js';
import { seedB } from './demo.js';
import { api, now, save, session } from './session.js';
import { bump, toast } from './ui.js';

export const PERM = {
  Owner: 'approve inv team bud rep log',
  Administrator: 'approve inv team bud rep log',
  Accountant: 'inv bud rep log',
  Manager: 'approve bud',
  Employee: ''
};
export const can = p => (PERM[S.role] || '').split(' ').includes(p);
export const me = () => B.emp.find(x => x.role === S.role) || B.emp[0];
export const taxOf = x => r2(x.gross - x.gross / (1 + x.vat / 100));
export const gross = i => r2(i.net * (1 + i.vat / 100));
export const late = i => !i.paid && i.due < today();
export const level = p => (p > 100 ? 'bad' : p >= 80 ? 'warn' : 'ok');
export const deptSpend = k =>
  r2((B.other[k] || 0) + sum(B.claims.filter(c => c.dept === k && c.st === 'Approved'), c => c.gross));

const onServer = () => session.mode === 'server' && !demo;
const take = r => {
  set({ B: r.company, T: r.tax });
  bump();
};

export async function openCompany() {
  if (B) return;
  if (onServer()) take(await api('POST', '/business/start', { name: 'Sample', sample: true, today: today() }));
  else set({ B: seedB() });
}
export async function newCompany(name) {
  S.role = 'Owner';
  if (onServer()) take(await api('POST', '/business/start', { name, today: today() }));
  else {
    const bud = { Marketing: 500, 'Human resources': 500, Sales: 500, IT: 500, Operations: 500 };
    set({ B: { demo: false, name, emp: [{ id: 'e0', name: S.name || 'Owner', role: 'Owner', dept: 'Operations' }], claims: [], inv: [], bud, other: {}, log: [] } });
  }
  save();
}

const find = (list, id) => list.find(x => x.id === id);
const LOCAL = {
  'claim.send': ({ claim }) => {
    B.claims.unshift({ id: uid(), st: 'Waiting', dept: B.emp.find(x => x.name === claim.who)?.dept || 'Operations', ...claim });
    return 'Sent claim: ' + claim.name;
  },
  'claim.approve': ({ id }) => ((find(B.claims, id).st = 'Approved'), 'Approved claim: ' + find(B.claims, id).name),
  'claim.reject': ({ id }) => ((find(B.claims, id).st = 'Rejected'), 'Rejected claim: ' + find(B.claims, id).name),
  'claim.reopen': ({ id }) => ((find(B.claims, id).st = 'Waiting'), 'Reopened claim: ' + find(B.claims, id).name),
  'invoice.paid': ({ id }) => ((find(B.inv, id).paid = true), 'Recorded payment: ' + id),
  'invoice.unpaid': ({ id }) => ((find(B.inv, id).paid = false), 'Undid payment: ' + id),
  'invoice.save': ({ id, invoice }) => {
    const old = find(B.inv, id);
    if (old) return Object.assign(old, invoice), 'Changed invoice: ' + id;
    const next = 'INV-' + (Math.max(1000, ...B.inv.map(x => +x.id.replace(/\D/g, '') || 0)) + 1);
    B.inv.unshift({ id: next, paid: false, ...invoice });
    return 'Created invoice: ' + next;
  },
  'employee.save': ({ id, employee }) => {
    const old = find(B.emp, id);
    if (!old) return B.emp.push({ ...employee, id: uid() }), 'Added employee: ' + employee.name;
    if (old.role === 'Owner' && employee.role !== 'Owner' && B.emp.filter(x => x.role === 'Owner').length < 2)
      throw new Error('A business needs at least one owner.');
    const changed = old.role !== employee.role;
    Object.assign(old, employee);
    return changed && `Changed role: ${employee.name} to ${employee.role}`;
  },
  'employee.remove': ({ id }) => {
    const [x] = B.emp.splice(B.emp.findIndex(y => y.id === id), 1);
    return 'Removed employee: ' + x.name;
  },
  'budget.save': ({ id, amount }) => ((B.bud[id] = Math.max(1, amount)), `Changed budget: ${id} to ${amount}`)
};
/* true when the change was made */
export async function change(action, data = {}) {
  try {
    if (onServer()) take(await api('POST', '/business/change', { role: S.role, action, now: `${today()} ${now()}`, ...data }));
    else {
      const who = me().name,
        what = LOCAL[action](data);
      if (what) B.log.unshift({ who, what, at: `${today()} ${now()}` });
      save();
    }
    return true;
  } catch (x) {
    toast(L(x.message === 'service' ? 'This part is not answering right now. Try again in a moment.' : x.message));
    return false;
  }
}

/* ---- reports: made by the Java service, or here when there is no backend ---- */
const give = async (data, name) => {
  if (self.claude?.use) {
    const dl = await Promise.race([self.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 8000))]).catch(() => null);
    if (!dl) return toast(L('Downloads are not available in this view.'));
    return dl.save({ filename: name, data });
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'text/csv' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
const rows = biz => {
  if (biz)
    return [
      ['Type', 'Reference', 'Person or customer', 'Department', 'Category', 'Date', 'Net', 'Tax', 'Gross', 'Status'],
      ...B.claims.map(c => ['Claim', c.name, c.who, c.dept, c.cat, c.date, (c.gross - taxOf(c)).toFixed(2), taxOf(c).toFixed(2), c.gross.toFixed(2), c.st]),
      ...B.inv.map(i => ['Invoice', i.id, i.to, '', '', i.due, i.net.toFixed(2), (gross(i) - i.net).toFixed(2), gross(i).toFixed(2), i.paid ? 'Paid' : 'Open'])
    ];
  const kind = { in: 'Income', out: 'Expense', save: 'Savings', move: 'Transfer' };
  return [
    ['Date', 'Time', 'Type', 'Name', 'Category', 'Wallet', 'Amount', 'Note'],
    ...P.tx.map(x => [x.date, x.time, kind[x.type], x.name, x.cat, find(P.acc, x.acc)?.name || '', ((x.type === 'in' ? 1 : -1) * x.amt).toFixed(2), x.note])
  ];
};
const cell = v => {
  v = String(v ?? '');
  if (/^[=+@\t-]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) v = "'" + v;
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
};
export async function report(format) {
  const kind = S.ws,
    name = `dst-finance-${kind}-${today()}.${format}`;
  try {
    if (onServer()) return await give(await api('POST', '/report', { kind, format, today: today() }, true), name);
    const table = rows(kind === 'business');
    if (format === 'csv') return await give('\ufeff' + table.map(r => r.map(cell).join(',')).join('\r\n'), name);
    self.jspdf ||
      (await new Promise((ok, no) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
        s.onload = ok;
        s.onerror = no;
        document.head.append(s);
      }));
    const d = new self.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' }),
      w = 762 / table[0].length;
    d.setFont('helvetica', 'bold').setFontSize(20).text('DST FINANCE', 40, 50);
    d.setFontSize(11).text(`${kind === 'business' ? B.name + ', business report' : 'Household account book'}, ${today()}, ${S.cur}`, 40, 70);
    let y = 96;
    table.forEach((r, i) => {
      if (y > 560) d.addPage(), (y = 40);
      d.setFont('helvetica', i ? 'normal' : 'bold').setFontSize(9);
      r.forEach((c, j) => d.text(d.splitTextToSize(String(c ?? ''), w - 6)[0] || '', 40 + j * w, y));
      y += 14;
    });
    await give(d.output('blob'), name);
  } catch {
    toast(L('The file was not saved.'));
  }
}
