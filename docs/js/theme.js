import { config } from './store.js';
export function applyTheme() {
  const dark = config.theme === 'dark' || (config.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0f1412' : '#f4f5f1');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
