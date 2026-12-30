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
  Film,
  Pause,
  QrCode,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import QRCode from 'qrcode'
import { localHost } from './relay'
import { bytes, fileRange, time, type Hit } from './model'

export function Brand() {
  return (
    <span className="brand">
      <svg width="27" height="23" viewBox="0 0 46 39" aria-hidden="true">
        <path d="M3 4h32v24H3z" fill="none" stroke="#f5f5f6" strokeWidth="2.6" />
        <path d="M11 11h32v24H11z" fill="var(--bar)" />
        <path d="M11 11h32v24H11zm3.5 3.5v17h25v-17z" fill="var(--selection)" fillRule="evenodd" />
      </svg>
      Other Angle
    </span>
  )
}
export function Header({
  home,
  help,
  room,
  children,
}: {
  home: () => void
  help: () => void
  room?: () => void
  children?: ReactNode
}) {
  return (
    <header className="site-header">
      <button onClick={home} aria-label="Other Angle home">
        <Brand />
      </button>
      {children}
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
      <p className="hint">
        The Artemis I sample uses two NASA cameras with a shared launch soundtrack. Your videos are
        searched on this device.
      </p>
      <div className="keys">
        <h3>Playback shortcuts</h3>
        <dl>
          <dt>Play or pause</dt>
          <dd>Space</dd>
          <dt>Step one frame</dt>
          <dd>← / →</dd>
          <dt>Camera A, B or split</dt>
          <dd>1 / 2 / 3</dd>
          <dt>Sound · Full screen</dt>
          <dd>M · F</dd>
        </dl>
      </div>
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
        <h1>{title}</h1>
        {heading}
      </div>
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
          This local link works on this computer. Open it in a new tab to reply. Phones need a shared
          HTTPS address.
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
                fill={active ? 'var(--selection)' : 'var(--audio)'}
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
      <h2 role="status">{message}</h2>
      {progress === undefined && <progress aria-label="Working" />}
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
