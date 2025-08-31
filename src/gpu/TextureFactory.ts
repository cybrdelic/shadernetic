/// <reference path="../types/webgpu-shim.d.ts" />
// Minimal texture factory with labeled usage profiles.
// NOTE: Using numeric fallbacks so this can compile under loose shim.
// @ts-ignore
type GPUDevice = any; // eslint-disable-line
// @ts-ignore
type GPUTexture = any; // eslint-disable-line

export interface TextureHandle {
  texture: GPUTexture;
  label: string;
}
export interface EnvTextureSpec {
  width: number;
  height: number;
  format?: string;
}

const U = (globalThis as any).GPUTextureUsage || {
  TEXTURE_BINDING: 0x04,
  COPY_DST: 0x02,
  RENDER_ATTACHMENT: 0x10,
};

export class TextureFactory {
  constructor(private device: GPUDevice) {}

  createEnvEquirect(spec: EnvTextureSpec): TextureHandle {
    const format = spec.format || 'rgba16float';
    const usage = U.TEXTURE_BINDING | U.COPY_DST;
    (globalThis as any).__tesselarity_lastEnvTex = {
      format,
      usage,
      width: spec.width,
      height: spec.height,
    };
    const texture = this.device.createTexture({
      size: { width: spec.width, height: spec.height },
      format,
      usage,
      label: 'env-equirect',
    });
    return { texture, label: 'env-equirect' };
  }

  createPMREMSpecularCube(size: number, mipLevelCount: number): TextureHandle {
    const usage = U.TEXTURE_BINDING | U.RENDER_ATTACHMENT;
    const texture = this.device.createTexture({
      size: { width: size, height: size, depthOrArrayLayers: 6 },
      dimension: '2d',
      format: 'rgba16float',
      mipLevelCount,
      usage,
      label: 'pmrem-specular-cube',
    });
    return { texture, label: 'pmrem-specular-cube' };
  }

  createPMREMDiffuseCube(size: number): TextureHandle {
    const usage = U.TEXTURE_BINDING | U.RENDER_ATTACHMENT;
    const texture = this.device.createTexture({
      size: { width: size, height: size, depthOrArrayLayers: 6 },
      dimension: '2d',
      format: 'rgba16float',
      mipLevelCount: 1,
      usage,
      label: 'pmrem-diffuse-cube',
    });
    return { texture, label: 'pmrem-diffuse-cube' };
  }

  createBRDFLUT(size = 256): TextureHandle {
    const usage = U.TEXTURE_BINDING | U.RENDER_ATTACHMENT;
    const texture = this.device.createTexture({
      size: { width: size, height: size },
      format: 'rg16float',
      usage,
      label: 'brdf-lut',
    });
    return { texture, label: 'brdf-lut' };
  }
}
