# Tesselarity Core Contract (Simple v0)

**The Deal**: These are the only concepts that matter. Everything else is implementation detail.

## 1. What Can Go Wrong

When things break, you get one of these error types:

- **FormatMismatch**: Tried to connect incompatible textures
- **IllegalUsage**: Used a buffer/texture wrong way
- **MissingAttachment**: Forgot to connect required input
- **CapabilityLack**: GPU doesn't support what you asked for
- **SymbolConflict**: Named two things the same
- **LayoutDrift**: Changed layout after compilation
- **DeviceLost**: GPU crashed/disconnected

## 2. Where Things Go (Binding Slots)

Think of these as numbered parking spots for your GPU data. Once assigned, never change:

```
Slot 0:  Frame data (time, resolution, etc)
Slot 1:  Simulation parameters
Slot 2:  Read-only buffer A
Slot 3:  Read-write buffer B
Slot 4:  Indirect draw commands
Slot 5:  Lookup tables
Slot 6:  Read-only textures
Slot 7:  Read-write textures
Slot 8:  Texture samplers
Slot 9:  Debug info
Slot 10: Material properties
Slot 11: Scene geometry
Slot 12: Animation/skinning data
Slot 13: Staging buffers
Slot 14: Spare read-only slot
Slot 15: Spare read-write slot
```

## 3. How to Describe Work (Passes)

There are two types of work your GPU can do:

### Drawing Things (Render Pass)

```typescript
interface RenderPassDesc {
  id: string; // unique name like "draw-triangles"
  reads?: string[]; // what data you'll read from
  writes?: string[]; // what data you'll modify
  targets: RenderTarget[]; // where to draw (screen, texture, etc)
  bindSlots: number[]; // which parking spots you need (0-15)
  vsWGSL: string; // vertex shader code
  fsWGSL: string; // fragment shader code
  defines?: Record<string, any>; // preprocessor settings
  label?: string; // debug name
}
```

### Computing Things (Compute Pass)

```typescript
interface ComputePassDesc {
  id: string; // unique name like "simulate-particles"
  reads?: string[]; // what data you'll read from
  writes?: string[]; // what data you'll modify
  bindSlots: number[]; // which parking spots you need (0-15)
  entry: string; // function name to run
  workgroups: [number, number, number]; // how many threads in X,Y,Z
  csWGSL: string; // compute shader code
  defines?: Record<string, any>; // preprocessor settings
  label?: string; // debug name
}
```

**Rules:**

- Every render pass needs at least one place to draw to
- Compute workgroups must be > 0 in all dimensions
- You can only touch data you declared in reads/writes

## 4. What You Can See (Debug Info)

```typescript
interface DebugSnapshot {
  timeMs: number; // when this snapshot was taken
  fps: number; // current frame rate
  passes: PassInfo[]; // what work happened this frame
  resources: ResourceInfo[]; // what memory is allocated
  errors: Error[]; // what went wrong
}
```

Each pass shows you:

- **id**: which pass this was
- **kind**: "render" or "compute"
- **gpuMs/cpuMs**: how long it took
- **reads/writes**: what data it touched
- **targets**: where it drew (render only)
- **errors**: what went wrong

## 5. The Unbreakable Rules

1. **Declare Your Formats**: Every drawing target must say what format it is
2. **Use Things Correctly**: CPU-readable buffers can only copy data and be read
3. **Touch Only What You Declare**: Passes can only access data they list in reads/writes
4. **Consistent Caching**: Same shader + layout + settings = same cached pipeline
5. **Predictable Order**: Same graph always runs passes in same order
6. **Version Everything**: Each write creates a new version (automatic ping-pong)
7. **No Hidden Data**: All GPU data must go through numbered binding slots
8. **Debug Doesn't Change Things**: Inspection never affects simulation
9. **Perfect Replay**: Record + replay gives identical results (within float precision)

## 6. Recording & Playback (Coming Soon)

Will capture: GPU capabilities, random seeds, screen format, execution graph, frame count, parameter changes.

---

**Status**: DRAFT - Will finalize once hello-triangles and particle examples work through this contract only.
