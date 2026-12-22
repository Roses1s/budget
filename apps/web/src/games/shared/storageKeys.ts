/**
 * Ключи `localStorage` с приватными игровыми данными текущего игрока.
 * Вынесены в отдельный модуль без зависимостей, чтобы `useAuth` мог очищать их
 * при выходе или смене пользователя, не затягивая ленивый чанк игры в стартовый бандл.
 */
export const BATTLESHIP_LAST_FLEET_STORAGE_KEY = 'tv-battleship-last-fleet';
export const BATTLESHIP_MARKS_STORAGE_PREFIX = 'tv-bs-marks-';

export function clearPrivateGameStorage(): void {
  try {
    const storage = typeof window !== 'undefined' ? window.localStorage : globalThis.localStorage;
    if (!storage) return;
    storage.removeItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith(BATTLESHIP_MARKS_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage errors (private mode / unavailable storage)
  }
}

/**
 * Удаляет устаревшие карандашные пометки Морского боя (`tv-bs-marks-*`) для матчей,
 * которых больше нет среди активных (например, завершённых в другой вкладке или очищенных ботов).
 */
export function pruneBattleshipMarks(activeMatchIds: ReadonlySet<string>): void {
  try {
    const storage = typeof window !== 'undefined' ? window.localStorage : globalThis.localStorage;
    if (!storage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith(BATTLESHIP_MARKS_STORAGE_PREFIX)) {
        const matchId = key.slice(BATTLESHIP_MARKS_STORAGE_PREFIX.length);
        if (!activeMatchIds.has(matchId)) {
          keysToRemove.push(key);
        }
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}
