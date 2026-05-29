'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import { NavAuth } from './NavAuth'

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { user } = useUser()
  const [menuOpen, setMenuOpen] = useState(false)
  const isAdmin = user?.publicMetadata?.role === 'admin'
  const isAuth = pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up')
  const isAdminPage = pathname.startsWith('/admin')

  function goToHome() {
    setMenuOpen(false)
    window.location.href = '/'
  }

  function handleLogoClick() {
    setMenuOpen(false)
    if (isAdminPage) {
      goToHome()
      return
    }

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (isAuth) {
    return (
      <main className="auth-page">
        <button type="button" className="authHome-btn" onClick={goToHome}>
          Barbearia Prime
        </button>

        {children}
      </main>
    )
  }

  return (
    <>
      <header className={menuOpen ? 'nav-open' : ''}>
        <div className="container navbar">
          <button type="button" className="logo navbarLogo-btn" onClick={handleLogoClick}>
            <img src="/brand-logo.png" alt="" aria-hidden="true" className="navbarLogo-img" />
            <span>Barbearia Prime</span>
          </button>
          <button
            type="button"
            className="burger-menu"
            aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(open => !open)}
          >
            <span />
            <span />
            <span />
          </button>
          <nav className="menu" onClick={event => {
            const target = event.target as HTMLElement
            if (target.closest('a, button')) setMenuOpen(false)
          }}>
            {isAdminPage ? (
              <>
                <button type="button" onClick={goToHome}>Voltar ao site</button>
              </>
            ) : (
              <>
                {isAdmin && <a href="/admin">Admin</a>}
              </>
            )}
            <NavAuth />
          </nav>
        </div>
      </header>

      {children}

      {!isAdminPage && <footer className="site-footer">
        <div className="container footer-content">
          <div className="footer-brand">
            <button type="button" className="footer-logo" onClick={handleLogoClick}>Barbearia Prime</button>
            <p>Barbearia profissional com cortes, barba e atendimento pontual. Agende online ou fale pelo WhatsApp.</p>
          </div>

          <div className="footer-column">
            <h2>Contato</h2>
            <a href="https://wa.me/5511978793131" target="_blank" rel="noopener noreferrer">
              <span className="footer-icon whatsapp-icon" aria-hidden="true" />
              (11) 97879-3131
            </a>
            <a href="https://www.instagram.com/gustavo_luttero" target="_blank" rel="noopener noreferrer">
              <span className="footer-icon instagram-icon" aria-hidden="true" />
              @gustavo_luttero
            </a>
          </div>

          <div className="footer-column footer-hours">
            <h2>Horarios</h2>
            <div>
              <span>Seg - Sab</span>
              <strong>09h - 18h</strong>
            </div>
            <div>
              <span>Domingo</span>
              <strong>Fechado</strong>
            </div>
          </div>
        </div>

        <div className="container footer-bottom">
          <p>2026 Barbearia Prime. Todos os direitos reservados.</p>
          <p>Desenvolvido por Gustavo Luttero.</p>
        </div>
      </footer>}
    </>
  )
}
