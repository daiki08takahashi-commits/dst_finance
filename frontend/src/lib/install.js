/* the browser's offer to install the app: the icon in the address bar, and a button in Settings */
import { bump } from './ui.js';

let offer = null;
addEventListener('beforeinstallprompt', ev => {
  offer = ev; // the address bar keeps its own icon
  bump();
});
addEventListener('appinstalled', () => {
  offer = null;
  bump();
});
export const canInstall = () => !!offer;
export async function install() {
  const ask = offer;
  offer = null;
  await ask?.prompt();
  bump();
}
export const keepScreens = () => {
  if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
};
