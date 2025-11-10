/**
 * Water Manager
 *
 * Main lifecycle manager for water simulation and rendering
 * Integrates with the runtime testing system
 */

import type {
  WaterConfig,
  WaterState,
  WaterManagerSnapshot,
  ParticleBuffer,
  GridBuffer,
  TestHarnessConfig,
} from './types.js';
import { WaterTestHarness } from './testing/WaterTestHarness.js';
import { LayerTimingTracker } from './testing/profilers/gpu-timing.js';
import { MemoryProfiler } from './testing/profilers/memory.js';

export class WaterManager {
  private device: GPUDevice;
  private config: WaterConfig;
  private state: WaterState = 'uninitialized';
  private frameCount = 0;

  // GPU resources
  private particleBuffer?: ParticleBuffer;
  private gridBuffer?: GridBuffer;

  // Testing infrastructure
  private testHarness?: WaterTestHarness;
  private timingTracker?: LayerTimingTracker;
  private memoryProfiler?: MemoryProfiler;

  // Performance metrics
  private lastSimulationTime = 0;
  private lastRenderTime = 0;

  constructor(device: GPUDevice, config: WaterConfig, testConfig?: TestHarnessConfig) {
    this.device = device;
    this.config = config;

    // Initialize testing if enabled
    if (testConfig && testConfig.enabled) {
      this.testHarness = new WaterTestHarness(device, testConfig);
      this.timingTracker = new LayerTimingTracker(device);
      this.memoryProfiler = new MemoryProfiler();
    }
  }

  /**
   * Initialize water simulation
   */
  async initialize(): Promise<void> {
    this.state = 'initializing';

    try {
      // TODO: Initialize particle buffers
      // TODO: Initialize grid buffers (if MLS-MPM)
      // TODO: Initialize render targets
      // TODO: Compile shaders

      // Run initialization tests
      if (this.testHarness) {
        await this.testHarness.testAllLayers();
      }

      this.state = 'ready';
    } catch (err) {
      this.state = 'error';
      throw err;
    }
  }

  /**
   * Run one simulation step
   */
  simulate(deltaTime: number): void {
    if (this.state !== 'ready' && this.state !== 'simulating') {
      console.warn('[water] Cannot simulate, state:', this.state);
      return;
    }

    this.state = 'simulating';

    const startTime = performance.now();

    // TODO: Run simulation based on config.method
    // - If MLS-MPM: P2G → Grid Update → G2P
    // - If SPH: Neighbor Search → Density → Pressure → Forces → Integration

    this.lastSimulationTime = performance.now() - startTime;

    this.state = 'ready';
  }

  /**
   * Render water
   */
  render(encoder: GPUCommandEncoder, renderTarget: GPUTexture): void {
    if (this.state !== 'ready') {
      return;
    }

    const startTime = performance.now();

    // TODO: Render pipeline
    // 1. Particle spray (depth buffer)
    // 2. Depth smoothing (bilateral filter)
    // 3. Normal reconstruction
    // 4. Lighting and compositing

    this.lastRenderTime = performance.now() - startTime;

    // Run frame tests
    if (this.testHarness) {
      this.testHarness.onFrame();
    }

    this.frameCount++;
  }

  /**
   * Get debug snapshot
   */
  getSnapshot(): WaterManagerSnapshot {
    return {
      state: this.state,
      config: this.config,
      frameCount: this.frameCount,
      particleCount: this.config.particleCount,
      lastSimulationTime: this.lastSimulationTime,
      lastRenderTime: this.lastRenderTime,
      testResults: this.testHarness ? this.testHarness.getSnapshot().testResults : undefined,
      performanceReports: this.testHarness ? this.testHarness.getSnapshot().perfReports : undefined,
    };
  }

  /**
   * Cleanup resources
   */
  destroy(): void {
    this.testHarness?.destroy();
    this.timingTracker?.destroy();

    // TODO: Destroy GPU buffers and textures
  }
}
