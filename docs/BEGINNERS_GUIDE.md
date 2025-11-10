# Beginner's Guide to Understanding the Tesselarity Codebase

**A Complete Step-by-Step Guide for Novices**

---

## Table of Contents

1. [Introduction: What is This Project?](#introduction-what-is-this-project)
2. [Prerequisites: What You Need to Know](#prerequisites-what-you-need-to-know)
3. [The Big Picture: How Everything Fits Together](#the-big-picture-how-everything-fits-together)
4. [Step 1: Understanding the File Structure](#step-1-understanding-the-file-structure)
5. [Step 2: The Entry Point - Where Code Starts](#step-2-the-entry-point---where-code-starts)
6. [Step 3: Core Concepts You Must Understand](#step-3-core-concepts-you-must-understand)
7. [Step 4: Following the Code Flow](#step-4-following-the-code-flow)
8. [Step 5: How to Read a Module](#step-5-how-to-read-a-module)
9. [Step 6: Understanding the Testing System](#step-6-understanding-the-testing-system)
10. [Step 7: How to Fix an Issue](#step-7-how-to-fix-an-issue)
11. [Common Patterns in This Codebase](#common-patterns-in-this-codebase)
12. [Debugging Strategies](#debugging-strategies)
13. [Glossary of Terms](#glossary-of-terms)
14. [Your Learning Path](#your-learning-path)

---

## Introduction: What is This Project?

### What is Tesselarity?

**Simple Analogy**: Think of Tesselarity like a game engine, but instead of making games, it's designed to create beautiful 3D graphics and simulations in your web browser.

**Technical Definition**: Tesselarity is a WebGPU-based rendering engine. It's a foundation that handles all the complex GPU (Graphics Processing Unit) work so you can create visual effects like water simulations, lighting, and 3D scenes.

### What Does It Do?

Imagine you want to show water flowing in a web browser. You need:
1. **A way to talk to the GPU** (the hardware that draws graphics)
2. **Code to simulate physics** (how water moves)
3. **Code to render visuals** (making it look pretty)
4. **Tools to test everything** (making sure it works)

This codebase provides all of these pieces!

### What You'll Learn

By the end of this guide, you'll understand:
- How the code is organized
- Where to find specific features
- How data flows through the system
- How to make changes without breaking things
- How to debug when something goes wrong

---

## Prerequisites: What You Need to Know

### Minimum Knowledge Required

**You should be familiar with:**

1. **Basic JavaScript/TypeScript**
   - Variables, functions, classes
   - Promises and async/await
   - Imports and exports
   - Don't worry about being an expert!

2. **Basic Programming Concepts**
   - What a function call does
   - What a loop is
   - What an if-statement does

3. **Very Basic Web Development**
   - HTML (just know it's a page structure)
   - What a browser console is
   - How to open developer tools (F12)

### Nice to Have (But Not Required!)

- Basic understanding of 3D graphics (don't worry, we'll explain)
- Experience with debugging
- Familiarity with Git

### Don't Know These? No Problem!

If you don't know something, we'll explain it as we go. Use the **Glossary** at the end anytime you see an unfamiliar term.

---

## The Big Picture: How Everything Fits Together

### The Restaurant Analogy

Let's use a restaurant to understand this codebase:

```
┌─────────────────────────────────────────────────────────────┐
│                    THE RESTAURANT                            │
└─────────────────────────────────────────────────────────────┘

🏠 FRONT OF HOUSE (User Interface)
├── main.ts          → The host/greeter (your entry point)
├── boot.ts          → The manager (coordinates everything)
└── ui/              → The dining room (what users see)

👨‍🍳 KITCHEN (Core Engine)
├── core/engine.ts   → The head chef (main GPU logic)
├── core/pmrem.ts    → Specialized chef (lighting setup)
└── core/types.ts    → The menu (defines what's available)

📦 STORAGE (Resources)
├── gpu/             → The pantry (textures, buffers)
├── env/             → The wine cellar (environment maps)
└── integrations/    → The suppliers (external data)

🧪 TESTING (Quality Control)
├── tests/           → Food inspectors (automated tests)
└── water/testing/   → Specialized inspectors (water tests)

📋 DOCUMENTATION (Recipes)
├── contracts/       → The standards manual
├── docs/            → The cookbook
└── README.md        → The overview menu
```

### The Flow of Data (How an Order Works)

Let's trace what happens when you "order" a rendered frame:

```
1. USER ACTION (Customer orders food)
   ↓
   index.html → User opens the webpage

2. INITIALIZATION (Kitchen prepares)
   ↓
   main.ts → init() function called
   ↓
   boot.ts → Starts all systems

3. GPU SETUP (Turning on the stoves)
   ↓
   core/engine.ts → Talks to WebGPU
   ↓
   Creates "device" (your connection to GPU)

4. LOADING ASSETS (Getting ingredients)
   ↓
   env/EnvManager.ts → Loads environment maps
   ↓
   core/pmrem.ts → Processes lighting

5. RENDER LOOP (Cooking and serving)
   ↓
   engine.run() → Starts the loop
   ↓
   Every frame: draw() → Creates one image
   ↓
   Screen updates → User sees result

6. TESTING (Quality check)
   ↓
   tests/ → Runs automatically
   ↓
   Ensures everything works correctly
```

---

## Step 1: Understanding the File Structure

Let's explore the project like exploring a building, floor by floor.

### The Root Directory (Ground Floor Lobby)

```
shadernetic/
├── 📄 README.md              ← START HERE! Project overview
├── 📄 package.json           ← Dependencies (libraries we use)
├── 📄 tsconfig.json          ← TypeScript settings
├── 📄 vite.config.ts         ← Build tool configuration
└── 📄 playwright.config.ts   ← Testing configuration
```

**What to do:**
1. ✅ Open `README.md` first to understand what the project does
2. ✅ Look at `package.json` to see what libraries are used
3. ✅ You can ignore config files for now

### The Source Directory (Main Building)

```
src/                          ← All the actual code lives here
├── 📄 main.ts               ← **THE ENTRY POINT** (start here!)
├── 📄 boot.ts               ← Startup orchestrator
├── 📄 types.ts              ← Application types
│
├── 📁 core/                 ← **THE HEART** (GPU engine)
│   ├── engine.ts            ← Main WebGPU lifecycle
│   ├── types.ts             ← Core type definitions
│   ├── pmrem.ts             ← Environment map processing
│   ├── diagnostics.ts       ← Error tracking
│   └── ...                  ← Other core features
│
├── 📁 ui/                   ← User interface components
│   ├── hud.ts               ← Heads-up display
│   ├── panel.ts             ← Panel controller
│   └── style.ts             ← CSS styling
│
├── 📁 gpu/                  ← GPU resource factories
│   ├── TextureFactory.ts    ← Creates textures
│   └── CanvasSurface.ts     ← Manages canvas
│
├── 📁 env/                  ← Environment loading
│   ├── EnvManager.ts        ← State machine for env loading
│   └── Decoder.ts           ← Image format decoder
│
├── 📁 water/                ← **NEW!** Water simulation
│   ├── WaterManager.ts      ← Water lifecycle
│   ├── types.ts             ← Water-specific types
│   └── testing/             ← Water testing system
│
└── 📁 util/                 ← Helper utilities
    ├── dom.ts               ← DOM manipulation helpers
    └── remoteLog.ts         ← Remote logging
```

### The Tests Directory (Quality Assurance Floor)

```
tests/
├── 📁 env/                  ← Environment loading tests
│   ├── exr-decode.spec.ts
│   └── pmrem-basic.spec.ts
├── 📁 ui/                   ← UI component tests
│   └── panel-mode.spec.ts
└── 📁 fixtures/             ← Test data files
    └── tiny.exr
```

### The Documentation Directory (Library)

```
docs/
├── 📄 BEGINNERS_GUIDE.md                  ← **YOU ARE HERE!**
├── 📄 MATSUOKA_WATER_INTEGRATION.md       ← Water implementation guide
└── ...
```

### The Contracts Directory (Legal Documents)

```
contracts/
└── 📄 CORE.md               ← API contracts (promises the code makes)
```

---

## Step 2: The Entry Point - Where Code Starts

### Understanding the Boot Sequence

Think of starting this application like starting a car:

```
1. Turn Key (index.html)
   ↓
2. Check Dashboard (main.ts)
   ↓
3. Start Engine (boot.ts)
   ↓
4. Engine Runs (core/engine.ts)
```

### Let's Trace the Path!

#### **File 1: `index.html`**

Location: `/index.html`

```html
<!-- This is the webpage that loads everything -->
<!DOCTYPE html>
<html>
  <head>
    <title>Tesselarity</title>
  </head>
  <body>
    <div id="app"></div>  <!-- This is where graphics appear -->
    <script type="module" src="/src/main.ts"></script>  <!-- This loads our code -->
  </body>
</html>
```

**What it does:**
- Creates a webpage
- Creates a `div` with id="app" (this is where we'll draw)
- Loads `main.ts` (the JavaScript entry point)

#### **File 2: `src/main.ts`**

Location: `/src/main.ts`

This is the **PUBLIC API** - the functions that users of this library call.

```typescript
// This is simplified for understanding

export async function init(config?: BootConfig): Promise<TesselarityApp> {
  // This function sets up EVERYTHING
  return boot(config);  // Calls boot.ts
}

export async function quickStart(): Promise<TesselarityApp> {
  // A convenience function that calls init() with defaults
  return init({ selector: '#app' });
}
```

**What it does:**
- Exports two main functions: `init()` and `quickStart()`
- These are the **ONLY** functions an external user needs to call
- Both functions call `boot()` to start the system

**To understand this file:**
1. Open `src/main.ts`
2. Find the `init()` function
3. See how it calls `boot()`
4. That's it! This file is simple on purpose.

#### **File 3: `src/boot.ts`**

Location: `/src/boot.ts`

This is the **ORCHESTRATOR** - it coordinates everything.

```typescript
// This is simplified

export async function boot(config: BootConfig): Promise<TesselarityApp> {
  // Step 1: Find the canvas element
  const canvas = document.querySelector(config.selector);

  // Step 2: Check if WebGPU is available
  if (!navigator.gpu) {
    return createStubApp();  // Return fake app if no GPU
  }

  // Step 3: Create the engine
  const engine = await createEngine({
    canvas,
    debug: config.debug,
  });

  // Step 4: Create UI components
  const hud = createHUD();
  const panel = createPanel();

  // Step 5: Start rendering
  engine.run();

  // Step 6: Return the app object
  return { engine, hud, panel };
}
```

**What it does:**
1. Finds the HTML element to draw on
2. Checks if WebGPU is supported
3. Creates the engine (GPU connection)
4. Sets up UI
5. Starts the render loop
6. Returns an object you can control

**To understand this file:**
1. Open `src/boot.ts`
2. Find the `boot()` function
3. Read it top-to-bottom - it's a sequential checklist
4. Notice how it handles errors (try/catch blocks)

#### **File 4: `src/core/engine.ts`**

Location: `/src/core/engine.ts`

This is the **MAIN ENGINE** - the heart of the system.

```typescript
// This is VERY simplified

export async function createEngine(config: EngineConfig): Promise<Engine> {
  // PHASE 1: Get GPU access
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter.requestDevice();

  // PHASE 2: Setup canvas
  const context = canvas.getContext('webgpu');
  context.configure({ device, format: 'bgra8unorm' });

  // PHASE 3: Create render pipeline
  const pipeline = device.createRenderPipeline({
    vertex: { /* vertex shader */ },
    fragment: { /* fragment shader */ },
  });

  // PHASE 4: Create the engine object
  return {
    device,
    context,
    pipeline,

    // Method to draw one frame
    drawOnce() {
      // ... rendering code ...
    },

    // Method to start animation loop
    run() {
      requestAnimationFrame(() => {
        this.drawOnce();
        this.run();  // Call itself again
      });
    },
  };
}
```

**What it does:**
1. Gets permission to use GPU (adapter/device)
2. Sets up the canvas to draw on
3. Creates shaders (GPU programs)
4. Provides methods to draw frames
5. Starts an animation loop

**To understand this file:**
1. Open `src/core/engine.ts`
2. Find `createEngine()` function
3. Look for the phases (adapter → device → pipeline)
4. Find the `drawOnce()` method (draws one frame)
5. Find the `run()` method (starts loop)

---

## Step 3: Core Concepts You Must Understand

### Concept 1: WebGPU Basics

**What is WebGPU?**

Simple: It's how JavaScript talks to your graphics card.

```
Your Code (JavaScript)
      ↓
WebGPU API (translator)
      ↓
GPU (graphics card)
      ↓
Screen (displays result)
```

**Key Objects:**

1. **Adapter** - Represents your graphics card
   ```typescript
   const adapter = await navigator.gpu.requestAdapter();
   ```
   Think: "Which graphics card should I use?"

2. **Device** - Your connection to the GPU
   ```typescript
   const device = await adapter.requestDevice();
   ```
   Think: "Open a connection to use it"

3. **Pipeline** - A complete rendering process
   ```typescript
   const pipeline = device.createRenderPipeline({...});
   ```
   Think: "A recipe for how to draw things"

4. **Buffer** - Memory on the GPU
   ```typescript
   const buffer = device.createBuffer({...});
   ```
   Think: "A box to store data on the graphics card"

5. **Texture** - An image on the GPU
   ```typescript
   const texture = device.createTexture({...});
   ```
   Think: "A picture stored on the graphics card"

### Concept 2: The Render Loop

**What is it?**

A loop that runs ~60 times per second, drawing a new frame each time.

```
Frame 1: Draw → Display
    ↓
Frame 2: Draw → Display
    ↓
Frame 3: Draw → Display
    ↓
... (continues forever)
```

**In Code:**

```typescript
function run() {
  function loop() {
    drawOnce();              // Draw one frame
    requestAnimationFrame(loop);  // Schedule next frame
  }
  loop();
}
```

**Where to find it:**
- `src/core/engine.ts` → `run()` method

### Concept 3: Shaders

**What are they?**

Programs that run ON THE GPU (not on CPU).

Think: "GPU-specific code that draws pixels"

**Two Types:**

1. **Vertex Shader** - Positions geometry
   ```wgsl
   // This runs for each vertex (corner of triangles)
   @vertex
   fn main(@builtin(vertex_index) i: u32) -> Output {
     // Calculate position
   }
   ```

2. **Fragment Shader** - Colors pixels
   ```wgsl
   // This runs for each pixel
   @fragment
   fn main() -> @location(0) vec4f {
     return vec4f(1.0, 0.0, 0.0, 1.0);  // Red color
   }
   ```

**Where to find them:**
- `src/core/engine.ts` - Embedded as strings
- `src/core/pmrem.ts` - Environment lighting shaders

### Concept 4: TypeScript Types

**What are they?**

Definitions that describe what data looks like.

```typescript
// This DEFINES the shape of data
interface Engine {
  device: GPUDevice;
  canvas: HTMLCanvasElement;
  drawOnce(): void;
  run(): void;
}

// This USES the definition
function doSomething(engine: Engine) {
  engine.drawOnce();  // TypeScript knows this method exists
}
```

**Where to find them:**
- `src/core/types.ts` - Core engine types
- `src/types.ts` - Application types
- `src/water/types.ts` - Water simulation types

### Concept 5: Modules and Imports

**How code is organized:**

```typescript
// File: math.ts
export function add(a: number, b: number) {
  return a + b;
}

// File: main.ts
import { add } from './math.js';
console.log(add(2, 3));  // 5
```

**Index files** (special):

```typescript
// File: core/index.ts
// This exports everything from core/
export { createEngine } from './engine.js';
export { computePMREM } from './pmrem.js';
export * from './types.js';

// Now you can import from 'core' instead of individual files
import { createEngine } from './core/index.js';
```

---

## Step 4: Following the Code Flow

### Exercise 1: Trace a Frame Render

Let's follow what happens when ONE frame is drawn.

**Start here:**
1. Open `src/core/engine.ts`
2. Find the `run()` method
3. It calls `requestAnimationFrame(loop)`
4. Inside `loop`, it calls `drawOnce()`

**Inside `drawOnce()`:**

```typescript
drawOnce() {
  // 1. Get the current texture to draw on
  const texture = this.context.getCurrentTexture();

  // 2. Create a command encoder (records GPU commands)
  const encoder = this.device.createCommandEncoder();

  // 3. Start a render pass (drawing operation)
  const pass = encoder.beginRenderPass({
    colorAttachments: [{
      view: texture.createView(),
      loadOp: 'clear',
      storeOp: 'store',
    }],
  });

  // 4. Set the pipeline (how to draw)
  pass.setPipeline(this.pipeline);

  // 5. Draw a triangle
  pass.draw(3, 1, 0, 0);  // 3 vertices, 1 instance

  // 6. End the pass
  pass.end();

  // 7. Submit to GPU
  this.device.queue.submit([encoder.finish()]);
}
```

**Trace it yourself:**
1. Put a `console.log('Frame rendered')` at the start of `drawOnce()`
2. Run the app
3. Open browser console (F12)
4. You'll see the message 60 times per second!

### Exercise 2: Trace Environment Loading

Let's follow what happens when an environment map loads.

**Start here:**
1. Open `src/env/EnvManager.ts`
2. Find the `load()` method

**The State Machine:**

```
idle
  ↓ load() called
resolving (getting URL)
  ↓
downloading (fetching file)
  ↓
decoding (parsing image)
  ↓
uploading (sending to GPU)
  ↓
pmrem (processing lighting)
  ↓
ready (done!)
```

**In code:**

```typescript
async load(slug: string) {
  this.state = 'resolving';
  const url = await resolveURL(slug);

  this.state = 'downloading';
  const data = await fetch(url);

  this.state = 'decoding';
  const pixels = await decode(data);

  this.state = 'uploading';
  const texture = uploadToGPU(pixels);

  this.state = 'pmrem';
  const pmrem = await computePMREM(texture);

  this.state = 'ready';
  return pmrem;
}
```

**Trace it yourself:**
1. Add `console.log(this.state)` at each state change
2. Call `engine.loadEnvironment('studio')`
3. Watch the state progression in console

### Exercise 3: Trace a Test Run

Let's follow what happens when a test runs.

**Start here:**
1. Open `tests/env/pmrem-basic.spec.ts`
2. Find a test function

**Test structure:**

```typescript
test('should generate PMREM', async ({ page }) => {
  // 1. Setup: Navigate to page
  await page.goto('/');

  // 2. Action: Trigger environment load
  await page.evaluate(() => {
    window.__TESSELARITY.engine.loadEnvironment('studio');
  });

  // 3. Wait: For operation to complete
  await page.waitForSelector('.pmrem-ready');

  // 4. Assert: Check result
  const result = await page.evaluate(() => {
    return window.__TESSELARITY.engine.pmrem !== undefined;
  });

  expect(result).toBe(true);
});
```

**Run it yourself:**
1. Terminal: `npm test`
2. Watch Playwright open browser
3. See the test execute
4. Check pass/fail result

---

## Step 5: How to Read a Module

Let's learn to read any file in the codebase systematically.

### The Reading Strategy

When you open ANY file, follow this order:

```
1. Read the file header comment
   ↓
2. Find the imports
   ↓
3. Look for type definitions
   ↓
4. Find the main export
   ↓
5. Trace through functions
```

### Example: Reading `src/gpu/TextureFactory.ts`

#### **Step 1: Header Comment**

```typescript
/**
 * TextureFactory
 *
 * Creates GPU textures with standardized configurations
 */
```

**What you learn**: This file makes textures. That's its ONLY job.

#### **Step 2: Imports**

```typescript
import type { GPUDevice, GPUTexture } from './types.js';
```

**What you learn**:
- It needs GPU device
- It returns GPU textures
- It probably doesn't do UI stuff (no UI imports)

#### **Step 3: Type Definitions**

```typescript
interface TextureDescriptor {
  width: number;
  height: number;
  format: GPUTextureFormat;
  usage: GPUTextureUsageFlags;
  label?: string;
}
```

**What you learn**:
- Textures need width/height (like images)
- They have a format (how pixels are stored)
- They have usage flags (what you can do with them)

#### **Step 4: Main Export**

```typescript
export class TextureFactory {
  constructor(private device: GPUDevice) {}

  create(descriptor: TextureDescriptor): GPUTexture {
    // ...
  }
}
```

**What you learn**:
- It's a class (template for objects)
- You give it a device when creating it
- Main method is `create()` which makes textures

#### **Step 5: Functions**

```typescript
create(descriptor: TextureDescriptor): GPUTexture {
  // Validation
  if (descriptor.width <= 0) {
    throw new Error('Width must be positive');
  }

  // Create texture
  const texture = this.device.createTexture({
    size: [descriptor.width, descriptor.height],
    format: descriptor.format,
    usage: descriptor.usage,
    label: descriptor.label,
  });

  return texture;
}
```

**What you learn**:
- It validates input (checks for errors)
- It calls `device.createTexture()` (WebGPU API)
- It returns the texture

### Practice Exercise

Try reading these files using the strategy:

1. **Easy**: `src/util/dom.ts` - Simple utility functions
2. **Medium**: `src/ui/hud.ts` - UI component
3. **Hard**: `src/core/pmrem.ts` - Complex algorithm

For each:
- Write down what the file does (one sentence)
- List what it imports
- Identify the main function/class
- Don't worry if you don't understand everything!

---

## Step 6: Understanding the Testing System

### Why Tests Exist

Tests are like **quality control inspectors**. They:
- Check if code works correctly
- Catch bugs before users see them
- Document how code should behave
- Give confidence when making changes

### Test Structure

```typescript
// This is the pattern for ALL tests

test('description of what is being tested', async () => {
  // 1. ARRANGE: Set up test conditions
  const input = createTestData();

  // 2. ACT: Do the thing you're testing
  const result = functionToTest(input);

  // 3. ASSERT: Check if result is correct
  expect(result).toBe(expectedValue);
});
```

### Example: Understanding a Test

Open `tests/env/exr-decode.spec.ts`:

```typescript
test('should decode EXR file', async ({ page }) => {
  // ARRANGE: Load the page
  await page.goto('/');

  // ACT: Trigger EXR decode
  const result = await page.evaluate(async () => {
    const response = await fetch('/fixtures/tiny.exr');
    const buffer = await response.arrayBuffer();
    return decodeEXR(buffer);
  });

  // ASSERT: Check the result
  expect(result.width).toBe(32);
  expect(result.height).toBe(32);
  expect(result.data.length).toBe(32 * 32 * 4);
});
```

**What it tests:**
- Can we load an EXR file?
- Does it have the right dimensions?
- Does it have the right amount of data?

### Running Tests

```bash
# Run all tests
npm test

# Run tests in UI mode (visual)
npm run test:ui

# Run specific test file
npm test exr-decode
```

### The Water Testing System

The water module has a **special runtime testing system**.

**Normal tests**: Run once, pass/fail, done.

**Water tests**: Run CONTINUOUSLY while app is running!

```typescript
// Configure continuous testing
const testConfig = {
  enabled: true,
  layers: [
    {
      layer: 'sph-density',
      runOnInit: true,        // Test once on startup
      runOnFrame: true,       // Test every frame!
      frameInterval: 60,      // Or every 60 frames
      performanceThreshold: 5.0,  // Warn if > 5ms
    },
  ],
};
```

**Why?** Water simulation can drift over time. Continuous testing catches:
- Particles escaping bounds
- Energy growing unbounded
- Memory leaks
- Performance degradation

---

## Step 7: How to Fix an Issue

Let's walk through fixing a real bug, step by step.

### Scenario: "The canvas is not rendering anything"

#### **Step 1: Reproduce the Issue**

1. Open the app in browser
2. Confirm: Do you see anything? (No)
3. Open console (F12) - any errors?

#### **Step 2: Identify the Symptom**

Ask yourself:
- Does the page load? (Yes/No)
- Is the canvas element present? (Check with inspect element)
- Are there JavaScript errors? (Check console)
- Is WebGPU available? (Type `navigator.gpu` in console)

#### **Step 3: Follow the Code Path**

Use the boot sequence we learned:

```
1. index.html loads → Check: Does it?
   ↓
2. main.ts init() called → Add console.log('Init called')
   ↓
3. boot.ts runs → Add console.log('Boot running')
   ↓
4. engine created → Add console.log('Engine created', engine)
   ↓
5. run() called → Add console.log('Run called')
   ↓
6. drawOnce() called → Add console.log('Drawing frame')
```

**Add logging:**

```typescript
// In engine.ts, drawOnce() method
drawOnce() {
  console.log('drawOnce called');  // ADD THIS

  const texture = this.context.getCurrentTexture();
  console.log('Got texture:', texture);  // ADD THIS

  // ... rest of code
}
```

Reload the page and watch the console. Which log appears? Which doesn't?

#### **Step 4: Isolate the Problem**

Based on logs, you find: "Engine created" appears, but "Run called" doesn't.

**Hypothesis**: `run()` is never called.

**Check**: Open `src/boot.ts`:

```typescript
export async function boot(config) {
  const engine = await createEngine(config);
  // ... other code ...

  // Is this line present?
  engine.run();  // <--- MISSING!

  return { engine };
}
```

**Found it!** The `engine.run()` call is missing.

#### **Step 5: Fix It**

```typescript
export async function boot(config) {
  const engine = await createEngine(config);
  // ... other code ...

  engine.run();  // <--- ADD THIS LINE

  return { engine };
}
```

#### **Step 6: Test the Fix**

1. Reload the page
2. Does it work now? (Yes!)
3. Check console - do you see "Drawing frame"? (Yes!)
4. Success! 🎉

#### **Step 7: Clean Up**

Remove the debug logs:

```typescript
// Remove all the console.log() statements you added
```

#### **Step 8: Add a Test**

Prevent this bug from happening again:

```typescript
// In tests/core/boot.spec.ts
test('should start render loop after boot', async ({ page }) => {
  await page.goto('/');

  // Wait a bit for frames to render
  await page.waitForTimeout(100);

  // Check if drawOnce was called
  const frameCount = await page.evaluate(() => {
    return window.__TESSELARITY.engine.frameCount;
  });

  // Should have rendered multiple frames
  expect(frameCount).toBeGreaterThan(0);
});
```

### Common Debugging Patterns

#### **Pattern 1: Binary Search**

If you don't know where a bug is:

1. Add log in middle of function
2. Bug before or after the log?
3. Add log in middle of that half
4. Repeat until you find it

```typescript
function processData(data) {
  console.log('Start');  // Shows up?

  const step1 = transformData(data);
  console.log('After step1');  // Shows up?

  const step2 = validateData(step1);
  console.log('After step2');  // Shows up?

  return step2;
}
```

#### **Pattern 2: Rubber Duck Debugging**

Explain the code out loud (to a rubber duck, or yourself):

"So this function takes data, then it... wait, it's supposed to check if data is null first, but it doesn't!"

#### **Pattern 3: Read Error Messages Carefully**

```
TypeError: Cannot read property 'width' of undefined
    at createTexture (TextureFactory.ts:23)
```

This tells you:
- **What**: Trying to read 'width' from undefined
- **Where**: Line 23 of TextureFactory.ts
- **Function**: createTexture()

Go to that line and check: "Is something undefined that shouldn't be?"

#### **Pattern 4: Use Git Blame**

"This used to work, when did it break?"

```bash
git log --oneline src/core/engine.ts
```

Find the commit that changed it, look at the diff.

---

## Common Patterns in This Codebase

### Pattern 1: State Machines

Many managers use state machines:

```typescript
enum State {
  IDLE = 'idle',
  LOADING = 'loading',
  READY = 'ready',
  ERROR = 'error',
}

class Manager {
  private state: State = State.IDLE;

  async load() {
    if (this.state !== State.IDLE) {
      throw new Error('Already loading');
    }

    this.state = State.LOADING;
    try {
      await doWork();
      this.state = State.READY;
    } catch (err) {
      this.state = State.ERROR;
    }
  }
}
```

**Where to find**:
- `src/env/EnvManager.ts`
- `src/water/WaterManager.ts`

### Pattern 2: Factory Pattern

Factories create objects:

```typescript
class TextureFactory {
  constructor(private device: GPUDevice) {}

  create(descriptor: TextureDescriptor): GPUTexture {
    return this.device.createTexture(descriptor);
  }

  createEnvMap(size: number): GPUTexture {
    return this.create({
      width: size,
      height: size,
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
  }
}
```

**Where to find**:
- `src/gpu/TextureFactory.ts`

### Pattern 3: Dependency Injection

Pass dependencies instead of creating them:

```typescript
// BAD: Creates its own dependency
class Manager {
  constructor() {
    this.device = createDevice();  // Hardcoded!
  }
}

// GOOD: Receives dependency
class Manager {
  constructor(device: GPUDevice) {
    this.device = device;  // Flexible!
  }
}
```

**Why?** Makes testing easier - you can pass fake objects.

**Where to find**: Almost everywhere

### Pattern 4: Error Enrichment

Errors get extra context:

```typescript
try {
  await doSomething();
} catch (err) {
  throw enrichError(err, {
    phase: 'initialization',
    context: { width, height },
    hint: 'Check if canvas exists',
  });
}
```

**Where to find**:
- `src/core/errorWrap.ts`
- Used throughout `src/core/engine.ts`

### Pattern 5: Type-Safe Enums

Instead of magic strings, use enums:

```typescript
// BAD
function setState(state: string) {
  this.state = state;
}
setState('loding');  // Typo! No error.

// GOOD
enum State {
  IDLE = 'idle',
  LOADING = 'loading',
}
function setState(state: State) {
  this.state = state;
}
setState(State.LODING);  // TypeScript error!
```

**Where to find**:
- `src/core/types.ts` (ErrorCode, BindSlot)
- `src/water/types.ts` (SimulationMethod, TestLayer)

---

## Debugging Strategies

### Strategy 1: Start from What Works

Don't start from the broken code. Start from:

1. **Examples** - Copy a working example, modify incrementally
2. **Tests** - Tests show how code is SUPPOSED to work
3. **Documentation** - Read the docs for expected behavior

### Strategy 2: Simplify Until It Works

If something complex is broken:

1. Remove half the code
2. Does it work now?
   - Yes → Bug was in removed code
   - No → Bug is in remaining code
3. Repeat

Example:

```typescript
// Complex version (broken)
const result = processData(
  transformData(
    validateData(
      parseData(input)
    )
  )
);

// Simplified version (testing)
const parsed = parseData(input);
console.log('Parsed:', parsed);  // Works?

const validated = validateData(parsed);
console.log('Validated:', validated);  // Works?

// ... and so on
```

### Strategy 3: Check Assumptions

List your assumptions:

```
✓ WebGPU is supported
✓ Canvas element exists
✓ Device was created
? Texture is valid  <-- CHECK THIS
? Pipeline is correct  <-- CHECK THIS
```

Then verify each one:

```typescript
console.assert(texture !== undefined, 'Texture should exist');
console.assert(texture.width > 0, 'Texture should have width');
```

### Strategy 4: Compare Against Working Code

Find similar working code and compare:

```typescript
// Working code in another file
const texture = device.createTexture({
  size: [256, 256],
  format: 'rgba8unorm',
  usage: GPUTextureUsage.TEXTURE_BINDING,
});

// Your broken code
const texture = device.createTexture({
  size: [256, 256],
  format: 'rgba8unorm',
  usage: GPUTextureUsage.RENDER_ATTACHMENT,  // Different!
});
```

Spot the difference!

### Strategy 5: Use the Debugger

Modern browsers have excellent debuggers:

1. Open DevTools (F12)
2. Go to Sources tab
3. Find your file
4. Click line number to set breakpoint
5. Reload page
6. Execution pauses at breakpoint
7. Hover over variables to see values
8. Step through code line by line

**Keyboard shortcuts:**
- F8: Continue
- F10: Step over
- F11: Step into
- Shift+F11: Step out

---

## Glossary of Terms

### Graphics Terms

**GPU (Graphics Processing Unit)**
- Your graphics card
- Specialized for parallel computation
- Draws things very fast

**WebGPU**
- JavaScript API to talk to GPU
- Modern replacement for WebGL
- Gives low-level control

**Shader**
- Program that runs on GPU
- Written in WGSL (WebGPU Shading Language)
- Two main types: vertex and fragment

**Pipeline**
- Complete rendering process
- Includes shaders + configuration
- Think: recipe for drawing

**Buffer**
- Memory on the GPU
- Stores data like vertex positions
- Fast access from shaders

**Texture**
- Image on the GPU
- Can be color, depth, or other data
- Used for graphics and computation

**Render Pass**
- One complete drawing operation
- Clears screen, draws stuff, finishes
- Submitted to GPU as commands

**Frame**
- One complete image
- Apps render 60 frames per second
- Creates illusion of motion

### Programming Terms

**TypeScript**
- JavaScript with types
- Catches errors before runtime
- Better autocomplete in editors

**Async/Await**
- Way to handle asynchronous code
- `await` pauses until promise resolves
- Makes async code look synchronous

**Promise**
- Represents future value
- Either resolves (success) or rejects (error)
- Used for operations that take time

**Module**
- A single file of code
- Can export functions/classes
- Other files import from it

**Interface**
- Describes shape of data
- Not actual code, just types
- Checked by TypeScript

**Enum**
- Set of named constants
- Prevents typos
- Example: `enum Color { RED, BLUE }`

### Project-Specific Terms

**Engine**
- Main GPU lifecycle manager
- Created by `createEngine()`
- Has methods like `run()` and `drawOnce()`

**Boot**
- Startup process
- Coordinates all initialization
- Runs before engine starts

**PMREM**
- Pre-filtered Mipmap Radiance Environment Map
- Used for lighting
- Processed from environment maps

**Environment**
- 360° image for lighting/reflections
- Loaded by EnvManager
- Can be HDR or EXR format

**HUD**
- Heads-Up Display
- Overlay showing stats
- FPS counter, diagnostics

**Diagnostic**
- Debugging information
- Error tracking
- Performance metrics

---

## Your Learning Path

### Week 1: Orientation

**Day 1-2: Read Documentation**
- ✅ README.md
- ✅ This guide (BEGINNERS_GUIDE.md)
- ✅ CORE.md contract

**Day 3-4: Trace the Boot Sequence**
- ✅ Add console.logs through main.ts → boot.ts → engine.ts
- ✅ Watch initialization in browser console
- ✅ Understand the flow

**Day 5-7: Read Core Files**
- ✅ src/core/types.ts (understand the types)
- ✅ src/core/engine.ts (main engine)
- ✅ src/main.ts (public API)

### Week 2: Exploration

**Day 1-3: Pick One Module**

Choose based on interest:
- **UI enthusiast** → Read `src/ui/` files
- **Graphics enthusiast** → Read `src/gpu/` files
- **Systems enthusiast** → Read `src/env/` files

For your chosen module:
1. Read all files in order
2. Add comments explaining what you learn
3. Draw a diagram of how it works

**Day 4-5: Run and Modify**
- ✅ Get the app running locally
- ✅ Change a color in a shader
- ✅ Add a console.log in drawOnce()
- ✅ See your changes!

**Day 6-7: Run Tests**
- ✅ Run `npm test`
- ✅ Read one test file
- ✅ Understand what it tests
- ✅ Try breaking the code to make test fail

### Week 3: Contribution

**Day 1-2: Find a Small Issue**

Good first issues:
- Add a console.log with more info
- Improve error message text
- Add a comment explaining something
- Fix a typo in documentation

**Day 3-5: Fix the Issue**
- ✅ Follow "How to Fix an Issue" section
- ✅ Make the change
- ✅ Test it
- ✅ Submit a pull request

**Day 6-7: Code Review**
- ✅ Get feedback
- ✅ Make requested changes
- ✅ Learn from the discussion

### Month 2: Specialization

Pick one area to go deep:

**Option A: Graphics Programming**
- Study PMREM in detail
- Learn about lighting equations
- Implement a new visual effect

**Option B: Simulation**
- Study water physics
- Understand SPH or MLS-MPM
- Implement a simulation feature

**Option C: Testing**
- Write new tests
- Improve test coverage
- Add visual regression tests

**Option D: Performance**
- Profile the engine
- Optimize hot paths
- Reduce memory usage

### Month 3+: Mastery

You should now be able to:
- ✅ Understand any file in the codebase
- ✅ Fix bugs independently
- ✅ Add new features
- ✅ Review others' code
- ✅ Help other beginners

---

## Final Tips

### 1. Don't Try to Understand Everything at Once

This is a LARGE codebase. Focus on:
- One module at a time
- One feature at a time
- One file at a time

### 2. Draw Diagrams

When you understand something, draw it:
- Flow charts
- Box diagrams
- State machines

Visual understanding helps!

### 3. Keep a Dev Journal

Write down:
- What you learned today
- Questions you have
- Things that confused you
- Things that clicked

### 4. Ask Questions

If stuck for > 30 minutes:
- Ask in project chat/issues
- Search similar projects
- Read WebGPU documentation

### 5. Celebrate Small Wins

- Got the app running? 🎉
- Understood a file? 🎉
- Fixed a typo? 🎉
- All progress counts!

---

## Next Steps

Now that you've read this guide:

1. **Start with the exercises**
   - Trace a frame render
   - Add console.logs
   - Run a test

2. **Pick a module to study**
   - UI, GPU, Environment, or Water
   - Read all files
   - Draw a diagram

3. **Make your first change**
   - Find a small issue
   - Fix it
   - Submit PR

4. **Keep learning**
   - Read WebGPU docs
   - Study graphics programming
   - Practice, practice, practice

---

## Resources

### Project Documentation
- `README.md` - Project overview
- `contracts/CORE.md` - API contracts
- `docs/MATSUOKA_WATER_INTEGRATION.md` - Water system

### External Learning
- [WebGPU Fundamentals](https://webgpufundamentals.org/)
- [Learn WebGPU](https://eliemichel.github.io/LearnWebGPU/)
- [MDN WebGPU Docs](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API)

### Communities
- WebGPU Discord
- Graphics Programming Discord
- Stack Overflow (webgpu tag)

---

**Good luck on your journey! Remember: Every expert was once a beginner. You've got this! 🚀**
