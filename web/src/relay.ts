import { MAX_APPROVED, PACKET_BYTES, type Bytes, type Tick } from './model'
import { portable } from './assets'

export type Identity = { id: string; token: string; role: 'owner' | 'guest' }
export type Session = Identity & {
  invite?: string
  start: number
  expires: string
  demo?: boolean
  revision: number
}
export type RoomStatus = {
  id: string
  role: Identity['role']
  state: 'waiting' | 'declined' | 'uploading' | 'ready'
  revision: number
  expires_at: string
  upload_id: string | null
  offset: number
  size: number
  mime: 'video/webm' | 'video/mp4' | null
  sha256: string | null
  delivery_id: string | null
  start_ms: number | null
  duration_ms: number | null
}
export type Approved = {
  id: string
  blob: Blob
  key: string
  hash: string
  start: number
  revision: number
  expires: string
}
export class RelayError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
const HEX = /^[0-9a-f]{32}$/
const TOKEN = /^[a-zA-Z0-9_-]{43}$/
export const CHUNK = 128 * 1024
export const canShare = !portable && window.isSecureContext && !!window.crypto?.subtle
export const localHost = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
export function nonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}
export function invite(id: string, token: string) {
  return location.origin + '/#join=' + id + '.' + token
}
export function parseInvite(raw: string): Identity {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    throw Error('Paste the complete invitation link.')
  }
  const m = /^#join=([a-f0-9]{32})\.([a-zA-Z0-9_-]{43})$/.exec(u.hash)
  if (
    !m ||
    u.username ||
    u.password ||
    u.search ||
    u.pathname !== '/' ||
    !['https:', 'http:'].includes(u.protocol)
  )
    throw Error('That link is incomplete. Ask for the full invitation.')
  if (u.origin !== location.origin)
    throw Error('This link belongs to another server. Open the full link directly in your browser.')
  return { id: m[1], token: m[2], role: 'guest' }
}
export function takeInvite() {
  if (!location.hash) return ''
  const raw = location.href
  history.replaceState(null, '', location.pathname)
  return raw
}
function validateIdentity(identity: Identity) {
  if (!HEX.test(identity.id) || !TOKEN.test(identity.token))
    throw Error('This invitation is incomplete.')
}
function encode(packet: Bytes) {
  return btoa(String.fromCharCode(...packet))
}
async function send(path: string, signal: AbortSignal, identity?: Identity, init: RequestInit = {}) {
  if (!canShare) throw Error('Open the hosted app over HTTPS or localhost to use invitations.')
  const headers = new Headers(init.headers)
  if (identity) {
    validateIdentity(identity)
    headers.set('Authorization', 'Bearer ' + identity.token)
  }
  let response: Response
  const url = '/api/rooms' + (identity ? '/' + identity.id : '') + path
  try {
    response = await fetch(url, {
      ...init,
      headers,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    })
  } catch {
    signal.throwIfAborted()
    throw new RelayError(0, 'The connection was interrupted. Check your network and try again.')
  }
  if (response.ok) return response
  const reason = await response.json().catch(() => ({}))
  const fallback: Record<number, string> = {
    403: 'This action belongs to the other person.',
    404: 'This invitation has closed or expired.',
    409: 'The room changed. Refresh and try again.',
    410: 'This invitation expired.',
    413: 'The clip exceeds the upload limit.',
    429: 'The server is busy. Try again shortly.',
  }
  const msg =
    typeof reason.detail === 'string' && reason.detail.length < 180
      ? reason.detail
      : fallback[response.status]
  throw new RelayError(response.status, msg || 'The request could not be completed. Try again.')
}
function json(body: unknown, key?: string, method = 'POST'): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
    body: JSON.stringify(body),
  }
}
function check(data: RoomStatus, role: Identity['role'], id?: string) {
  if (
    !HEX.test(data.id) ||
    (id && data.id !== id) ||
    data.role !== role ||
    !['waiting', 'declined', 'uploading', 'ready'].includes(data.state) ||
    !Number.isInteger(data.revision) ||
    data.revision < 1 ||
    !Number.isFinite(Date.parse(data.expires_at)) ||
    !Number.isInteger(data.offset) ||
    !Number.isInteger(data.size) ||
    data.offset < 0 ||
    data.offset > data.size ||
    data.size > MAX_APPROVED
  )
    throw Error('The room returned invalid details.')
  if (
    (data.state === 'uploading' || data.state === 'ready') &&
    (!HEX.test(data.upload_id ?? '') ||
      !data.size ||
      !['video/mp4', 'video/webm'].includes(data.mime ?? '') ||
      data.duration_ms !== 5000 ||
      !/^[a-f0-9]{64}$/.test(data.sha256 ?? ''))
  )
    throw Error('The transfer details are invalid.')
  if (data.state === 'ready' && (!HEX.test(data.delivery_id ?? '') || data.offset !== data.size))
    throw Error('The delivery is incomplete.')
  return data
}
async function statusResponse(resp: Response, identity: Identity) {
  return check(await resp.json(), identity.role, identity.id)
}
export async function createRoom(
  packet: Bytes,
  start: number,
  key: string,
  demo: boolean,
  signal: AbortSignal,
) {
  const res = await send('', signal, undefined, json({ packet: encode(packet), ttl_minutes: 60 }, key))
  const { owner_token, guest_token, ...data } = await res.json()
  const status = check(data, 'owner')
  const session: Session = {
    id: status.id,
    role: 'owner',
    token: owner_token,
    invite: invite(status.id, guest_token),
    start,
    demo,
    expires: status.expires_at,
    revision: status.revision,
  }
  validateIdentity(session)
  if (!TOKEN.test(guest_token)) throw Error('The server did not issue an invitation.')
  return { session, status }
}
export const refresh = async (identity: Identity, s: AbortSignal) =>
  statusResponse(await send('', s, identity), identity)
export const revoke = async (identity: Identity, s: AbortSignal) =>
  send('', s, identity, { method: 'DELETE' })
export const decline = async (identity: Identity, revision: number, s: AbortSignal) =>
  statusResponse(await send('/decline', s, identity, json({ revision })), identity)
export async function replace(session: Session, packet: Bytes, signal: AbortSignal) {
  return statusResponse(
    await send(
      '/request',
      signal,
      session,
      json({ packet: encode(packet), revision: session.revision }, undefined, 'PUT'),
    ),
    session,
  )
}
export async function readPacket(identity: Identity, signal: AbortSignal) {
  const res = await send('/request', signal, identity)
  const etag = /^"([1-9]\d*)"$/.exec(res.headers.get('etag') || '')
  const payload = await res.blob()
  if (payload.size !== PACKET_BYTES || !etag)
    throw Error('The invitation did not contain a complete sound request.')
  return { payload, revision: Number(etag[1]) }
}
export async function checksum(blob: Blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')
}
export async function download(session: Session, room: RoomStatus, signal: AbortSignal) {
  const res = await send('/delivery', signal, session)
  if (
    !room.mime ||
    room.state !== 'ready' ||
    Number(res.headers.get('Content-Length')) !== room.size ||
    res.headers.get('Content-Type') !== room.mime
  )
    throw Error('The received excerpt is incomplete. Try again.')
  const blob = await res.blob()
  if (blob.size !== room.size || (await checksum(blob)) !== room.sha256)
    throw Error('The downloaded file did not match the approved clip. Try again.')
  return blob
}
export async function discard(session: Session, id: string, signal: AbortSignal) {
  if (!HEX.test(id)) throw Error('Unknown transfer.')
  await send('/uploads/' + id, signal, session, { method: 'DELETE' })
}
export async function upload(
  session: Session,
  p: Approved,
  signal: AbortSignal,
  tick: Tick,
  pauseAfterFirst = false,
) {
  if (p.id !== session.id || p.revision !== session.revision || (await checksum(p.blob)) !== p.hash)
    throw Error('Choose and approve this clip again.')
  const body = {
    revision: p.revision,
    start_ms: Math.round(p.start * 1000),
    duration_ms: 5000,
    mime: p.blob.type,
    size: p.blob.size,
    sha256: p.hash,
  }
  const first = await statusResponse(
    await send('/uploads', signal, session, json(body, p.key)),
    session,
  )
  if (first.sha256 !== p.hash || first.size !== p.blob.size || first.revision !== p.revision)
    throw Error('The server is holding a different approval.')
  if (first.state === 'ready') return first
  if (!first.upload_id) throw Error('No transfer was created.')
  const route = '/uploads/' + first.upload_id
  function readOffset(response: Response) {
    const value = response.headers.get('Upload-Offset')
    const n = Number(value)
    if (!value || !Number.isInteger(n) || n < 0 || n > p.blob.size)
      throw Error('The server returned an invalid transfer offset.')
    return n
  }
  async function offset() {
    const res = await send(route, signal, session, { method: 'HEAD' })
    if (Number(res.headers.get('Upload-Length')) !== p.blob.size)
      throw Error('The approved length changed.')
    return readOffset(res)
  }
  let sent = await offset(),
    reconciled = 0
  while (sent < p.blob.size) {
    signal.throwIfAborted()
    tick('Sending approved clip', sent / p.blob.size)
    const body = p.blob.slice(sent, sent + CHUNK)
    try {
      const res = await send(route, signal, session, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/offset+octet-stream', 'Upload-Offset': String(sent) },
        body,
      })
      const next = readOffset(res)
      if (next !== sent + body.size) throw new RelayError(409, 'Transfer offset changed.')
      sent = next
      // An opt-in rehearsal stops only after a real acknowledgement. Resume still calls HEAD.
      if (pauseAfterFirst && sent === CHUNK && sent < p.blob.size) return { ...first, offset: sent }
    } catch (error) {
      if (!(error instanceof RelayError) || error.status !== 409 || reconciled++ >= 3) throw error
      sent = await offset()
    }
  }
  tick('Verifying delivery', 1)
  const done = await statusResponse(
    await send(route + '/complete', signal, session, { method: 'POST' }),
    session,
  )
  if (done.state !== 'ready' || done.sha256 !== p.hash)
    throw Error('The delivery is still being verified.')
  return done
}
