/**
 * Application parameters store
 *
 * Centralized state management for configuration values and runtime parameters.
 * Uses reactive patterns for UI updates.
 */

export interface AppParameters {
  // Rendering parameters
  renderScale: number;
  targetFPS: number;
  enableVSync: boolean;

  // Debug settings
  showDebugInfo: boolean;
  enableTimestamps: boolean;
  logLevel: 'error' | 'warn' | 'info' | 'debug';

  // UI preferences
  panelMode: boolean;
  theme: 'dark' | 'light' | 'auto';
  cornerPanelsVisible: boolean;
}

type ParameterKey = keyof AppParameters;
type ParameterListener<K extends ParameterKey> = (value: AppParameters[K]) => void;

/**
 * Parameter store with reactive updates
 */
class ParameterStore {
  private params: AppParameters = {
    // Default values
    renderScale: 1.0,
    targetFPS: 60,
    enableVSync: true,
    showDebugInfo: false,
    enableTimestamps: false,
    logLevel: 'warn',
    panelMode: true,
    theme: 'dark',
    cornerPanelsVisible: true,
  };

  private listeners = new Map<ParameterKey, Set<ParameterListener<any>>>();

  /**
   * Get a parameter value
   */
  get<K extends ParameterKey>(key: K): AppParameters[K] {
    return this.params[key];
  }

  /**
   * Set a parameter value and notify listeners
   */
  set<K extends ParameterKey>(key: K, value: AppParameters[K]): void {
    const oldValue = this.params[key];
    if (oldValue !== value) {
      this.params[key] = value;
      this.notifyListeners(key, value);
    }
  }

  /**
   * Update multiple parameters at once
   */
  update(updates: Partial<AppParameters>): void {
    for (const [key, value] of Object.entries(updates)) {
      this.set(key as ParameterKey, value);
    }
  }

  /**
   * Subscribe to parameter changes
   */
  subscribe<K extends ParameterKey>(key: K, listener: ParameterListener<K>): () => void {
    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Set());
    }
    this.listeners.get(key)!.add(listener);

    // Return unsubscribe function
    return () => {
      this.listeners.get(key)?.delete(listener);
    };
  }

  /**
   * Get all parameters as a snapshot
   */
  getAll(): Readonly<AppParameters> {
    return { ...this.params };
  }

  /**
   * Reset to default values
   */
  reset(): void {
    const defaults: AppParameters = {
      renderScale: 1.0,
      targetFPS: 60,
      enableVSync: true,
      showDebugInfo: false,
      enableTimestamps: false,
      logLevel: 'warn',
      panelMode: true,
      theme: 'dark',
      cornerPanelsVisible: true,
    };
    this.update(defaults);
  }

  private notifyListeners<K extends ParameterKey>(key: K, value: AppParameters[K]): void {
    const keyListeners = this.listeners.get(key);
    if (keyListeners) {
      keyListeners.forEach((listener) => {
        try {
          listener(value);
        } catch (error) {
          console.error(`Parameter listener error for ${key}:`, error);
        }
      });
    }
  }
}

// Global parameter store instance
export const params = new ParameterStore();

// Export type for external use
export type { ParameterStore };
