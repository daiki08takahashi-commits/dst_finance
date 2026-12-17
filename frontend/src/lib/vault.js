/* On-device account.
   One random data key encrypts the whole book (AES-256-GCM). That key is itself locked twice:
   once with the password and once with the recovery code (PBKDF2-SHA-256, 600,000 rounds).
   The password, recovery code and data key are never stored. */
import { store } from './core.js';

export const Vault = (() => {
  const ITER = 600000,
    te = new TextEncoder(),
    td = new TextDecoder(),
    sub = () => crypto.subtle;
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const b64 = u => {
    let s = '';
    new Uint8Array(u).forEach(x => (s += String.fromCharCode(x)));
    return btoa(s);
  };
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const b32 = u => {
    let b = '',
      o = '';
    u.forEach(x => (b += x.toString(2).padStart(8, '0')));
    for (let i = 0; i + 5 <= b.length; i += 5) o += B32[parseInt(b.slice(i, i + 5), 2)];
    return o;
  };
  const unb32 = s => {
    let b = '';
    for (const c of s) b += B32.indexOf(c).toString(2).padStart(5, '0');
    const o = [];
    for (let i = 0; i + 8 <= b.length; i += 8) o.push(parseInt(b.slice(i, i + 8), 2));
    return new Uint8Array(o);
  };
  const clean = c => c.toUpperCase().replace(/[^A-Z2-7]/g, '');

  async function kek(secret, salt) {
    const k = await sub().importKey('raw', te.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return sub().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, k, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt'
    ]);
  }
  const seal = async (key, bytes) => {
    const iv = rnd(12);
    return { iv: b64(iv), ct: b64(await sub().encrypt({ name: 'AES-GCM', iv }, key, bytes)) };
  };
  const open = async (key, box) => new Uint8Array(await sub().decrypt({ name: 'AES-GCM', iv: un(box.iv) }, key, un(box.ct)));
  const dataKey = raw => sub().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const lock = async (raw, secret) => {
    const salt = rnd(16);
    return { salt: b64(salt), box: await seal(await kek(secret, salt), raw) };
  };
  const unlock = async (slot, secret) => open(await kek(secret, un(slot.salt)), slot.box);
  const newCode = () => b32(rnd(15)).match(/.{4}/g).join('-');

  /* time-based one-time codes, RFC 6238: SHA-1, 6 digits, 30 seconds */
  async function totp(secret, step) {
    const m = new Uint8Array(8);
    new DataView(m.buffer).setUint32(4, step);
    const k = await sub().importKey('raw', unb32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const h = new Uint8Array(await sub().sign('HMAC', k, m)),
      o = h[19] & 15;
    return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0');
  }
  async function codeOk(secret, code, used = 0) {
    const now = Math.floor(Date.now() / 30000);
    for (const s of [now, now - 1, now + 1]) if (s > used && (await totp(secret, s)) === code) return s;
    return 0;
  }

  /* the open session: a key that script cannot read back out, kept until the idle time is up */
  const idb = (mode, f) =>
    new Promise((ok, no) => {
      let r;
      try {
        r = indexedDB.open('dst-session', 1);
      } catch (x) {
        return no(x);
      }
      r.onupgradeneeded = () => r.result.createObjectStore('s');
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const t = r.result.transaction('s', mode),
          q = f(t.objectStore('s'));
        t.oncomplete = () => {
          r.result.close();
          ok(q.result);
        };
        t.onerror = () => no(t.error);
      };
    });
  const account = () => {
    try {
      return JSON.parse(store.get('dst.account'));
    } catch {
      return null;
    }
  };
  const put = a => store.set('dst.account', JSON.stringify(a));
  let key = null,
    pending = null;

  return {
    /* a backup file: locked with its own password, readable by any copy of the app */
    async pack(data, password) {
      return lock(te.encode(JSON.stringify(data)), password);
    },
    async unpack(slot, password) {
      return JSON.parse(td.decode(await unlock(slot, password)));
    },
    /* a key for the copy of a server book that stays on this device */
    async newKey(password) {
      const raw = rnd(32);
      return { key: await dataKey(raw), slot: await lock(raw, password) };
    },
    async openKey(slot, password) {
      try {
        return await dataKey(await unlock(slot, password));
      } catch {
        return null;
      }
    },
    sealWith: (k, data) => seal(k, te.encode(JSON.stringify(data))),
    openWith: async (k, box) => JSON.parse(td.decode(await open(k, box))),
    account,
    totp,
    newSecret: () => b32(rnd(20)),
    codeOk,
    get key() {
      return key;
    },
    async create(email, password) {
      const raw = rnd(32),
        code = newCode();
      put({ v: 1, email, pw: await lock(raw, password), rc: await lock(raw, clean(code)), tfa: null, seen: [] });
      key = await dataKey(raw);
      return code;
    },
    /* 'bad' | 'wait' | 'code' | 'ok' */
    async login(email, password) {
      const a = account();
      if (!a) return 'bad';
      if ((a.wait || 0) > Date.now()) return 'wait';
      let raw = null;
      try {
        raw = await unlock(a.pw, password);
      } catch {}
      if (!raw || a.email.toLowerCase() !== email.trim().toLowerCase()) {
        this.miss();
        return 'bad';
      }
      const k = await dataKey(raw);
      if (a.tfa) {
        pending = k;
        return 'code';
      }
      key = k;
      return 'ok';
    },
    miss() {
      const a = account();
      a.miss = (a.miss || 0) + 1;
      if (a.miss % 5 === 0) a.wait = Date.now() + (30000 * a.miss) / 5;
      put(a);
    },
    async second(code) {
      const a = account();
      if (!pending) return 'bad';
      if ((a.wait || 0) > Date.now()) return 'wait';
      const s = await codeOk(td.decode(await open(pending, a.tfa)), code, a.used);
      if (!s) {
        this.miss();
        return 'bad';
      }
      a.used = s;
      put(a);
      key = pending;
      pending = null;
      return 'ok';
    },
    welcome() {
      const a = account();
      a.miss = a.wait = 0;
      a.seen = [Date.now(), ...(a.seen || [])].slice(0, 5);
      put(a);
    },
    async recover(code, password) {
      const a = account();
      if (!a || (a.wait || 0) > Date.now()) return null;
      let raw;
      try {
        raw = await unlock(a.rc, clean(code));
      } catch {
        this.miss();
        return null;
      }
      const next = newCode();
      a.pw = await lock(raw, password);
      a.rc = await lock(raw, clean(next));
      a.tfa = null;
      a.miss = a.wait = 0;
      put(a);
      key = await dataKey(raw);
      return next;
    },
    async change(old, password) {
      const a = account();
      try {
        const raw = await unlock(a.pw, old);
        a.pw = await lock(raw, password);
        put(a);
        return true;
      } catch {
        return false;
      }
    },
    async setEmail(password, email) {
      if (!(await this.check(password))) return false;
      const a = account();
      a.email = email.trim();
      put(a);
      return true;
    },
    async newRecovery(password) {
      const a = account();
      try {
        const raw = await unlock(a.pw, password),
          c = newCode();
        a.rc = await lock(raw, clean(c));
        put(a);
        return c;
      } catch {
        return null;
      }
    },
    async check(password) {
      try {
        await unlock(account().pw, password);
        return true;
      } catch {
        return false;
      }
    },
    async tfaOn(secret, step) {
      const a = account();
      a.tfa = await seal(key, te.encode(secret));
      a.used = step;
      put(a);
    },
    tfaOff() {
      const a = account();
      a.tfa = null;
      put(a);
    },
    async keep() {
      try {
        await idb('readwrite', s => s.put(key, 'k'));
      } catch {}
    },
    async resume(minutes) {
      if (!account()) return false;
      if (Date.now() - (+store.get('dst.active') || 0) > minutes * 60000) {
        await this.out();
        return false;
      }
      try {
        key = (await idb('readonly', s => s.get('k'))) || null;
      } catch {
        key = null;
      }
      return !!key;
    },
    async out() {
      key = pending = null;
      try {
        await idb('readwrite', s => s.delete('k'));
      } catch {}
    },
    async write(obj) {
      const k = key;
      if (!k) return;
      const box = await seal(k, te.encode(JSON.stringify(obj)));
      if (key === k) store.set('dst.vault', JSON.stringify(box));
    },
    async read() {
      const b = store.get('dst.vault');
      return b ? JSON.parse(td.decode(await open(key, JSON.parse(b)))) : null;
    },
    forget() {
      ['dst.account', 'dst.vault', 'dst.active'].forEach(store.del);
    }
  };
})();
