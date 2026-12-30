// @ts-check
import { StorageService, StorageError } from '../platform/storage.js';
import { DEFAULT_CONFIG, DEFAULT_LOCAL_DATA } from '../core/defaults.js';
import { deepClone } from '../core/utils.js';
import { resolveWorkspaceConfig } from '../core/workspaces.js';
import { createRegistry } from '../core/commands/registry.js';

/**
 * Application store wrapping StorageService. State is immutable from the UI:
 * mutations go through async methods that validate before persisting.
 * @param {{ service?: StorageService, readonly?: boolean, initialConfig?: any, initialLocalData?: any, initialStatus?: any }} [options]
 */
export function createStore(options = {}) {
  const service = options.service ?? new StorageService();
  let config = options.initialConfig ? deepClone(options.initialConfig) : deepClone(DEFAULT_CONFIG);
  let localData = options.initialLocalData ? deepClone(options.initialLocalData) : deepClone(DEFAULT_LOCAL_DATA);
  let status = options.initialStatus ?? {
    backend: 'local',
    syncAvailable: false,
    fallback: false,
    migrated: false,
    recovery: null,
    warnings: []
  };
  let readonly = options.readonly === true;
  let initialized = false;
  /** @type {Set<(state: any) => void>} */
  const listeners = new Set();
  let unsubscribeService = null;

  const state = () => ({
    config: deepClone(config),
    localData: deepClone(localData),
    status: { ...status },
    readonly,
    initialized
  });

  const emit = () => {
    const snapshot = state();
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch (error) {
        // Listener errors should not break the app; surface to console only in dev.
        if (typeof console !== 'undefined' && console.error) console.error('[Better Start] listener error', error);
      }
    }
  };

  const applyServiceState = (/** @type {any} */ incoming) => {
    config = deepClone(incoming.config);
    localData = deepClone(incoming.localData);
    status = { ...incoming.status };
  };

  const store = {
    service,
    async init() {
      if (initialized) return state();
      const result = await service.init();
      applyServiceState(result);
      initialized = true;
      unsubscribeService = service.subscribe((incoming) => {
        applyServiceState(incoming);
        emit();
      });
      emit();
      return state();
    },
    getState: state,
    getConfig() {
      return deepClone(config);
    },
    getLocalData() {
      return deepClone(localData);
    },
    getStatus() {
      return { ...status };
    },
    getEffectiveConfig() {
      return resolveWorkspaceConfig(deepClone(config));
    },
    getRegistry(workspaceId) {
      return createRegistry(config, workspaceId ? { workspaceId } : undefined);
    },
    isReadonly() {
      return readonly;
    },
    setReadonly(value) {
      readonly = Boolean(value);
      emit();
    },
    /**
     * Set an in-memory managed configuration without persisting.
     * @param {any} managedConfig
     * @param {{ localData?: any, readonly?: boolean }} [opts]
     */
    setManaged(managedConfig, opts = {}) {
      config = deepClone(managedConfig);
      if (opts.localData) localData = deepClone(opts.localData);
      if (opts.readonly !== undefined) readonly = Boolean(opts.readonly);
      initialized = true;
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    assertWritable() {
      if (readonly) {
        throw new StorageError('storage.readonly', 'Configuration is read-only.');
      }
    },
    async updateConfig(mutator) {
      store.assertWritable();
      const saved = await service.updateConfig(mutator);
      const changed = JSON.stringify(saved) !== JSON.stringify(config);
      config = deepClone(saved);
      if (changed) emit();
      return deepClone(saved);
    },
    async saveConfig(nextConfig) {
      store.assertWritable();
      const saved = await service.saveConfig(nextConfig);
      const changed = JSON.stringify(saved) !== JSON.stringify(config);
      config = deepClone(saved);
      if (changed) emit();
      return deepClone(saved);
    },
    async updateLocal(mutator) {
      const saved = await service.updateLocalData(mutator);
      const changed = JSON.stringify(saved) !== JSON.stringify(localData);
      localData = deepClone(saved);
      if (changed) emit();
      return deepClone(saved);
    },
    async replaceConfig(nextConfig, nextLocalData) {
      store.assertWritable();
      const result = await service.replaceConfig(nextConfig, nextLocalData ? { localData: nextLocalData } : {});
      const changed =
        JSON.stringify(result.config) !== JSON.stringify(config) ||
        (result.localData && JSON.stringify(result.localData) !== JSON.stringify(localData));
      config = deepClone(result.config);
      localData = deepClone(result.localData);
      if (changed) emit();
      return result;
    },
    async setSyncEnabled(enabled) {
      store.assertWritable();
      const saved = await service.setSyncEnabled(enabled);
      config = deepClone(saved);
      status = { ...service.getStatus() };
      emit();
      return deepClone(saved);
    },
    async setBackend(backend) {
      store.assertWritable();
      const saved = await service.setBackend(backend);
      config = deepClone(saved);
      status = { ...service.getStatus() };
      emit();
      return deepClone(saved);
    },
    async resetConfig(opts = {}) {
      store.assertWritable();
      const result = await service.resetConfig(opts);
      config = deepClone(result.config);
      localData = deepClone(result.localData);
      status = { ...status, recovery: null, migrated: false };
      emit();
      return result;
    },
    destroy() {
      if (unsubscribeService) unsubscribeService();
      listeners.clear();
      service.destroy?.();
    }
  };
  return store;
}
