import { Theme } from '@radix-ui/themes';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <Theme appearance="light" accentColor="gray" grayColor="sand" radius="medium" scaling="100%">
      <App />
    </Theme>
  </StrictMode>,
);
