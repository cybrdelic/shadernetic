# Ticket 001: Environment Pipeline Refactor & Stability

## Summary

Current environment (HDRI) loading/render path has recurring issues: incorrect EXR planar->interleaved handling (fixed recently), missing COPY_DST usage on some texture creation paths, invalid WGSL varyings causing pipeline failures, canvas backing store mismatch (300x150 upscaled), and ad‑hoc resource creation producing validation spam. We need an architectural pass to enforce invariants and prevent regressions.

## Goals

1. Introduce modular architecture: CanvasSurface, TextureFactory, EnvManager, PMREMBuilder, Decoder (sniffer+interleave), AssetResolver.
2. Enforce invariants at boundaries (usage bits, canvas size, shader compile health, planar→interleaved correctness).
3. Eliminate validation errors and noisy fallback logging.
4. Provide debug hooks & minimal test coverage to lock the fixes.
5. Add tone-map + gamma composite path (simple Reinhard) separated from env sampling.

## Non-Goals (for this ticket)

- Advanced tone mapping operators (ACES) – leave hook.
- GPU caching / persistent PMREM storage.
- Material/scene PBR shading (future task).

## Invariants (Must Hold)

- Canvas backing store == round(CSS \* DPR) after configure & on resize.
- Any texture passed to queue.writeTexture includes COPY_DST.
- PMREM shaders compile with face varying marked @interpolate(flat).
- Decoder outputs linear float RGBA interleaved (A=1 if absent) before upload.
- No frame submits a pipeline needing bind group(0) without it bound.
- Equirect/PMREM path free of uncaptured GPUValidationError.

## Deliverables

- `src/gpu/CanvasSurface.ts` (configure + resize logic).
- `src/gpu/TextureFactory.ts` (profiles: EnvEquirect, PMREM cubes, BRDF_LUT).
- `src/env/AssetResolver.ts` (PolyHaven /files/{slug}).
- `src/env/Decoder.ts` (sniff + EXR/HDR decode + interleave helper; wraps existing ExrDecoder).
- `src/env/EnvManager.ts` (state machine + atomic swap + cleanup).
- Refactored engine integration using EnvManager instead of ad-hoc setEnvironment logic.
- Simple tone-map+gamma full-screen pass (separate from equirect sampling).
- Tests: canvas sizing, texture usage (COPY_DST), planar→interleave, WGSL compile (PMREM), end‑to‑end EXR load (no validation errors).

## Acceptance Criteria

- Running EXR environment load produces no validation errors in console.
- Canvas logs correct backing size (manual assertion in dev mode) and image not pixel-doubled.
- PMREM pipelines build once; face varying flat; no WGSL errors.
- Tests added & pass locally (skip network when env SKIP_NETWORK=1 set).
- Code paths labeled and centralized (no stray env texture creation outside TextureFactory).

## Risks / Mitigations

- Refactor churn: implement incrementally; keep old path until new EnvManager proven.
- Shader regressions: add compile test harness.
- Decode performance: start with straightforward interleave; optimize later.

## Follow Ups (not in scope)

- ACES tone mapping.
- GPU compressed cube storage.
- Environment rotation / camera controls.

---

Implementation plan will be iterative inside this branch; see PR description for running log once executed.
