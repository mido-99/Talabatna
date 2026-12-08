import '@fontsource-variable/cairo';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { strings } from '../shared/strings';
import { App } from './App';
import './index.css';
import { createPwa } from './pwa';

document.title = strings.appName;

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('index.html is missing the #root element');
}

const pwa = createPwa({
  register: registerSW,
  installTarget: window,
  storage: window.localStorage,
});

createRoot(rootElement).render(
  <StrictMode>
    <App pwa={pwa} />
  </StrictMode>,
);
