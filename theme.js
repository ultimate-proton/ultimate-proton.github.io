// Apply the browser preference before the first paint.
(() => {
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const toolbar = document.querySelector('meta[name="theme-color"]');
  let button;

  function setTheme(dark) {
    root.dataset.theme = dark ? 'dark' : 'light';
    toolbar.content = dark ? '#11101c' : '#fcfbff';
    button?.setAttribute('aria-pressed', String(dark));
  }

  setTheme(systemDark.matches);
  systemDark.addEventListener('change', event => setTheme(event.matches));
  document.addEventListener('DOMContentLoaded', () => {
    button = document.querySelector('.theme');
    setTheme(systemDark.matches);
    button.onclick = () => setTheme(root.dataset.theme !== 'dark');
    button.hidden = false;
  });
})();
