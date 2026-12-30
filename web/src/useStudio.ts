import { useCallback, useEffect, useRef, useState } from 'react'
import { example } from './assets'
import { recording, makePacket, search, validatePacket } from './matcher'
import { excerpt } from './export'
import { saveFile, type Bytes, type Hit, type Outcome, type Recording, type Tick } from './model'
import * as net from './relay'
import * as storage from './recovery'

type Route = 'home' | 'source' | 'search' | 'result' | 'preview' | 'join' | 'room' | 'ended'
type Demo = 'b' | 'repeat' | 'miss'
type State = {
  view: Route
  source?: Recording
  start: number
  replayAt?: number
  packet?: Bytes
  demo?: boolean
  practiceVideo?: Demo
  outcome?: Outcome
  selected?: Hit
  preview?: Blob
  pending?: net.Approved
  delivered?: Blob
  invitation?: string
  session?: net.Session
  room?: net.RoomStatus
  note?: string
  error?: string
  offline?: boolean
}
type Working = { message: string; progress?: number }
type Work = (signal: AbortSignal, tick: Tick) => Promise<void>

const initialInvite = net.takeInvite()
const fresh: State = { view: 'home', start: 0 }
function initial(): State {
  if (initialInvite) return { ...fresh, view: 'join', invitation: initialInvite }
  const session = net.canShare ? storage.restore() : null
  return session ? { ...fresh, view: 'room', session, start: session.start, demo: session.demo } : fresh
}
function message(error: unknown) {
  return error instanceof Error ? error.message : 'Could not finish. Please try again.'
}
function expired(e: unknown) {
  return e instanceof net.RelayError && (e.status === 404 || e.status === 410)
}
function same(a: Bytes, b: Bytes) {
  return a.length === b.length && a.every((x, i) => x === b[i])
}
const clearResult: Partial<State> = {
  outcome: undefined,
  selected: undefined,
  preview: undefined,
  practiceVideo: undefined,
  delivered: undefined,
}

export function useStudio() {
  const [s, set] = useState<State>(initial)
  const [busy, working] = useState<Working>()
  const operation = useRef<AbortController | null>(null)
  const createKey = useRef('')
  const patch = useCallback((part: Partial<State>) => set((prev) => ({ ...prev, ...part })), [])
  const last = useRef(s)
  last.current = s

  const end = useCallback((text: string) => {
    const session = last.current.session
    if (session) void storage.forget(session.id)
    storage.remember(null)
    createKey.current = ''
    set({ ...fresh, view: 'ended', note: text })
  }, [])

  const run = useCallback(
    async (label: string, work: Work) => {
      if (operation.current) return
      const controller = new AbortController()
      operation.current = controller
      const { signal } = controller
      const tick: Tick = (message, progress) => {
        if (!signal.aborted) working({ message, progress })
      }
      patch({ error: undefined, note: undefined })
      tick(label)
      try {
        await work(signal, tick)
      } catch (error) {
        if (signal.aborted) return
        if (last.current.session && expired(error))
          end('This room was closed or expired. No further transfers are possible.')
        else patch({ error: message(error) })
      } finally {
        if (operation.current === controller) {
          operation.current = null
          working(undefined)
        }
      }
    },
    [patch, end],
  )
  function cancel() {
    operation.current?.abort()
    patch({
      note: busy?.message.includes('Sending')
        ? 'Transfer paused. Resume will check which bytes arrived.'
        : 'Operation cancelled.',
    })
  }
  function navigate(view: Route) {
    if (operation.current) return
    if (view === 'home' && !s.session) {
      createKey.current = ''
      set(fresh)
      return
    }
    patch({ view, error: undefined, note: undefined })
  }
  function saveSession(session: net.Session) {
    if (!storage.remember(session))
      patch({ note: 'Tab recovery is unavailable. Keep this page open until you finish.' })
  }
  function source(file: File) {
    return run('Reading your recording', async (signal) => {
      const recordingA = await recording(file, signal)
      signal.throwIfAborted()
      createKey.current = net.nonce()
      set({ ...fresh, view: 'source', source: recordingA })
    })
  }
  function moment(start: number) {
    createKey.current = net.nonce()
    patch({ start, packet: undefined, ...clearResult, error: undefined, note: undefined })
  }
  async function getPacket(signal: AbortSignal) {
    if (s.packet) return s.packet
    if (!s.source) throw Error('Choose a reference video first.')
    const packet = await makePacket(s.source, s.start, signal)
    signal.throwIfAborted()
    patch({ packet })
    return packet
  }
  function requestFile() {
    return run('Preparing sound request', async (signal) => {
      const packet = await getPacket(signal)
      saveFile(new Blob([packet], { type: 'application/octet-stream' }), 'moment.angle')
      patch({ note: 'Request saved. Send this file only to the person whose video you want to check.' })
    })
  }
  function loadRequest(file: File) {
    return run('Opening sound request', async (signal) => {
      const packet = await validatePacket(file, signal)
      signal.throwIfAborted()
      set({ ...fresh, view: 'search', packet })
    })
  }
  function find(files: File[] | Demo) {
    return run('Preparing sound search', async (signal, tick) => {
      const packet = await getPacket(signal)
      const choices = typeof files === 'string' ? [await example(files)] : files
      const outcome = await search(choices, packet, signal, tick)
      signal.throwIfAborted()
      patch({
        ...clearResult,
        view: 'result',
        practiceVideo: typeof files === 'string' ? files : undefined,
        outcome,
        selected: outcome.state === 'found' ? outcome.hits[0] : undefined,
      })
    })
  }
  function demo(replayAt: number, loaded?: Recording, edit = false) {
    if (s.session) return navigate('room')
    return run('Opening the sample clips', async (signal, tick) => {
      const original = loaded ?? (await recording(await example('a'), signal))
      signal.throwIfAborted()
      if (edit) {
        createKey.current = net.nonce()
        set({ ...fresh, source: original, demo: true, view: 'source' })
        return
      }
      const packet = await makePacket(original, 0, signal)
      const outcome = await search([await example('b')], packet, signal, tick)
      signal.throwIfAborted()
      createKey.current = net.nonce()
      set({
        ...fresh,
        source: original,
        replayAt,
        practiceVideo: 'b',
        packet,
        demo: true,
        view: 'result',
        outcome,
        selected: outcome.state === 'found' ? outcome.hits[0] : undefined,
      })
    })
  }
  function choose(hit: Hit) {
    patch({ selected: hit, preview: undefined, error: undefined })
  }
  function render() {
    const hit = s.selected
    if (!hit) return
    return run('Preparing a silent excerpt', async (signal, tick) => {
      const preview = await excerpt(hit.recording.file, hit.seconds, signal, tick)
      signal.throwIfAborted()
      patch({ view: 'preview', preview })
    })
  }

  function create() {
    return run('Creating a private invitation', async (signal) => {
      const packet = await getPacket(signal)
      if (!createKey.current) createKey.current = net.nonce()
      const { session, status } = await net.createRoom(
        packet,
        s.start,
        createKey.current,
        !!s.demo,
        signal,
      )
      signal.throwIfAborted()
      saveSession(session)
      patch({ ...clearResult, view: 'room', session, room: status, packet })
    })
  }

  async function sync(identity: net.Identity, signal: AbortSignal, opening = false) {
    const status = await net.refresh(identity, signal)
    const previous = last.current
    const stored = opening ? undefined : previous.session
    const session: net.Session = {
      ...identity,
      start: stored?.start ?? 0,
      expires: status.expires_at,
      revision: status.revision,
    }
    const packetPart = await net.readPacket(identity, signal)
    if (packetPart.revision !== status.revision)
      throw Error('The requested moment just changed. Refresh to see the new one.')
    const packet = await validatePacket(packetPart.payload, signal)
    let original = stored ? previous.source : undefined
    const changed = !!stored && stored.revision !== status.revision
    if (changed) original = undefined
    if (!original && session.demo && session.role === 'owner') {
      const d = await recording(await example('a'), signal)
      if (same(await makePacket(d, session.start, signal), packet)) original = d
    }
    let pending: net.Approved | undefined
    if (identity.role === 'guest') {
      const item = previous.pending ?? (await storage.pending(identity.id))
      if (
        item &&
        item.id === identity.id &&
        item.revision === status.revision &&
        status.state !== 'ready' &&
        status.state !== 'declined'
      ) {
        pending = item
      } else if (item) {
        await storage.forget(identity.id)
      }
    }
    signal.throwIfAborted()
    saveSession(session)
    const delivered =
      stored?.id === session.id && previous.room?.delivery_id === status.delivery_id
        ? previous.delivered
        : undefined
    patch({
      ...clearResult,
      view: 'room',
      session,
      room: status,
      packet,
      source: original,
      start: session.start,
      demo: session.demo,
      pending,
      delivered,
      offline: false,
      invitation: undefined,
      note: changed ? 'The requested moment changed. Check the new request.' : undefined,
    })
  }
  function join(value: string) {
    return run('Opening the invitation', async (signal) => sync(net.parseInvite(value), signal, true))
  }
  const refresh = () => {
    if (s.session) return run('Checking the room', (signal) => sync(s.session!, signal))
  }
  function revise() {
    if (!s.session) return
    const current = s.session
    return run('Updating the moment', async (signal) => {
      const packet = await getPacket(signal)
      const room = await net.replace(current, packet, signal)
      const session = { ...current, start: s.start, revision: room.revision }
      signal.throwIfAborted()
      saveSession(session)
      patch({
        ...clearResult,
        room,
        session,
        packet,
        view: 'room',
        note: 'Updated. The same link now opens the new moment.',
      })
    })
  }
  function reconnect(file: File) {
    return run('Checking the original recording', async (signal) => {
      const original = await recording(file, signal)
      if (
        !s.session ||
        !s.packet ||
        s.session.start + 5 > original.seconds ||
        !same(s.packet, await makePacket(original, s.session.start, signal))
      ) {
        throw Error(
          'This recording does not reproduce the original request. Choose the same file you used to start the room.',
        )
      }
      signal.throwIfAborted()
      patch({ source: original, start: s.session.start, note: 'Original recording reconnected.' })
    })
  }
  function decline() {
    if (!s.session) return
    const session = s.session
    return run('Declining the request', async (signal) => {
      const room = await net.decline(session, session.revision, signal)
      signal.throwIfAborted()
      patch({ ...clearResult, view: 'room', room })
    })
  }
  function approve(pauseAfterFirst = false) {
    const session = s.session
    if (!session || session.role !== 'guest') return
    const clip = s.preview,
      hit = s.selected
    return run('Checking the approved file', async (signal, tick) => {
      let pending = s.pending
      if (!pending) {
        if (!clip || !hit) throw Error('Review the silent clip first.')
        pending = {
          id: session.id,
          revision: session.revision,
          start: hit.seconds,
          hash: await net.checksum(clip),
          blob: clip,
          key: net.nonce(),
          expires: session.expires,
        }
        signal.throwIfAborted()
        const retained = await storage.keep(pending)
        patch({
          pending,
          view: 'room',
          note: retained ? undefined : 'Storage unavailable. Leave this tab open while sending.',
        })
      }
      const room = await net.upload(
        session,
        pending,
        signal,
        tick,
        !!s.practiceVideo && pauseAfterFirst,
      )
      if (room.state === 'uploading') {
        patch({
          ...clearResult,
          room,
          pending,
          view: 'room',
          note: 'Practice pause. Reload this tab or resume now. The server will confirm the next byte.',
        })
        return
      }
      await storage.forget(session.id)
      patch({
        ...clearResult,
        pending: undefined,
        room,
        view: 'room',
        note: 'Delivery verified. The requester can now save these five seconds.',
      })
    })
  }
  function discard() {
    if (!s.session) return
    const session = s.session
    return run('Discarding the transfer', async (signal) => {
      const current = await net.refresh(session, signal)
      if (current.state === 'ready') {
        await sync(session, signal)
        return
      }
      if (current.upload_id) await net.discard(session, current.upload_id, signal)
      await storage.forget(session.id)
      signal.throwIfAborted()
      patch({
        ...clearResult,
        pending: undefined,
        view: 'room',
        room: await net.refresh(session, signal),
        note: 'Stopped. Choose and review a new clip before sharing.',
      })
    })
  }
  function download() {
    if (!s.session || !s.room) return
    const session = s.session,
      room = s.room
    return run('Checking the received clip', async (signal) => {
      const delivered = await net.download(session, room, signal)
      signal.throwIfAborted()
      patch({ delivered })
    })
  }
  function close() {
    if (!s.session) return
    const session = s.session
    return run('Closing the room', async (signal) => {
      await net.revoke(session, signal)
      end(
        'The room is closed. Neither person can access it again. Files already saved by either person remain on their device.',
      )
    })
  }

  useEffect(() => {
    if (net.canShare) void storage.purgeExpired()
    if (s.session) void refresh()
    const incoming = () => {
      const raw = net.takeInvite()
      if (!raw) return
      if (last.current.session || operation.current)
        patch({ error: 'Finish this room first, or open the invitation in a new tab.' })
      else set({ ...fresh, view: 'join', invitation: raw })
    }
    window.addEventListener('hashchange', incoming)
    return () => {
      operation.current?.abort()
      window.removeEventListener('hashchange', incoming)
    }
  }, [])
  useEffect(() => {
    const session = s.session
    if (!session || !s.room) return
    const controller = new AbortController()
    let timer: number,
      failures = 0
    const poll = async () => {
      if (controller.signal.aborted) return
      if (!document.hidden && !operation.current) {
        try {
          const data = await net.refresh(session, controller.signal)
          if (controller.signal.aborted || operation.current) return
          failures = 0
          const current = last.current
          if (data.revision !== session.revision || data.state !== current.room?.state) {
            await run('Updating the room', (signal) => sync(session, signal))
          } else if (current.offline || data.offset !== current.room?.offset)
            patch({ room: data, offline: false })
        } catch (e) {
          if (controller.signal.aborted || operation.current) return
          if (expired(e)) {
            end('The other person closed the room or the invitation expired.')
            return
          }
          failures++
          patch({ offline: true })
        }
      }
      if (!controller.signal.aborted)
        timer = window.setTimeout(poll, Math.min(30000, 2400 * 2 ** failures))
    }
    timer = window.setTimeout(poll, 2400)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [s.session, s.room?.state, busy !== undefined, patch, end, run])
  return {
    s,
    busy,
    run,
    cancel,
    patch,
    navigate,
    source,
    moment,
    requestFile,
    loadRequest,
    find,
    demo,
    choose,
    render,
    create,
    join,
    refresh,
    revise,
    reconnect,
    decline,
    approve,
    discard,
    download,
    close,
    end,
  }
}
export type Studio = ReturnType<typeof useStudio>
