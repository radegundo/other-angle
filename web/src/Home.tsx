import { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  Clapperboard,
  FileAudio,
  Link2,
  Plus,
  SlidersHorizontal,
  Upload,
  ArrowRight,
} from 'lucide-react'
import { asset, example } from './assets'
import { canShare } from './relay'
import { type Recording } from './model'
import { recording } from './matcher'
import { Player } from './Player'
import { FileButton } from './Widgets'
import type { Studio } from './useStudio'

type Lens = 'a' | 'b'
const cameras = {
  a: { name: 'Pad 933', seconds: 6 },
  b: { name: 'Wide 907', seconds: 14 },
} as const
const poster = (key: Lens) => asset('/demo/launch_' + key + '.webp')

export function OpenMedia({ studio: c }: { studio: Studio }) {
  return (
    <div className="file-tools">
      <FileButton id="source-picker" open={(files) => c.source(files[0])} kind="import">
        <Plus size={17} strokeWidth={2.2} />
        <span>Import video</span>
      </FileButton>
      <FileButton id="request-picker" kind="utility" packet open={(f) => c.loadRequest(f[0])}>
        <FileAudio size={16} /> <span>Open .angle</span>
      </FileButton>
      {canShare && (
        <button className="button utility" onClick={() => c.navigate('join')}>
          <Link2 size={16} />
          <span>Join room</span>
        </button>
      )}
    </div>
  )
}

export function Home({ studio: c }: { studio: Studio }) {
  const [camera, select] = useState<Lens>('a')
  const [media, set] = useState<Partial<Record<Lens, Recording>>>({})
  const [error, setError] = useState(false)
  const [drag, over] = useState(false)
  const positions = useRef({ a: 70 / 30, b: 0 })
  const { s } = c
  const scene = media[camera]
  useEffect(() => {
    if (scene || s.session) return
    const task = new AbortController()
    setError(false)
    void example(camera)
      .then((file) => recording(file, task.signal))
      .then((r) => {
        if (!task.signal.aborted) set((prev) => ({ ...prev, [camera]: r }))
      })
      .catch(() => {
        if (!task.signal.aborted) setError(true)
      })
    return () => task.abort()
  }, [scene, camera, s.session])
  if (s.session)
    return (
      <section className="finished">
        <h1>Room in progress</h1>
        <p>Return to your room to check the transfer or close it before starting a new project.</p>
        <button className="button primary" onClick={c.refresh}>
          Return to my room
          <ArrowRight />
        </button>
      </section>
    )
  return (
    <section
      className={'workspace home' + (drag ? ' dragging' : '')}
      onDragOver={(event) => {
        event.preventDefault()
        if (event.dataTransfer.types.includes('Files')) over(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) over(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        over(false)
        const files = event.dataTransfer.files
        if (files.length !== 1) {
          c.patch({ error: 'Drop one video or one .angle request at a time.' })
          return
        }
        if (files[0].name.toLowerCase().endsWith('.angle')) void c.loadRequest(files[0])
        else void c.source(files[0])
      }}
    >
      <div className="work-nav">
        <h1>
          <Clapperboard size={17} />
          Artemis I
        </h1>
        <span className="sample-credit">
          Sample project <i /> Footage by NASA
        </span>
      </div>
      <div className="work-grid">
        {scene ? (
          <Player
            key={camera}
            first={{
              file: scene.file,
              name: cameras[camera].name,
              start: 0,
              pcm: scene.pcm,
              poster: poster(camera),
            }}
            silent={false}
            camera={camera === 'a' ? 'A' : 'B'}
            startAt={camera === 'a' ? 70 / 30 : 0}
            duration={camera === 'a' ? 5 : scene.seconds}
            onPosition={(value) => {
              positions.current[camera] = value
            }}
          />
        ) : (
          <div className="frame-loading">
            <img src={poster(camera)} alt="Artemis I on the launch pad" />
            {error && <span role="alert">Couldn’t open the sample. You can still import a video.</span>}
          </div>
        )}
        <section className="panel project-panel">
          <div className="panel-title">
            <h2>Source media</h2>
            <span>2 clips</span>
          </div>
          <div className="bin">
            {(['a', 'b'] as const).map((key) => (
              <button
                key={key}
                className="source-row"
                aria-pressed={camera === key}
                onClick={() => select(key)}
              >
                <img src={poster(key)} alt="" />
                <span className="source-name">
                  <strong>{cameras[key].name}</strong>
                  <span>Camera {key.toUpperCase()}</span>
                  <small>00:{String(cameras[key].seconds).padStart(2, '0')}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="project-match actions">
            <h2>Sync cameras</h2>
            <p>Find the first five seconds of Pad 933 in the wide shot.</p>
            <button className="button primary" onClick={() => c.demo(positions.current.a, media.a)}>
              <AudioLines />
              Match by sound
            </button>
            <button
              className="button secondary"
              onClick={() => c.demo(positions.current.a, media.a, true)}
            >
              <SlidersHorizontal />
              Edit selection
            </button>
          </div>
          <div className="mobile-open">
            <button
              className="button secondary"
              onClick={() => document.getElementById('request-picker')?.click()}
            >
              <FileAudio size={16} />
              Open .angle
            </button>
            {canShare && (
              <button className="button secondary" onClick={() => c.navigate('join')}>
                <Link2 size={16} />
                Join room
              </button>
            )}
          </div>
          <div className="drop-tip">
            <Upload size={17} />
            <span>Drop a video here to start with your own footage.</span>
          </div>
        </section>
      </div>
      {drag && (
        <div className="drop-mask">
          <Upload />
          Drop a video or .angle file
        </div>
      )}
    </section>
  )
}
