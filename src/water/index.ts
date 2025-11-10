/**
 * Water simulation and rendering module
 *
 * Implements matsuoka601's algorithms:
 * - MLS-MPM (Moving Least Squares Material Point Method)
 * - SPH (Smoothed Particle Hydrodynamics)
 * - Screen-space fluid rendering
 *
 * With comprehensive runtime testing for every pipeline layer
 */

export { WaterManager } from './WaterManager.js';

export * from './types.js';
export * from './testing/index.js';
