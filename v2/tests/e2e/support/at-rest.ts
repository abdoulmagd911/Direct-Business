import type { Page } from '@playwright/test';

/**
 * Waits until everything that opens or closes on the page has finished moving and fading. A colour or a place measured
 * half-way through a fade is a blend of two screens: axe reads a passing pair of colours as a failing one. Animations
 * that never end (a loading shimmer) are not waited for; one that is taken off half-way counts as finished.
 */
export const atRest = (page: Page) =>
  page.evaluate(async () => {
    const ending = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.allSettled(ending.map((a) => a.finished));
  });
