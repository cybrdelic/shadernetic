import type { Engine } from '../core/engine.ts';
import { gpuConstantColorTest } from '../core/gpu-test.ts';
import { BindSlot, ComputePassDesc, Diagnostic, RenderPassDesc } from '../core/types.ts';
import { validateComputeDesc, validateRenderDesc } from '../core/validators.ts';
import { remoteLog } from '../util/remoteLog.ts';
import type { PanelController } from './panel.ts';

const el = (t:string,a:Record<string,any>={},k:(Node|string)[]=[]):any=>{const e=document.createElement(t);for(const [k1,v]of Object.entries(a)){if(k1==='style'&&typeof v==='object')Object.assign((e as any).style,v);else if(k1 in e)(e as any)[k1]=v;else e.setAttribute(k1,String(v));}k.forEach(x=>e.append(x as any));return e;};

export type HUD = { root:HTMLElement; log:(s:string)=>void; registerTest: (id:string,label:string,fn:TestFn)=>void };

type TestFn = () => Promise<{ pass:boolean; details:string }>;

export function createHUD(engine:Engine, panel?: PanelController):HUD {
  const tl = el('div',{className:'ui-corner ui-tl'});
  const tr = el('div',{className:'ui-corner ui-tr'});
  const bl = el('div',{className:'ui-corner ui-bl'});
  const br = el('div',{className:'ui-corner ui-br'});
  document.body.append(tl,tr,bl,br);

  /* Top-Left: Brand + Snapshot Scalars */
  const brandPanel = el('div',{className:'panel'},[
    el('div',{className:'caption'},['TESSELARITY','·','CORE']),
    el('div',{className:'rule'}),
  ]);
  const scalarGrid = el('div',{className:'scalar-grid'});
  brandPanel.append(scalarGrid);
  tl.append(brandPanel);
  const scalars:Record<string,HTMLElement>={};
  function scalar(id:string,label:string){
    const box = el('div',{className:'scalar'},[
      el('label',{},[label]),
      el('value',{},['—'])
    ]); scalarGrid.append(box); scalars[id]=box.querySelector('value');
  }
  scalar('fps','FPS');
  scalar('gpu','GPU ms');
  scalar('cpu','CPU ms');
  scalar('passes','PASSES');

  /* Top-Right: Controls */
  const controls = el('div',{className:'panel'},[
    el('div',{className:'caption'},['CONTROL']),
    el('div',{className:'rule'}),
  ]);
  const btnRow = el('div',{className:'buttons'});
  const mkBtn=(label:string,onclick:()=>void)=>{const b=el('button',{className:'hud-btn',onclick},[label]);btnRow.append(b);return b;};
  controls.append(btnRow);
  tr.append(controls);

  /* Bottom-Right: Tests */
  const testsPanel = el('div',{className:'panel'},[
    el('div',{className:'caption'},['TESTS']),
    el('div',{className:'rule'}),
  ]);
  const testsList = el('div',{className:'tests'});
  testsPanel.append(testsList);
  br.append(testsPanel);

  /* Bottom-Left: Log */
  const logPanel = el('div',{className:'panel'},[
    el('div',{className:'caption'},['LOG']),
    el('div',{className:'rule'}),
  ]);
  const logBox = el('div',{className:'log'},[]);
  logPanel.append(logBox);
  bl.append(logPanel);
  const log = (s:string)=>{logBox.textContent += s+'\n'; logBox.scrollTop=logBox.scrollHeight;};

  /* Tests */
  type Entry = { id:string; label:string; fn:TestFn; badge:HTMLElement; btn:HTMLElement; row:HTMLElement };
  const registry: Entry[] = [];
  function registerTest(id:string,label:string,fn:TestFn){
    const badge = el('span',{className:'badge'},['IDLE']);
    const runBtn = el('button',{onclick:()=>run(entry)},['run']);
    const row = el('div',{className:'test-row'},[badge, el('span',{},[label]), runBtn]);
    testsList.append(row);
    const entry:Entry={id,label,fn,badge,btn:runBtn,row};
    registry.push(entry);
  }
  async function run(entry:Entry){
    entry.badge.className='badge run'; entry.badge.textContent='RUN';
    const spin = el('span',{className:'spin'});
    entry.row.append(spin);
    const t0=performance.now();
    try{
      const r = await entry.fn();
      const dt = (performance.now()-t0).toFixed(1)+'ms';
      entry.badge.className='badge '+(r.pass?'pass':'fail');
      entry.badge.textContent=(r.pass?'PASS ':'FAIL ')+dt;
      log(`[test:${entry.id}] ${(r.pass?'PASS':'FAIL')} ${r.details}`);
    }catch(err:any){
      entry.badge.className='badge fail'; entry.badge.textContent='ERR';
      log(`[test:${entry.id}] ERROR ${(err?.message||err)}`);
    }finally{ spin.remove(); }
  }

  /* Built-in tests */
  registerTest('gpu-const','GPU constant color', async()=>{
    const r = await gpuConstantColorTest(engine.device,[0.2,0.4,0.8,1]);
    return { pass: r.ok, details:`obs=[${r.observed.join(',')}] exp=[${r.expected.join(',')}]` };
  });
  registerTest('render-desc','Render desc validator', async()=>{
    const bad:RenderPassDesc={ id:'bad', targets:[], bindSlots:[BindSlot.Frame], vsWGSL:'', fsWGSL:'' };
    const diags = validateRenderDesc(bad) as Diagnostic[];
    return { pass: diags.length>0, details:`diagnostics=${diags.length}`};
  });
  registerTest('compute-desc','Compute desc validator', async()=>{
    const bad:ComputePassDesc={ id:'cmp', bindSlots:[BindSlot.Frame], entry:'main', workgroups:[0,1,1], csWGSL:'' };
    const diags = validateComputeDesc(bad) as Diagnostic[];
    return { pass: diags.length>0, details:`diagnostics=${diags.length}`};
  });

  /* Control buttons */
  const bRunTests = mkBtn('ALL TESTS',()=>registry.forEach(r=>run(r)));
  const bRecord = mkBtn('RECORD 5S',async()=>{ log('[capture] recording 5s…'); const blob = await engine.record(5); log(`[capture] ok ${blob.byteLength} bytes`); });
  const bReplay = mkBtn('REPLAY',async()=>{ log('[replay] stub'); await engine.replay(new Uint8Array()); });
  const bToggleInsp = mkBtn('INSPECT',()=>{ inspectorVisible = !inspectorVisible; inspRoot.style.display = inspectorVisible? 'block':'none'; });
  const bPanel = mkBtn(panel?.mode === 'panel' ? 'FULL' : 'PANEL',()=>{
    if(panel){
      panel.toggle();
      bPanel.textContent = panel.mode === 'panel' ? 'FULL' : 'PANEL';
      log(`[ui] mode => ${panel.mode}`);
      remoteLog('panel-toggle', { mode: panel.mode });
    } else {
      // fallback minimal toggle if panel controller missing
      const active = document.body.classList.toggle('panel-mode');
      bPanel.textContent = active ? 'FULL' : 'PANEL';
      (window as any).__tesselarity_updateSize?.();
      log(`[ui] mode => ${active?'panel':'full'}`);
      remoteLog('panel-toggle-fallback', { active });
    }
  });

  /* Lightweight inspector (inline) */
  const inspRoot = el('div',{className:'panel inspector',style:{display:'none'}},[]);
  br.append(inspRoot);
  let inspectorVisible = false;
  function renderInspector(){
    if(!inspectorVisible) return;
    const snap = engine.debugSnapshot();
    inspRoot.innerHTML='';
    inspRoot.append(
      el('div',{className:'caption'},['INSPECTOR']),
      el('div',{className:'rule'}),
    );
    const tbl = el('table',{className:'insp-table'});
    const head = el('thead',{},[el('tr',{},[ 'PASS','KIND','GPU ms','TARGETS','R/W' ].map(h=>el('th',{},[h])) )]);
    const body = el('tbody');
    for(const p of snap.passes){
      body.append(el('tr',{},[
        el('td',{},[p.id]),
        el('td',{},[p.kind]),
        el('td',{},[p.gpuMs==null?'—':p.gpuMs.toFixed(2)]),
        el('td',{},[p.targets?.join(', ')||'—']),
        el('td',{},[`R:${p.reads.join(',')||'—'} / W:${p.writes.join(',')||'—'}`]),
      ]));
      if(p.errors?.length){
        const errLine = p.errors.map(e=>`[${e.code}] ${e.message}`).join(' | ');
        body.append(el('tr',{},[el('td',{colSpan:5},[el('div',{className:'insp-errors'},[errLine])]) ]));
      }
    }
    tbl.append(head,body);
    inspRoot.append(tbl);
  }

  /* Snapshot scalar update */
  setInterval(()=>{
    const s = engine.debugSnapshot();
    (scalars['fps'] as any).textContent = s.fps.toFixed(0);
    (scalars['passes'] as any).textContent = s.passes.length;
    (scalars['gpu'] as any).textContent = (s.passes[0]?.gpuMs??0).toFixed(2);
    (scalars['cpu'] as any).textContent = (s.passes[0]?.cpuMs??0).toFixed(2);
    renderInspector();
  }, 600);

  return { root: tl, log, registerTest };
}
