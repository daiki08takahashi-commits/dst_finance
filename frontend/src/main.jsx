import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import { keepScreens } from './lib/install.js';
import { start } from './lib/session.js';
import './style.css';

keepScreens();
/* look for an open session first, so that the login screen does not flash by */
start().finally(() => {
  const root = document.getElementById('root');
  root.replaceChildren();
  createRoot(root).render(<App />);
});
