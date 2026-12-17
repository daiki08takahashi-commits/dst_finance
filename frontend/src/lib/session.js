/* Login and saving. There are two ways to run:
   "server": the Python backend keeps the account and the database;
   "local":  no backend was found, so the book stays in this browser, encrypted with the password. */
import { B, CLAIM_CATS, DEF, L, P, S, blankP, demo, nextOf, plain, set, store, today, uid } from './core.js';
import { seedP } from './demo.js';
import { Vault } from './vault.js';
import { bump, setUi, toast, ui } from './ui.js';

export const session = { mode: 'local', account: null };
export const sortTx = () => P.tx.sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
export const now = () => new Date().toTimeString().slice(0, 5);

const loadLook = () => set({ S: { ...DEF, ...plain('dst.settings'), name: '', prof: {}, ws: 'personal' } });
const look = () => {
  const { name, prof, ws, ...rest } = S;
  return rest;
};

/* writes down repeating bills that have arrived; on the server the Ruby code does this */
export function runDue() {
  const t = today();
  let n = 0;
  P.rec.forEach(r => {
    let k = 0;
    while (r.next <= t && k++ < 400) {
      const acc = P.acc.some(a => a.id === r.acc) ? r.acc : P.acc[0].id;
      P.tx.push({ id: uid(), date: r.next, time: '06:00', type: r.type, amt: r.amt, cat: r.cat, name: r.name, acc, rec: r.id, note: '' });
      r.next = nextOf(r);
      n++;
    }
  });
  if (n) sortTx();
  return n;
}

/* ---- this browser only ---- */
let pendingSecret = '',
  seen = 0;
const info = () => {
  const a = Vault.account();
  return a && { email: a.email, tfa: !!a.tfa, seen: a.seen || [], devices: [] };
};
const local = {
  resume: async () => (await Vault.resume(S.lock)) || false,
  async create(email, password) {
    if (Vault.account()) return { error: 'exists' };
    return { code: await Vault.create(email, password) };
  },
  login: (email, password) => (Vault.account() ? Vault.login(email, password) : 'none'),
  second: code => Vault.second(code),
  async recover(_, code, password) {
    if (!Vault.account()) return { error: 'none' };
    const next = await Vault.recover(code, password);
    return next ? { code: next } : { error: 'bad' };
  },
  async open() {
    const v = await Vault.read();
    if (v) {
      Object.assign(S, { name: v.name || '', prof: v.prof || { first: v.name || '' }, ws: v.ws || 'personal' });
      if (v.B) v.B.cats ??= [...CLAIM_CATS]; // books from the first version
      set({ P: v.P, B: v.B });
    } else {
      // a book written in an early version, before there was a login
      const p = plain('dst.personal'),
        b = plain('dst.business');
      set({ P: p && !p.demo ? p : blankP(), B: b && !b.demo ? b : null });
      await this.write();
      ['dst.personal', 'dst.business'].forEach(store.del);
    }
    if (runDue()) await this.write();
    Vault.welcome();
    await Vault.keep();
    session.account = info();
    touch(true);
  },
  write: () => Vault.write({ name: S.name, prof: S.prof, ws: S.ws, P, B }),
  async restore(b) {
    Object.assign(S, b.settings, { prof: b.profile, name: b.profile.first || '' });
    if (b.company) b.company.log.unshift({ who: S.name || 'Owner', what: 'Restored from a backup', at: `${today()} ${now()}` });
    set({ P: b.personal, B: b.company });
    await this.write();
  },
  logout: () => Vault.out(),
  changePassword: (old, next) => Vault.change(old, next),
  async changeEmail(password, email) {
    return (await Vault.setEmail(password, email)) || 'password';
  },
  newRecovery: password => Vault.newRecovery(password),
  tfaStart: async () => (pendingSecret = Vault.newSecret()),
  async tfaOn(code) {
    const step = await Vault.codeOk(pendingSecret, code);
    if (step) await Vault.tfaOn(pendingSecret, step);
    return !!step;
  },
  async tfaOff(password) {
    const ok = await Vault.check(password);
    if (ok) Vault.tfaOff();
    return ok;
  },
  async remove(password) {
    if (!(await Vault.check(password))) return false;
    Vault.forget();
    await Vault.out();
    return true;
  }
};

/* ---- the Python backend ---- */
let rev = 0;
export async function api(method, path, body, raw) {
  const r = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: { 'x-dst': '1', ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body)
  });
  if (raw && r.ok) return r.blob();
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'server'), { status: r.status });
  return data;
}
const post = (path, body) => api('POST', path, body);
/* turns an expected refusal into a short answer; anything else is a real fault */
const tell = async (work, answers) => {
  try {
    return await work();
  } catch (x) {
    if (x.status in answers) return answers[x.status];
    throw x;
  }
};
const refresh = async () => (session.account = await api('GET', '/me'));
const server = {
  resume: () => tell(async () => !!(await refresh()), { 401: false }),
  create: (email, password) => tell(async () => ({ code: (await post('/register', { email, password })).recovery }), { 409: { error: 'exists' } }),
  login: (email, password) =>
    tell(async () => ((await post('/login', { email, password })).next === 'code' ? 'code' : 'ok'), { 401: 'bad', 422: 'bad', 429: 'wait' }),
  second: code => tell(async () => (await post('/login/code', { code }), 'ok'), { 401: 'bad', 422: 'bad', 429: 'wait' }),
  recover: (email, code, password) =>
    tell(async () => ({ code: (await post('/recover', { email, code, password })).recovery }), { 401: { error: 'bad' }, 429: { error: 'wait' } }),
  async open() {
    const b = await api('GET', '/book?today=' + today());
    rev = b.rev;
    Object.assign(S, b.settings, { prof: b.profile, name: b.profile.first || '' });
    set({ P: b.personal || blankP(), B: b.business?.company || null, T: b.business?.tax || null, outlook: b.outlook });
    await refresh();
    touch(true);
  },
  async write() {
    const { name, prof, role, ...settings } = S;
    const r = await api('PUT', '/book', { rev, today: today(), personal: P, profile: prof, settings: { ...settings, role } });
    rev = r.rev;
    return r.outlook;
  },
  restore: b =>
    post('/restore', { now: `${today()} ${now()}`, personal: b.personal, profile: b.profile, settings: b.settings, company: b.company }),
  logout: () => post('/logout').catch(() => {}),
  changePassword: (password, next) => tell(async () => (await post('/me/password', { password, new: next }), true), { 403: false, 429: false }),
  changeEmail: (password, email) =>
    tell(async () => (await post('/me/email', { password, email }), true), { 403: 'password', 429: 'password', 409: 'exists' }),
  newRecovery: password => tell(async () => (await post('/me/recovery', { password })).recovery, { 403: null, 429: null }),
  tfaStart: async () => (await post('/me/2fa/start')).secret,
  tfaOn: code => tell(async () => (await post('/me/2fa/on', { code }), true), { 403: false, 422: false }),
  tfaOff: password => tell(async () => (await post('/me/2fa/off', { password }), true), { 403: false, 429: false }),
  remove: password => tell(async () => (await post('/me/delete', { password }), true), { 403: false, 429: false })
};
export let back = local;
export const refreshAccount = async () => {
  session.account = session.mode === 'server' ? await refresh() : info();
  bump();
};

/* ---- saving: one write at a time, the newest state wins ---- */
let dirty = false,
  writing = null;
export async function flush() {
  if (writing) return writing;
  writing = (async () => {
    while (dirty && session.account) {
      dirty = false;
      try {
        const result = await back.write();
        if (result && !dirty) {
          set({ outlook: result });
          bump();
        }
      } catch (x) {
        if (x.status === 401) return leave(L('You were logged out. Log in again to continue.'));
        if (x.status === 409) {
          await back.open();
          toast(L('Another device changed this book first. You now see the newest version.'));
          return;
        }
        toast(L('Your last change is not saved yet. Trying again.'));
        dirty = true;
        await new Promise(r => setTimeout(r, 5000));
      }
    }
  })();
  try {
    await writing;
  } finally {
    writing = null;
  }
}
let wait;
export function save() {
  if (demo) return bump();
  store.set('dst.settings', JSON.stringify(look()));
  if (session.account) {
    set({ outlook: null });
    dirty = true;
    clearTimeout(wait);
    wait = setTimeout(flush, 150);
  }
  bump();
}

/* ---- coming and going ---- */
/* after a login the book opens at Home; after a reload it stays on the same page */
export async function enter(resumed) {
  set({ demo: false, B: null, T: null });
  await back.open();
  setUi({ auth: null, msg: '', mail: null });
  if (resumed !== true && location.hash) location.hash = S.ws === 'business' ? 'bhome' : 'home';
}
export async function leave(msg = '') {
  clearTimeout(wait);
  if (dirty && !msg) await flush();
  dirty = false;
  const email = session.account?.email;
  session.account = null;
  if (!demo) await back.logout();
  set({ P: null, B: null, T: null, demo: false, outlook: null });
  loadLook();
  setUi({ auth: 'login', msg, mail: email ?? null, sheet: null, toast: null, scan: null, prof: null, q: '', show: '' });
}
export function startDemo() {
  set({ demo: true, P: seedP(), B: null, outlook: null });
  Object.assign(S, {
    name: 'Alex',
    ws: 'personal',
    prof: { first: 'Alex', last: 'Martin', phone: '204 555 0142', born: '2001-05-14', street: '48 River Street', city: 'Winnipeg', prov: 'Manitoba', zip: 'R3L 0A1' },
    prov: 'Manitoba',
    vat: 5,
    pst: 7
  });
  location.hash = 'home';
  setUi({ auth: null });
}

export function leaveDemo() {
  set({ demo: false, P: null, B: null, T: null, outlook: null });
  loadLook();
  const known = session.mode === 'local' && Vault.account();
  setUi({ auth: known ? 'login' : 'create', sheet: null, toast: null, prof: null, scan: null, mail: null });
}

/* the idle clock: no key press or touch for the chosen time locks the book */
let last = Date.now();
export const touch = force => {
  last = Date.now();
  if (session.account && (force || last - seen > 5000)) {
    store.set('dst.active', last);
    seen = last;
  }
};
/* Is there a backend at this address? One that is still waking up is waited for:
   opening the browser-only book by mistake would look as if the account were gone. */
async function findServer() {
  for (;;) {
    try {
      const r = await fetch('/api/health');
      if (r.ok) return (await r.json()).app === 'dst-finance';
      if (r.status < 500) return false;
    } catch {
      return false;
    }
    document.getElementById('root').innerHTML = `<main class="auth"><p class="c" role="status">${L('Waking up the server. This can take a minute.')}</p></main>`;
    await new Promise(r => setTimeout(r, 3000));
  }
}
export async function start() {
  loadLook();
  if (!self.claude && (await findServer())) {
    back = server;
    session.mode = 'server';
  }
  for (const x of ['pointerdown', 'keydown']) addEventListener(x, () => touch(), true);
  setInterval(() => {
    if (session.account && !ui.auth && Date.now() - last > S.lock * 60000) leave(L('Locked after {0} minutes without use.', S.lock));
  }, 10000);
  addEventListener('visibilitychange', () => document.hidden && dirty && (clearTimeout(wait), flush()));
  /* the same book open in a second tab of this browser */
  addEventListener('storage', async x => {
    if (demo || !session.account || session.mode !== 'local') return;
    if (x.key === 'dst.account' && !x.newValue) return location.reload();
    if (x.key === 'dst.vault' && x.newValue && !ui.sheet) {
      await back.open().catch(() => {});
      bump();
    }
  });
  try {
    if (await back.resume()) return await enter(true);
  } catch {}
  session.account = null;
  bump();
}
