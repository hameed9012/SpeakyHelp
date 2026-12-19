import { describe, expect, it } from 'vitest'
import { isNoise, stripFillers } from '../src/shared/noise'

describe('noise filter', () => {
  it('treats fillers and tags as noise', () => {
    for (const t of ['um', 'uh, hmm...', '[noise]', '<laughter> mm-hmm', '(inaudible) erm', 'Ah.', ' ']) expect(isNoise(t)).toBe(true)
  })
  it('keeps real questions', () => {
    for (const t of ['Why?', 'um, tell me about yourself', 'So what is a hash map?']) expect(isNoise(t)).toBe(false)
  })
  it('strips fillers but keeps the words', () => {
    expect(stripFillers('Um, so, uh, tell me about [noise] your last job?')).toBe('so, tell me about your last job?')
    expect(stripFillers('What would you, um, change?')).toBe('What would you, change?')
  })
})
