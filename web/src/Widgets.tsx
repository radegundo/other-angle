import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  AudioLines,
  Camera,
  Check,
  ChevronRight,
  CircleHelp,
  Copy,
  FileAudio2,
  Film,
  Link2,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react'
import QRCode from 'qrcode'
import { asset, portable } from './assets'
import { canShare, localHost } from './relay'
import { bytes, fileRange, time, type Hit } from './model'

export function Brand() {
  return (
    <span className="brand">
      <svg width="35" height="32" viewBox="0 0 42 39" aria-hidden="true">
        <path fill="currentColor" d="M1 30 22 1l8 6-21 29zM18 32 33 11l8 6-15 21z" />
      </svg>
      Other Angle
    </span>
  )
}
export function Header({
  home,
  help,
  room,
}: {
  home: () => void
  help: () => void
  room?: () => void
}) {
  return (
    <header className="site-header">
      <button onClick={home} aria-label="Other Angle home">
        <Brand />
      </button>
      <div className="head-tools">
        {room && (
          <button className="resume" onClick={room}>
            <i className="dot" />
            My room
          </button>
        )}
        <button className="help" onClick={help} aria-label="How it works">
          <CircleHelp size={18} />
          <span>How it works</span>
        </button>
      </div>
    </header>
  )
}
export function FileButton({
  children,
  id,
  open,
  multiple = false,
  packet = false,
  kind = 'primary',
}: {
  children: ReactNode
  id: string
  open: (files: File[]) => void
  multiple?: boolean
  packet?: boolean
  kind?: string
}) {
  const picker = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        id={id}
        type="file"
        ref={picker}
        hidden
        multiple={multiple}
        accept={packet ? '.angle,application/octet-stream' : 'video/*,.mp4,.mov,.webm,.m4v'}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length) open(files)
        }}
      />
      <button className={'button ' + kind} onClick={() => picker.current?.click()}>
        {children}
      </button>
    </>
  )
}

export function Court({ play, resuming }: { play: () => void; resuming?: boolean }) {
  return (
    <button className="court" onClick={play}>
      <span aria-hidden="true" className="court-side near">
        <img alt="" width="720" height="526" src={asset('/demo/court_a.webp')} />
        <span className="cam-label">
          <i>A</i>Near sideline
        </span>
      </span>
      <span aria-hidden="true" className="court-side far">
        <img alt="" width="720" height="526" src={asset('/demo/court_b.webp')} />
        <span className="cam-label">
          <i>B</i>Far sideline
        </span>
      </span>
      <span className="divider" />
      <span className="court-bottom">
        <span className="court-cta">
          <span className="go">
            <Play fill="currentColor" size={20} />
          </span>
          <span>
            {resuming ? 'Resume room' : 'Try the demo'}
            <small aria-hidden="true">
              {resuming ? 'Your exchange is still open' : 'One shot, two cameras'}
            </small>
          </span>
        </span>
        <span className="court-time" aria-hidden="true">
          00:05
        </span>
      </span>
    </button>
  )
}
export function Home({
  choose,
  demo,
  join,
  load,
  resume,
}: {
  choose: (file: File) => void
  demo: () => void
  join: () => void
  load: (file: File) => void
  resume?: () => void
}) {
  return (
    <div className="home">
      <div className="intro">
        <h1>
          Find the shot
          <br className="desktop" /> you missed<span className="lime">.</span>
        </h1>
        <p className="lead">
          Pick five seconds from your video. Someone who filmed the same moment can find it by sound.
        </p>
      </div>
      <Court play={resume ?? demo} resuming={!!resume} />
      <div className="home-actions actions">
        {resume ? (
          <button className="button primary" onClick={resume}>
            <RotateCcw />
            Return to my room
            <ChevronRight className="push" />
          </button>
        ) : (
          <FileButton id="source-picker" open={(files) => choose(files[0])}>
            <Video />
            Choose my video
            <ChevronRight className="push" />
          </FileButton>
        )}
        {!resume && canShare && (
          <button className="button secondary" onClick={join}>
            <Link2 />
            Join with a link
            <ChevronRight className="push" />
          </button>
        )}
        {!resume && (
          <FileButton
            id="request-picker"
            kind={canShare ? 'text' : 'secondary'}
            packet
            open={(f) => load(f[0])}
          >
            <FileAudio2 />
            Open an .angle file{!canShare && <ChevronRight className="push" />}
          </FileButton>
        )}
        {!canShare && (
          <p className="hint">
            {portable
              ? 'Offline edition. Use request files to exchange sound matches.'
              : 'Invitations and export need a secure connection. Use HTTPS or localhost.'}
          </p>
        )}
        {resume && <p className="hint">Return to your room to close it or check the transfer.</p>}
      </div>
      <div className="privacy-line">
        <ShieldCheck size={17} />
        Original videos stay on your device.
      </div>
    </div>
  )
}

export function Modal({
  title,
  close,
  children,
  kind = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  kind?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current,
      origin = document.activeElement
    d?.showModal()
    return () => {
      d?.close()
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={'modal ' + kind}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="across">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close dialog" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function Guide({ close }: { close: () => void }) {
  return (
    <Modal title="How it works" close={close} kind="guide">
      <section>
        <SlidersHorizontal />
        <div>
          <h3>Choose a moment</h3>
          <p>
            Pick five seconds with a cheer, a voice or an impact both phones could hear. Quiet sections
            and looping music are harder to place.
          </p>
        </div>
      </section>
      <section>
        <AudioLines />
        <div>
          <h3>Compare by sound</h3>
          <p>
            Check videos here, save a 7,144-byte sound description or start a room. Treat the
            description and invitation as private. Anyone with the link can respond.
          </p>
        </div>
      </section>
      <section>
        <Film />
        <div>
          <h3>Review before sending</h3>
          <p>
            The person sharing sees the silent export first. The server receives it only after approval.
            Either person can delete the room. Saved downloads stay with the recipient.
          </p>
        </div>
      </section>
      <p className="hint">
        Use videos with audio, from 5 seconds to 5 minutes, up to 200 MiB each. Try an H.264 MP4 or
        WebM. Export depends on browser codec support.
      </p>
      <button className="button primary" onClick={close}>
        Got it
      </button>
    </Modal>
  )
}

export function Workspace({
  title,
  back,
  children,
  label,
  heading,
}: {
  title: string
  back: () => void
  children: ReactNode
  label?: string
  heading?: ReactNode
}) {
  return (
    <section className="workspace">
      <div className="work-nav">
        <button onClick={back} className="back">
          <ArrowLeft size={17} />
          {label ?? 'Back'}
        </button>
        {heading}
      </div>
      <h1>{title}</h1>
      <div className="work-grid">{children}</div>
    </section>
  )
}

export function Stamp({ children }: { children: ReactNode }) {
  return (
    <span className="stamp">
      <AudioLines size={16} />
      {children}
    </span>
  )
}

export function Share({ link }: { link: string }) {
  const [qr, setQR] = useState(''),
    [copied, setCopied] = useState(false),
    [manual, setManual] = useState(false)
  const [show, setShow] = useState(false)
  useEffect(() => {
    let live = true
    QRCode.toDataURL(link, {
      width: 360,
      margin: 3,
      errorCorrectionLevel: 'M',
      color: { dark: '#11111cff', light: '#ffffffff' },
    })
      .then((x) => {
        if (live) setQR(x)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [link])
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2400)
    } catch {
      setManual(true)
    }
  }
  return (
    <div className="share">
      <button className="button primary" onClick={copy}>
        {copied ? <Check /> : <Copy />}
        {copied ? 'Link copied' : 'Copy invite link'}
      </button>
      <button className="button secondary" onClick={() => setShow(!show)} aria-expanded={show}>
        <QrCode />
        {show ? 'Hide invitation' : 'Show QR and link'}
      </button>
      {(show || manual) && (
        <div className="invite-box">
          {qr && show && <img className="qr" src={qr} alt="Guest invitation QR code" />}
          <label className="input-label">
            Private guest link
            <input
              aria-label="Private guest link"
              value={link}
              readOnly
              onClick={(e) => e.currentTarget.select()}
            />
          </label>
        </div>
      )}
      {localHost && (
        <p className="hint">
          This local link works on this computer. Use a second browser profile to try it. Phones need a
          shared HTTPS address.
        </p>
      )}
    </div>
  )
}

export function Options({ hits, choose }: { hits: Hit[]; choose: (hit: Hit) => void }) {
  return (
    <div className="choices">
      {hits.map((h, i) => (
        <button onClick={() => choose(h)} key={i}>
          <span className="number">{i + 1}</span>
          <span>
            <b>{h.recording.file.name}</b>
            <small>{fileRange(h.seconds)}</small>
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  )
}

export function MatchInfo({ hit, count }: { hit: Hit; count: number }) {
  return (
    <div className="match-info">
      <div className="item">
        <Camera />
        <div>
          <span className="fine">Other recording</span>
          <strong>{hit.recording.file.name}</strong>
        </div>
      </div>
      <div className="match-wave">
        <div className="across">
          <span>Sound match</span>
          <span>{time(hit.seconds)}</span>
        </div>
        <svg
          viewBox="0 0 300 54"
          preserveAspectRatio="none"
          role="img"
          aria-label={'Sound similarity peaks at ' + time(hit.seconds)}
        >
          {Array.from({ length: 100 }, (_, i) => {
            const a = Math.floor((i * hit.trace.length) / 100),
              b = Math.max(a + 1, Math.floor(((i + 1) * hit.trace.length) / 100))
            const h = 3 + Math.max(0, Math.max(...hit.trace.subarray(a, b))) * 49
            const active = hit.seconds * 50 >= a && hit.seconds * 50 < b
            return (
              <rect
                key={i}
                x={i * 3}
                y={53 - h}
                width={2.2}
                height={h}
                rx={1}
                fill={active ? 'var(--lime)' : 'var(--lavender)'}
              />
            )
          })}
        </svg>
      </div>
      <details>
        <summary>Match details</summary>
        <dl>
          <dt>Recordings checked</dt>
          <dd>{count}</dd>
          <dt>Request size</dt>
          <dd>{bytes(7144)}</dd>
          <dt>Similarity</dt>
          <dd>{hit.score.toFixed(3)}</dd>
          <dt>Time step</dt>
          <dd>20 ms</dd>
        </dl>
        <p className="hint">
          Similarity compares changes in sound. It isn’t a probability. Review the picture before
          sharing.
        </p>
      </details>
    </div>
  )
}
export function Busy({
  message,
  progress,
  cancel,
}: {
  message: string
  progress?: number
  cancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label="Operation in progress"
      className="modal busy"
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
    >
      <div className="pulse" aria-hidden="true">
        {Array.from({ length: 11 }, (_, i) => (
          <i key={i} style={{ animationDelay: -i * 0.11 + 's' }} />
        ))}
      </div>
      <h2 role="status">{message}</h2>
      {progress !== undefined && <progress value={progress} max="1" aria-label="Progress" />}
      <button className="button secondary" onClick={cancel}>
        <Pause size={17} />
        {message.includes('Sending') ? 'Pause transfer' : 'Cancel'}
      </button>
    </dialog>
  )
}

export function AndroidLink({ raw }: { raw: string }) {
  if (!navigator.userAgent.includes('Android')) return null
  return (
    <div>
      <a className="button secondary" href={'otherangle://join#' + encodeURIComponent(raw)}>
        <ArrowUpRight />
        Open in Android app
      </a>
      <p className="hint">Only open this private link in a trusted installation of Other Angle.</p>
    </div>
  )
}
