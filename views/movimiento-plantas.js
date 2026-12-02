'use strict';

window.plantMotion = (() => {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const easing = 'cubic-bezier(.22, .61, .36, 1)';
  const navigationKey = 'plantPhotoTransition';
  const revealed = new Set();
  let observer;

  function animate(element, frames, duration) {
    if (preference.matches) return;
    return element.animate?.(frames, {duration, easing});
  }

  function watchCards(cards) {
    observer?.disconnect();
    if (preference.matches || !('IntersectionObserver' in window)) return;
    observer ??= new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (!isIntersecting || !target.isConnected) continue;
        observer.unobserve(target);
        revealed.add(target.id);
        animate(target, [{opacity: .68, translate: '0 9px'}, {opacity: 1, translate: '0 0'}], 240);
      }
    }, {threshold: .12});
    for (const card of cards) {
      if (!revealed.has(card.id)) observer.observe(card);
    }
  }

  function visibleRect(rect) {
    return rect.width > 0 && rect.height > 0 &&
      rect.bottom > 0 && rect.top < window.innerHeight;
  }

  function cardPositions(cards) {
    const positions = new Map();
    if (preference.matches) return positions;
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      if (visibleRect(rect)) positions.set(card.id, rect);
    }
    return positions;
  }

  function moveCards(cards, positions) {
    if (!positions.size || preference.matches) return;
    const destinations = cardPositions(cards);
    for (const card of cards) {
      const start = positions.get(card.id), end = destinations.get(card.id);
      if (!start || !end) continue;
      const x = start.left - end.left, y = start.top - end.top;
      if (Math.abs(x) + Math.abs(y) < 2) continue;
      animate(card, [{transform: 'translate(' + x + 'px,' + y + 'px)'}, {transform: 'none'}], 280);
    }
  }

  function rememberPhoto(id, photo) {
    try {
      sessionStorage.removeItem(navigationKey);
      if (preference.matches || !photo.naturalWidth) return;
      const rect = photo.getBoundingClientRect();
      if (!visibleRect(rect)) return;
      sessionStorage.setItem(navigationKey, JSON.stringify({
        id: String(id), src: photo.currentSrc || photo.src, at: Date.now(), viewport: window.innerWidth,
        left: rect.left, top: rect.top, width: rect.width, height: rect.height,
      }));
    } catch (_) { /* Storage is optional for navigation. */ }
  }

  function expandPhoto(id, image, frame) {
    let start;
    try {
      start = JSON.parse(sessionStorage.getItem(navigationKey));
      sessionStorage.removeItem(navigationKey);
    } catch (_) { return; }
    if (!start || preference.matches || !image.animate || !image.decode ||
        start.id !== String(id) || start.src !== image.src || Date.now() - start.at > 5000 ||
        Math.abs(start.viewport - window.innerWidth) > 24 ||
        ![start.left, start.top, start.width, start.height].every(Number.isFinite) ||
        start.width <= 0 || start.height <= 0) return;

    let cancelled = false;
    let animation;
    const originalOpacity = image.style.opacity;
    image.style.opacity = '0';
    const restore = () => { image.style.opacity = originalOpacity; };
    const timeout = setTimeout(() => { cancelled = true; restore(); }, 350);
    image.decode().then(() => {
      clearTimeout(timeout);
      const target = image.getBoundingClientRect();
      if (cancelled || preference.matches || image.src !== start.src || !visibleRect(target)) {
        restore();
        return;
      }

      const overlay = document.createElement('div');
      overlay.setAttribute('aria-hidden', 'true');
      const copy = image.cloneNode(false);
      copy.removeAttribute('id');
      copy.alt = '';
      const style = getComputedStyle(frame);
      Object.assign(overlay.style, {
        position: 'fixed', zIndex: '20', pointerEvents: 'none', overflow: 'hidden',
        background: style.backgroundColor, borderRadius: style.borderRadius,
      });
      Object.assign(copy.style, {
        display: 'block', width: '100%', height: '100%',
        objectFit: getComputedStyle(image).objectFit,
      });
      overlay.append(copy);
      document.body.append(overlay);
      const geometry = rect => ({
        left: rect.left + 'px', top: rect.top + 'px',
        width: rect.width + 'px', height: rect.height + 'px',
      });
      animation = animate(overlay, [
        {...geometry(start), borderRadius: '15px'},
        {...geometry(target), borderRadius: style.borderRadius},
      ], 370);
      const cleanup = () => { overlay.remove(); restore(); };
      if (!animation) { cleanup(); return; }
      animation.finished.then(cleanup, cleanup);
    }).catch(() => { clearTimeout(timeout); restore(); });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      restore();
      animation?.finish();
    };
  }

  function slidePhoto(image, direction) {
    return animate(image, [
      {opacity: .55, translate: (direction * 7) + '% 0'},
      {opacity: 1, translate: '0 0'},
    ], 230);
  }

  return {watchCards, cardPositions, moveCards, rememberPhoto, expandPhoto, slidePhoto};
})();
