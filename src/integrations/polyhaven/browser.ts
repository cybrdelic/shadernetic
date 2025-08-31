/**
 * Lightweight in-app HDRI browser overlay for PolyHaven.
 * Shows a searchable list of HDRIs, lazy-loads thumbnails, and exposes a callback
 * when user selects one (passing best-fit resolution URL).
 */
import { el } from '../../util/dom.ts';
import { polyHavenClient, PolyHavenHDRIDetail, PolyHavenHDRIDetailFileVariant } from './api.ts';

export interface HDRIBrowserOptions {
  onSelect: (info: { name: string; url: string; detail: PolyHavenHDRIDetail }) => void;
  closeOnSelect?: boolean;
  preferredResolution?: string; // e.g. '4k','2k','1k'
}

export function createHDRIBrowser(opts: HDRIBrowserOptions) {
  const client = polyHavenClient();
  const root = el('div', { className: 'ph-browser hidden' });
  const header = el('div', { className: 'ph-header' }, [
    el('span', { className: 'ph-title' }, ['PolyHaven HDRIs']),
    el('input', {
      type: 'search',
      placeholder: 'Search…',
      className: 'ph-search',
      title: 'Type to filter; or use Random/A-Z buttons to browse without searching.',
    }),
    el('button', { className: 'ph-close', onclick: () => hide() }, ['×']),
  ]);
  const browseBar = el('div', { className: 'ph-browse' }, [
    el('button', { className: 'ph-browse-btn active', dataset: { mode: 'az' } }, ['A-Z']),
    el('button', { className: 'ph-browse-btn', dataset: { mode: 'za' } }, ['Z-A']),
    el('button', { className: 'ph-browse-btn', dataset: { mode: 'random' } }, ['Random']),
    el('span', { className: 'ph-browse-hint' }, [
      'Browse without searching: use buttons or scroll list.',
    ]),
  ]);
  const layout = el('div', { className: 'ph-layout' });
  const grid = el('div', { className: 'ph-grid' });
  const preview = el('div', { className: 'ph-preview' }, [
    el('div', { className: 'ph-preview-inner' }, [
      el('div', { className: 'ph-preview-img ph-skeleton' }, ['Select an HDRI']),
      el('div', { className: 'ph-preview-meta' }),
      el('div', { className: 'ph-preview-res' }),
      el('div', { className: 'ph-preview-actions' }, [
        el('button', { className: 'ph-apply', disabled: true }, ['Apply']),
      ]),
    ]),
  ]);
  layout.append(grid, preview);
  root.append(header, browseBar, layout);
  document.body.append(root);

  const searchInput = header.querySelector('input') as HTMLInputElement;
  let names: string[] = [];
  let sortMode: 'az' | 'za' | 'random' = 'az';
  let filter = '';

  const applyFilter = () => {
    const f = filter.trim().toLowerCase();
    for (const card of Array.from(grid.children) as HTMLElement[]) {
      const match = !f || card.dataset.name!.includes(f);
      card.style.display = match ? '' : 'none';
    }
  };

  searchInput.addEventListener('input', () => {
    filter = searchInput.value;
    applyFilter();
  });

  let currentDetail: PolyHavenHDRIDetail | null = null;

  function shuffle(arr: string[]) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
  }

  function applySort(list: string[]): string[] {
    if (sortMode === 'random') {
      const copy = list.slice();
      shuffle(copy);
      return copy;
    }
    const sorted = list.slice().sort();
    if (sortMode === 'za') sorted.reverse();
    return sorted;
  }

  async function loadList() {
    grid.textContent = 'Loading HDRI list…';
    try {
      names = await client.listHDRINames();
    } catch (err) {
      grid.textContent = 'Failed to load HDRI index';
      console.error('[polyhaven] index load failed', err);
      return;
    }
    grid.textContent = '';
    if (!names.length) {
      grid.textContent = 'No HDRIs returned (API empty?)';
      // eslint-disable-next-line no-console
      console.warn('[polyhaven] listHDRINames returned 0; check type filtering or API schema.');
      return;
    }
    const ordered = applySort(names);
    for (const name of ordered) {
      const card = el('div', { className: 'ph-card', dataset: { name: name.toLowerCase() } });
      const thumb = el('div', { className: 'ph-thumb', textContent: '…' });
      const label = el('div', { className: 'ph-label' }, [name]);
      card.append(thumb, label);
      grid.append(card);
      // Lazy fetch detail & load thumb on hover / first intersection
      let loaded = false;
      const loadDetail = async () => {
        if (loaded) return;
        loaded = true;
        try {
          const detail = await client.getHDRIDetail(name);
          if (detail.thumbnail) {
            const img = new Image();
            img.decoding = 'async';
            img.loading = 'lazy';
            img.src = detail.thumbnail;
            img.alt = name;
            thumb.textContent = '';
            thumb.append(img);
          } else {
            thumb.textContent = 'no thumb';
          }
          card.onclick = () => selectForPreview(detail);
        } catch (e) {
          thumb.textContent = 'err';
          console.warn('[polyhaven] detail load failed for', name, e);
        }
      };
      card.addEventListener('mouseenter', loadDetail, { once: true });
      observer.observe(card);
    }
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          (e.target as HTMLElement).dispatchEvent(new Event('mouseenter'));
        }
      }
    },
    { root: grid, rootMargin: '200px' }
  );

  function pickResolution(detail: PolyHavenHDRIDetail, pref?: string): string {
    const keys = Object.keys(detail.files) as string[];
    if (keys.length === 0) return '';
    if (pref && detail.files[pref]) return detail.files[pref]!.url;
    // choose preferred order; first available wins
    const order: string[] = ['1k', '2k', '4k', '8k', '16k'];
    for (const res of order) if (detail.files[res]) return detail.files[res]!.url;
    const firstKey: string = keys[0]!;
    return (detail.files as Record<string, PolyHavenHDRIDetailFileVariant>)[firstKey]?.url || '';
  }

  function selectForPreview(detail: PolyHavenHDRIDetail) {
    currentDetail = detail;
    const imgHost = root.querySelector('.ph-preview-img') as HTMLElement;
    const metaHost = root.querySelector('.ph-preview-meta') as HTMLElement;
    const resHost = root.querySelector('.ph-preview-res') as HTMLElement;
    const applyBtn = root.querySelector('.ph-apply') as HTMLButtonElement;
    imgHost.classList.add('ph-skeleton');
    imgHost.textContent = 'Loading…';
    resHost.innerHTML = '';
    applyBtn.disabled = true;
    const big = detail.thumbLarge || detail.thumbnail;
    if (big) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (currentDetail !== detail) return; // race
        imgHost.classList.remove('ph-skeleton');
      };
      img.src = big;
      img.alt = detail.name;
      imgHost.textContent = '';
      imgHost.append(img);
    } else {
      imgHost.textContent = 'No preview';
    }
    metaHost.innerHTML = '';
    metaHost.append(
      el('div', { className: 'ph-p-name' }, [detail.name]),
      el('div', { className: 'ph-p-tags' }, [detail.tags.slice(0, 10).join(', ')])
    );
    // Resolutions list
    const entries = Object.entries(detail.files).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    let chosen: string = '';
    for (const [res, fv] of entries) {
      const btn = el('button', { className: 'ph-res-btn' }, [res]) as HTMLButtonElement;
      (btn as any).dataset.url = fv.url;
      btn.addEventListener('click', () => {
        chosen = res;
        Array.from(resHost.querySelectorAll('button')).forEach((sib) =>
          sib.classList.remove('active')
        );
        btn.classList.add('active');
        applyBtn.disabled = false;
      });
      resHost.append(btn);
      if (!chosen) {
        // programmatically select first without firing PointerEvent
        chosen = res;
        btn.classList.add('active');
        applyBtn.disabled = false;
      }
    }
    applyBtn.onclick = () => {
      if (!currentDetail) return;
      const url =
        pickResolution(currentDetail, chosen) || (chosen && currentDetail.files[chosen]?.url) || '';
      if (url) {
        opts.onSelect({ name: currentDetail.name, url, detail: currentDetail });
        if (opts.closeOnSelect !== false) hide();
      }
    };
  }

  function show() {
    root.classList.remove('hidden');
    if (!names.length) loadList();
  }
  function hide() {
    root.classList.add('hidden');
  }

  // Browse buttons wiring
  browseBar.querySelectorAll('.ph-browse-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as 'az' | 'za' | 'random';
      if (mode && mode !== sortMode) {
        sortMode = mode;
        browseBar.querySelectorAll('.ph-browse-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        // Rebuild list preserving any active filter
        if (names.length) {
          grid.textContent = '';
          const ordered = applySort(names);
          for (const name of ordered) {
            const card = el('div', { className: 'ph-card', dataset: { name: name.toLowerCase() } });
            const thumb = el('div', { className: 'ph-thumb', textContent: '…' });
            const label = el('div', { className: 'ph-label' }, [name]);
            card.append(thumb, label);
            grid.append(card);
            let loaded = false;
            const loadDetail = async () => {
              if (loaded) return;
              loaded = true;
              try {
                const detail = await client.getHDRIDetail(name);
                if (detail.thumbnail) {
                  const img = new Image();
                  img.decoding = 'async';
                  img.loading = 'lazy';
                  img.src = detail.thumbnail;
                  img.alt = name;
                  thumb.textContent = '';
                  thumb.append(img);
                } else {
                  thumb.textContent = 'no thumb';
                }
                card.onclick = () => selectForPreview(detail);
              } catch (e) {
                thumb.textContent = 'err';
              }
            };
            card.addEventListener('mouseenter', loadDetail, { once: true });
            observer.observe(card);
          }
          applyFilter();
        }
      }
    });
  });

  return { root, show, hide };
}

// Minimal styles injection (scoped) – caller can also include in global stylesheet.
export function injectPolyHavenStyles() {
  if (document.getElementById('ph-styles')) return;
  const css = `
	.ph-browser{position:fixed;inset:40px 20px 20px auto;width:380px;background:#16181d;border:1px solid #2a2f38;border-radius:10px;box-shadow:0 4px 24px -4px #000a;font:12px system-ui, sans-serif;color:#d8dde5;display:flex;flex-direction:column;z-index:4000;backdrop-filter:blur(6px)}
	.ph-browser.hidden{display:none}
	.ph-header{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #2a2f38}
  .ph-browse{display:flex;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid #2a2f38;flex-wrap:wrap}
  .ph-browse-btn{background:#232830;border:1px solid #2f3842;color:#d8dde5;padding:3px 8px;border-radius:4px;font-size:11px;cursor:pointer}
  .ph-browse-btn.active, .ph-browse-btn:hover{background:#4aa3ff;border-color:#4aa3ff;color:#fff}
  .ph-browse-hint{font-size:10px;opacity:.6;margin-left:auto}
	.ph-header input{flex:1;background:#232830;border:1px solid #2f3842;color:#d8dde5;padding:4px 6px;border-radius:4px}
	.ph-header input:focus{outline:1px solid #4aa3ff;border-color:#4aa3ff}
	.ph-title{font-weight:600;letter-spacing:.5px}
	.ph-close{background:#2f3640;border:1px solid #404a55;color:#ccd2da;width:26px;height:26px;border-radius:4px;cursor:pointer}
	.ph-close:hover{background:#404a55}
  .ph-layout{flex:1;display:flex;min-height:0}
  .ph-grid{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;padding:10px}
  .ph-preview{width:220px;border-left:1px solid #2a2f38;display:flex;flex-direction:column;overflow:auto}
  .ph-preview-inner{display:flex;flex-direction:column;gap:8px;padding:10px}
  .ph-preview-img{background:#111;border:1px solid #272d34;min-height:110px;display:flex;align-items:center;justify-content:center;font-size:11px;color:#6b7682;border-radius:6px;overflow:hidden}
  .ph-preview-img img{width:100%;height:auto;display:block}
  .ph-preview-meta{font-size:11px;line-height:1.3}
  .ph-p-name{font-weight:600;font-size:12px;margin-bottom:2px}
  .ph-preview-res{display:flex;flex-wrap:wrap;gap:4px}
  .ph-res-btn{background:#232830;border:1px solid #2f3842;color:#d8dde5;padding:2px 6px;border-radius:4px;font-size:11px;cursor:pointer}
  .ph-res-btn.active, .ph-res-btn:hover{background:#4aa3ff;border-color:#4aa3ff;color:#fff}
  .ph-preview-actions{display:flex;justify-content:flex-end}
  .ph-apply{background:#2f3640;border:1px solid #404a55;color:#ccd2da;padding:4px 10px;border-radius:4px;cursor:pointer}
  .ph-apply:not([disabled]):hover{background:#404a55}
  .ph-apply[disabled]{opacity:.4;cursor:default}
	.ph-card{background:#1f242b;border:1px solid #2c333d;border-radius:6px;display:flex;flex-direction:column;cursor:pointer;min-height:110px;position:relative}
	.ph-card:hover{border-color:#4aa3ff}
	.ph-thumb{flex:1;display:flex;align-items:center;justify-content:center;font-size:11px;color:#6b7682;padding:4px}
	.ph-thumb img{max-width:100%;border-radius:4px;display:block}
	.ph-label{padding:4px 6px;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-top:1px solid #2c333d}
  .ph-skeleton{animation:phpulse 1.2s ease-in-out infinite; background:linear-gradient(100deg,#1e242b 30%,#2a313a 50%,#1e242b 70%); background-size:400% 100%;color:#6b7682}
  @keyframes phpulse{0%{background-position:100% 50%}100%{background-position:0 50%}}
	`;
  const style = el('style', { id: 'ph-styles' }, [css]);
  document.head.append(style);
}
