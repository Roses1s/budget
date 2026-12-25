import type { QuizMatchDto } from '@budget/shared';
import { Check, CheckCircle2, XCircle } from 'lucide-react';

interface QuizQuestionListProps {
  match: QuizMatchDto;
  answers: readonly (number | null)[];
  onSelectAnswer: (questionIndex: number, optionIndex: number) => void;
}

export function QuizQuestionList({ match, answers, onSelectAnswer }: QuizQuestionListProps) {
  return (
    <div className="space-y-3">
      {match.questions.map((question, questionIndex) => {
        const selectedOption = match.canSubmit
          ? answers[questionIndex]
          : question.partnerAnswerIndex;

        return (
          <div key={questionIndex} className="rounded-xl border border-border bg-bg/60 p-3.5">
            <div className="mb-2.5 text-sm font-medium text-text">
              <span className="mr-1.5 text-xs font-bold text-text-muted tabular-nums">
                {questionIndex + 1}.
              </span>
              {question.prompt}
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {question.options.map((option, optionIndex) => {
                const isCorrectOption = question.correctIndex === optionIndex;
                const isPartnerPick = selectedOption === optionIndex;
                const isFinished = match.status === 'finished';
                const isSync = match.mode === 'sync';

                let className = 'border-border bg-surface text-text-secondary hover:text-text';
                if (match.canSubmit) {
                  if (isPartnerPick) {
                    className = 'border-accent bg-accent-soft text-accent font-semibold';
                  }
                } else if (isFinished) {
                  if (isSync) {
                    if (isCorrectOption && isPartnerPick) {
                      className = 'border-income bg-income-soft text-income font-semibold';
                    } else if (isCorrectOption || isPartnerPick) {
                      className = 'border-accent/50 bg-accent-soft/60 text-text font-medium';
                    }
                  } else if (isCorrectOption) {
                    className = 'border-income bg-income-soft text-income font-semibold';
                  } else if (isPartnerPick) {
                    className = 'border-expense bg-expense-soft text-expense';
                  }
                } else if (
                  isCorrectOption &&
                  match.role === 'author' &&
                  match.status === 'playing'
                ) {
                  // Author waiting for partner
                  className = 'border-accent/50 bg-accent-soft/60 text-accent font-medium';
                }

                return (
                  <button
                    key={optionIndex}
                    type="button"
                    disabled={!match.canSubmit}
                    onClick={() => onSelectAnswer(questionIndex, optionIndex)}
                    className={`no-select flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors disabled:cursor-default ${className}`}
                  >
                    <span className="min-w-0">{option}</span>
                    {isFinished && isSync ? (
                      isCorrectOption && isPartnerPick ? (
                        <span className="shrink-0 rounded-full bg-income/15 px-1.5 py-0.5 text-[10px] font-semibold text-income">
                          Оба!
                        </span>
                      ) : isCorrectOption ? (
                        <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-medium text-accent">
                          {match.authorName}
                        </span>
                      ) : isPartnerPick ? (
                        <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
                          {match.guesserName}
                        </span>
                      ) : null
                    ) : isFinished && isCorrectOption ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-income" />
                    ) : isFinished && isPartnerPick && !isCorrectOption ? (
                      <XCircle className="h-4 w-4 shrink-0 text-expense" />
                    ) : !isFinished && isPartnerPick ? (
                      <Check className="h-3.5 w-3.5 shrink-0" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
