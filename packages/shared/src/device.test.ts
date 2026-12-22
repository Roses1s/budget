import { describe, expect, it } from 'vitest';
import { parseDeviceFromUserAgent, parseDeviceLabelFromUa } from './device.js';

describe('parseDeviceFromUserAgent', () => {
  it('parses iPhone Safari as mobile', () => {
    const info = parseDeviceFromUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1',
    );
    expect(info).toEqual({
      os: 'iPhone',
      browser: 'Safari',
      label: 'iPhone · Safari',
      isMobile: true,
    });
  });

  it('prefers Samsung Internet over Chrome token on Android', () => {
    expect(
      parseDeviceLabelFromUa(
        'Mozilla/5.0 (Linux; Android 14; SM-A556B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe('Android · Samsung Internet');
  });

  it('parses Android Chrome, YaBrowser, and iOS Chrome', () => {
    expect(
      parseDeviceFromUserAgent(
        'Mozilla/5.0 (Linux; Android 14; SM-A556B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      ),
    ).toMatchObject({ label: 'Android · Chrome', isMobile: true });

    expect(
      parseDeviceLabelFromUa(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/128.0 YaBrowser/24.10 Mobile Safari/537.36',
      ),
    ).toBe('Android · Яндекс Браузер');

    expect(
      parseDeviceLabelFromUa(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('iPhone · Chrome');
  });

  it('parses desktop OS and browsers as non-mobile', () => {
    expect(
      parseDeviceFromUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
      ),
    ).toEqual({
      os: 'Windows',
      browser: 'Edge',
      label: 'Windows · Edge',
      isMobile: false,
    });

    expect(
      parseDeviceFromUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toMatchObject({ label: 'macOS · Chrome', isMobile: false });

    expect(
      parseDeviceFromUserAgent(
        'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0',
      ),
    ).toMatchObject({ label: 'Linux · Firefox', isMobile: false });
  });

  it('handles empty or unknown User-Agent gracefully', () => {
    expect(parseDeviceFromUserAgent('')).toEqual({
      os: 'Устройство',
      browser: '',
      label: 'Устройство',
      isMobile: false,
    });
    expect(parseDeviceLabelFromUa(undefined)).toBe('Устройство');
  });
});
