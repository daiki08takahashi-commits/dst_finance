import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import { start } from './lib/session.js';
import './style.css';

/* look for an open session first, so that the login screen does not flash by */
start().finally(() => createRoot(document.getElementById('root')).render(<App />));
