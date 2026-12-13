import { day, night } from './palette';
import { fontFamilies, lineHeights, type ReadingSettings } from './reading-settings';

export type Location = { index: number; fraction: number };

export function epubPage(body: string, settings: ReadingSettings, location: Location, isNight: boolean, turn = 0) {
  const theme = isNight ? night : day;
  const navigation = JSON.stringify({ swipe: settings.swipe, tap: settings.tap, layout: settings.layout, ...location });
  // Book HTML is rebuilt from an allowlist. Only this app-owned script receives the CSP nonce.
  return `<!doctype html>
<html class="${settings.layout}"><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-lnreader'; base-uri 'none'; form-action 'none'">
<style>
  :root { color: ${theme.ink}; background: ${theme.paper}; touch-action: pan-y pinch-zoom; }
  body { margin: 0; font: ${settings.fontSize}px/${lineHeights[settings.lineSpacing]} ${fontFamilies[settings.fontFamily]}; overflow-wrap: anywhere; }
  .continuous main { max-width: 42em; margin: auto; padding: 0 22px; }
  .ln-section { display: flow-root; padding: 22px 0; position: relative; box-sizing: border-box; }
  .ln-section + .ln-section { border-top: 1px solid currentColor; }
  .ln-section:last-child { min-height: 100vh; }
  .horizontal { overflow: hidden; }
  .horizontal main { box-sizing: border-box; height: 100vh; padding: 16px 22px; column-width: calc(100vw - 44px); column-gap: 44px; column-fill: auto; }
  .horizontal img { max-height: calc(100vh - 70px); object-fit: contain; }
  @keyframes page-arrive { from { opacity: 0.75; translate: ${turn * 26}px 0; } }
  @media (prefers-reduced-motion: no-preference) {
    ${turn ? '.horizontal body { animation: page-arrive 180ms ease-out; }' : ''}
  }
  :is(h1, h2, h3, h4) { line-height: 1.2; break-after: avoid; }
  img { display: block; max-width: 100%; height: auto; margin: 18px auto; }
  pre { white-space: pre-wrap; }
  table { display: block; overflow-x: auto; }
</style></head><body><main>${body}</main>
<script nonce="lnreader">
  const prefs = ${navigation};
  const horizontal = prefs.layout === 'horizontal';
  const sections = Array.from(document.querySelectorAll('.ln-section'));
  const send = (event) => window.ReactNativeWebView.postMessage(JSON.stringify(event));
  const limit = () => Math.max(0, horizontal
    ? document.documentElement.scrollWidth - innerWidth
    : document.documentElement.scrollHeight - innerHeight);
  const span = (section) => Math.max(0, section.offsetHeight - innerHeight);
  const offset = () => horizontal ? scrollX : scrollY;
  const clamp = (number, min, max) => Math.max(min, Math.min(max, number));
  let ready = false;
  let last = { index: prefs.index, fraction: prefs.fraction };
  let frame = 0;
  let start = null;

  function scrollToOffset(target, smooth = false) {
    const value = clamp(target, 0, limit());
    window.scrollTo({ left: horizontal ? value : 0, top: horizontal ? 0 : value,
      behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  }

  window.lnJump = (index, fraction, smooth) => {
    const pages = Math.ceil(limit() / innerWidth);
    const target = horizontal ? Math.round(fraction * pages) * innerWidth
      : sections[index].offsetTop + span(sections[index]) * fraction;
    scrollToOffset(target, smooth);
  };

  let turnTarget = null;
  let turnTime = 0;
  window.lnTurn = (delta) => {
    const current = clamp(offset(), 0, limit());
    if (horizontal && ((delta === 1 && limit() - current < 2) || (delta === -1 && current < 2))) {
      send({ type: 'turn', delta });
      return;
    }
    const base = Date.now() - turnTime < 380 && turnTarget !== null ? turnTarget : current;
    const target = horizontal ? (Math.round(base / innerWidth) + delta) * innerWidth
      : current + delta * innerHeight * 0.88;
    turnTarget = clamp(target, 0, limit());
    turnTime = Date.now();
    scrollToOffset(turnTarget, true);
  };

  window.addEventListener('load', () => {
    window.lnJump(prefs.index, prefs.fraction, false);
    requestAnimationFrame(() => { ready = true; send({ type: 'ready' }); });
  });
  let viewport = { width: innerWidth, height: innerHeight };
  window.addEventListener('resize', () => {
    if (!horizontal || (viewport.width === innerWidth && viewport.height === innerHeight)) return;
    viewport = { width: innerWidth, height: innerHeight };
    const fraction = last.fraction;
    requestAnimationFrame(() => window.lnJump(prefs.index, fraction, false));
  });

  window.addEventListener('scroll', () => {
    if (!ready || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      let index = prefs.index;
      let fraction = 0;
      if (horizontal) {
        fraction = limit() ? clamp(scrollX / limit(), 0, 1) : 0;
      } else {
        index = 0;
        while (index + 1 < sections.length && scrollY + 2 >= sections[index + 1].offsetTop) index++;
        const section = sections[index];
        const length = span(section);
        fraction = length ? clamp((scrollY - section.offsetTop) / length, 0, 1) : 0;
      }
      if (index === last.index && fraction === last.fraction) return;
      last = { index, fraction };
      send({ type: 'scroll', index, fraction });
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
    if (!ready || !initial || !event.changedTouches.length || window.getSelection()?.isCollapsed === false) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - initial.x;
    const dy = touch.clientY - initial.y;
    if (prefs.swipe !== 'off' && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      window.lnTurn((dx < 0 ? 'left' : 'right') === prefs.swipe ? 1 : -1);
    } else if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - initial.time < 250) {
      const edge = touch.clientX < innerWidth * 0.28 ? 'left' : touch.clientX > innerWidth * 0.72 ? 'right' : null;
      if (!edge) send({ type: 'toggle-chrome' });
      else if (!horizontal) window.lnTurn(1);
      else if (prefs.tap !== 'off') window.lnTurn(edge === prefs.tap ? 1 : -1);
    }
  }, { passive: true });
</script></body></html>`;
}
