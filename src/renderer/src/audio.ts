import type { Speaker } from '../../shared/types'

/**
 * Captures one audio source, resamples to 16 kHz mono via an AudioContext running at 16 kHz,
 * and ships 100 ms Int16 PCM chunks to the main process.
 */
class SourceCapture {
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private node: AudioWorkletNode | null = null

  constructor(
    private speaker: Speaker,
    private onEnded: (reason: string) => void
  ) {}

  async start(stream: MediaStream): Promise<void> {
    this.stream = stream
    const ctx = new AudioContext({ sampleRate: 16000 })
    this.ctx = ctx
    await ctx.audioWorklet.addModule(new URL('./pcm-worklet.js', document.baseURI).href)
    const src = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, 'pcm16', { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' })
    this.node = node
    node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
      window.speaky.session.sendAudio(this.speaker, e.data.pcm, e.data.rms)
    }
    const mute = ctx.createGain()
    mute.gain.value = 0
    src.connect(node)
    node.connect(mute)
    mute.connect(ctx.destination)
    if (ctx.state === 'suspended') await ctx.resume()
    for (const t of stream.getAudioTracks()) t.addEventListener('ended', () => this.onEnded('ended'))
  }

  stop(): void {
    this.node?.port.close()
    this.stream?.getTracks().forEach((t) => t.stop())
    void this.ctx?.close()
    this.ctx = null
    this.stream = null
    this.node = null
  }
}

export interface CaptureOptions {
  system: boolean
  mic: boolean
  micDeviceId: string
  onError: (message: string) => void
}

let captures: SourceCapture[] = []
let micRetry: ReturnType<typeof setTimeout> | null = null
let active = false

async function openMic(deviceId: string): Promise<MediaStream> {
  const audio: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
  if (deviceId && deviceId !== 'default') audio.deviceId = { exact: deviceId }
  return navigator.mediaDevices.getUserMedia({ audio })
}

async function openSystem(): Promise<MediaStream> {
  // Main process answers this with the screen + Windows loopback audio; we only keep the audio.
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
  stream.getVideoTracks().forEach((t) => {
    t.stop()
    stream.removeTrack(t)
  })
  if (stream.getAudioTracks().length === 0) throw new Error('System audio is not available on this PC.')
  return stream
}

function micError(err: unknown): string {
  const name = (err as DOMException)?.name
  if (name === 'NotAllowedError') return 'Microphone access is blocked. Allow it in Windows Settings → Privacy & security → Microphone (let desktop apps use the mic).'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found. Plug one in or pick another in Settings.'
  if (name === 'NotReadableError') return 'The microphone is in use by another app or was unplugged.'
  return `Microphone error: ${(err as Error)?.message ?? String(err)}`
}

async function startMic(opts: CaptureOptions, deviceId: string): Promise<void> {
  const mic = new SourceCapture('me', () => {
    if (!active) return
    opts.onError('Microphone disconnected. Trying the default mic…')
    captures = captures.filter((c) => c !== mic)
    mic.stop()
    if (micRetry) clearTimeout(micRetry)
    micRetry = setTimeout(() => {
      if (active) startMic(opts, 'default').catch((e) => opts.onError(micError(e)))
    }, 2000)
  })
  try {
    await mic.start(await openMic(deviceId))
  } catch (err) {
    if (deviceId !== 'default') {
      // saved device gone: fall back to the default mic
      await mic.start(await openMic('default'))
    } else throw err
  }
  captures.push(mic)
}

export async function startCapture(opts: CaptureOptions): Promise<void> {
  stopCapture()
  active = true
  if (opts.system) {
    try {
      const sys = new SourceCapture('interviewer', () => active && opts.onError('System audio capture stopped.'))
      await sys.start(await openSystem())
      captures.push(sys)
    } catch (err) {
      opts.onError(`Could not capture system audio: ${(err as Error).message}`)
    }
  }
  if (opts.mic) {
    try {
      await startMic(opts, opts.micDeviceId)
    } catch (err) {
      opts.onError(micError(err))
    }
  }
}

export function stopCapture(): void {
  active = false
  if (micRetry) clearTimeout(micRetry)
  captures.forEach((c) => c.stop())
  captures = []
}

export async function listMics(): Promise<MediaDeviceInfo[]> {
  try {
    // labels are only visible after permission was granted once
    const tmp = await navigator.mediaDevices.getUserMedia({ audio: true })
    tmp.getTracks().forEach((t) => t.stop())
  } catch {
    /* ignore */
  }
  const all = await navigator.mediaDevices.enumerateDevices()
  return all.filter((d) => d.kind === 'audioinput')
}
