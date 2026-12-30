import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  Columns2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { time, LENGTH, type Clip, type Recording } from './model'

function useBlob(file?: Blob) {
  const [url, set] = useState<string>()
  useEffect(() => {
    if (!file) {
      set(undefined)
      return
    }
    const value = URL.createObjectURL(file)
    set(value)
    return () => URL.revokeObjectURL(value)
  }, [file])
  return url
}

type Camera = 'A' | 'B' | 'both'
type Props = {
  first: Clip
  second?: Clip
  auto?: boolean
  onReady?: () => void
  startAt?: number
  silent?: boolean
}
export function Player({ first, second, auto = false, onReady, startAt = 0, silent = true }: Props) {
  const a = useRef<HTMLVideoElement>(null),
    b = useRef<HTMLVideoElement>(null)
  const src = useBlob(first.file),
    other = useBlob(second?.file)
  const [mode, angle] = useState<Camera>(second ? 'both' : 'A')
  const [playing, setPlaying] = useState(false),
    [audible, sound] = useState(false)
  const [available, setAvailable] = useState(false)
  const [position, setPosition] = useState(startAt),
    [error, setError] = useState('')
  const [rate, speed] = useState(1)
  const autoStarted = useRef(false)
  const moving = useRef(false)
  function seek(t: number) {
    const value = Math.min(Math.max(t, 0), LENGTH - 0.001)
    if (a.current?.readyState) a.current.currentTime = first.start + value
    if (b.current?.readyState && second) b.current.currentTime = second.start + value
    setPosition(value)
  }
  function stop() {
    moving.current = false
    a.current?.pause()
    b.current?.pause()
    setPlaying(false)
  }
  function play() {
    if (!a.current) return
    if (position > LENGTH - 0.05) seek(0)
    moving.current = true
    const controllers = [a.current, b.current].filter((v): v is HTMLVideoElement => !!v)
    controllers.forEach((v) => (v.playbackRate = rate))
    setPlaying(true)
    void Promise.all(controllers.map((v) => v.play())).catch(() => {
      if (moving.current) {
        stop()
        setError('Playback was interrupted. Press play to retry.')
      }
    })
  }
  function loaded() {
    if ((a.current?.readyState ?? 0) < 2 || (second && (b.current?.readyState ?? 0) < 2)) return
    setAvailable(true)
    if (!autoStarted.current) {
      autoStarted.current = true
      seek(startAt)
      if (auto && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) play()
    }
    onReady?.()
  }
  useEffect(() => {
    setAvailable(false)
  }, [src, other])
  useEffect(() => {
    stop()
    setError('')
    autoStarted.current = false
    seek(startAt)
    // Keep a changed crop paused so the slider is an accurate preview of the new start.
  }, [first.file, first.start, second?.file, second?.start, startAt])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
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
      if (t >= LENGTH - 0.017 || v.ended || (w?.ended && t > LENGTH - 0.25)) {
        if (!document.hidden) {
          seek(0)
          if (v.paused || w?.paused) play()
        } else stop()
      } else {
        if (
          w &&
          second &&
          w.readyState >= 2 &&
          !w.seeking &&
          Math.abs(w.currentTime - second.start - t) > 0.07
        )
          w.currentTime = second.start + t
        setPosition(t)
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [playing, first.start, second?.start, rate])
  useEffect(() => {
    for (const video of [a.current, b.current]) if (video) video.playbackRate = rate
  }, [rate])
  const fail = () => {
    stop()
    setError('This browser cannot play this video. Try a supported MP4 or WebM file.')
  }
  const toggle = () => {
    setError('')
    if (playing) stop()
    else play()
  }
  return (
    <section className="viewer" aria-label="Five-second player">
      <div className={'screens ' + (second ? 'dual ' + mode : 'single')}>
        <div className="camera view-a">
          <video
            aria-label={first.name}
            playsInline
            muted={!audible || silent}
            preload="auto"
            ref={a}
            src={src}
            onLoadedData={loaded}
            onError={fail}
          />
          <span className="cam-label">
            <i>A</i>
            {first.name}
          </span>
        </div>
        {second && (
          <div className="camera view-b">
            <video
              aria-label={second.name}
              playsInline
              muted
              preload="auto"
              ref={b}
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
        >
          {!playing && (
            <span className="play-orb">
              <Play size={24} fill="currentColor" />
            </span>
          )}
        </button>
      </div>
      <div className="transport">
        <button
          className="icon"
          disabled={!available}
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={toggle}
        >
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button
          className="icon rewind"
          disabled={!available}
          aria-label="Replay from start"
          onClick={() => {
            seek(0)
            play()
          }}
        >
          <RotateCcw />
        </button>
        <span className="timer">{time(position)}</span>
        <input
          type="range"
          min="0"
          max={LENGTH}
          disabled={!available}
          step=".01"
          value={position}
          aria-label="Replay position"
          aria-valuetext={time(position)}
          style={{ '--progress': (100 * position) / LENGTH + '%' } as CSSProperties}
          onChange={(e) => {
            stop()
            seek(+e.target.value)
          }}
        />
        <span className="timer soft">00:05.00</span>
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
      </div>
      {second && (
        <div className="switch" aria-label="Camera view" role="group">
          {(['A', 'both', 'B'] as const).map((x) => (
            <button type="button" aria-pressed={mode === x} key={x} onClick={() => angle(x)}>
              {x === 'both' ? (
                <>
                  <Columns2 size={16} />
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
      )}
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
  const max = Math.floor((source.seconds - LENGTH) * 50) / 50
  const next = (n: number) => change(Math.max(0, Math.min(max, Math.round(n * 50) / 50)))
  const left = (100 * start) / source.seconds
  const width = (100 * LENGTH) / source.seconds
  return (
    <section className="trimmer">
      <div className="across">
        <strong>Selected moment</strong>
        <span className="timecode">
          {time(start)} – {time(start + LENGTH)}
        </span>
      </div>
      <div
        className="wave-edit"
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
                  ? 'var(--lime)'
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
