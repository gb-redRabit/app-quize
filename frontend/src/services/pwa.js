import { ref } from 'vue';

/**
 * Stan aktualizacji PWA. `updateAvailable` ustawiane, gdy nowy Service Worker
 * jest zainstalowany i czeka na aktywację (nowa wersja aplikacji).
 */
export const updateAvailable = ref(false);

/**
 * Prompt instalacji PWA. `installPromptAvailable` pochodzi z
 * `beforeinstallprompt`, a `iosInstallHint` to ręczna podpowiedź dla Safari
 * na iOS (ta przeglądarka nie wysyła tego zdarzenia).
 */
export const installPromptAvailable = ref(false);
export const iosInstallHint = ref(false);

const INSTALL_DISMISS_KEY = 'pwa-install-dismissed-v1';
const INSTALL_DISMISS_MS = 14 * 24 * 60 * 60 * 1000;

let waitingWorker = null;
let deferredInstallPrompt = null;
let installStarted = false;
let started = false;
let refreshing = false;

function markWaiting(worker) {
  if (!worker) return;
  waitingWorker = worker;
  updateAvailable.value = true;
}

/** Wymusza aktywację nowego Service Workera; przeładowanie robi `controllerchange`. */
export function applyUpdate() {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    return;
  }
  window.location.reload();
}

export function dismissUpdate() {
  updateAvailable.value = false;
}

function isStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    window.navigator.standalone === true
  );
}

function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  // iPadOS 13+ podaje się za Makintosha, ale ma dotyk.
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export function isInstallDismissed() {
  if (typeof localStorage === 'undefined') return false;
  try {
    const dismissedAt = Number(localStorage.getItem(INSTALL_DISMISS_KEY));
    return Number.isFinite(dismissedAt) && Date.now() - dismissedAt < INSTALL_DISMISS_MS;
  } catch (error) {
    return false;
  }
}

export function dismissInstallPrompt() {
  installPromptAvailable.value = false;
  iosInstallHint.value = false;
  try {
    localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
  } catch (error) {
    // Brak miejsca — banner po prostu wróci przy następnej wizycie.
  }
}

/** Pokazuje natywny prompt instalacji; zwraca wynik wyboru użytkownika. */
export async function promptInstall() {
  if (!deferredInstallPrompt) return null;
  const event = deferredInstallPrompt;
  deferredInstallPrompt = null;

  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (choice?.outcome === 'accepted') {
      installPromptAvailable.value = false;
      iosInstallHint.value = false;
    } else {
      dismissInstallPrompt();
    }
    return choice?.outcome || 'dismissed';
  } catch (error) {
    console.warn('Nie udało się pokazać promptu instalacji:', error);
    dismissInstallPrompt();
    return 'dismissed';
  }
}

/**
 * Rejestruje prompt instalacji (Android/Chrome) i podpowiedź iOS.
 * Wywoływane raz z `main.js`, niezależnie od rejestracji Service Workera.
 */
export function initInstallPrompt() {
  if (installStarted || typeof window === 'undefined') return;
  installStarted = true;

  if (isStandalone() || isInstallDismissed()) return;

  if (import.meta.env.PROD && isIosDevice()) {
    iosInstallHint.value = true;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installPromptAvailable.value = true;
    iosInstallHint.value = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installPromptAvailable.value = false;
    iosInstallHint.value = false;
  });
}

/**
 * Rejestruje Service Workera i wykrywa nową wersję. Wywoływane raz z `main.js`.
 * Nie robi nic poza produkcją lub bez wsparcia przeglądarki.
 */
export function setupPWA({ checkIntervalMs = 60 * 60 * 1000 } = {}) {
  if (started) return;
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  started = true;

  let hasController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Pierwsza instalacja: SW przejmuje kontrolę, ale nie ma czego przeładowywać.
    if (!hasController) {
      hasController = true;
      return;
    }
    if (refreshing) return;
    // Nie przerywamy quizu/egzaminu — postęp jest zapisany, ale reload
    // w trakcie pytania tylko denerwuje. Pokażemy pasek „Nowa wersja”.
    if (/^\/(quiz|exam)(\/|$)/.test(window.location.pathname)) {
      // Nowy SW już działa — pasek ma po prostu przeładować stronę.
      waitingWorker = null;
      updateAvailable.value = true;
      return;
    }
    refreshing = true;
    window.location.reload();
  });

  const registerServiceWorker = async () => {
    try {
      const registration = await navigator.serviceWorker.register(
        `${import.meta.env.BASE_URL}sw.js`
      );

      // Aktualizacja mogła zostać pobrana przed otwarciem tej karty.
      // Czekający worker aktywujemy od razu na starcie — użytkownik nie musi
      // klikać „Odśwież”, a `controllerchange` przeładuje stronę raz, zanim
      // zacznie pracę. W trakcie sesji nowa wersja nadal tylko czeka.
      if (registration.waiting && navigator.serviceWorker.controller) {
        markWaiting(registration.waiting);
        applyUpdate();
        return;
      }

      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          // `controller` istnieje tylko przy aktualizacji (nie przy pierwszej instalacji).
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            markWaiting(worker);
          }
        });
      });

      // Cykliczne sprawdzanie nowej wersji (przy długo otwartej karcie).
      if (checkIntervalMs > 0) {
        setInterval(() => {
          registration.update().catch(() => {});
        }, checkIntervalMs);
      }
    } catch (error) {
      console.warn('Nie udało się zarejestrować service workera:', error);
    }
  };

  // `setupPWA` bywa wołane po zdarzeniu `load` (np. po wolnym `initUser`) —
  // wtedy sam listener nigdy by nie zadziałał i PWA pozostałaby niezarejestrowana.
  if (document.readyState === 'complete') {
    void registerServiceWorker();
  } else {
    window.addEventListener('load', registerServiceWorker, { once: true });
  }
}
