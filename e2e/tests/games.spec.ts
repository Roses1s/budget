import {
  expect,
  test,
  loginWithApi,
  assertNoHorizontalOverflow,
  dismissFridgeBannerIfVisible,
  VANYA,
  TANYA,
} from './helpers';

test.describe('Mini-Games', () => {
  test('lobby and legacy redirects', async ({ page }) => {
    await loginWithApi(page, VANYA);
    await page.goto('/games');

    await expect(page.getByRole('link', { name: /Морской бой.*1–2 игрока/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /УНО.*1–2 игрока/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /5 в ряд.*1–2 игрока/i })).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Как хорошо ты меня знаешь.*2 игрока/i }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /5 букв/i })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    await page.goto('/games/wordle');
    await expect(page).toHaveURL(/\/games$/);
    await page.goto('/games/uno');
    await expect(page).toHaveURL(/\/games\/uno-deluxe$/);
  });

  test('Battleship lobby, fleet setup, and one server-authoritative shot', async ({ page }) => {
    await loginWithApi(page, VANYA);
    await page.goto('/games/battleship');

    await expect(page.getByRole('radio', { name: /Залп/i })).toBeVisible();
    await page.getByRole('button', { name: /Строит вероятностную тепловую карту/i }).click();
    await expect(page.getByText('Расставьте свой флот')).toBeVisible();
    await page.getByRole('button', { name: 'По краям' }).click();
    await assertNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Готов к бою' }).click();
    await expect(page.getByText(/Ваш ход/i)).toBeVisible();
    await expect(page.getByLabel('Состав оставшегося флота').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const shotResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.endsWith('/shot'),
    );
    await page.getByRole('grid', { name: 'Поле соперника' }).getByRole('gridcell').first().click();
    expect((await shotResponse).status()).toBe(200);
    await expect(page.getByText(/Последний выстрел/i)).toBeVisible();
  });

  test('UNO rules Escape, stable play/draw flow, history, and compact-height layout', async ({
    page,
  }) => {
    await loginWithApi(page, VANYA);
    await page.goto('/games/uno-deluxe');
    await expect(page.getByRole('heading', { name: 'УНО', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Правила УНО' }).click();
    const rulesDialog = page.getByRole('dialog', { name: /Правила.*УНО/ });
    await expect(rulesDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(rulesDialog).toBeHidden();

    await page.getByRole('button', { name: 'Бот · лёгк.' }).click();
    await page.getByRole('button', { name: 'Открыть игровой стол' }).click();
    await expect(page.getByRole('button', { name: 'Выйти в лобби' })).toBeVisible();
    await dismissFridgeBannerIfVisible(page);
    await expect(page.getByText('Ваш ход')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const matchId = new URL(page.url()).searchParams.get('match');
    expect(matchId).toBeTruthy();
    await playOneUnoCard(page, matchId!);

    await page.getByRole('button', { name: /Сменить стол/i }).click();
    await page.getByRole('button', { name: 'История последних ходов' }).click();
    await expect(page.getByText('Последние ходы')).toBeVisible();
    await page.getByRole('button', { name: 'Закрыть историю' }).click();

    await page.setViewportSize({ width: 390, height: 640 });
    await expect(page.getByRole('button', { name: 'Выйти в лобби' })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test('Gomoku bot move, deep-link reload, and compact-height layout', async ({ page }) => {
    await loginWithApi(page, VANYA);
    await page.goto('/games/gomoku');
    await page.getByRole('button', { name: 'Против бота', exact: true }).click();
    await expect(page.getByText('Ваш ход').first()).toBeVisible();
    await expect(page).toHaveURL(/\/games\/gomoku\?match=/);

    const centerCell = page.getByRole('button', {
      name: /^Клетка 8, 8:/,
    });
    await expect(centerCell).toBeVisible();
    const isMobile = await page.evaluate(() => window.innerWidth < 768);
    const matchesMoveResponse = (response: import('@playwright/test').Response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/move');

    if (isMobile) {
      await centerCell.click();
      const confirmMove = page.getByRole('button', { name: 'Поставить', exact: true });
      await expect(centerCell).toHaveAttribute('aria-label', /предварительно поставлен/);
      await expect(confirmMove).toBeVisible();
      const moveResponse = page.waitForResponse(matchesMoveResponse);
      const [, response] = await Promise.all([confirmMove.click(), moveResponse]);
      expect(response.status()).toBe(200);
    } else {
      const moveResponse = page.waitForResponse(matchesMoveResponse);
      const [, response] = await Promise.all([centerCell.click(), moveResponse]);
      expect(response.status()).toBe(200);
    }
    await expect(centerCell).toHaveAttribute('aria-label', /крестик X|нолик O/);

    const gomokuUrl = page.url();
    await expect(page.getByText('Ваш ход').first()).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(gomokuUrl);
    await expect(page.getByText('Ваш ход').first()).toBeVisible();

    await page.setViewportSize({ width: 390, height: 640 });
    await assertNoHorizontalOverflow(page);
  });

  test('Quiz sync builder creates a deep-linked blitz round', async ({ page }) => {
    await loginWithApi(page, VANYA);
    await page.goto('/games/quiz');
    await page.getByRole('button', { name: 'Блиц: Кто из нас?' }).click();
    await expect(
      page.getByRole('button', { name: 'Блиц на совпадение', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('textbox', { name: 'Вопрос 1', exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Мой ответ в вопросе 1, вариант 1' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Отправить блиц партнёру' })).toBeVisible();

    const createResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/games/quiz/matches',
    );
    await page.getByRole('button', { name: 'Отправить блиц партнёру' }).click();
    expect((await createResponse).status()).toBe(201);
    await expect(page).toHaveURL(/\/games\/quiz\?match=/);
    await expect(page.getByText(/Блиц|совпад/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test('two-context PvP wager, surrender/rematch, and abandoned Quiz answer privacy', async ({
    browser,
    page,
  }) => {
    const tanyaContext = await browser.newContext();
    const tanyaPage = await tanyaContext.newPage();
    try {
      await loginWithApi(page, VANYA);
      await loginWithApi(tanyaPage, TANYA);

      const gomokuCreate = await page.request.post(apiUrl(page, '/api/games/gomoku/matches'), {
        data: { mode: 'pvp', boardSize: 11, wager: 'Кофе в постель' },
      });
      expect(gomokuCreate.status()).toBe(201);
      const gomokuMatchId = (await gomokuCreate.json()).match.id as string;

      const move = await page.request.post(
        apiUrl(page, `/api/games/gomoku/matches/${gomokuMatchId}/move`),
        { data: { x: 5, y: 5 } },
      );
      expect(move.status()).toBe(200);

      const surrender = await tanyaPage.request.post(
        apiUrl(tanyaPage, `/api/games/gomoku/matches/${gomokuMatchId}/abandon`),
      );
      expect(surrender.status()).toBe(200);
      expect((await surrender.json()).match.status).toBe('finished');

      const claim = await page.request.post(
        apiUrl(page, `/api/games/gomoku/matches/${gomokuMatchId}/claim-wager`),
      );
      expect(claim.status()).toBe(201);
      expect((await claim.json()).couponId).toBeTruthy();

      const rematch = await tanyaPage.request.post(
        apiUrl(tanyaPage, `/api/games/gomoku/matches/${gomokuMatchId}/rematch`),
      );
      expect(rematch.status()).toBe(201);
      expect((await rematch.json()).match.wager).toBeNull();

      const quizQuestions = [
        { prompt: 'Любимый напиток?', options: ['Кофе', 'Чай'], correctIndex: 0 },
        { prompt: 'Любимое время года?', options: ['Лето', 'Зима'], correctIndex: 1 },
        { prompt: 'Любимый жанр?', options: ['Комедия', 'Фантастика'], correctIndex: 0 },
      ];
      const quizCreate = await page.request.post(apiUrl(page, '/api/games/quiz/matches'), {
        data: { mode: 'classic', questions: quizQuestions },
      });
      expect(quizCreate.status()).toBe(201);
      const quizMatchId = (await quizCreate.json()).match.id as string;

      const abandonQuiz = await tanyaPage.request.post(
        apiUrl(tanyaPage, `/api/games/quiz/matches/${quizMatchId}/abandon`),
      );
      expect(abandonQuiz.status()).toBe(200);
      expect(
        (await abandonQuiz.json()).match.questions.map(
          (q: { correctIndex: number | null }) => q.correctIndex,
        ),
      ).toEqual([null, null, null]);

      const tanyaQuiz = await tanyaPage.request.get(
        apiUrl(tanyaPage, `/api/games/quiz/matches/${quizMatchId}`),
      );
      expect(tanyaQuiz.status()).toBe(200);
      expect(
        (await tanyaQuiz.json()).match.questions.map(
          (q: { correctIndex: number | null }) => q.correctIndex,
        ),
      ).toEqual([null, null, null]);

      const vanyaQuiz = await page.request.get(
        apiUrl(page, `/api/games/quiz/matches/${quizMatchId}`),
      );
      expect(vanyaQuiz.status()).toBe(200);
      expect(
        (await vanyaQuiz.json()).match.questions.map(
          (q: { correctIndex: number | null }) => q.correctIndex,
        ),
      ).toEqual([0, 1, 0]);
    } finally {
      await tanyaContext.close();
    }
  });
});

interface UnoCardDto {
  id: string;
  color: 'red' | 'yellow' | 'green' | 'blue' | 'wild';
  value: string;
}

interface UnoMatchDto {
  status: string;
  isMyTurn: boolean;
  myHand: UnoCardDto[];
  playableCardIds: string[];
  drawnCardId: string | null;
}

async function playOneUnoCard(page: import('@playwright/test').Page, matchId: string) {
  const valueLabels: Record<string, string> = {
    skip: 'Пропуск',
    reverse: 'Реверс',
    draw2: '+2',
    wild: 'Выбор цвета',
    wild4: '+4 и цвет',
  };
  const colorLabels: Record<Exclude<UnoCardDto['color'], 'wild'>, string> = {
    red: 'красный',
    yellow: 'жёлтый',
    green: 'зелёный',
    blue: 'синий',
  };

  const fetchMatch = async (): Promise<UnoMatchDto> => {
    const response = await page.request.get(
      apiUrl(page, `/api/games/uno-deluxe/matches/${matchId}`),
    );
    expect(response.status()).toBe(200);
    return ((await response.json()) as { match: UnoMatchDto }).match;
  };
  const playAfter = async (action: () => Promise<void>) => {
    const response = page.waitForResponse(
      (candidate) =>
        candidate.request().method() === 'POST' &&
        new URL(candidate.url()).pathname.endsWith('/play'),
    );
    const [, playResponse] = await Promise.all([action(), response]);
    expect(playResponse.status()).toBe(200);
  };

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const match = await fetchMatch();
    if (match.status !== 'playing')
      throw new Error('UNO match ended before a card could be played');

    if (!match.isMyTurn) {
      await expect
        .poll(async () => {
          const latest = await fetchMatch();
          return latest.isMyTurn || latest.status !== 'playing';
        })
        .toBe(true);
      continue;
    }

    if (match.playableCardIds.length === 0 && !match.drawnCardId) {
      const drawResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname.endsWith('/draw'),
      );
      await page.getByRole('button', { name: /Взять карту|Взять штраф/i }).click();
      expect((await drawResponse).status()).toBe(200);
      continue;
    }

    const card = match.myHand.find((item) => match.playableCardIds.includes(item.id));
    if (!card) throw new Error('UNO API returned no playable card for the current turn');
    const valueLabel = valueLabels[card.value] ?? card.value;
    const label = card.color === 'wild' ? valueLabel : `${valueLabel} (${colorLabels[card.color]})`;
    await expect(page.getByText('Ваш ход', { exact: true })).toBeVisible();

    if (match.drawnCardId) {
      const playButton = page.getByRole('button', { name: 'Сыграть сейчас' });
      await expect(playButton).toBeVisible();
      if (card.color === 'wild') {
        await playButton.click();
        const colorButton = page.getByRole('button', { name: /Красный/ });
        await expect(colorButton).toBeVisible();
        await playAfter(() => colorButton.click());
      } else {
        await playAfter(() => playButton.click());
      }
    } else {
      const cardButton = page.getByRole('button', { name: label, exact: true }).first();
      await expect(cardButton).toBeVisible();
      await expect(cardButton).toHaveAttribute('aria-pressed', 'false');
      await cardButton.click();
      await expect(cardButton).toHaveAttribute('aria-pressed', 'true');
      if (card.color === 'wild') {
        const colorButton = page.getByRole('button', { name: /Красный/ });
        await expect(colorButton).toBeVisible();
        await playAfter(() => colorButton.click());
      } else {
        const playButton = page.getByRole('button', { name: 'Положить', exact: true });
        await expect(playButton).toBeVisible();
        await expect(playButton).toBeEnabled();
        await playAfter(() => playButton.click());
      }
    }

    return;
  }

  throw new Error('UNO UI did not complete a card play within eight turns');
}

function apiUrl(page: import('@playwright/test').Page, pathname: string): string {
  return new URL(pathname, page.url()).toString();
}
