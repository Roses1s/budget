// @vitest-environment jsdom
import { currentMoscowDate, currentMoscowTime, type TransactionDto } from '@budget/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TransactionFormOverlay } from './TransactionFormOverlay';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  clearShopping: vi.fn(),
}));

vi.mock('../hooks/useAuth', () => ({
  useMeQuery: () => ({
    data: {
      user: { id: 'user-1', name: 'Ваня', avatarColor: '#2563eb' },
      partner: null,
    },
  }),
}));

vi.mock('../hooks/useBudgetData', () => ({
  useAccountsQuery: () => ({
    data: [
      {
        id: 'account-1',
        name: 'Карта',
        type: 'card',
        balance: 100_000,
        isPersonal: false,
        isArchived: false,
      },
    ],
  }),
  useCategoriesQuery: () => ({
    data: [
      {
        id: 'category-1',
        name: 'Продукты',
        type: 'expense',
        icon: 'ShoppingCart',
        color: '#2563eb',
        isArchived: false,
      },
    ],
  }),
  useCreateTransactionMutation: () => ({ isPending: false, mutateAsync: mocks.create }),
  useUpdateTransactionMutation: () => ({ isPending: false, mutateAsync: mocks.update }),
  useDeleteTransactionMutation: () => ({ isPending: false, mutateAsync: mocks.delete }),
  useQuickTemplatesQuery: () => ({ data: [] }),
}));

vi.mock('../hooks/useTogether', () => ({
  useClearCheckedShoppingMutation: () => ({ mutateAsync: mocks.clearShopping }),
}));

vi.mock('../lib/haptics', () => ({ triggerHaptic: vi.fn() }));

vi.mock('./AdaptiveOverlay', () => ({
  AdaptiveOverlay: ({
    open,
    children,
    footer,
  }: {
    open: boolean;
    children: ReactNode;
    footer: ReactNode;
  }) =>
    open ? (
      <>
        {children}
        {footer}
      </>
    ) : null,
}));

vi.mock('./ConfirmDialog', () => ({
  ConfirmDialog: () => null,
}));

function createTransaction(time: string | null, id = 'transaction-1'): TransactionDto {
  return {
    id,
    type: 'expense',
    amount: 2_750,
    date: '2026-12-10',
    time,
    accountId: 'account-1',
    accountName: 'Карта',
    accountIsPersonal: false,
    toAccountId: null,
    toAccountName: null,
    categoryId: 'category-1',
    categoryName: 'Продукты',
    categoryIcon: 'ShoppingCart',
    categoryColor: '#2563eb',
    userId: 'user-1',
    userName: 'Ваня',
    userAvatarColor: '#2563eb',
    comment: 'Покупка',
    createdAt: 1,
    updatedAt: 1,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-17T06:05:00.000Z'));
  mocks.create.mockReset().mockResolvedValue(undefined);
  mocks.update.mockReset().mockResolvedValue(undefined);
  mocks.delete.mockReset().mockResolvedValue(undefined);
  mocks.clearShopping.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('TransactionFormOverlay time field', () => {
  it('defaults a new operation to the current Moscow time and submits it', () => {
    const onOpenChange = vi.fn();
    render(<TransactionFormOverlay open onOpenChange={onOpenChange} />);

    const timeInput = screen.getByLabelText('Время') as HTMLInputElement;
    expect(timeInput.value).toBe('09:05');
    expect(timeInput.value).toBe(currentMoscowTime());

    fireEvent.change(screen.getByLabelText('Сумма (₽)'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        date: currentMoscowDate(),
        time: '09:05',
      }),
    );
  });

  it('loads the saved time when editing and keeps date-only legacy operations blank', () => {
    const transaction = createTransaction('18:30');
    const { rerender } = render(
      <TransactionFormOverlay open onOpenChange={vi.fn()} transaction={transaction} />,
    );
    expect((screen.getByLabelText('Время') as HTMLInputElement).value).toBe('18:30');

    rerender(
      <TransactionFormOverlay
        open
        onOpenChange={vi.fn()}
        transaction={createTransaction(null, 'legacy-transaction')}
      />,
    );
    expect((screen.getByLabelText('Время') as HTMLInputElement).value).toBe('');
  });

  it('resets the time to now when duplicating an existing operation today', () => {
    render(
      <TransactionFormOverlay
        open
        onOpenChange={vi.fn()}
        transaction={createTransaction('18:30')}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Повторить сегодня' }));

    expect((screen.getByLabelText('Дата') as HTMLInputElement).value).toBe(currentMoscowDate());
    expect((screen.getByLabelText('Время') as HTMLInputElement).value).toBe('09:05');
  });
});
