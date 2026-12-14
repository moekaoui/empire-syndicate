export function readAlphaConfig(env: NodeJS.ProcessEnv, origin: string, authOrigin: string, database: string) {
  const required = env.PRIVATE_ALPHA === 'true'
  if (env.PRIVATE_ALPHA !== undefined && !['true', 'false'].includes(env.PRIVATE_ALPHA)) {
    throw new Error('Set PRIVATE_ALPHA to true or false.')
  }
  const hosted = env.VERCEL === '1' || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname)
  if (hosted) {
    if (!required || !origin.startsWith('https://') || !authOrigin.startsWith('https://') ||
        env.VITE_COMPETITIVE_API_URL !== 'same-origin' || env.VITE_PRIVATE_ALPHA !== 'true') {
      throw new Error('Hosted alpha requires HTTPS, private alpha flags and a same-origin competitive API.')
    }
    let verified = false
    try {
      const url = new URL(database)
      verified = ['postgres:', 'postgresql:'].includes(url.protocol) &&
        /^empire_economy_login(?:\.[a-z0-9]+)?$/.test(decodeURIComponent(url.username)) &&
        ['ssl', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat'].every(key => !url.searchParams.has(key)) &&
        url.searchParams.getAll('sslmode').length === 1 && url.searchParams.get('sslmode') === 'verify-full'
    } catch { /* Report a safe configuration error below. */ }
    if (!verified) throw new Error('Hosted alpha requires the dedicated PostgreSQL login, sslmode=verify-full and no competing TLS options.')
  }

  if (!env.COMPETITIVE_DATABASE_CA) return { required, connectionString: database }
  let url: URL
  try { url = new URL(database) } catch {
    throw new Error('Configure a valid PostgreSQL DSN to use the database CA.')
  }
  // pg-connection-string overrides the explicit TLS options when it sees sslmode.
  for (const option of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) url.searchParams.delete(option)
  return {
    required,
    connectionString: url.href,
    ssl: { rejectUnauthorized: true, ca: env.COMPETITIVE_DATABASE_CA },
  }
}
