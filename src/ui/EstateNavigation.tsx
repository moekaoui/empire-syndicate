import { memo } from 'react'

export const estateDestinations = [
  { name: 'Empire', icon: 'empire' },
  { name: 'Finances', icon: 'finances' },
  { name: 'Market', icon: 'market' },
  { name: 'Journal', icon: 'journal' },
  { name: 'Contracts', icon: 'contracts' },
  { name: 'More', icon: 'more' },
] as const

export type Destination = (typeof estateDestinations)[number]['name']
export type EstateScreen = Destination | 'Rankings' | 'Territory'

export const EstateNavigation = memo(function EstateNavigation({ screen, onNavigate }: {
  screen: EstateScreen; onNavigate: (destination: Destination) => void
}) {
  const selected = screen === 'Rankings' || screen === 'Territory' ? 'More' : screen
  return <nav className="estate-navigation" aria-label="Game sections">
    <div className="estate-navigation-items">{estateDestinations.map(({ name, icon }) => (
      <button key={name} type="button" aria-current={selected === name ? 'page' : undefined} onClick={() => onNavigate(name)}>
        <span className={`estate-icon icon-${icon}`} aria-hidden="true" />{name}
      </button>
    ))}</div>
  </nav>
})
