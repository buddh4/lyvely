import { defineStore } from 'pinia';
import { ref } from 'vue';
import { loadingStatus, useStatus, useEventBus, v2, type AppConfig } from '../core';

type ConfigKey = keyof AppConfig;
type ConfigValue<T extends ConfigKey> = AppConfig[T];

export type AppConfigEvents = {
  'app-config.loaded': AppConfig;
};

export const useAppConfigStore = defineStore('app-config', () => {
  const config = ref<AppConfig>();
  const status = useStatus();

  async function loadConfig() {
    return loadingStatus(v2().core.app.config(), status).then(setConfig);
  }

  function setConfig(cfg: AppConfig) {
    config.value = cfg;
    useEventBus<AppConfigEvents>().emit('app-config.loaded', cfg);
  }

  function get<T extends ConfigKey>(
    cfg: T,
    defaultValue: NonNullable<ConfigValue<T>>
  ): NonNullable<ConfigValue<T>>;
  function get<T extends ConfigKey>(cfg: T, defaultValue?: undefined): ConfigValue<T> | undefined;
  function get<T extends ConfigKey>(
    cfg: T,
    defaultValue?: ConfigValue<T>
  ): ConfigValue<T> | undefined {
    return config.value?.[cfg] ?? defaultValue;
  }

  return {
    get,
    config,
    loadConfig,
    ...status,
  };
});
