import { createServer } from 'node:http'
import { loadEnvFile } from 'node:process'
import { createCompetitiveHandler } from './http'

try {
  loadEnvFile('.env.local')
} catch (error) {
  if (!(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')) throw error
}

const port = Number(process.env.COMPETITIVE_PORT ?? 54336)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Configure a valid competitive API port.')
const handler = createCompetitiveHandler(process.env)
createServer({ requestTimeout: 20000, headersTimeout: 10000 }, handler)
  .listen(port, '127.0.0.1', () => console.log('Competitive service listening on port %d.', port))
