// Inject white / clean-room cinematic HUD theme
const css = `:root{--bg:#ffffff;--fg:#14171c;--mut:#69707a;--accent:#246bff;--accent-soft:#e3efff;--panel:rgba(255,255,255,.82);--bd:rgba(0,0,0,.12);--danger:#d62828;--ok:#1b8a3e;--warn:#b88700;}
html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font:11.5px "IBM Plex Mono",Consolas,ui-monospace,monospace;letter-spacing:.35px;-webkit-font-smoothing:antialiased;}
/* Canvas defaults (no positioning so container can control in panel mode) */
#gpu-canvas{display:block;background:transparent;max-width:100%;max-height:100%;}
/* Full-bleed only when NOT panel mode */
body:not(.panel-mode) #gpu-canvas{position:fixed;inset:0;width:100%;height:100%;}
/* Panel mode container (default) */
body.panel-mode{background:linear-gradient(140deg,#ffffff 0%,#f8fafc 38%,#f1f4f8 100%);}
/* Fallback: before style application or if gradient overridden */
body::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:-1;background:linear-gradient(140deg,#ffffff 0%,#f8fafc 38%,#f1f4f8 100%);opacity:0;transition:opacity .4s ease;}
body.panel-mode::before{opacity:1;}
body.panel-mode #gpu-canvas{position:relative;inset:auto;width:100%;height:100%;border:none;border-radius:24px;box-shadow:none;}
.sim-shell{display:flex;align-items:center;justify-content:center;position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:min(84vw,1400px);aspect-ratio:16/9;max-height:78vh;z-index:5;border-radius:26px;overflow:hidden;box-shadow:0 18px 48px -12px rgba(0,0,0,.35),0 8px 22px -6px rgba(0,0,0,.25),0 4px 8px rgba(0,0,0,.12),0 0 0 1px rgba(255,255,255,.4) inset;}
body:not(.panel-mode) .sim-shell{display:none}
/* In panel mode, corner cards blend into background */
body.panel-mode .panel{background:transparent;border:none;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;}
/* Four-corner layout */
.ui-corner{position:fixed;max-width:28vw;z-index:20;display:flex;flex-direction:column;gap:8px;font-weight:500;}
.ui-tl{top:14px;left:18px;align-items:flex-start}
.ui-tr{top:14px;right:18px;align-items:flex-end}
.ui-bl{bottom:14px;left:18px;align-items:flex-start;max-height:32vh;}
.ui-br{bottom:14px;right:18px;align-items:flex-end;max-height:40vh;}
.panel{background:var(--panel);border:1px solid var(--bd);backdrop-filter:blur(10px) saturate(1.6);-webkit-backdrop-filter:blur(10px) saturate(1.6);border-radius:14px;padding:10px 14px;box-shadow:0 2px 4px rgba(0,0,0,.04),0 6px 22px -8px rgba(0,0,0,.18);}
.hair{border:1px solid var(--bd)}
.caption{font-size:9px;text-transform:uppercase;letter-spacing:2.2px;font-weight:600;color:var(--mut);display:flex;align-items:center;gap:6px;}
.rule{height:1px;background:linear-gradient(90deg,rgba(0,0,0,.2),rgba(0,0,0,0));margin:4px 0 6px 0;width:100%;}
.flex-row{display:flex;gap:8px;align-items:center;}
.buttons{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;}
button.hud-btn{background:var(--accent-soft);color:var(--accent);border:1px solid rgba(0,0,0,.10);padding:6px 10px;font:500 10px "IBM Plex Mono",monospace;letter-spacing:1px;text-transform:uppercase;border-radius:10px;cursor:pointer;transition:background .15s,border-color .15s;}
button.hud-btn:hover{background:#fff;border-color:var(--accent)}
button.hud-btn:active{background:var(--accent);color:#fff}
.badge{font-size:9px;font-weight:600;letter-spacing:1.4px;padding:2px 8px;border-radius:20px;background:#e9ecf1;color:#394047;display:inline-block}
.badge.pass{background:#e4f8ec;color:var(--ok);}
.badge.fail{background:#ffe9ec;color:#c84242;}
.badge.run{background:#fff3da;color:#9a6a00}
.tests{display:flex;flex-direction:column;gap:6px;overflow:auto;max-height:22vh;padding-right:4px;}
.test-row{display:flex;align-items:center;gap:10px;background:rgba(0,0,0,.035);padding:6px 10px;border:1px solid rgba(0,0,0,.07);border-radius:12px;}
.test-row button{margin-left:auto;background:rgba(0,0,0,.05);border:1px solid rgba(0,0,0,.07);border-radius:8px;padding:4px 8px;font-size:10px;cursor:pointer;letter-spacing:1px}
.test-row button:hover{background:#fff}
.log{font-size:10px;line-height:1.35;white-space:pre-wrap;overflow:auto;max-height:28vh;background:rgba(0,0,0,.035);border:1px solid rgba(0,0,0,.06);padding:10px 12px;border-radius:14px;min-width:300px;width:420px;}
.scalar-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:4px;width:100%;}
.scalar{display:flex;flex-direction:column;gap:2px;background:rgba(0,0,0,.035);padding:6px 8px;border:1px solid rgba(0,0,0,.06);border-radius:10px;min-width:70px;}
.scalar label{font-size:8px;letter-spacing:1.6px;font-weight:600;color:var(--mut);}
.scalar value{font-size:11px;font-weight:600;}
.inspector{display:flex;flex-direction:column;gap:10px;width:440px;}
.insp-table{width:100%;border-collapse:collapse;font-size:10px;}
.insp-table th,.insp-table td{text-align:left;padding:4px 6px;border-bottom:1px solid rgba(0,0,0,.06);vertical-align:top;}
.insp-errors{color:var(--danger);font-size:10px;}
.toggle-pill{position:absolute;top:0;right:0;transform:translateY(-110%);font-size:9px;cursor:pointer;padding:4px 8px;background:var(--panel);border:1px solid var(--bd);border-radius:8px 8px 0 0;letter-spacing:1.4px;}
.spin{width:12px;height:12px;border:2px solid rgba(0,0,0,.15);border-top-color:var(--accent);border-radius:50%;animation:spin .7s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
`;
export function injectUIStyle(){
  let s = document.getElementById('ui-style') as HTMLStyleElement | null;
  if(!s){
    s = document.createElement('style'); s.id='ui-style'; document.head.appendChild(s);
  }
  // Always update content so hot reload picks up CSS changes
  if(s.textContent !== css) s.textContent = css;
}
