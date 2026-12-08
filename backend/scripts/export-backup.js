#!/usr/bin/env node
/**
 * Pobiera kopię logiczną bazy przez publiczne API (admin) i zapisuje ją do pliku.
 * Używane przez workflow .github/workflows/backup.yml; sekrety tylko z env.
 *
 * Wymagane zmienne:
 *   BACKUP_API_URL          np. https://app-quize.onrender.com/api
 *   BACKUP_ADMIN_LOGIN      login konta z rolą admin
 *   BACKUP_ADMIN_PASSWORD   hasło tego konta
 * Opcjonalne:
 *   BACKUP_OUTPUT           ścieżka pliku (domyślnie quiz-backup.json)
 */
const fs = require("node:fs/promises");

const API_URL = String(process.env.BACKUP_API_URL || "").replace(/\/+$/, "");
const LOGIN = process.env.BACKUP_ADMIN_LOGIN;
const PASSWORD = process.env.BACKUP_ADMIN_PASSWORD;
const OUTPUT = process.env.BACKUP_OUTPUT || "quiz-backup.json";
const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

function fail(message) {
  console.error(`Błąd: ${message}`);
  process.exit(1);
}

async function request(url, options) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const details = body.replace(/\s+/g, " ").slice(0, 200);
    throw new Error(`${options?.method || "GET"} ${url} -> ${response.status} ${details}`);
  }
  return response;
}

async function main() {
  if (!API_URL || !LOGIN || !PASSWORD) {
    fail("ustaw BACKUP_API_URL, BACKUP_ADMIN_LOGIN i BACKUP_ADMIN_PASSWORD");
  }

  const loginResponse = await request(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: LOGIN, password: PASSWORD }),
  });
  const { token } = await loginResponse.json();
  if (!token) fail("logowanie nie zwróciło tokenu");

  const exportResponse = await request(`${API_URL}/backup/export`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const buffer = Buffer.from(await exportResponse.arrayBuffer());
  if (buffer.length === 0) fail("eksport zwrócił pusty plik");

  await fs.writeFile(OUTPUT, buffer, { mode: 0o600 });
  console.log(`Kopia zapisana: ${OUTPUT} (${buffer.length} B)`);
}

main().catch((error) => fail(error.message));
