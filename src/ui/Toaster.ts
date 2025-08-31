// Simple toast notification system (browser-only). Safe no-op on non-DOM environments.
export type ToastKind = 'info' | 'warn' | 'error' | 'success';

interface ToastOpts {
  kind?: ToastKind;
  timeoutMs?: number;
  id?: string;
}

class ToasterImpl {
  container: HTMLElement;
  items: HTMLElement[] = [];
  constructor() {
    const existing = document.getElementById('tessellarity-toaster');
    if (existing) {
      this.container = existing;
      return;
    }
    this.container = document.createElement('div');
    this.container.id = 'tessellarity-toaster';
    Object.assign(this.container.style, {
      position: 'fixed',
      top: '12px',
      right: '12px',
      zIndex: '2147483647',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      pointerEvents: 'none',
      fontFamily: 'system-ui, sans-serif',
    });
    document.body.appendChild(this.container);
    if (!document.getElementById('tessellarity-toaster-style')) {
      const style = document.createElement('style');
      style.id = 'tessellarity-toaster-style';
      style.textContent = `#tessellarity-toaster .toast{backdrop-filter:blur(6px);background:rgba(32,32,40,.82);color:#e6e8ea;padding:10px 14px;border-radius:6px;font-size:13px;line-height:1.3;box-shadow:0 4px 14px -2px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.08);opacity:1;transform:translateY(0);transition:opacity .25s,transform .25s;}#tessellarity-toaster .toast.hide{opacity:0;transform:translateY(-6px);}#tessellarity-toaster .toast.info{border-color:#4ea1ff55;}#tessellarity-toaster .toast.warn{border-color:#ffbe3b55;}#tessellarity-toaster .toast.error{border-color:#ff4d4f55;}#tessellarity-toaster .toast.success{border-color:#4caf5055;}`;
      document.head.appendChild(style);
    }
  }
  show(message: string, opts: ToastOpts = {}) {
    const { kind = 'info', timeoutMs = 4000, id } = opts;
    if (id) {
      const existing = this.items.find((el) => el.dataset.id === id);
      if (existing) {
        existing.querySelector('.msg')!.textContent = message;
        existing.className = 'toast ' + kind;
        return existing;
      }
    }
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    if (id) el.dataset.id = id;
    el.innerHTML = `<span class="msg">${message}</span>`;
    this.container.appendChild(el);
    this.items.push(el);
    if (timeoutMs > 0) setTimeout(() => this.dismiss(el), timeoutMs);
    return el;
  }
  dismiss(el: HTMLElement) {
    if (!el.isConnected) return;
    el.classList.add('hide');
    setTimeout(() => {
      if (el.isConnected) el.remove();
      this.items = this.items.filter((i) => i !== el);
    }, 260);
  }
}

let _toaster: ToasterImpl | null = null;
export function getToaster(): ToasterImpl {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    // SSR / non-browser: return stub
    return { show: () => null, dismiss: () => void 0 } as any;
  }
  if ((window as any).__TESSELARITY_DISABLE_TOASTS) {
    return { show: () => null, dismiss: () => void 0 } as any;
  }
  _toaster = _toaster || new ToasterImpl();
  return _toaster;
}

// Convenience wrappers
export const toast = {
  info: (m: string, o: ToastOpts = {}) => getToaster().show(m, { ...o, kind: 'info' }),
  warn: (m: string, o: ToastOpts = {}) => getToaster().show(m, { ...o, kind: 'warn' }),
  error: (m: string, o: ToastOpts = {}) =>
    getToaster().show(m, { ...o, kind: 'error', timeoutMs: o.timeoutMs ?? 7000 }),
  success: (m: string, o: ToastOpts = {}) => getToaster().show(m, { ...o, kind: 'success' }),
};
