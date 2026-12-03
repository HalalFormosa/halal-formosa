import type { Directive } from 'vue';

// v-reveal: pop an element in the first time it scrolls into view.
// Uses inline opacity + the Web Animations API rather than CSS classes, so
// Vue's :class patching can't wipe the state, and no transform is left behind
// to fight the card's own :active / .active-card styles.

const STAGGER_MS = 60;
const MAX_STAGGER_STEPS = 5;

let observer: IntersectionObserver | null = null;

const getObserver = () => {
  observer ??= new IntersectionObserver((entries) => {
    // Cards that appear together cascade; one scrolled in alone has no delay.
    entries
      .filter((entry) => entry.isIntersecting)
      .forEach((entry, index) => {
        const el = entry.target as HTMLElement;
        observer?.unobserve(el);
        el.style.opacity = '';
        el.animate(
          [
            { opacity: 0, transform: 'translateY(16px) scale(0.94)' },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: 380,
            delay: Math.min(index, MAX_STAGGER_STEPS) * STAGGER_MS,
            easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)', // slight overshoot
            fill: 'backwards',
          },
        );
      });
  }, { threshold: 0.1 });
  return observer;
};

export const vReveal: Directive<HTMLElement> = {
  mounted(el) {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || !('IntersectionObserver' in window) || !el.animate) return;
    el.style.opacity = '0';
    getObserver().observe(el);
  },
  unmounted(el) {
    observer?.unobserve(el);
  },
};
