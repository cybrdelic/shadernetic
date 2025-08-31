/// <reference path="../types/webgpu-shim.d.ts" />
// PMREM utilities: specular GGX mip chain, diffuse irradiance, BRDF LUT.
// Provides both immediate (one-shot) and progressive (frame-sliced) generation.
// Fallback lo-fi type aliases (these are replaced by real WebGPU types at runtime / via d.ts shims)
// @ts-ignore
type GPUTexture = any; // eslint-disable-line @typescript-eslint/ban-types
// @ts-ignore
type GPUTextureFormat = any;
// @ts-ignore
type GPURenderPipeline = any;
// @ts-ignore
type GPUDevice = any;
// @ts-ignore
type GPUBuffer = any;

export type PMREMResult = {
  diffuse: GPUTexture;
  specular: GPUTexture;
  brdfLUT: GPUTexture;
  metrics: { complexity: number; scaled?: boolean; gpuMs?: number };
};

// Shared WGSL utilities reused across pipelines.
const sharedWGSL = /* wgsl */ `
fn cubeDirection(face:u32, uv:vec2f) -> vec3f {
  let a = 2.0*uv - 1.0;
  switch(face) {
    case 0u { return normalize(vec3f( 1.0,  -a.y, -a.x)); }
    case 1u { return normalize(vec3f(-1.0,  -a.y,  a.x)); }
    case 2u { return normalize(vec3f( a.x,  1.0,   a.y)); }
    case 3u { return normalize(vec3f( a.x, -1.0,  -a.y)); }
    case 4u { return normalize(vec3f( a.x,  -a.y,  1.0)); }
    default { return normalize(vec3f(-a.x,  -a.y, -1.0)); }
  }
}
fn dirToEquirect(d:vec3f) -> vec2f {
  let n = normalize(d);
  let phi = atan2(n.z, n.x);
  let theta = acos(clamp(n.y,-1.0,1.0));
  let u = (phi + 3.14159265) * (0.5 / 3.14159265);
  let v = theta / 3.14159265;
  return vec2f(u, v);
}
fn orthonormalBasis(n:vec3f) -> mat3x3f {
  let up = select(vec3f(0.0,1.0,0.0), vec3f(0.0,0.0,1.0), abs(n.y) > 0.9);
  let t = normalize(cross(up,n));
  let b = cross(n,t);
  return mat3x3f(t,b,n);
}
fn sample2(i:u32, invN:f32) -> vec2f {
  let u = (f32(i)+0.5)*invN;
  let v = fract(f32(i)*0.61803398875);
  return vec2f(u,v);
}
fn importanceSampleGGX(xi:vec2f, n:vec3f, alpha:f32) -> vec3f {
  let a2 = alpha*alpha;
  let phi = 2.0*3.14159265*xi.x;
  let cosTheta = sqrt((1.0 - xi.y)/(1.0 + (a2-1.0)*xi.y));
  let sinTheta = sqrt(max(0.0, 1.0 - cosTheta*cosTheta));
  let h = vec3f(cos(phi)*sinTheta, sin(phi)*sinTheta, cosTheta);
  let basis = orthonormalBasis(n);
  return normalize(basis * h);
}
`;

type Pipelines = {
  specular: GPURenderPipeline;
  diffuse: GPURenderPipeline;
  brdf: GPURenderPipeline;
};
let _pipes: Pipelines | null = null;

// Buffer usage constants (align with WebGPU spec values)
// MAP_READ=0x0001 MAP_WRITE=0x0002 COPY_SRC=0x0004 COPY_DST=0x0008 INDEX=0x0010 VERTEX=0x0020 UNIFORM=0x0040 STORAGE=0x0080
const BUF_COPY_DST = 0x0008; // COPY_DST
const BUF_UNIFORM = 0x0040; // UNIFORM

function buildPipelines(device: GPUDevice, envFormat: GPUTextureFormat): Pipelines {
  if (_pipes) return _pipes;
  // Specular GGX
  const specModule = device.createShaderModule({
    label: 'pmrem-specular-wgsl',
    code: /* wgsl */ `${sharedWGSL}
      struct Params { roughness:f32, sampleCount:u32, _pad0:u32, _pad1:u32 }
      @group(0) @binding(0) var samp: sampler;
      @group(0) @binding(1) var envTex: texture_2d<f32>;
      @group(0) @binding(2) var<uniform> params: Params;
  struct VSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) face:u32 };
      @vertex fn v_main(@builtin(vertex_index) vid:u32, @builtin(instance_index) inst:u32) -> VSOut {
        var p = array<vec2f,3>(vec2f(-1.0,-3.0), vec2f(3.0,1.0), vec2f(-1.0,1.0));
        let q=p[vid]; var o:VSOut; o.pos=vec4f(q,0,1); o.uv=vec2f((q.x*0.5)+0.5,(q.y*0.5)+0.5); o.face=inst; return o; }
      @fragment fn f_main(@location(0) uv:vec2f, @location(1) @interpolate(flat) face:u32) -> @location(0) vec4f {
        let N = cubeDirection(face, uv);
        let R = N;
        let alpha = max(0.001, params.roughness*params.roughness);
        let invN = 1.0 / f32(params.sampleCount);
        var acc = vec3f(0.0); var weight = 0.0;
        for (var i:u32=0u; i<params.sampleCount; i+=1u) {
          let xi = sample2(i, invN);
          let H = importanceSampleGGX(xi, N, alpha);
          let L = normalize(reflect(-R, H));
          let NoL = max(dot(N,L), 0.0);
          if (NoL > 0.0) {
            let uvE = dirToEquirect(L);
            let c = textureSampleLevel(envTex, samp, uvE, 0.0).rgb;
            acc += c * NoL; weight += NoL;
          }
        }
        acc /= max(weight, 1e-4);
        return vec4f(acc, 1.0);
      }
    `,
  });
  const specular = device.createRenderPipeline({
    label: 'pmrem-specular-pipeline',
    layout: 'auto',
    vertex: { module: specModule, entryPoint: 'v_main' },
    fragment: { module: specModule, entryPoint: 'f_main', targets: [{ format: envFormat }] },
    primitive: { topology: 'triangle-list' },
  });
  // Diffuse
  const diffModule = device.createShaderModule({
    label: 'pmrem-diffuse-wgsl',
    code: /* wgsl */ `${sharedWGSL}
      // Use only scalars so struct packs to 16 bytes (4*u32) avoiding 32-byte alignment of vec3<f32>.
      struct Params { sampleCount:u32, pad0:u32, pad1:u32, pad2:u32 }
      @group(0) @binding(0) var samp: sampler;
      @group(0) @binding(1) var envTex: texture_2d<f32>;
      @group(0) @binding(2) var<uniform> params: Params;
  struct VSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) face:u32 };
      @vertex fn v_main(@builtin(vertex_index) vid:u32, @builtin(instance_index) inst:u32) -> VSOut {
        var p = array<vec2f,3>(vec2f(-1.0,-3.0), vec2f(3.0,1.0), vec2f(-1.0,1.0));
        let q=p[vid]; var o:VSOut; o.pos=vec4f(q,0,1); o.uv=vec2f((q.x*0.5)+0.5,(q.y*0.5)+0.5); o.face=inst; return o; }
  @fragment fn f_main(@location(0) uv:vec2f, @location(1) @interpolate(flat) face:u32) -> @location(0) vec4f {
        let N = cubeDirection(face, uv);
        let invN = 1.0 / f32(params.sampleCount);
        var acc = vec3f(0.0);
        for (var i:u32=0u; i<params.sampleCount; i+=1u) {
          let xi = sample2(i, invN);
          let phi = 2.0*3.14159265*xi.x;
          let cosTheta = sqrt(1.0 - xi.y);
          let sinTheta = sqrt(xi.y);
          let hLocal = vec3f(cos(phi)*sinTheta, sin(phi)*sinTheta, cosTheta);
          let basis = orthonormalBasis(N);
          let L = normalize(basis * hLocal);
          let NoL = max(dot(N,L),0.0);
          if (NoL > 0.0) {
            let uvE = dirToEquirect(L);
            let c = textureSampleLevel(envTex, samp, uvE, 0.0).rgb;
            acc += c * NoL;
          }
        }
        acc = acc * (1.0 / 3.14159265);
        return vec4f(acc, 1.0);
      }
    `,
  });
  const diffuse = device.createRenderPipeline({
    label: 'pmrem-diffuse-pipeline',
    layout: 'auto',
    vertex: { module: diffModule, entryPoint: 'v_main' },
    fragment: { module: diffModule, entryPoint: 'f_main', targets: [{ format: envFormat }] },
    primitive: { topology: 'triangle-list' },
  });
  // BRDF LUT
  const brdfModule = device.createShaderModule({
    label: 'pmrem-brdf-wgsl',
    code: /* wgsl */ `
      struct VSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
      @vertex fn v_main(@builtin(vertex_index) vid:u32) -> VSOut { var p=array<vec2f,3>(vec2f(-1.0,-3.0),vec2f(3.0,1.0),vec2f(-1.0,1.0)); let q=p[vid]; var o:VSOut; o.pos=vec4f(q,0,1); o.uv=vec2f((q.x*0.5)+0.5,1.0-((q.y*0.5)+0.5)); return o; }
      fn approxSpec(rough:f32, ndv:f32) -> vec2f {
        let a = rough*rough; let k = a*0.5; let denom = ndv*(1.0-k)+k; let specScale = (1.0 - rough*0.5) / max(denom, 1e-3); let specBias = 0.02 * rough; return vec2f(specScale, specBias);
      }
      @fragment fn f_main(@location(0) uv:vec2f) -> @location(0) vec4f { let ndv=uv.x; let rough=uv.y; let r=approxSpec(rough, ndv); return vec4f(r,0.0,1.0); }
    `,
  });
  const brdf = device.createRenderPipeline({
    label: 'pmrem-brdf-pipeline',
    layout: 'auto',
    vertex: { module: brdfModule, entryPoint: 'v_main' },
    fragment: { module: brdfModule, entryPoint: 'f_main', targets: [{ format: 'rgba8unorm' }] },
    primitive: { topology: 'triangle-list' },
  });
  _pipes = { specular, diffuse, brdf };
  return _pipes;
}

export async function generatePMREM(
  device: GPUDevice,
  srcEquirect: GPUTexture,
  srcFormat: GPUTextureFormat,
  opts: {
    cubeSize?: number;
    diffuseSize?: number;
    specularSamples?: number;
    diffuseSamples?: number;
    enableTiming?: boolean;
  } = {}
): Promise<PMREMResult> {
  const cubeSize = opts.cubeSize ?? 128;
  const diffuseSize = opts.diffuseSize ?? 32;
  let specSamples = Math.min(192, Math.max(16, opts.specularSamples ?? 64));
  let diffSamples = Math.min(96, Math.max(8, opts.diffuseSamples ?? 32));
  const startTime = performance.now();
  const mipCount = Math.max(1, Math.floor(Math.log2(cubeSize)) + 1);
  const { specular, diffuse, brdf } = buildPipelines(device, srcFormat);
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const TEX_BINDING = 0x04;
  const TEX_RENDER_ATTACHMENT = 0x10;
  const usage = TEX_BINDING | TEX_RENDER_ATTACHMENT;
  const specTex = device.createTexture({
    size: { width: cubeSize, height: cubeSize, depthOrArrayLayers: 6 },
    format: srcFormat,
    usage,
    mipLevelCount: mipCount,
    label: 'pmrem-specular',
  });
  const diffTex = device.createTexture({
    size: { width: diffuseSize, height: diffuseSize, depthOrArrayLayers: 6 },
    format: srcFormat,
    usage,
    mipLevelCount: 1,
    label: 'pmrem-diffuse',
  });
  const brdfTex = device.createTexture({
    size: { width: 256, height: 256 },
    format: 'rgba8unorm',
    usage,
    label: 'pmrem-brdf-lut',
  });

  const specUBO = device.createBuffer({
    size: 16,
    usage: BUF_UNIFORM | BUF_COPY_DST,
    label: 'pmrem-spec-ubo',
  });
  const diffUBO = device.createBuffer({
    size: 16,
    usage: BUF_UNIFORM | BUF_COPY_DST,
    label: 'pmrem-diff-ubo',
  });
  const specBG = device.createBindGroup({
    layout: (specular as any).getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: sampler },
      { binding: 1, resource: srcEquirect.createView() },
      { binding: 2, resource: { buffer: specUBO } },
    ],
  });
  const diffBG = device.createBindGroup({
    layout: (diffuse as any).getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: sampler },
      { binding: 1, resource: srcEquirect.createView() },
      { binding: 2, resource: { buffer: diffUBO } },
    ],
  });

  // Complexity estimation & scaling
  const roughSpecPixels = cubeSize * cubeSize * 6;
  let estimated = roughSpecPixels * specSamples + diffuseSize * diffuseSize * 6 * diffSamples;
  const MAX_COMPLEXITY = 25_000_000;
  let scaled = false;
  if (estimated > MAX_COMPLEXITY) {
    const scale = Math.sqrt(MAX_COMPLEXITY / estimated);
    specSamples = Math.max(8, Math.floor(specSamples * scale));
    diffSamples = Math.max(4, Math.floor(diffSamples * scale));
    estimated = roughSpecPixels * specSamples + diffuseSize * diffuseSize * 6 * diffSamples;
    scaled = true;
  }

  const doTiming = !!opts.enableTiming && device.features?.has?.('timestamp-query');
  let querySet: any = null,
    resolveBuf: any = null,
    readBuf: any = null;
  if (doTiming) {
    try {
      querySet = device.createQuerySet({ type: 'timestamp', count: 2 });
      resolveBuf = device.createBuffer({ size: 16, usage: 0x200 | 0x04 });
      readBuf = device.createBuffer({ size: 16, usage: 0x08 | 0x01 });
    } catch {
      /* ignore */
    }
  }

  const encoder = device.createCommandEncoder();
  // --- Diagnostics: mark PMREM start (immediate path) ---
  try {
    (window as any).recordDiagEvent?.('pmrem.start', {
      progressive: false,
      cubeSize,
      diffuseSize,
      specSamples,
      diffSamples,
      mipCount,
      scaled,
      immediate: true,
    });
  } catch {}

  try {
    (window as any).recordDiagEvent?.('pmrem.diffuse.begin', {
      faces: 6,
      samples: diffSamples,
    });
  } catch {}
  if (querySet) encoder.writeTimestamp(querySet, 0);

  // Diffuse
  const diffArray = new Uint32Array([diffSamples >>> 0, 0, 0, 0]);
  device.queue.writeBuffer(diffUBO, 0, diffArray);
  for (let face = 0; face < 6; face++) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: diffTex.createView({ baseArrayLayer: face, arrayLayerCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });
    pass.setPipeline(diffuse);
    pass.setBindGroup(0, diffBG);
    pass.draw(3, 1, 0, face);
    pass.end();
  }
  try {
    (window as any).recordDiagEvent?.('pmrem.diffuse.end');
  } catch {}
  // Specular mips
  try {
    (window as any).recordDiagEvent?.('pmrem.specular.begin', {
      mipCount,
      baseSamples: specSamples,
    });
  } catch {}
  for (let level = 0; level < mipCount; level++) {
    const rough = level === 0 ? 0 : level / (mipCount - 1);
    const samplesForLevel = Math.max(8, specSamples >> level);
    const specData = new Float32Array([rough, samplesForLevel, 0, 0]);
    device.queue.writeBuffer(specUBO, 0, specData.buffer);
    if (level === 0 || level === mipCount - 1 || level === Math.floor(mipCount / 2)) {
      try {
        (window as any).recordDiagEvent?.('pmrem.specular.level', {
          level,
          rough,
          samples: samplesForLevel,
        });
      } catch {}
    }
    for (let face = 0; face < 6; face++) {
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: specTex.createView({
              baseArrayLayer: face,
              arrayLayerCount: 1,
              baseMipLevel: level,
              mipLevelCount: 1,
            }),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
          },
        ],
      });
      pass.setPipeline(specular);
      pass.setBindGroup(0, specBG);
      pass.draw(3, 1, 0, face);
      pass.end();
    }
  }
  try {
    (window as any).recordDiagEvent?.('pmrem.specular.end');
  } catch {}
  // BRDF LUT
  try {
    (window as any).recordDiagEvent?.('pmrem.brdf.begin');
  } catch {}
  const passLUT = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: brdfTex.createView(),
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
      },
    ],
  });
  passLUT.setPipeline(brdf);
  passLUT.draw(3);
  passLUT.end();
  try {
    (window as any).recordDiagEvent?.('pmrem.brdf.end');
  } catch {}
  if (querySet) {
    encoder.writeTimestamp(querySet, 1);
    encoder.resolveQuerySet(querySet, 0, 2, resolveBuf, 0);
    encoder.copyBufferToBuffer(resolveBuf, 0, readBuf, 0, 16);
  }
  device.queue.submit([encoder.finish()]);

  let gpuMs: number | undefined;
  if (querySet && readBuf) {
    try {
      await readBuf.mapAsync(0x0001);
      const arr = new BigUint64Array(readBuf.getMappedRange());
      if (arr[1] && arr[0]) gpuMs = Number(arr[1] - arr[0]) * 1e-6;
      readBuf.unmap();
    } catch {
      /* ignore */
    }
  }
  const result: PMREMResult = {
    diffuse: diffTex,
    specular: specTex,
    brdfLUT: brdfTex,
    metrics: { complexity: estimated, scaled, gpuMs },
  };
  (window as any).__TESSELARITY_PMREM_METRICS = result.metrics;
  try {
    (window as any).recordDiagEvent?.('pmrem.complete', {
      progressive: false,
      dt: performance.now() - startTime,
      metrics: result.metrics,
    });
  } catch {}
  return result;
}

// Progressive PMREM generation – slices work across frames to reduce risk of device loss.
export function generatePMREMProgressive(
  device: GPUDevice,
  srcEquirect: GPUTexture,
  srcFormat: GPUTextureFormat,
  opts: {
    cubeSize?: number;
    diffuseSize?: number;
    specularSamples?: number;
    diffuseSamples?: number;
    enableTiming?: boolean;
    maxStepsPerFrame?: number;
  } = {}
) {
  const {
    cubeSize = 128,
    diffuseSize = 32,
    specularSamples: specSamplesIn = 64,
    diffuseSamples: diffSamplesIn = 32,
    enableTiming = false,
    maxStepsPerFrame = 4,
  } = opts;
  let specSamples = Math.min(192, Math.max(16, specSamplesIn));
  let diffSamples = Math.min(96, Math.max(8, diffSamplesIn));
  const mipCount = Math.max(1, Math.floor(Math.log2(cubeSize)) + 1);
  const { specular, diffuse, brdf } = buildPipelines(device, srcFormat);
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const usage = 0x04 | 0x10; // TEXTURE_BINDING | RENDER_ATTACHMENT
  const specTex = device.createTexture({
    size: { width: cubeSize, height: cubeSize, depthOrArrayLayers: 6 },
    format: srcFormat,
    usage,
    mipLevelCount: mipCount,
    label: 'pmrem-specular',
  });
  const diffTex = device.createTexture({
    size: { width: diffuseSize, height: diffuseSize, depthOrArrayLayers: 6 },
    format: srcFormat,
    usage,
    mipLevelCount: 1,
    label: 'pmrem-diffuse',
  });
  const brdfTex = device.createTexture({
    size: { width: 256, height: 256 },
    format: 'rgba8unorm',
    usage,
    label: 'pmrem-brdf-lut',
  });
  const specUBO = device.createBuffer({
    size: 16,
    usage: BUF_UNIFORM | BUF_COPY_DST,
    label: 'pmrem-spec-ubo',
  });
  const diffUBO = device.createBuffer({
    size: 16,
    usage: BUF_UNIFORM | BUF_COPY_DST,
    label: 'pmrem-diff-ubo',
  });
  const specBG = device.createBindGroup({
    layout: (specular as any).getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: sampler },
      { binding: 1, resource: srcEquirect.createView() },
      { binding: 2, resource: { buffer: specUBO } },
    ],
  });
  const diffBG = device.createBindGroup({
    layout: (diffuse as any).getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: sampler },
      { binding: 1, resource: srcEquirect.createView() },
      { binding: 2, resource: { buffer: diffUBO } },
    ],
  });
  type Task = { kind: 'diff' | 'spec' | 'brdf'; face?: number; level?: number };
  const tasks: Task[] = [];
  for (let f = 0; f < 6; f++) tasks.push({ kind: 'diff', face: f });
  for (let level = 0; level < mipCount; level++)
    for (let f = 0; f < 6; f++) tasks.push({ kind: 'spec', level, face: f });
  tasks.push({ kind: 'brdf' });
  const roughSpecPixels = cubeSize * cubeSize * 6;
  let estimated = roughSpecPixels * specSamples + diffuseSize * diffuseSize * 6 * diffSamples;
  const MAX_COMPLEXITY = 25_000_000;
  let scaled = false;
  if (estimated > MAX_COMPLEXITY) {
    const scale = Math.sqrt(MAX_COMPLEXITY / estimated);
    specSamples = Math.max(8, Math.floor(specSamples * scale));
    diffSamples = Math.max(4, Math.floor(diffSamples * scale));
    estimated = roughSpecPixels * specSamples + diffuseSize * diffuseSize * 6 * diffSamples;
    scaled = true;
  }
  try {
    (window as any).recordDiagEvent?.('pmrem.start', {
      progressive: true,
      cubeSize,
      diffuseSize,
      specSamples,
      diffSamples,
      mipCount,
      tasks: tasks.length,
      scaled,
    });
  } catch {}
  device.queue.writeBuffer(diffUBO, 0, new Uint32Array([diffSamples >>> 0, 0, 0, 0]));
  const doTiming = enableTiming && device.features?.has?.('timestamp-query');
  let querySet: any, resolveBuf: any, readBuf: any;
  let gpuMs: number | undefined;
  if (doTiming) {
    try {
      querySet = device.createQuerySet({ type: 'timestamp', count: 2 });
      resolveBuf = device.createBuffer({ size: 16, usage: 0x200 | 0x04 });
      readBuf = device.createBuffer({ size: 16, usage: 0x08 | 0x01 });
    } catch {}
  }
  const start = performance.now();
  let active = true;
  let resolve!: (r: PMREMResult) => void;
  let reject!: (e: any) => void;
  const promise = new Promise<PMREMResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const step = () => {
    if (!active) return;
    let steps = 0;
    if (querySet) {
      const enc0 = device.createCommandEncoder();
      enc0.writeTimestamp(querySet, 0);
      device.queue.submit([enc0.finish()]);
    }
    while (steps < maxStepsPerFrame && tasks.length) {
      const t = tasks.shift()!;
      const enc = device.createCommandEncoder();
      if (t.kind === 'diff') {
        const pass = enc.beginRenderPass({
          colorAttachments: [
            {
              view: diffTex.createView({ baseArrayLayer: t.face, arrayLayerCount: 1 }),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: { r: 0, g: 0, b: 0, a: 1 },
            },
          ],
        });
        pass.setPipeline(diffuse);
        pass.setBindGroup(0, diffBG);
        pass.draw(3, 1, 0, t.face!);
        pass.end();
      } else if (t.kind === 'spec') {
        const rough = t.level === 0 ? 0 : t.level! / (mipCount - 1);
        const samplesForLevel = Math.max(8, specSamples >> t.level!);
        device.queue.writeBuffer(
          specUBO,
          0,
          new Float32Array([rough, samplesForLevel, 0, 0]).buffer
        );
        const pass = enc.beginRenderPass({
          colorAttachments: [
            {
              view: specTex.createView({
                baseArrayLayer: t.face,
                arrayLayerCount: 1,
                baseMipLevel: t.level,
                mipLevelCount: 1,
              }),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: { r: 0, g: 0, b: 0, a: 1 },
            },
          ],
        });
        pass.setPipeline(specular);
        pass.setBindGroup(0, specBG);
        pass.draw(3, 1, 0, t.face!);
        pass.end();
      } else {
        // brdf
        const pass = enc.beginRenderPass({
          colorAttachments: [
            {
              view: brdfTex.createView(),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: { r: 0, g: 0, b: 0, a: 1 },
            },
          ],
        });
        pass.setPipeline(brdf);
        pass.draw(3);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      try {
        (window as any).recordDiagEvent?.('pmrem.step', {
          remaining: tasks.length,
          kind: t.kind,
          level: t.level,
          face: t.face,
        });
      } catch {}
      steps++;
    }
    if (!tasks.length) {
      if (querySet) {
        const enc1 = device.createCommandEncoder();
        enc1.writeTimestamp(querySet, 1);
        enc1.resolveQuerySet(querySet, 0, 2, resolveBuf, 0);
        enc1.copyBufferToBuffer(resolveBuf, 0, readBuf, 0, 16);
        device.queue.submit([enc1.finish()]);
        readBuf
          .mapAsync(0x0001)
          .then(() => {
            const arr = new BigUint64Array(readBuf.getMappedRange());
            if (arr[1] && arr[0]) gpuMs = Number(arr[1] - arr[0]) * 1e-6;
            readBuf.unmap();
            finalize();
          })
          .catch(finalize);
      } else finalize();
      return;
    }
    requestAnimationFrame(step);
  };
  function finalize() {
    active = false;
    const result: PMREMResult = {
      diffuse: diffTex,
      specular: specTex,
      brdfLUT: brdfTex,
      metrics: { complexity: estimated, scaled, gpuMs },
    };
    (window as any).__TESSELARITY_PMREM_METRICS = result.metrics;
    try {
      (window as any).recordDiagEvent?.('pmrem.complete', {
        progressive: true,
        dt: performance.now() - start,
        metrics: result.metrics,
      });
    } catch {}
    resolve(result);
  }
  requestAnimationFrame(step);
  return {
    promise,
    cancel: () => {
      active = false;
      reject(new Error('pmrem cancelled'));
    },
  };
}
