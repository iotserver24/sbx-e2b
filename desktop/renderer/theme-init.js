// Applies the saved theme before first paint so the window never flashes the wrong ground.
try {
  const stored = localStorage.getItem('sbx.theme')
  const dark = matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.dataset.theme = stored === 'dark' || (stored !== 'light' && dark) ? 'dark' : 'light'
} catch {
  document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}
