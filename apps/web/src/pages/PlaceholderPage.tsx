import { ArrowLeftRight, BarChart3, Gamepad2, PieChart, Target } from 'lucide-react';

interface PlaceholderPageProps {
  title: string;
  subtitle: string;
  stage: string;
  icon: 'transactions' | 'budget' | 'goals' | 'analytics' | 'games';
}

const ICONS = {
  transactions: ArrowLeftRight,
  budget: PieChart,
  goals: Target,
  analytics: BarChart3,
  games: Gamepad2,
};

export function PlaceholderPage({ title, subtitle, stage, icon }: PlaceholderPageProps) {
  const Icon = ICONS[icon];
  return (
    <div className="rounded-card border border-border bg-surface p-6">
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-text">{title}</h2>
            <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
              {stage}
            </span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}
