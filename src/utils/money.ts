export function formatCents(cents: number | null | undefined): string {
  const value = typeof cents === 'number' ? cents : 0;
  return `¥${(value / 100).toFixed(2)}`;
}

export function yuanToCents(yuan: number): number {
  return Math.round(yuan * 100);
}
