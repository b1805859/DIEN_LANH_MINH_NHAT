// Shared by custom card/coverage hover effects. Scroll entrances are owned by RevealRoot.
export function canMotionHover(element: Element) {
  return !element.closest('[data-mn-hover-blocked]');
}
