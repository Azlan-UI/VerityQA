import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useMotion } from '../../hooks/useMotion'

export function UserMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [motionOn, toggleMotion] = useMotion()
  const menu = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = ({ target }: PointerEvent) => {
      if (!menu.current?.contains(target as Node)) setOpen(false)
    }
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  async function onLogout() {
    setOpen(false)
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="user-menu" ref={menu}>
      <button
        ref={button}
        type="button"
        className="user-menu__button"
        aria-label={`${user?.name ?? 'Account'} ${user?.role ?? ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="user-avatar" aria-hidden="true">
          {(user?.name || 'U').slice(0, 1).toUpperCase()}
        </span>
        <span className="user-menu__meta">
          <span className="user-menu__name">{user?.name}</span>
          <span className="user-menu__role">{user?.role}</span>
        </span>
      </button>
      {open && (
        <div className="user-menu__dropdown" role="menu">
          <div className="user-menu__email">{user?.email}</div>
          <button type="button" role="menuitemcheckbox" aria-checked={motionOn} className="user-menu__item user-menu__switch" onClick={toggleMotion}>
            Animations <span aria-hidden="true">{motionOn ? 'On' : 'Off'}</span>
          </button>
          <button type="button" role="menuitem" className="user-menu__item" onClick={() => void onLogout()}>
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
