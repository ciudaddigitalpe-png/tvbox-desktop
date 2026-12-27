import { NavLink } from 'react-router-dom'
import { useApp } from '@/store/useApp'
import { Icon, type IconName } from './icons'

interface NavDef {
  to: string
  label: string
  icon: IconName
  count?: number
}

export function Sidebar(): JSX.Element {
  const collapsed = useApp((s) => s.settings?.sidebarCollapsed ?? false)
  const sites = useApp((s) => s.sites)
  const sources = useApp((s) => s.sources)
  const updateSettings = useApp((s) => s.updateSettings)

  const enabledSites = sites.filter((s) => s.enabled && !s.unsupported).length

  const nav: NavDef[] = [
    { to: '/', label: 'Inicio', icon: 'home' },
    { to: '/search', label: 'Categorías', icon: 'grid' },
    { to: '/live', label: 'TV en vivo', icon: 'live' },
    { to: '/library', label: 'Favoritos e historial', icon: 'star' },
    { to: '/sites', label: 'Fuentes', icon: 'layers', count: enabledSites },
    { to: '/settings', label: 'Ajustes', icon: 'settings', count: sources.length || undefined }
  ]

  return (
    <aside className={`sidebar${collapsed ? ' collapsed' : ''}`}>
      <div className="sidebar-brand">
        <div className="sidebar-logo">T</div>
        <div className="sidebar-name">TVBox Desktop</div>
      </div>

      <nav className="sidebar-nav">
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            title={item.label}
          >
            <span className="nav-icon">
              <Icon name={item.icon} />
            </span>
            <span className="nav-label">{item.label}</span>
            {item.count ? <span className="nav-count">{item.count}</span> : null}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-foot">
        <button
          type="button"
          className="nav-item"
          title={collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'}
          onClick={() => void updateSettings({ sidebarCollapsed: !collapsed })}
        >
          <span className="nav-icon">
            <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} />
          </span>
          <span className="nav-label">Contraer</span>
        </button>
      </div>
    </aside>
  )
}
