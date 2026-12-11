import { readServiceOrigin } from './config'

export const economyOrigin = readServiceOrigin(import.meta.env.VITE_COMPETITIVE_API_URL)
