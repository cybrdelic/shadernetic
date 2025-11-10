/**
 * Memory profiler
 *
 * Tracks GPU buffer and texture memory usage
 */

export interface MemoryAllocation {
  id: string;
  type: 'buffer' | 'texture';
  size: number;
  usage: string;
  label: string;
  timestamp: number;
}

export interface MemorySnapshot {
  totalBuffers: number;
  totalTextures: number;
  totalMemory: number;
  bufferMemory: number;
  textureMemory: number;
  allocations: MemoryAllocation[];
  timestamp: number;
}

export class MemoryProfiler {
  private allocations: Map<string, MemoryAllocation> = new Map();
  private allocationHistory: MemorySnapshot[] = [];
  private maxHistory = 100;

  /**
   * Register a buffer allocation
   */
  registerBuffer(buffer: GPUBuffer, label: string, usage: GPUBufferUsageFlags) {
    const id = this.getResourceId(buffer);
    const allocation: MemoryAllocation = {
      id,
      type: 'buffer',
      size: buffer.size,
      usage: this.bufferUsageToString(usage),
      label: label || 'unnamed',
      timestamp: Date.now(),
    };

    this.allocations.set(id, allocation);
  }

  /**
   * Register a texture allocation
   */
  registerTexture(texture: GPUTexture, label: string, usage: GPUTextureUsageFlags) {
    const id = this.getResourceId(texture);
    const size = this.estimateTextureSize(texture);

    const allocation: MemoryAllocation = {
      id,
      type: 'texture',
      size,
      usage: this.textureUsageToString(usage),
      label: label || 'unnamed',
      timestamp: Date.now(),
    };

    this.allocations.set(id, allocation);
  }

  /**
   * Unregister a resource (when destroyed)
   */
  unregister(resource: GPUBuffer | GPUTexture) {
    const id = this.getResourceId(resource);
    this.allocations.delete(id);
  }

  /**
   * Take a snapshot of current memory usage
   */
  snapshot(): MemorySnapshot {
    let bufferMemory = 0;
    let textureMemory = 0;
    let bufferCount = 0;
    let textureCount = 0;

    for (const alloc of this.allocations.values()) {
      if (alloc.type === 'buffer') {
        bufferMemory += alloc.size;
        bufferCount++;
      } else {
        textureMemory += alloc.size;
        textureCount++;
      }
    }

    const snapshot: MemorySnapshot = {
      totalBuffers: bufferCount,
      totalTextures: textureCount,
      totalMemory: bufferMemory + textureMemory,
      bufferMemory,
      textureMemory,
      allocations: Array.from(this.allocations.values()),
      timestamp: Date.now(),
    };

    this.allocationHistory.push(snapshot);

    if (this.allocationHistory.length > this.maxHistory) {
      this.allocationHistory.shift();
    }

    return snapshot;
  }

  /**
   * Get memory usage by category
   */
  getUsageByCategory(): Map<string, number> {
    const categories = new Map<string, number>();

    for (const alloc of this.allocations.values()) {
      const category = alloc.usage;
      const current = categories.get(category) || 0;
      categories.set(category, current + alloc.size);
    }

    return categories;
  }

  /**
   * Get memory usage by label pattern
   */
  getUsageByPattern(pattern: RegExp): number {
    let total = 0;

    for (const alloc of this.allocations.values()) {
      if (pattern.test(alloc.label)) {
        total += alloc.size;
      }
    }

    return total;
  }

  /**
   * Detect memory leaks (allocations that grow unbounded)
   */
  detectLeaks(): { growing: boolean; rate: number; current: number } {
    if (this.allocationHistory.length < 10) {
      return { growing: false, rate: 0, current: 0 };
    }

    const recent = this.allocationHistory.slice(-10);
    const firstMemory = recent[0].totalMemory;
    const lastMemory = recent[recent.length - 1].totalMemory;
    const timeSpan = recent[recent.length - 1].timestamp - recent[0].timestamp;

    const rate = (lastMemory - firstMemory) / timeSpan; // bytes per ms
    const growing = rate > 1000; // Growing more than 1KB/ms

    return {
      growing,
      rate: rate * 1000, // bytes per second
      current: lastMemory,
    };
  }

  /**
   * Get largest allocations
   */
  getLargestAllocations(count = 10): MemoryAllocation[] {
    const sorted = Array.from(this.allocations.values()).sort((a, b) => b.size - a.size);
    return sorted.slice(0, count);
  }

  /**
   * Print memory report
   */
  printReport() {
    const snapshot = this.snapshot();

    console.log('\n[Memory] GPU Memory Usage:');
    console.log('─'.repeat(70));
    console.log(`  Total Memory:     ${this.formatBytes(snapshot.totalMemory)}`);
    console.log(`  Buffer Memory:    ${this.formatBytes(snapshot.bufferMemory)} (${snapshot.totalBuffers} buffers)`);
    console.log(`  Texture Memory:   ${this.formatBytes(snapshot.textureMemory)} (${snapshot.totalTextures} textures)`);
    console.log('');

    console.log('  Usage by Category:');
    const categories = this.getUsageByCategory();
    for (const [category, size] of categories.entries()) {
      const percent = ((size / snapshot.totalMemory) * 100).toFixed(1);
      console.log(`    ${category.padEnd(30)} ${this.formatBytes(size).padStart(12)} (${percent}%)`);
    }

    console.log('');
    console.log('  Largest Allocations:');
    const largest = this.getLargestAllocations(5);
    for (const alloc of largest) {
      console.log(
        `    ${alloc.label.padEnd(30)} ${this.formatBytes(alloc.size).padStart(12)} (${alloc.type})`
      );
    }

    const leak = this.detectLeaks();
    if (leak.growing) {
      console.log('');
      console.log(`  ⚠️  Memory Leak Detected: ${this.formatBytes(leak.rate)}/s`);
    }

    console.log('─'.repeat(70));
    console.log('');
  }

  /**
   * Get water simulation memory breakdown
   */
  getWaterMemoryBreakdown(particleCount: number): {
    particles: number;
    grid?: number;
    rendering: number;
    total: number;
  } {
    const particleMemory = this.getUsageByPattern(/particle/i);
    const gridMemory = this.getUsageByPattern(/grid/i);
    const renderMemory = this.getUsageByPattern(/render|depth|normal/i);

    return {
      particles: particleMemory,
      grid: gridMemory > 0 ? gridMemory : undefined,
      rendering: renderMemory,
      total: particleMemory + gridMemory + renderMemory,
    };
  }

  /**
   * Estimate bytes per particle
   */
  estimateBytesPerParticle(particleCount: number): number {
    const breakdown = this.getWaterMemoryBreakdown(particleCount);
    return breakdown.particles / particleCount;
  }

  // ========================================================================
  // Utilities
  // ========================================================================

  private getResourceId(resource: GPUBuffer | GPUTexture): string {
    // Use object reference as unique ID
    return (resource as any).__id || (((resource as any).__id = Math.random().toString(36)), (resource as any).__id);
  }

  private bufferUsageToString(usage: GPUBufferUsageFlags): string {
    const flags: string[] = [];

    if (usage & GPUBufferUsage.MAP_READ) flags.push('MAP_READ');
    if (usage & GPUBufferUsage.MAP_WRITE) flags.push('MAP_WRITE');
    if (usage & GPUBufferUsage.COPY_SRC) flags.push('COPY_SRC');
    if (usage & GPUBufferUsage.COPY_DST) flags.push('COPY_DST');
    if (usage & GPUBufferUsage.INDEX) flags.push('INDEX');
    if (usage & GPUBufferUsage.VERTEX) flags.push('VERTEX');
    if (usage & GPUBufferUsage.UNIFORM) flags.push('UNIFORM');
    if (usage & GPUBufferUsage.STORAGE) flags.push('STORAGE');
    if (usage & GPUBufferUsage.INDIRECT) flags.push('INDIRECT');
    if (usage & GPUBufferUsage.QUERY_RESOLVE) flags.push('QUERY_RESOLVE');

    return flags.join(' | ') || 'NONE';
  }

  private textureUsageToString(usage: GPUTextureUsageFlags): string {
    const flags: string[] = [];

    if (usage & GPUTextureUsage.COPY_SRC) flags.push('COPY_SRC');
    if (usage & GPUTextureUsage.COPY_DST) flags.push('COPY_DST');
    if (usage & GPUTextureUsage.TEXTURE_BINDING) flags.push('TEXTURE_BINDING');
    if (usage & GPUTextureUsage.STORAGE_BINDING) flags.push('STORAGE_BINDING');
    if (usage & GPUTextureUsage.RENDER_ATTACHMENT) flags.push('RENDER_ATTACHMENT');

    return flags.join(' | ') || 'NONE';
  }

  private estimateTextureSize(texture: GPUTexture): number {
    const { width, height, depthOrArrayLayers } = texture;
    const bytesPerPixel = this.formatBytesPerPixel(texture.format);
    const mipLevels = texture.mipLevelCount;

    let totalSize = 0;

    for (let mip = 0; mip < mipLevels; mip++) {
      const mipWidth = Math.max(1, width >> mip);
      const mipHeight = Math.max(1, height >> mip);
      const mipSize = mipWidth * mipHeight * depthOrArrayLayers * bytesPerPixel;
      totalSize += mipSize;
    }

    return totalSize;
  }

  private formatBytesPerPixel(format: GPUTextureFormat): number {
    // Simplified - doesn't cover all formats
    const bytesPerPixel: Record<string, number> = {
      'r8unorm': 1,
      'r8snorm': 1,
      'r8uint': 1,
      'r8sint': 1,
      'r16uint': 2,
      'r16sint': 2,
      'r16float': 2,
      'rg8unorm': 2,
      'rg8snorm': 2,
      'rg8uint': 2,
      'rg8sint': 2,
      'r32uint': 4,
      'r32sint': 4,
      'r32float': 4,
      'rg16uint': 4,
      'rg16sint': 4,
      'rg16float': 4,
      'rgba8unorm': 4,
      'rgba8unorm-srgb': 4,
      'rgba8snorm': 4,
      'rgba8uint': 4,
      'rgba8sint': 4,
      'bgra8unorm': 4,
      'bgra8unorm-srgb': 4,
      'rg32uint': 8,
      'rg32sint': 8,
      'rg32float': 8,
      'rgba16uint': 8,
      'rgba16sint': 8,
      'rgba16float': 8,
      'rgba32uint': 16,
      'rgba32sint': 16,
      'rgba32float': 16,
      'depth16unorm': 2,
      'depth24plus': 4,
      'depth24plus-stencil8': 4,
      'depth32float': 4,
      'depth32float-stencil8': 8,
      'bc1-rgba-unorm': 0.5, // Compressed
      'bc1-rgba-unorm-srgb': 0.5,
      'bc4-r-unorm': 0.5,
      'bc4-r-snorm': 0.5,
      'bc2-rgba-unorm': 1,
      'bc2-rgba-unorm-srgb': 1,
      'bc3-rgba-unorm': 1,
      'bc3-rgba-unorm-srgb': 1,
      'bc5-rg-unorm': 1,
      'bc5-rg-snorm': 1,
      'bc6h-rgb-ufloat': 1,
      'bc6h-rgb-float': 1,
      'bc7-rgba-unorm': 1,
      'bc7-rgba-unorm-srgb': 1,
    };

    return bytesPerPixel[format] || 4; // Default to 4 bytes
  }

  private formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  reset() {
    this.allocations.clear();
    this.allocationHistory = [];
  }
}

/**
 * Wrap GPU resource creation to automatically track memory
 */
export function createTrackedBuffer(
  device: GPUDevice,
  profiler: MemoryProfiler,
  descriptor: GPUBufferDescriptor
): GPUBuffer {
  const buffer = device.createBuffer(descriptor);
  profiler.registerBuffer(buffer, descriptor.label || 'unnamed', descriptor.usage);
  return buffer;
}

export function createTrackedTexture(
  device: GPUDevice,
  profiler: MemoryProfiler,
  descriptor: GPUTextureDescriptor
): GPUTexture {
  const texture = device.createTexture(descriptor);
  profiler.registerTexture(texture, descriptor.label || 'unnamed', descriptor.usage);
  return texture;
}
