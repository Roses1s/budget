// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetHistoryOverlayStack } from '../../lib/historyOverlayStack';
import { GameSummaryModal } from './GameSummaryModal';

afterEach(() => {
  cleanup();
  resetHistoryOverlayStack();
});

function renderSummary(props: Partial<Parameters<typeof GameSummaryModal>[0]> = {}) {
  const onClose = props.onClose ?? vi.fn();
  return render(
    <MemoryRouter>
      <GameSummaryModal
        open
        onClose={onClose}
        outcome="lose"
        title="Итоги партии"
        subtitle="Партия завершена"
        {...props}
      />
    </MemoryRouter>,
  );
}

describe('GameSummaryModal', () => {
  it('renders metrics and sends an enabled wager-claim action', () => {
    const onClaimWager = vi.fn();
    renderSummary({
      metrics: [{ label: 'Ходы', value: '12' }],
      wager: 'Кофе в постель',
      canClaimWager: true,
      onClaimWager,
    });

    expect(screen.getByRole('dialog', { name: 'Итоги партии' })).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Забрать как купон' }));
    expect(onClaimWager).toHaveBeenCalledTimes(1);
  });

  it('disables pending claim and rematch actions and shows API errors', () => {
    renderSummary({
      wager: 'Ужин',
      canClaimWager: true,
      claimPending: true,
      onClaimWager: vi.fn(),
      error: 'Не удалось создать купон',
      primaryActionLabel: 'Реванш',
      primaryActionPending: true,
      onPrimaryAction: vi.fn(),
    });

    expect(screen.getByRole('button', { name: 'Создаём купон…' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(screen.getByRole('button', { name: 'Запуск…' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Не удалось создать купон')).toBeTruthy();
  });
});
