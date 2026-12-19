/**
 * "Skip noise": filler words and transcription noise tags carry nothing to answer.
 * Pure helpers so they are tested on their own (tests/noise.test.ts).
 */

/** tags speech-to-text puts in for sounds, e.g. [noise], <laughter>, (inaudible) */
const TAG = /[[(<{][^\])>}]{0,40}[\])>}]/g
/** standalone fillers; "like" and "so" are left alone because they often carry meaning */
const FILLER = /\b(?:u+h+m*|u+m+|h+m+|e+r+m*|a+h+|m+h*m+|o+h+)\b[,.…]*/gi

/** The text with noise tags and filler words taken out. */
export function stripFillers(text: string): string {
  return text
    .replace(TAG, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+([,.?!])/g, '$1')
    .replace(/^[\s,.…]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** True when nothing worth answering is left: only fillers, tags or a couple of stray letters. */
export function isNoise(text: string): boolean {
  const left = stripFillers(text).replace(/[^\p{L}\p{N}]+/gu, '')
  return left.length < 3
}
