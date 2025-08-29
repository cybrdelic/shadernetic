// Centralized panel/full mode management to avoid duplication across boot & HUD
// Responsible for: wrapping canvas, sizing, mode toggling, persistence (optional)

export type PanelController = {
  mode: 'panel' | 'full';
  toggle(): void;
  set(mode: 'panel' | 'full'): void;
  updateSize(): void;
  shell(): HTMLElement | null;
};

interface PanelOpts {
  canvas: HTMLCanvasElement;
  persist?: boolean; // future use
}

export function initPanel(opts: PanelOpts): PanelController {
  const { canvas } = opts;
  const root = document.body;
  let current: 'panel' | 'full' = root.classList.contains('panel-mode') ? 'panel' : 'panel'; // default panel
  root.classList.add('panel-mode');

  // Create / get shell
  let _shell = document.querySelector('.sim-shell') as HTMLElement | null;
  if (!_shell) {
    _shell = document.createElement('div');
    _shell.className = 'sim-shell';
    canvas.parentElement?.appendChild(_shell);
  }
  if (!_shell.contains(canvas)) _shell.appendChild(canvas);

  function applyMode() {
    if (current === 'panel') {
      root.classList.add('panel-mode');
      // ensure shell contains canvas
      if (!_shell) {
        _shell = document.createElement('div');
        _shell.className = 'sim-shell';
        canvas.parentElement?.appendChild(_shell);
      }
      if (!_shell.contains(canvas)) _shell.appendChild(canvas);
    } else {
      root.classList.remove('panel-mode');
      if (canvas.parentElement !== root) root.appendChild(canvas);
    }
    updateSize();
  }

  function updateSize() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    let targetW: number;
    let targetH: number;
    if (current === 'panel') {
      const shell = _shell!;
      targetW = shell.clientWidth * dpr;
      targetH = shell.clientHeight * dpr;
    } else {
      targetW = window.innerWidth * dpr;
      targetH = window.innerHeight * dpr;
    }
    const w = Math.max(1, Math.floor(targetW));
    const h = Math.max(1, Math.floor(targetH));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
    }
  }

  function set(mode: 'panel' | 'full') {
    if (mode === current) return; current = mode; applyMode();
  }
  function toggle() { set(current === 'panel' ? 'full' : 'panel'); }

  // observers
  const resizeObs = new ResizeObserver(() => updateSize());
  if (_shell) resizeObs.observe(_shell);
  window.addEventListener('resize', updateSize);

  // initial
  updateSize();

  return {
    get mode() { return current; },
    toggle,
    set,
    updateSize,
    shell: () => _shell,
  } as PanelController;
}
