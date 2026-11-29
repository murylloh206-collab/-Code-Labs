import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { getDb } from './lib/store';
import { applyTheme } from './lib/theme';

applyTheme(getDb().settings.theme);
try { if (localStorage.getItem('crm-menos-movimento') === '1') document.documentElement.classList.add('menos-movimento'); } catch { /* sem armazenamento */ }
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
