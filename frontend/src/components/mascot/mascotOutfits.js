import apiClient from '@/api';
import { setUser } from '@/utils/authStorage';
import { isNetworkError } from '@/utils/networkError';
import { queueProfileUpdate } from '@/services/offlineSync';
import { DWARF_VARIANTS } from './dwarfModel';

export const DEFAULT_MASCOT_OUTFIT = 'cognac';

const toHex = (num) => `#${Number(num || 0).toString(16).padStart(6, '0')}`;

export function normalizeMascotOutfit(value) {
  return Object.prototype.hasOwnProperty.call(DWARF_VARIANTS, value)
    ? value
    : DEFAULT_MASCOT_OUTFIT;
}

/**
 * Oblicza status odblokowania wszystkich strojów krasnoludka na podstawie postępów w nauce.
 * - Stroje bazowe (`cognac`, `classic`, `indigo`): odblokowane od startu.
 * - `crimson` (Karmazynowa toga): min. 5 ukończonych sesji LUB opanowanie ≥ 50% bazy pytań.
 * - `supreme` (Sędzia Najwyższy): wynik ≥ 90% w sesji (min. 5 pytań) LUB opanowanie ≥ 80% bazy.
 */
export function evaluateOutfitUnlocks({
  hquestion = [],
  history = [],
  totalQuestions = 0,
  isAdmin = false,
} = {}) {
  const correctIds = new Set();
  for (const item of hquestion || []) {
    if (item && item.correct === true && item.id != null) {
      correctIds.add(String(item.id));
    }
  }
  const masteredPercent =
    totalQuestions > 0 ? Math.min(100, Math.round((correctIds.size / totalQuestions) * 100)) : 0;

  const sessions = (history || []).filter(
    (entry) => entry && ((Number(entry.correct) || 0) + (Number(entry.wrong) || 0) > 0)
  );
  const sessionsCount = sessions.length;

  let bestScorePercent = 0;
  for (const entry of sessions) {
    const total = (Number(entry.correct) || 0) + (Number(entry.wrong) || 0);
    if (total >= 5) {
      const pct = Math.round(((Number(entry.correct) || 0) / total) * 100);
      if (pct > bestScorePercent) bestScorePercent = pct;
    }
  }

  const crimsonUnlocked = Boolean(isAdmin || sessionsCount >= 5 || masteredPercent >= 50);
  const supremeUnlocked = Boolean(isAdmin || bestScorePercent >= 90 || masteredPercent >= 80);

  const metaByKey = {
    cognac: {
      tier: 'base',
      unlocked: true,
      badge: 'Startowy',
      requirement: 'Dostępny od początku nauki',
      progressText: 'Odblokowany',
    },
    classic: {
      tier: 'base',
      unlocked: true,
      badge: 'Startowy',
      requirement: 'Dostępny od początku nauki',
      progressText: 'Odblokowany',
    },
    indigo: {
      tier: 'base',
      unlocked: true,
      badge: 'Startowy',
      requirement: 'Dostępny od początku nauki',
      progressText: 'Odblokowany',
    },
    crimson: {
      tier: 'prestige',
      unlocked: crimsonUnlocked,
      badge: crimsonUnlocked ? 'Odblokowany ★' : 'Za postępy',
      requirement: 'Ukończ 5 sesji lub opanuj 50% bazy pytań',
      progressText: `Sesje: ${Math.min(sessionsCount, 5)}/5 · Opanowane: ${masteredPercent}%/50%`,
    },
    supreme: {
      tier: 'prestige',
      unlocked: supremeUnlocked,
      badge: supremeUnlocked ? 'Odblokowany ★★' : 'Mistrzowski',
      requirement: 'Zdobądź ≥ 90% w sesji (min. 5 pytań) lub opanuj 80% bazy',
      progressText: `Rekord: ${bestScorePercent}%/90% · Opanowane: ${masteredPercent}%/80%`,
    },
  };

  return Object.keys(DWARF_VARIANTS).map((key) => {
    const palette = DWARF_VARIANTS[key];
    const meta = metaByKey[key] || {
      tier: 'base',
      unlocked: true,
      badge: 'Startowy',
      requirement: '',
      progressText: '',
    };
    return {
      key,
      label: palette.label,
      swatchJacket: toHex(palette.jacket),
      swatchAccent: toHex(palette.tie),
      swatchHatBand: toHex(palette.hatBand),
      ...meta,
    };
  });
}

/** Zapisuje wybrany strój w Vuex (`user/getUser`), `authStorage` oraz API / kolejce offline. */
export async function saveMascotOutfit(store, key) {
  const normalized = normalizeMascotOutfit(key);
  const currentUser = store.getters['user/getUser'] || {};
  const updatedUser = { ...currentUser, mascotOutfit: normalized };
  store.commit('user/SET_USER', updatedUser);
  setUser(updatedUser);

  try {
    await apiClient.put('/users/update-profile', { mascotOutfit: normalized });
  } catch (error) {
    if (isNetworkError(error)) {
      queueProfileUpdate({ mascotOutfit: normalized });
    }
  }
  return normalized;
}
