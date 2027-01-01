import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AppProvider } from './lib/state.jsx';
import { AppMotionProvider } from './app-motion.jsx';
import { watchInstallability } from './lib/pwa.js';
import ConversationSearch from './ConversationSearch.jsx';
import { startSignatureMotion } from './signature-motion.js';
import './fonts.css';
import './styles.css';
import './craft.css';
import './logo-motion.css';
import './liquid-glass.css';
import './auth-glass.css';
import './workspace.css';
import './app-ui.css';

watchInstallability();
startSignatureMotion({
  scene: 'orbit', colors: ['#0891b2', '#4f6bff', '#8b5cf6'], blend: 'normal', strength: 0.6,
  only: '.lp, [class*="auth"]',
  reveal: '.lp section, .lp article',
  tilt: '.lp article, [class*="card"]',
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider>
        <AppMotionProvider>
          <App />
          <ConversationSearch />
        </AppMotionProvider>
      </AppProvider>
    </BrowserRouter>
  </React.StrictMode>
);

const inElectron = /Electron\//i.test(navigator.userAgent || '');
const inDesktopBridge = typeof window !== 'undefined' && 'anticodexDesktop' in window;
if (import.meta.env.PROD && !inElectron && !inDesktopBridge && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('ANTICODEX: service worker registration failed', err);
    });
  });
}
