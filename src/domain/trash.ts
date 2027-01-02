/** 回收站保留天数：删除后 7 天内可恢复，超期由下次进入回收站时自动清理。 */
export const TRASH_RETENTION_DAYS = 7;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 86_400_000;

export function isWithinTrashWindow(deletedAt: number | null | undefined, now: number = Date.now()): boolean {
  if (deletedAt == null || !Number.isFinite(deletedAt)) return false;
  return deletedAt <= now && now - deletedAt <= TRASH_RETENTION_MS;
}

/** 剩余可恢复天数（向上取整，最少 0）。 */
export function trashRemainingDays(deletedAt: number, now: number = Date.now()): number {
  const left = TRASH_RETENTION_MS - (now - deletedAt);
  return left <= 0 ? 0 : Math.ceil(left / 86_400_000);
}
