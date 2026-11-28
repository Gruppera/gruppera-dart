/** A number with a decimal comma, always with the given number of decimals: 3 → "3,0". */
export function decimal(value: number, digits = 1): string {
  return value.toFixed(digits).replace(".", ",");
}

export function sum(values: number[]): number {
  return values.reduce((total, v) => total + v, 0);
}

/** Sum of one key across stat records, treating a missing key as 0. */
export function total(records: Array<Record<string, number>>, key: string): number {
  return records.reduce((acc, r) => acc + (r[key] ?? 0), 0);
}

export function best(records: Array<Record<string, number>>, key: string): number {
  return records.reduce((acc, r) => Math.max(acc, r[key] ?? 0), 0);
}

/** Three-dart average, the usual way to compare scoring. */
export function threeDartAverage(points: number, darts: number): string {
  return darts > 0 ? decimal((points / darts) * 3) : "–";
}

export function percent(part: number, whole: number): string {
  return whole > 0 ? `${decimal((part / whole) * 100)} %` : "–";
}
