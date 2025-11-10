/**
 * Runtime testing system for water simulation pipeline
 *
 * Tests every layer independently and validates correctness,
 * performance, and visual quality.
 */

import type {
  TestResult,
  CheckResult,
  PerformanceReport,
  DiffResult,
  TestLayer,
  TestHarnessConfig,
  ParticleBuffer,
  GridBuffer,
} from '../types.js';

export class WaterTestHarness {
  private device: GPUDevice;
  private config: TestHarnessConfig;
  private testResults: Map<TestLayer, TestResult> = new Map();
  private perfReports: Map<TestLayer, PerformanceReport> = new Map();
  private frameCount = 0;

  // GPU resources for testing
  private readbackBuffers: Map<string, GPUBuffer> = new Map();
  private timestampQuerySet?: GPUQuerySet;
  private timestampBuffer?: GPUBuffer;
  private timestampReadBuffer?: GPUBuffer;

  constructor(device: GPUDevice, config: TestHarnessConfig) {
    this.device = device;
    this.config = config;
    this.initializeTestingResources();
  }

  private initializeTestingResources() {
    // Create timestamp query resources if supported
    if (this.device.features.has('timestamp-query')) {
      this.timestampQuerySet = this.device.createQuerySet({
        type: 'timestamp',
        count: 32, // support up to 16 begin/end pairs
        label: 'water-test-timestamps',
      });

      this.timestampBuffer = this.device.createBuffer({
        size: 32 * 8, // 32 timestamps × 8 bytes
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
        label: 'water-test-timestamp-buffer',
      });

      this.timestampReadBuffer = this.device.createBuffer({
        size: 32 * 8,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        label: 'water-test-timestamp-readback',
      });
    }
  }

  // ========================================================================
  // Public Testing API
  // ========================================================================

  /**
   * Test all enabled layers according to configuration
   */
  async testAllLayers(): Promise<Map<TestLayer, TestResult>> {
    console.log('[water-test] Running all layer tests...');
    const results = new Map<TestLayer, TestResult>();

    for (const layerConfig of this.config.layers) {
      if (!layerConfig.enabled || !layerConfig.runOnInit) continue;

      try {
        const result = await this.testLayer(layerConfig.layer);
        results.set(layerConfig.layer, result);

        if (this.config.reportCallback) {
          this.config.reportCallback(result);
        }
      } catch (err) {
        const error = err as Error;
        results.set(layerConfig.layer, {
          passed: false,
          duration: 0,
          checks: [],
          errors: [error.message],
          warnings: [],
          timestamp: Date.now(),
        });
      }
    }

    this.testResults = results;
    return results;
  }

  /**
   * Test a specific layer
   */
  async testLayer(layer: TestLayer): Promise<TestResult> {
    const startTime = performance.now();
    console.log(`[water-test] Testing layer: ${layer}`);

    let result: TestResult;

    switch (layer) {
      case TestLayer.INITIALIZATION:
        result = await this.testInitialization();
        break;
      case TestLayer.NEIGHBOR_SEARCH:
        result = await this.testNeighborSearch();
        break;
      case TestLayer.MLS_MPM_P2G:
        result = await this.testMLSMPM_P2G();
        break;
      case TestLayer.MLS_MPM_GRID_UPDATE:
        result = await this.testMLSMPM_GridUpdate();
        break;
      case TestLayer.MLS_MPM_G2P:
        result = await this.testMLSMPM_G2P();
        break;
      case TestLayer.SPH_DENSITY:
        result = await this.testSPH_Density();
        break;
      case TestLayer.SPH_PRESSURE:
        result = await this.testSPH_Pressure();
        break;
      case TestLayer.SPH_FORCES:
        result = await this.testSPH_Forces();
        break;
      case TestLayer.SPH_INTEGRATION:
        result = await this.testSPH_Integration();
        break;
      case TestLayer.RENDER_PARTICLE_SPRAY:
        result = await this.testRenderParticleSpray();
        break;
      case TestLayer.RENDER_DEPTH_SMOOTH:
        result = await this.testRenderDepthSmooth();
        break;
      case TestLayer.RENDER_NORMAL_RECON:
        result = await this.testRenderNormalRecon();
        break;
      case TestLayer.RENDER_LIGHTING:
        result = await this.testRenderLighting();
        break;
      case TestLayer.FULL_PIPELINE:
        result = await this.testFullPipeline();
        break;
      default:
        throw new Error(`Unknown test layer: ${layer}`);
    }

    result.duration = performance.now() - startTime;
    result.timestamp = Date.now();

    return result;
  }

  /**
   * Profile performance of a specific layer
   */
  async profileLayer(layer: TestLayer, particleCount: number): Promise<PerformanceReport> {
    const cpuStart = performance.now();

    // GPU timing will be implemented by the actual layer tests
    // For now, return placeholder
    const cpuTime = performance.now() - cpuStart;

    const report: PerformanceReport = {
      layerName: layer,
      gpuTime: 0, // will be filled by timestamp queries
      cpuTime,
      memoryUsed: 0, // will be calculated based on buffers
      particleCount,
      throughput: particleCount / cpuTime,
      timestamp: Date.now(),
    };

    this.perfReports.set(layer, report);

    if (this.config.reportCallback) {
      this.config.reportCallback(report);
    }

    return report;
  }

  /**
   * Called every frame to run continuous tests
   */
  onFrame() {
    this.frameCount++;

    for (const layerConfig of this.config.layers) {
      if (!layerConfig.enabled || !layerConfig.runOnFrame) continue;

      const interval = layerConfig.frameInterval ?? 1;
      if (this.frameCount % interval !== 0) continue;

      // Run test asynchronously (don't block frame)
      this.testLayer(layerConfig.layer).then((result) => {
        this.testResults.set(layerConfig.layer, result);

        // Check performance threshold
        if (layerConfig.performanceThreshold && result.duration > layerConfig.performanceThreshold) {
          console.warn(
            `[water-test] Layer ${layerConfig.layer} exceeded threshold: ${result.duration.toFixed(2)}ms > ${layerConfig.performanceThreshold}ms`
          );
        }

        if (this.config.reportCallback) {
          this.config.reportCallback(result);
        }
      });
    }
  }

  // ========================================================================
  // Layer Tests Implementation
  // ========================================================================

  private async testInitialization(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // This will be implemented by WaterManager
    // For now, return placeholder
    checks.push({
      name: 'Device available',
      passed: !!this.device,
      expected: true,
      actual: !!this.device,
    });

    return {
      passed: checks.every((c) => c.passed),
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testNeighborSearch(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // Test neighbor search correctness
    // This requires:
    // 1. Create known particle configuration
    // 2. Run neighbor search
    // 3. Read back results
    // 4. Compare with brute force reference

    checks.push({
      name: 'Neighbor search implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
      message: 'Not yet implemented - requires WaterManager integration',
    });

    warnings.push('Neighbor search test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testMLSMPM_P2G(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // Test Particle-to-Grid transfer
    // Key checks:
    // - Mass conservation
    // - Momentum conservation
    // - Proper atomicAdd behavior

    checks.push({
      name: 'MLS-MPM P2G implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
      message: 'Not yet implemented - requires simulation module',
    });

    warnings.push('MLS-MPM P2G test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testMLSMPM_GridUpdate(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // Test grid velocity update
    // Key checks:
    // - Velocity = momentum / mass
    // - Gravity application
    // - Boundary conditions

    checks.push({
      name: 'MLS-MPM Grid Update implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('MLS-MPM Grid Update test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testMLSMPM_G2P(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // Test Grid-to-Particle transfer
    // Key checks:
    // - Position update
    // - Velocity interpolation
    // - Deformation gradient update

    checks.push({
      name: 'MLS-MPM G2P implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('MLS-MPM G2P test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testSPH_Density(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // Test SPH density calculation
    // Key checks:
    // - Density smoothness (no spikes)
    // - Density bounds (positive, reasonable range)
    // - Kernel normalization

    checks.push({
      name: 'SPH Density implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('SPH Density test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testSPH_Pressure(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // Test SPH pressure calculation
    // Key checks:
    // - Equation of state correctness
    // - Pressure bounds

    checks.push({
      name: 'SPH Pressure implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('SPH Pressure test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testSPH_Forces(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    checks.push({
      name: 'SPH Forces implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('SPH Forces test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testSPH_Integration(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    checks.push({
      name: 'SPH Integration implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('SPH Integration test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testRenderParticleSpray(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    checks.push({
      name: 'Particle Spray implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('Particle Spray test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testRenderDepthSmooth(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    checks.push({
      name: 'Depth Smoothing implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('Depth Smoothing test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testRenderNormalRecon(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    checks.push({
      name: 'Normal Reconstruction implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('Normal Reconstruction test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testRenderLighting(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    checks.push({
      name: 'Lighting implementation',
      passed: false,
      expected: 'implemented',
      actual: 'pending',
    });

    warnings.push('Lighting test not yet implemented');

    return {
      passed: false,
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  private async testFullPipeline(): Promise<TestResult> {
    const checks: CheckResult[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    // Run all layer tests in sequence
    const layers = [
      TestLayer.INITIALIZATION,
      TestLayer.NEIGHBOR_SEARCH,
      TestLayer.SPH_DENSITY,
      TestLayer.SPH_PRESSURE,
      TestLayer.SPH_FORCES,
      TestLayer.SPH_INTEGRATION,
      TestLayer.RENDER_PARTICLE_SPRAY,
      TestLayer.RENDER_DEPTH_SMOOTH,
      TestLayer.RENDER_NORMAL_RECON,
      TestLayer.RENDER_LIGHTING,
    ];

    for (const layer of layers) {
      const result = await this.testLayer(layer);
      checks.push({
        name: `Layer: ${layer}`,
        passed: result.passed,
        expected: 'passed',
        actual: result.passed ? 'passed' : 'failed',
      });

      if (!result.passed) {
        errors.push(...result.errors);
      }
      warnings.push(...result.warnings);
    }

    return {
      passed: checks.every((c) => c.passed),
      duration: 0,
      checks,
      errors,
      warnings,
      timestamp: Date.now(),
    };
  }

  // ========================================================================
  // Visual Regression Testing
  // ========================================================================

  /**
   * Capture current frame as ImageData
   */
  captureFrame(canvas: HTMLCanvasElement): ImageData {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cannot get 2D context from canvas');

    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  /**
   * Compare two frames and return diff result
   */
  compareFrames(a: ImageData, b: ImageData, threshold = 5): DiffResult {
    if (a.width !== b.width || a.height !== b.height) {
      throw new Error('Image dimensions do not match');
    }

    let pixelDiff = 0;
    let maxDelta = 0;
    let sumDelta = 0;
    const pixelCount = a.width * a.height;

    for (let i = 0; i < a.data.length; i += 4) {
      // Compare RGB (ignore alpha)
      const deltaR = Math.abs(a.data[i] - b.data[i]);
      const deltaG = Math.abs(a.data[i + 1] - b.data[i + 1]);
      const deltaB = Math.abs(a.data[i + 2] - b.data[i + 2]);

      const maxChannelDelta = Math.max(deltaR, deltaG, deltaB);
      const avgChannelDelta = (deltaR + deltaG + deltaB) / 3;

      if (maxChannelDelta > threshold) {
        pixelDiff++;
      }

      maxDelta = Math.max(maxDelta, maxChannelDelta);
      sumDelta += avgChannelDelta;
    }

    const avgDelta = sumDelta / pixelCount;

    // Calculate PSNR (Peak Signal-to-Noise Ratio)
    const mse = sumDelta / pixelCount;
    const psnr = mse === 0 ? Infinity : 20 * Math.log10(255 / Math.sqrt(mse));

    return {
      pixelDiff,
      maxDelta,
      avgDelta,
      psnr,
      passed: pixelDiff < pixelCount * 0.01, // Allow 1% pixel difference
    };
  }

  // ========================================================================
  // Utilities
  // ========================================================================

  /**
   * Read GPU buffer data to CPU
   */
  async readBuffer(buffer: GPUBuffer): Promise<Float32Array> {
    const size = buffer.size;
    const readBuffer = this.device.createBuffer({
      size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      label: 'test-readback',
    });

    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(buffer, 0, readBuffer, 0, size);
    this.device.queue.submit([encoder.finish()]);

    await readBuffer.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(readBuffer.getMappedRange().slice(0));
    readBuffer.unmap();
    readBuffer.destroy();

    return data;
  }

  /**
   * Get test results snapshot
   */
  getSnapshot() {
    return {
      testResults: Object.fromEntries(this.testResults),
      perfReports: Object.fromEntries(this.perfReports),
      frameCount: this.frameCount,
    };
  }

  /**
   * Cleanup GPU resources
   */
  destroy() {
    this.timestampQuerySet?.destroy();
    this.timestampBuffer?.destroy();
    this.timestampReadBuffer?.destroy();

    for (const buffer of this.readbackBuffers.values()) {
      buffer.destroy();
    }
  }
}
