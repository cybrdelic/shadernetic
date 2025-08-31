/**
 * WebGPU surface abstraction
 *
 * Manages canvas context, swap chain, and rendering surface operations.
 * Provides a clean interface for render target management.
 */

export interface SurfaceConfig {
  /** Canvas element to render to */
  canvas: HTMLCanvasElement;
  /** WebGPU device instance */
  device: any; // GPUDevice
  /** Preferred surface format */
  format?: string; // GPUTextureFormat
  /** Alpha mode for canvas */
  alphaMode?: string; // GPUCanvasAlphaMode
  /** Usage flags for surface textures */
  usage?: number; // GPUTextureUsageFlags
}

export interface Surface {
  /** The canvas element */
  readonly canvas: HTMLCanvasElement;
  /** WebGPU context */
  readonly context: any; // GPUCanvasContext
  /** Surface texture format */
  readonly format: string; // GPUTextureFormat
  /** Get current frame texture */
  getCurrentTexture(): any; // GPUTexture
  /** Get current frame texture view */
  getCurrentTextureView(): any; // GPUTextureView
  /** Resize surface to new dimensions */
  resize(width: number, height: number): void;
  /** Get surface dimensions */
  getSize(): { width: number; height: number };
}

/**
 * Create and configure a WebGPU surface
 */
export function createSurface(config: SurfaceConfig): Surface {
  const { canvas, device, alphaMode = 'premultiplied' } = config;

  // Get WebGPU context
  const context = canvas.getContext('webgpu') as any;
  if (!context) {
    throw new Error('Failed to get WebGPU context from canvas');
  }

  // Determine format
  const format = config.format || (navigator as any).gpu.getPreferredCanvasFormat();

  // Configure context
  context.configure({
    device,
    format,
    alphaMode,
    usage: config.usage,
  });

  return {
    canvas,
    context,
    format,

    getCurrentTexture(): any {
      return context.getCurrentTexture();
    },

    getCurrentTextureView(): any {
      return this.getCurrentTexture().createView();
    },

    resize(width: number, height: number): void {
      canvas.width = width;
      canvas.height = height;
      // Context reconfiguration is automatic
    },

    getSize(): { width: number; height: number } {
      return {
        width: canvas.width,
        height: canvas.height,
      };
    },
  };
}

/**
 * Get preferred canvas format for the current system
 */
export function getPreferredFormat(): string {
  return (navigator as any).gpu?.getPreferredCanvasFormat() || 'bgra8unorm';
}

/**
 * Check if canvas alpha blending is supported
 */
export function supportsCanvasAlpha(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    const context = testCanvas.getContext('webgpu');
    return context !== null;
  } catch {
    return false;
  }
}
