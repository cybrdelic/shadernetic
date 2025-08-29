/* ============================================================================
   Tesselarity — Clean Architecture Bootstrap
   Entry point that wires together the core systems without coupling
   ============================================================================ */

import { createSurface } from './engine/surface';
import { ParamStore, DEFAULTS } from './params/store';
import { buildGraph } from './graph/builder';
import { createResourceManager } from './engine/resources';
import { Inspector } from './ui/inspector';
import { ParamPanel } from './ui/params';
import { createEngine } from './engine/core';

export async function boot(selector = "#app") {
  const host = document.querySelector(selector) as HTMLElement;
  if (!host) throw new Error(`No element found: ${selector}`);

  // 1) Surface (WebGPU + canvas)
  const surface = await createSurface(host);
  
  // 2) Resource Manager (buffers/textures/pipelines)
  const rm = createResourceManager(surface.device);
  
  // 3) Parameters (all knobs in one place)
  const params = new ParamStore(DEFAULTS);
  
  // 4) Engine (pass execution + validation)
  const engine = createEngine({ surface, rm, params });
  
  // 5) UI Components
  const inspector = new Inspector(engine);
  const paramPanel = new ParamPanel(params);
  
  // 6) Wire everything together
  params.onChange((path, value) => {
    // Rebuild graph when feature flags change
    if (path.startsWith('features.')) {
      engine.rebuildGraph();
    }
    // Update uniforms for live params
    engine.updateParam(path, value);
  });

  // 7) Hotkeys
  window.addEventListener('keydown', (e) => {
    if (e.key === '~' || e.key === '`') inspector.toggle();
    if (e.key === 'r' || e.key === 'R') engine.record(5);
    if (e.key === 'p' || e.key === 'P') engine.replay();
  });

  // 8) Start the loop
  engine.start();
  
  // Expose for dev console
  (window as any).__tesselarity = { engine, params, rm, inspector };
  
  return { engine, params, rm };
}

// Auto-boot if DOM ready
if (document.readyState !== 'loading') {
  const host = document.getElementById('app');
  if (host) boot('#app');
} else {
  document.addEventListener('DOMContentLoaded', () => {
    const host = document.getElementById('app');
    if (host) boot('#app');
  });
}
