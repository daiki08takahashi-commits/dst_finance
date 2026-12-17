/* With a server, this device also keeps an encrypted copy of the newest book.
   If the server ever loses the account, the copy brings it back. It opens only with the login password. */
import { B, P, S, plain, store } from './core.js';
import { Vault } from './vault.js';

const db = (mode, work) =>
  new Promise((ok, no) => {
    const r = indexedDB.open('dst-copy', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('s');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('s', mode),
        q = work(t.objectStore('s'));
      t.oncomplete = () => {
        r.result.close();
        ok(q.result);
      };
      t.onerror = () => no(t.error);
    };
  });
const low = email => email.trim().toLowerCase();
const slots = () => plain('dst.copies') || {};
const setSlots = x => store.set('dst.copies', JSON.stringify(x));

let open = null, // { email, key } while logged in
  timer;
const write = async () => {
  if (!open || !P) return;
  const { name, prof, ...settings } = S,
    now = open,
    box = await Vault.sealWith(now.key, { personal: P, profile: prof || {}, settings, company: B });
  await db('readwrite', s => s.put({ box, made: Date.now() }, 'book:' + now.email));
};
/* never in the way: a browser that refuses to store things just has no copy */
const quiet = work => work().catch(() => {});

export const Copy = {
  /* after a login, or with a new password */
  start: (email, password, fresh) =>
    quiet(async () => {
      email = low(email);
      const all = slots();
      let key = !fresh && all[email] && (await Vault.openKey(all[email], password));
      if (!key) {
        const made = await Vault.newKey(password);
        key = made.key;
        setSlots({ ...all, [email]: made.slot });
      }
      open = { email, key };
      await db('readwrite', s => s.put(open, 'open'));
    }),
  resume: () => quiet(async () => (open = (await db('readonly', s => s.get('open'))) || null)),
  soon() {
    if (!open) return;
    clearTimeout(timer);
    timer = setTimeout(() => quiet(write), 800);
  },
  now() {
    clearTimeout(timer);
    return quiet(write);
  },
  stop() {
    clearTimeout(timer);
    open = null;
    return quiet(() => db('readwrite', s => s.delete('open')));
  },
  /* the copy for this email, if this password opens it */
  async find(email, password) {
    try {
      const slot = slots()[low(email)],
        key = slot && (await Vault.openKey(slot, password)),
        kept = key && (await db('readonly', s => s.get('book:' + low(email))));
      return kept ? { made: kept.made, book: await Vault.openWith(key, kept.box) } : null;
    } catch {
      return null;
    }
  },
  async forget(email) {
    const { [low(email)]: gone, ...rest } = slots();
    setSlots(rest);
    await this.stop();
    await quiet(() => db('readwrite', s => s.delete('book:' + low(email))));
  }
};
