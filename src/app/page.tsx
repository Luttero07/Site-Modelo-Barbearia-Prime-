'use client'

import { useState, useEffect } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { BookingModal, AppointmentsModal } from '@/components/Modals'

const WHATSAPP_PHONE = '5511978793131'
const WHATSAPP_MESSAGE = 'Olá! Gostaria de agendar um horário na Barbearia Prime.'
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`
const GALLERY_IMAGES = [
  {
    src: 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=800&q=80',
    alt: 'Corte masculino',
  },
  {
    src: 'https://images.unsplash.com/photo-1622287162716-f311baa1a2b8?auto=format&fit=crop&w=800&q=80',
    alt: 'Barbeiro realizando corte',
  },
  {
    src: 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=800&q=80',
    alt: 'Barbearia',
  },
  {
    src: 'https://images.unsplash.com/photo-1517832606299-7ae9b720a186?auto=format&fit=crop&w=800&q=80',
    alt: 'Corte com máquina',
  },
  {
    src: '/barber-1.jpg',
    alt: 'Acabamento de cabelo com máquina',
  },
  {
    src: '/barber-2.jpg',
    alt: 'Barba sendo alinhada com navalha',
  },
]

function formatBRL(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function Toast({ message, visible }: { message: string; visible: boolean }) {
  return (
    <div className={`toast${visible ? ' active' : ''}`}>{message}</div>
  )
}

export default function Home() {
  const [showBooking, setShowBooking] = useState(false)
  const [showAppointments, setShowAppointments] = useState(false)
  const [showServices, setShowServices] = useState(false)
  const [galleryIndex, setGalleryIndex] = useState(0)
  const [selectedGalleryImage, setSelectedGalleryImage] = useState<(typeof GALLERY_IMAGES)[number] | null>(null)
  const [toast, setToast] = useState({ visible: false, message: '' })

  useEffect(() => {
    document.body.style.overflow = (showBooking || showAppointments || showServices || selectedGalleryImage) ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [showBooking, showAppointments, showServices, selectedGalleryImage])

  useEffect(() => {
    const interval = window.setInterval(() => {
      setGalleryIndex(index => (index + 1) % GALLERY_IMAGES.length)
    }, 5000)

    return () => window.clearInterval(interval)
  }, [])

  function showToast(message: string) {
    setToast({ visible: true, message })
    setTimeout(() => setToast(t => ({ ...t, visible: false })), 2600)
  }

  function handleBookingSuccess() {
    showToast('Agendamento criado com sucesso!')
  }

  function showPreviousGalleryImage() {
    setGalleryIndex(index => (index - 1 + GALLERY_IMAGES.length) % GALLERY_IMAGES.length)
  }

  function showNextGalleryImage() {
    setGalleryIndex(index => (index + 1) % GALLERY_IMAGES.length)
  }

  const visibleGalleryImages = [
    ...GALLERY_IMAGES.slice(galleryIndex),
    ...GALLERY_IMAGES.slice(0, galleryIndex),
  ].slice(0, 4)

  return (
    <>
      {/* HERO */}
      <section className="hero" id="inicio">
        <div className="container hero-content">
          <h1>Seu corte no estilo <span>certo</span>, no horário certo.</h1>
          <p>Agende seu horário online, escolha os serviços desejados e pague por Pix ou diretamente no estabelecimento.</p>
          <div className="cta-actions">
            <button type="button" className="btn-primary" id="heroBookingBtn" onClick={() => setShowBooking(true)}>
              Agendar agora
            </button>
            <a className="btn-whatsapp" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
              Agendar pelo WhatsApp
            </a>
          </div>
        </div>
      </section>

      {/* NAVBAR BUTTONS — injected via layout, but we also need these: */}
      {/* SOBRE */}
      <section className="about-barbershop" id="sobre">
        <div className="container about-content">
          <div className="about-image-wrap">
            <img src="/barbeiro.jpg" alt="Barbeiro da Barbearia Prime realizando atendimento" />
          </div>

          <div className="about-text">
            <span className="about-eyebrow">Conheça a Barbearia Prime</span>
            <h2>Tradição, técnica e cuidado em cada detalhe.</h2>
            <p>
              A Barbearia Prime nasceu para ser mais do que um lugar de corte: é um espaço para quem
              valoriza atendimento pontual, acabamento preciso e um ambiente confortável do começo ao fim.
            </p>
            <p>
              À frente da cadeira está Rafael Monteiro, barbeiro com olhar atento para estilo masculino,
              degradês bem executados e barba alinhada ao formato de cada rosto.
            </p>
            <blockquote>
              &quot;Meu compromisso é entregar um visual que combine com o cliente e faça ele sair daqui mais confiante.&quot;
            </blockquote>
            <div className="about-signature">
              <span />
              Rafael Monteiro
            </div>
          </div>
        </div>
      </section>

      {/* SERVIÇOS */}
      <section id="servicos">
        <div className="container">
          <div className="section-title">
            <span className="section-eyebrow">Servicos</span>
            <h2>Nossos atendimentos</h2>
            <p>Escolha um ou mais serviços para montar seu atendimento.</p>
          </div>
          <div className="services-action">
            <button type="button" className="btn-primary" onClick={() => setShowServices(true)}>
              Ver serviços disponíveis
            </button>
          </div>

          <div className="services-gallery" id="galeria">
            <p>Veja um pouco do nosso trabalho.</p>
            <div className="gallery-carousel">
              <button type="button" className="gallery-control" onClick={showPreviousGalleryImage} aria-label="Imagem anterior">
                ‹
              </button>
              <div key={galleryIndex} className="gallery-grid">
                {visibleGalleryImages.map(image => (
                  <button
                    key={image.src}
                    type="button"
                    className="gallery-image-btn"
                    onClick={() => setSelectedGalleryImage(image)}
                  >
                    <img src={image.src} alt={image.alt} />
                  </button>
                ))}
              </div>
              <button type="button" className="gallery-control" onClick={showNextGalleryImage} aria-label="Próxima imagem">
                ›
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ENDEREÇO */}
      <section id="endereco">
        <div className="container location-section">
          <div className="location-info">
            <span className="location-eyebrow">Localização</span>
            <h2>Onde Estamos</h2>
            <p>
              Estamos em um ponto de fácil acesso para você cuidar do visual com tranquilidade,
              atendimento pontual e o padrão da Barbearia Prime.
            </p>

            <div className="location-details">
              <div className="location-detail">
                <span className="location-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false">
                    <path d="M12 21s7-6.1 7-12a7 7 0 0 0-14 0c0 5.9 7 12 7 12Z" />
                    <circle cx="12" cy="9" r="2.4" />
                  </svg>
                </span>
                <div>
                  <h3>Endereço</h3>
                  <p>Rua Tamandaré, 649</p>
                </div>
              </div>

              <div className="location-detail">
                <span className="location-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false">
                    <circle cx="12" cy="12" r="8.5" />
                    <path d="M12 7.5v5l3.4 2.2" />
                  </svg>
                </span>
                <div>
                  <h3>Horário de Funcionamento</h3>
                  <p>Segunda a sábado: 09h às 18h</p>
                </div>
              </div>
            </div>

            <a
              className="location-map-button"
              href="https://www.google.com/maps/search/?api=1&query=Rua%20Tamandar%C3%A9%20649"
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir no Maps
            </a>
          </div>

          <div className="location-map">
            <iframe
              title="Mapa para Rua Tamandaré, 649"
              src="https://www.google.com/maps?q=Rua%20Tamandar%C3%A9%20649&output=embed"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        </div>
      </section>

      {/* MODAIS */}
      {showBooking && (
        <BookingModal
          onClose={() => setShowBooking(false)}
          onSuccess={handleBookingSuccess}
          onOpenAppointments={() => { setShowBooking(false); setShowAppointments(true) }}
        />
      )}
      {showAppointments && (
        <AppointmentsModal onClose={() => setShowAppointments(false)} />
      )}
      {showServices && (
        <ServicesCatalogModal onClose={() => setShowServices(false)} />
      )}
      {selectedGalleryImage && (
        <div className="gallery-lightbox" onClick={event => event.target === event.currentTarget && setSelectedGalleryImage(null)}>
          <div className="gallery-lightbox-content">
            <button
              type="button"
              className="gallery-lightbox-close"
              onClick={() => setSelectedGalleryImage(null)}
              aria-label="Fechar imagem"
            >
              X
            </button>
            <img src={selectedGalleryImage.src} alt={selectedGalleryImage.alt} />
          </div>
        </div>
      )}

      {/* NAVBAR AGENDAR BUTTONS */}
      <NavButtons onOpenBooking={() => setShowBooking(true)} onOpenAppointments={() => setShowAppointments(true)} />

      <Toast message={toast.message} visible={toast.visible} />
    </>
  )
}

function ServicesCatalogModal({ onClose }: { onClose: () => void }) {
  const services = useQuery(api.services.list)

  return (
    <div className="modal-overlay active" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal services-catalog-modal">
        <button className="modal-close" onClick={onClose}>X</button>
        <h2 className="modal-title">Serviços disponíveis</h2>
        <p className="modal-subtitle">Confira o tempo estimado e o valor de cada atendimento.</p>

        <div className="services-catalog-list">
          {services === undefined ? (
            <p className="services-catalog-empty">Carregando serviços...</p>
          ) : services.length === 0 ? (
            <p className="services-catalog-empty">Nenhum serviço cadastrado no momento.</p>
          ) : services.map(service => (
            <div key={service._id} className="services-catalog-item">
              <div>
                <h3>{service.name}</h3>
                <span>{service.desc}</span>
              </div>
              <strong>{formatBRL(service.price)}</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// Floating nav helper buttons (injected into header via portal-like trick)
function NavButtons({ onOpenBooking, onOpenAppointments }: { onOpenBooking: () => void, onOpenAppointments: () => void }) {
  useEffect(() => {
    const header = document.querySelector('header nav.menu')
    if (!header) return

    // Remove old if re-mounted
    document.getElementById('navbarAgendar-btn')?.remove()
    document.getElementById('navbarAgendamentos-btn')?.remove()

    const bookBtn = document.createElement('button')
    bookBtn.id = 'navbarAgendar-btn'
    bookBtn.className = 'navbarAction-btn'
    bookBtn.type = 'button'
    bookBtn.textContent = 'Agendar'
    bookBtn.onclick = onOpenBooking

    const apptsBtn = document.createElement('button')
    apptsBtn.id = 'navbarAgendamentos-btn'
    apptsBtn.className = 'navbarAction-btn'
    apptsBtn.type = 'button'
    apptsBtn.textContent = 'Meus agendamentos'
    apptsBtn.onclick = onOpenAppointments

    // Ordem: Agendar | Meus agendamentos | Entrar/Avatar
    header.insertBefore(apptsBtn, header.firstChild ?? null)
    header.insertBefore(bookBtn, header.firstChild ?? null)

    return () => {
      bookBtn.remove()
      apptsBtn.remove()
    }
  }, [onOpenBooking, onOpenAppointments])

  return null
}
