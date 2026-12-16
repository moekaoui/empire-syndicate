import process from 'node:process'
import { createCompetitiveHandler } from '../../dist-server/http.mjs'

export default createCompetitiveHandler(process.env)
