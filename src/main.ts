/**
 * Main Tesselarity API entry point
 *
 * This module provides a clean, typed interface for initializing and using
 * the Tesselarity WebGPU engine with sensible defaults.
 */

import { boot } from './boot.ts';
import type { BootConfig, TesselarityApp } from './types.ts'; /**
 * Initialize Tesselarity with optional configuration
 *
 * @param config - Bootstrap configuration options
 * @returns Promise resolving to the initialized application instance
 *
 * @example
 * ```typescript
 * import { init } from './src/main.js';
 *
 * const app = await init({
 *   selector: '#my-canvas-container',
 *   debug: true
 * });
 *
 * // Use app.engine, app.panel, app.hud...
 * ```
 */
export async function init(config: BootConfig = {}): Promise<TesselarityApp> {
  const { selector = '#app', debug = false } = config;

  if (debug) {
    console.log('[Tesselarity] Initializing with config:', config);
  }

  // Boot the application using the existing boot function
  await boot(selector);

  // Extract the exposed instances from the global window object
  const globalApp = (window as any).__tesselarity;
  if (!globalApp) {
    throw new Error('Failed to initialize Tesselarity - boot process incomplete');
  }

  // Return a clean API interface
  return {
    engine: globalApp.engine,
    panel: globalApp.panel,
    hud: globalApp.hud,
    destroy() {
      // Clean shutdown
      globalApp.engine?.stop?.();
      // Remove UI elements
      document.querySelectorAll('.ui-corner').forEach((el) => el.remove());
      // Clean up global reference
      delete (window as any).__tesselarity;
      delete (window as any).__tesselarity_updateSize;
    },
  };
}

/**
 * Quick start with minimal configuration
 * Automatically mounts to #app element if present
 */
export async function quickStart(): Promise<TesselarityApp | null> {
  const appElement = document.getElementById('app');
  if (!appElement) {
    console.warn('[Tesselarity] No #app element found for quick start');
    return null;
  }

  return init({ selector: '#app' });
}

// Re-export important types for consumers
export type { Engine } from './core/engine.ts';
export type { BootConfig, TesselarityApp } from './types.ts';
export type { PanelController } from './ui/panel.ts';
