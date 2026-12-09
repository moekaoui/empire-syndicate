import { getBusiness, resourceIds, resources } from '../domain/economy'
import type { BusinessId } from '../domain/economy'

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
export const money = (cents: number) => currency.format(cents / 100)

export function recipeText(business: BusinessId, level = 1) {
  const { inputs, output } = getBusiness(business)
  const supplied = resourceIds.flatMap(id => {
    const quantity = (inputs[id] ?? 0) * level
    return quantity ? [`${quantity} ${resources[id].name.toLowerCase()}`] : []
  })
  const produced = `${output.quantity * level} ${resources[output.resource].name.toLowerCase()}`
  return supplied.length ? `${supplied.join(' + ')} → ${produced}` : `Produces ${produced}`
}
