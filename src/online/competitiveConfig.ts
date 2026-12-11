import { readServiceOrigin } from './config'

const configuredOrigin = import.meta.env.VITE_COMPETITIVE_API_URL
export const economyOrigin = configuredOrigin === 'same-origin' ? location.origin : readServiceOrigin(configuredOrigin)
