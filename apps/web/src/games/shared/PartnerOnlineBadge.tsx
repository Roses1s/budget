import { useRealtimeStore } from '../../store/realtime';

interface PartnerOnlineBadgeProps {
  partnerName?: string | null;
  className?: string;
}

/** Displays a live green indicator inside PvP games when partner is online via WebSocket. */
export function PartnerOnlineBadge({ partnerName, className = '' }: PartnerOnlineBadgeProps) {
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  if (!partnerOnline) return null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-income-soft px-2 py-0.5 text-[11px] font-medium text-income ${className}`}
    >
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-income" />
      <span>{partnerName ? `${partnerName} в сети` : 'Партнёр в сети'}</span>
    </span>
  );
}
