# Quiz App

Aplikacja do nauki i sprawdzania wiedzy: quizy, egzaminy, powtórki błędnych pytań, historia i statystyki — z panelem administratora, trybem offline i krasnoludkiem-prawnikiem w 3D.

Projekt pełnostackowy: **Vue 3 + Vite** na froncie, **Express + MongoDB** na backendzie, **PWA** z kolejką mutacji offline.

---

## Spis treści

- [Możliwości](#możliwości)
- [Stos technologiczny](#stos-technologiczny)
- [Architektura](#architektura)
- [Szybki start](#szybki-start)
- [Konfiguracja](#konfiguracja)
- [Testy i jakość](#testy-i-jakość)
- [Wdrożenie](#wdrożenie)
- [Kopie zapasowe](#kopie-zapasowe)
- [Bezpieczeństwo](#bezpieczeństwo)
- [Licencja](#licencja)

---

## Możliwości

### Nauka

- quizy i egzaminy z timerem, auto-next i pełną obsługą klawiatury,
- własny zestaw z wybranych kategorii i liczby pytań,
- powtórki błędnych i pominiętych pytań,
- historia sesji, statystyki i postęp w czasie,
- losowa kolejność pytań i odpowiedzi.

### Panel administratora

- CRUD pytań, kategorii, grup kategorii i użytkowników,
- import `.xlsx` oraz wklejanie tabeli z arkusza (TSV/CSV) z wykrywaniem duplikatów,
- podgląd i obsługa kolejki synchronizacji offline,
- eksport i przywracanie kopii bazy.

### Krasnoludek-prawnik 3D

- pływająca maskotka w prawym dolnym rogu (desktop), przezroczysta scena i wejście z krawędzi ekranu,
- interaktywne menu: animacje, taniec, monokl, cylinder, podrzut teczki,
- **pięć strojów** — trzy bazowe i dwie prestiżowe togi odblokowywane postępami; wybór zapisany na koncie,
- drzemka po bezczynności i reakcje na zdarzenia w aplikacji,
- kontekstowe dymki z akcją (np. „Masz 5 pytań do powtórki” → **Powtórz błędy**),
- reakcje na zdarzenia: kolejka offline, konflikty synchronizacji, zmiany w bazie,
- **zakładka „Krasnoludek” w ustawieniach**: widoczność, wersja mobilna, gadatliwość, reakcje, drzemka, pozycja/rozmiar/jakość animacji — zapisywane na koncie,
- **mini na telefonie** nad dolną nawigacją z arkuszem akcji; skrót `M` i pełna obsługa klawiaturą, dymki czytane przez czytniki ekranu,
- **paragraf dnia**, cel dzienny i seria dni nauki, odprawa przed egzaminem oraz podsumowanie quizu z najsłabszą kategorią,
- **samouczek** prowadzący przez pulpit, kategorie, quiz i historię, z możliwością pominięcia i powtórzenia,
- **personalizacja**: imię krasnoludka, muszka zamiast krawata, sezonowa czapka Mikołaja w grudniu (z przełącznikiem) i opcjonalne dźwięki akcji,
- **galeria osiągnięć** za serie dni, liczbę odpowiedzi, opanowanie bazy i wyniki egzaminów,
- tryb „Cisza”, gdy nie chcesz komentarzy,
- podczas quizu/egzaminu maskotka odchodzi za krawędź, wychyla się po błędnej odpowiedzi lub przed końcem egzaminu i wraca po wynik z reakcją.

### Offline i PWA

- Service Worker z precache i fallbackiem SPA,
- cache pytań i danych użytkownika,
- kolejka mutacji wysyłana po powrocie sieci,
- prompt instalacji aplikacji,
- SSE do odświeżania danych między kartami.

---

## Stos technologiczny

| Warstwa | Technologie |
| --- | --- |
| Frontend | Vue 3, Vue Router, Vuex, Vite 6, Tailwind CSS 4, Axios, Three.js |
| Backend | Node.js, Express 4, Mongoose, JWT, bcrypt, ExcelJS, Multer, compression |
| Baza danych | MongoDB (Atlas lub lokalny MongoDB) |
| PWA | Service Worker, precache, IndexedDB, kolejka offline, SSE |
| Testy | Vitest, Playwright, `node --test`, axe-core |

---

## Architektura

```
┌─────────────────────────┐        HTTP / SSE        ┌──────────────────┐
│  Vue 3 + Vite (PWA)     │ ───────────────────────> │  Express API     │
│  Vuex · Router · Axios  │ <─────────────────────── │  JWT · walidacja │
└─────────────────────────┘                          └────────┬─────────┘
                                                              │ Mongoose
                                                     ┌────────▼─────────┐
                                                     │     MongoDB      │
                                                     └──────────────────┘
```

```
app-quize/
├── backend/
│   ├── src/
│   │   ├── app.js          # Express, CORS, health check, graceful shutdown
│   │   ├── controllers/    # endpointy (auth, pytania, użytkownicy, backup)
│   │   ├── models/         # schematy Mongoose
│   │   ├── routes/         # routing API
│   │   ├── services/       # dane użytkownika, grupy kategorii, backup
│   │   └── utils/          # cache, sesje, walidacja, eventy
│   ├── test/               # node --test
│   └── importData.js       # seed danych (kasuje kolekcje!)
├── frontend/
│   ├── src/
│   │   ├── api/            # Axios, cache, interceptory
│   │   ├── components/     # UI, quiz, admin, maskotka 3D
│   │   ├── composables/    # logika reaktywna
│   │   ├── router/
│   │   ├── services/       # PWA, offline, synchronizacja
│   │   ├── store/          # Vuex
│   │   └── views/
│   ├── e2e/                # Playwright
│   └── vite.config.js
└── .github/workflows/      # CI, keep-alive, kopie zapasowe
```

---

## Szybki start

Wymagania: **Node.js 20.19+ lub 22.12+**, npm, MongoDB (lokalnie lub Atlas).

```bash
# 1. Backend
cd backend
npm install
npm run dev        # API: http://localhost:3000/api

# 2. Frontend (drugi terminal)
cd frontend
npm install
npm run dev        # aplikacja: http://localhost:8080
```

### Seed danych

```bash
cd backend
ADMIN_PASSWORD=twoje-haslo node importData.js
```

> `importData.js` **kasuje kolekcje** `questions`, `users`, `answer_events` i `quiz_sessions`. Konto `admin` powstaje tylko wtedy, gdy ustawisz `ADMIN_PASSWORD`.

---

## Konfiguracja

### Backend — `backend/.env`

```env
MONGO_URI=mongodb://127.0.0.1:27017/quiz
JWT_SECRET=zmien-mnie-na-dlugi-losowy-sekret
JWT_EXPIRES_IN=7d
PORT=3000
CORS_ORIGINS=http://localhost:8080
REGISTRATION_INVITE_CODE=opcjonalny-kod
ADMIN_PASSWORD=haslo-admina-do-seedu
```

### Frontend — `frontend/.env`

```env
VITE_API_URL=http://localhost:3000/api
```

Produkcyjnie `VITE_API_URL` musi być zgodny z `connect-src` w `frontend/vercel.json` — pilnuje tego skrypt `prebuild`.

---

## Testy i jakość

```bash
cd backend
npm test                 # node --test

cd ../frontend
npm run lint             # ESLint
npm test                 # Vitest
npm run e2e              # Playwright
npm run build            # build produkcyjny
```

CI (`.github/workflows/ci.yml`) uruchamia testy backendu z progiem pokrycia, lint/testy/build frontendu, kontrakt ścieżek front↔back, audyt zależności produkcyjnych oraz E2E Playwright.

---

## Wdrożenie

- **Frontend** — dowolny hosting statyczny zgodny z konfiguracją w `frontend/vercel.json` (SPA fallback, nagłówki bezpieczeństwa).
- **Backend** — Node.js z tymi samymi zmiennymi środowiskowymi co lokalnie; health check: `GET /api/health` → `{ ok: true, db: "connected" }`.
- **Baza** — MongoDB Atlas lub własny klaster; connection string trafia wyłącznie do `MONGO_URI`.

Po wdrożeniu ustaw `VITE_API_URL` w środowisku frontendu i dodaj domenę frontendu do `CORS_ORIGINS` na backendzie.

---

## Kopie zapasowe

- Ręcznie: panel admina → **Kopia bazy** → pobierz JSON (albo `GET /api/backup/export`).
- CLI: `node backend/restoreBackup.js <plik> --dry-run` / `--yes`.
- Automatycznie: workflow `.github/workflows/backup.yml` codziennie 02:15 UTC pobiera kopię przez API, szyfruje ją GPG i publikuje jako artefakt na 30 dni.

Aby włączyć automatyczne kopie, dodaj w GitHub → **Settings → Secrets and variables → Actions**:

| Sekret | Wartość |
| --- | --- |
| `BACKUP_API_URL` | `https://twoj-backend.example/api` |
| `BACKUP_ADMIN_LOGIN` | login konta admin (najlepiej dedykowane konto backup) |
| `BACKUP_ADMIN_PASSWORD` | hasło tego konta |
| `BACKUP_ENCRYPTION_PASSPHRASE` | długie, losowe hasło do GPG |

Odszyfrowanie artefaktu:

```bash
gpg --decrypt backup.json.gpg > backup.json
```

> To kopia logiczna (JSON), nie snapshot Atlasa — przy M0 nie ma wbudowanych automatycznych backupów. Artefakt zawiera dane osobowe i hashe haseł, dlatego jest szyfrowany przed uploadem. Bez `BACKUP_ENCRYPTION_PASSPHRASE` nie odzyskasz kopii — trzymaj hasło w menedżerze haseł.

---

## Bezpieczeństwo

- hasła hashowane bcryptem, sesje podpisane JWT z `tokenVersion` (wylogowanie i zmiana hasła unieważniają tokeny),
- rate limiting dla logowania, rejestracji i globalnego API,
- walidacja wejścia na backendzie (pytania, użytkownicy, ustawienia),
- CSP i nagłówki bezpieczeństwa konfigurowane na hostingu frontendu,
- kopie zapasowe szyfrowane GPG przed publikacją,
- opcjonalna rejestracja zamknięta kodem `REGISTRATION_INVITE_CODE`.

---

## Licencja

MIT (frontend), ISC (backend).
