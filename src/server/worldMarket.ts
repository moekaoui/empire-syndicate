import { createHmac } from 'node:crypto'
import { marketPublication } from '../simulation/eventCalendar'

export interface WorldMarket {
  secret: string
  startsAt: number | null
  procurementAt?: number
}

export function competitiveEventDraw(secret: string) {
  return (slot: number, channel: number) =>
    createHmac('sha256', secret).update(`empire-economic-calendar:v1:${slot}:${channel}`).digest().readUInt32BE(0)
}

export function publishWorldMarket(calendar: WorldMarket, now: number) {
  return marketPublication(calendar.startsAt, now, competitiveEventDraw(calendar.secret))
}
