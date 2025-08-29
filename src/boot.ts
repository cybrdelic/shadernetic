/* Bootstrap orchestrator (was monolithic). Now delegates to core & ui modules.
  Keep purely for wiring until a higher-level app layer exists. */
import { createEngine } from './core/engine.ts';
import { createHUD } from './ui/hud.ts';
import { initPanel } from './ui/panel.ts';
import { injectUIStyle } from './ui/style.ts';

/*------------------------------------------------------------------------------
  0) Shared Types & Constants (this “shape” is your frozen contract seed)
------------------------------------------------------------------------------*/
type KV = Record<string, string | number | boolean>; // local convenience

/*------------------------------------------------------------------------------
  1) Tiny DOM helpers
------------------------------------------------------------------------------*/
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, attrs: Record<string, any> = {}, kids: (Node | string)[] = []
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k in e) (e as any)[k] = v;
    else e.setAttribute(k, String(v));
  }
  for (const kid of kids) e.append(kid as any);
  return e;
}
const css = (s: string) => document.head.appendChild(el("style", {}, [s]));

// Inline legacy styles removed; using injected UI style sheet.

// Engine creation moved to core/engine.ts

// Validators imported

// GPU test imported

// (Inspector + legacy HUD removed – using createHUD from ui/hud.ts)

/*------------------------------------------------------------------------------
  8) Mount everything (canvas + engine + hud + inspector)
------------------------------------------------------------------------------*/
export async function boot(selector = "#app") {
  const host = document.querySelector(selector) as HTMLElement;
  if (!host) throw new Error("no host element");
  // Force panel mode class immediately so CSS gradient / pseudo loads before async work
  document.body.classList.add('panel-mode');
  const canvas = el("canvas", { id:"gpu-canvas" }) as HTMLCanvasElement;
  host.append(canvas);

  try {
  injectUIStyle();
  let engine: any;
  try {
    engine = await createEngine(canvas);
  } catch (e) {
    // Fallback stub engine for non-WebGPU (e.g., Playwright headless) so UI still mounts
    console.warn('[boot] WebGPU init failed, using stub engine:', e);
    const start = performance.now();
    engine = {
      canvas,
      device: null,
      run(){ /* no-op */ },
      stop(){},
      drawOnce(){},
      record: async ()=> new Uint8Array(),
      replay: async ()=>{},
      debugSnapshot(){
        const now = performance.now();
        return {
          timeMs: now,
            fps: 0,
            passes: [{ id:'stub', kind:'render', cpuMs:0, gpuMs:undefined, reads:[], writes:['swapchain'], targets:['stub'], errors:[{ code:'NO_GPU', message:'Running in stub mode'}] }],
            resources: [],
            errors: []
        };
      }
    };
  }
  const panel = initPanel({ canvas }); // sets panel mode + sizing
  const hud = createHUD(engine, panel);
  engine.run?.();
  // expose size method for legacy callers
  (window as any).__tesselarity_updateSize = panel.updateSize;

    // expose for dev console
  (window as any).__tesselarity = { engine, hud, panel };

  } catch (err:any) {
    const msg = `boot error: ${err?.message || err}`;
    document.body.append(el("div", { style:{position:"fixed",top:"12px",left:"12px",background:"#2a1420",color:"#ffd6de",padding:"10px",borderRadius:"8px",border:"1px solid #5a2a3a",zIndex:9999}}, [msg]));
    console.error(err);
  }
}

/*------------------------------------------------------------------------------
  9) Auto-boot if #app exists
------------------------------------------------------------------------------*/
if (document.readyState !== "loading") {
  const host = document.getElementById("app");
  if (host) boot("#app");
} else {
  document.addEventListener("DOMContentLoaded", () => {
    const host = document.getElementById("app");
    if (host) boot("#app");
  });
}
