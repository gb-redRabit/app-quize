# Quiz App — frontend

Aplikacja PWA do quizów i egzaminów: pytania z kategorii, własny zestaw, historia, statystyki, panel administratora, tryb offline i instalacja na urządzeniu.

## Stos

| Warstwa | Technologie |
| --- | --- |
| Framework | Vue 3.5 (Composition API, `<script setup>`) |
| Build | Vite 6, Tailwind CSS 4 (`@tailwindcss/vite`) |
| Stan i routing | Vuex 4, Vue Router 4 |
| HTTP | Axios (własny cache, deduplikacja, interceptory) |
| Listy | `vue-virtual-scroller` (beta) w widokach z długimi listami |
| Testy | Vitest + Vue Test Utils, Playwright, `@axe-core/playwright` |
| PWA | własny Service Worker generowany w buildzie |

## Wymagania

- Node.js 18+
- npm

## Konfiguracja (`frontend/.env`)

```env
VITE_API_URL=http://localhost:3000/api
```

- Domyślnie (bez zmiennej) kod używa `https://app-quize.onrender.com/api`.
- `npm run build` uruchamia `prebuild` → `scripts/csp-check.js`. Origin z `VITE_API_URL` musi być dozwolony w `connect-src` w `frontend/vercel.json`, inaczej build kończy się błędem.
- API URL musi być zgodny z backendowym `CORS_ORIGINS`.

## Uruchomienie

```bash
cd frontend
npm install
npm run dev      # http://localhost:8080 (strictPort)
```

Build i podgląd:

```bash
npm run build
npm run preview  # http://localhost:4173
```

## Skrypty

| Komenda | Opis |
| --- | --- |
| `npm run dev` / `serve` | Serwer deweloperski Vite na porcie `8080`. |
| `npm run build` | CSP check + build produkcyjny do `dist/` (generuje też `sw.js`). |
| `npm run preview` | Podgląd builda na porcie `4173`. |
| `npm run lint` | ESLint dla JS/Vue. |
| `npm test` | Vitest (unit). |
| `npm run test:contract` | Statyczny kontrakt front↔back — każde `apiClient.*('/...')` musi mieć trasę w backendzie. |
| `npm run e2e` | Playwright — serwuje `dist/` przez `scripts/serve-dist.js`. |
| `npm run format` | Prettier. |

E2E wymaga wcześniejszego `npm run build`. Lokalnie używa zainstalowanego Chrome, w CI — Playwright Chromium.

## Struktura

```
frontend/
├── src/
│   ├── api/            # Axios, cache GET, interceptory, obsługa 401
│   ├── assets/         # Tailwind, style
│   ├── components/     # base, dashboard, questions, quiz, history, settings, admin, layout
│   ├── composables/    # useQuestions, useUserStats, useLogout, useSidebar, useGlobalLoader
│   ├── router/         # auth, quiz, user, admin + guardy
│   ├── services/       # PWA, offline, synchronizacja pytań, refresh tokenu
│   ├── store/modules/  # user, questions, ui
│   ├── utils/          # cache IndexedDB, kolejka offline, walidacja, filtry historii
│   └── views/          # Home, Login, Register, QuizExam, History, UserPanel, Admin...
├── e2e/quiz.spec.js    # 80 testów Playwright
├── pwa/sw.template.js  # szablon Service Workera
├── scripts/            # CSP check, serwer E2E, ikony, podsumowanie CI
├── vercel.json         # nagłówki CSP i rewrites SPA
└── vite.config.js      # alias @, port 8080, generowanie sw.js
```

## Główne trasy

| Ścieżka | Widok |
| --- | --- |
| `/` | Pulpit (`HomeView`) |
| `/login`, `/register` | Logowanie / rejestracja |
| `/quiz`, `/exam` | Quiz i egzamin (`QuizExamView`) |
| `/category/:category` | Pytania kategorii (paginacja) |
| `/questions` | Wszystkie pytania |
| `/history` | Historia |
| `/user` | Panel użytkownika |
| `/duplikaty` | Duplikaty pytań (admin) |
| `/admin` | Panel administratora (8 leniwych zakładek) |
| `/admin/import/paste` | Import pytań wklejonych z arkusza |

## Kluczowe mechanizmy

### Sesja

- Token i użytkownik są w `localStorage` (PWA/offline) oraz `sessionStorage` (karta).
- `services/tokenRefresh.js` proaktywnie odświeża token, gdy zostało mu mniej niż 10 minut.
- `401` kończy sesję — nie ma retry z wygasłym tokenem. Po `401` użytkownik wraca do logowania.
- Wylogowanie woła `POST /auth/logout` (unieważnia `tokenVersion`), czyści sesję, cache użytkownika, kolejkę offline i pliki offline.

### Offline i PWA

- `utils/questionsCache.js` — replika pytań w IndexedDB (`quiz-cache`).
- `services/questionsSync.js` — wersja bazy, delta `upsert`/`delete`, pełny snapshot przy operacjach masowych.
- `utils/offlineQueue.js` — kolejka mutacji w `localStorage` (`offline-queue-v1`).
- `services/offlineSync.js` — wysyłka kolejki; `401/403/429` zatrzymują flush bez utraty operacji.
- `services/offlineFiles.js` — pliki (np. importy) w IndexedDB (`quiz-offline-files`).
- Service Worker precache'uje wszystkie chunki; stare chunki po wdrożeniu powodują kontrolowane przeładowanie.

### Cache API

- GET-y w produkcji są cache'owane z TTL zależnym od endpointu i deduplikowane.
- Cache jest ograniczony do 200 wpisów; mutacje go czyszczą.

## Testy

```bash
npm test                     # Vitest, 185 testów
npm run test:contract        # kontrakt ścieżek API front↔back
npm run build && npm run e2e # Playwright, 80 testów
npm run lint
```

E2E pokrywają m.in. logowanie, quiz/egzamin, klawiaturę, offline, kolejkę, import, konflikty `409`, PWA, stare chunki i axe WCAG.

## Wdrożenie (Vercel)

- Build: `npm run build`, katalog `dist/`.
- `VITE_API_URL` musi wskazywać backend i być zgodny z CSP.
- `vercel.json` ustawia nagłówki bezpieczeństwa i fallback SPA.
