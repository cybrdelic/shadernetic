/**
 * Core application types and interfaces
 *
 * These types represent the main API surface and should remain stable
 * as they form the contract between different modules.
 */

// Re-export core types for convenience
export type { Engine } from './core/engine.js';
export * from './core/types.js';
export type { PanelController } from './ui/panel.js';

/**
 * Common key-value type for configuration objects
 */
export type KV = Record<string, string | number | boolean>;

/**
 * Application bootstrap configuration
 */
export interface BootConfig {
  /** Target element selector for mounting the app */
  selector?: string;
  /** Enable debug mode with additional logging */
  debug?: boolean;
  /** WebGPU adapter options (optional) */
  adapterOptions?: Record<string, any>;
}

/**
 * Application instance returned by boot()
 */
export interface TesselarityApp {
  /** WebGPU engine instance */
  engine: import('./core/engine.js').Engine;
  /** UI panel controller */
  panel: import('./ui/panel.js').PanelController;
  /** HUD interface */
  hud: import('./ui/hud.js').HUD;
  /** Cleanup function */
  destroy(): void;
}
