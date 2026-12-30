export const RATE = 8000
export const LENGTH = 5
export const PACKET_BYTES = 7144
export const MAX_CLIP = 300
export const MAX_FILES = 8
export const MAX_APPROVED = 32 * 1024 * 1024
export type Bytes = Uint8Array<ArrayBuffer>
export type Audio = Float32Array<ArrayBuffer>
export type Recording = { file: File; seconds: number; pcm: Audio; levels: number[] }
export type Hit = { recording: Recording; seconds: number; score: number; trace: Audio }
export type Outcome = {
  state: 'found' | 'ambiguous' | 'absent'
  hits: Hit[]
  checked: number
  skipped: string[]
}
export type Clip = { file: Blob; start: number; name: string; pcm?: Audio; poster?: string }
export type Tick = (label: string, progress?: number) => void

// Some decoders already pad positive timestamps. A negative AAC priming packet
// is not a request to shift the presentation time of decoded samples.
export function audioPadding(first: number, end: number, decodedSeconds: number) {
  const missing = end - decodedSeconds
  if (first <= 0 || missing <= 0 || !Number.isFinite(first + missing)) return 0
  return Math.round(Math.min(missing, first) * RATE)
}
export function time(seconds: number) {
  const n = Math.max(Math.round(seconds * 100), 0)
  return (
    [Math.floor(n / 6000), Math.floor(n / 100) % 60].map((i) => String(i).padStart(2, '0')).join(':') +
    '.' +
    String(n % 100).padStart(2, '0')
  )
}
// The matcher searches a 20 ms grid. Work in integer centiseconds so
// rounding cannot remove the last reachable cue of a recording.
export function parseCue(text: string, maximum: number) {
  const match = /^(?:(\d{1,2}):)?(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text.trim())
  if (!match || (match[1] !== undefined && +match[2] >= 60)) return null
  const cents =
    (Number(match[1] ?? 0) * 60 + Number(match[2])) * 100 + Number((match[3] ?? '').padEnd(2, '0'))
  return cents <= Math.round(maximum * 100) ? Math.round(cents / 2) / 50 : null
}
export function lastCue(seconds: number) {
  return Math.max(0, Math.floor(Math.round((seconds - LENGTH) * RATE) / (RATE / 50)) / 50)
}
export const bytes = (length: number) =>
  length >= 1048576
    ? (length / 1048576).toFixed(2) + ' MiB'
    : length >= 10240
      ? (length / 1024).toFixed(1) + ' KiB'
      : length.toLocaleString('en-US') + ' bytes'
export const fileRange = (s: number) => time(s) + ' – ' + time(s + LENGTH)
export function peaks(recording: Recording, trace: Audio): Hit[] {
  if (!trace.length) return []
  let first = 0,
    second = -1
  for (let i = 1; i < trace.length; i++) if (trace[i] > trace[first]) first = i
  for (let i = 0; i < trace.length; i++)
    if (Math.abs(i - first) > 25 && (second < 0 || trace[i] > trace[second])) second = i
  return [first, second]
    .filter((i) => i >= 0)
    .map((i) => ({ recording, seconds: i / 50, score: trace[i], trace }))
}
export function rank(candidates: Hit[], checked: number, skipped: string[] = []): Outcome {
  const best = [...candidates].sort((a, b) => b.score - a.score).slice(0, 2)
  const [a, b] = best
  const state =
    !a || !Number.isFinite(a.score) || a.score < 0.25
      ? 'absent'
      : b && a.score - b.score < 0.07
        ? 'ambiguous'
        : 'found'
  return {
    state,
    checked,
    skipped,
    hits: state === 'absent' ? [] : best.slice(0, state === 'found' ? 1 : 2),
  }
}
export function levels(pcm: Audio, n = 240): number[] {
  const width = Math.max(1, Math.floor(pcm.length / n))
  const energy = Array.from({ length: n }, (_, i) => {
    let sum = 0
    for (let k = i * width; k < (i + 1) * width; k++) sum += pcm[k] * pcm[k]
    return Math.sqrt(sum / width)
  })
  const max = Math.max(0.00001, ...energy)
  return energy.map((r) => Math.max(0.055, Math.pow(r / max, 0.62)))
}
export function saveFile(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
export function readyToEncode() {
  return isSecureContext && typeof VideoDecoder !== 'undefined' && typeof VideoEncoder !== 'undefined'
}

// Use presentation timestamps rather than a nominal frame rate. A trimmed window can
// begin inside a frame. Its partial first frame is reachable at position zero.
export function frameStops(pts: readonly number[], start: number, duration: number) {
  const relative = [0]
  for (const t of pts) {
    const value = t - start
    if (value >= duration - 1e-6) break
    if (value > relative[relative.length - 1] + 1e-6) relative.push(value)
  }
  return relative
}

export function currentFrame(stops: readonly number[], position: number) {
  let lo = 0,
    hi = stops.length
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (stops[mid] <= position + 1e-6) lo = mid
    else hi = mid
  }
  return lo
}
