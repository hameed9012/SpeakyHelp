import { describe, expect, it } from 'vitest'
import { QuestionDetector, extractQuestion, isDuplicate, isLikelyQuestion, isSmallTalk } from '../src/shared/questionDetect'

describe('isLikelyQuestion', () => {
  it.each([
    'Tell me about yourself.',
    'Why do you want to work here?',
    'Can you walk me through a project you are proud of',
    'So, how would you design a URL shortener',
    'Describe a time you disagreed with a teammate.',
    "What's your biggest weakness",
    'Okay great. Let us move on. Explain the difference between a process and a thread.',
    'Have you ever worked with Kubernetes in production?'
  ])('detects: %s', (q) => expect(isLikelyQuestion(q)).toBe(true))

  it.each([
    'Hi, how are you doing today?',
    'Can you hear me okay?',
    'Nice to meet you.',
    'Great, thanks.',
    'Okay.',
    'Um, so yeah.',
    'That makes sense, I like that approach a lot.',
    'Let me share my screen with you.'
  ])('ignores: %s', (q) => expect(isLikelyQuestion(q)).toBe(false))
})

describe('isSmallTalk', () => {
  it('treats long chunks with a real question as not small talk', () => {
    expect(isSmallTalk('Hi, nice to meet you. So to start, can you tell me about your experience with distributed systems and the hardest bug you fixed?')).toBe(false)
  })
})

describe('extractQuestion', () => {
  it('keeps the question and one lead-in sentence', () => {
    expect(extractQuestion('Thanks for that. Next topic is databases. How do indexes work?')).toBe('Next topic is databases. How do indexes work?')
  })
})

describe('isDuplicate', () => {
  it('matches re-asked questions with different wording noise', () => {
    expect(isDuplicate('Tell me about yourself', ['So tell me about yourself.'])).toBe(true)
    expect(isDuplicate('Why do you want this job?', ['Tell me about yourself'])).toBe(false)
  })
})

describe('QuestionDetector', () => {
  it('fires only after 1.5 s of silence', () => {
    const d = new QuestionDetector(1500)
    d.addText('Why do you want', 0)
    d.addText(' to work at a startup?', 500)
    expect(d.tick(1000)).toBeNull()
    d.voice(1600) // still talking (audio energy) even without new text
    expect(d.tick(2500)).toBeNull()
    expect(d.tick(3200)).toBe('Why do you want to work at a startup?')
    expect(d.tick(5000)).toBeNull()
  })

  it('does not answer the same question twice', () => {
    const d = new QuestionDetector(1000)
    d.addText('Tell me about yourself.', 0)
    expect(d.tick(1100)).toBe('Tell me about yourself.')
    d.addText('So tell me about yourself', 2000)
    expect(d.tick(3100)).toBeNull()
  })

  it('drops small talk', () => {
    const d = new QuestionDetector(1000)
    d.addText('Hey, can you hear me?', 0)
    expect(d.tick(2000)).toBeNull()
  })

  it('manual trigger uses pending text, then falls back to the last interviewer line', () => {
    const d = new QuestionDetector(1000)
    d.addText('What is a closure', 0)
    expect(d.takeForManual('old')).toBe('What is a closure')
    expect(d.takeForManual('How does garbage collection work?')).toBe('How does garbage collection work?')
  })
})
