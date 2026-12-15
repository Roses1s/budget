import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Navigator {
    standalone?: boolean;
  }
}

let deferredPromptGlobal: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPromptGlobal = event as BeforeInstallPromptEvent;
    listeners.forEach((fn) => fn());
  });

  window.addEventListener('appinstalled', () => {
    deferredPromptGlobal = null;
    listeners.forEach((fn) => fn());
  });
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
  // Exclude Chrome/Firefox/Edge on iOS? Actually all iOS browsers use WebKit,
  // and Safari is the primary one supporting Add to Home Screen cleanly.
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return !isOtherIosBrowser;
}

export function usePwaInstall() {
  const [canInstallAndroid, setCanInstallAndroid] = useState(() => deferredPromptGlobal !== null);
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [isIosSafari] = useState(detectIosSafari);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const sync = () => {
      setCanInstallAndroid(deferredPromptGlobal !== null);
      setIsStandalone(detectStandalone());
    };
    listeners.add(sync);

    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener('change', sync);

    return () => {
      listeners.delete(sync);
      mq.removeEventListener('change', sync);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPromptGlobal) return false;
    setInstalling(true);
    try {
      await deferredPromptGlobal.prompt();
      const choice = await deferredPromptGlobal.userChoice;
      deferredPromptGlobal = null;
      listeners.forEach((fn) => fn());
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
