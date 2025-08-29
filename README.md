# Tesselarity (Day-1 Bootstrap)

A minimal WebGPU bootstrap with:

- Canvas render loop (fullscreen triangle)
- HUD + Inspector (passes/resources/errors snapshot)
- Backend validators (render / compute descriptors)
- GPU test (offscreen constant-color render + readback assert)
- Capture/Replays stubs & hotkeys (`~` overlay, `R` record stub, `P` replay stub)

## Quick Start

Install deps and start dev server:

```bash
pnpm install
pnpm dev
```

Open the browser (auto) and press `~` to toggle the Inspector / hotkey panel.

## Scripts

- `pnpm dev` – Vite dev server with hot reload
- `pnpm build` – Production build
- `pnpm preview` – Preview built assets
- `pnpm check` – Type-check (tsc --noEmit)
- `pnpm lint` – ESLint over `src`
- `pnpm format` – Prettier write

## Next Steps

1. Add Resource Manager + Pass Graph internals behind the existing engine facade.
2. Introduce a `contracts/CORE.md` (see stub) and freeze the types.
3. Add GPU timestamp queries and feed real `gpuMs` into the Inspector.
4. Build tiny 8×8 golden tests (headless) for first compute kernel.
5. Split `src/boot.ts` into modules (`engine/`, `ui/`, `validators/`).

## Contract Snapshot (Seed)

Core immutable concepts planned:
- Buffers / Textures (opaque handles)
- Pass descriptors (Render/Compute) declaring reads/writes/targets
- Unified binding slots (0..15 semantics)
- Error codes (FormatMismatch, IllegalUsage, etc.)
- Debug snapshot schema (passes/resources/errors)

These will move to `contracts/CORE.md` and be treated as a frozen ABI layer.

## License

Unlicensed placeholder – decide license before public.
