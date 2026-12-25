import {
  normalizeQuizPrompt,
  QUIZ_CATEGORY_LABELS,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  QUIZ_TEMPLATE_COUNT,
  resolveQuizOptions,
  type QuizCustomQuestionDto,
  type QuizMode,
} from '@budget/shared';
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  Plus,
  RefreshCw,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { AdaptiveOverlay } from '../../components/AdaptiveOverlay';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import type { BuilderCategoryTab, DraftQuestion } from './types';

interface QuizBuilderOverlayState {
  builderOpen: boolean;
  builderMode: QuizMode;
  builderCategory: BuilderCategoryTab;
  rematchSourceId: string | null;
  quizTitle: string;
  quizWager: string;
  draftQuestions: DraftQuestion[];
  builderError: string | null;
  builderNotice: string | null;
  customQuestions: QuizCustomQuestionDto[];
  customLoading: boolean;
  customError: boolean;
  freshQuestionStats: { freshCount: number; poolLength: number };
  draftPromptSet: ReadonlySet<string>;
  savedCustomPromptSet: ReadonlySet<string>;
  myId: string;
  myName: string;
  partnerName: string;
  createPending: boolean;
  rematchPending: boolean;
  saveCustomPending: boolean;
  deleteCustomPending: boolean;
}

interface QuizBuilderOverlayActions {
  onOpenChange: (open: boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onModeChange: (mode: QuizMode) => void;
  onCategoryChange: (category: BuilderCategoryTab) => void;
  onRetryCustom: () => void;
  onAddCustomToDraft: (question: QuizCustomQuestionDto) => void;
  onRequestDeleteCustom: (questionId: string) => void;
  onTitleChange: (title: string) => void;
  onShuffle: () => void;
  setIsDraftDirty: Dispatch<SetStateAction<boolean>>;
  setDraftQuestions: Dispatch<SetStateAction<DraftQuestion[]>>;
  onSaveDraftToBank: (question: DraftQuestion) => void;
  onReplaceDraftQuestion: (questionIndex: number) => void;
  onRemoveDraftQuestion: (questionIndex: number) => void;
  onSelectCorrectOption: (questionIndex: number, optionIndex: number) => void;
  onRemoveOption: (questionIndex: number, optionIndex: number) => void;
  onAddOption: (questionIndex: number) => void;
  onAddQuestion: () => void;
  onWagerChange: (wager: string) => void;
}

interface QuizBuilderOverlayProps {
  state: QuizBuilderOverlayState;
  actions: QuizBuilderOverlayActions;
}

export function QuizBuilderOverlay({ state, actions }: QuizBuilderOverlayProps) {
  const {
    builderOpen,
    builderMode,
    builderCategory,
    rematchSourceId,
    quizTitle,
    quizWager,
    draftQuestions,
    builderError,
    builderNotice,
    customQuestions,
    customLoading,
    customError,
    freshQuestionStats,
    draftPromptSet,
    savedCustomPromptSet,
    myId,
    myName,
    partnerName,
    createPending,
    rematchPending,
    saveCustomPending,
    deleteCustomPending,
  } = state;
  const {
    onOpenChange,
    onSubmit,
    onModeChange,
    onCategoryChange,
    onRetryCustom,
    onAddCustomToDraft,
    onRequestDeleteCustom,
    onTitleChange,
    onShuffle,
    setIsDraftDirty,
    setDraftQuestions,
    onSaveDraftToBank,
    onReplaceDraftQuestion,
    onRemoveDraftQuestion,
    onSelectCorrectOption,
    onRemoveOption,
    onAddOption,
    onAddQuestion,
    onWagerChange,
  } = actions;

  return (
    <AdaptiveOverlay
      open={builderOpen}
      onOpenChange={onOpenChange}
      title={
        rematchSourceId
          ? builderMode === 'sync'
            ? 'Реванш: Блиц-совпадение'
            : 'Реванш: Викторина о себе'
          : builderMode === 'sync'
            ? 'Блиц «Насколько мы совпадаем»'
            : 'Собрать викторину о себе'
      }
      description={
        builderMode === 'sync'
          ? 'Отметьте свои ответы вслепую — партнёр ответит на те же вопросы, и вы увидите % совпадений'
          : 'Отметьте галочкой свой правильный ответ в каждом вопросе'
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {builderError ? (
          <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
            {builderError}
          </div>
        ) : null}
        {builderNotice ? (
          <div className="rounded-xl bg-income-soft px-3.5 py-2 text-xs font-medium text-income">
            {builderNotice}
          </div>
        ) : null}

        <div
          role="group"
          aria-label="Режим викторины"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-bg p-1"
        >
          <button
            type="button"
            aria-pressed={builderMode === 'classic'}
            onClick={() => onModeChange('classic')}
            className={`no-select rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              builderMode === 'classic'
                ? 'bg-accent text-accent-fg'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            Вопросы о себе
          </button>
          <button
            type="button"
            aria-pressed={builderMode === 'sync'}
            onClick={() => onModeChange('sync')}
            className={`no-select rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              builderMode === 'sync'
                ? 'bg-accent text-accent-fg'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            Блиц на совпадение
          </button>
        </div>

        <div className="space-y-1.5">
          <div role="group" aria-label="Категория вопросов" className="flex flex-wrap gap-1.5">
            {(['all', 'everyday', 'romance', 'fun', 'who', 'custom'] as const).map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={builderCategory === category}
                onClick={() => onCategoryChange(category)}
                className={`no-select rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  builderCategory === category
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-text-secondary hover:text-text'
                }`}
              >
                {category === 'all'
                  ? `Все темы (${QUIZ_TEMPLATE_COUNT})`
                  : category === 'custom'
                    ? `Наши вопросы (${customQuestions.length})`
                    : QUIZ_CATEGORY_LABELS[category]}
              </button>
            ))}
          </div>
          {builderCategory !== 'custom' ? (
            <p className="text-[11px] text-text-muted tabular-nums">
              {freshQuestionStats.freshCount > 0
                ? `Без повторов: ${freshQuestionStats.freshCount} из ${freshQuestionStats.poolLength} ещё не играли`
                : `Все ${freshQuestionStats.poolLength} вопросов темы уже играли — идёт новый круг`}
            </p>
          ) : null}
        </div>

        {builderCategory === 'custom' ? (
          <div className="space-y-2 rounded-xl border border-border bg-bg/70 p-3">
            {customLoading ? (
              <div className="h-20 animate-pulse rounded-lg bg-surface-subtle" />
            ) : customError ? (
              <div className="flex items-center justify-between gap-2 text-xs text-expense">
                <span>Не удалось загрузить банк вопросов.</span>
                <button
                  type="button"
                  onClick={onRetryCustom}
                  className="no-select rounded-lg border border-expense/35 bg-surface px-2 py-1 font-semibold hover:bg-surface-subtle"
                >
                  Повторить
                </button>
              </div>
            ) : customQuestions.length === 0 ? (
              <p className="text-xs text-text-muted">
                Пока пусто. Нажмите значок закладки на любом вопросе ниже, чтобы сохранить его в
                общий банк пары.
              </p>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
                {customQuestions.map((item) => {
                  const inDraft = draftPromptSet.has(normalizeQuizPrompt(item.prompt));
                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-border bg-surface px-2.5 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-text">{item.prompt}</div>
                        <div className="mt-0.5 truncate text-[10px] text-text-muted">
                          {resolveQuizOptions(item.options, myName, partnerName).join(' · ')}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={inDraft || draftQuestions.length >= QUIZ_MAX_QUESTIONS}
                          onClick={() => onAddCustomToDraft(item)}
                          className="no-select rounded-lg border border-accent/40 bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent hover:opacity-90 disabled:opacity-45"
                        >
                          {inDraft ? 'В раунде' : '+ В раунд'}
                        </button>
                        {item.authorId === myId ? (
                          <button
                            type="button"
                            disabled={deleteCustomPending}
                            onClick={() => onRequestDeleteCustom(item.id)}
                            aria-label="Удалить из банка"
                            className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border text-text-muted hover:text-expense disabled:opacity-45"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={quizTitle}
            aria-label="Название раунда"
            onChange={(event) => onTitleChange(event.target.value)}
            maxLength={60}
            placeholder="Название раунда (необязательно)"
            className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 text-base text-text outline-none focus:border-accent lg:text-sm"
          />
          <button
            type="button"
            onClick={onShuffle}
            className="no-select inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-accent hover:bg-surface-subtle"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>5 новых</span>
          </button>
        </div>

        <div className="space-y-3">
          {draftQuestions.map((question, questionIndex) => (
            <div key={question.key} className="rounded-xl border border-border bg-bg/60 p-3">
              <div className="mb-2 flex items-center gap-1.5">
                <span className="text-xs font-bold text-text-muted tabular-nums">
                  {questionIndex + 1}.
                </span>
                <input
                  type="text"
                  value={question.prompt}
                  aria-label={`Вопрос ${questionIndex + 1}`}
                  placeholder="Введите вопрос"
                  onChange={(event) => {
                    setIsDraftDirty(true);
                    setDraftQuestions((previous) =>
                      previous.map((item, index) =>
                        index === questionIndex ? { ...item, prompt: event.target.value } : item,
                      ),
                    );
                  }}
                  maxLength={140}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-base font-medium text-text outline-none focus:border-accent lg:h-9 lg:text-xs"
                />
                {(() => {
                  const isSaved = savedCustomPromptSet.has(normalizeQuizPrompt(question.prompt));
                  return (
                    <button
                      type="button"
                      disabled={isSaved || saveCustomPending}
                      onClick={() => onSaveDraftToBank(question)}
                      aria-label={
                        isSaved ? 'Уже сохранён в «Наши вопросы»' : 'Сохранить в «Наши вопросы»'
                      }
                      title={isSaved ? 'Уже в «Наших вопросах»' : 'Сохранить в «Наши вопросы»'}
                      className={`no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface transition-colors ${
                        isSaved
                          ? 'text-income'
                          : 'text-text-muted hover:text-accent disabled:opacity-50'
                      }`}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <BookmarkPlus className="h-3.5 w-3.5" />
                      )}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => onReplaceDraftQuestion(questionIndex)}
                  aria-label="Заменить вопрос"
                  title="Другой вопрос"
                  className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:text-accent"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                {draftQuestions.length > QUIZ_MIN_QUESTIONS ? (
                  <button
                    type="button"
                    onClick={() => onRemoveDraftQuestion(questionIndex)}
                    aria-label="Удалить вопрос"
                    className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:text-expense"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {question.options.map((option, optionIndex) => {
                  const isSelected = question.correctIndex === optionIndex;
                  return (
                    <div key={optionIndex} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectCorrectOption(questionIndex, optionIndex)}
                        aria-label={
                          builderMode === 'sync'
                            ? `Мой ответ в вопросе ${questionIndex + 1}, вариант ${optionIndex + 1}`
                            : `Правильный вариант ${optionIndex + 1} в вопросе ${questionIndex + 1}`
                        }
                        aria-pressed={isSelected}
                        className={`no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          isSelected
                            ? 'border-income bg-income text-white'
                            : 'border-border bg-surface text-text-muted hover:border-accent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="text"
                        value={option}
                        aria-label={`Вариант ${optionIndex + 1} ответа на вопрос ${questionIndex + 1}`}
                        placeholder={`Вариант ${optionIndex + 1}`}
                        onChange={(event) => {
                          setIsDraftDirty(true);
                          setDraftQuestions((previous) =>
                            previous.map((item, index) => {
                              if (index !== questionIndex) return item;
                              const nextOptions = [...item.options];
                              nextOptions[optionIndex] = event.target.value;
                              return { ...item, options: nextOptions };
                            }),
                          );
                        }}
                        maxLength={70}
                        className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-base text-text outline-none focus:border-accent lg:h-8 lg:text-xs"
                      />
                      {question.options.length > 2 ? (
                        <button
                          type="button"
                          aria-label={`Удалить вариант ${optionIndex + 1}`}
                          onClick={() => onRemoveOption(questionIndex, optionIndex)}
                          className="no-select flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-muted hover:text-expense"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {question.options.length < 4 ? (
                <button
                  type="button"
                  onClick={() => onAddOption(questionIndex)}
                  className="no-select mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  <span>Добавить вариант</span>
                </button>
              ) : null}
            </div>
          ))}
        </div>

        {draftQuestions.length < QUIZ_MAX_QUESTIONS ? (
          <button
            type="button"
            onClick={onAddQuestion}
            className="no-select flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-xs font-medium text-text-secondary hover:border-accent hover:text-accent"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>
              Добавить ещё вопрос ({draftQuestions.length}/{QUIZ_MAX_QUESTIONS})
            </span>
          </button>
        ) : null}

        {builderMode === 'classic' && !rematchSourceId ? (
          <GameWagerPicker value={quizWager} onChange={onWagerChange} />
        ) : rematchSourceId ? (
          <p className="rounded-xl border border-border bg-bg px-3 py-2 text-[11px] text-text-muted">
            В реванше желание на кону сбрасывается автоматически.
          </p>
        ) : null}

        {builderError ? (
          <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
            {builderError}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={createPending || rematchPending}
          className="no-select h-11 w-full rounded-xl bg-accent text-sm font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
        >
          {createPending || rematchPending
            ? 'Отправка партнёру...'
            : rematchSourceId
              ? 'Отправить реванш партнёру'
              : builderMode === 'sync'
                ? 'Отправить блиц партнёру'
                : 'Отправить викторину партнёру'}
        </button>
      </form>
    </AdaptiveOverlay>
  );
}
