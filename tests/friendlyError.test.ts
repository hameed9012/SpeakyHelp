import { describe, expect, it, vi } from 'vitest'
import { BUSY_MESSAGE, friendlyError, KEY_REJECTED, MODEL_NOT_FOUND } from '../src/main/providers/gemini'

vi.spyOn(console, 'warn').mockImplementation(() => {})

const sdkError = (body: object) => new Error(JSON.stringify(body))

describe('friendlyError', () => {
  it('maps a 503 overload to the busy message, not a key/model error', () => {
    const e = sdkError({ error: { code: 503, message: 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.', status: 'UNAVAILABLE' } })
    const m = friendlyError(e)
    expect(m).toBe(BUSY_MESSAGE)
    expect(m.startsWith(KEY_REJECTED) || m.startsWith(MODEL_NOT_FOUND)).toBe(false)
  })

  it('maps an invalid key', () => {
    const e = sdkError({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } })
    expect(friendlyError(e).startsWith(KEY_REJECTED)).toBe(true)
  })

  it('maps an unknown model', () => {
    const e = sdkError({ error: { code: 404, message: 'models/gemini-9 is not found for API version v1beta', status: 'NOT_FOUND' } })
    expect(friendlyError(e).startsWith(MODEL_NOT_FOUND)).toBe(true)
  })

  it('maps certificate interception (antivirus HTTPS scanning) instead of blaming the network', () => {
    const e = new Error('fetch failed', { cause: new Error('unable to verify the first certificate') })
    expect(friendlyError(e)).toMatch(/secure connection/)
  })

  it('maps rate limits', () => {
    expect(friendlyError(sdkError({ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }))).toMatch(/rate limit/)
  })

  it('never echoes the key', () => {
    expect(friendlyError(new Error('bad request ?key=AIzaSECRETSECRETSECRETSECRET123'))).not.toContain('SECRET')
  })
})

describe('friendlyError: deadline', () => {
  it('treats a 504 deadline as busy', () => {
    expect(friendlyError(new Error(JSON.stringify({ error: { code: 504, message: 'Deadline expired before operation could complete.', status: 'DEADLINE_EXCEEDED' } })))).toBe(BUSY_MESSAGE)
  })
})
