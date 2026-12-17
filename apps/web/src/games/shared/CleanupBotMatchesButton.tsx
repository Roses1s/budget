import { type GameBotCleanupResponse, type GameSlug } from '@budget/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { apiFetch } from '../../lib/api';
import { triggerHaptic } from '../../lib/haptics';
import { pluralizeRu } from './format';

interface CleanupBotMatchesButtonProps {
  gameSlug: GameSlug;
  count: number;
  className?: string;
  onCleaned?: () => void;
}

/** Кнопка массового удаления старых незавершённых партий с ботом (PvP не затрагиваются). */
export function CleanupBotMatchesButton({
  gameSlug,
  count,
  className = '',
  onCleaned,
}: CleanupBotMatchesButtonProps) {
  const [open, setOpen] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const qc = useQueryClient();

  const cleanupMut = useMutation({
    mutationFn: () =>
      apiFetch<GameBotCleanupResponse>(`/api/games/${gameSlug}/bot-matches/cleanup`, {
        method: 'POST',
      }),
    onSuccess: () => {
      setErrorText(null);
      setOpen(false);
      triggerHaptic(10);
      onCleaned?.();
      void qc.invalidateQueries({ queryKey: ['games'] });
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось очистить партии с ботом');
      triggerHaptic(20);
    },
  });

  if (count <= 0) return null;

  const countLabel = `${count} ${pluralizeRu(count, 'партию', 'партии', 'партий')}`;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          triggerHaptic(6);
          setErrorText(null);
          setOpen(true);
        }}
        className={`no-select inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2 py-1 text-[11px] font-medium text-text-muted transition-colors hover:border-expense/40 hover:text-expense active:scale-95 ${className}`}
      >
        <Trash2 className="h-3 w-3" />
        <span>Очистить с ботом ({count})</span>
      </button>

      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setErrorText(null);
        }}
        title="Очистить партии с ботом?"
        description={`Закроем ${countLabel} с ботом, которые не были доиграны. Партии вдвоём с партнёром останутся на месте.`}
        confirmLabel={cleanupMut.isPending ? 'Очищаем…' : 'Очистить'}
        cancelLabel="Отмена"
        danger
        pending={cleanupMut.isPending}
        error={errorText}
        onConfirm={() => {
          setErrorText(null);
          cleanupMut.mutate();
        }}
      />
    </>
  );
}
