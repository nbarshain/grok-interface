import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyColors, loadColors } from './data/colors';
import { applyChatWidth, loadChatWidth, trackScreenWidth } from './data/chatWidth';

applyColors(loadColors());
applyChatWidth(loadChatWidth());
trackScreenWidth();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
