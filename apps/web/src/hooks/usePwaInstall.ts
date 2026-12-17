import { useCallback, useEffect, useState } from 'react';
import { isIosDevice } from '../lib/push';
import {
  clearDeferredInstallPrompt,
  getDeferredInstallPrompt,
  isStandalonePwa,
  subscribePwaInstallPrompt,
} from '../lib/pwaInstall';

function detectIosSafari(): boolean {
  if (!isIosDevice()) return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

export function usePwaInstall() {
  const [canInstallAndroid, setCanInstallAndroid] = useState(
    () => getDeferredInstallPrompt() !== null,
  );
  const [isStandalone, setIsStandalone] = useState(isStandalonePwa);
  const [isIosSafari] = useState(detectIosSafari);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const sync = () => {
      setCanInstallAndroid(getDeferredInstallPrompt() !== null);
      setIsStandalone(isStandalonePwa());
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
