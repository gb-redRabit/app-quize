import { computed } from 'vue';
import { useStore } from 'vuex';
import apiClient from '@/api';
import { setUser } from '@/utils/authStorage';
import { isNetworkError } from '@/utils/networkError';
import { queueProfileUpdate } from '@/services/offlineSync';

/** Domyślne ustawienia krasnoludka — używane też przez backend do walidacji. */
export const DEFAULT_MASCOT_SETTINGS = {
  visible: true,
  mobile: true,
  name: 'Mecenas',
  seasonal: true,
  sound: false,
  accessories: { bowTie: false },
  verbosity: 'normal',
  reactions: {
    peeks: true,
    hints: true,
    routeActions: true,
    idleSleep: true,
    greeting: true,
  },
  sleepAfter: 2,
  appearance: {
    position: 'right',
    size: 'md',
    quality: 'full',
  },
};

export const MASCOT_VERBOSITY_OPTIONS = [
  {
    id: 'chatty',
    label: 'Rozmowny',
    description: 'Wszystkie dymki, podpowiedzi i komentarze.',
  },
  {
    id: 'normal',
    label: 'Normalny',
    description: 'Tylko ważne rzeczy: wynik, powtórka, synchronizacja.',
  },
  {
    id: 'gestures',
    label: 'Tylko gesty',
    description: 'Animacje bez dymków.',
  },
  {
    id: 'silent',
    label: 'Cisza',
    description: 'Bez dymków i automatycznych reakcji — tylko spokojny idle.',
  },
];

export const MASCOT_SLEEP_OPTIONS = [
  { value: 1, label: '1 minuta' },
  { value: 2, label: '2 minuty' },
  { value: 5, label: '5 minut' },
];

const VERBOSITIES = new Set(MASCOT_VERBOSITY_OPTIONS.map((item) => item.id));
const SLEEP_VALUES = new Set(MASCOT_SLEEP_OPTIONS.map((item) => item.value));
const POSITIONS = new Set(['right', 'left']);
const SIZES = new Set(['sm', 'md', 'lg']);
const QUALITIES = new Set(['full', 'eco', 'static']);

/** Scala częściowe ustawienia z domyślnymi i odrzuca nieznane wartości. */
export function normalizeMascotSettings(value = {}) {
  const reactions = value?.reactions || {};
  const appearance = value?.appearance || {};
  const accessories = value?.accessories || {};
  const sleepAfter = Number(value?.sleepAfter);
  const rawName = typeof value?.name === 'string' ? value.name.trim() : '';

  return {
    visible: value?.visible !== false,
    mobile: value?.mobile !== false,
    name: rawName ? rawName.slice(0, 24) : DEFAULT_MASCOT_SETTINGS.name,
    seasonal: value?.seasonal !== false,
    sound: value?.sound === true,
    accessories: { bowTie: accessories.bowTie === true },
    verbosity: VERBOSITIES.has(value?.verbosity)
      ? value.verbosity
      : DEFAULT_MASCOT_SETTINGS.verbosity,
    reactions: {
      peeks: reactions.peeks !== false,
      hints: reactions.hints !== false,
      routeActions: reactions.routeActions !== false,
      idleSleep: reactions.idleSleep !== false,
      greeting: reactions.greeting !== false,
    },
    sleepAfter: SLEEP_VALUES.has(sleepAfter) ? sleepAfter : DEFAULT_MASCOT_SETTINGS.sleepAfter,
    appearance: {
      position: POSITIONS.has(appearance.position)
        ? appearance.position
        : DEFAULT_MASCOT_SETTINGS.appearance.position,
      size: SIZES.has(appearance.size) ? appearance.size : DEFAULT_MASCOT_SETTINGS.appearance.size,
      quality: QUALITIES.has(appearance.quality)
        ? appearance.quality
        : DEFAULT_MASCOT_SETTINGS.appearance.quality,
    },
  };
}

/**
 * Reaktywne ustawienia krasnoludka: odczyt z Vuexa + zapis na koncie.
 * `save(patch)` scala zmiany i wysyła je przez `update-profile` (offline → kolejka).
 */
export function useMascotSettings() {
  const store = useStore();

  const settings = computed(() =>
    normalizeMascotSettings(store.getters['user/getUser']?.mascotSettings || {})
  );

  async function save(patch = {}) {
    const current = settings.value;
    const next = normalizeMascotSettings({
      ...current,
      ...patch,
      reactions: { ...current.reactions, ...(patch.reactions || {}) },
      appearance: { ...current.appearance, ...(patch.appearance || {}) },
      accessories: { ...current.accessories, ...(patch.accessories || {}) },
    });

    const currentUser = store.getters['user/getUser'] || {};
    const updatedUser = { ...currentUser, mascotSettings: next };
    store.commit('user/SET_USER', updatedUser);
    setUser(updatedUser);

    try {
      await apiClient.put('/users/update-profile', { mascotSettings: next });
    } catch (error) {
      if (isNetworkError(error)) queueProfileUpdate({ mascotSettings: next });
    }
    return next;
  }

  return { settings, save };
}
