import { reactive, readonly } from 'vue';

const STORAGE_KEY = 'admin-question-prefs-v1';
const DEFAULTS = {
  autoEdit: false,
  autoMarkChecked: false,
};

const state = reactive({ ...DEFAULTS });
let loaded = false;

function readStorage() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      autoEdit: Boolean(parsed.autoEdit),
      autoMarkChecked: Boolean(parsed.autoMarkChecked),
    };
  } catch (error) {
    return { ...DEFAULTS };
  }
}

function persist() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        autoEdit: state.autoEdit,
        autoMarkChecked: state.autoMarkChecked,
      })
    );
  } catch (error) {
    // Brak localStorage — preferencje działają tylko do odświeżenia.
  }
}

function applyStoredPreferences() {
  Object.assign(state, readStorage());
}

function handleStorage(event) {
  if (event.key === STORAGE_KEY) applyStoredPreferences();
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  applyStoredPreferences();
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }
}

/**
 * Wspólne preferencje admina dla widoku pytań. Trzymane w localStorage,
 * więc nie wymagają zmian w API; działają w obrębie tej przeglądarki.
 */
export function useAdminQuestionPrefs() {
  ensureLoaded();

  function setPref(key, value) {
    if (!(key in DEFAULTS)) return;
    state[key] = Boolean(value);
    persist();
  }

  function resetPrefs() {
    Object.assign(state, DEFAULTS);
    persist();
  }

  return {
    prefs: readonly(state),
    setPref,
    resetPrefs,
  };
}

export const ADMIN_QUESTION_PREFS_KEY = STORAGE_KEY;
