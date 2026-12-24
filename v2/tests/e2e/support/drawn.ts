/** What the eye reads: a figure's characters in the order they stand on screen, from left to right. */
import type { Locator } from '@playwright/test';

/**
 * In Arabic a figure keeps its characters in the text but can be drawn backwards ("70%" as "%70", "2026-27" as
 * "27-2026"), which no check of the text sees. This finds `figure` in the element's text and reads it off the screen.
 */
export async function drawn(where: Locator, figure: string): Promise<string> {
  return where.first().evaluate((root, wanted) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const letters: { char: string; node: Node; at: number }[] = [];
    while (walker.nextNode())
      for (const [at, char] of [...(walker.currentNode.nodeValue ?? '')].entries())
        letters.push({ char, node: walker.currentNode, at });
    const start = letters.map((l) => l.char).join('');
    const from = start.indexOf(wanted);
    if (from < 0) return `"${wanted}" is not in "${start}"`;
    return letters
      .slice(from, from + wanted.length)
      .map(({ char, node, at }) => {
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        return { char, x: range.getBoundingClientRect().left };
      })
      .sort((a, b) => a.x - b.x)
      .map((l) => l.char)
      .join('');
  }, figure);
}

/**
 * The buttons, boxes and links of the page that stand partly outside the screen. One inside a strip or a table that
 * scrolls sideways can be reached; the page's own scroller (the child of <main>) is no such strip: it scrolls down, and
 * a page that has to be pushed sideways is the fault this looks for.
 */
export const offScreen = (where: Locator) =>
  where.evaluate((root) =>
    [...root.querySelectorAll<HTMLElement>('button, a, input, [role="combobox"]')]
      .filter((e) => {
        const box = e.getBoundingClientRect();
        if (!box.width || !box.height || (box.left >= -1 && box.right <= window.innerWidth + 1)) return false;
        for (let up = e.parentElement; up && up.parentElement && up.parentElement.id !== 'main'; up = up.parentElement)
          if (/auto|scroll/.test(getComputedStyle(up).overflowX) && up.scrollWidth > up.clientWidth) return false;
        return true;
      })
      .map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim()),
  );
