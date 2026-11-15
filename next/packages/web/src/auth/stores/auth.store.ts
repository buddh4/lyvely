import { defineStore } from 'pinia';
import { localStorageManager, sessionStorageManager, v2, type Account } from '../../core';
import { usePageStore } from '../../ui';
import { useI18nStore } from '../../i18n';
import { computed, nextTick, ref, watch } from 'vue';
import { get } from 'lodash-es';
import { useAppConfigStore } from '../../app-config';

/** Set while signed in, so a reload knows to load the account. The session itself is a cookie. */
export const storedVid = localStorageManager.getStoredValue('visitorId');
export const logoutToken = localStorageManager.getStoredValue('logoutToken');

export const useAuthStore = defineStore('user-auth', () => {
  const user = ref<Account>();
  // Unfortunately this is a bit misleading, since visitors are considered as non-authenticated users
  // But per definition all users are visitors
  const visitorId = ref<string | undefined>(<string | undefined>storedVid.getValue());
  const i18nStore = useI18nStore();

  const isAuthenticated = computed(() => !!visitorId.value);

  /** Loads the account after the server started a session, e.g. after login or registration. */
  async function handleLogin() {
    clear();
    const account = await v2().core.account.get();
    await setUser(account);
    setVid(account.id);
  }

  function onSwitchAuthState(handler: (isAuthenticated: boolean) => void) {
    watch(isAuthenticated, (isAuthenticated, wasAuthenticated) => {
      if (isAuthenticated !== wasAuthenticated) handler(isAuthenticated);
    });
  }

  /** Rejects with an `UNAUTHORIZED` error if the session expired. */
  async function loadUser() {
    const account = await v2().core.account.get();
    await setUser(account);
    return account;
  }

  async function logout(redirect = true) {
    try {
      if (redirect) usePageStore().setShowAppLoader(true);
      await v2().core.auth.logout();
      clear();
    } catch (e) {
      console.error(e);
      clear();
      // The logout route retries it on the next navigation.
      logoutToken.setValue('1');
    }

    if (redirect) {
      // We use document.location instead of router here in order to force all stores to be cleared
      await nextTick();
      document.location = '/';
    }
  }

  /** A user setting by its path, e.g. `calendar.weekStart`. */
  function getSetting<TResult = any>(key: string, defaultValue: TResult): TResult;
  function getSetting<TResult = any>(key: string, defaultValue?: undefined): TResult | undefined;
  function getSetting<TResult = any>(key: string, defaultValue?: TResult): TResult | undefined {
    return get(user.value?.settings, key, defaultValue) as TResult | undefined;
  }

  function clear() {
    useAuthStore().$reset();
    setVid(undefined);
    logoutToken.setValue(undefined);
    localStorageManager.clear();
    sessionStorageManager.clear();
  }

  function hasLogoutToken() {
    return logoutToken.getValue() === '1';
  }

  function setVid(vid?: string) {
    visitorId.value = vid;
    storedVid.setValue(vid);
  }

  function getVid() {
    return visitorId.value;
  }

  /** Users who didn't choose a language or timezone keep the browser's. */
  async function setUser(account: Account) {
    user.value = account;

    if (account.locale) {
      await i18nStore.setActiveLocale(account.locale);
    } else {
      account.locale = i18nStore.locale;
    }

    if (account.timezone) {
      i18nStore.setTimezone(account.timezone);
    } else {
      account.timezone = i18nStore.timezone;
    }
  }

  async function setUserLocale(locale: string) {
    if (user.value) {
      user.value.locale = locale;
    }

    return i18nStore.setActiveLocale(locale);
  }

  function isVisitorModeEnabled() {
    return !!useAppConfigStore().config?.visitors.enabled;
  }

  return {
    user,
    visitorId,
    getVid,
    setUserLocale,
    hasLogoutToken,
    getSetting,
    isAuthenticated,
    isVisitorModeEnabled,
    handleLogin,
    logout,
    loadUser,
    onSwitchAuthState,
  };
});
