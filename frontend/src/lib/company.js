/* Business records. With the backend, every change goes to the C# service and comes back checked.
   Without it, the same changes are made here. */
import { B, CLAIM_CATS, L, P, S, demo, r2, set, sum, today, uid } from './core.js';
import { Copy } from './copy.js';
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
/* the taxes held inside a claim, and an invoice with its taxes on top */
const inside = (gross, rate, beside) => r2((gross * rate) / (100 + rate + beside));
export const taxOf = x => inside(x.gross, x.vat, x.pst || 0);
export const pstOf = x => inside(x.gross, x.pst || 0, x.vat);
export const gross = i => r2(i.net + r2((i.net * i.vat) / 100) + r2((i.net * (i.pst || 0)) / 100));
export const late = i => !i.paid && i.due < today();
export const level = p => (p > 100 ? 'bad' : p >= 80 ? 'warn' : 'ok');
export const deptSpend = k =>
  r2((B.other[k] || 0) + sum(B.claims.filter(c => c.dept === k && c.st === 'Approved'), c => c.gross));

const onServer = () => session.mode === 'server' && !demo;
const take = r => {
  set({ B: r.company, T: r.tax });
  Copy.soon();
  bump();
};

export async function openCompany() {
  if (B) return;
  if (onServer()) take(await api('POST', '/business/start', { name: 'Sample', sample: true, today: today() }));
  else set({ B: seedB() });
}
export async function newCompany(name) {
  S.role = 'Owner';
  if (onServer()) take(await api('POST', '/business/start', { name, owner: S.name || '', today: today() }));
  else {
    const bud = { Marketing: 500, 'Human resources': 500, Sales: 500, IT: 500, Operations: 500 };
    set({ B: { demo: false, name, emp: [{ id: 'e0', name: S.name || 'Owner', role: 'Owner', dept: 'Operations' }], claims: [], inv: [], bud, other: {}, cats: [...CLAIM_CATS], log: [] } });
  }
  save();
}

const find = (list, id) => list.find(x => x.id === id);
const free = (names, name, old) => {
  if (names.some(n => n !== old && n.toLowerCase() === name.toLowerCase())) throw new Error('That name is already used.');
};
const drop = (list, id) => list.splice(list.findIndex(x => x.id === id), 1)[0];
const rename = (book, old, name, value) => Object.fromEntries(Object.entries(book).map(([k, v]) => (k === old ? [name, value] : [k, v])));
const LOCAL = {
  'claim.send': ({ claim }) => {
    B.claims.unshift({ id: uid(), st: 'Waiting', dept: B.emp.find(x => x.name === claim.who)?.dept || 'Operations', ...claim });
    return 'Sent claim: ' + claim.name;
  },
  'claim.approve': ({ id }) => ((find(B.claims, id).st = 'Approved'), 'Approved claim: ' + find(B.claims, id).name),
  'claim.reject': ({ id }) => ((find(B.claims, id).st = 'Rejected'), 'Rejected claim: ' + find(B.claims, id).name),
  'claim.reopen': ({ id }) => ((find(B.claims, id).st = 'Waiting'), 'Reopened claim: ' + find(B.claims, id).name),
  'claim.save': ({ id, claim }) => {
    const c = find(B.claims, id);
    if (claim.who !== c.who) c.dept = B.emp.find(x => x.name === claim.who)?.dept || c.dept;
    Object.assign(c, claim);
    return 'Changed claim: ' + c.name;
  },
  'claim.remove': ({ id }) => {
    const c = drop(B.claims, id);
    return `Deleted claim: ${c.name}, ${c.gross}`;
  },
  'invoice.remove': ({ id }) => {
    const i = drop(B.inv, id);
    return `Deleted invoice: ${i.id}, ${i.to}, ${i.net}`;
  },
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
    free(B.emp.map(x => x.name), employee.name, old?.name);
    if (!old) return B.emp.push({ ...employee, id: uid() }), 'Added employee: ' + employee.name;
    if (old.role === 'Owner' && employee.role !== 'Owner' && B.emp.filter(x => x.role === 'Owner').length < 2)
      throw new Error('A business needs at least one owner.');
    const changed = old.role !== employee.role;
    B.claims.filter(c => c.who === old.name).forEach(c => (c.who = employee.name));
    Object.assign(old, employee);
    return changed && `Changed role: ${employee.name} to ${employee.role}`;
  },
  'employee.remove': ({ id }) => {
    if (find(B.emp, id).role === 'Owner' && B.emp.filter(x => x.role === 'Owner').length < 2)
      throw new Error('A business needs at least one owner.');
    return 'Removed employee: ' + drop(B.emp, id).name;
  },
  'department.save': ({ id, text, amount, other }) => {
    free(Object.keys(B.bud), text, id);
    if (!id) {
      B.bud[text] = amount;
      B.other[text] = other;
      return 'Added department: ' + text;
    }
    B.other = rename({ ...Object.fromEntries(Object.keys(B.bud).map(k => [k, 0])), ...B.other }, id, text, other);
    B.bud = rename(B.bud, id, text, amount);
    [...B.emp, ...B.claims].filter(x => x.dept === id).forEach(x => (x.dept = text));
    return id === text ? `Changed budget: ${text} to ${amount}` : `Renamed department: ${id} to ${text}`;
  },
  'department.remove': ({ id }) => {
    if (B.emp.some(x => x.dept === id)) throw new Error('Move its employees to another department first.');
    delete B.bud[id];
    delete B.other[id];
    return 'Removed department: ' + id;
  },
  'category.save': ({ id, text }) => {
    free(B.cats, text, id);
    if (!id) B.cats.push(text);
    else {
      B.cats[B.cats.indexOf(id)] = text;
      B.claims.filter(c => c.cat === id).forEach(c => (c.cat = text));
    }
    return id ? `Renamed category: ${id} to ${text}` : 'Added category: ' + text;
  },
  'category.remove': ({ id }) => {
    if (B.cats.length < 2) throw new Error('Keep at least one category.');
    B.cats.splice(B.cats.indexOf(id), 1);
    return 'Removed category: ' + id;
  },
  'company.save': ({ text }) => ((B.name = text), 'Changed business name: ' + text),
  /* the made-up company follows the country that is chosen; real records are never changed */
  'sample.rates': ({ amount, other }) => {
    if (B.demo) [...B.claims, ...B.inv].forEach(x => Object.assign(x, { vat: amount, pst: other }));
  }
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
export const give = async (data, name) => {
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
      ['Type', 'Reference', 'Person or customer', 'Department', 'Category', 'Date', 'Net', 'Tax', 'Provincial tax', 'Gross', 'Status'],
      ...B.claims.map(c => ['Claim', c.name, c.who, c.dept, c.cat, c.date, (c.gross - taxOf(c) - pstOf(c)).toFixed(2), taxOf(c).toFixed(2), pstOf(c).toFixed(2), c.gross.toFixed(2), c.st]),
      ...B.inv.map(i => ['Invoice', i.id, i.to, '', '', i.due, i.net.toFixed(2), ((i.net * i.vat) / 100).toFixed(2), ((i.net * (i.pst || 0)) / 100).toFixed(2), gross(i).toFixed(2), i.paid ? 'Paid' : 'Open'])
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
    if (onServer()) {
      const file = await api('POST', '/report', { kind, format, today: today() }, true).catch(x => {
        if (x.status !== 503) throw x; // the Java part is down: the same report is made here instead
      });
      if (file) return await give(file, name);
    }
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
