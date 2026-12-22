# Quiz App — backend

REST API aplikacji quizowej: pytania, kategorie, użytkownicy, historia, statystyki, import/eksport Excela, kopie zapasowe i synchronizacja PWA (wersje, delty, SSE).

## Stos

| Warstwa | Technologie |
| --- | --- |
| Runtime | Node.js 20.19+, Express 4 |
| Baza | MongoDB 4.4+ + Mongoose 9 |
| Auth | JWT (`jsonwebtoken`), `bcrypt`, `tokenVersion` |
| Pliki | ExcelJS (`.xlsx`), Multer (upload w pamięci) |
| Inne | `compression`, `dotenv`, własny rate limiter |

Agenda i `express-rate-limit` nie są używane — operacje wykonują się synchronicznie w procesie.

## Wymagania

- Node.js 20.19+
- MongoDB 4.4+ (lokalny lub Atlas)

## Konfiguracja (`backend/.env`)

| Zmienna | Wymagana | Opis |
| --- | --- | --- |
| `MONGO_URI` | tak | Connection string MongoDB. |
| `JWT_SECRET` | tak | Długi losowy sekret. Brak = proces kończy pracę. |
| `JWT_EXPIRES_IN` | nie | Czas życia tokenu, domyślnie `7d`. |
| `PORT` | nie | Port HTTP, domyślnie `3000`. |
| `CORS_ORIGINS` | nie | Lista originów po przecinku. Domyślnie `https://quize-tawny.vercel.app` i `http://localhost:8080`. |
| `REGISTRATION_INVITE_CODE` | nie | Jeśli ustawione, rejestracja wymaga kodu. |
| `ADMIN_PASSWORD` | nie | Używane wyłącznie przez `importData.js` do utworzenia konta admina. |

`app.js` przerywa start, gdy brakuje `MONGO_URI` lub `JWT_SECRET`.

## Uruchomienie

```bash
cd backend
npm install
npm run dev      # nodemon
# lub
npm start        # node src/app.js
```

Health check: `GET /api/health` → `{ ok, db, uptime }` (`200` gdy baza połączona, `503` gdy nie).

## Skrypty

| Komenda | Opis |
| --- | --- |
| `npm start` | Start produkcyjny. |
| `npm run dev` | Start z `nodemon`. |
| `npm run lint` | ESLint (flat config). |
| `npm test` | `node --test` — testy jednostkowe (auto-discovery). |
| `npm run test:coverage` | Testy z progiem pokrycia: 55% linii, 45% funkcji, 65% gałęzi. |

CI używa `test:coverage` oraz `npm audit --omit=dev --audit-level=high`.

## Struktura

```
backend/
├── src/
│   ├── app.js              # Express, CORS, limity, health, graceful shutdown
│   ├── config/database.js  # połączenie z MongoDB
│   ├── controllers/        # auth, users, questions, backup
│   ├── middleware/         # authMiddleware, rateLimit
│   ├── models/             # Question, User, AnswerEvent, QuizSession, CategoryGroup, Meta, Stats, QuestionChange
│   ├── routes/             # auth, users, questions, stats, events (SSE), backup, categoryGroups
│   ├── services/           # userData, categoryGroups, backupFormat, backupRestore
│   └── utils/              # cache, events, sesje, wersje pytań, walidacja, Excel
├── test/                   # node:test
├── data/                   # przykładowe dane do seedu (bez haseł)
├── importData.js           # seed danych — kasuje kolekcje!
└── eslint.config.js
```

## API — skrót

Wszystkie trasy poza `/api/health`, `/api/auth/*` i `GET /api/questions/version` wymagają `Authorization: Bearer <token>`.

| Grupa | Najważniejsze endpointy |
| --- | --- |
| Auth | `POST /api/auth/register`, `/login`, `/logout`, `/logout-all`, `/refresh` |
| Pytania | `GET /api/questions` (paginacja, `?ids=`), `GET /all` (duplikaty, admin), `POST /`, `PUT /:id`, `DELETE /:id` |
| Import/eksport | `GET /api/questions/export/excel`, `POST /import/excel`, `POST /import/rows`, `POST /clear` |
| Synchronizacja PWA | `GET /api/questions/version` (publiczne), `/snapshot`, `/changes?since=` |
| Kategorie | `GET/DELETE /api/questions/category/:category`, `GET /api/questions/ids`, `GET /search` |
| Statystyki | `GET /api/stats` |
| Użytkownicy | `GET /api/users/me`, `/history`, `/hquestion`, `/stats` (admin), `POST /api/users` (admin), `PUT /update-profile`, `/clear-category`, `DELETE /me`, `DELETE /:id` (admin) |
| Grupy kategorii | `GET/PUT /api/category-groups` |
| SSE | `GET /api/events` — `questions-changed`, `user-updated` |
| Kopie zapasowe | `GET /api/backup/export`, `POST /api/backup/restore` (admin + hasło + fraza `PRZYWRÓĆ`) |

### Synchronizacja pytań

- `GET /questions/version` zwraca `{ version, updatedAt, count }`.
- `GET /questions/changes?since=` zwraca deltę `upsert`/`delete`.
- Operacje masowe (`clear`, `import`, `import-rows`, `delete-category`, `bulk`, wpisy bez `ID`) wymuszają `full: true` — klient musi pobrać pełny snapshot.
- `GET /questions/snapshot` zwraca pełną bazę pytań dla IndexedDB.

## Bezpieczeństwo i limity

- JWT w nagłówku `Authorization`; `tokenVersion` unieważnia tokeny po `logout`, `logout-all` i restore.
- Rate limiting: login `10/15 min`, rejestracja `5/h`, zmiana hasła `10/15 min`, usunięcie konta `5/15 min`, restore `5/15 min`, globalny `/api` `300/min/IP`.
- Limity body: `512 KB` globalnie, `32 MB` dla `POST /questions/import/rows` (do 30k wierszy).
- Uploady: `.xlsx` do `25 MB`, kopie `.json` do `64 MB` (baza do 30k pytań).
- Import Excela: limit `160 MB` po rozpakowaniu (ochrona przed zip-bombą) i `35 000` wierszy na arkusz (obsługa bazy do 30 000 pytań).
- CORS tylko dla jawnej listy originów; `Vary: Origin`.
- SSE: maks. `100` strumieni globalnie i `5` na użytkownika; heartbeat co `25 s` i weryfikacja `tokenVersion`.
- Walidacja typów wejścia (m.in. `correct: boolean`, `category: string`) i białe listy pól historii.

## Kopie zapasowe

- Eksport: `GET /api/backup/export` — plik JSON z pytaniami, użytkownikami, odpowiedziami, sesjami i grupami kategorii. Zawiera dane osobowe i hashe haseł — przechowuj bezpiecznie.
- Restore: `POST /api/backup/restore` z plikiem, hasłem administratora i frazą `PRZYWRÓĆ`.
- Restore waliduje wszystkie dokumenty i unikalność kluczy **przed** usunięciem danych, robi snapshot kolekcji i próbuje przywrócić go po błędzie. To nie jest transakcja MongoDB — przy dużych bazach rób kopię przed restore.
- Po restore `tokenVersion` wszystkich użytkowników rośnie, a klienci PWA dostają sygnał pełnego snapshotu.

## Seed danych

```bash
cd backend
ADMIN_PASSWORD=twoje-haslo node importData.js
```

`importData.js` **kasuje** kolekcje `questions`, `users`, `answer_events` i `quiz_sessions`. Konto `admin` powstaje tylko, gdy ustawisz `ADMIN_PASSWORD`. Po seedzie statystyki są przeliczane, a wersja pytań rośnie (klienci PWA pobierają pełny snapshot).

## Testy

```bash
npm test        # 80 testów jednostkowych (node:test)
npm run lint
```

CI (`.github/workflows/ci.yml`) uruchamia testy backendu, lint/testy/build frontendu i E2E Playwright.

## Wdrożenie (Render)

- Build: `npm install` w `backend/`.
- Start: `npm start`.
- Zmienne: `MONGO_URI`, `JWT_SECRET`, opcjonalnie `JWT_EXPIRES_IN`, `CORS_ORIGINS`, `REGISTRATION_INVITE_CODE`.
- Health check: `/api/health` (używany też przez keep-alive).
