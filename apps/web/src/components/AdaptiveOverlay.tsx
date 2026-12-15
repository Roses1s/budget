import { type ReactNode } from 'react';
import { useLayoutMode } from '../hooks/useLayoutMode';
import { BottomSheet } from './BottomSheet';
import { DesktopModal } from './DesktopModal';

interface AdaptiveOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AdaptiveOverlay(props: AdaptiveOverlayProps) {
  const mode = useLayoutMode();
  if (mode === 'mobile') {
    return <BottomSheet {...props} />;
  }
  return <DesktopModal {...props} />;
}
