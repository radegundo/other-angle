import { useState } from 'react'
import {
  Ban,
  ChevronRight,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileVideo2,
  Film,
  Hourglass,
  Link2,
  LockKeyhole,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Modal, Workspace, Share, FileButton, Stamp, AndroidLink } from './Widgets'
import { bytes, saveFile, time } from './model'
import { Player } from './Player'
import { canShare, CHUNK, parseInvite } from './relay'
import type { Studio } from './useStudio'

export function Join({ studio: c }: { studio: Studio }) {
  const [value, setValue] = useState(c.s.invitation || '')
  let valid = false
  try {
    parseInvite(value)
    valid = true
  } catch {
    /* Submit gives a specific error. */
  }
  return (
    <Workspace title="Join a request" back={() => c.navigate('home')}>
      <section className="notice-art">
        <div className="stamp-icon">
          <Link2 />
        </div>
        <h2>Someone wants a second view.</h2>
        <p>
          Open the request to compare sound on this device. You choose the recordings, then decide
          whether to share a five-second clip.
        </p>
      </section>
      <form
        className="actions panel"
        onSubmit={(e) => {
          e.preventDefault()
          void c.join(value)
        }}
      >
        <label className="input-label">
          Private invitation
          <input
            type="password"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={value}
            placeholder="Paste the full guest link"
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {valid && (
          <p className="hint">
            <LockKeyhole size={15} />
            Connect to <b>{location.host}</b> only if you trust this server.
          </p>
        )}
        <button className="button primary" disabled={!value || !canShare}>
          <Download />
          Open request
          <ChevronRight className="push" />
        </button>
        {valid && <AndroidLink raw={value} />}
        {!canShare && (
          <p role="alert" className="hint">
            A shared HTTPS address or localhost is required for invitations.
          </p>
        )}
        <p className="hint">No file is uploaded when you open this link.</p>
      </form>
    </Workspace>
  )
}

export function SaveClip({ clip }: { clip: Blob }) {
  return (
    <button
      className="button primary"
      onClick={() => saveFile(clip, 'other-angle.' + (clip.type === 'video/mp4' ? 'mp4' : 'webm'))}
    >
      <Download />
      Save five seconds<span className="push mono">{bytes(clip.size)}</span>
    </button>
  )
}

export function PickTargets({ studio: c, practice = true }: { studio: Studio; practice?: boolean }) {
  return (
    <>
      <FileButton id="candidate-picker" multiple open={(files) => c.find(files)}>
        <Search />
        Check my videos
        <ChevronRight className="push" />
      </FileButton>
      {practice && (
        <button className="button secondary" onClick={() => c.find('b')}>
          <Play />
          Check demo video
        </button>
      )}
      <p className="hint">
        Choose up to eight videos with audio. Each can be 5 seconds to 5 minutes long and up to 200 MiB.
      </p>
    </>
  )
}

function RoomContent({ studio: c }: { studio: Studio }) {
  const { s } = c
  const session = s.session!
  const owner = session.role === 'owner'
  const room = s.room
  if (!room)
    return (
      <>
        <div className="notice-art">
          <div className="stamp-icon">
            <RefreshCw />
          </div>
          <h2>Reopen your room</h2>
          <p>Your room key is saved in this tab. Reconnect to check its status.</p>
        </div>
        <section className="panel actions">
          <button className="button primary" onClick={c.refresh}>
            <RefreshCw />
            Retry connection
          </button>
          <button
            className="button secondary"
            onClick={() =>
              c.end('Removed the key from this tab. The room remains on the server until it expires.')
            }
          >
            <X />
            Forget this tab’s key
          </button>
        </section>
      </>
    )
  const ready = room.state === 'ready'
  const declined = room.state === 'declined'
  const waiting = room.state === 'waiting'
  const sending = room.state === 'uploading' || !!s.pending
  const original = s.source
    ? {
        file: s.source.file,
        start: session.start,
        name: session.demo ? 'Pad 933' : 'Your recording',
        pcm: s.source.pcm,
      }
    : null
  // Room metadata identifies the request, never which file a guest chose.
  const other = s.delivered ? { file: s.delivered, start: 0, name: 'Shared clip' } : null
  const expiredAt = new Date(session.expires).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
  const msg = declined
    ? 'The request was declined'
    : ready
      ? owner
        ? 'Your second angle is ready'
        : 'Clip delivered'
      : sending
        ? owner
          ? 'Receiving the clip'
          : 'Transfer paused'
        : owner
          ? 'Waiting for the other camera'
          : 'Find this moment'
  const tip = declined
    ? owner
      ? 'Pick a different moment to try again using the same invitation.'
      : 'You shared no video. The requester can choose a different moment.'
    : ready
      ? owner
        ? 'The other person approved a silent five-second excerpt. Verify it here before you save it.'
        : 'The requester can now save the approved excerpt. You can withdraw access below.'
      : sending
        ? owner
          ? 'The sender approved the export. We’ll show it once the file has been verified.'
          : 'Resume at the last confirmed byte, or discard the unfinished upload.'
        : owner
          ? 'Only a sound description was sent. Share your guest link with one person who also filmed it.'
          : 'Choose the videos to compare on this device. No video leaves your device until you approve the exact clip.'
  const StatusIcon = declined
    ? Ban
    : ready
      ? ClipboardCheck
      : sending
        ? owner
          ? Download
          : Pause
        : owner
          ? Hourglass
          : Film
  return (
    <>
      <div className="viewer-column">
        {owner && original ? (
          <Player
            first={original}
            second={other ?? undefined}
            startAt={session.demo ? 70 / 30 : 0}
            silent={false}
            key={'owner-' + (room.delivery_id ?? 'wait') + '-' + !!other}
          />
        ) : owner && other ? (
          <Player first={other} camera="B" auto />
        ) : s.pending ? (
          <Player camera="B" first={{ file: s.pending.blob, start: 0, name: 'Approved excerpt' }} />
        ) : (
          <div className="notice-art">
            <div className="stamp-icon">
              <StatusIcon />
            </div>
            <h2>{msg}</h2>
            <p>{tip}</p>
            {sending && room.size > 0 && (
              <progress value={room.offset} max={room.size} aria-label="Confirmed bytes" />
            )}
          </div>
        )}
        {owner && original && (
          <p className="caption-line">
            {s.source?.file.name} · start {time(session.start)}
          </p>
        )}
        {owner && other && (
          <p className="verified">
            <ShieldCheck size={17} />
            Download matched the approved SHA-256.
          </p>
        )}
      </div>
      <section className="panel actions">
        <div className="across">
          <Stamp>
            {owner ? 'Requester' : 'Guest'} · v{room.revision}
          </Stamp>
          <button className="icon" aria-label="Refresh room" onClick={c.refresh}>
            <RefreshCw />
          </button>
        </div>
        {(owner && (original || other)) || s.pending ? (
          <>
            <h2>{owner && other && original ? 'Both angles are synced' : msg}</h2>
            <p>{owner && other && original ? 'Switch views without losing your place.' : tip}</p>
          </>
        ) : null}
        <p className="expiry">
          Expires at {expiredAt} ·{' '}
          {ready || sending ? bytes(room.size || s.pending?.blob.size || 0) : '7,144-byte request'}
        </p>
        {owner && waiting && session.invite && (
          <>
            {session.demo && (
              <button
                className="button secondary"
                onClick={() => window.open(session.invite, '_blank', 'noopener,noreferrer')}
              >
                <ExternalLink />
                Open demo in guest tab
              </button>
            )}
            <Share link={session.invite} />
          </>
        )}
        {owner &&
          ready &&
          (!other ? (
            <button className="button primary" onClick={c.download}>
              <Download />
              Verify and open clip
            </button>
          ) : (
            <SaveClip clip={other.file} />
          ))}
        {owner && !original && (
          <FileButton id="reconnect-picker" kind="secondary" open={(files) => c.reconnect(files[0])}>
            <FileVideo2 />
            Reconnect original video
          </FileButton>
        )}
        {owner && original && (declined || waiting) && (
          <button className="button secondary" onClick={() => c.navigate('source')}>
            <SlidersHorizontal />
            Change moment
          </button>
        )}
        {owner && sending && room.size > 0 && original && (
          <progress value={room.offset} max={room.size} aria-label="Confirmed bytes" />
        )}
        {!owner && waiting && !s.pending && (
          <>
            <PickTargets studio={c} />
            <button className="button text" onClick={c.decline}>
              <Ban />
              Decline request
            </button>
          </>
        )}
        {!owner && sending && !ready && (
          <>
            {s.pending && room.size > 0 && (
              <div className="transfer-bytes">
                <progress value={room.offset} max={room.size} aria-label="Confirmed bytes" />
                <span>
                  {bytes(room.offset)} of {bytes(room.size)} confirmed
                </span>
              </div>
            )}
            {s.pending ? (
              <button className="button primary" onClick={() => c.approve()}>
                <Upload />
                Resume transfer
              </button>
            ) : (
              <p className="hint">
                Resume on the tab that approved the clip. This tab has no saved export.
              </p>
            )}
            <button className="button secondary" onClick={c.discard}>
              <Trash2 />
              Discard transfer
            </button>
          </>
        )}
        {ready && (
          <details>
            <summary>Delivery receipt</summary>
            <dl>
              <dt>Length</dt>
              <dd>5.00 s</dd>
              <dt>Approved start</dt>
              <dd>{time((room.start_ms ?? 0) / 1000)}</dd>
              <dt>File type</dt>
              <dd>{room.mime}</dd>
              <dt>File size</dt>
              <dd>{bytes(room.size)}</dd>
            </dl>
            <small>Delivery ID</small>
            <code>{room.delivery_id}</code>
            <small>SHA-256</small>
            <code>{room.sha256}</code>
          </details>
        )}
        {s.offline && (
          <p role="alert" className="hint">
            Connection interrupted. Checking again automatically.
          </p>
        )}
      </section>
    </>
  )
}

export function Room({ studio: c }: { studio: Studio }) {
  const [remove, setRemove] = useState(false)
  const { s } = c
  const guest = s.session?.role === 'guest'
  const label = guest && s.room?.state === 'ready' ? 'Withdraw clip' : 'Close room'
  return (
    <>
      <Workspace
        title={guest ? 'Respond to a request' : 'Your private room'}
        back={() => c.navigate('home')}
        label="Home"
        heading={
          <button className="danger action" onClick={() => setRemove(true)}>
            <Trash2 size={16} />
            {label}
          </button>
        }
      >
        <RoomContent studio={c} />
      </Workspace>
      {remove && (
        <Modal title={label + '?'} close={() => setRemove(false)}>
          <p>
            Both people will lose access. The server will delete the sound request and any uploaded
            clip. Previously saved files cannot be recalled.
          </p>
          <div className="actions">
            <button
              className="button destructive"
              onClick={() => {
                setRemove(false)
                void c.close()
              }}
            >
              <Trash2 />
              Delete for both people
            </button>
            <button className="button secondary" onClick={() => setRemove(false)}>
              Keep room
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

export function Preview({ studio: c }: { studio: Studio }) {
  const [ready, setReady] = useState(false)
  const [pause, setPause] = useState(false)
  const blob = c.s.preview!
  const inRoom = c.s.session?.role === 'guest'
  return (
    <Workspace title="Review the exact clip" back={() => c.navigate('result')}>
      <Player
        camera="B"
        first={{ file: blob, start: 0, name: 'Silent export' }}
        startAt={c.s.practiceVideo || c.s.demo ? 70 / 30 : 0}
        onReady={() => setReady(true)}
      />
      <section className="panel actions">
        <Stamp>5.00 seconds · {bytes(blob.size)}</Stamp>
        <h2>{inRoom ? 'Send only this excerpt?' : 'Keep these five seconds?'}</h2>
        <p>
          The new {blob.type === 'video/mp4' ? 'MP4' : 'WebM'} contains the frames you see here. Audio
          and original file details were left out.
        </p>
        {inRoom ? (
          <>
            <p className="hint">
              Approval sends the clip, its start time and verification details. A temporary copy here
              lets you resume. The requester can save a copy.
            </p>
            {c.s.practiceVideo && blob.size > CHUNK && (
              <label className="practice-pause">
                <input type="checkbox" checked={pause} onChange={(e) => setPause(e.target.checked)} />
                <span>
                  Pause after 128 KiB<small>Practice resuming the demo transfer.</small>
                </span>
              </label>
            )}
            <button className="button primary" disabled={!ready} onClick={() => c.approve(pause)}>
              <Send />
              Approve and send
            </button>
          </>
        ) : (
          <SaveClip clip={blob} />
        )}
        <button
          className="button secondary"
          onClick={() => {
            c.patch({ preview: undefined })
            c.navigate('result')
          }}
        >
          <X />
          Discard preview
        </button>
      </section>
    </Workspace>
  )
}
