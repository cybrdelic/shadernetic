// Runtime development-time assertion helpers.
// These are lightweight and can be stripped/minified later if desired.

export function assert(cond: any, msg: string): asserts cond {
  if (!cond) throw new Error('[assert] ' + msg);
}

// Design-by-contract style helpers (no-op if condition passes)
export function assertTextureMetaHasCopyDst(meta: { usage: number }, bit = 0x02) {
  assert((meta.usage & bit) !== 0, 'Texture missing COPY_DST usage');
}

export function assertCanvasBackingStore(canvas: HTMLCanvasElement) {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const expW = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const expH = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  assert(
    canvas.width === expW && canvas.height === expH,
    `Canvas backing store mismatch (${canvas.width}x${canvas.height}) != expected (${expW}x${expH})`
  );
}

export function assertBindGroupReady(pipeline: any, bindGroup: any) {
  assert(pipeline, 'Pipeline not ready');
  assert(bindGroup, 'BindGroup not ready');
}
