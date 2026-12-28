const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const fs = require('node:fs');

/**
 * E2E na spreparowanym API (bez bazy i bez mutowania produkcji).
 * Sprawdza: logowanie → Home → quiz → podsumowanie → ponowny start.
 */

const user = {
  _id: 'u1',
  login: 'admin',
  rola: 'admin',
  avatar: 0,
  avatarColors: '#416AFF',
  option: 'light',
  mascotOutfit: 'cognac',
  mascotSettings: {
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
    appearance: { position: 'right', size: 'md', quality: 'full' },
  },
  hiddenCategory: [],
  history: [],
  hquestion: [],
  settings: { autoNext: true, showDescriptions: true, examLength: 120 },
};

const questions = [
  {
    ID: 1,
    question: 'E2E: stolica Polski?',
    answer_a: { answer: 'Warszawa', isCorret: true },
    answer_b: { answer: 'Kraków', isCorret: false },
    answer_c: { answer: 'Gdańsk', isCorret: false },
    category: 'E2E',
    description: 'test',
    updatedAt: '2026-11-25T10:00:00.000Z',
  },
  {
    ID: 2,
    question: 'E2E: 2 + 2 = ?',
    answer_a: { answer: '3', isCorret: false },
    answer_b: { answer: '4', isCorret: true },
    answer_c: { answer: '5', isCorret: false },
    category: 'E2E',
    description: 'test',
    updatedAt: '2026-11-25T10:00:00.000Z',
  },
];

function json(body, status = 200) {
  return { status, contentType: 'application/json', body: JSON.stringify(body) };
}

async function mockApi(page) {
  const mockUsers = [
    {
      _id: 'u1',
      login: 'admin',
      rola: 'admin',
      avatar: 0,
      avatarColors: '#416AFF',
      answersCount: 5,
      correctAnswers: 4,
      historyCount: 1,
      lastActivity: '2026-11-24T10:00:00.000Z',
    },
  ];

  const usersStats = () => {
    const totals = mockUsers.reduce(
      (acc, item) => {
        acc.answers += item.answersCount || 0;
        acc.correct += item.correctAnswers || 0;
        acc.quizzes += item.historyCount || 0;
        if (item.rola === 'admin') acc.admins += 1;
        return acc;
      },
      { users: mockUsers.length, admins: 0, answers: 0, correct: 0, quizzes: 0, questions: 2 }
    );
    totals.accuracy = totals.answers ? Math.round((totals.correct / totals.answers) * 100) : 0;
    return { users: mockUsers, totals };
  };

  let mockGroups = [
    { key: 'egzaminy', name: 'Egzaminy', order: 0, isFallback: false, categories: [] },
    { key: 'pozostale', name: 'Pozostałe', order: 1, isFallback: true, categories: [] },
    {
      key: 'testy-prawnicze',
      name: 'Testy prawnicze',
      order: 2,
      isFallback: false,
      categories: [],
    },
  ];

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, '');

    if (path === '/auth/login') {
      return route.fulfill(json({ token: 'e2e-token', user }));
    }
    if (path === '/auth/refresh') {
      return route.fulfill(json({ token: 'e2e-token' }));
    }
    if (path === '/users/me') {
      return route.fulfill(json(user));
    }
    if (path === '/users/stats') {
      return route.fulfill(json(usersStats()));
    }
    if (path === '/users' && method === 'POST') {
      const body = request.postDataJSON() || {};
      const created = {
        _id: `u${mockUsers.length + 1}`,
        login: body.login,
        rola: body.rola || 'user',
        avatar: 0,
        avatarColors: '#416AFF',
        answersCount: 0,
        correctAnswers: 0,
        historyCount: 0,
        lastActivity: null,
      };
      mockUsers.push(created);
      return route.fulfill(json(created, 201));
    }
    if (path.startsWith('/users/') && method === 'DELETE') {
      const id = path.split('/').pop();
      const index = mockUsers.findIndex((item) => item._id === id);
      if (index >= 0) mockUsers.splice(index, 1);
      return route.fulfill(json({ success: true }));
    }
    if (path === '/users/history') {
      return route.fulfill(json([]));
    }
    if (path === '/users/hquestion') {
      return route.fulfill(json([]));
    }
    if (path === '/users/update-profile') {
      return route.fulfill(json(user));
    }
    if (path === '/backup/export') {
      return route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'content-disposition': 'attachment; filename="quiz-backup-test.json"',
          'access-control-allow-origin': '*',
          'access-control-expose-headers': 'Content-Disposition',
        },
        body: JSON.stringify({
          format: 'quiz-app-backup',
          formatVersion: 1,
          counts: { questions: 2, users: 1 },
          collections: {
            questions: questions,
            users: [user],
            answer_events: [],
            quiz_sessions: [],
          },
        }),
      });
    }
    if (path === '/backup/restore' && method === 'POST') {
      return route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'access-control-allow-origin': '*',
        },
        body: JSON.stringify({
          success: true,
          restored: { questions: 2, users: 1, answer_events: 0, quiz_sessions: 0 },
          version: Date.now(),
        }),
      });
    }
    if (path === '/stats') {
      return route.fulfill(
        json({
          categories: [{ name: 'E2E', count: 2 }],
          totalQuestions: 2,
          updatedAt: new Date().toISOString(),
        })
      );
    }
    if (path === '/category-groups') {
      if (method === 'PUT') {
        const body = request.postDataJSON() || {};
        mockGroups = Array.isArray(body.groups) ? body.groups : mockGroups;
      }
      return route.fulfill(json({ groups: mockGroups, updatedAt: new Date().toISOString() }));
    }
    if (path === '/questions/version') {
      return route.fulfill(json({ version: 1, count: 2, updatedAt: new Date().toISOString() }));
    }
    if (path === '/questions/snapshot') {
      return route.fulfill(
        json({ version: 1, count: 2, updatedAt: new Date().toISOString(), questions })
      );
    }
    if (path === '/questions/import/excel' && method === 'POST') {
      return route.fulfill(json({ added: 2, skipped: 0, durationMs: 5 }));
    }
    if (path === '/questions/import/rows' && method === 'POST') {
      const body = request.postDataJSON() || {};
      const rows = Array.isArray(body.rows) ? body.rows : [];
      return route.fulfill(
        json({ added: rows.length, ids: rows.map((_, index) => 100 + index), durationMs: 5 })
      );
    }
    if (path === '/questions') {
      return route.fulfill(json({ questions }));
    }
    if (path.startsWith('/questions/category/')) {
      if (url.searchParams.get('idsOnly') === '1') {
        return route.fulfill(json({ ids: questions.map((q) => q.ID) }));
      }
      return route.fulfill(json(questions));
    }
    if (path === '/events') {
      // SSE nie jest potrzebne w E2E — przerywamy strumień.
      return route.abort();
    }

    return route.fulfill(json({}));
  });
}

async function login(page) {
  await page.goto('/login');
  await page.locator('#login').fill('admin');
  await page.locator('#password').fill('admin');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page.getByRole('heading', { name: /Cześć/ })).toBeVisible();
}

/** Emuluje offline i czeka, aż przeglądarka zgłosi to w navigator.onLine. */
async function goOffline(page, context) {
  await context.setOffline(true);
  await page
    .waitForFunction(() => navigator.onLine === false, null, { timeout: 5000 })
    .catch(() => {});
}

/**
 * Wypełnia pole i upewnia się, że wartość trafiła do właściwego elementu.
 * Zabezpiecza przed wyścigiem autofokusa w modalach.
 */
async function fillAndVerify(locator, value) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await locator.fill(value);
    if ((await locator.inputValue().catch(() => null)) === value) return;
  }
  await expect(locator).toHaveValue(value);
}

async function answerAllCorrectly(page) {
  for (let i = 0; i < 5; i += 1) {
    if (
      await page
        .getByRole('heading', { name: 'Podsumowanie testu' })
        .isVisible()
        .catch(() => false)
    ) {
      return;
    }

    // Odpowiedzi są tasowane — szukamy po treści, nie po literze.
    if (
      await page
        .getByRole('heading', { name: /E2E: stolica Polski/ })
        .isVisible()
        .catch(() => false)
    ) {
      await page.getByRole('button', { name: /^\w\s*Warszawa$/ }).click();
    } else if (
      await page
        .getByRole('heading', { name: /E2E: 2 \+ 2/ })
        .isVisible()
        .catch(() => false)
    ) {
      await page.getByRole('button', { name: /^\w\s*4$/ }).click();
    }

    await page.waitForTimeout(400);
  }
}

test.describe('Quiz App E2E', () => {
  // Maskotka 3D jest dekoracyjna: domyślnie chowamy ją w E2E, bo potrafi zasłonić
  // elementy w prawym dolnym rogu i obciąża CPU runnera. Testy z tagiem @mascot
  // (i skany WCAG) włączają ją jawnie.
  test.beforeEach(async ({ page }, testInfo) => {
    const hideMascot = !testInfo.tags.includes('@mascot');
    await page.addInitScript((hide) => {
      try {
        // Testy nie powinny wpadać w automatyczny samouczek ani „paragraf dnia”.
        localStorage.setItem('mascot-tour-done', '1');
        localStorage.setItem(
          'mascot-daily-paragraph',
          JSON.stringify({ date: '9999-12-31', id: 1 })
        );
        if (hide) localStorage.setItem('mascot-companion-open', '0');
      } catch {
        // localStorage może być zablokowany.
      }
      if (!hide) return;
      const style = document.createElement('style');
      style.textContent = '[data-testid="mascot-companion"]{display:none!important}';
      document.documentElement?.appendChild(style);
    }, hideMascot);
    await mockApi(page);
  });

  test('logowanie prowadzi do strony głównej', async ({ page }) => {
    await login(page);

    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.getByRole('heading', { name: 'Kategorie' })).toBeVisible();
  });

  test('login: przełącznik motywu działa bez logowania', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await page.goto('/login');

    await page.getByRole('button', { name: 'Włącz ciemny motyw' }).click();
    expect(
      await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
    ).toBe('dark');

    await page.getByRole('button', { name: 'Włącz jasny motyw' }).click();
    expect(
      await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
    ).toBe('light');
  });

  test('login: błędne hasło nie pokazuje komunikatu o wygasłej sesji', async ({ page }) => {
    await page.route('**/api/auth/login', (route) =>
      route.fulfill(json({ message: 'Invalid credentials' }, 401))
    );

    await page.goto('/login');
    await page.locator('#login').fill('admin');
    await page.locator('#password').fill('zle-haslo');
    await page.getByRole('button', { name: 'Zaloguj się' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: /Niepoprawny login lub hasło/ })
    ).toBeVisible();
    await expect(page.getByText(/sesja wygasła/i)).toHaveCount(0);
    await expect(page).toHaveURL(/\/login$/);
  });

  test('login: offline pokazuje komunikat i blokuje logowanie', async ({ page, context }) => {
    // Najpierw w pełni załaduj formularz (chunki z SW), dopiero potem odetnij sieć.
    // Inaczej offline'owy start potrafi nie doładować chunku przycisku i test mierzy SW, nie UI.
    await page.goto('/login');
    const submit = page.getByRole('button', { name: 'Zaloguj się' });
    await expect(submit).toBeVisible();
    await goOffline(page, context);

    await expect(
      page.getByRole('alert').filter({ hasText: /Brak połączenia z internetem/ })
    ).toBeVisible();
    await expect(submit).toBeDisabled();
  });

  test('krasnoludek: wychodzi z krawędzi i otwiera menu interakcji', { tag: '@mascot' }, async ({
    page,
  }) => {
    test.slow();
    await login(page);

    const mascot = page.getByTestId('dwarf-mascot');
    await expect(mascot).toBeVisible({ timeout: 20000 });
    const canvas = mascot.locator('canvas');
    await expect(canvas).toBeVisible();
    expect(await canvas.evaluate((element) => element.width > 0 && element.height > 0)).toBe(true);

    await page.getByTestId('mascot-click-target').click();
    const menu = page.getByTestId('mascot-menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /Schowaj krasnoludka/ })).toBeVisible();

    await menu.getByRole('menuitem', { name: /Schowaj krasnoludka/ }).click();
    const companion = page.getByTestId('mascot-companion');
    await expect(companion).toHaveAttribute('data-stage-state', 'leaving');
    await expect(mascot).toHaveCount(0);

    const toggle = page.getByTestId('mascot-toggle');
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.getByTestId('dwarf-mascot')).toBeVisible();
  });

  test('krasnoludek: zjeżdża za krawędź na quizie i wraca z reakcją na wynik', { tag: '@mascot' }, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);

    const companion = page.getByTestId('mascot-companion');
    await expect(companion).toHaveAttribute('data-stage-state', 'visible', { timeout: 20000 });

    await page.getByRole('button', { name: /Mieszany quiz/ }).click();
    await expect(page).toHaveURL(/\/quiz\?/);
    await expect(companion).toHaveAttribute('data-stage-state', 'leaving');
    await expect(companion).toHaveAttribute('data-stage-state', 'away', { timeout: 6000 });

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('quiz-completed', { detail: { score: 2, total: 2 } }));
    });
    await expect(companion).toHaveAttribute('data-stage-state', 'visible', { timeout: 8000 });
  });

  test('krasnoludek: wychyla się z krawędzi po błędnej odpowiedzi', { tag: '@mascot' }, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);

    await page.getByRole('button', { name: /Mieszany quiz/ }).click();
    await expect(page).toHaveURL(/\/quiz\?/);
    const companion = page.getByTestId('mascot-companion');
    await expect(companion).toHaveAttribute('data-stage-state', 'away', { timeout: 6000 });

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('quiz-answer', { detail: { correct: false } }));
    });
    await expect(companion).toHaveAttribute('data-stage-state', 'peeking');
    const bubble = page.getByTestId('mascot-speech-bubble');
    await expect(bubble).toContainText(/SPRZECIW/i, { timeout: 5000 });
    await expect(bubble).not.toContainText(/Czołem/i);
    await expect(companion).toHaveAttribute('data-stage-state', 'away', { timeout: 8000 });
  });

  test('krasnoludek: przebiera się i zapisuje strój na koncie', { tag: '@mascot' }, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);

    await page.getByTestId('mascot-click-target').click();
    await page.getByTestId('mascot-outfit-toggle').click();
    await expect(page.getByTestId('mascot-outfit-classic')).toBeVisible();
    await expect(page.getByTestId('mascot-outfit-indigo')).toBeVisible();
    await expect(page.getByTestId('mascot-outfit-cognac')).toBeVisible();

    const saveRequest = page.waitForRequest(
      (request) =>
        request.method() === 'PUT' && request.url().endsWith('/api/users/update-profile')
    );
    await page.getByTestId('mascot-outfit-indigo').click();
    const request = await saveRequest;
    expect(request.postDataJSON()).toMatchObject({ mascotOutfit: 'indigo' });

    await expect(page.getByTestId('dwarf-mascot')).toHaveAttribute('data-variant', 'indigo', {
      timeout: 10000,
    });
  });

  test('krasnoludek: zakładka ustawień zapisuje gadatliwość i widoczność', { tag: '@mascot' }, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await login(page);
    await page.goto('/user');
    await page.getByRole('tab', { name: 'Krasnoludek' }).click();

    const panel = page.getByTestId('user-panel-mascot-settings');
    await expect(panel).toBeVisible();
    await expect(panel.getByText('Gadatliwość')).toBeVisible();
    await expect(page.getByTestId('user-panel-mascot-wardrobe')).toBeVisible();

    const verbosityRequest = page.waitForRequest(
      (request) =>
        request.method() === 'PUT' && request.url().endsWith('/api/users/update-profile')
    );
    await page.getByTestId('mascot-verbosity-silent').click();
    const verbosityPayload = (await verbosityRequest).postDataJSON();
    expect(verbosityPayload.mascotSettings).toMatchObject({ verbosity: 'silent' });

    const companion = page.getByTestId('mascot-companion');
    const position = panel.locator('label').filter({ hasText: 'Pozycja' }).locator('select');
    await position.selectOption('left');
    await expect(position).toHaveValue('left');
    await expect(companion).toHaveAttribute('data-position', 'left');

    const size = panel.locator('label').filter({ hasText: 'Rozmiar' }).locator('select');
    await size.selectOption('lg');
    await expect(size).toHaveValue('lg');
    await expect(companion).toHaveAttribute('data-size', 'lg');

    const visibilityRequest = page.waitForRequest(
      (request) =>
        request.method() === 'PUT' && request.url().endsWith('/api/users/update-profile')
    );
    await page.getByTestId('mascot-visible-toggle').click();
    const visibilityPayload = (await visibilityRequest).postDataJSON();
    expect(visibilityPayload.mascotSettings).toMatchObject({ visible: false });
  });

  test('krasnoludek: mini na telefonie otwiera menu i ustawienia', { tag: '@mascot' }, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page);

    const mini = page.getByTestId('mascot-mini-button');
    await expect(mini).toBeVisible({ timeout: 20000 });
    await mini.click();

    await expect(page.getByTestId('mascot-mobile-menu')).toBeVisible();
    await expect(page.getByRole('menuitemcheckbox', { name: 'Tryb ciszy' })).toBeVisible();

    await page.getByTestId('mascot-mobile-settings').click();
    await expect(page).toHaveURL(/\/user\?tab=mascot/);
    await expect(page.getByTestId('user-panel-mascot-settings')).toBeVisible();
  });

  test('krasnoludek: samouczek prowadzi przez kroki i można go pominąć', { tag: '@mascot' }, async ({
    page,
  }) => {
    test.slow();
    await page.addInitScript(() => {
      try {
        localStorage.removeItem('mascot-tour-done');
      } catch {
        // localStorage może być zablokowany.
      }
    });
    await login(page);

    const tour = page.getByTestId('mascot-tour');
    await expect(tour).toBeVisible({ timeout: 12000 });
    await expect(tour).toContainText('Krok 1 z 5');

    await page.getByTestId('mascot-tour-next').click();
    await expect(tour).toContainText('Krok 2 z 5');

    await page.getByTestId('mascot-tour-skip').click();
    await expect(tour).toHaveCount(0);
  });

  test('krasnoludek: każda akcja menu uruchamia animację', { tag: '@mascot' }, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 1280, height: 900 });
    await login(page);
    const dwarf = page.getByTestId('dwarf-mascot');
    const labels = [
      'Pomachaj',
      'Celebracja',
      'Zatańcz',
      'Skupienie',
      'Monokl',
      'Cylinder',
      'Podrzuć teczkę',
      'Sprzeciw!',
      'Czytaj kodeks',
      'Zegarek',
      'Wyrok!',
      'Olśnienie',
    ];
    for (const label of labels) {
      await page.getByTestId('mascot-click-target').click();
      const item = page.getByRole('menuitem', { name: label, exact: true });
      await expect(item).toBeVisible();
      await item.click();
      await page.waitForTimeout(250);
      expect(await dwarf.getAttribute('data-active-clip'), label).not.toBe('idle');
      await page.waitForTimeout(120);
    }
  });

  test('start: chwilowa awaria sieci nie pokazuje fałszywego błędu połączenia', async ({ page }) => {
    // Serwer bywa wybudzany; żądania odczytu (GET) nie mogą straszyć toastem.
    await page.route('**/api/stats*', (route) => route.abort());
    await page.route('**/api/questions?**', (route) => route.abort());
    await login(page);
    await page.waitForTimeout(3500);

    const networkAlert = page
      .getByRole('alert')
      .filter({ hasText: /Brak odpowiedzi z serwera|Sprawdź połączenie internetowe/ });
    await expect(networkAlert).toHaveCount(0);

    // Ręczne wejście w listę pytań: widok pokazuje własny komunikat, nie globalny toast.
    await page.getByText('Lista pytań', { exact: true }).first().click();
    await page.waitForTimeout(1200);
    await expect(networkAlert).toHaveCount(0);
  });

  test(
    'krasnoludek: prefers-reduced-motion wyłącza chód sceniczny',
    { tag: '@mascot' },
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1280, height: 800 });
      await login(page);

      const companion = page.getByTestId('mascot-companion');
      const dwarf = page.getByTestId('dwarf-mascot');
      await expect(dwarf).toBeVisible({ timeout: 20000 });
      await expect(companion).toHaveAttribute('data-stage-state', 'visible', { timeout: 8000 });
      expect(await dwarf.getAttribute('data-active-clip')).toBe('idle');
    }
  );

  test(
    'krasnoludek: szybkie przełączanie tras nie zostawia chodu w miejscu',
    { tag: '@mascot' },
    async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: 1280, height: 800 });
      await login(page);

      const companion = page.getByTestId('mascot-companion');
      await expect(companion).toHaveAttribute('data-stage-state', 'visible', { timeout: 20000 });

      // Przełączamy quiz ↔ pulpit, zanim animacje zdążą się dokończyć.
      for (let i = 0; i < 2; i += 1) {
        await page.getByRole('button', { name: /Mieszany quiz/ }).click();
        await page.waitForTimeout(260);
        await page.goBack();
        await page.waitForTimeout(260);
      }

      const samples = await page.evaluate(async () => {
        const out = [];
        const t0 = performance.now();
        while (performance.now() - t0 < 3200) {
          const comp = document.querySelector('[data-testid="mascot-companion"]');
          const dwarf = document.querySelector('[data-testid="dwarf-mascot"]');
          const slider = comp?.querySelector('.transition-transform');
          const matrix = slider
            ? new DOMMatrixReadOnly(getComputedStyle(slider).transform)
            : null;
          out.push({
            state: comp?.getAttribute('data-stage-state') || null,
            clip: dwarf?.getAttribute('data-active-clip') || null,
            x: matrix ? matrix.m41 : null,
          });
          await new Promise((resolve) => setTimeout(resolve, 80));
        }
        return out;
      });

      // Chód bez ruchu w stanie `visible` = membłanie w miejscu (regresja).
      let stuckFrames = 0;
      for (let i = 1; i < samples.length; i += 1) {
        const sample = samples[i];
        const moving = Math.abs(sample.x - samples[i - 1].x) > 0.5;
        if (sample.state === 'visible' && sample.clip?.startsWith('stage-walk') && !moving) {
          stuckFrames += 1;
        }
      }
      expect(stuckFrames).toBeLessThan(2);

      const last = samples[samples.length - 1];
      expect(last.state).toBe('visible');
      expect(Math.abs(last.x)).toBeLessThan(2);
    }
  );

  test('sidebar: przycisk Szukaj otwiera paletę poleceń', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);

    await page.getByRole('button', { name: /Szukaj… Ctrl K/ }).click();
    const search = page.getByRole('combobox', { name: /Szukaj kategorii, pytania/ });
    await expect(search).toBeVisible();
    await expect(search).toBeFocused();
  });

  test('konto: wylogowanie unieważnia sesję i czyści kolejkę offline', async ({ page }) => {
    await login(page);
    await page.evaluate(() => {
      localStorage.setItem(
        'offline-queue-v1',
        JSON.stringify([
          { type: 'hquestion', payload: { id: 1 }, queuedAt: Date.now() },
        ])
      );
      localStorage.setItem(
        'quiz-progress',
        JSON.stringify({
          signature: 'QuizView|abc',
          url: '/quiz?r=abc',
          userId: 'u1',
          ids: [1, 2],
          answersStatus: [{ answered: true }, { answered: false }],
        })
      );
    });

    const logoutRequest = page.waitForRequest(
      (request) =>
        request.method() === 'POST' && request.url().endsWith('/api/auth/logout')
    );
    await page.getByRole('button', { name: 'Wyloguj' }).first().click();
    await logoutRequest;
    await page.waitForURL(/\/login/);
    await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();

    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('offline-queue-v1')))
      .toBeNull();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('quiz-progress')))
      .toBeNull();
  });

  test('nawigacja: tablet 1024–1279 px ma pasek i wylogowanie', async ({ page }) => {
    // Realny przypadek: iPad poziomo lub laptop ze skalowaniem Windows 125%.
    await page.setViewportSize({ width: 1100, height: 800 });
    await login(page);

    const historyLink = page.getByRole('link', { name: 'Historia' }).first();
    await expect(historyLink).toBeVisible();
    await expect(page.getByRole('button', { name: 'Wyloguj' }).first()).toBeVisible();

    await historyLink.click();
    await expect(page).toHaveURL(/\/history$/);
  });

  test('pulpit: Egzamin jest obok Quiz w liście i kafelkach', async ({ page }) => {
    await login(page);
    await expect(page.getByRole('button', { name: 'Egzamin', exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Quiz', exact: true }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Widok kafelków' }).click();
    const card = page.locator('[data-category="E2E"]').first();
    await expect(card.getByRole('button', { name: 'Egzamin', exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Quiz', exact: true })).toBeVisible();

    // Egzamin z kafelka musi użyć kategorii kafelka (regresja: brak argumentu).
    await card.getByRole('button', { name: 'Egzamin', exact: true }).click();
    await expect(page).toHaveURL(/\/exam\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get('categories')).toBe('E2E');
    expect((url.searchParams.get('ids') || '').split(',').sort()).toEqual(['1', '2']);
  });

  test('pulpit: mieszany quiz i egzamin startują z całej bazy', async ({ page }) => {
    await login(page);

    await page.getByRole('button', { name: /Mieszany quiz/ }).click();
    await expect(page).toHaveURL(/\/quiz\?/);
    let url = new URL(page.url());
    expect(url.searchParams.get('categories')).toBe('all');
    expect((url.searchParams.get('ids') || '').split(',').length).toBe(2);

    await page.goto('/');
    await page.getByRole('heading', { name: /Cześć/ }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: /Mieszany egzamin/ }).click();
    await expect(page).toHaveURL(/\/exam\?/);
    url = new URL(page.url());
    expect(url.searchParams.get('categories')).toBe('all');
    expect((url.searchParams.get('ids') || '').split(',').length).toBe(2);
  });

  test('pulpit: własny zestaw wybiera kategorię i liczbę pytań', async ({ page }) => {
    await login(page);

    await page.getByRole('button', { name: /Własny zestaw/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await dialog.getByRole('checkbox', { name: /E2E/ }).check();
    await dialog.locator('#custom-set-count').fill('1');
    const startButton = dialog.getByRole('button', { name: /Rozpocznij \(1\)/ });
    await expect(startButton).toBeEnabled();
    await startButton.click();

    await expect(page).toHaveURL(/\/quiz\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get('categories')).toBe('E2E');
    expect(url.searchParams.get('length')).toBe('1');
    expect((url.searchParams.get('ids') || '').split(',').length).toBe(1);
  });

  test('pulpit: własny zestaw łączy wiele kategorii', async ({ page }) => {
    const extraQuestions = [
      {
        ID: 3,
        question: 'E2E2: pierwsze?',
        answer_a: { answer: 'A', isCorret: true },
        answer_b: { answer: 'B', isCorret: false },
        answer_c: { answer: 'C', isCorret: false },
        category: 'E2E2',
        description: 'test',
      },
      {
        ID: 4,
        question: 'E2E2: drugie?',
        answer_a: { answer: 'A', isCorret: false },
        answer_b: { answer: 'B', isCorret: true },
        answer_c: { answer: 'C', isCorret: false },
        category: 'E2E2',
        description: 'test',
      },
    ];

    await page.route('**/api/stats', (route) =>
      route.fulfill(
        json({
          categories: [
            { name: 'E2E', count: 2 },
            { name: 'E2E2', count: 2 },
          ],
          totalQuestions: 4,
          updatedAt: new Date().toISOString(),
        })
      )
    );
    await page.route(/\/api\/questions\/ids\?/, (route) =>
      route.fulfill(json({ ids: [1, 2, 3, 4] }))
    );
    await page.route(/\/api\/questions\?ids=/, (route) =>
      route.fulfill(json({ questions: [...questions, ...extraQuestions] }))
    );

    await login(page);
    await page.getByRole('button', { name: /Własny zestaw/ }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: /E2E2/ }).check();
    await dialog.getByRole('checkbox', { name: /^E2E\s/ }).check();
    await expect(dialog.getByText(/dostępne 4 pytań/)).toBeVisible();
    await dialog.getByRole('button', { name: /Rozpocznij \(4\)/ }).click();

    await expect(page).toHaveURL(/\/quiz\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get('categories')).toBe('E2E2,E2E');
    expect(url.searchParams.get('length')).toBe('4');
    expect((url.searchParams.get('ids') || '').split(',').sort()).toEqual(['1', '2', '3', '4']);
  });

  test('nawigacja: brak martwych stref na 390/768/1024/1280/1920', async ({ page }) => {
    await login(page);

    for (const width of [390, 768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByRole('link', { name: 'Historia' }).first()).toBeVisible();
    }
  });

  test('command bar: górny pasek pojawia się po najechaniu na krawędź', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);

    const searchButton = page.getByRole('button', { name: /Szukaj kategorii/ }).first();
    await expect(searchButton).not.toBeInViewport();

    await page.mouse.move(800, 3);
    await expect(searchButton).toBeInViewport();

    await searchButton.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).not.toBeVisible();
  });

  test('command bar: przełącza motyw z trybu system na przeciwny', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await login(page);

    // Logowanie ustawia motyw konta; testujemy zapisany tryb system.
    await page.evaluate(() => localStorage.setItem('theme', 'system'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /Cześć/ }).waitFor({ state: 'visible' });

    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole('combobox');
    await expect(input).toBeFocused();
    await input.press('Enter');

    await expect(page.locator('html')).not.toHaveClass(/dark/);
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light');
  });

  test('command bar: Dodaj pytanie otwiera formularz w adminie', async ({ page }) => {
    await login(page);
    await page.keyboard.press('Control+k');

    const input = page.getByRole('dialog').getByRole('combobox');
    await input.fill('dodaj');
    await input.press('Enter');

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('#question-text')).toBeFocused();
  });

  test('sidebar: przy 1024 px startuje zwinięty i daje się rozwinąć', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await login(page);

    const sidebar = page.locator('aside[aria-label="Nawigacja główna"]');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Historia' })).toBeVisible();

    await page.getByRole('button', { name: 'Rozwiń panel nawigacji' }).click();
    await expect(page.getByRole('button', { name: 'Zwiń panel nawigacji' })).toBeVisible();
    await expect(sidebar.getByText('Administracja')).toBeVisible();
  });

  test('mobile: pływający dock nawigacji jest widoczny', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page);

    const dock = page.getByRole('navigation', { name: 'Nawigacja mobilna' });
    await expect(dock).toBeVisible();
    await expect(dock.getByRole('link', { name: 'Historia' })).toBeVisible();
  });

  test('command bar: Ctrl+K otwiera kategorię i pytanie po ID', async ({ page }) => {
    await login(page);

    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const input = dialog.getByRole('combobox');
    await expect(input).toBeFocused();
    await input.fill('E2E');
    await expect(dialog.getByRole('option', { name: /E2E/ }).first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/category\/E2E$/);

    await page.keyboard.press('Control+k');
    await expect(dialog).toBeVisible();
    const idInput = dialog.getByRole('combobox');
    await idInput.fill('1');
    await expect(dialog.getByRole('option', { name: /Otwórz pytanie #1/ })).toBeVisible();
    await idInput.press('Enter');
    await expect(page).toHaveURL(/\/questions\?search=1$/);
  });

  test('historia: szczegóły działają po reloadzie bez API (IndexedDB)', async ({ page }) => {
    const entry = {
      clientId: 'history-e2e-1',
      type: 'quiz',
      category: 'E2E',
      correct: 1,
      wrong: 0,
      data: '2026-11-20T10:00:00.000Z',
      time: 10,
      list: [{ id_questions: 1, answer: 'answer_a', correct: true }],
      questionTimes: [Date.parse('2026-11-20T10:00:05.000Z') / 1000],
    };
    let historyMode = 'ok';
    await page.route('**/api/users/history*', async (route) => {
      if (historyMode === 'ok') return route.fulfill(json([entry]));
      return route.abort();
    });

    await login(page);
    await page.goto('/history');
    await page
      .getByRole('button', { name: /Pokaż szczegóły/ })
      .first()
      .click();
    await expect(page.getByText('E2E: stolica Polski?')).toBeVisible();
    await expect(page.getByText('A: Warszawa')).toBeVisible();

    // localStorage trzyma tylko podsumowanie — bez listy odpowiedzi.
    const cached = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('cached-history') || '[]')
    );
    expect(cached[0].clientId).toBe('history-e2e-1');
    expect(cached[0].list).toBeUndefined();

    // Po reloadzie bez API historii pełne szczegóły muszą przyjść z IndexedDB.
    historyMode = 'fail';
    await page.reload();
    await page.goto('/history');
    await page
      .getByRole('button', { name: /Pokaż szczegóły/ })
      .first()
      .click();
    await expect(page.getByText('E2E: stolica Polski?')).toBeVisible();
    await expect(page.getByText('A: Warszawa')).toBeVisible();
  });

  test('offline: szczegóły historii korzystają z cache pytań (IndexedDB)', async ({ page }) => {
    const entry = {
      clientId: 'history-e2e-cache-1',
      type: 'quiz',
      category: 'E2E',
      correct: 1,
      wrong: 0,
      data: '2026-11-20T10:00:00.000Z',
      time: 10,
      list: [{ id_questions: 1, answer: 'answer_a', correct: true }],
      questionTimes: [Date.parse('2026-11-20T10:00:05.000Z') / 1000],
    };
    let historyMode = 'ok';
    await page.route('**/api/users/history*', (route) => {
      if (historyMode === 'ok') return route.fulfill(json([entry]));
      return route.abort();
    });

    await login(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    // Synchronicacja snapshotu startuje z opóźnieniem 4 s po zalogowaniu.
    await page.waitForTimeout(5000);
    await page.goto('/history');
    await page.getByRole('button', { name: /Pokaż szczegóły/ }).first().click();
    await expect(page.getByText('E2E: stolica Polski?')).toBeVisible();

    historyMode = 'fail';
    await page.route(/\/api\/questions\?ids=/, (route) => route.abort());
    await page.reload();
    await page.goto('/history');
    await page.getByRole('button', { name: /Pokaż szczegóły/ }).first().click();

    await expect(page.getByText('E2E: stolica Polski?')).toBeVisible();
    await expect(page.getByText('A: Warszawa')).toBeVisible();
  });

  test('historia: tryb summary doczytuje pełne szczegóły po kliknięciu wpisu', async ({ page }) => {
    const sessionId = '507f1f77bcf86cd799439011';
    const summary = {
      sessionId,
      clientId: 'history-summary-1',
      type: 'quiz',
      category: 'E2E',
      correct: 1,
      wrong: 1,
      data: '2026-11-20T10:00:00.000Z',
      time: 10,
      summary: true,
      list: [
        { id_questions: 1, correct: true },
        { id_questions: 2, correct: false },
      ],
    };
    const full = {
      ...summary,
      summary: false,
      questionTimes: [2, 3],
      list: [
        {
          id_questions: 1,
          answer: 'answer_a',
          answerLetter: 'A',
          correctLetter: 'A',
          correct: true,
        },
        {
          id_questions: 2,
          answer: 'answer_a',
          answerLetter: 'A',
          correctLetter: 'B',
          correct: false,
        },
      ],
    };
    const requests = [];
    await page.route('**/api/users/history**', async (route) => {
      const url = new URL(route.request().url());
      requests.push(url.pathname + url.search);
      if (url.pathname.endsWith('/history')) return route.fulfill(json([summary]));
      if (url.pathname.endsWith(`/history/${sessionId}`)) return route.fulfill(json(full));
      return route.fulfill(json({ message: 'not found' }, 404));
    });

    await login(page);
    await page.goto('/history');
    await page
      .getByRole('button', { name: /Pokaż szczegóły/ })
      .first()
      .click();

    await expect(page.getByText('E2E: stolica Polski?')).toBeVisible();
    await expect(page.getByText('E2E: 2 + 2 = ?')).toBeVisible();
    await expect(page.getByText('A: 3')).toBeVisible();
    await expect(page.getByText('B: 4')).toBeVisible();
    await expect
      .poll(() => requests.some((r) => r.endsWith(`/history/${sessionId}`)))
      .toBe(true);
    expect(requests.some((r) => r.includes('/history?') && r.includes('summary=1'))).toBe(true);
  });

  test('profil: karta pamięci pokazuje zużycie offline', async ({ page }) => {
    await login(page);
    await page.goto('/user');

    await page.getByRole('tab', { name: 'Bezpieczeństwo' }).click();
    await expect(page.getByRole('heading', { name: 'Pamięć urządzenia' })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Zużycie pamięci offline' })).toBeVisible();
  });

  test('odpowiedzi: pełna kopia w IndexedDB, nie w localStorage', async ({ page }) => {
    const answers = [{ id: 1, correct: true, category: 'E2E' }];
    await page.route('**/api/users/hquestion', (route) => route.fulfill(json(answers)));

    await login(page);
    await page.waitForTimeout(800);

    const state = await page.evaluate(async () => {
      const marker = JSON.parse(localStorage.getItem('cached-hquestion-user') || 'null');
      const entries = await new Promise((resolve) => {
        const open = indexedDB.open('quiz-user-cache');
        open.onerror = () => resolve(null);
        open.onsuccess = () => {
          const get = open.result
            .transaction('hquestion', 'readonly')
            .objectStore('hquestion')
            .get('all');
          get.onerror = () => resolve(null);
          get.onsuccess = () => resolve(get.result?.value ?? null);
        };
      });
      return {
        legacy: localStorage.getItem('cached-hquestion'),
        marker,
        entries,
      };
    });

    expect(state.legacy).toBeNull();
    expect(state.marker).toEqual({ userId: 'u1', count: 1 });
    expect(state.entries).toEqual(answers);

    // Reload bez API odpowiedzi — statystyki i quiz korzystają z IndexedDB.
    await page.route('**/api/users/hquestion', (route) => route.abort());
    await page.reload();
    await expect(page.getByRole('heading', { name: /Cześć/ })).toBeVisible();
  });

  test('start: zapisana sesja pokazuje pulpit bez czekania na historię', async ({ page }) => {
    let releaseHistory;
    const historyGate = new Promise((resolve) => {
      releaseHistory = resolve;
    });
    let historyRequested = false;

    // Historia celowo wisi — start nie może na nią czekać (cache + tło).
    await page.route('**/api/users/history*', async (route) => {
      historyRequested = true;
      await historyGate;
      await route.fulfill(json([]));
    });

    await page.addInitScript(
      ({ cachedUser }) => {
        localStorage.setItem('token', 'e2e-token');
        localStorage.setItem('user', JSON.stringify(cachedUser));
        localStorage.setItem('cached-history', JSON.stringify([]));
        localStorage.setItem('cached-hquestion', JSON.stringify([]));
        localStorage.setItem(
          'stats',
          JSON.stringify({
            categories: [{ name: 'E2E', count: 2 }],
            totalQuestions: 2,
            updatedAt: new Date().toISOString(),
          })
        );
      },
      { cachedUser: user }
    );

    try {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: /Cześć/ })).toBeVisible({
        timeout: 3000,
      });
      await expect(page.getByRole('heading', { name: 'Kategorie' })).toBeVisible();
    } finally {
      releaseHistory();
    }

    // Odświeżenie danych rzeczywiście poszło w tle.
    await expect.poll(() => historyRequested).toBe(true);
  });

  test('egzamin: modal pokazuje skonfigurowaną liczbę pytań', async ({ page }) => {
    await login(page);
    await page.getByRole('button', { name: /Egzamin z ubiegłych lat/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('do 120 pytań');
  });

  test('instrukcja: Escape zamyka przewodnik', async ({ page }) => {
    await login(page);
    await page.getByRole('button', { name: /Instrukcja/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Krok 1');

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  });

  test('quiz: odpowiedzi prowadzą do podsumowania z wynikiem', async ({ page }) => {
    await login(page);
    await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=e2e');

    await expect(
      page.getByRole('heading', { name: /E2E: stolica Polski|E2E: 2 \+ 2/ })
    ).toBeVisible();

    await answerAllCorrectly(page);

    await expect(page.getByRole('heading', { name: 'Podsumowanie testu' })).toBeVisible();
    await expect(page.getByText('2/2')).toBeVisible();
  });

  test('egzamin: odpowiedź można zmienić i nie ma znacznika błędu', async ({ page }) => {
    await login(page);
    await page.goto('/exam?ids=1&categories=E2E&length=1&time=10&r=exam-change');

    await expect(
      page.getByRole('heading', { name: /E2E: stolica Polski/ })
    ).toBeVisible();

    const wrong = page.getByRole('button', { name: /Kraków/ });
    const correct = page.getByRole('button', { name: /Warszawa/ });

    await wrong.click();
    await expect(wrong).toHaveClass(/border-amber-300/);
    // W egzaminie nie znamy jeszcze wyniku — żadnej ikony błędu/poprawności.
    await expect(wrong.locator('svg')).toHaveCount(0);
    await expect(
      page.locator('button:visible').filter({ hasText: 'Zakończ egzamin' })
    ).toBeEnabled();

    // Zmiana odpowiedzi klawiaturą 1–4 (kolejność odpowiedzi jest tasowana).
    const answerOrder = await page.locator('button').evaluateAll((buttons) =>
      buttons
        .map((button) => button.textContent.trim())
        .filter((text) => /Warszawa|Kraków|Gdańsk/.test(text))
    );
    const correctIndex = answerOrder.findIndex((text) => text.includes('Warszawa'));
    expect(correctIndex).toBeGreaterThanOrEqual(0);

    await page.keyboard.press(String(correctIndex + 1));
    await expect(correct).toHaveClass(/border-amber-300/);
    await expect(wrong).not.toHaveClass(/border-amber-300/);

    // Ta sama zmiana myszką nadal działa.
    await wrong.click();
    await expect(wrong).toHaveClass(/border-amber-300/);
    await correct.click();
    await expect(correct).toHaveClass(/border-amber-300/);

    await page.locator('button:visible').filter({ hasText: 'Zakończ egzamin' }).click();

    await expect(page.getByRole('heading', { name: 'Podsumowanie testu' })).toBeVisible();
    await expect(page.getByText('100%').first()).toBeVisible();
  });

  test('quiz: odpowiadanie nie pobiera całego hquestion z serwera', async ({ page }) => {
    await login(page);

    const hquestionGets = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (request.method() === 'GET' && url.pathname.endsWith('/users/hquestion')) {
        hquestionGets.push(url.pathname);
      }
    });

    // page.goto to pełne wejście w aplikację — startowe odświeżenie w tle
    // może jeszcze trwać. Interesuje nas tylko faza odpowiadania.
    await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=no-hq');
    await expect(
      page.getByRole('heading', { name: /E2E: stolica Polski|E2E: 2 \+ 2/ })
    ).toBeVisible();
    await page.waitForTimeout(800);
    hquestionGets.length = 0;

    // Odpowiedz na pierwsze pytanie i sprawdź, że nie poleciał GET hquestion.
    if (
      await page
        .getByRole('heading', { name: /E2E: stolica Polski/ })
        .isVisible()
        .catch(() => false)
    ) {
      await page.getByRole('button', { name: /^\w\s*Warszawa$/ }).click();
    } else {
      await page.getByRole('button', { name: /^\w\s*4$/ }).click();
    }
    await page.waitForTimeout(600);
    expect(hquestionGets).toHaveLength(0);

    // Po zakończeniu quizu wolno odświeżyć dane raz (rekoncyliacja z serwerem).
    await answerAllCorrectly(page);
    await expect(page.getByRole('heading', { name: 'Podsumowanie testu' })).toBeVisible();
    expect(hquestionGets.length).toBeLessThanOrEqual(1);
  });

  test('quiz: siatka pytań otwiera drawer i przeskakuje do wybranego pytania', async ({ page }) => {
    await login(page);
    await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=drawer');

    await expect(
      page.getByRole('heading', { name: /E2E: stolica Polski|E2E: 2 \+ 2/ })
    ).toBeVisible();
    await page.getByRole('button', { name: /Pokaż siatkę pytań/ }).click();
    await expect(page.getByRole('heading', { name: 'Pytania' })).toBeVisible();

    await page.getByRole('button', { name: /Pytanie 2.*bez odpowiedzi/ }).click();
    await expect(page.getByRole('heading', { name: 'Pytania' })).not.toBeVisible();
    await expect(
      page.getByRole('heading', { name: /E2E: stolica Polski|E2E: 2 \+ 2/ })
    ).toBeVisible();
  });

  test('podsumowanie: „Wróć do strony głównej” prowadzi do pulpitu', async ({ page }) => {
    await login(page);
    await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=e2e-home');

    await answerAllCorrectly(page);
    await expect(page.getByRole('heading', { name: 'Podsumowanie testu' })).toBeVisible();

    await page.getByRole('button', { name: /Wróć do strony głównej/ }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: /Cześć/ })).toBeVisible();
  });

  test('„Rozpocznij ponownie” wraca do pytań', async ({ page }) => {
    await login(page);
    await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=e2e2');

    await answerAllCorrectly(page);
    await expect(page.getByRole('heading', { name: 'Podsumowanie testu' })).toBeVisible();

    await page.getByRole('button', { name: /Rozpocznij ponownie/ }).click();

    await expect(
      page.getByRole('heading', { name: /E2E: stolica Polski|E2E: 2 \+ 2/ })
    ).toBeVisible();
  });

  test('klawiatura: skip link i widoczny fokus', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();

    await page.keyboard.press('Tab');

    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      const styles = getComputedStyle(el);
      return {
        text: (el?.textContent || '').trim(),
        outlineWidth: styles.outlineWidth,
        outlineStyle: styles.outlineStyle,
        visibleWidth: el?.getBoundingClientRect().width || 0,
      };
    });

    expect(focused.text).toContain('Przejdź do treści');
    expect(focused.visibleWidth).toBeGreaterThan(0);
    expect(focused.outlineStyle).not.toBe('none');
    expect(parseFloat(focused.outlineWidth)).toBeGreaterThan(0);
  });

  test('klawiatura: strzałki i Enter w liście pytań', async ({ page }) => {
    await login(page);
    await page.goto('/questions');

    const firstRow = page.locator('[data-question-id] [role="button"]').first();
    await expect(firstRow).toBeVisible();
    await firstRow.focus();
    await expect(firstRow).toBeFocused();

    await page.keyboard.press('ArrowDown');
    const focusedId = await page.evaluate(() =>
      document.activeElement?.closest('[data-question-id]')?.getAttribute('data-question-id')
    );
    expect(focusedId).toBe('2');

    await page.keyboard.press('Enter');
    await expect(page.getByTestId('question-details')).toContainText('ID 2');
  });

  test('admin: auto-edycja i auto-oznaczenie w bazie pytań', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'admin-question-prefs-v1',
        JSON.stringify({ autoEdit: true, autoMarkChecked: true })
      );
    });
    await page.setViewportSize({ width: 1280, height: 480 });

    await login(page);
    await page.goto('/questions');

    await expect(page.locator('#inline-edit-1-question')).toBeVisible();

    const updates = [];
    page.on('request', (request) => {
      const match = request.url().match(/\/api\/questions\/(\d+)$/);
      if (request.method() === 'PUT' && match) {
        updates.push({ id: match[1], body: request.postDataJSON() });
      }
    });

    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#inline-edit-2-question')).toBeVisible();
    await expect(
      page.locator('[data-question-id="1"] [title="Sprawdzone"]')
    ).toBeVisible();
    await expect
      .poll(() => updates.find((entry) => entry.id === '1')?.body.flagged, {
        timeout: 10000,
      })
      .toBe(true);

    let updatedBody = null;
    page.on('request', (request) => {
      if (request.method() === 'PUT' && /\/api\/questions\/2$/.test(request.url())) {
        updatedBody = request.postDataJSON();
      }
    });

    await page.locator('.question-details-scroll').evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      element.dispatchEvent(new Event('scroll'));
    });

    await expect.poll(() => updatedBody?.flagged, { timeout: 10000 }).toBe(true);
    expect(updatedBody.bad).toBe(false);
    expect(updatedBody.unknown).toBe(false);
    await expect(page.getByRole('alert').filter({ hasText: /Przewinięto do końca/ })).toBeVisible();

    await page.locator('[data-question-id="1"] [role="button"]').click();
    await expect(page.locator('#inline-edit-1-question')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#inline-edit-2-question')).toBeVisible();
  });

  test('quiz: karta jest wyśrodkowana pionowo na desktopie', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await login(page);
    await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=center');

    const card = page.getByTestId('quiz-card');
    await expect(card).toBeVisible();
    const box = await card.boundingBox();
    expect(box).not.toBeNull();

    const cardCenter = box.y + box.height / 2;
    expect(Math.abs(cardCenter - 450)).toBeLessThan(80);
  });

  test('loader: pasek znika po zakończeniu żądania', async ({ page }) => {
    await login(page);
    await page.route(/\/api\/questions\?page=1/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      return route.fulfill(json({ questions: [], total: 0, pages: 1 }));
    });

    await page.goto('/questions');
    const loader = page.getByTestId('global-loader');
    await expect(loader).toBeVisible();
    await expect(loader).toHaveCount(0, { timeout: 10000 });
  });

  test('mobile: szczegóły pytania otwierają się w modalu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page);
    await page.goto('/questions');

    const firstRow = page.locator('[data-question-id] [role="button"]').first();
    await expect(firstRow).toBeVisible();
    await firstRow.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('ID 1');
    await expect(dialog).toContainText('E2E: stolica Polski');

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  });

  test('mobile: BaseModal otwiera się jako bottom sheet', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page);
    await page.goto('/questions');

    const firstRow = page.locator('[data-question-id] [role="button"]').first();
    await expect(firstRow).toBeVisible();
    await firstRow.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(350);
    const box = await dialog.boundingBox();
    expect(box).toBeTruthy();
    expect(Math.abs(box.y + box.height - 844)).toBeLessThan(3);
    expect(box.width).toBeGreaterThan(350);
  });

  test('mobile: kategoria otwiera szczegóły pytania w modalu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page);
    await page.goto('/category/E2E');

    const card = page.getByRole('button', { name: /E2E: stolica Polski/ }).first();
    await expect(card).toBeVisible();
    await card.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Pytanie ID 1');
    await expect(dialog).toContainText('Warszawa');

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  });

  test('admin: skrót N otwiera formularz także z innej zakładki', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Panel administratora' })).toBeVisible();

    await page.getByRole('button', { name: 'Użytkownicy', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Zarejestrowani użytkownicy' })).toBeVisible();

    await page.keyboard.press('n');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('#question-text')).toBeFocused();
  });

  test('admin: modal dodawania pytania ma focus trap i Escape', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Panel Administratora' })).toBeVisible();

    const trigger = page.getByRole('button', { name: /Dodaj pytanie/ });
    await trigger.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))))
      .toBe(true);

    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
    }
    const focusInside = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="dialog"]'))
    );
    expect(focusInside).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
  });

  test('admin: walidacja nowego pytania oznacza brakujące pola', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: /Dodaj pytanie/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Zapisz pytanie' }).click();

    await expect(dialog).toContainText('Podaj treść pytania.');
    await expect(dialog).toContainText('Podaj treść odpowiedzi A.');
    await expect(dialog).toContainText('Wskaż dokładnie jedną poprawną odpowiedź.');
    await expect(dialog).toContainText('Wybierz kategorię.');
    await expect(page.locator('#question-text')).toBeFocused();
  });

  test('admin: nowa kategoria jest widoczna w polu wyboru po dodaniu', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: /Dodaj pytanie/ }).click();

    const dialog = page.getByRole('dialog');
    const categorySelect = dialog.locator('#category');
    await categorySelect.selectOption('__nowa__');

    const newCategoryInput = dialog.getByPlaceholder('Nowa kategoria');
    await fillAndVerify(newCategoryInput, 'Nowa kategoria E2E');
    await dialog.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: /Dodano nową kategorię/ })
    ).toBeVisible();

    await expect(categorySelect).toHaveValue('Nowa kategoria E2E');
    await expect(categorySelect.locator('option:checked')).toHaveText('Nowa kategoria E2E');
    await expect(newCategoryInput).toHaveCount(0);
  });

  test('admin: auto-edycja i auto-oznaczenie po przewinięciu do końca', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();

    await page.getByRole('checkbox', { name: /Edycja od razu po wybraniu pytania/ }).check();
    await page
      .getByRole('checkbox', {
        name: /Automatycznie oznacz jako sprawdzone po przewinięciu do końca/,
      })
      .check();

    await page.goto('/category/E2E');

    await expect(page.getByRole('heading', { name: /Edycja pytania/ })).toBeVisible();

    await page
      .getByRole('button', { name: /E2E: 2 \+ 2/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: /Edycja pytania.*ID 2/ })).toBeVisible();

    const scroller = page.getByTestId('question-editor-scroll');
    const metrics = await scroller.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);

    const updateRequest = page.waitForRequest(
      (request) => request.method() === 'PUT' && request.url().includes('/questions/2')
    );
    await scroller.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      element.dispatchEvent(new Event('scroll'));
    });

    const request = await updateRequest;
    const payload = request.postDataJSON();
    expect(payload.flagged).toBe(true);
    expect(payload.bad).toBe(false);
    expect(payload.unknown).toBe(false);
    await expect(page.getByRole('heading', { name: /Edycja pytania/ })).not.toBeVisible();
  });

  test('admin: tworzy grupę kategorii i widać ją na stronie głównej', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Grupy', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Grupy kategorii' })).toBeVisible();

    await page.getByPlaceholder('Nazwa nowej grupy').fill('Nowa grupa');
    await page.getByRole('button', { name: 'Dodaj', exact: true }).click();
    await expect(page.getByLabel('Nazwa grupy Nowa grupa')).toHaveValue('Nowa grupa');

    await page.getByLabel('Grupa dla kategorii E2E').selectOption({ label: 'Nowa grupa' });
    await page.getByRole('button', { name: 'Zapisz grupy' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: /Grupy kategorii zostały zapisane/ })
    ).toBeVisible();

    await page.goto('/');
    const groupTab = page.getByRole('button', { name: 'Nowa grupa', exact: true });
    await expect(groupTab).toBeVisible();
    await groupTab.click();
    await expect(page.locator('[data-category="E2E"]')).toBeVisible();
  });

  test('offline: zapis grup kategorii czeka w kolejce i wysyła się po powrocie sieci', async ({
    page,
    context,
  }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Grupy', exact: true }).click();

    await page.getByPlaceholder('Nazwa nowej grupy').fill('Offline grupa');
    await page.getByRole('button', { name: 'Dodaj', exact: true }).click();
    await page.getByLabel('Grupa dla kategorii E2E').selectOption({ label: 'Offline grupa' });

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.getByRole('button', { name: 'Zapisz grupy' }).click();

    await expect(page.getByRole('alert').filter({ hasText: /Zapisano lokalnie/ })).toBeVisible();

    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').some(
              (op) => op.type === 'category-groups-update'
            )
          ),
        { timeout: 10000 }
      )
      .toBe(true);

    expect(
      await page.evaluate(() => {
        const groups = JSON.parse(localStorage.getItem('category-groups-v1') || '[]');
        return groups.some((group) => group.name === 'Offline grupa');
      })
    ).toBe(true);

    const puts = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/api/category-groups')) {
        puts.push(request.postDataJSON());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(puts).toHaveLength(1);
  });

  test('offline: motyw zapisuje się lokalnie i wysyła po powrocie sieci', async ({
    page,
    context,
  }) => {
    await login(page);
    await page.goto('/user');
    await page.getByRole('tab', { name: 'Wygląd' }).click();
    await page.getByRole('button', { name: 'Ciemny motyw' }).click();

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.getByRole('button', { name: 'Zapisz motyw' }).click();

    await expect(page.getByRole('alert').filter({ hasText: /zapisany lokalnie/ })).toBeVisible();

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const queue = JSON.parse(localStorage.getItem('offline-queue-v1') || '[]');
            return queue.some(
              (op) => op.type === 'profile-update' && op.payload?.option === 'dark'
            );
          }),
        { timeout: 10000 }
      )
      .toBe(true);

    const updates = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/api/users/update-profile')) {
        updates.push(request.postDataJSON());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(updates.some((payload) => payload.option === 'dark')).toBe(true);
  });

  test('offline: czyszczenie historii kategorii czeka w kolejce', async ({ page, context }) => {
    await login(page);
    await page.getByRole('button', { name: 'Widok kafelków' }).click();

    const card = page.locator('[data-category="E2E"]').first();
    await card.getByRole('button', { name: 'Więcej akcji: E2E' }).click();

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.getByRole('menuitem', { name: 'Wyczyść historię kategorii' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: /Historia kategorii "E2E" została wyczyszczona/ })
    ).toBeVisible();

    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').some(
              (op) => op.type === 'clear-category-history' && op.payload?.category === 'E2E'
            )
          ),
        { timeout: 10000 }
      )
      .toBe(true);

    const clears = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/api/users/clear-category')) {
        clears.push(request.postDataJSON());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(clears.some((payload) => payload.category === 'E2E')).toBe(true);
  });

  test('offline: czyszczenie całej historii czeka w kolejce', async ({ page, context }) => {
    const entry = {
      clientId: 'history-offline-clear',
      type: 'quiz',
      category: 'E2E',
      correct: 1,
      wrong: 0,
      data: '2026-11-20T10:00:00.000Z',
      time: 10,
      list: [{ id_questions: 1, answer: 'answer_a', correct: true }],
      questionTimes: [Date.parse('2026-11-20T10:00:05.000Z') / 1000],
    };
    await page.route('**/api/users/history*', (route) => route.fulfill(json([entry])));

    await login(page);
    await page.goto('/history');
    await expect(page.getByRole('button', { name: 'Wyczyść historię' })).toBeVisible();

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.getByRole('button', { name: 'Wyczyść historię' }).click();
    await page.getByRole('button', { name: /Tak, usuń historię/ }).click();

    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').some(
              (op) => op.type === 'clear-history'
            )
          ),
        { timeout: 10000 }
      )
      .toBe(true);

    const updates = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/api/users/update-profile')) {
        updates.push(request.postDataJSON());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(updates.some((payload) => payload.clearHistory === true)).toBe(true);
  });

  test('admin: walidacja nowego użytkownika pokazuje błędy', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Użytkownicy', exact: true }).click();
    await page.getByRole('button', { name: 'Dodaj użytkownika' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Dodaj', exact: true }).click();

    await expect(dialog).toContainText('Login musi mieć 3–32 znaków.');
    await expect(dialog).toContainText('Hasło musi mieć co najmniej 8 znaków.');
    await expect(page.locator('#new-user-login')).toBeFocused();
  });

  test('admin: dodaje i usuwa użytkownika', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Użytkownicy', exact: true }).click();

    await expect(page.locator('tbody tr').first()).toContainText('admin');

    await page.getByRole('button', { name: 'Dodaj użytkownika' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#new-user-login').fill('e2e.nowy');
    await dialog.locator('#new-user-password').fill('haslo123');
    await dialog.getByRole('button', { name: 'Dodaj', exact: true }).click();

    await expect(page.locator('tbody tr').filter({ hasText: 'e2e.nowy' })).toBeVisible();

    await page.getByRole('button', { name: 'Usuń użytkownika e2e.nowy' }).click();
    await page.getByRole('button', { name: 'Usuń konto' }).click();

    await expect(page.locator('tbody tr').filter({ hasText: 'e2e.nowy' })).toHaveCount(0);
  });

  test('admin: kolejka offline pokazuje oczekujące dane i pozwala wysłać', async ({ page }) => {
    await login(page);
    await page.goto('/admin');

    await page.evaluate(() => {
      const now = Date.now();
      localStorage.setItem(
        'offline-queue-v1',
        JSON.stringify([
          {
            type: 'hquestion',
            payload: { id: 1, correct: true, category: 'E2E' },
            queuedAt: now - 60000,
          },
          { type: 'question-delete', payload: { ID: 2 }, queuedAt: now - 30000 },
          {
            type: 'import-excel',
            payload: { fileId: 'import-e2e', name: 'pytania.xlsx', size: 2048 },
            queuedAt: now,
          },
        ])
      );
      window.dispatchEvent(new Event('offline-queue-changed'));
    });

    await page.getByRole('button', { name: 'Kolejka', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Kolejka synchronizacji' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Operacje oczekujące (3)' })).toBeVisible();
    await expect(page.getByText('Odpowiedź na pytanie #1')).toBeVisible();
    await expect(page.getByText('Usunięcie pytania #2')).toBeVisible();
    await expect(page.getByText('Import Excel: pytania.xlsx')).toBeVisible();

    await page.getByRole('button', { name: 'Pokaż dane techniczne' }).first().click();
    await expect(page.locator('pre').first()).toContainText('"type": "hquestion"');

    await page.getByRole('button', { name: 'Wyślij teraz', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: /Wysłano/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Kolejka jest pusta' })).toBeVisible();
  });

  test('admin: zakładka Krasnoludek pokazuje podgląd animacji', async ({ page }) => {
    await login(page);
    await page.goto('/admin');

    await page.getByRole('button', { name: 'Krasnoludek', exact: true }).click();

    const tab = page.getByTestId('admin-mascot-tab');
    await expect(tab).toBeVisible();
    const mascot = tab.getByTestId('dwarf-mascot');
    await expect(mascot).toBeVisible();
    await expect(tab.getByText('Idle — oddech i mruganie')).toBeVisible();

    await tab.getByRole('button', { name: 'Celebracja', exact: true }).click();
    await expect(mascot.getByText('Świetny wynik! Tak trzymaj.')).toBeVisible();
  });

  test('admin: pobiera kopię bazy jako plik JSON', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Kopia bazy', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Kopia zapasowa bazy' })).toBeVisible();
    await expect(page.getByText(/Atlas M0 nie wykonuje automatycznych kopii/)).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Pobierz kopię (JSON)' }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('quiz-backup-test.json');
    const filePath = await download.path();
    const payload = JSON.parse(await fs.promises.readFile(filePath, 'utf8'));
    expect(payload.format).toBe('quiz-app-backup');
    expect(payload.collections.questions).toHaveLength(2);

    await expect(
      page.getByRole('alert').filter({ hasText: /Kopia bazy została pobrana/ })
    ).toBeVisible();
  });

  test('admin: wgrywa kopię bazy przez formularz i wylogowuje', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Kopia bazy', exact: true }).click();

    const backup = {
      format: 'quiz-app-backup',
      formatVersion: 1,
      createdAt: '2026-12-01T10:00:00.000Z',
      collections: {
        questions: [
          { ID: 1, question: 'Pytanie z kopii?' },
          { ID: 2, question: 'Drugie pytanie?' },
        ],
        users: [{ _id: 'u1', login: 'admin' }],
        answer_events: [],
        quiz_sessions: [],
      },
    };

    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: 'quiz-backup-test.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(backup)),
      });

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('quiz-backup-test.json');
    await expect(dialog).toContainText('Pytania');
    await expect(dialog).toContainText('2');

    await dialog.locator('#restore-password').fill('admin');
    await dialog.locator('#restore-confirm').fill('PRZYWRÓĆ');
    await dialog.getByRole('button', { name: 'Przywróć bazę' }).click();

    await expect(page.getByRole('alert').filter({ hasText: /Baza przywrócona/ })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('kategoria: strzałki wybierają pytania bez przewijania strony', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await login(page);
    await page.goto('/category/E2E');

    await expect(page.locator('[data-question-id="1"]')).toBeVisible();
    await expect(
      page.locator('[data-question-id="1"] [role="button"][aria-current="true"]')
    ).toBeVisible();
    await page.keyboard.press('ArrowDown');

    await expect(page.locator('[data-question-id="2"] [role="button"]')).toBeFocused();

    const metrics = await page.evaluate(() => ({
      scrollY: window.scrollY,
      documentHeight: document.scrollingElement.scrollHeight,
      viewportHeight: window.innerHeight,
    }));
    expect(metrics.scrollY).toBe(0);
    expect(metrics.documentHeight).toBeLessThanOrEqual(metrics.viewportHeight + 1);
  });

  test('kategoria: przełączniki oznaczeń aktualizują kartę i listę', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await login(page);
    const updates = [];
    const bulkUpdates = [];
    await page.route(/\/api\/questions\/(?:\d+|flagged)$/, (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      const body = route.request().postDataJSON();
      if (route.request().url().endsWith('/flagged')) {
        bulkUpdates.push(body);
        return route.fulfill(
          json({ success: true, modifiedCount: 1, flagged: body.flagged })
        );
      }
      updates.push(body);
      return route.fulfill(json({ success: true }));
    });

    await page.goto('/category/E2E');
    await expect(page.locator('[data-question-id="1"]')).toBeVisible();

    await page.locator('label[for="flagged-1"]').click();
    await expect(page.locator('#flagged-1')).toBeChecked();
    await expect(page.locator('[data-question-id="1"] [title="Sprawdzone"]')).toBeVisible();

    await page.locator('label[for="bad-1"]').click();
    await expect(page.locator('#bad-1')).toBeChecked();
    await expect(page.locator('[data-question-id="1"] [title="Złe"]')).toBeVisible();

    await page.locator('label[for="unknown-1"]').click();
    await expect(page.locator('#unknown-1')).toBeChecked();
    await expect(page.locator('[data-question-id="1"] [title="Nie wiem"]')).toBeVisible();
    await expect.poll(() => updates.at(-1)?.unknown).toBe(true);

    await page.getByRole('button', { name: /Oznacz wszystkie jako sprawdzone/ }).click();
    await expect(
      page.getByRole('button', { name: /Odznacz wszystkie jako niesprawdzone/ })
    ).toBeVisible();
    await expect(page.locator('[data-question-id="2"] [title="Sprawdzone"]')).toBeVisible();
    await expect.poll(() => bulkUpdates.length).toBe(1);
    expect(bulkUpdates[0]).toEqual({ flagged: true, category: 'E2E' });
    expect(updates.length).toBe(3);
    // BaseButton ignoruje kliknięcia w oknie 300 ms (efekt ripple).
    await page.waitForTimeout(350);

    await page.getByRole('button', { name: /Odznacz wszystkie jako niesprawdzone/ }).click();
    await expect(
      page.getByRole('button', { name: /Oznacz wszystkie jako sprawdzone/ })
    ).toBeVisible();
    await expect(page.locator('[data-question-id="1"] [title="Sprawdzone"]')).toHaveCount(0);
    await expect.poll(() => bulkUpdates.length).toBe(2);
    expect(bulkUpdates[1]).toEqual({ flagged: false, category: 'E2E' });
    expect(updates.length).toBe(3);
    expect(updates.every((body) => body && !('_id' in body))).toBe(true);

    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('questions-changed', {
          detail: {
            type: 'bulk',
            action: 'flag',
            flagged: true,
            category: 'E2E',
          },
        })
      );
    });
    await expect(page.locator('[data-question-id="2"] [title="Sprawdzone"]')).toBeVisible();
    await expect(page.locator('[data-question-id="1"] [title="Sprawdzone"]')).toBeVisible();
  });

  test('offline: masowe oznaczenie pytań trafia do kolejki i wysyła się po powrocie sieci', async ({
    page,
    context,
  }) => {
    await login(page);
    await page.goto('/category/E2E');
    await expect(page.locator('[data-question-id="1"]')).toBeVisible();

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.getByRole('button', { name: /Oznacz wszystkie jako sprawdzone/ }).click();
    await expect(page.locator('[data-question-id="2"] [title="Sprawdzone"]')).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const queue = JSON.parse(localStorage.getItem('offline-queue-v1') || '[]');
          const op = queue.find((entry) => entry.type === 'questions-flag');
          return op ? `${op.payload.flagged}|${op.payload.category}` : '';
        })
      )
      .toBe('true|E2E');

    const flagRequests = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/questions/flagged')) {
        flagRequests.push(request.postDataJSON());
      }
    });
    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        () =>
          page.evaluate(
            () => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length
          ),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(flagRequests).toEqual([{ flagged: true, category: 'E2E' }]);
  });

  test('lista pytań: wysokość ekranu i strzałki bez przewijania strony', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await login(page);
    await page.goto('/questions');

    await expect(page.locator('[data-question-id="1"]')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-question-id="2"] [role="button"]')).toBeFocused();

    const metrics = await page.evaluate(() => ({
      scrollY: window.scrollY,
      documentHeight: document.scrollingElement.scrollHeight,
      viewportHeight: window.innerHeight,
    }));
    expect(metrics.scrollY).toBe(0);
    expect(metrics.documentHeight).toBeLessThanOrEqual(metrics.viewportHeight + 1);
  });

  test('lista pytań: wewnętrzny scroll listy nie przewija strony', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await login(page);

    const manyQuestions = Array.from({ length: 40 }, (_, index) => ({
      ID: index + 1,
      question: `Pytanie testowe ${index + 1}?`,
      answer_a: { answer: 'A', isCorret: true },
      answer_b: { answer: 'B', isCorret: false },
      answer_c: { answer: 'C', isCorret: false },
      category: 'E2E',
      description: 'test',
    }));

    await page.route('**/api/questions?page=1&limit=20', (route) =>
      route.fulfill(
        json({
          questions: manyQuestions,
          total: manyQuestions.length,
          pages: 1,
        })
      )
    );

    await page.goto('/questions');
    const list = page.locator('.question-list-scroll');
    await expect(list).toBeVisible();

    const sizes = await list.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    expect(sizes.scrollHeight).toBeGreaterThan(sizes.clientHeight);

    await list.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      element.dispatchEvent(new Event('scroll'));
    });

    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(
      await page.evaluate(() => document.scrollingElement.scrollHeight <= window.innerHeight + 1)
    ).toBe(true);
  });

  test('egzamin: dzieli ponad 1000 ID na paczki zamiast zwracać 400', async ({ page }) => {
    await login(page);
    const ids = Array.from({ length: 1200 }, (_, index) => index + 1);
    const chunkSizes = [];

    page.on('request', (request) => {
      if (request.method() !== 'GET' || !request.url().includes('/questions?ids=')) return;
      const value = new URL(request.url()).searchParams.get('ids') || '';
      chunkSizes.push(value.split(',').filter(Boolean).length);
    });

    await page.goto(`/exam?ids=${ids.join(',')}&length=2&categories=E2E&time=60`);
    await expect(page.getByRole('heading', { name: /E2E:/ }).first()).toBeVisible({
      timeout: 15000,
    });

    expect(chunkSizes.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...chunkSizes)).toBeLessThanOrEqual(500);
  });

  test('kategoria: nowe pytanie z SSE pojawia się bez ponownego pobierania listy', async ({ page }) => {
    let categoryCalls = 0;
    await page.route('**/api/questions/category/**', (route) => {
      categoryCalls += 1;
      return route.fulfill(json(questions));
    });
    await login(page);
    await page.goto('/category/E2E');
    await expect(page.locator('[data-question-id="1"]')).toBeVisible();
    const callsBefore = categoryCalls;

    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('questions-changed', {
          detail: {
            type: 'create',
            question: {
              ID: 99,
              question: 'Nowe pytanie z SSE?',
              answer_a: { answer: 'A', isCorret: true },
              answer_b: { answer: 'B', isCorret: false },
              answer_c: { answer: 'C', isCorret: false },
              category: 'E2E',
              description: 'test',
            },
          },
        })
      );
    });

    await expect(page.locator('[data-question-id="99"]')).toBeVisible();
    expect(categoryCalls).toBe(callsBefore);

    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('questions-changed', {
          detail: {
            type: 'update',
            question: {
              ID: 100,
              question: 'Pytanie przeniesione do kategorii?',
              answer_a: { answer: 'A', isCorret: true },
              answer_b: { answer: 'B', isCorret: false },
              answer_c: { answer: 'C', isCorret: false },
              category: 'E2E',
              description: 'test',
            },
          },
        })
      );
    });
    await expect(page.locator('[data-question-id="100"]')).toBeVisible();
    expect(categoryCalls).toBe(callsBefore);
  });

  test('duplikaty: rozwinięcie jednego pytania rozwija całą grupę', async ({ page }) => {
    await login(page);
    await page.route('**/api/questions/all', (route) =>
      route.fulfill(
        json({
          duplicates: [questions],
        })
      )
    );

    await page.goto('/duplikaty');
    await expect(page.getByRole('heading', { name: /Grupa 1/ })).toBeVisible();

    await page.getByText('E2E: stolica Polski?').first().click();

    await expect(page.locator('article').filter({ hasText: 'E2E: stolica Polski?' })).toContainText(
      'Odpowiedzi:'
    );
    await expect(page.locator('article').filter({ hasText: 'E2E: 2 + 2 = ?' })).toContainText(
      'Odpowiedzi:'
    );
  });

  test('duplikaty: edycja i usuwanie działają lokalnie bez przeładowania listy', async ({ page }) => {
    const makeQuestion = (ID, question) => ({
      ID,
      question,
      answer_a: { answer: 'A', isCorret: true },
      answer_b: { answer: 'B', isCorret: false },
      answer_c: { answer: 'C', isCorret: false },
      category: 'E2E',
      description: 'test',
      updatedAt: '2026-11-25T10:00:00.000Z',
    });
    const groupsPayload = [
      [makeQuestion(1, 'E2E: stolica Polski?'), makeQuestion(2, 'E2E: stolica Polski?')],
      [makeQuestion(3, 'E2E: 2 + 2 = ?'), makeQuestion(4, 'E2E: 2 + 2 = ?')],
    ];
    let allCalls = 0;
    let putBody = null;
    let deletedPath = null;

    await page.route('**/api/questions/all', (route) => {
      allCalls += 1;
      return route.fulfill(json({ duplicates: groupsPayload }));
    });
    await page.route('**/api/questions/*', async (route) => {
      const request = route.request();
      const method = request.method();
      if (method === 'PUT') {
        putBody = request.postDataJSON();
        return route.fulfill(
          json({ ...makeQuestion(1, putBody.question), ...putBody, updatedAt: new Date().toISOString() })
        );
      }
      if (method === 'DELETE') {
        deletedPath = new URL(request.url()).pathname;
        return route.fulfill(json({ success: true }));
      }
      return route.fallback();
    });

    await login(page);
    await page.goto('/duplikaty');
    await expect(page.getByRole('heading', { name: /Grupa 1/ })).toBeVisible();
    expect(allCalls).toBe(1);

    // Edycja przez modal: tekst znormalizowany tak samo, więc grupa zostaje.
    const firstCard = page.locator('article').filter({ hasText: 'E2E: stolica Polski?' }).first();
    await firstCard.getByTitle('Edytuj').click();
    await page.locator('#edit-question-text').fill('E2E: stolica Polski??');
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();
    await expect(page.getByText('E2E: stolica Polski??').first()).toBeVisible();
    expect(putBody?.question).toBe('E2E: stolica Polski??');
    expect(allCalls).toBe(1);

    // SSE update z innego źródła aktualizuje treść w miejscu (bez /questions/all i spinnera).
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('questions-changed', {
          detail: {
            type: 'update',
            question: { ID: 3, question: 'E2E: 2 + 2 = ??', category: 'E2E' },
          },
        })
      );
    });
    await expect(page.getByText('E2E: 2 + 2 = ??').first()).toBeVisible();
    expect(allCalls).toBe(1);

    // Usuwanie lokalne: po usunięciu ID 2 grupa zostaje singlem i znika.
    const secondCard = page.locator('article').filter({ hasText: 'E2E: stolica Polski?' }).nth(1);
    await secondCard.getByTitle('Usuń').click();
    await page.getByRole('button', { name: 'Tak, usuń' }).click();
    await expect(page.locator('article').filter({ hasText: 'E2E: stolica Polski' })).toHaveCount(0);
    expect(deletedPath).toContain('/api/questions/2');
    expect(allCalls).toBe(1);

    // SSE delete też działa lokalnie bez przeładowania.
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent('questions-changed', { detail: { type: 'delete', ID: 4 } })
      );
    });
    await expect(page.getByText('E2E: 2 + 2 = ??')).toHaveCount(0);
    expect(allCalls).toBe(1);
  });

  test('admin: import przez wklejenie tabeli z duplikatami', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('link', { name: 'Wklej z arkusza' }).click();
    await expect(page).toHaveURL(/\/admin\/import\/paste/);

    const tsv = [
      'Pytanie\tOdp A\tPoprawna A\tOdp B\tPoprawna B\tOdp C\tPoprawna C\tKategoria\tOpis',
      'To samo pytanie?\tA1\ttrue\tB1\tfalse\tC1\tfalse\tTest\tOpis 1',
      'To samo pytanie?\tA2\tfalse\tB2\ttrue\tC2\tfalse\tTest\tOpis 2',
      'Unikalne pytanie?\tA3\ttrue\tB3\tfalse\tC3\tfalse\tTest\tOpis 3',
    ].join('\n');

    await page.locator('#paste-import-text').fill(tsv);
    await page.getByRole('button', { name: 'Wczytaj do tabeli' }).click();

    await expect(page.locator('tbody tr')).toHaveCount(3);
    await page.getByRole('button', { name: 'Szukaj duplikatów' }).click();
    await expect(
      page.locator('#main').getByText(/Znaleziono 1 grupę duplikatów/)
    ).toBeVisible();

    const requestPromise = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().includes('/questions/import/rows')
    );
    await page.getByRole('button', { name: /Importuj/ }).click();
    const request = await requestPromise;
    const payload = request.postDataJSON();
    expect(payload.rows).toHaveLength(2);

    await expect(
      page.getByRole('alert').filter({ hasText: /Zaimportowano 2 pytań/ })
    ).toBeVisible();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('admin: podgląd wklejonego importu paginuje duże tabele', async ({ page }) => {
    await login(page);
    await page.goto('/admin/import/paste');

    const lines = [
      'Pytanie\tOdp A\tPoprawna A\tOdp B\tPoprawna B\tOdp C\tPoprawna C\tKategoria',
    ];
    for (let i = 1; i <= 105; i += 1) {
      lines.push(`Pytanie ${i}?\tA${i}\ttrue\tB${i}\tfalse\tC${i}\tfalse\tTest`);
    }
    await page.locator('#paste-import-text').fill(lines.join('\n'));
    await page.getByRole('button', { name: 'Wczytaj do tabeli' }).click();

    await expect(page.getByText('Wiersze: 105')).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(100);
    await expect(page.getByText('Strona 1 z 2')).toBeVisible();

    await page.getByRole('button', { name: 'Następna' }).click();
    await expect(page.locator('tbody tr')).toHaveCount(5);
    await expect(page.getByText('Strona 2 z 2')).toBeVisible();
    const firstRow = page.locator('tbody tr').first();
    await expect(firstRow.locator('td').first()).toHaveText('101');
    await expect(firstRow.locator('textarea').first()).toHaveValue('Pytanie 101?');

    await page.getByRole('button', { name: 'Poprzednia' }).click();
    await expect(page.getByText('Strona 1 z 2')).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(100);
  });

  test('admin: walidacja wklejonego wiersza liczy błędy lokalnie', async ({ page }) => {
    await login(page);
    await page.goto('/admin/import/paste');
    const tsv = [
      'Pytanie\tOdp A\tPoprawna A\tOdp B\tPoprawna B\tOdp C\tPoprawna C\tKategoria',
      '\tA1\ttrue\tB1\tfalse\tC1\tfalse\t',
    ].join('\n');

    await page.locator('#paste-import-text').fill(tsv);
    await page.getByRole('button', { name: 'Wczytaj do tabeli' }).click();

    await expect(page.getByText('błędy: 1')).toBeVisible();
    await expect(page.getByText('Brak treści pytania.')).toBeVisible();
    const importButton = page.getByRole('button', { name: /Importuj/ });
    await expect(importButton).toBeDisabled();

    const row = page.locator('tbody tr').first();
    await row.locator('textarea').first().fill('Test');
    await expect(page.getByText('Brak treści pytania.')).toHaveCount(0);
    await expect(page.getByText('błędy: 1')).toBeVisible();
    await expect(importButton).toBeDisabled();

    await row.locator('input[type="text"]').fill('Kategoria testowa');
    await expect(page.getByText('błędy: 1')).toHaveCount(0);
    await expect(importButton).toBeEnabled();
  });

  test('admin: import Excel pokazuje pasek postępu do końca operacji', async ({ page }) => {
    await login(page);
    await page.goto('/admin');

    await page.route('**/api/questions/import/excel', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      return route.fulfill(json({ added: 2, skipped: 0, durationMs: 900 }));
    });

    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: 'pytania.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from('fake-xlsx-content'),
      });

    const progress = page.getByRole('progressbar');
    await expect(progress).toBeVisible();
    await expect(progress).toHaveAttribute('aria-valuemin', '0');
    await expect(
      page.getByRole('status').filter({ hasText: /Importowanie|Wysyłanie|Serwer/ })
    ).toBeVisible();
    await expect(
      page.getByRole('alert').filter({ hasText: /Dodano 2 nowych pytań/ })
    ).toBeVisible();
    await expect(progress).toHaveCount(0);
  });

  test('admin: import z arkusza pokazuje pasek postępu', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('link', { name: 'Wklej z arkusza' }).click();
    await expect(page).toHaveURL(/\/admin\/import\/paste/);

    const tsv = [
      'Pytanie\tOdp A\tPoprawna A\tOdp B\tPoprawna B\tOdp C\tPoprawna C\tKategoria\tOpis',
      'Pytanie z postępem?\tA\ttrue\tB\tfalse\tC\tfalse\tE2E\tOpis',
    ].join('\n');
    await page.locator('#paste-import-text').fill(tsv);
    await page.getByRole('button', { name: 'Wczytaj do tabeli' }).click();

    await page.route('**/api/questions/import/rows', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      return route.fulfill(json({ added: 1, durationMs: 900 }));
    });

    await page.getByRole('button', { name: /Importuj/ }).click();

    const progress = page.getByRole('progressbar');
    await expect(progress).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: /Importowanie|Wysyłanie|Serwer/ })
    ).toBeVisible();
    await expect(
      page.getByRole('alert').filter({ hasText: /Zaimportowano 1 pytań/ })
    ).toBeVisible();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(progress).toHaveCount(0);
  });

  test('admin: usuwanie użytkownika pokazuje pasek postępu', async ({ page }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Użytkownicy', exact: true }).click();

    await page.getByRole('button', { name: 'Dodaj użytkownika' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#new-user-login').fill('e2e.progress');
    await dialog.locator('#new-user-password').fill('haslo123');
    await dialog.getByRole('button', { name: 'Dodaj', exact: true }).click();
    await expect(page.locator('tbody tr').filter({ hasText: 'e2e.progress' })).toBeVisible();

    await page.route('**/api/users/*', async (route) => {
      if (route.request().method() === 'DELETE') {
        await new Promise((resolve) => setTimeout(resolve, 900));
        return route.fallback();
      }
      return route.fallback();
    });

    await page.getByRole('button', { name: 'Usuń użytkownika e2e.progress' }).click();
    await page.getByRole('button', { name: 'Usuń konto' }).click();

    const progress = page.getByRole('progressbar');
    await expect(progress).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: /Usuwanie konta e2e\.progress/ })
    ).toBeVisible();
    await expect(
      page.getByRole('alert').filter({ hasText: /Usunięto użytkownika e2e\.progress/ })
    ).toBeVisible();
    await expect(progress).toHaveCount(0);
    await expect(page.locator('tbody tr').filter({ hasText: 'e2e.progress' })).toHaveCount(0);
  });

  test('offline: wynik trafia do kolejki i wysyła się po powrocie sieci', async ({
    page,
    context,
  }) => {
    await login(page);

    const sentAnswers = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/users/hquestion')) {
        sentAnswers.push(request.postDataJSON());
      }
    });

    await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=e2e');
    // Poczekaj na pytanie, zanim odetniemy sieć (start quizu pobiera dane).
    await expect(
      page.getByRole('heading', { name: /E2E: stolica Polski|E2E: 2 \+ 2/ })
    ).toBeVisible();

    // Zdejmujemy mocki, żeby offline naprawdę kończył się błędem sieci.
    await page.unroute('**/api/**');
    await goOffline(page, context);

    await answerAllCorrectly(page);
    await expect(page.getByRole('heading', { name: 'Podsumowanie testu' })).toBeVisible();

    const queueWhileOffline = await page.evaluate(
      () => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length
    );
    expect(queueWhileOffline).toBeGreaterThan(0);

    // Postęp i wynik muszą być od razu w IndexedDB (reload offline nic nie gubi).
    const readCache = (store) =>
      page.evaluate(
        (storeName) =>
          new Promise((resolve) => {
            const open = indexedDB.open('quiz-user-cache');
            open.onerror = () => resolve([]);
            open.onsuccess = () => {
              const get = open.result
                .transaction(storeName, 'readonly')
                .objectStore(storeName)
                .get('all');
              get.onerror = () => resolve([]);
              get.onsuccess = () => resolve(get.result?.value || []);
            };
          }),
        store
      );

    await expect
      .poll(async () => (await readCache('hquestion')).length, { timeout: 10000 })
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await readCache('history')).length, { timeout: 10000 })
      .toBeGreaterThan(0);

    // Przywracamy API i sieć, żeby kolejka mogła się opróżnić.
    sentAnswers.length = 0;
    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(sentAnswers.length).toBeGreaterThan(0);
  });

  test('offline: ekran nigdy wcześniej nieotwarty ładuje się z precache', async ({
    page,
    context,
  }) => {
    await login(page);

    // Poczekaj, aż service worker zainstaluje precache i przejmie stronę.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, {
      timeout: 20000,
    });

    await goOffline(page, context);
    await page.goto('/history');

    await expect(page.getByRole('heading', { name: 'Historia nauki' })).toBeVisible();
  });

  test('PWA: prompt instalacji znika po instalacji i po odrzuceniu', async ({ page }) => {
    await login(page);

    const dispatchInstallEvent = () =>
      page.evaluate(() => {
        const event = new Event('beforeinstallprompt', { cancelable: true });
        Object.defineProperty(event, 'prompt', {
          value: () => {
            window.__installPrompted = true;
            return Promise.resolve();
          },
        });
        Object.defineProperty(event, 'userChoice', {
          value: Promise.resolve({ outcome: 'accepted' }),
        });
        window.dispatchEvent(event);
      });

    await dispatchInstallEvent();
    const banner = page.getByRole('region', { name: 'Instalacja aplikacji' });
    await expect(banner).toBeVisible({ timeout: 8000 });

    await banner.getByRole('button', { name: 'Zainstaluj' }).click();
    expect(await page.evaluate(() => window.__installPrompted)).toBe(true);
    await expect(banner).not.toBeVisible();

    await dispatchInstallEvent();
    await expect(banner).toBeVisible({ timeout: 8000 });
    await banner.getByRole('button', { name: 'Zamknij propozycję instalacji' }).click();
    await expect(banner).not.toBeVisible();

    expect(
      await page.evaluate(() => Boolean(localStorage.getItem('pwa-install-dismissed-v1')))
    ).toBe(true);

    await page.reload();
    await page.waitForTimeout(2500);
    await expect(banner).not.toBeVisible();
  });

  test('offline: pasek można ukryć, a po powrocie sieci pokazuje się ponownie', async ({
    page,
    context,
  }) => {
    await login(page);

    await goOffline(page, context);
    const banner = page.getByRole('status').filter({ hasText: 'Tryb offline' });
    await expect(banner).toBeVisible();

    await page.getByRole('button', { name: /Ukryj powiadomienie o braku połączenia/ }).click();
    await expect(banner).not.toBeVisible();

    await context.setOffline(false);
    await page.waitForTimeout(300);
    await goOffline(page, context);
    await expect(banner).toBeVisible();
  });

  test('offline: edycja pytania trafia do kolejki i wysyła się po powrocie sieci', async ({
    page,
    context,
  }) => {
    // CI bywa wolniejsze przy zapisie inline + kolejce offline.
    test.slow();
    await login(page);
    await page.goto('/questions');
    await page.locator('[data-question-id="1"] [role="button"]').click();

    const details = page.getByTestId('question-details');
    await details.getByRole('button', { name: 'Edytuj' }).click();

    const questionField = page.locator('#inline-edit-1-question');
    await expect(questionField).toBeVisible();
    await fillAndVerify(questionField, 'E2E offline: zmienione pytanie?');

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();

    const queuedUpdate = () =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').some(
          (op) => op.type === 'question-update' && op.payload.ID === 1
        )
      );

    await expect.poll(queuedUpdate, { timeout: 10000 }).toBe(true);
    await expect(details).toContainText('E2E offline: zmienione pytanie?');

    const updates = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().includes('/questions/1')) {
        updates.push(request.postDataJSON());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(updates.length).toBeGreaterThan(0);
  });

  test('offline: nowe pytanie czeka w kolejce i wysyła się po powrocie sieci', async ({
    page,
    context,
  }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: /Dodaj pytanie/ }).click();

    const dialog = page.getByRole('dialog');
    await fillAndVerify(dialog.locator('#answer-a'), 'Tak');
    await fillAndVerify(dialog.locator('#answer-b'), 'Nie');
    await fillAndVerify(dialog.locator('#answer-c'), 'Może');
    await fillAndVerify(dialog.locator('#question-text'), 'E2E offline: nowe pytanie?');
    await dialog.locator('#correct-a').click();
    await dialog.locator('#category').selectOption('E2E');

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await dialog.getByRole('button', { name: 'Zapisz pytanie' }).click();

    await expect(dialog).not.toBeVisible();

    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').some(
              (op) => op.type === 'question-create'
            )
          ),
        { timeout: 10000 }
      )
      .toBe(true);

    const creates = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/questions')) {
        creates.push(request.postDataJSON());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(creates).toHaveLength(1);
    expect(creates[0].question).toBe('E2E offline: nowe pytanie?');
  });

  test('offline: usunięcie pytania czeka w kolejce i wysyła się po powrocie sieci', async ({
    page,
    context,
  }) => {
    await login(page);
    await page.goto('/questions');
    await page.locator('[data-question-id="1"] [role="button"]').click();

    const details = page.getByTestId('question-details');
    await details.getByRole('button', { name: 'Usuń' }).click();

    const confirm = page.getByRole('dialog');
    await expect(confirm).toContainText('Usuń pytanie');

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await confirm.getByRole('button', { name: 'Tak, usuń' }).click();

    await expect(page.locator('[data-question-id="1"]')).toHaveCount(0);
    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').some(
              (op) => op.type === 'question-delete' && op.payload.ID === 1
            )
          ),
        { timeout: 10000 }
      )
      .toBe(true);

    const deletes = [];
    page.on('request', (request) => {
      if (request.method() === 'DELETE' && request.url().includes('/questions/1')) {
        deletes.push(request.url());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(deletes).toHaveLength(1);
  });

  test('offline: duplikaty liczą się z lokalnego cache', async ({ page, context }) => {
    await login(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForTimeout(2000); // snapshot pytań → IndexedDB

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.goto('/duplikaty');

    await expect(page.getByText('Brak duplikatów pytań')).toBeVisible({ timeout: 15000 });
  });

  test('admin: grupowa edycja pytań wysyła jedno żądanie bulk', async ({ page }) => {
    await login(page);
    const bulkRequests = [];
    const singleUpdates = [];
    page.on('request', (request) => {
      if (request.method() !== 'PUT') return;
      if (/\/api\/questions\/\d+$/.test(request.url())) singleUpdates.push(request.url());
    });
    await page.route(/\/api\/questions\/batch$/, (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      const body = route.request().postDataJSON();
      bulkRequests.push(body);
      return route.fulfill(json({ success: true, updatedCount: body.ids.length }));
    });

    await page.goto('/admin');
    await page.getByRole('button', { name: 'Grupowa edycja', exact: true }).click();
    await page.locator('#batch-ids').fill('1-2');
    await page.getByRole('button', { name: 'Pobierz pytania' }).click();
    await expect(page.getByText('E2E: stolica Polski')).toBeVisible();
    await page.locator('#batch-category').selectOption('E2E');
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: /Zaktualizowano 2 pytań/ })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Znalezione pytania/ })).toHaveCount(0);
    expect(bulkRequests).toEqual([{ ids: [1, 2], category: 'E2E' }]);
    expect(singleUpdates).toHaveLength(0);
  });

  test('admin: podgląd grupowej edycji paginuje duże listy', async ({ page }) => {
    await login(page);
    const manyQuestions = Array.from({ length: 150 }, (_, index) => ({
      ID: index + 1,
      question: `Pytanie ${index + 1}?`,
      answer_a: { answer: 'A', isCorret: true },
      answer_b: { answer: 'B', isCorret: false },
      answer_c: { answer: 'C', isCorret: false },
      category: 'E2E',
      description: 'test',
    }));
    await page.route(/\/api\/questions\?ids=/, (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return route.fulfill(json({ questions: manyQuestions }));
    });

    await page.goto('/admin');
    await page.getByRole('button', { name: 'Grupowa edycja', exact: true }).click();
    await page.locator('#batch-ids').fill('1-150');
    await page.getByRole('button', { name: 'Pobierz pytania' }).click();

    await expect(
      page.getByRole('heading', { name: 'Znalezione pytania (150)' })
    ).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(100);
    await expect(page.getByText('Strona 1 z 2')).toBeVisible();

    await page.getByRole('button', { name: 'Następna' }).click();
    await expect(page.getByText('Strona 2 z 2')).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(50);
    await expect(page.getByText('Wiersze 101–150 z 150')).toBeVisible();
  });

  test('offline: grupowa edycja pytań trafia do kolejki', async ({ page, context }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Grupowa edycja', exact: true }).click();

    await page.locator('#batch-ids').fill('1,2');
    await page.getByRole('button', { name: 'Pobierz pytania' }).click();
    await expect(page.getByText('E2E: stolica Polski')).toBeVisible();

    await page.locator('#batch-category').selectOption('E2E');

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const queue = JSON.parse(localStorage.getItem('offline-queue-v1') || '[]');
            const ops = queue.filter((op) => op.type === 'questions-batch-update');
            if (ops.length !== 1) return '';
            const ids = (ops[0].payload?.ids || []).map(String).sort();
            return `${ids.join(',')}|${ops[0].payload?.category || ''}`;
          }),
        { timeout: 10000 }
      )
      .toBe('1,2|E2E');

    const batchUpdates = [];
    const singleUpdates = [];
    page.on('request', (request) => {
      if (request.method() !== 'PUT') return;
      if (/\/api\/questions\/batch$/.test(request.url())) {
        batchUpdates.push(request.postDataJSON());
      } else if (/\/api\/questions\/\d+$/.test(request.url())) {
        singleUpdates.push(request.url());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(batchUpdates).toEqual([{ ids: [1, 2], category: 'E2E' }]);
    expect(singleUpdates).toHaveLength(0);
  });

  test('offline: nowe pytanie jest widoczne na liście do synchronizacji', async ({
    page,
    context,
  }) => {
    await login(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForTimeout(1500); // snapshot pytań → IndexedDB

    await page.goto('/admin');
    await page.getByRole('button', { name: /Dodaj pytanie/ }).click();
    const dialog = page.getByRole('dialog');
    await fillAndVerify(dialog.locator('#answer-a'), 'Tak');
    await fillAndVerify(dialog.locator('#answer-b'), 'Nie');
    await fillAndVerify(dialog.locator('#answer-c'), 'Może');
    await fillAndVerify(dialog.locator('#question-text'), 'E2E offline: widoczne pytanie?');
    await dialog.locator('#correct-a').click();
    await dialog.locator('#category').selectOption('E2E');

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await dialog.getByRole('button', { name: 'Zapisz pytanie' }).click();
    await expect(dialog).not.toBeVisible();

    await page.goto('/questions');
    await expect(page.getByText('E2E offline: widoczne pytanie?').first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByText('Nowe', { exact: true }).first()).toBeVisible();

    await mockApi(page);
    await context.setOffline(false);
    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    await page.waitForTimeout(1200);
    await expect(page.getByText('E2E offline: widoczne pytanie?')).toHaveCount(0);
  });

  test('konflikt edycji: 409 pokazuje ostrzeżenie i wersję z serwera', async ({ page }) => {
    // CI bywa wolniejsze przy edycji inline i obsłudze 409.
    test.slow();
    await login(page);
    await page.goto('/questions');
    await page.locator('[data-question-id="1"] [role="button"]').click();

    const details = page.getByTestId('question-details');
    await details.getByRole('button', { name: 'Edytuj' }).click();
    const field = page.locator('#inline-edit-1-question');
    await expect(field).toBeVisible();
    await fillAndVerify(field, 'Moja wersja?');

    await page.route('**/api/questions/1', async (route) => {
      if (route.request().method() === 'PUT') {
        return route.fulfill(
          json(
            {
              message: 'Pytanie zostało zmienione w innym miejscu.',
              conflict: true,
              question: {
                ...questions[0],
                question: 'Wersja z serwera?',
                updatedAt: '2026-11-26T10:00:00.000Z',
              },
            },
            409
          )
        );
      }
      return route.continue();
    });

    await page.getByRole('button', { name: 'Zapisz zmiany' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'zmienione w innym miejscu' })
    ).toBeVisible();
    await expect(details).toContainText('Wersja z serwera?');
  });

  test('offline: import Excel czeka w kolejce i wysyła się po powrocie sieci', async ({
    page,
    context,
  }) => {
    // CI i wolniejsze maszyny potrzebują zapasu na odczyt pliku i kolejkę.
    test.slow();
    await login(page);
    await page.goto('/admin');

    await page.unroute('**/api/**');
    await goOffline(page, context);

    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: 'pytania.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from('fake-xlsx-content'),
      });

    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').some(
              (op) => op.type === 'import-excel'
            )
          ),
        { timeout: 10000 }
      )
      .toBe(true);

    const uploads = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/questions/import/excel')) {
        uploads.push(request.url());
      }
    });

    await mockApi(page);
    await page.evaluate(() => {
      window.__e2eImportAlerts = [];
      const record = () => {
        document.querySelectorAll('[role="alert"]').forEach((element) => {
          const text = element.textContent || '';
          if (text.includes('Import z kolejki') && !window.__e2eImportAlerts.includes(text)) {
            window.__e2eImportAlerts.push(text);
          }
        });
      };
      new MutationObserver(record).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      record();
    });
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(uploads).toHaveLength(1);
    expect(await page.evaluate(() => window.__e2eImportAlerts.length)).toBeGreaterThan(0);
  });

  test('offline: wklejone pytania czekają w kolejce i wysyłają się po powrocie sieci', async ({
    page,
    context,
  }) => {
    await login(page);
    await page.goto('/admin');
    await page.getByRole('link', { name: 'Wklej z arkusza' }).click();
    await expect(page).toHaveURL(/\/admin\/import\/paste/);

    const tsv = [
      'Pytanie\tOdp A\tPoprawna A\tOdp B\tPoprawna B\tOdp C\tPoprawna C\tKategoria\tOpis',
      'Offline z arkusza?\tA\ttrue\tB\tfalse\tC\tfalse\tE2E\tOpis',
    ].join('\n');
    await page.locator('#paste-import-text').fill(tsv);
    await page.getByRole('button', { name: 'Wczytaj do tabeli' }).click();
    await expect(page.locator('tbody tr')).toHaveCount(1);

    await page.unroute('**/api/**');
    await goOffline(page, context);
    await page.getByRole('button', { name: /Importuj/ }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('alert').filter({ hasText: /kolejce offline/ })).toBeVisible();

    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').some(
              (op) => op.type === 'import-rows'
            )
          ),
        { timeout: 10000 }
      )
      .toBe(true);

    const uploads = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/questions/import/rows')) {
        uploads.push(request.postDataJSON());
      }
    });

    await mockApi(page);
    await context.setOffline(false);

    await expect
      .poll(
        async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('offline-queue-v1') || '[]').length),
        { timeout: 15000 }
      )
      .toBe(0);
    expect(uploads).toHaveLength(1);
    expect(uploads[0].rows).toHaveLength(1);
    expect(uploads[0].rows[0].question).toBe('Offline z arkusza?');
  });

  test('konto: eksport danych i usunięcie konta', async ({ page }) => {
    await login(page);
    await page.goto('/user');
    await page.getByRole('tab', { name: 'Bezpieczeństwo', exact: true }).click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Pobierz moje dane' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^quiz-app-dane-.*\.json$/);

    await page.getByRole('button', { name: 'Usuń konto' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#delete-account-password').fill('admin');
    await dialog.getByRole('button', { name: 'Usuń konto' }).click();

    await expect(page).toHaveURL(/\/login$/);
  });

  test('skróty: ? otwiera pomoc, g h wraca na pulpit', async ({ page }) => {
    await login(page);
    await page.goto('/questions');
    await page.getByRole('heading', { name: 'Wszystkie pytania' }).click();

    await page.keyboard.press('Shift+/');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Skróty klawiszowe');

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();

    await page.goto('/user');
    await page.getByText('Zarządzaj profilem, wyglądem i preferencjami nauki.').click();
    await page.keyboard.press('g');
    await page.keyboard.press('h');

    await expect(page.getByRole('heading', { name: /Cześć/ })).toBeVisible();
  });

  test('quiz: odpowiedź wybrana klawiaturą odblokowuje „Następne”', async ({ page }) => {
    await login(page);
    await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=kb');

    // Wyłącz auto-next, żeby sprawdzić stan przycisku po wyborze.
    await page.getByRole('button', { name: /Auto-Next/ }).click();

    // Pytania są tasowane — wybieramy poprawną odpowiedź do widocznego pytania.
    const isCapitalQuestion = await page
      .getByRole('heading', { name: /stolica Polski/ })
      .isVisible()
      .catch(() => false);
    const answer = isCapitalQuestion
      ? page.getByRole('button', { name: /^\w\s*Warszawa$/ })
      : page.getByRole('button', { name: /^\w\s*4$/ });

    await expect(answer).toBeVisible();
    await answer.focus();
    await expect(answer).toBeFocused();

    await page.keyboard.press('Enter');

    await expect(page.getByRole('button', { name: /Następne/ })).toBeEnabled();
    await expect(answer).toBeFocused();
    await expect(answer).toHaveAttribute('aria-disabled', 'true');
  });

  test('logowanie i strona główna bez poważnych naruszeń WCAG', { tag: '@mascot' }, async ({ page }) => {
    // Wyłącz animacje wejścia — axe skanowałby kolory w trakcie przenikania.
    await page.emulateMedia({ reducedMotion: 'reduce' });

    const serious = (violations) =>
      violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();
    await page.waitForTimeout(300);

    const loginResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(serious(loginResults.violations)).toEqual([]);

    await login(page);
    await page.waitForTimeout(2000);

    const homeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(serious(homeResults.violations)).toEqual([]);

    await page.goto('/questions');
    await expect(page.getByText(/Wczytano \d+ z \d+/)).toBeVisible();
    await page.waitForTimeout(800);
    const questionsResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(serious(questionsResults.violations)).toEqual([]);

    await page.goto('/user');
    await page.waitForTimeout(1200);
    const userResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(serious(userResults.violations)).toEqual([]);
  });

  test('kluczowe widoki bez poważnych naruszeń WCAG (light/dark)', { tag: '@mascot' }, async ({
    page,
  }) => {
    // Komplet widoków w dwóch motywach + axe; z maskotką 3D skan trwa kilkadziesiąt sekund.
    test.slow();
    await page.emulateMedia({ reducedMotion: 'reduce' });

    const serious = (violations) =>
      violations.filter((violation) => ['serious', 'critical'].includes(violation.impact));

    const scan = async (label) => {
      await page.waitForTimeout(400);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const found = serious(results.violations);
      expect(found, `${label}: ${JSON.stringify(found.map((violation) => violation.id))}`).toEqual(
        []
      );
    };

    await login(page);

    for (const theme of ['light', 'dark']) {
      // Wracamy na pulpit — reload na /quiz zostawiłby nas w trybie focus.
      await page.goto('/');
      await page.getByRole('heading', { name: /Cześć/ }).waitFor({
        state: 'visible',
        timeout: 30000,
      });
      await page.evaluate((value) => localStorage.setItem('theme', value), theme);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: /Cześć/ }).waitFor({
        state: 'visible',
        timeout: 30000,
      });
      await scan(`home-${theme}`);

      await page.getByRole('button', { name: /Własny zestaw/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await scan(`home-custom-set-${theme}`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).not.toBeVisible();

      await page.goto('/history');
      await page.waitForTimeout(600);
      await scan(`history-${theme}`);

      await page.goto('/questions');
      await page.waitForTimeout(600);
      await scan(`questions-${theme}`);

      await page.goto('/user');
      await page.waitForTimeout(600);
      await scan(`user-${theme}`);

      await page.getByRole('tab', { name: 'Krasnoludek' }).click();
      await scan(`user-mascot-${theme}`);

      await page.goto('/admin');
      await page.waitForTimeout(800);
      await scan(`admin-${theme}`);

      await page.goto('/admin/import/paste');
      await expect(
        page.getByRole('heading', { name: 'Wklej pytania z arkusza' })
      ).toBeVisible();
      await scan(`paste-import-${theme}`);

      await page.goto('/nie-ma-takiej-strony');
      await expect(page.getByTestId('not-found')).toBeVisible();
      await scan(`not-found-${theme}`);

      await page.goto('/server-error');
      await expect(page.getByTestId('server-error')).toBeVisible();
      await scan(`server-error-${theme}`);

      await page.goto('/quiz?length=2&categories=E2E&ids=1,2&r=a11y');
      await expect(
        page.getByRole('heading', { name: /E2E: stolica Polski|E2E: 2 \+ 2/ })
      ).toBeVisible();
      await scan(`quiz-${theme}`);
    }
  });
});

test.describe('odporność na stare chunki po wdrożeniu', () => {
  // Bez SW, żeby przechwycić żądanie chunku i podać HTML (jak Vercel po deployu).
  test.use({ serviceWorkers: 'block' });

  test('błąd importu chunku przeładowuje stronę i otwiera nowy widok', async ({ page }) => {
    await mockApi(page);
    await login(page);

    let reloads = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) reloads += 1;
    });

    let firstChunk = true;
    await page.route(/\/assets\/UserPanel-[A-Za-z0-9_-]+\.js$/, async (route) => {
      if (firstChunk) {
        firstChunk = false;
        return route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html><body>stale chunk</body></html>',
        });
      }
      return route.continue();
    });

    await page.getByRole('link', { name: /Panel użytkownika/ }).click();

    // Strona przeładowuje się do świeżego index.html (raz, bez pętli).
    await expect.poll(() => reloads, { timeout: 10000 }).toBeGreaterThan(1);
    await page.waitForLoadState('load');

    // Po reloadzie możemy wylądować na poprzedniej trasie albo na Home.
    if (!page.url().endsWith('/user')) {
      await page.getByRole('link', { name: /Panel użytkownika/ }).click();
    }

    await expect(page.getByText('Zarządzaj profilem, wyglądem i preferencjami nauki.')).toBeVisible(
      { timeout: 15000 }
    );
    await expect(page.getByRole('tab', { name: 'Nauka', exact: true })).toBeVisible();
  });
});
