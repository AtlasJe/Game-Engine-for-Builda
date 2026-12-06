import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    Builda?: {
      runtime?: {
        ready?: () => void;
      };
    };
  }
}

window.Builda?.runtime?.ready?.();

createRoot(document.getElementById('root')!).render(<App />);
