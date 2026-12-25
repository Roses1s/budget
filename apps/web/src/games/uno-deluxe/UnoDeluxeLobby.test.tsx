// @vitest-environment jsdom
import { pluralizeRu, type UnoListResponse, type UnoMatchSummaryDto } from '@budget/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnoDeluxeLobby } from './UnoDeluxeLobby';
import { THEME_ORDER } from './utils';

afterEach(cleanup);

function createMatch(id: string, mode: UnoMatchSummaryDto['mode']): UnoMatchSummaryDto {
  return {
    id,
    mode,
    rules: 'classic',
    status: 'finished',
    opponentName: mode === 'pvp' ? 'Таня' : 'Бот',
    isMyTurn: false,
    canCatchOpponentUno: false,
    myCardCount: 0,
    opponentCardCount: 0,
    didIWin: true,
    moveCount: 8,
    wager: null,
    wagerClaimed: false,
    updatedAt: 1,
    finishedAt: 1,
  };
}

function createListData(): UnoListResponse {
  return {
    activeMatches: [],
    recentMatches: [createMatch('pvp-match', 'pvp'), createMatch('bot-match', 'bot_easy')],
    pendingTurnsCount: 0,
    stats: {
      pvpWins: 0,
      pvpLosses: 0,
      botWins: 0,
      botLosses: 0,
      currentWinStreak: 0,
    },
  };
}

function renderLobby(listData = createListData()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <UnoDeluxeLobby
        listData={listData}
        showRules={false}
        onOpenRules={vi.fn()}
        onCloseRules={vi.fn()}
        onOpenMatch={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

describe('UnoDeluxeLobby', () => {
  it('describes the actual theme count without unsupported fullscreen or FPS claims', () => {
    renderLobby();

    expect(screen.getByText('Графический стол')).toBeTruthy();
    const description = screen.getByText(/Веер карт со свайпом вверх/).textContent ?? '';
    const themeLabel = `${THEME_ORDER.length} ${pluralizeRu(THEME_ORDER.length, 'тема', 'темы', 'тем')} оформления`;
    expect(description).toContain(themeLabel);
    expect(description).not.toMatch(/fullscreen|60\s*fps|полноэкранный/i);
  });

  it('shows PvP streak and lobby actions that await the player', () => {
    const listData = createListData();
    listData.stats.currentWinStreak = 3;
    listData.pendingTurnsCount = 1;
    listData.activeMatches = [
      {
        ...createMatch('active-match', 'pvp'),
        status: 'playing',
        isMyTurn: false,
        canCatchOpponentUno: true,
        finishedAt: null,
      },
    ];

    renderLobby(listData);

    expect(screen.getByText('Серия побед: 3')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Ждут вашего действия: 1');
    expect(screen.getByText('Можно поймать «УНО!»')).toBeTruthy();
  });

  it('exposes the selected game mode, rules, and history filter as pressed buttons', () => {
    renderLobby();

    const modeGroup = within(screen.getByRole('group', { name: 'Режим игры' }));
    const pvpMode = modeGroup.getByRole('button', { name: 'Вдвоём' });
    const easyBotMode = modeGroup.getByRole('button', { name: 'Бот · лёгк.' });
    expect(pvpMode.getAttribute('aria-pressed')).toBe('true');
    expect(easyBotMode.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(easyBotMode);
    expect(pvpMode.getAttribute('aria-pressed')).toBe('false');
    expect(easyBotMode.getAttribute('aria-pressed')).toBe('true');

    const rulesGroup = within(screen.getByRole('group', { name: 'Правила игры' }));
    const classicRules = rulesGroup.getByRole('button', { name: /Классика/ });
    expect(
      rulesGroup.getByRole('button', { name: /Цепочка \+2\/\+4/ }).getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(classicRules);
    expect(classicRules.getAttribute('aria-pressed')).toBe('true');

    const historyGroup = within(screen.getByRole('group', { name: 'Фильтр завершённых партий' }));
    const allMatches = historyGroup.getByRole('button', { name: 'Все' });
    const botMatches = historyGroup.getByRole('button', { name: 'Бот' });
    expect(allMatches.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(botMatches);
    expect(allMatches.getAttribute('aria-pressed')).toBe('false');
    expect(botMatches.getAttribute('aria-pressed')).toBe('true');
  });
});
