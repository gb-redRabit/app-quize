# Quiz App

Aplikacja do nauki i testowania wiedzy (quizy, egzaminy, historia, statystyki, panel admina) z trybem offline i instalacją PWA.

## Stos

| Warstwa | Technologie |
| --- | --- |
| Frontend | Vue 3, Vue Router, Vuex, Vite 6, Tailwind CSS 4, Axios, Vitest, Playwright |
| Backend | Node.js, Express 4, Mongoose, JWT, bcrypt, ExcelJS, Multer, compression |
| Baza | MongoDB (Atlas lub lokalny MongoDB) |
| PWA | Service Worker, precache, kolejka offline, SSE |

## Struktura

```
app-quize/
├── backend/
│   ├── src/
│   │   ├── app.js          # Express, CORS, health check, graceful shutdown
│   │   ├── controllers/    # logika endpointów
│   │   ├── models/         # modele Mongoose
│   │   ├── routes/         # routing API
│   │   ├── services/       # grupy kategorii, backup/restore
│   │   └── utils/          # cache, sesje, walidacja
│   ├── test/               # node --test
│   └── importData.js       # seed danych (kasuje kolekcje!)
├── frontend/
│   ├── src/
│   │   ├── api/            # Axios, cache, interceptory
│   │   ├── components/     # UI, quiz, admin
│   │   ├── composables/    # logika reaktywna
│   │   ├── router/
│   │   ├── services/       # PWA, offline, synchronizacja
│   │   ├── store/          # Vuex
│   │   └── views/
│   ├── e2e/                # Playwright
│   └── vite.config.js
└── .github/workflows/      # CI + keep-alive
```

## Wymagania

- Node.js 18+
- npm
- MongoDB

## Konfiguracja

### Backend (`backend/.env`)

```env
MONGO_URI=mongodb://127.0.0.1:27017/quiz
JWT_SECRET=zmien-mnie-na-dlugi-losowy-sekret
JWT_EXPIRES_IN=7d
PORT=3000
CORS_ORIGINS=http://localhost:8080,https://twoja-domena.vercel.app
REGISTRATION_INVITE_CODE=opcjonalny-kod
ADMIN_PASSWORD=haslo-admina-do-seedu
```

### Frontend (`frontend/.env`)

```env
VITE_API_URL=http://localhost:3000/api
```

Produkcyjnie `VITE_API_URL` musi być zgodny z `connect-src` w `frontend/vercel.json` (sprawdza to `prebuild`).

## Uruchomienie

```bash
# backend
cd backend
npm install
npm run dev

# frontend (drugi terminal)
cd frontend
npm install
npm run dev
```

Domyślnie Vite: `http://localhost:8080`, API: `http://localhost:3000/api`.

### Seed danych

```bash
cd backend
ADMIN_PASSWORD=twoje-haslo node importData.js
```

`importData.js` **kasuje kolekcje** `questions`, `users`, `answer_events` i `quiz_sessions`. Konto `admin` powstaje tylko, gdy ustawisz `ADMIN_PASSWORD`.

## Testy i jakość

```bash
cd backend && npm test          # node --test
cd frontend && npm run lint
cd frontend && npm test         # Vitest
cd frontend && npx playwright test
cd frontend && npm run build
```

CI (`.github/workflows/ci.yml`): testy backendu z progiem pokrycia, lint/testy/build frontendu, kontrakt ścieżek front↔back, audyt zależności produkcyjnych oraz E2E Playwright.

## Funkcje

- quizy i egzaminy z timerem, auto-next i nawigacją klawiaturą,
- historia, statystyki, powtórki błędnych pytań,
- własny zestaw z wybranych kategorii i liczby pytań,
- import `.xlsx` oraz wklejanie tabeli z arkusza (TSV/CSV) z wykrywaniem duplikatów,
- panel admina: pytania, użytkownicy, grupy kategorii, kolejka offline, kopie bazy,
- PWA: cache pytań, praca offline, kolejka mutacji, prompt instalacji,
- SSE do odświeżania danych między kartami.

## Wdrożenie

- Frontend: Vercel (`frontend/vercel.json`).
- Backend: Render (zmienne środowiskowe jak wyżej, health check `/api/health`).
- Po wdrożeniu backendu sprawdź `/api/health` → `{ ok: true, db: "connected" }`.

## Licencja

MIT (frontend), ISC (backend).
