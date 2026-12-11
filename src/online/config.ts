interface OnlineConfig {
  url: string
  key: string
}

function isPublicKey(key: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true
  const parts = key.split('.')
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return false
  try {
    const payload = JSON.parse(atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }
    return payload?.role === 'anon'
  } catch {
    return false
  }
}

export function readOnlineConfig(endpoint?: string, publicKey?: string): OnlineConfig | null {
  if (!endpoint || !publicKey || !isPublicKey(publicKey.trim())) return null
  const url = readServiceOrigin(endpoint)
  return url ? { url, key: publicKey.trim() } : null
}

export function readServiceOrigin(endpoint?: string): string | null {
  if (!endpoint) return null
  try {
    const url = new URL(endpoint)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
        url.username || url.password || url.search || url.hash || url.pathname !== '/') return null
    return url.origin
  } catch {
    return null
  }
}
