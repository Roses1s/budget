import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { QuickAddSheet, type QuickAddKind } from './components/QuickAddSheet';
import { useLayoutMode } from './hooks/useLayoutMode';
import { DesktopShell } from './layouts/DesktopShell';
import { MobileShell } from './layouts/MobileShell';
import { MorePage } from './pages/MorePage';
import { OverviewPage } from './pages/OverviewPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { applyThemeToDom, usePreferencesStore } from './store/preferences';

export function App() {
  const mode = useLayoutMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddKind, setQuickAddKind] = useState<QuickAddKind>('expense');

  const theme = usePreferencesStore((s) => s.theme);
  const syncSystemTheme = usePreferencesStore((s) => s.syncSystemTheme);

  // Keep DOM attributes & theme-color synced with theme preference and system changes
  useEffect(() => {
    applyThemeToDom(theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => syncSystemTheme();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme, syncSystemTheme]);

  // Support PWA manifest shortcuts: /transactions?new=expense | ?new=income
  useEffect(() => {
    const newParam = searchParams.get('new');
    if (newParam === 'expense' || newParam === 'income' || newParam === 'transfer') {
      setQuickAddKind(newParam);
      setQuickAddOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const openQuickAdd = useCallback(() => {
    setQuickAddKind('expense');
    setQuickAddOpen(true);
  }, []);

  const routes = (
    <Routes>
      <Route path="/" element={<OverviewPage />} />
      <Route
        path="/transactions"
        element={
          <PlaceholderPage
            title="Операции"
            subtitle="Список расходов, доходов и переводов с пагинацией по 50 записей, поиском и фильтрами (период, категория, счёт, автор) появится на Этапе 3."
            stage="Этап 3"
            icon="transactions"
          />
        }
      />
      <Route
        path="/budget"
        element={
          <PlaceholderPage
            title="Бюджеты (лимиты)"
            subtitle="Месячные лимиты по категориям с прогресс-барами (<80% зелёный, 80–100% янтарный, >100% красный) и копированием с прошлого месяца появятся на Этапе 4."
            stage="Этап 4"
            icon="budget"
          />
        }
      />
      <Route
        path="/goals"
        element={
          <PlaceholderPage
            title="Цели (накопления)"
            subtitle="Трекер общих целей с целевой суммой, прогрессом и историей пополнений/снятий от каждого участника появится на Этапе 4."
            stage="Этап 4"
            icon="goals"
          />
        }
      />
      <Route
        path="/analytics"
        element={
          <PlaceholderPage
            title="Аналитика"
            subtitle="Доходы vs расходы за месяц, структура по категориям и динамика за 6 месяцев на лёгких графиках Chart.js появятся на Этапе 4."
            stage="Этап 4"
            icon="analytics"
          />
        }
      />
      <Route
        path="/games"
        element={
          <PlaceholderPage
            title="Мини-игры"
            subtitle="Модульный раздел игр и «Морской бой» (против бота и онлайн друг с другом через WebSocket) появятся на Этапе 5."
            stage="Этап 5"
            icon="games"
          />
        }
      />
      <Route path="/more" element={<MorePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );

  return (
    <>
      {mode === 'mobile' ? (
        <MobileShell onQuickAdd={openQuickAdd}>{routes}</MobileShell>
      ) : (
        <DesktopShell compact={mode === 'tablet'} onQuickAdd={openQuickAdd}>
          {routes}
        </DesktopShell>
      )}
      <QuickAddSheet
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        initialKind={quickAddKind}
      />
    </>
  );
}
