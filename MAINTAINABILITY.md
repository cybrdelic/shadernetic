# Code Organization & Maintainability

This document describes the cleaned up code structure for better maintainability.

## Project Structure

```
src/
├── core/                 # Core engine and WebGPU abstractions
│   ├── index.ts         # Core module exports
│   ├── engine.ts        # Main WebGPU engine
│   ├── types.ts         # Core type definitions
│   ├── validators.ts    # Type validation utilities
│   └── gpu-test.ts      # GPU testing utilities
│
├── ui/                   # User interface components
│   ├── index.ts         # UI module exports
│   ├── hud.ts          # Heads-up display
│   ├── panel.ts        # Panel management
│   └── style.ts        # CSS styling
│
├── engine/               # Engine-specific utilities
│   ├── index.ts         # Engine module exports
│   └── surface.ts       # WebGPU surface abstraction
│
├── util/                 # Shared utilities
│   ├── index.ts         # Utility module exports
│   ├── dom.ts           # DOM helper functions
│   └── remoteLog.ts     # Remote logging
│
├── params/               # Application state management
│   ├── index.ts         # Parameters module exports
│   └── store.ts         # Reactive parameter store
│
├── types/                # Type definitions
│   └── webgpu-shim.d.ts # WebGPU type declarations
│
├── boot.ts              # Application bootstrapper
├── main.ts              # Main API entry point
└── types.ts             # Application-level types
```

## Key Improvements

### 1. Centralized DOM Utilities

- **File**: `src/util/dom.ts`
- **Purpose**: Eliminates code duplication by providing shared DOM manipulation functions
- **Benefits**: Single source of truth for DOM operations, type-safe element creation

### 2. Module Index Files

- **Pattern**: Each module has an `index.ts` that exports public API
- **Benefits**: Clean import paths, controlled API surface, easier refactoring

### 3. Reactive Parameter Store

- **File**: `src/params/store.ts`
- **Purpose**: Centralized application state with reactive updates
- **Benefits**: Type-safe configuration, automatic UI updates, easier testing

### 4. Surface Abstraction

- **File**: `src/engine/surface.ts`
- **Purpose**: Clean WebGPU canvas management
- **Benefits**: Encapsulated surface operations, easier testing, cleaner API

### 5. Main API Entry Point

- **File**: `src/main.ts`
- **Purpose**: Provides clean initialization API for external consumers
- **Benefits**: Stable public API, easier integration, better error handling

### 6. Cleaned Bootstrap

- **File**: `src/boot.ts`
- **Purpose**: Streamlined application initialization
- **Benefits**: Better error handling, cleaner fallbacks, improved documentation

## Usage Patterns

### External API Usage

```typescript
import { init } from './src/main.ts';

const app = await init({
  selector: '#my-canvas',
  debug: true,
});

// Use app.engine, app.panel, app.hud
```

### Module Imports

```typescript
// Clean module imports
import { createEngine } from './core/index.ts';
import { createHUD, initPanel } from './ui/index.ts';
import { el, css } from './util/index.ts';
```

### Parameter Management

```typescript
import { params } from './params/index.ts';

// Type-safe parameter access
const renderScale = params.get('renderScale');

// Reactive updates
const unsubscribe = params.subscribe('panelMode', (enabled) => {
  console.log('Panel mode:', enabled);
});
```

## Maintenance Guidelines

### Adding New Features

1. Determine the appropriate module (`core/`, `ui/`, `engine/`, etc.)
2. Add new files to the module directory
3. Export public APIs through the module's `index.ts`
4. Update documentation and types as needed

### Type Safety

- Use proper TypeScript types throughout
- Leverage the centralized type definitions in `types.ts`
- Add proper JSDoc comments for public APIs

### Testing

- Each module should be independently testable
- Use the parameter store for configurable behavior
- Leverage the surface abstraction for GPU testing

### Documentation

- Keep README files updated
- Document public APIs with JSDoc
- Maintain the CORE.md contract document

## Benefits of This Structure

1. **Separation of Concerns**: Each module has a clear, single responsibility
2. **Dependency Management**: Clean import paths and controlled dependencies
3. **Type Safety**: Comprehensive TypeScript coverage with proper type exports
4. **Testability**: Modules can be tested in isolation
5. **Extensibility**: Easy to add new features without breaking existing code
6. **Developer Experience**: Clear structure makes it easy for new developers to understand

This structure provides a solid foundation for continued development while maintaining code quality and developer productivity.
