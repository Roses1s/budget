export interface ParsedDeviceInfo {
  os: string;
  browser: string;
  label: string;
  isMobile: boolean;
}

/**
 * Parses a User-Agent header into a short Russian device label and mobile flag.
 * Zero external dependencies (safe to import from both web and API without pulling zod).
 */
export function parseDeviceFromUserAgent(ua: string | null | undefined): ParsedDeviceInfo {
  const raw = ua ?? '';
  const isIphone = /iPhone/i.test(raw);
  const isIpad = /iPad/i.test(raw);
  const isAndroid = /Android/i.test(raw);
  const isWindows = /Windows/i.test(raw);
  const isMac = /Macintosh|Mac OS X/i.test(raw) && !isIphone && !isIpad;
  const isLinux = /Linux/i.test(raw) && !isAndroid;

  const os = isIphone
    ? 'iPhone'
    : isIpad
      ? 'iPad'
      : isAndroid
        ? 'Android'
        : isWindows
          ? 'Windows'
          : isMac
            ? 'macOS'
            : isLinux
              ? 'Linux'
              : 'Устройство';

  const browser = /SamsungBrowser/i.test(raw)
    ? 'Samsung Internet'
    : /YaBrowser/i.test(raw)
      ? 'Яндекс Браузер'
      : /Edg\//i.test(raw)
        ? 'Edge'
        : /OPR\/|Opera/i.test(raw)
          ? 'Opera'
          : /Firefox|FxiOS/i.test(raw)
            ? 'Firefox'
            : /Chrome|CriOS/i.test(raw)
              ? 'Chrome'
              : /Safari/i.test(raw)
                ? 'Safari'
                : '';

  return {
    os,
    browser,
    label: browser ? `${os} · ${browser}` : os,
    isMobile: isIphone || isAndroid || /Mobile/i.test(raw),
  };
}

export function parseDeviceLabelFromUa(ua: string | null | undefined): string {
  return parseDeviceFromUserAgent(ua).label;
}
