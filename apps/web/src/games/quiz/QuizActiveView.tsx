import { QUIZ_QUICK_PHRASES, type QuizMatchDto, type QuizMode } from '@budget/shared';
import {
  Flag,
  Gift,
  HeartHandshake,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { GameReactionBar } from '../shared/GameReactionBar';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import { QuizQuestionList } from './QuizQuestionList';

interface QuizActiveViewProps {
  match: QuizMatchDto | null;
  myId: string;
  loading: boolean;
  listError: boolean;
  selectedMissing: boolean;
  listFetching: boolean;
  directFetching: boolean;
  errorText: string | null;
  answers: readonly (number | null)[];
  answeredCount: number;
  submitPending: boolean;
  abandonPending: boolean;
  reactionPending: boolean;
  onRetryList: () => void;
  onRetrySelected: () => void;
  onReturnToLobby: () => void;
  onRefresh: () => void;
  onOpenAbandon: () => void;
  onOpenSummary: () => void;
  onOpenRematch: (match: QuizMatchDto) => void;
  onSelectAnswer: (questionIndex: number, optionIndex: number) => void;
  onSubmitAnswers: () => void;
  onSendReaction: (matchId: string, text: string) => void | Promise<unknown>;
  onOpenBuilder: (mode: QuizMode) => void;
}

export function QuizActiveView({
  match,
  myId,
  loading,
  listError,
  selectedMissing,
  listFetching,
  directFetching,
  errorText,
  answers,
  answeredCount,
  submitPending,
  abandonPending,
  reactionPending,
  onRetryList,
  onRetrySelected,
  onReturnToLobby,
  onRefresh,
  onOpenAbandon,
  onOpenSummary,
  onOpenRematch,
  onSelectAnswer,
  onSubmitAnswers,
  onSendReaction,
  onOpenBuilder,
}: QuizActiveViewProps) {
  return (
    <>
      {loading ? (
        <div className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
      ) : listError ? (
        <div className="space-y-3 rounded-2xl border border-expense/35 bg-surface p-5 text-center">
          <p className="text-sm font-medium text-expense">Не удалось загрузить раунды викторины.</p>
          <button
            type="button"
            onClick={onRetryList}
            className="no-select inline-flex h-9 items-center rounded-xl border border-border bg-bg px-3.5 text-xs font-semibold text-text hover:bg-surface-subtle"
          >
            Повторить
          </button>
        </div>
      ) : selectedMissing ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-expense">Раунд не найден или недоступен.</p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onRetrySelected}
              className="no-select inline-flex h-9 items-center rounded-xl border border-border bg-bg px-3.5 text-xs font-semibold text-text hover:bg-surface-subtle"
            >
              Повторить
            </button>
            <button
              type="button"
              onClick={onReturnToLobby}
              className="no-select inline-flex h-9 items-center rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg"
            >
              К списку раундов
            </button>
          </div>
        </div>
      ) : match ? (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-text">{match.title}</h2>
                {match.mode === 'sync' ? (
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                    Блиц-совпадение
                  </span>
                ) : null}
                {match.status === 'abandoned' ? (
                  <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                    Отменён
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-text-muted">
                {match.mode === 'sync'
                  ? `Начал(а): ${match.authorName} · Отвечает: ${match.guesserName} · ${match.totalCount} вопр.`
                  : `Автор: ${match.authorName} · Угадывает: ${match.guesserName} · ${match.totalCount} вопр.`}
              </p>
            </div>
            {match.status === 'playing' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <PartnerOnlineBadge
                  partnerName={match.role === 'author' ? match.guesserName : match.authorName}
                  matchKey={`quiz:${match.id}`}
                />
                <button
                  type="button"
                  disabled={listFetching || directFetching}
                  onClick={onRefresh}
                  aria-label="Обновить раунд"
                  title="Обновить раунд"
                  className="no-select inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-text-muted hover:bg-surface-subtle hover:text-text disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${listFetching || directFetching ? 'animate-spin' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  disabled={abandonPending}
                  onClick={onOpenAbandon}
                  className="no-select inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-text-muted hover:bg-surface-subtle hover:text-text"
                >
                  <Flag className="h-3 w-3" />
                  <span>Отменить</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                {match.status === 'finished' ? (
                  <button
                    type="button"
                    onClick={onOpenSummary}
                    className="no-select inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-subtle"
                  >
                    <Trophy className="h-3.5 w-3.5 text-warning" />
                    <span>Итог</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onOpenRematch(match)}
                  className="no-select inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{match.rematchMatchId ? 'К реваншу' : 'Реванш'}</span>
                </button>
              </div>
            )}
          </div>

          {match.wager ? (
            <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 rounded-xl border border-accent/35 bg-accent-soft/50 px-3 py-2 text-xs">
              <span className="inline-flex min-w-0 flex-1 items-start gap-1.5 text-text">
                <Gift className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                <span className="min-w-0 whitespace-normal break-words">
                  <strong className="font-semibold text-accent">На кону:</strong> {match.wager}
                </span>
              </span>
              {match.status === 'finished' && match.winnerId === myId ? (
                <button
                  type="button"
                  onClick={onOpenSummary}
                  className="shrink-0 font-semibold text-accent hover:underline"
                >
                  {match.wagerCouponId ? 'Купон получен' : 'Забрать →'}
                </button>
              ) : null}
            </div>
          ) : null}

          {match.status === 'finished' && match.percent !== null ? (
            <div className="rounded-xl border border-accent/30 bg-accent-soft/50 p-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-xl font-bold text-text tabular-nums">
                  {match.correctCount} из {match.totalCount} ({match.percent}%)
                </div>
                <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-accent">
                  {match.mode === 'sync'
                    ? match.percent >= 60
                      ? 'На одной волне!'
                      : 'Разные взгляды!'
                    : match.percent >= 60
                      ? 'Отличное попадание!'
                      : 'Есть о чём поболтать'}
                </span>
              </div>
              {match.verdict ? (
                <p className="mt-1 text-xs text-text-secondary">{match.verdict}</p>
              ) : null}
            </div>
          ) : null}

          {errorText ? (
            <div className="rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense">
              {errorText}
            </div>
          ) : null}

          <QuizQuestionList match={match} answers={answers} onSelectAnswer={onSelectAnswer} />

          {match.canSubmit ? (
            <button
              type="button"
              disabled={submitPending || answeredCount < match.totalCount}
              onClick={onSubmitAnswers}
              className="no-select h-11 w-full rounded-xl bg-accent text-sm font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
            >
              {submitPending
                ? match.mode === 'sync'
                  ? 'Отправляем...'
                  : 'Проверяем...'
                : `${match.mode === 'sync' ? 'Отправить ответы' : 'Проверить ответы'} (${answeredCount}/${match.totalCount})`}
            </button>
          ) : match.status === 'playing' && match.role === 'author' ? (
            <p className="text-center text-xs text-text-muted">
              Ждём, пока {match.guesserName ?? 'партнёр'} пройдёт викторину — результаты появятся
              сразу!
            </p>
          ) : null}

          {match.status !== 'abandoned' ? (
            <div className="border-t border-border pt-3">
              <GameReactionBar
                phrases={QUIZ_QUICK_PHRASES}
                lastReaction={match.lastReaction}
                pending={reactionPending}
                onSend={(text) => onSendReaction(match.id, text)}
              />
            </div>
          ) : null}
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-surface/60 p-8 text-center">
          <HeartHandshake className="mx-auto h-7 w-7 text-accent" />
          <div className="mt-2 text-sm font-semibold text-text">Создайте первый раунд</div>
          <p className="mt-1 text-xs text-text-muted">
            Выберите 3–7 вопросов из готового банка (или напишите свои), отметьте правильные ответы
            о себе и отправьте партнёру!
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => onOpenBuilder('classic')}
              className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg"
            >
              <Plus className="h-4 w-4" />
              <span>Вопросы о себе</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenBuilder('sync')}
              className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-4 text-xs font-semibold text-accent"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Блиц-совпадение</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
