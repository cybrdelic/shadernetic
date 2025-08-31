/**
 * Bootstrap orchestrator for Tesselarity
 *
 * Coordinates initialization of core engine, UI panels, and HUD.
 * Provides fallback handling for environments without WebGPU support.
 */
import { createEngine } from './core/engine.ts';
import { createHUD } from './ui/hud.ts';
import { initPanel } from './ui/panel.ts';
import { injectUIStyle } from './ui/style.ts';
import { el } from './util/dom.ts';
import { diagnoseWebGPU } from './util/webgpu-diagnostics.ts';

/**
 * Initialize and mount the Tesselarity application
 *
 * @param selector - CSS selector for the host element (default: "#app")
 * @throws Error if host element not found
 */
export async function boot(selector = '#app'): Promise<void> {
  const host = document.querySelector(selector) as HTMLElement;
  if (!host) throw new Error(`Host element not found: ${selector}`);

  // Apply panel mode styling immediately to prevent flash
  document.body.classList.add('panel-mode');

  // Create canvas element
  const canvas = el('canvas', { id: 'gpu-canvas' }) as HTMLCanvasElement;
  host.append(canvas);

  try {
    // Inject UI styles
    injectUIStyle();

    // Diagnose WebGPU environment first
    const diagnosis = await diagnoseWebGPU();
    console.log('[boot] WebGPU diagnosis:', diagnosis);

    // Initialize WebGPU engine with fallback
    let engine: any;
    try {
      console.log('[boot] Attempting to create WebGPU engine...');
      console.log('[boot] Canvas element:', canvas);
      console.log('[boot] Canvas parent:', canvas.parentElement);
      console.log('[boot] Canvas dimensions:', canvas.width, 'x', canvas.height);

      // Add debugging to window object
      (window as any).__debug_engine_creation = 'STARTING';

      engine = await createEngine(canvas);

      (window as any).__debug_engine_creation = 'SUCCESS';
      console.log('[boot] ✅ WebGPU engine created successfully');
    } catch (e) {
      (window as any).__debug_engine_creation = 'FAILED';
      (window as any).__debug_engine_error = e;
      console.warn('[boot] ❌ WebGPU init failed, using stub engine:', e);
      console.warn('[boot] Error details:', e instanceof Error ? e.message : String(e));
      console.warn('[boot] Error stack:', e instanceof Error ? e.stack : 'No stack');
      engine = createStubEngine(canvas);
    } // Initialize UI components
    const panel = initPanel({ canvas });
    const hud = createHUD(engine, panel);

    // Log engine status and diagnosis after HUD is created
    const log = (window as any).__tesselarity_log || console.log;
    log('[boot] Engine type: ' + (engine.device ? 'WebGPU' : 'Stub'));
    log('[boot] Device: ' + (engine.device ? 'Available' : 'NULL'));
    log('[boot] Browser: ' + diagnosis.envInfo.userAgent);
    log('[boot] WebGPU API: ' + (diagnosis.webgpuSupported ? 'Available' : 'Missing'));
    log('[boot] Adapter: ' + (diagnosis.adapterAvailable ? 'Available' : 'Missing'));
    log('[boot] Device: ' + (diagnosis.deviceCreated ? 'Created' : 'Failed'));
    if (engine.device) {
      log(
        '[boot] Timestamp queries: ' +
          (engine.caps?.timestampSupported ? 'Supported' : 'Not supported')
      );
      log('[boot] Preferred format: ' + engine.caps?.preferredColorFormat);
    }
    if (diagnosis.error) {
      log('[boot] Error: ' + diagnosis.error);
    }

    // Start engine rendering
    engine.run?.();

    // Expose APIs for legacy compatibility and debugging
    (window as any).__tesselarity_updateSize = panel.updateSize;
    (window as any).__tesselarity = { engine, hud, panel };
  } catch (err: any) {
    displayBootError(err);
    console.error('[boot] Fatal error:', err);
  }
}

/**
 * Create a stub engine for environments without WebGPU support
 */
function createStubEngine(canvas: HTMLCanvasElement) {
  return {
    canvas,
    device: null,
    run() {
      /* no-op */
    },
    stop() {
      /* no-op */
    },
    drawOnce() {
      /* no-op */
    },
    record: async () => new Uint8Array(),
    replay: async () => {
      /* no-op */
    },
    debugSnapshot() {
      const now = performance.now();
      return {
        timeMs: now,
        fps: 0,
        passes: [
          {
            id: 'stub',
            kind: 'render',
            cpuMs: 0,
            gpuMs: undefined,
            reads: [],
            writes: ['swapchain'],
            targets: ['stub'],
            errors: [{ code: 'NO_GPU', message: 'Running in stub mode' }],
          },
        ],
        resources: [],
        errors: [],
      };
    },
  };
}

/**
 * Display boot error to user
 */
function displayBootError(err: Error) {
  const errorMsg = `Boot error: ${err?.message || err}`;
  const errorDiv = el(
    'div',
    {
      style: {
        position: 'fixed',
        top: '12px',
        left: '12px',
        background: '#2a1420',
        color: '#ffd6de',
        padding: '10px',
        borderRadius: '8px',
        border: '1px solid #5a2a3a',
        zIndex: 9999,
        maxWidth: '400px',
        fontSize: '14px',
        fontFamily: 'monospace',
      },
    },
    [errorMsg]
  );

  document.body.append(errorDiv);
}

/**
 * Auto-boot when DOM is ready
 */
function autoBootIfReady() {
  const host = document.getElementById('app');
  if (host) {
    boot('#app').catch((err) => {
      console.error('[auto-boot] Failed:', err);
    });
  }
}

// Initialize when DOM is ready
if (document.readyState !== 'loading') {
  autoBootIfReady();
} else {
  document.addEventListener('DOMContentLoaded', autoBootIfReady);
}
