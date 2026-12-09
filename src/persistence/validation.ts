export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function readCounters<K extends string>(value: unknown, keys: K[]): Record<K, number> | undefined {
  if (!isRecord(value)) return
  const counters = {} as Record<K, number>
  for (const key of keys) {
    const amount = value[key]
    if (!isInteger(amount)) return
    counters[key] = amount
  }
  return counters
}
