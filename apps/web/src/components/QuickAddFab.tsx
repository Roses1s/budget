import { type TransactionType } from '@budget/shared';
import { ArrowLeftRight, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { triggerHaptic } from '../lib/haptics';

interface QuickAddFabProps {
  onSelect: (type: TransactionType) => void;
  hidden?: boolean;
}

const SPEED_DIAL_ACTIONS: Array<{
  type: TransactionType;
  label: string;
  icon: typeof Minus;
  delayMs: number;
}> = [
  { type: 'transfer', label: 'Перевод', icon: ArrowLeftRight, delayMs: 60 },
  { type: 'income', label: 'Доход', icon: Plus, delayMs: 30 },
  { type: 'expense', label: 'Расход', icon: Minus, delayMs: 0 },
];

export function QuickAddFab({ onSelect, hidden = false }: QuickAddFabProps) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  const tokenRef = useRef<string | null>(null);
  const closedByPopRef = useRef(false);
  const pendingActionRef = useRef<TransactionType | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Close menu when route changes or FAB becomes hidden
  useEffect(() => {
    setOpen(false);
  }, [pathname, hidden]);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // History API integration so Android Back button/gesture closes the FAB menu cleanly
  // and selecting an action pops the FAB entry BEFORE opening the TransactionFormOverlay sheet.
  useEffect(() => {
    if (!open) return;

    closedByPopRef.current = false;
    pendingActionRef.current = null;
    const token = `fab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    tokenRef.current = token;

    const prevState = (window.history.state as Record<string, unknown> | null) ?? {};
    window.history.pushState({ ...prevState, __tvOverlay: token }, '');

    const handlePopState = () => {
      if (tokenRef.current !== token) return;
      tokenRef.current = null;
      closedByPopRef.current = true;
      const nextAction = pendingActionRef.current;
      pendingActionRef.current = null;
      setOpen(false);
      if (nextAction) {
        onSelectRef.current(nextAction);
      }
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (tokenRef.current === token && !closedByPopRef.current) {
        tokenRef.current = null;
        const current = window.history.state as { __tvOverlay?: string } | null;
        if (current?.__tvOverlay === token) {
          window.history.back();
        }
      }
    };
  }, [open]);

  if (hidden) return null;

  const handleToggle = () => {
    triggerHaptic(open ? 8 : 12);
    setOpen((prev) => !prev);
  };

  const handleChoose = (type: TransactionType) => {
    triggerHaptic(12);
    const current = window.history.state as { __tvOverlay?: string } | null;
    if (tokenRef.current && current?.__tvOverlay === tokenRef.current) {
      pendingActionRef.current = type;
      window.history.back();
    } else {
      setOpen(false);
      onSelect(type);
    }
  };

  return (
    <>
      {open ? (
        <div
          aria-hidden="true"
          onClick={() => {
            triggerHaptic(6);
            setOpen(false);
          }}
          className="animate-fade-in fixed inset-0 z-30 bg-[var(--scrim)]"
        />
      ) : null}

      <div
        className="pointer-events-none fixed right-4 z-40 flex flex-col items-end"
        style={{
          bottom: 'calc(60px + env(safe-area-inset-bottom, 0px) + 16px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
        }}
      >
        {open ? (
          <div
            role="menu"
            aria-label="Тип операции"
            className="pointer-events-auto mb-3 flex flex-col items-end gap-2.5"
          >
            {SPEED_DIAL_ACTIONS.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.type}
                  type="button"
                  role="menuitem"
                  onClick={() => handleChoose(action.type)}
                  style={{
                    backgroundColor: 'var(--fab-pill-bg)',
                    color: 'var(--fab-pill-fg)',
                    borderColor: 'var(--fab-pill-border)',
                    animationDelay: `${action.delayMs}ms`,
                  }}
                  className="animate-fab-item-in no-select inline-flex h-11 items-center gap-3 rounded-full border px-4 text-[15px] font-medium shadow-lg transition-transform active:scale-95"
                >
                  <span>{action.label}</span>
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2.2} />
                </button>
              );
            })}
          </div>
        ) : null}

        <button
          type="button"
          aria-label={open ? 'Закрыть меню операций' : 'Добавить операцию'}
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={handleToggle}
          style={{
            backgroundColor: 'var(--fab-bg)',
            color: 'var(--fab-fg)',
          }}
          className="pointer-events-auto no-select flex h-14 w-14 items-center justify-center rounded-full shadow-[0_8px_22px_rgba(229,72,64,0.38)] transition-transform active:scale-95"
        >
          <Plus
            className={`h-7 w-7 transition-transform duration-200 ${open ? 'rotate-45' : 'rotate-0'}`}
            strokeWidth={2.3}
          />
        </button>
      </div>
    </>
  );
}
