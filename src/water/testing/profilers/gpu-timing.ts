/**
 * GPU timing profiler
 *
 * Measures GPU execution time using timestamp queries
 */

import type { PerformanceReport } from '../../types.js';

export class GPUTimingProfiler {
  private device: GPUDevice;
  private querySet?: GPUQuerySet;
  private resolveBuffer?: GPUBuffer;
  private readBuffer?: GPUBuffer;
  private queryCapacity: number;
  private queryIndex = 0;
  private supportsTimestamps: boolean;

  constructor(device: GPUDevice, capacity = 64) {
    this.device = device;
    this.queryCapacity = capacity;
    this.supportsTimestamps = device.features.has('timestamp-query');

    if (this.supportsTimestamps) {
      this.initializeTimestamps();
    }
  }

  private initializeTimestamps() {
    this.querySet = this.device.createQuerySet({
      type: 'timestamp',
      count: this.queryCapacity,
      label: 'gpu-timing-queries',
    });

    this.resolveBuffer = this.device.createBuffer({
      size: this.queryCapacity * 8, // 8 bytes per timestamp
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      label: 'gpu-timing-resolve',
    });

    this.readBuffer = this.device.createBuffer({
      size: this.queryCapacity * 8,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      label: 'gpu-timing-read',
    });
  }

  /**
   * Begin timing a GPU operation
   * Returns the query index for end() call
   */
  begin(encoder: GPUCommandEncoder, label: string): number | null {
    if (!this.supportsTimestamps || !this.querySet) {
      return null;
    }

    const queryIndex = this.queryIndex;
    this.queryIndex += 2; // Reserve pair of indices (begin, end)

    if (queryIndex >= this.queryCapacity) {
      console.warn('[gpu-timing] Query capacity exceeded, skipping measurement');
      return null;
    }

    encoder.writeTimestamp(this.querySet, queryIndex);

    return queryIndex;
  }

  /**
   * End timing a GPU operation
   */
  end(encoder: GPUCommandEncoder, queryIndex: number | null) {
    if (!this.supportsTimestamps || !this.querySet || queryIndex === null) {
      return;
    }

    encoder.writeTimestamp(this.querySet, queryIndex + 1);
  }

  /**
   * Read all timestamp results
   * Returns map of query indices to durations in milliseconds
   */
  async readTimestamps(): Promise<Map<number, number>> {
    if (!this.supportsTimestamps || !this.querySet || !this.resolveBuffer || !this.readBuffer) {
      return new Map();
    }

    const encoder = this.device.createCommandEncoder({ label: 'resolve-timestamps' });

    // Resolve queries to buffer
    encoder.resolveQuerySet(this.querySet, 0, this.queryIndex, this.resolveBuffer, 0);

    // Copy to readable buffer
    encoder.copyBufferToBuffer(this.resolveBuffer, 0, this.readBuffer, 0, this.queryIndex * 8);

    this.device.queue.submit([encoder.finish()]);

    // Read buffer
    await this.readBuffer.mapAsync(GPUMapMode.READ);
    const arrayBuffer = this.readBuffer.getMappedRange();
    const timestamps = new BigInt64Array(arrayBuffer.slice(0));
    this.readBuffer.unmap();

    // Calculate durations
    const durations = new Map<number, number>();

    for (let i = 0; i < this.queryIndex; i += 2) {
      const begin = timestamps[i];
      const end = timestamps[i + 1];
      const durationNs = Number(end - begin);
      const durationMs = durationNs / 1_000_000;

      durations.set(i, durationMs);
    }

    // Reset for next frame
    this.queryIndex = 0;

    return durations;
  }

  /**
   * Convenience wrapper for timing a render pass
   */
  timeRenderPass<T>(
    encoder: GPUCommandEncoder,
    label: string,
    passDescriptor: GPURenderPassDescriptor,
    callback: (pass: GPURenderPassEncoder) => T
  ): { queryIndex: number | null; result: T } {
    const queryIndex = this.begin(encoder, label);

    const pass = encoder.beginRenderPass(passDescriptor);
    const result = callback(pass);
    pass.end();

    this.end(encoder, queryIndex);

    return { queryIndex, result };
  }

  /**
   * Convenience wrapper for timing a compute pass
   */
  timeComputePass<T>(
    encoder: GPUCommandEncoder,
    label: string,
    callback: (pass: GPUComputePassEncoder) => T
  ): { queryIndex: number | null; result: T } {
    const queryIndex = this.begin(encoder, label);

    const pass = encoder.beginComputePass({ label });
    const result = callback(pass);
    pass.end();

    this.end(encoder, queryIndex);

    return { queryIndex, result };
  }

  /**
   * Get human-readable report
   */
  formatReport(durations: Map<number, number>, labels: Map<number, string>): string {
    const lines: string[] = ['GPU Timing Report', '─'.repeat(50)];

    for (const [queryIndex, duration] of durations.entries()) {
      const label = labels.get(queryIndex) || `Query ${queryIndex}`;
      lines.push(`${label.padEnd(30)} ${duration.toFixed(3)} ms`);
    }

    const total = Array.from(durations.values()).reduce((a, b) => a + b, 0);
    lines.push('─'.repeat(50));
    lines.push(`${'Total'.padEnd(30)} ${total.toFixed(3)} ms`);

    return lines.join('\n');
  }

  destroy() {
    this.querySet?.destroy();
    this.resolveBuffer?.destroy();
    this.readBuffer?.destroy();
  }
}

/**
 * Layered timing tracker
 * Tracks timing for each water pipeline layer
 */
export class LayerTimingTracker {
  private profiler: GPUTimingProfiler;
  private layerQueries: Map<string, number | null> = new Map();
  private layerLabels: Map<number, string> = new Map();

  constructor(device: GPUDevice) {
    this.profiler = new GPUTimingProfiler(device);
  }

  beginLayer(encoder: GPUCommandEncoder, layerName: string) {
    const queryIndex = this.profiler.begin(encoder, layerName);
    this.layerQueries.set(layerName, queryIndex);
    if (queryIndex !== null) {
      this.layerLabels.set(queryIndex, layerName);
    }
  }

  endLayer(encoder: GPUCommandEncoder, layerName: string) {
    const queryIndex = this.layerQueries.get(layerName);
    if (queryIndex !== null && queryIndex !== undefined) {
      this.profiler.end(encoder, queryIndex);
    }
  }

  async getReport(): Promise<Map<string, number>> {
    const durations = await this.profiler.readTimestamps();
    const report = new Map<string, number>();

    for (const [layerName, queryIndex] of this.layerQueries.entries()) {
      if (queryIndex !== null) {
        const duration = durations.get(queryIndex);
        if (duration !== undefined) {
          report.set(layerName, duration);
        }
      }
    }

    this.layerQueries.clear();
    return report;
  }

  printReport(report: Map<string, number>) {
    console.log('\n[GPU Timing] Layer Performance:');
    console.log('─'.repeat(60));

    let total = 0;
    for (const [layer, time] of report.entries()) {
      console.log(`  ${layer.padEnd(30)} ${time.toFixed(3).padStart(8)} ms`);
      total += time;
    }

    console.log('─'.repeat(60));
    console.log(`  ${'Total'.padEnd(30)} ${total.toFixed(3).padStart(8)} ms`);
    console.log('');
  }

  destroy() {
    this.profiler.destroy();
  }
}

/**
 * CPU timing utility (for comparison)
 */
export class CPUTimer {
  private startTime: number = 0;
  private measurements: Map<string, number[]> = new Map();

  start() {
    this.startTime = performance.now();
  }

  end(label: string) {
    const duration = performance.now() - this.startTime;

    if (!this.measurements.has(label)) {
      this.measurements.set(label, []);
    }

    this.measurements.get(label)!.push(duration);
  }

  getStatistics(label: string): { avg: number; min: number; max: number; count: number } | null {
    const times = this.measurements.get(label);
    if (!times || times.length === 0) return null;

    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const min = Math.min(...times);
    const max = Math.max(...times);

    return { avg, min, max, count: times.length };
  }

  reset() {
    this.measurements.clear();
  }

  printReport() {
    console.log('\n[CPU Timing] Performance Statistics:');
    console.log('─'.repeat(70));

    for (const [label, times] of this.measurements.entries()) {
      const stats = this.getStatistics(label);
      if (!stats) continue;

      console.log(
        `  ${label.padEnd(25)} Avg: ${stats.avg.toFixed(3)}ms  Min: ${stats.min.toFixed(3)}ms  Max: ${stats.max.toFixed(3)}ms  (n=${stats.count})`
      );
    }

    console.log('─'.repeat(70));
    console.log('');
  }
}

/**
 * Frame timing analyzer
 * Tracks frame time budget and identifies bottlenecks
 */
export interface FrameTimingBreakdown {
  neighborSearch: number;
  simulation: number;
  rendering: number;
  other: number;
  total: number;
  fps: number;
}

export class FrameTimingAnalyzer {
  private history: FrameTimingBreakdown[] = [];
  private maxHistory = 300; // 5 seconds at 60 FPS

  addFrame(breakdown: FrameTimingBreakdown) {
    this.history.push(breakdown);

    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
  }

  getAverageBreakdown(): FrameTimingBreakdown {
    if (this.history.length === 0) {
      return {
        neighborSearch: 0,
        simulation: 0,
        rendering: 0,
        other: 0,
        total: 0,
        fps: 0,
      };
    }

    const sum = this.history.reduce(
      (acc, frame) => ({
        neighborSearch: acc.neighborSearch + frame.neighborSearch,
        simulation: acc.simulation + frame.simulation,
        rendering: acc.rendering + frame.rendering,
        other: acc.other + frame.other,
        total: acc.total + frame.total,
        fps: acc.fps + frame.fps,
      }),
      { neighborSearch: 0, simulation: 0, rendering: 0, other: 0, total: 0, fps: 0 }
    );

    const count = this.history.length;

    return {
      neighborSearch: sum.neighborSearch / count,
      simulation: sum.simulation / count,
      rendering: sum.rendering / count,
      other: sum.other / count,
      total: sum.total / count,
      fps: sum.fps / count,
    };
  }

  identifyBottleneck(): string {
    const avg = this.getAverageBreakdown();

    const times = [
      { name: 'Neighbor Search', time: avg.neighborSearch },
      { name: 'Simulation', time: avg.simulation },
      { name: 'Rendering', time: avg.rendering },
      { name: 'Other', time: avg.other },
    ];

    times.sort((a, b) => b.time - a.time);

    return times[0].name;
  }

  printReport() {
    const avg = this.getAverageBreakdown();

    console.log('\n[Frame Timing] Average Breakdown (last ${this.history.length} frames):');
    console.log('─'.repeat(60));
    console.log(`  Neighbor Search:  ${avg.neighborSearch.toFixed(3).padStart(8)} ms  (${((avg.neighborSearch / avg.total) * 100).toFixed(1)}%)`);
    console.log(`  Simulation:       ${avg.simulation.toFixed(3).padStart(8)} ms  (${((avg.simulation / avg.total) * 100).toFixed(1)}%)`);
    console.log(`  Rendering:        ${avg.rendering.toFixed(3).padStart(8)} ms  (${((avg.rendering / avg.total) * 100).toFixed(1)}%)`);
    console.log(`  Other:            ${avg.other.toFixed(3).padStart(8)} ms  (${((avg.other / avg.total) * 100).toFixed(1)}%)`);
    console.log('─'.repeat(60));
    console.log(`  Total:            ${avg.total.toFixed(3).padStart(8)} ms`);
    console.log(`  Average FPS:      ${avg.fps.toFixed(1).padStart(8)}`);
    console.log(`  Bottleneck:       ${this.identifyBottleneck()}`);
    console.log('');
  }

  reset() {
    this.history = [];
  }
}
