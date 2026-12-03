import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyBotTextColor, loadBotTextColor } from './data/botTextColor';

applyBotTextColor(loadBotTextColor());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
