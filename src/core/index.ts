/**
 * Core module exports
 *
 * Centralized exports for all core functionality.
 * This creates a clean public API surface.
 */

// Core engine
export { createEngine } from './engine.js';
export type { Engine } from './engine.js';

// Core types and contracts
export * from './types.js';

// Validation utilities
export * from './validators.js';

// GPU testing utilities
export { gpuConstantColorTest } from './gpu-test.js';

// Pipeline zoo tests
export * from './pipeline-zoo.js';
// New environment / GPU infrastructure modules
export * from '../env/EnvManager.ts';
export * from '../gpu/CanvasSurface.ts';
export * from '../gpu/TextureFactory.ts';
