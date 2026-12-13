import { saveKey } from '../persistence/localSave'

const storeName = 'saves'
let available: Promise<IDBDatabase | undefined> | undefined

function openDatabase() {
  return new Promise<IDBDatabase | undefined>(resolve => {
    try {
      const request = indexedDB.open('empire-syndicate-local', 1)
      request.onupgradeneeded = () => request.result.createObjectStore(storeName)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(undefined)
      request.onblocked = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  })
}

export function createBrowserSave() {
  let current: { raw: string | null; written?: string } | undefined
  const storage = {
    getItem(key: string) {
      if (key === saveKey && current) return current.raw
      return window.localStorage.getItem(key)
    },
    setItem(key: string, value: string) {
      if (key === saveKey && current) {
        current.raw = value
        current.written = value
      } else window.localStorage.setItem(key, value)
    },
  }

  async function commit<T>(run: () => T): Promise<T> {
    const db = await (available ??= openDatabase())
    if (!db) return navigator.locks ? navigator.locks.request(saveKey, () => run()) : run()

    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite')
      const store = transaction.objectStore(storeName)
      const request = store.get(saveKey)
      let result: T
      let written: string | undefined
      request.onsuccess = () => {
        // A read/write transaction sees the committed cross-tab save even if this
        // renderer still has a stale localStorage cache. The old key seeds migration.
        let raw = request.result as string | undefined
        if (raw === undefined) {
          try { raw = window.localStorage.getItem(saveKey) ?? undefined } catch { /* IndexedDB is available. */ }
        }
        current = { raw: raw ?? null }
        try {
          result = run()
          written = current.written
          if (written !== undefined) store.put(written, saveKey)
        } catch (error) {
          transaction.abort()
          reject(error)
        } finally {
          current = undefined
        }
      }
      transaction.onabort = () => reject(transaction.error ?? new Error('The save transaction was aborted.'))
      transaction.oncomplete = () => {
        if (written !== undefined) {
          try { window.localStorage.setItem(saveKey, written) } catch { /* IndexedDB already committed the save. */ }
        }
        resolve(result)
      }
    })
  }

  return { storage, commit }
}
