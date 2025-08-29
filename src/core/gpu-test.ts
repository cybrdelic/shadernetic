
// Constant color GPU readback test (1x1)
// Returns structure with ok flag; on unsupported env returns skipped.
export async function gpuConstantColorTest(device: any, color:[number,number,number,number], format='rgba8unorm') {
  const toByte=(x:number)=>Math.max(0,Math.min(255,Math.round(x*255)));
  const exp:[number,number,number,number]=[toByte(color[0]),toByte(color[1]),toByte(color[2]),toByte(color[3])];
  if(!device || typeof device.createTexture !== 'function') {
    return { ok:false, skipped:true, reason:'no-device', observed:[0,0,0,0], expected:exp };
  }
  try {
    // Usage flags (numeric): COPY_SRC=0x01, RENDER_ATTACHMENT=0x10
    const tex = device.createTexture({ size:[1,1,1], format, usage: 0x01 | 0x10 });
    const view = tex.createView();
    const VS = `@vertex fn main(@builtin(vertex_index) vid:u32)->@builtin(position) vec4f{var p=array<vec2f,3>(vec2f(-1,-3),vec2f(3,1),vec2f(-1,1));let q=p[vid];return vec4f(q,0,1);}`;
    const FS = `@fragment fn main()->@location(0) vec4f{return vec4f(${color[0]},${color[1]},${color[2]},${color[3]});}`;
    const pipeline = device.createRenderPipeline({
      layout:'auto',
      vertex:{ module: device.createShaderModule({ code: VS }), entryPoint:'main' },
      fragment:{ module: device.createShaderModule({ code: FS }), entryPoint:'main', targets:[{ format }] },
      primitive:{ topology:'triangle-list' }
    });
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments:[{ view, loadOp:'clear', storeOp:'store', clearValue:{r:0,g:0,b:0,a:1} }] });
    pass.setPipeline(pipeline); pass.draw(3,1,0,0); pass.end();
    // Buffer needs COPY_DST (0x0008) | MAP_READ (0x0001); bytesPerRow must be multiple 256 so allocate 256 bytes
    const buf = device.createBuffer({ size:256, usage: 0x0008 | 0x0001 });
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow:256, rowsPerImage:1 }, { width:1,height:1,depthOrArrayLayers:1 });
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    await buf.mapAsync(0x0001); // MAP_READ
    const u8 = new Uint8Array(buf.getMappedRange());
    const obs:[number,number,number,number] = [u8[0]||0,u8[1]||0,u8[2]||0,u8[3]||0];
    buf.unmap();
    const within=(a:number,b:number)=>Math.abs(a-b)<=1;
    const ok = exp.every((v,i)=>within(v,obs[i]!));
    return { ok, observed: obs, expected: exp };
  } catch (err:any) {
    return { ok:false, observed:[0,0,0,0] as [number,number,number,number], expected:exp, error: err?.message || String(err) };
  }
}
