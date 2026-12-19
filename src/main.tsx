import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/index.css';
import { App } from './ui/App';
import { startPwa } from './ui/pwa';
import { dir } from './i18n/en';

document.documentElement.dir = dir();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
// iOS Safari ignores user-scalable=no: block pinch and double-tap zoom by hand
document.addEventListener('gesturestart', (e) => e.preventDefault());
void startPwa();
// small read/act hooks for the automated tests; they expose nothing a player could not do by hand
void import('./store/app').then(({ useApp }) => Object.assign(window, { __app: () => useApp.getState().head }));
void import('./store/use').then(({ act }) => Object.assign(window, { __act: act }));
