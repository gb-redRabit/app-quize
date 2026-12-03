/**
 * Prezentacja kolejki offline dla panelu administratora.
 * Funkcje są czyste — nie czytają localStorage ani IndexedDB.
 */

export const QUEUE_TYPE_META = {
  hquestion: { label: 'Odpowiedź', tone: 'blue' },
  history: { label: 'Wynik quizu', tone: 'green' },
  'question-create': { label: 'Nowe pytanie', tone: 'green' },
  'question-update': { label: 'Edycja pytania', tone: 'yellow' },
  'question-delete': { label: 'Usunięcie pytania', tone: 'red' },
  'import-excel': { label: 'Import Excel', tone: 'purple' },
  'import-rows': { label: 'Import z arkusza', tone: 'purple' },
  'category-groups-update': { label: 'Grupy kategorii', tone: 'blue' },
  'profile-update': { label: 'Profil', tone: 'blue' },
  'clear-history': { label: 'Czyszczenie historii', tone: 'yellow' },
  'clear-category-history': { label: 'Historia kategorii', tone: 'yellow' },
};

const UNKNOWN_TYPE = { label: 'Nieznana operacja', tone: 'gray' };

export function getQueueTypeMeta(type) {
  return QUEUE_TYPE_META[type] || UNKNOWN_TYPE;
}

export function truncateQueueText(value, maxLength = 100) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

export function formatQueueBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatQueueTimestamp(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 'nieznany czas';
  const date = new Date(number);
  if (Number.isNaN(date.getTime())) return 'nieznany czas';
  return date.toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatQueueDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/** Rozmiar wpisu liczony tak samo jak limit w `offlineQueue.trimQueue`. */
function entrySize(entry) {
  try {
    return JSON.stringify(entry).length + 1;
  } catch (error) {
    return 1;
  }
}

export function getQueueSummary(entries = []) {
  const list = Array.isArray(entries) ? entries : [];
  const byType = {};
  let bytes = 0;

  for (const entry of list) {
    const type = entry?.type || 'unknown';
    byType[type] = (byType[type] || 0) + 1;
    bytes += entrySize(entry);
  }

  return { total: list.length, bytes, byType };
}

export function describeQueueOperation(op = {}) {
  const payload = op?.payload && typeof op.payload === 'object' ? op.payload : {};
  const type = op?.type || 'unknown';
  const meta = getQueueTypeMeta(type);

  let title = meta.label;
  let detail = '';

  switch (type) {
    case 'hquestion': {
      const id = payload.id ?? payload.ID ?? '?';
      title = `Odpowiedź na pytanie #${id}`;
      detail = [
        payload.category ? `Kategoria: ${payload.category}` : '',
        payload.correct ? 'Odpowiedź poprawna' : 'Odpowiedź błędna',
      ]
        .filter(Boolean)
        .join(' · ');
      break;
    }
    case 'history': {
      const correct = Number(payload.correct) || 0;
      const wrong = Number(payload.wrong) || 0;
      const total = correct + wrong;
      const kind = payload.type === 'exam' ? 'egzaminu' : 'quizu';
      const category =
        payload.category === 'all' || !payload.category ? 'wszystkie kategorie' : payload.category;
      title = `Wynik ${kind}${total ? `: ${correct}/${total}` : ''}`;
      detail = [`Kategoria: ${category}`, formatQueueDate(payload.data)]
        .filter(Boolean)
        .join(' · ');
      break;
    }
    case 'question-create': {
      const question = truncateQueueText(payload.question, 90);
      title = `Nowe pytanie: ${question || '(bez treści)'}`;
      detail = payload.category ? `Kategoria: ${payload.category}` : 'Brak kategorii';
      break;
    }
    case 'question-update': {
      const id = payload.ID ?? payload.id ?? '?';
      const question = truncateQueueText(payload.question, 80);
      title = `Edycja pytania #${id}${question ? `: ${question}` : ''}`;
      detail = payload.category ? `Kategoria: ${payload.category}` : '';
      break;
    }
    case 'question-delete': {
      const id = payload.ID ?? payload.id ?? '?';
      title = `Usunięcie pytania #${id}`;
      break;
    }
    case 'import-excel': {
      title = `Import Excel: ${payload.name || 'plik .xlsx'}`;
      detail = payload.size
        ? `Rozmiar: ${formatQueueBytes(payload.size)} · plik zapisany lokalnie`
        : 'Plik zapisany lokalnie';
      break;
    }
    case 'import-rows': {
      const count = Number(payload.count) || 0;
      title = `Import z arkusza: ${payload.name || `${count} pytań`}`;
      detail = [
        count ? `Pytania: ${count}` : '',
        payload.size ? `Rozmiar: ${formatQueueBytes(payload.size)}` : '',
        'Dane zapisane lokalnie',
      ]
        .filter(Boolean)
        .join(' · ');
      break;
    }
    case 'category-groups-update': {
      const count = Array.isArray(payload.groups) ? payload.groups.length : 0;
      title = 'Zapis grup kategorii';
      detail = count ? `Grupy: ${count}` : 'Oczekuje na synchronizację';
      break;
    }
    case 'profile-update': {
      const changes = [];
      if (payload.option) changes.push('motyw');
      if (payload.avatar !== undefined) changes.push('awatar');
      if (payload.avatarColors) changes.push('kolor awatara');
      if (Array.isArray(payload.hiddenCategory)) changes.push('ukryte kategorie');
      if (payload.settings) changes.push('preferencje nauki');
      title = `Zmiany profilu: ${changes.join(', ') || 'profil'}`;
      break;
    }
    case 'clear-history': {
      title = 'Czyszczenie całej historii';
      break;
    }
    case 'clear-category-history': {
      const category = payload.category || 'bez kategorii';
      title = `Czyszczenie historii: ${category}`;
      break;
    }
    default:
      title = `Nieznana operacja: ${type}`;
      break;
  }

  return {
    type,
    label: meta.label,
    tone: meta.tone,
    title,
    detail,
    queuedAt: op?.queuedAt || null,
  };
}
