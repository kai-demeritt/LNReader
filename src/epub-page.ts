import { type day } from './palette';
import { fontFamilies, lineHeights, type ReadingSettings } from './reading-settings';

export type Location = { index: number; fraction: number };

export function epubPage(body: string, settings: ReadingSettings, location: Location, theme: typeof day, online = false, reduceMotion = false) {
  const navigation = JSON.stringify({
    swipe: settings.swipe, tap: settings.tap, layout: settings.layout,
    pageAnimation: settings.pageAnimation, online, reduceMotion, ...location,
  });
  // Book HTML is rebuilt from an allowlist. Only this app-owned script receives the CSP nonce.
  return `<!doctype html>
<html class="${settings.layout}"><head>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-lnreader'; base-uri 'none'; form-action 'none'">
<style>
  :root { color: ${theme.ink}; background: ${theme.paper}; touch-action: pan-y pinch-zoom; }
  body { margin: 0; font: ${settings.fontSize}px/${lineHeights[settings.lineSpacing]} ${fontFamilies[settings.fontFamily]}; overflow-wrap: anywhere; }
  .continuous main { max-width: 42em; margin: auto; padding: 0 22px; }
  .continuous { overflow-anchor: none; }
  #chapter-scroll { position: fixed; right: 3px; top: 8%; height: 84%; width: 3px; pointer-events: none; }
  #chapter-scroll-thumb { position: absolute; width: 100%; border-radius: 2px; background: ${theme.muted}; opacity: 0.65; }
  .horizontal #chapter-scroll { display: none; }
  .ln-section { display: flow-root; padding: 22px 0; position: relative; box-sizing: border-box; }
  .continuous .ln-page-group + .ln-page-group .ln-section { border-top: 1px solid currentColor; }
  .continuous .ln-page-group:last-child .ln-section { min-height: 100vh; }
  .horizontal { overflow: hidden; }
  .horizontal main { display: flex; }
  .horizontal .ln-page-group { flex: none; width: 100vw; }
  .horizontal .ln-section { width: 100vw; height: 100vh; padding: 16px 22px;
    column-width: calc(100vw - 44px); column-gap: 44px; column-fill: auto; }
  .horizontal img { max-height: calc(100vh - 70px); object-fit: contain; }
  :is(h1, h2, h3, h4) { line-height: 1.2; break-after: avoid; }
  img { display: block; max-width: 100%; height: auto; margin: 18px auto; }
  pre { white-space: pre-wrap; }
  table { display: block; overflow-x: auto; }
</style></head><body><main>${body}</main><div id="chapter-scroll" aria-hidden="true"><div id="chapter-scroll-thumb"></div></div>
<script nonce="lnreader">
  const prefs = ${navigation};
  const horizontal = prefs.layout === 'horizontal';
  const main = document.querySelector('main');
  const thumb = document.getElementById('chapter-scroll-thumb');
  let sections = Array.from(main.querySelectorAll('.ln-section'));
  // Use the rendered column stride. Android's visual viewport can differ from the layout width.
  const pageWidth = () => horizontal ? sections[0].offsetWidth : innerWidth;
  const send = (event) => window.ReactNativeWebView.postMessage(JSON.stringify(event));
  const limit = () => Math.max(0, horizontal
    ? document.documentElement.scrollWidth - pageWidth()
    : document.documentElement.scrollHeight - innerHeight);
  const offset = () => horizontal ? scrollX : scrollY;
  const clamp = (number, min, max) => Math.max(min, Math.min(max, number));
  const step = () => horizontal ? pageWidth() : innerHeight * 0.88;
  let starts = [];
  let ready = false;
  let last = { index: prefs.index, fraction: prefs.fraction };
  let frame = 0;
  let start = null;

  const reducedMotion = () => prefs.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

  function scrollToOffset(target, smooth = false) {
    const value = clamp(target, 0, limit());
    window.scrollTo({ left: horizontal ? value : 0, top: horizontal ? 0 : value,
      behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
  }

  function measure() {
    let start = 0;
    const columnWidth = pageWidth();
    starts = sections.map((section) => {
      if (!horizontal) return section.offsetTop;
      const width = Math.max(1, Math.ceil((section.scrollWidth - 1) / columnWidth)) * columnWidth;
      section.parentElement.style.width = width + 'px';
      const position = start;
      start += width;
      return position;
    });
  }

  function span(index) {
    if (!horizontal) return Math.max(0, sections[index].offsetHeight - innerHeight);
    return Math.max(0, Math.min(limit(), (starts[index + 1] ?? Infinity) - pageWidth()) - starts[index]);
  }

  let turnTarget = 0;
  let turnTime = -Infinity;
  let boundaryTime = -Infinity;
  let pageAnimation;
  let dragging = false;
  let dragX = 0;

  function animateMain(fromX, fromOpacity, duration) {
    pageAnimation?.cancel();
    if (reducedMotion() || prefs.pageAnimation === 'none') return;
    const keyframes = prefs.pageAnimation === 'fade'
      ? [{ opacity: 0.25 }, { opacity: 1 }]
      : [{ transform: 'translateX(' + fromX + 'px)', opacity: fromOpacity }, { transform: 'translateX(0px)', opacity: 1 }];
    pageAnimation = main.animate(keyframes, {
      duration: prefs.pageAnimation === 'fade' ? 180 : duration,
      easing: prefs.pageAnimation === 'fade' ? 'ease-out' : 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
  }

  window.lnTurn = (delta, fromOffset = 0) => {
    const time = Date.now();
    const elapsed = time - turnTime;
    const base = elapsed < 380 ? turnTarget : offset();
    const end = limit();
    if (delta > 0 ? end - base <= 1 : base <= 1) {
      if (fromOffset) animateMain(fromOffset, 1, 180);
      if ((prefs.online || delta > 0) && time - boundaryTime >= 350) {
        boundaryTime = time;
        send({ type: 'chapter-boundary', delta });
      }
      return;
    }
    const distance = step();
    const target = horizontal ? (Math.round(base / distance) + delta) * distance : base + delta * distance;
    turnTarget = clamp(target, 0, end);
    turnTime = time;
    scrollToOffset(turnTarget, !horizontal);
    if (horizontal) {
      const startX = fromOffset ? fromOffset + delta * pageWidth() * 0.35 : delta * pageWidth() * 0.28;
      animateMain(startX, fromOffset ? 0.85 : 0.85, elapsed < 180 ? 140 : 210);
    }
  };

  function report() {
    const end = limit();
    const current = clamp(offset(), 0, end);
    const documentPages = 1 + Math.ceil(Math.max(0, end - 1) / step());
    const documentPage = end - current <= 1 ? documentPages : clamp(1 + Math.round(current / step()), 1, documentPages);
    let index = 0;
    const chapterOffset = horizontal ? (documentPage - 1) * pageWidth() : current;
    while (index + 1 < starts.length && chapterOffset + 2 >= starts[index + 1]) index++;
    const length = span(index);
    const fraction = length ? clamp((chapterOffset - starts[index]) / length, 0, 1) : 0;
    const total = horizontal ? documentPages : 1 + Math.ceil(Math.max(0, length - 1) / step());
    const page = horizontal ? documentPage : clamp(1 + Math.round(fraction * (total - 1)), 1, total);
    if (!horizontal) {
      const size = clamp(innerHeight / sections[index].offsetHeight, 0.08, 1);
      thumb.style.height = 100 * size + '%';
      thumb.style.top = 100 * (1 - size) * fraction + '%';
      thumb.hidden = total === 1;
    }
    last = { index, fraction };
    send({ type: 'position', index, fraction, page, total, atStart: current <= 1, atEnd: end - current <= 1 });
  }

  function restore() {
    if (last.index >= sections.length) return;
    measure();
    const distance = span(last.index) * last.fraction;
    const target = starts[last.index] + (horizontal ? Math.round(distance / pageWidth()) * pageWidth() : distance);
    scrollToOffset(target);
    ready = true;
    report();
  }

  window.lnAppend = (markup) => {
    main.insertAdjacentHTML('beforeend', markup);
    sections = Array.from(main.querySelectorAll('.ln-section'));
    if (ready) {
      measure();
      report();
    } else {
      restore();
    }
  };

  window.addEventListener('load', () => requestAnimationFrame(() => {
    send({ type: 'bridge-ready' });
    restore();
  }));
  if (!horizontal && typeof ResizeObserver !== 'undefined') {
    // Appended EPUB images can change the chapter offsets after insertion.
    new ResizeObserver(() => {
      if (!ready) return;
      measure();
      report();
    }).observe(main);
  }
  window.addEventListener('resize', () => { if (ready) requestAnimationFrame(restore); });
  window.addEventListener('scroll', () => {
    if (!ready || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; report(); });
  }, { passive: true });

  document.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    dragging = false;
    dragX = 0;
    start = event.touches.length === 1
      ? { x: touch.clientX, y: touch.clientY, time: Date.now() } : null;
  }, { passive: true });
  document.addEventListener('touchmove', (event) => {
    if (!horizontal || !ready || !start || prefs.swipe === 'off' || prefs.pageAnimation !== 'slide' || reducedMotion() || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!dragging) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4 && window.getSelection()?.isCollapsed !== false) {
        dragging = true;
        pageAnimation?.cancel();
      } else return;
    }
    dragX = clamp(dx * 0.45, -pageWidth() * 0.35, pageWidth() * 0.35);
    main.style.transform = 'translateX(' + dragX + 'px)';
  }, { passive: true });
  document.addEventListener('touchcancel', () => {
    if (dragging) {
      main.style.transform = '';
      if (dragX) animateMain(dragX, 1, 180);
    }
    dragging = false;
    dragX = 0;
    start = null;
  }, { passive: true });
  document.addEventListener('touchend', (event) => {
    const initial = start;
    const wasDragging = dragging;
    const lastDragX = dragX;
    start = null;
    dragging = false;
    dragX = 0;
    if (wasDragging) main.style.transform = '';
    if (!ready || !initial || !event.changedTouches.length || window.getSelection()?.isCollapsed === false) {
      if (wasDragging && lastDragX) animateMain(lastDragX, 1, 180);
      return;
    }
    const touch = event.changedTouches[0];
    const dx = touch.clientX - initial.x;
    const dy = touch.clientY - initial.y;
    if (prefs.swipe !== 'off' && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      window.lnTurn((dx < 0 ? 'left' : 'right') === prefs.swipe ? 1 : -1, lastDragX);
    } else if (wasDragging && lastDragX) {
      animateMain(lastDragX, 1, 180);
    } else if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - initial.time < 250) {
      const edge = touch.clientX < pageWidth() * 0.28 ? 'left' : touch.clientX > pageWidth() * 0.72 ? 'right' : null;
      if (!edge) send({ type: 'toggle-chrome' });
      else if (!horizontal) window.lnTurn(1);
      else window.lnTurn(edge === prefs.tap ? 1 : -1);
    }
  }, { passive: true });
</script></body></html>`;
}
