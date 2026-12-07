import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource-variable/literata/wght.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
// Order matters: the cascade follows it. Tokens first, then base, then each area.
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/chat.css';
import './styles/dialog.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
