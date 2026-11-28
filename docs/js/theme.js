// Birddex uses a single black-and-orange theme (Chris's pick).
export function applyTheme() {
  document.documentElement.dataset.theme = 'dark';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#0a0a0a');
}
