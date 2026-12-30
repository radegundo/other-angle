import type { Approved, Session } from './relay'
import { MAX_APPROVED } from './model'

const name = 'oa.session.v1'
export function restore(): Session | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(name) || 'null')
    if (
      !x ||
      !['owner', 'guest'].includes(x.role) ||
      !/^[a-f0-9]{32}$/.test(x.id) ||
      !/^[a-zA-Z0-9_-]{43}$/.test(x.token) ||
      !Number.isInteger(x.revision) ||
      !(Date.parse(x.expires) > Date.now()) ||
      !Number.isFinite(x.start)
    ) {
      sessionStorage.removeItem(name)
      return null
    }
    return x
  } catch {
    return null
  }
}
export function remember(session: Session | null) {
  try {
    if (session) sessionStorage.setItem(name, JSON.stringify(session))
    else sessionStorage.removeItem(name)
    return true
  } catch {
    return false
  }
}

// Only the approved export is retained for retry. Tokens stay in this tab's session storage.
function transaction<T>(action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('other-angle-recovery', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('pending', { keyPath: 'id' })
    opening.onerror = () => reject(opening.error)
    opening.onblocked = () => reject(Error('Storage is busy.'))
    opening.onsuccess = () => {
      const db = opening.result
      try {
        const tx = db.transaction('pending', 'readwrite')
        const req = action(tx.objectStore('pending'))
        tx.oncomplete = () => {
          db.close()
          resolve(req.result)
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      } catch (error) {
        db.close()
        reject(error)
      }
    }
  })
}
export async function keep(p: Approved) {
  try {
    await transaction((store) => store.put(p))
    return true
  } catch {
    return false
  }
}
export async function forget(id: string) {
  try {
    await transaction((store) => store.delete(id))
    return true
  } catch {
    return false
  }
}
export async function pending(id: string): Promise<Approved | null> {
  const data: Approved | undefined = await transaction((store) => store.get(id)).catch(() => undefined)
  if (!data) return null
  if (
    !(Date.parse(data.expires) > Date.now()) ||
    data.id !== id ||
    !(data.blob instanceof Blob) ||
    data.blob.size > MAX_APPROVED
  ) {
    await forget(id)
    return null
  }
  return data
}
export async function purgeExpired() {
  await transaction((store) => {
    const scan = store.openCursor()
    scan.onsuccess = () => {
      const cursor = scan.result
      if (cursor) {
        if (!(Date.parse(cursor.value.expires) > Date.now())) cursor.delete()
        cursor.continue()
      }
    }
    return scan
  }).catch(() => {})
}
