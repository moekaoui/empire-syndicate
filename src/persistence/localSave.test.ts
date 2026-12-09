import { describe, expect, it, vi } from 'vitest'
import { createEmpire } from '../domain/empire'
import { loadSave, saveKey, saveVersion, writeSave } from './localSave'

function memoryStorage(raw?: string) {
  const values = new Map<string, string>()
  if (raw !== undefined) values.set(saveKey, raw)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
  }
}

describe('versioned local save', () => {
  it('supplies defaults for a missing save', () => {
    expect(loadSave(memoryStorage())).toEqual({ status: 'new', empire: createEmpire() })
  })

  it('round-trips state through a versioned envelope', () => {
    const storage = memoryStorage()
    const empire = { name: 'River Works', cashCents: 2_499_999, selectedPlotId: 'south-basin' } as const
    expect(writeSave(storage, empire)).toBe(true)
    expect(JSON.parse(storage.getItem(saveKey) ?? '')).toEqual({ version: saveVersion, empire })
    expect(loadSave(storage)).toEqual({ status: 'saved', empire })
  })

  it.each([
    '{invalid',
    'null',
    '{"version":1}',
    '{"version":1,"empire":{"name":"  ","cashCents":100,"selectedPlotId":"south-basin"}}',
    '{"version":1,"empire":{"name":"River Works","cashCents":100,"selectedPlotId":"missing"}}',
    '{"version":1,"empire":{"name":"River Works","cashCents":2.5,"selectedPlotId":"south-basin"}}',
    '{"version":1,"empire":{"name":"River Works","cashCents":-5,"selectedPlotId":"south-basin"}}',
  ])('preserves malformed data %s', raw => {
    const storage = memoryStorage(raw)
    expect(loadSave(storage).status).toBe('corrupt')
    expect(writeSave(storage, createEmpire())).toBe(false)
    expect(storage.getItem(saveKey)).toBe(raw)
  })

  it('preserves a save written by an unsupported version', () => {
    const storage = memoryStorage('{"version":2,"payload":"future data"}')
    expect(loadSave(storage).status).toBe('unsupported')
    expect(writeSave(storage, createEmpire())).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('handles read and write failures without throwing', () => {
    const storage = memoryStorage()
    storage.setItem.mockImplementation(() => { throw new Error('Quota exhausted') })
    expect(writeSave(storage, createEmpire())).toBe(false)

    const disabled = { ...storage, getItem: () => { throw new Error('Disabled') } }
    expect(loadSave(disabled).status).toBe('unavailable')
    expect(writeSave(disabled, createEmpire())).toBe(false)
  })
})
