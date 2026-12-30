import { BlobSource, Input, MP4, QTFF, WEBM, MATROSKA } from 'mediabunny'
import Engine from './engine.worker.ts?worker&inline'
import type { Job } from './engine.worker'
import { asset } from './assets'
import {
  MAX_CLIP,
  MAX_FILES,
  LENGTH,
  PACKET_BYTES,
  RATE,
  levels,
  audioPadding,
  peaks,
  rank,
  type Hit,
  type Recording,
  type Audio,
  type Bytes,
  type Tick,
} from './model'

let binary: Promise<ArrayBuffer> | undefined
function loadEngine() {
  if (!binary)
    binary = fetch(asset('/angle.wasm'))
      .then((r) => {
        if (!r.ok) throw Error('Could not load the audio engine. Reopen the app.')
        return r.arrayBuffer()
      })
      .catch((e) => {
        binary = undefined
        throw e
      })
  return binary
}
async function run<T extends Audio | Bytes>(job: Job, signal: AbortSignal): Promise<T> {
  const wasm = await loadEngine()
  signal.throwIfAborted()
  const worker = new Engine()
  return new Promise<T>((resolve, reject) => {
    const stop = () => {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
    }
    const cancel = () => {
      stop()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = ({ data }) => {
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    worker.onerror = () => {
      stop()
      reject(Error('Audio search could not start. Open this page in a recent browser.'))
    }
    worker.postMessage({ ...job, wasm })
  })
}

export async function probeVideo(file: Blob, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!file.size || file.size > 200 * 1024 * 1024)
    throw Error('Choose a non-empty video up to 200 MiB.')
  const video = document.createElement('video')
  const url = URL.createObjectURL(file)
  let timer: number | undefined
  let abort: (() => void) | undefined
  try {
    const duration = await new Promise<number>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      timer = window.setTimeout(
        () => reject(Error('Opening the video took too long. Try another recording.')),
        12000,
      )
      video.onloadedmetadata = () => {
        if (!video.videoWidth || !video.videoHeight)
          reject(Error('Choose a video recording with sound.'))
        else resolve(video.duration)
      }
      video.onerror = () =>
        reject(Error('The browser cannot open this file. Try an MP4 or WebM video.'))
      video.preload = 'metadata'
      video.muted = true
      video.playsInline = true
      video.src = url
    })
    if (!Number.isFinite(duration) || duration < LENGTH - 0.001 || duration > MAX_CLIP + 0.001)
      throw Error('Choose a video between 5 seconds and 5 minutes.')
    return Math.min(MAX_CLIP, Math.max(duration, LENGTH))
  } finally {
    if (abort) signal.removeEventListener('abort', abort)
    clearTimeout(timer)
    video.onloadedmetadata = video.onerror = null
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

async function trackTimes(file: File) {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] })
  try {
    const [video, audio] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
    ])
    if (!video || !audio) return null
    const [first, end, videoEnd] = await Promise.all([
      audio.getFirstTimestamp(),
      audio.computeDuration(),
      video.computeDuration(),
    ])
    return [first, end, videoEnd].every(Number.isFinite) ? { first, end, videoEnd } : null
  } catch {
    // The local player may still understand a container outside the export formats.
    return null
  } finally {
    input.dispose()
  }
}

export async function recording(file: File, signal: AbortSignal): Promise<Recording> {
  const seconds = await probeVideo(file, signal)
  signal.throwIfAborted()
  const timing = await trackTimes(file)
  signal.throwIfAborted()
  const commonEnd = timing ? Math.min(seconds, timing.videoEnd) : seconds
  if (commonEnd < LENGTH - 0.001) throw Error('This recording needs five seconds of video.')
  const context = new OfflineAudioContext(1, RATE, RATE)
  const data = await file.arrayBuffer()
  signal.throwIfAborted()
  const decoded = await context.decodeAudioData(data).catch(() => {
    throw Error('This clip needs a readable audio track. Try the original video with sound.')
  })
  signal.throwIfAborted()
  if (decoded.duration < LENGTH - 0.08 || !decoded.numberOfChannels)
    throw Error('This clip needs at least five seconds of audio.')
  // decodeAudioData returns samples, not their positions on the video's presentation clock.
  const pad = timing ? audioPadding(timing.first, timing.end, decoded.duration) : 0
  if (pad > commonEnd * RATE) throw Error('The audio starts after the end of the video.')
  const length = Math.max(RATE * LENGTH, Math.min(Math.round(commonEnd * RATE), decoded.length + pad))
  const pcm = new Float32Array(length)
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const channel = decoded.getChannelData(c)
    for (let i = 0; i < Math.min(channel.length, length - pad); i++)
      pcm[i + pad] += channel[i] / decoded.numberOfChannels
  }
  return { file, seconds: length / RATE, pcm, levels: levels(pcm) }
}
export async function makePacket(source: Recording, start: number, signal: AbortSignal) {
  const t = Math.round(RATE * start)
  if (t < 0 || t + RATE * LENGTH > source.pcm.length) throw Error('Choose a full five-second section.')
  return run<Bytes>({ operation: 'query', samples: source.pcm.slice(t, t + RATE * LENGTH) }, signal)
}
export async function validatePacket(file: Blob, signal: AbortSignal) {
  if (file.size !== PACKET_BYTES) throw Error('Choose a 7,144-byte .angle request.')
  return run<Bytes>({ operation: 'validate', packet: new Uint8Array(await file.arrayBuffer()) }, signal)
}
export async function search(files: File[], packet: Bytes, signal: AbortSignal, tick: Tick) {
  if (!files.length || files.length > MAX_FILES)
    throw Error('Choose between one and eight videos at a time.')
  const hits: Hit[] = [],
    skipped: string[] = []
  for (const [i, file] of files.entries()) {
    signal.throwIfAborted()
    tick('Checking recording ' + (i + 1) + ' of ' + files.length, i / files.length)
    let candidate: Recording
    try {
      candidate = await recording(file, signal)
    } catch (e) {
      signal.throwIfAborted()
      skipped.push(file.name + ' — ' + (e instanceof Error ? e.message : 'Could not decode.'))
      continue
    }
    const trace = await run<Audio>({ operation: 'scan', samples: candidate.pcm, packet }, signal)
    hits.push(...peaks(candidate, trace))
    tick('Comparing sound', (i + 1) / files.length)
  }
  if (!hits.length) throw Error(skipped[0] ?? 'Choose a video containing audio.')
  return rank(hits, files.length - skipped.length, skipped)
}
