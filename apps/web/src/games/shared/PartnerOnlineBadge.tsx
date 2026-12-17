import { useRealtimeStore } from '../../store/realtime';

interface PartnerOnlineBadgeProps {
  partnerName?: string | null;
  matchKey?: string | null;
  className?: string;
}

/** Показывает живой статус партнёра по WebSocket: «За этим столом» или «в сети». */
export function PartnerOnlineBadge({
  partnerName,
  matchKey,
  className = '',
}: PartnerOnlineBadgeProps) {
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const partnerMatchKey = useRealtimeStore((s) => s.partnerMatchKey);
  if (!partnerOnline) return null;

  const atThisTable = Boolean(matchKey && partnerMatchKey === matchKey);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
        atThisTable ? 'bg-accent-soft text-accent' : 'bg-income-soft text-income'
      } ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 animate-pulse rounded-full ${
          atThisTable ? 'bg-accent' : 'bg-income'
        }`}
      />
      <span>
        {atThisTable
          ? partnerName
            ? `${partnerName} за этим столом`
            : 'За этим столом'
          : partnerName
            ? `${partnerName} в сети`
            : 'Партнёр в сети'}
      </span>
    </span>
  );
}
