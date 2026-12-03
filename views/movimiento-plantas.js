'use strict';

window.plantMotion = (() => {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const easing = 'cubic-bezier(.22, .61, .36, 1)';
  const navigationKey = 'plantPhotoTransition';
  const revealed = new Set();
  const cardAnimations = new WeakMap();
  const exits = new Map();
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
        revealCard(target);
      }
    }, {threshold: .12});
    for (const card of cards) {
      if (!revealed.has(card.id)) observer.observe(card);
    }
  }

  function revealCard(card) {
    revealed.add(card.id);
    cardAnimations.set(card, animate(card, [
      {opacity: .35, translate: '0 8px'},
      {opacity: 1, translate: '0 0'},
    ], 240));
  }

  function visibleRect(rect) {
    return rect.width > 0 && rect.height > 0 &&
      rect.bottom > 0 && rect.top < window.innerHeight;
  }

  function captureCards(cards) {
    if (preference.matches || typeof Element.prototype.animate !== 'function') return null;
    const previous = new Map();
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      if (visibleRect(rect)) previous.set(card.id, {card, rect, opacity: getComputedStyle(card).opacity});
    }
    return previous;
  }

  function moveCards(cards, previous) {
    if (preference.matches) return;
    for (const card of cards) {
      exits.get(card.id)?.();
      cardAnimations.get(card)?.cancel();
    }
    const destinations = cards.map(card => ({card, rect: card.getBoundingClientRect()}));
    for (const {card, rect} of destinations) {
      const start = previous.get(card.id);
      previous.delete(card.id);
      if (!start) {
        if (visibleRect(rect)) revealCard(card);
        continue;
      }
      const x = start.rect.left - rect.left, y = start.rect.top - rect.top;
      if (Math.abs(x) + Math.abs(y) < 2 && Number(start.opacity) === 1) continue;
      revealed.add(card.id);
      cardAnimations.set(card, animate(card, [
        {opacity: start.opacity, transform: 'translate(' + x + 'px,' + y + 'px)'},
        {opacity: 1, transform: 'none'},
      ], 280));
    }
    for (const [id, {card, rect, opacity}] of previous) {
      const copy = card.cloneNode(true);
      copy.removeAttribute('id');
      copy.inert = true;
      copy.setAttribute('aria-hidden', 'true');
      Object.assign(copy.style, {
        position: 'fixed', pointerEvents: 'none', zIndex: '1', margin: '0',
        left: rect.left + 'px', top: rect.top + 'px',
        width: rect.width + 'px', height: rect.height + 'px',
      });
      document.body.append(copy);
      const exit = animate(copy, [{opacity, translate: '0 0'}, {opacity: 0, translate: '0 -6px'}], 180);
      const cleanup = () => {
        copy.remove();
        if (exits.get(id) === cleanup) exits.delete(id);
      };
      if (!exit) { cleanup(); continue; }
      exits.set(id, cleanup);
      exit.finished.then(cleanup, cleanup);
    }
  }

  function rememberPhoto(id) {
    try {
      sessionStorage.setItem(navigationKey, JSON.stringify({id: String(id), at: Date.now()}));
    } catch (_) { /* Storage is optional for navigation. */ }
  }

  function expandPhoto(id, image) {
    let start;
    try {
      start = JSON.parse(sessionStorage.getItem(navigationKey));
      sessionStorage.removeItem(navigationKey);
    } catch (_) { return; }
    if (!start || start.id !== String(id) || preference.matches || !image.decode) return;

    const source = image.src;
    let cancelled = false;
    let animation;
    image.decode().then(() => {
      if (cancelled || image.src !== source || Date.now() - start.at > 1000 ||
          !visibleRect(image.getBoundingClientRect())) return;
      animation = animate(image, [
        {scale: .975, opacity: .88},
        {scale: 1, opacity: 1},
      ], 230);
    }).catch(() => {});
    return () => {
      cancelled = true;
      animation?.cancel();
    };
  }

  function slidePhoto(image, direction) {
    return animate(image, [
      {opacity: .55, translate: (direction * 7) + '% 0'},
      {opacity: 1, translate: '0 0'},
    ], 230);
  }

  return {watchCards, captureCards, moveCards, rememberPhoto, expandPhoto, slidePhoto};
})();
