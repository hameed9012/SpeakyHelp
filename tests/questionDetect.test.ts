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
  it('fires once the words stop changing, measured from the last partial text', () => {
    const d = new QuestionDetector(1000)
    d.setInterim('Why do you want', 0)
    d.setInterim('Why do you want to work at', 600)
    expect(d.tick(1200)).toBeNull() // still talking 600 ms ago
    d.addText('Why do you want to work at a startup?', 1300)
    expect(d.tick(2000)).toBeNull()
    expect(d.tick(2400)?.question).toBe('Why do you want to work at a startup?')
    expect(d.tick(5000)).toBeNull()
  })

  it('call background noise cannot hold an answer back (no words = silence)', () => {
    const d = new QuestionDetector(1000)
    d.addText('Tell me about yourself.', 0)
    // there is no volume input any more; only words count as activity
    expect(d.tick(1100)?.question).toBe('Tell me about yourself.')
  })

  it('uses the partial text if the final text never arrives', () => {
    const d = new QuestionDetector(1000)
    d.setInterim('How would you design a URL shortener?', 0)
    expect(d.tick(1100)?.question).toBe('How would you design a URL shortener?')
  })

  it('keeps the whole turn, including asides before the question', () => {
    const d = new QuestionDetector(1000)
    d.addText("That's from your CV, under selected projects.", 0)
    d.addText('What was your role in building it?', 500)
    const t = d.tick(1600)!
    expect(t.turn).toContain('from your CV')
    expect(t.question).toContain('What was your role')
  })

  it('does not answer the same question twice', () => {
    const d = new QuestionDetector(1000)
    d.addText('Tell me about yourself.', 0)
    expect(d.tick(1100)?.question).toBe('Tell me about yourself.')
    d.addText('So tell me about yourself', 2000)
    expect(d.tick(3100)).toBeNull()
  })

  it('drops small talk', () => {
    const d = new QuestionDetector(1000)
    d.addText('Hey, can you hear me?', 0)
    expect(d.tick(2000)).toBeNull()
  })

  it('manual trigger: pending text, else the last question again (not lost after an interruption)', () => {
    const d = new QuestionDetector(1000)
    d.addText('What is a closure?', 0)
    expect(d.tick(1100)?.question).toBe('What is a closure?')
    d.addText('Go on.', 3000) // interviewer nudge: not a question, dropped by tick
    expect(d.tick(4100)).toBeNull()
    expect(d.takeForManual('Go on.')?.question).toBe('What is a closure?')
    d.addText('How does garbage collection work', 5000)
    expect(d.takeForManual('x')?.question).toBe('How does garbage collection work')
    d.addText('Sorry, carry on.', 6000)
    expect(d.takeForManual('x')?.question).toBe('How does garbage collection work')
  })
})
