import { useCallback, useEffect, useState } from 'react';
import {
  clearDeferredInstallPrompt,
  getDeferredInstallPrompt,
  subscribePwaInstallPrompt,
} from '../lib/pwaInstall';

declare global {
  interface Navigator {
    standalone?: boolean;
  }
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches
  );
}

function detectIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return !isOtherIosBrowser;
}

export function usePwaInstall() {
  const [canInstallAndroid, setCanInstallAndroid] = useState(
    () => getDeferredInstallPrompt() !== null,
  );
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [isIosSafari] = useState(detectIosSafari);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const sync = () => {
      setCanInstallAndroid(getDeferredInstallPrompt() !== null);
      setIsStandalone(detectStandalone());
    };
    const unsubscribe = subscribePwaInstallPrompt(sync);

    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener('change', sync);

    return () => {
      unsubscribe();
      mq.removeEventListener('change', sync);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    const promptEvent = getDeferredInstallPrompt();
    if (!promptEvent) return false;
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      clearDeferredInstallPrompt();
      return choice.outcome === 'accepted';
    } finally {
      setInstalling(false);
    }
  }, []);

  return {
    isStandalone,
    isIosSafari,
    canInstallAndroid,
    installing,
    promptInstall,
  };
}
