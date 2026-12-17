/* one encrypted file with the whole book: household, business, personal information and settings.
   It works between the server version and the browser-only version, in both directions. */
import { B, DEF, P, S, plain, store, today } from './core.js';
import { give } from './company.js';
import { Vault } from './vault.js';
import { back, enter, flush } from './session.js';

const KIND = 'dst-finance-backup';

export const lastBackup = () => plain('dst.backup');
export async function saveBackup(password) {
  const { name, prof, ...settings } = S;
  const data = { personal: P, profile: prof || {}, settings, company: B };
  const file = JSON.stringify({ app: KIND, v: 1, made: today(), ...(await Vault.pack(data, password)) });
  await give(new Blob([file], { type: 'application/json' }), `${KIND}-${today()}.json`);
  store.set('dst.backup', JSON.stringify(today()));
}

/* only settings this version knows; a restored book always opens at Home */
export const tidy = data => ({
  personal: data.personal,
  profile: data.profile || {},
  settings: { ...Object.fromEntries(Object.keys(DEF).map(k => [k, data.settings?.[k] ?? DEF[k]])), ws: 'personal', role: 'Owner' },
  company: data.company || null
});

/* opens a file without changing anything. Answers with the book, or with the reason it cannot be read */
export async function readBackup(file, password) {
  let box;
  try {
    box = JSON.parse(await file.text());
  } catch {}
  if (box?.app !== KIND || box.v !== 1) return { error: 'This file is not a DST Finance backup.' };
  let data;
  try {
    data = await Vault.unpack(box, password);
  } catch {
    return { error: 'The password is not right, or the file is damaged.' };
  }
  const p = data.personal,
    lists = ['acc', 'tx', 'rec', 'goals', 'debts', 'splits', 'chat', 'cats'];
  if (!p?.acc?.length || lists.some(k => !Array.isArray(p[k]))) return { error: 'This file is not a DST Finance backup.' };
  return { made: box.made, book: tidy(data) };
}
export async function restoreBackup(book) {
  await flush(); // nothing half-saved may land on top of the restored book
  await back.restore(book);
  await enter();
}
