import { describe, expect, it } from 'vitest'
import { defaultPreferences, parsePreferences } from './playerPreferences'

describe('presentation preferences', () => {
  it('preserves defaults for missing, malformed and incorrectly typed values', () => {
    for (const value of [null, '{', '{}', '{"sound":"true","animations":"false","haptics":1}']) {
      expect(parsePreferences(value)).toEqual(defaultPreferences)
    }
  })

  it('keeps audio, haptics, motion and field guide settings independent', () => {
    expect(parsePreferences('{"sound":true,"haptics":false,"animations":false,"reduceMotion":false,"hideGuide":true}'))
      .toEqual({ sound: true, haptics: false, animations: false, reduceMotion: false, hideGuide: true })
    expect(parsePreferences('{"reduceMotion":true}')).toEqual({ ...defaultPreferences, reduceMotion: true })
  })
})
