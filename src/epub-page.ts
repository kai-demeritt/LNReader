import { type ReadingSettings, themes } from './reading-settings';

export function epubPage(body: string, settings: ReadingSettings, fraction: number) {
  const theme = themes[settings.theme];
  const navigation = JSON.stringify({ swipe: settings.swipe, tap: settings.tap, fraction });
  // Book HTML is rebuilt from an allowlist. Only this app-owned script receives the CSP nonce.
  return `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-lnreader'; base-uri 'none'; form-action 'none'">
<style>
  :root { color: ${theme.text}; background: ${theme.background}; touch-action: pan-y pinch-zoom; }
  body { max-width: 42em; margin: auto; padding: 22px; font: 19px/1.65 Georgia, serif; overflow-wrap: anywhere; }
  :is(h1, h2, h3, h4) { line-height: 1.2; }
  img { display: block; max-width: 100%; height: auto; margin: 18px auto; }
  pre { white-space: pre-wrap; }
  table { display: block; overflow-x: auto; }
</style></head><body>${body}
<script nonce="lnreader">
  const prefs = ${navigation};
  const send = (event) => window.ReactNativeWebView.postMessage(JSON.stringify(event));
  const height = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  let ready = false;
  let lastFraction = prefs.fraction;
  let frame = 0;
  let start = null;

  function turn(delta) {
    const maximum = height();
    const offset = Math.max(0, Math.min(maximum, window.scrollY));
    if ((delta === 1 && maximum - offset < 2) || (delta === -1 && offset < 2)) {
      send({ type: 'turn', delta });
      return;
    }
    const target = offset + delta * window.innerHeight * 0.88;
    window.scrollTo({ top: Math.max(0, Math.min(maximum, target)), behavior: 'smooth' });
  }

  window.addEventListener('load', () => {
    window.scrollTo(0, height() * prefs.fraction);
    requestAnimationFrame(() => { ready = true; });
  });
  window.addEventListener('scroll', () => {
    if (!ready || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const position = height() ? Math.max(0, Math.min(1, window.scrollY / height())) : 0;
      if (position === lastFraction) return;
      lastFraction = position;
      send({ type: 'scroll', fraction: position });
    });
  }, { passive: true });

  document.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    start = event.touches.length === 1
      ? { x: touch.clientX, y: touch.clientY, time: Date.now() } : null;
  }, { passive: true });
  document.addEventListener('touchcancel', () => { start = null; }, { passive: true });
  document.addEventListener('touchend', (event) => {
    const initial = start;
    start = null;
    if (!initial || !event.changedTouches.length || window.getSelection()?.isCollapsed === false) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - initial.x;
    const dy = touch.clientY - initial.y;
    if (prefs.swipe !== 'off' && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      turn((dx < 0 ? 'left' : 'right') === prefs.swipe ? 1 : -1);
    } else if (prefs.tap !== 'off' && Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - initial.time < 250) {
      const edge = touch.clientX < innerWidth * 0.22 ? 'left' : touch.clientX > innerWidth * 0.78 ? 'right' : null;
      if (edge) turn(edge === prefs.tap ? 1 : -1);
    }
  }, { passive: true });
</script></body></html>`;
}
