/* what is on screen right now: the open tab, filters, the sheet and the toast */
import { useEffect, useState, useSyncExternalStore } from 'react';

export const ui = {
  auth: 'login',
  msg: '',
  mail: null,
  per: 'Month',
  off: 0,
  ins: 'Spending',
  plan: 'Goals',
  group: null,
  wallet: null,
  q: '',
  show: '',
  shown: 40,
  month: 0,
  calMonth: 0,
  day: null,
  from: null,
  to: null,
  claims: 'All',
  scan: null,
  fold: '',
  busy: false,
  prof: null,
  sheet: null,
  toast: null
};
let version = 0;
const listeners = new Set();
export const bump = () => {
  version++;
  listeners.forEach(f => f());
};
export const setUi = x => {
  Object.assign(ui, x);
  bump();
};
/* every screen redraws when the book or the screen state changes */
export const useStore = () =>
  useSyncExternalStore(
    f => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => version
  );

export const openSheet = sheet => setUi({ sheet });
export const closeSheet = () => setUi({ sheet: null });
let timer;
export const toast = (text, undo) => {
  clearTimeout(timer);
  timer = setTimeout(() => setUi({ toast: null }), 5500);
  setUi({ toast: { text, undo, id: version } });
};

/* pages are addresses: #home, #book and so on */
export const go = page => {
  location.hash = page;
};
export const useHash = () => {
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => {
    const f = () => setHash(location.hash.slice(1));
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return hash;
};
export const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
export const formData = form => Object.fromEntries(new FormData(form));
