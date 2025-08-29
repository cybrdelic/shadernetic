import { ComputePassDesc, Diagnostic, ErrorCode, RenderPassDesc } from './types.ts';

export function validateRenderDesc(desc: RenderPassDesc): Diagnostic[] {
  const out: Diagnostic[] = [];
  if (!desc.targets || desc.targets.length === 0) {
    out.push({
      code: ErrorCode.MissingAttachment,
      message: `Pass "${desc.id}" has no color targets.`,
      hint: `Provide targets: [{ view, format:'rgba8unorm', load:'clear', store:'store' }].`,
      where: desc.label || desc.id,
      passId: desc.id,
    });
  } else for (const t of desc.targets) {
    if (!t.format) {
      out.push({
        code: ErrorCode.FormatMismatch,
        message: `Pass "${desc.id}" target missing format.`,
        hint: `Use swap.format or explicit GPUTextureFormat.`,
        where: desc.label || desc.id,
        passId: desc.id,
      });
    }
  }
  if (!desc.vsWGSL || !desc.fsWGSL) {
    out.push({
      code: ErrorCode.CapabilityLack,
      message: `Pass "${desc.id}" missing vertex or fragment WGSL.`,
      where: desc.label || desc.id,
      passId: desc.id,
    });
  }
  return out;
}

export function validateComputeDesc(desc: ComputePassDesc): Diagnostic[] {
  const out: Diagnostic[] = [];
  const [x,y,z] = desc.workgroups;
  if (x <= 0 || y <= 0 || z <= 0) {
    out.push({
      code: ErrorCode.CapabilityLack,
      message: `Compute "${desc.id}" has invalid workgroups: [${x},${y},${z}]`,
      hint: 'Use positive integers; tune for adapter limits.',
      passId: desc.id,
    });
  }
  if (!desc.csWGSL) {
    out.push({
      code: ErrorCode.CapabilityLack,
      message: `Compute "${desc.id}" missing csWGSL.`,
      passId: desc.id,
    });
  }
  return out;
}
