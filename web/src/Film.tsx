import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { BlobSource, CanvasSink, EncodedPacketSink, Input, MATROSKA, MP4, QTFF, WEBM } from 'mediabunny'
import { LENGTH, RATE, frameStops, type Clip } from './model'

function open(file: Blob) {
  return new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] })
}

type PictureIndex = { pts: number[]; width: number; height: number; fps: number }
const empty: PictureIndex = { pts: [], width: 0, height: 0, fps: 0 }
const indexes = new WeakMap<Blob, Promise<PictureIndex>>()
async function readIndex(file: Blob) {
  const input = open(file)
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) return empty
    const width = await track.getDisplayWidth(),
      height = await track.getDisplayHeight()
    const sink = new EncodedPacketSink(track)
    const pts: number[] = []
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
      if (Number.isFinite(packet.timestamp)) pts.push(packet.timestamp)
      // Refuse to allocate an unbounded frame index from a malformed upload.
      if (pts.length > 75000) return { ...empty, width, height }
    }
    pts.sort((a, b) => a - b)
    const span = pts[pts.length - 1] - pts[0]
    const fps = span > 0 ? Math.round(((pts.length - 1) / span) * 100) / 100 : 0
    return { pts, width, height, fps }
  } catch {
    // The browser may still be able to play a file this demuxer can't index.
    return empty
  } finally {
    input.dispose()
  }
}

export function usePictureIndex(clip: Clip, duration: number) {
  const [data, set] = useState<{ file: Blob; index: PictureIndex }>()
  useEffect(() => {
    let live = true
    const file = clip.file
    let promise = indexes.get(file)
    if (!promise) {
      promise = readIndex(file)
      indexes.set(file, promise)
    }
    void promise.then((index) => {
      if (live) set({ file, index })
    })
    return () => {
      live = false
    }
  }, [clip.file])
  const index = data?.file === clip.file ? data.index : empty
  const stops = useMemo(
    () => frameStops(index.pts, clip.start, duration),
    [index.pts, clip.start, duration],
  )
  return { ...index, stops }
}

type FrameSheet = { canvas: HTMLCanvasElement; tiles: number; tw: number; th: number }
/** Decode a bounded set of frames at their presentation times. Only visible source files are read. */
async function drawFrames(file: Blob, start: number, duration: number, signal: AbortSignal) {
  const input = open(file)
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) return
    signal.throwIfAborted()
    const ratio = (await track.getDisplayWidth()) / (await track.getDisplayHeight())
    const tiles = ratio < 1 ? 48 : 24
    const th = ratio < 1 ? 96 : 81
    const tw = Math.min(196, Math.max(32, Math.round(th * ratio)))
    const sheet = document.createElement('canvas')
    sheet.width = tiles * tw
    sheet.height = th
    const context = sheet.getContext('2d', { alpha: false })
    if (!context) return
    const sink = new CanvasSink(track, { width: tw, height: th, fit: 'contain', poolSize: 1 })
    const timestamps = Array.from({ length: tiles }, (_, i) => start + ((i + 0.5) * duration) / tiles)
    let i = 0
    for await (const frame of sink.canvasesAtTimestamps(timestamps)) {
      signal.throwIfAborted()
      if (frame) context.drawImage(frame.canvas, i * tw, 0, tw, th)
      i++
    }
    return { canvas: sheet, tiles, tw, th }
  } finally {
    input.dispose()
  }
}

// Keep the last strip only while its Blob has an owner. Changing the trim replaces it.
const strips = new WeakMap<Blob, { start: number; duration: number; sheet: FrameSheet }>()

export function Filmstrip({ clip, duration = LENGTH }: { clip: Clip; duration?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const { file, start } = clip
    const signal = new AbortController()
    const ctx = canvas.getContext('2d')
    const cache = strips.get(file)
    let source = cache && cache.start === start && cache.duration === duration ? cache.sheet : undefined
    const render = () => {
      if (!ctx || !source || signal.signal.aborted || canvas.clientWidth < 1 || canvas.clientHeight < 1)
        return
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const width = (canvas.width = Math.ceil(canvas.clientWidth * ratio))
      const height = (canvas.height = Math.ceil(canvas.clientHeight * ratio))
      const { tw, th, tiles } = source
      const n = Math.max(2, Math.min(96, Math.round(((width / height) * th) / tw)))
      const w = width / n
      for (let j = 0; j < n; j++) {
        const i = Math.round((j * (tiles - 1)) / (n - 1))
        ctx.drawImage(
          source.canvas,
          i * tw,
          0,
          tw,
          th,
          Math.floor(w * j),
          0,
          Math.ceil(w * (j + 1)) - Math.floor(w * j),
          height,
        )
      }
      canvas.dataset.ready = 'true'
    }
    const observer = new ResizeObserver(render)
    observer.observe(canvas)
    delete canvas.dataset.ready
    if (source) render()
    else {
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
      // Avoid repeatedly creating decoders as the user drags a range.
      const timer = window.setTimeout(() => {
        void drawFrames(file, start, duration, signal.signal)
          .then((result) => {
            if (result && !signal.signal.aborted) {
              source = result
              strips.set(file, { start, duration, sheet: result })
              render()
            } else if (!signal.signal.aborted) canvas.dataset.ready = 'unavailable'
          })
          .catch(() => {
            if (!signal.signal.aborted) canvas.dataset.ready = 'unavailable'
          })
      }, 80)
      signal.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
    }
    return () => {
      signal.abort()
      observer.disconnect()
    }
  }, [clip.file, clip.start, duration])
  return <canvas className="filmstrip" aria-hidden="true" ref={ref} />
}

export function Waveform({ clip, duration = LENGTH }: { clip: Clip; duration?: number }) {
  const path = useMemo(() => {
    const samples = clip.pcm
    if (!samples) return ''
    const bins = 660,
      start = Math.round(clip.start * RATE)
    const samplesPerBin = (duration * RATE) / bins
    const peaks = Array.from({ length: bins }, (_, i) => {
      const end = Math.min(samples.length, start + Math.floor(samplesPerBin * (i + 1)))
      let a = 0
      for (let j = start + Math.floor(samplesPerBin * i); j < end; j++)
        a = Math.max(a, Math.abs(samples[j]))
      return Math.sqrt(a)
    })
    const highest = Math.max(0.001, ...peaks)
    return peaks
      .map((p, i) => {
        const h = Math.max(0.45, (10 * p) / highest)
        return 'M' + (i + 0.5) + ' ' + (11 - h).toFixed(2) + 'v' + (h * 2).toFixed(2)
      })
      .join('')
  }, [clip.pcm, clip.start, duration])
  if (!path) return null
  return (
    <svg className="waveform" viewBox="0 0 660 22" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.02" />
    </svg>
  )
}

export type Camera = 'A' | 'B' | 'both'
export function Timeline({
  camera,
  first,
  second,
  position,
  duration,
  change,
  available,
  mode,
  angle,
  step,
}: {
  camera: 'A' | 'B'
  first: Clip
  second?: Clip
  position: number
  duration: number
  change: (value: number) => void
  available: boolean
  mode: Camera
  angle: (m: Camera) => void
  step: (direction: -1 | 1) => void
}) {
  const cues = useMemo(
    () => Array.from({ length: 6 }, (_, i) => Math.round(((i * duration) / 5) * 10) / 10),
    [duration],
  )
  const clips = [first, ...(second ? [second] : [])]
  return (
    <div
      className="timeline"
      style={{ '--progress': (100 * position) / duration + '%' } as CSSProperties}
    >
      <div className="lane-labels">
        {clips.map((_, i) =>
          second ? (
            <button
              key={i}
              aria-label={'Isolate track ' + (i ? 'B' : 'A')}
              aria-pressed={mode === (i ? 'B' : 'A')}
              onClick={() => angle(i ? 'B' : 'A')}
            >
              {i ? 'B' : 'A'}
            </button>
          ) : (
            <span key={i}>{camera}</span>
          ),
        )}
      </div>
      <div className="track-area">
        <div className="ruler" aria-hidden="true">
          {cues.map((t, i) => (
            <span key={i} style={{ left: i * 20 + '%' }}>
              {t}s
            </span>
          ))}
        </div>
        {clips.map((clip, i) => (
          <div className={'lane ' + (mode === (i ? 'B' : 'A') || !second ? 'active' : '')} key={i}>
            <Filmstrip clip={clip} duration={duration} />
            <Waveform clip={clip} duration={duration} />
          </div>
        ))}
        <div className="playhead" aria-hidden="true" />
        <input
          type="range"
          min="0"
          max={duration}
          disabled={!available}
          step=".001"
          value={position}
          aria-label="Replay position"
          aria-valuetext={position.toFixed(3) + ' seconds of ' + duration}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              e.stopPropagation()
              step(e.key === 'ArrowRight' ? 1 : -1)
            }
          }}
          onChange={(e) => change(+e.currentTarget.value)}
        />
      </div>
    </div>
  )
}
