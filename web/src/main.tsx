import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  AudioLines,
  Ban,
  Check,
  CheckCircle2,
  ChevronRight,
  Download,
  FileVideo2,
  Film,
  Link2,
  Play,
  RefreshCw,
  Search,
  SearchX,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react'
import { Player, Trimmer } from './Player'
import { Home, OpenMedia } from './Home'
import { Busy, FileButton, Guide, Header, MatchInfo, Options, Stamp, Workspace } from './Widgets'
import { Join, PickTargets, Preview, Room } from './Room'
import { useStudio, type Studio } from './useStudio'
import { fileRange, readyToEncode, time } from './model'
import { canShare } from './relay'
import { portable } from './assets'
import './styles.css'

function Source({ studio: c }: { studio: Studio }) {
  const { s } = c
  const source = s.source!
  const editing = s.session?.role === 'owner'
  const original = {
    file: source.file,
    start: s.start,
    name: s.demo ? 'Pad 933' : source.file.name,
    pcm: source.pcm,
  }
  return (
    <Workspace
      title="Select five seconds"
      back={() => (editing ? c.refresh() : c.navigate('home'))}
      label={editing ? 'Room' : 'Home'}
    >
      <div className="viewer-column">
        <Player first={original} silent={false} />
        <Trimmer source={source} start={s.start} change={c.moment} />
      </div>
      <section className="panel actions">
        <div className="item">
          <FileVideo2 />
          <div>
            <span className="fine">{time(source.seconds)} · Local recording</span>
            <strong>{source.file.name}</strong>
          </div>
        </div>
        <h2>{editing ? 'Update the request' : 'Who has the other video?'}</h2>
        <p>
          {editing
            ? 'Your guest will need to check the new moment before sharing.'
            : 'Use a cheer, a rhythm or a few spoken words that both cameras heard.'}
        </p>
        {editing ? (
          <button className="button primary" onClick={c.revise}>
            <Check />
            Update moment
          </button>
        ) : (
          <>
            {canShare && (
              <button className="button primary" onClick={c.create}>
                <Link2 />
                Create invite
                <ChevronRight className="push" />
              </button>
            )}
            {s.demo && (
              <button className="button secondary" onClick={() => c.find('b')}>
                <Play />
                Check demo video
              </button>
            )}
            <FileButton
              id="local-picker"
              kind={canShare ? 'secondary' : 'primary'}
              multiple
              open={(files) => c.find(files)}
            >
              <Search />
              Check videos here
            </FileButton>
            <button className="button text" onClick={c.requestFile}>
              <Download />
              Save .angle request
            </button>
          </>
        )}
        <p className="hint">
          <ShieldCheck size={16} />{' '}
          {canShare
            ? 'Invites share a 7,144-byte sound description for one hour. The original stays here.'
            : 'Only the sound description goes into the request file. Keep it private.'}
        </p>
      </section>
    </Workspace>
  )
}

function Lookup({ studio: c }: { studio: Studio }) {
  return (
    <Workspace title="Find the same moment" back={() => c.navigate('home')} label="Home">
      <div className="notice-art">
        <div className="stamp-icon">
          <AudioLines />
        </div>
        <h2>Sound request ready</h2>
        <p>
          Five seconds of sound changes, stored in 7,144 bytes. Compare with recordings on this device.
        </p>
      </div>
      <section className="panel actions">
        <h2>Choose what to check</h2>
        <PickTargets studio={c} />
        <p className="hint">
          A match opens a private preview. You decide whether to save the silent excerpt.
        </p>
      </section>
    </Workspace>
  )
}

function Practice({ studio: c }: { studio: Studio }) {
  if (!c.s.demo) return null
  return (
    <div className="practice">
      <span>Sample cases</span>
      <div>
        {(
          [
            ['b', 'Clear match'],
            ['repeat', 'Repeated sound'],
            ['miss', 'No overlap'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} aria-pressed={c.s.practiceVideo === id} onClick={() => c.find(id)}>
            <Check aria-hidden="true" size={14} />
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
function Result({ studio: c }: { studio: Studio }) {
  const { s } = c
  const outcome = s.outcome!
  const hit = s.selected
  const guest = s.session?.role === 'guest'
  const back = () => {
    if (hit && outcome.state === 'ambiguous') c.patch({ selected: undefined })
    else c.navigate(guest ? 'room' : s.source ? 'source' : 'search')
  }
  const other = hit && {
    file: hit.recording.file,
    start: hit.seconds,
    name: s.practiceVideo
      ? hit.recording.file.name.replace(/\.mp4$/i, '')
      : s.source
        ? 'Other angle'
        : 'Matched moment',
    pcm: hit.recording.pcm,
  }
  const original = s.source && {
    file: s.source.file,
    start: s.start,
    name: s.demo ? 'Pad 933' : 'Your angle',
    pcm: s.source.pcm,
  }
  const samplePair = s.demo && s.practiceVideo
  const title = hit
    ? original
      ? samplePair
        ? 'Artemis I'
        : 'Compare angles'
      : 'Review the match'
    : outcome.state === 'ambiguous'
      ? 'Which moment is yours?'
      : 'No clear match'
  return (
    <>
      <Workspace
        title={title}
        back={back}
        label={
          hit && outcome.state === 'ambiguous'
            ? 'Both matches'
            : guest
              ? 'Room'
              : s.source
                ? 'Your video'
                : 'Search'
        }
        heading={
          hit && (
            <Stamp>
              {samplePair
                ? 'Sample · Footage by NASA'
                : s.demo
                  ? 'Camera A · NASA'
                  : s.practiceVideo
                    ? 'Camera B · NASA'
                    : 'Local match'}
            </Stamp>
          )
        }
      >
        {hit && other ? (
          <Player
            first={original ?? other}
            camera={original ? 'A' : 'B'}
            second={original ? other : undefined}
            key={hit.recording.file.name + hit.seconds}
            startAt={s.demo ? (s.replayAt ?? 70 / 30) : s.practiceVideo ? 70 / 30 : 0}
            silent={!original}
          />
        ) : (
          <section className="notice-art">
            <div className="stamp-icon">
              {outcome.state === 'ambiguous' ? <AudioLines /> : <SearchX />}
            </div>
            <h2>{outcome.state === 'ambiguous' ? 'Two similar sounds' : 'Try a different section'}</h2>
            <p>
              {outcome.state === 'ambiguous'
                ? 'Both moments sounded similar. Preview each one and choose for yourself. Nothing was shared.'
                : 'There wasn’t enough shared sound. Choose other videos, or ask for a different moment with a clear voice or cheer.'}
            </p>
          </section>
        )}
        <section className="panel actions">
          {hit ? (
            <>
              <div className="found">
                <CheckCircle2 size={18} />
                {outcome.state === 'ambiguous' ? 'Your selection' : 'Matched'} at {time(hit.seconds)}
              </div>
              <MatchInfo hit={hit} count={outcome.checked} />
              {s.demo && canShare && (
                <button className="button primary" onClick={c.create}>
                  <Link2 />
                  Try with a friend
                  <ArrowRight className="push" />
                </button>
              )}
              <button
                className={'button ' + (s.demo && canShare ? 'secondary' : 'primary')}
                onClick={c.render}
                disabled={!readyToEncode()}
              >
                {guest ? <Send /> : <Film />}
                {guest ? 'Prepare clip for review' : 'Export five seconds'}
                <ChevronRight className="push" />
              </button>
              {!readyToEncode() && (
                <p className="hint">
                  Export needs WebCodecs in a recent browser over HTTPS, localhost or a supported local
                  file.
                </p>
              )}
              {guest && (
                <p className="hint">You’ll see the exact silent file before you approve anything.</p>
              )}
              {outcome.state === 'ambiguous' && <Options hits={outcome.hits} choose={c.choose} />}
            </>
          ) : outcome.state === 'ambiguous' ? (
            <>
              <h2>Preview a match</h2>
              <Options hits={outcome.hits} choose={c.choose} />
            </>
          ) : (
            <>
              <h2>
                Checked {outcome.checked} {outcome.checked === 1 ? 'recording' : 'recordings'}
              </h2>
              <p>No excerpt was selected or sent.</p>
            </>
          )}
          {s.demo ? (
            <button className="button text" onClick={() => c.navigate('source')}>
              <SlidersHorizontal />
              Change demo moment
            </button>
          ) : (
            <FileButton
              id="retry-picker"
              multiple
              kind={hit ? 'text' : 'secondary'}
              open={(files) => c.find(files)}
            >
              <RefreshCw />
              Check other videos
            </FileButton>
          )}
          {guest && (
            <button className="button text" onClick={c.decline}>
              <Ban />
              Decline request
            </button>
          )}
          {outcome.skipped.length > 0 && (
            <details>
              <summary>{outcome.skipped.length} skipped</summary>
              {outcome.skipped.map((x, i) => (
                <p key={i}>{x}</p>
              ))}
            </details>
          )}
          {hit && <p className="hint mono">In / Out {fileRange(hit.seconds)}</p>}
          <Practice studio={c} />
        </section>
      </Workspace>
    </>
  )
}

function Content({ studio: c }: { studio: Studio }) {
  const { s } = c
  switch (s.view) {
    case 'source':
      return <Source studio={c} />
    case 'search':
      return <Lookup studio={c} />
    case 'join':
      return <Join studio={c} />
    case 'result':
      return <Result studio={c} />
    case 'room':
      return <Room studio={c} />
    case 'preview':
      return <Preview studio={c} />
    case 'ended':
      return (
        <section className="finished">
          <div className="stamp-icon">
            <ShieldCheck />
          </div>
          <h1>Room closed</h1>
          <p>{s.note}</p>
          <button className="button primary" onClick={() => c.navigate('home')}>
            <Video />
            Back to start
          </button>
        </section>
      )
    default:
      return <Home studio={c} />
  }
}

function App() {
  const c = useStudio()
  const { s } = c
  const [help, setHelp] = useState(false)
  const main = useRef<HTMLElement>(null)
  const firstRender = useRef(true)
  useEffect(() => {
    document.title = 'Other Angle'
    if (firstRender.current) firstRender.current = false
    else main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [s.view, s.selected])
  useEffect(() => {
    if (s.error) document.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' })
  }, [s.error])
  return (
    <div className="shell">
      <Header
        home={() => c.navigate('home')}
        help={() => setHelp(true)}
        room={s.session && s.view !== 'room' ? c.refresh : undefined}
      >
        {s.view === 'home' && !s.session && <OpenMedia studio={c} />}
      </Header>
      <main ref={main} tabIndex={-1}>
        {s.error && (
          <section className="alert" role="alert">
            <span>{s.error}</span>
            <button
              className="icon"
              aria-label="Dismiss error"
              onClick={() => c.patch({ error: undefined })}
            >
              <X />
            </button>
          </section>
        )}
        {s.note && s.view !== 'ended' && (
          <section className="alert info" role="status">
            <span>{s.note}</span>
            <button
              className="icon"
              aria-label="Dismiss message"
              onClick={() => c.patch({ note: undefined })}
            >
              <X />
            </button>
          </section>
        )}
        <Content studio={c} />
      </main>
      <footer>
        <span>
          <ShieldCheck size={14} />
          {portable
            ? 'Offline · Original videos stay on this device'
            : 'Original videos stay on this device'}
        </span>
        <button onClick={() => setHelp(true)}>Privacy &amp; limits</button>
      </footer>
      {help && <Guide close={() => setHelp(false)} />}
      {c.busy && <Busy {...c.busy} cancel={c.cancel} />}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

if (import.meta.env.PROD && !portable && 'serviceWorker' in navigator && window.isSecureContext) {
  // Installation is optional. Local matching also works from the single-file build.
  void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
}
