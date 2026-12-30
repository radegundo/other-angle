import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  Columns2,
  Check,
  X,
  Pencil,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  StepBack,
  StepForward,
  Maximize,
  Minimize,
} from 'lucide-react'
import { currentFrame, time, lastCue, parseCue, LENGTH, type Clip, type Recording } from './model'
import { Timeline, usePictureIndex, type Camera } from './Film'

function useBlob(file?: Blob) {
  const [resource, set] = useState<{ file: Blob; src: string }>()
  useEffect(() => {
    if (!file) {
      set(undefined)
      return
    }
    const src = URL.createObjectURL(file)
    set({ file, src })
    return () => URL.revokeObjectURL(src)
  }, [file])
  return resource?.file === file ? resource?.src : undefined
}

type Props = {
  first: Clip
  second?: Clip
  auto?: boolean
  onReady?: () => void
  onPosition?: (t: number) => void
  startAt?: number
  duration?: number
  silent?: boolean
  camera?: 'A' | 'B'
}
function clock(t: number) {
  const n = Math.max(0, Math.round(t * 1000))
  return (
    String(Math.floor(n / 60000)).padStart(2, '0') +
    ':' +
    String(Math.floor(n / 1000) % 60).padStart(2, '0') +
    '.' +
    String(n % 1000).padStart(3, '0')
  )
}
export function Player({
  first,
  second,
  auto = false,
  onReady,
  onPosition,
  startAt = 0,
  duration = LENGTH,
  silent = true,
  camera = 'A',
}: Props) {
  const a = useRef<HTMLVideoElement>(null),
    b = useRef<HTMLVideoElement>(null)
  const root = useRef<HTMLElement>(null)
  const src = useBlob(first.file),
    other = useBlob(second?.file)
  const [mode, angle] = useState<Camera>(second ? 'both' : 'A')
  const [playing, setPlaying] = useState(false),
    [audible, sound] = useState(false)
  const [available, setAvailable] = useState(false)
  const [vertical, setVertical] = useState({ A: false, B: false })
  const portrait = mode === 'both' ? vertical.A && vertical.B : vertical[mode]
  const [position, setPosition] = useState(startAt),
    [error, setError] = useState('')
  const [rate, speed] = useState(1),
    [large, enlarge] = useState(false)
  const started = useRef(false),
    moving = useRef(false)
  const active = mode === 'B' && second ? second : first
  const { stops, width, height, fps } = usePictureIndex(active, duration)
  const index = currentFrame(stops, position)
  const pos = useRef(startAt)
  const changePosition = (t: number) => {
    pos.current = t
    onPosition?.(t)
    setPosition(t)
  }
  function seek(t: number) {
    const value = Math.min(Math.max(t, 0), duration - 0.001)
    if (a.current?.readyState) a.current.currentTime = first.start + value
    if (b.current?.readyState && second) b.current.currentTime = second.start + value
    changePosition(value)
  }
  function stop() {
    moving.current = false
    a.current?.pause()
    b.current?.pause()
    setPlaying(false)
  }
  function jog(n: -1 | 1) {
    if (!available || stops.length < 2) return
    stop()
    const where = currentFrame(stops, pos.current)
    seek(stops[Math.max(0, Math.min(where + n, stops.length - 1))])
  }
  function play() {
    if (!a.current) return
    if (pos.current >= duration - 0.018) seek(0)
    moving.current = true
    const players = [a.current, b.current].filter((v): v is HTMLVideoElement => !!v)
    players.forEach((v) => (v.playbackRate = rate))
    setPlaying(true)
    void Promise.all(players.map((v) => v.play())).catch(() => {
      if (moving.current) {
        stop()
        setError('Playback was interrupted. Press play to retry.')
      }
    })
  }
  function loaded() {
    if ((a.current?.readyState ?? 0) < 2 || (second && (b.current?.readyState ?? 0) < 2)) return
    setAvailable(true)
    if (!started.current) {
      started.current = true
      const tall = (v: HTMLVideoElement | null) => !!v && v.videoHeight > v.videoWidth
      setVertical({ A: tall(a.current), B: tall(b.current) })
      seek(startAt)
      if (auto && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) play()
    }
    onReady?.()
  }
  useEffect(() => {
    setAvailable(false)
    sound(false)
    started.current = false
    stop()
    setError('')
    if (src && (!second || other)) loaded()
  }, [src, other])
  useEffect(() => {
    stop()
    setError('')
    seek(startAt)
  }, [first.file, first.start, second?.file, second?.start, startAt])
  useEffect(() => {
    const quiet = () => {
      stop()
      if (a.current) a.current.muted = true
      sound(false)
    }
    const hide = () => {
      if (document.hidden) quiet()
    }
    const fullscreen = () => enlarge(document.fullscreenElement === root.current)
    window.addEventListener('pagehide', quiet)
    window.addEventListener('blur', quiet)
    document.addEventListener('visibilitychange', hide)
    document.addEventListener('fullscreenchange', fullscreen)
    return () => {
      window.removeEventListener('pagehide', quiet)
      window.removeEventListener('blur', quiet)
      document.removeEventListener('visibilitychange', hide)
      document.removeEventListener('fullscreenchange', fullscreen)
      moving.current = false
    }
  }, [])
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const loop = () => {
      if (!moving.current) return
      const v = a.current,
        w = b.current
      if (!v) return
      const t = Math.max(0, v.currentTime - first.start)
      if (t >= duration - 0.012 || v.ended || (w?.ended && t > duration - 0.25)) {
        if (!document.hidden) {
          seek(0)
          if (v.paused || w?.paused) play()
        } else stop()
      } else {
        if (
          w &&
          second &&
          w.readyState >= 2 &&
          !v.seeking &&
          !w.seeking &&
          Math.abs(w.currentTime - second.start - t) > 0.055
        )
          w.currentTime = second.start + t
        changePosition(t)
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [playing, first.start, second?.start, rate, duration])
  useEffect(() => {
    for (const video of [a.current, b.current]) if (video) video.playbackRate = rate
  }, [rate])
  const fail = () => {
    stop()
    setError('This browser cannot play this video. Try a supported MP4 or WebM file.')
  }
  const toggle = () => {
    if (!available) return
    setError('')
    if (playing) stop()
    else play()
  }
  async function expand() {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => enlarge(false))
    } else if (large) enlarge(false)
    else if (root.current?.requestFullscreen) {
      await root.current.requestFullscreen().catch(() => enlarge(true))
    } else enlarge(true)
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !available ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector('dialog[open]')
      )
        return
      const element = e.target as HTMLElement
      if (element.closest('input,textarea,select,summary,[contenteditable="true"]')) return
      if (e.key === 'Escape' && large) {
        enlarge(false)
        return
      }
      if (e.key === ' ' && !element.closest('button,a')) toggle()
      else if (e.key === 'ArrowRight') jog(1)
      else if (e.key === 'ArrowLeft') jog(-1)
      else if (second && e.key === '1') angle('A')
      else if (second && e.key === '2') angle('B')
      else if (second && e.key === '3') angle('both')
      else if (e.key.toLowerCase() === 'm' && !silent) sound(!audible)
      else if (e.key.toLowerCase() === 'f') void expand()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <section className={'viewer' + (large ? ' expanded' : '')} ref={root} aria-label="Video editor">
      <div className="viewer-head">
        {second ? (
          <div className="switch" aria-label="Camera view" role="group">
            {(['A', 'both', 'B'] as const).map((x) => (
              <button type="button" aria-pressed={mode === x} key={x} onClick={() => angle(x)}>
                {x === 'both' ? (
                  <>
                    <Columns2 size={14} />
                    Split
                  </>
                ) : x === 'A' ? (
                  'Camera A'
                ) : (
                  'Camera B'
                )}
              </button>
            ))}
          </div>
        ) : (
          <span className="camera-id">
            <b>{camera}</b>
            <span>{first.name}</span>
          </span>
        )}
        <span className="media-meta">
          {width > 0 ? width + ' × ' + height + (fps > 0 ? '  ·  ' + fps + ' fps' : '') : ''}
        </span>
      </div>
      <div
        className={'screens ' + (second ? 'dual ' + mode : 'single') + (portrait ? ' portrait' : '')}
      >
        <div className="camera view-a">
          <video
            aria-label={first.name}
            playsInline
            muted={!audible || silent}
            preload="auto"
            ref={a}
            src={src}
            poster={first.poster}
            onLoadedData={loaded}
            onError={fail}
          />
          {second && (
            <span className="cam-label">
              <i>A</i>
              {first.name}
            </span>
          )}
        </div>
        {second && (
          <div className="camera view-b">
            <video
              aria-label={second.name}
              playsInline
              muted
              preload="auto"
              ref={b}
              poster={second.poster}
              src={other}
              onLoadedData={loaded}
              onError={fail}
            />
            <span className="cam-label">
              <i>B</i>
              {second.name}
            </span>
          </div>
        )}
        <button
          className="video-hit"
          disabled={!available}
          aria-label={playing ? 'Pause video' : 'Play video'}
          onClick={toggle}
        />
      </div>
      <div className="transport">
        <div className="counter">
          <span className="timer" data-frame={index}>
            {clock(position)}
          </span>
          <span className="total-time"> / {clock(duration)}</span>
        </div>
        <div className="play-group">
          <button
            className="icon restart"
            type="button"
            disabled={!available}
            aria-label="Replay from start"
            onClick={() => {
              seek(0)
              play()
            }}
          >
            <RotateCcw />
          </button>
          <button
            className="icon"
            type="button"
            disabled={!available || !index}
            aria-label="Previous frame"
            onClick={() => jog(-1)}
          >
            <StepBack fill="currentColor" />
          </button>
          <button
            className="icon run"
            type="button"
            disabled={!available}
            aria-label={playing ? 'Pause' : 'Play'}
            onClick={toggle}
          >
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
          <button
            className="icon"
            type="button"
            disabled={!available || index === stops.length - 1}
            aria-label="Next frame"
            onClick={() => jog(1)}
          >
            <StepForward fill="currentColor" />
          </button>
        </div>
        <div className="transport-tools">
          {!silent && (
            <button
              className="icon"
              aria-label={audible ? 'Mute original' : 'Hear original'}
              onClick={() => sound(!audible)}
            >
              {audible ? <Volume2 /> : <VolumeX />}
            </button>
          )}
          <button
            className="speed"
            aria-label={'Playback speed ' + rate + ' times'}
            onClick={() => speed(rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1)}
          >
            {rate}×
          </button>
          <button
            className="icon maximize"
            aria-label={large ? 'Exit full screen' : 'Full screen'}
            onClick={() => void expand()}
          >
            {large ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      <Timeline
        camera={camera}
        first={first}
        second={second}
        position={position}
        duration={duration}
        change={(t) => {
          stop()
          seek(t)
        }}
        available={available}
        mode={mode}
        angle={angle}
        step={jog}
      />
      {error && (
        <div role="alert" className="player-error">
          {error}
        </div>
      )}
    </section>
  )
}
export function Trimmer({
  source,
  start,
  change,
}: {
  source: Recording
  start: number
  change: (n: number) => void
}) {
  const max = lastCue(source.seconds)
  const [draft, typeCue] = useState<string>()
  const timeControl = useRef<HTMLButtonElement>(null)
  const parsed = draft === undefined ? null : parseCue(draft, max)
  const closeEditor = () => {
    typeCue(undefined)
    timeControl.current?.focus({ preventScroll: true })
  }
  const next = (n: number) => change(Math.max(0, Math.min(max, Math.round(n * 50) / 50)))
  const grab = useRef(0)
  function secondsAt(input: HTMLElement, x: number) {
    const box = input.getBoundingClientRect()
    return ((x - box.left) * source.seconds) / box.width
  }
  const left = (100 * start) / source.seconds
  const width = (100 * LENGTH) / source.seconds
  return (
    <section className="trimmer">
      <div className="across">
        <strong>Selected moment</strong>
        <button
          type="button"
          className="timecode"
          ref={timeControl}
          disabled={!max}
          aria-expanded={draft !== undefined}
          aria-label="Edit start time"
          aria-describedby="trim-label"
          onClick={() => typeCue(draft === undefined ? start.toFixed(2) : undefined)}
        >
          {max > 0 && <Pencil size={12} />}
          <span id="trim-label">
            {time(start)} – {time(start + LENGTH)}
          </span>
        </button>
      </div>
      {draft !== undefined && (
        <form
          className="cue-entry"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== timeControl.current)
              typeCue(undefined)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              closeEditor()
            }
          }}
          onSubmit={(e) => {
            e.preventDefault()
            if (parsed !== null) {
              next(parsed)
              closeEditor()
            }
          }}
        >
          <label htmlFor="cue">Start</label>
          <input
            id="cue"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            value={draft}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Start time"
            aria-describedby="cue-help"
            aria-invalid={parsed === null}
            onChange={(e) => typeCue(e.currentTarget.value)}
          />
          <button
            type="submit"
            className="icon"
            aria-label="Apply start time"
            disabled={parsed === null}
          >
            <Check />
          </button>
          <button type="button" className="icon" aria-label="Cancel time entry" onClick={closeEditor}>
            <X />
          </button>
          <small id="cue-help" aria-live="polite">
            {parsed === null
              ? 'Use seconds or mm:ss.cc, from 0 to ' + time(max) + '.'
              : 'Start at ' + time(parsed) + ' · Nearest 0.02 s'}
          </small>
        </form>
      )}
      <div
        className="wave-edit"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || !max) return
          // Pointer coordinates cover the whole recording, including the last five seconds.
          // Keep the part the user grabbed under their finger. A tap outside centers the cut.
          e.preventDefault()
          const wave = e.currentTarget
          wave.querySelector('input')?.focus({ preventScroll: true })
          wave.setPointerCapture(e.pointerId)
          const t = secondsAt(wave, e.clientX)
          const inside = t >= start && t <= start + LENGTH
          grab.current = inside ? t - start : LENGTH / 2
          if (!inside) next(t - grab.current)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId) && e.isPrimary && max)
            next(secondsAt(e.currentTarget, e.clientX) - grab.current)
        }}
        style={{ '--start': left + '%', '--length': width + '%' } as CSSProperties}
      >
        <svg viewBox="0 0 720 64" preserveAspectRatio="none" aria-hidden="true">
          {source.levels.map((v, i) => (
            <rect
              key={i}
              x={i * 3}
              y={32 - v * 28}
              width="2"
              height={Math.max(1.5, v * 56)}
              rx="1"
              fill={
                (i / source.levels.length) * source.seconds >= start &&
                (i / source.levels.length) * source.seconds <= start + 5
                  ? 'var(--selection)'
                  : 'var(--soft)'
              }
            />
          ))}
        </svg>
        <span className="clip-window" />
        <input
          type="range"
          aria-label="Start of five-second moment"
          min="0"
          max={max}
          step=".02"
          value={start}
          aria-valuetext={time(start)}
          onChange={(e) => next(+e.target.value)}
          disabled={!max}
        />
      </div>
      <div className="across trim-ticks">
        <button
          className="icon"
          disabled={start <= 0}
          onClick={() => next(start - 0.1)}
          aria-label="Start 0.1 seconds earlier"
        >
          <ChevronLeft />
        </button>
        <span>{max ? 'Drag the window or adjust by 0.1 s' : 'The full video is selected'}</span>
        <button
          className="icon"
          disabled={start >= max}
          onClick={() => next(start + 0.1)}
          aria-label="Start 0.1 seconds later"
        >
          <ChevronRight />
        </button>
      </div>
    </section>
  )
}
