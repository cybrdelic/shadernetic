/**
 * Centralized DOM utilities to eliminate duplication across modules
 */

/**
 * Create a DOM element with attributes and children
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, any> = {},
  kids: (Node | string)[] = []
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style' && typeof v === 'object') {
      Object.assign(e.style, v);
    } else if (k === 'dataset' && v && typeof v === 'object') {
      for (const [dk, dv] of Object.entries(v)) {
        if (dv != null) (e as any).dataset[dk] = String(dv);
      }
    } else if (k in e && k !== 'dataset') {
      // direct property assignment (skip dataset because it's handled above and is read-only as a whole)
      (e as any)[k] = v;
    } else {
      e.setAttribute(k, String(v));
    }
  }
  for (const kid of kids) e.append(kid as any);
  return e;
}

/**
 * Inject CSS styles into document head
 */
export function css(styles: string): HTMLStyleElement {
  return document.head.appendChild(el('style', {}, [styles]));
}

/**
 * Query selector with type safety
 */
export function qs<T extends Element = Element>(selector: string): T | null {
  return document.querySelector(selector) as T | null;
}

/**
 * Query selector that throws if element not found
 */
export function qsRequired<T extends Element = Element>(selector: string): T {
  const element = qs<T>(selector);
  if (!element) throw new Error(`Required element not found: ${selector}`);
  return element;
}
