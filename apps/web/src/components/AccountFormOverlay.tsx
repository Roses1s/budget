import {
  formatMoney,
  parseMoneyToKopecks,
  type AccountDto,
  type AccountType,
} from '@budget/shared';
import * as Switch from '@radix-ui/react-switch';
import { Archive, Lock, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  useCreateAccountMutation,
  useDeleteAccountMutation,
  useUpdateAccountMutation,
} from '../hooks/useBudgetData';
import { triggerHaptic } from '../lib/haptics';
import { ACCOUNT_TYPE_ICONS, ACCOUNT_TYPE_LABELS } from '../lib/icons';
import { AdaptiveOverlay } from './AdaptiveOverlay';
import { ConfirmDialog } from './ConfirmDialog';

interface AccountFormOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: AccountDto | null;
}

const ACCOUNT_TYPES: AccountType[] = ['card', 'cash', 'savings', 'other'];

export function AccountFormOverlay({ open, onOpenChange, account }: AccountFormOverlayProps) {
  const isEdit = Boolean(account);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('card');
  const [initialRaw, setInitialRaw] = useState('0');
  const [isPersonal, setIsPersonal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const createMut = useCreateAccountMutation();
  const updateMut = useUpdateAccountMutation();
  const deleteMut = useDeleteAccountMutation();

  useEffect(() => {
    if (open) {
      setError(null);
      setConfirmDeleteOpen(false);
      if (account) {
        setName(account.name);
        setType(account.type);
        setIsPersonal(account.isPersonal);
        setInitialRaw('0');
      } else {
        setName('');
        setType('card');
        setIsPersonal(false);
        setInitialRaw('');
      }
    }
  }, [open, account]);

  const parsedInitial = initialRaw.trim() === '' ? 0 : parseMoneyToKopecks(initialRaw);
  const isInitialValid = isEdit || parsedInitial !== null;
  const isBusy = createMut.isPending || updateMut.isPending || deleteMut.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Введите название счёта');
      return;
    }

    try {
      if (account) {
        await updateMut.mutateAsync({
          id: account.id,
          data: { name: trimmed, type },
        });
      } else {
        if (parsedInitial === null) {
          setError('Некорректный начальный баланс');
          return;
        }
        await createMut.mutateAsync({
          name: trimmed,
          type,
          initialBalance: parsedInitial,
          isPersonal,
        });
      }
      triggerHaptic(12);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить счёт');
    }
  };

  const handleToggleArchive = async () => {
    if (!account) return;
    setError(null);
    try {
      await updateMut.mutateAsync({
        id: account.id,
        data: { isArchived: !account.isArchived },
      });
      triggerHaptic(10);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обновить статус счёта');
    }
  };

  const handleDelete = async () => {
    if (!account) return;
    setError(null);
    try {
      await deleteMut.mutateAsync(account.id);
      triggerHaptic(12);
      setConfirmDeleteOpen(false);
      onOpenChange(false);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(err instanceof Error ? err.message : 'Не удалось удалить счёт');
    }
  };

  return (
    <>
      <AdaptiveOverlay
        open={open}
        onOpenChange={onOpenChange}
        title={isEdit ? 'Редактировать счёт' : 'Новый счёт'}
        footer={
          <button
            type="submit"
            form="account-form"
            disabled={isBusy || !name.trim() || !isInitialValid}
            className="no-select flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg active:opacity-90 disabled:opacity-45"
          >
            {isBusy ? 'Сохранение...' : isEdit ? 'Сохранить изменения' : 'Создать счёт'}
          </button>
        }
      >
        <form id="account-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="acc-name" className="block text-xs font-medium text-text-secondary">
              Название
            </label>
            <input
              id="acc-name"
              type="text"
              maxLength={50}
              placeholder="Например: Общая карта Т-Банк"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-text-secondary">Тип счёта</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {ACCOUNT_TYPES.map((t) => {
                const Icon = ACCOUNT_TYPE_ICONS[t];
                const active = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setType(t);
                    }}
                    className={`no-select flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors ${
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-bg text-text active:bg-surface-subtle'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{ACCOUNT_TYPE_LABELS[t]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {!account ? (
            <>
              <div>
                <label
                  htmlFor="acc-initial"
                  className="block text-xs font-medium text-text-secondary"
                >
                  Начальный баланс (₽)
                </label>
                <input
                  id="acc-initial"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  value={initialRaw}
                  onChange={(e) => setInitialRaw(e.target.value)}
                  className="tabular-nums mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 font-semibold text-text outline-none focus:border-accent"
                />
                {parsedInitial !== null && initialRaw.trim() !== '' ? (
                  <p className="tabular-nums mt-1 text-xs text-text-muted">
                    Начальный остаток: {formatMoney(parsedInitial)}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg p-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Lock className="h-4 w-4 shrink-0 text-text-secondary" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-text">Личный счёт</div>
                    <div className="text-xs text-text-muted">
                      Виден только вам; скрыт от партнёра
                    </div>
                  </div>
                </div>
                <Switch.Root
                  checked={isPersonal}
                  onCheckedChange={(v) => {
                    triggerHaptic(8);
                    setIsPersonal(v);
                  }}
                  aria-label="Личный счёт"
                  className="no-select relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-subtle transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent"
                >
                  <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
                </Switch.Root>
              </div>
            </>
          ) : (
            <div className="space-y-2.5 rounded-xl border border-border bg-bg p-3 text-xs text-text-secondary">
              <div className="flex items-center justify-between">
                <span>Текущий баланс</span>
                <span className="tabular-nums text-sm font-semibold text-text">
                  {formatMoney(account.balance)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Доступ</span>
                <span className="font-medium text-text">
                  {account.isPersonal ? 'Личный (только вы)' : 'Общий'}
                </span>
              </div>
            </div>
          )}

          {error ? (
            <div className="rounded-xl bg-expense-soft p-3 text-xs font-medium text-expense">
              {error}
            </div>
          ) : null}

          {isEdit && account ? (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleToggleArchive()}
                className="no-select flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text-secondary active:bg-surface-subtle"
              >
                {account.isArchived ? (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    Из архива
                  </>
                ) : (
                  <>
                    <Archive className="h-4 w-4" />В архив
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmDeleteOpen(true)}
                className="no-select flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-expense active:bg-expense-soft"
              >
                <Trash2 className="h-4 w-4" />
                Удалить
              </button>
            </div>
          ) : null}
        </form>
      </AdaptiveOverlay>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Удалить счёт?"
        description="Счёт можно удалить только если по нему ещё нет операций. Если операции уже есть, перенесите счёт в архив."
        confirmLabel="Удалить"
        pending={deleteMut.isPending}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
