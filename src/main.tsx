import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { registrarPwa } from './pwa';
import './styles.css';

const raiz = document.getElementById('root');
if (raiz) {
  registrarPwa();
  createRoot(raiz).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
