'use client'

import { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation } from 'convex/react'
import { useAuth, useUser, useClerk } from '@clerk/nextjs'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'


// prettier-ignore
const TIMES = ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00']

function todayISO() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function toISO(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function formatDateInput(iso: string) {
  if (!iso) return 'dd/mm/aaaa'
  const [year, month, day] = iso.split('-')
  return `${day}/${month}/${year}`
}

function isPastTimeForDate(dateISO: string, time: string) {
  const today = todayISO()
  if (!dateISO) return false
  if (dateISO < today) return true
  if (dateISO > today) return false

  const [hour, minute] = time.split(':').map(Number)
  const now = new Date()
  const slotMinutes = hour * 60 + minute
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  return slotMinutes <= nowMinutes
}

function isDateUnavailableForBooking(dateISO: string) {
  if (!dateISO) return false
  const today = todayISO()
  if (dateISO < today) return true
  if (dateISO > today) return false

  return TIMES.every(time => isPastTimeForDate(dateISO, time))
}

const MONTHS_PT = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']

type PendingBooking = {
  serviceNames: string[]
  date: string
  time: string
  total: number
  serviceIds: Id<'services'>[]
}

type PixPayment = {
  orderId?: string
  qrCodeImage?: string
  qrCodeText: string
  setupRequired?: boolean
}

type PaymentStep = 'choice' | 'pix'

// Modal de agendamento.
export function BookingModal({ onClose, onSuccess, onOpenAppointments }: {
  onClose: () => void
  onSuccess: () => void
  onOpenAppointments: () => void
}) {
  const { user, isSignedIn, isLoaded } = useUser()
  const { openSignIn } = useClerk()
  const services   = useQuery(api.services.list)
  const createAppt = useMutation(api.appointments.create)

  const [selected,       setSelected]       = useState<Set<string>>(new Set())
  const [date,           setDate]           = useState('')
  const [time,           setTime]           = useState('')
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [name,           setName]           = useState('')
  const [nameAutoFilled, setNameAutoFilled] = useState(false)
  const [phone,          setPhone]          = useState('')
  const [error,          setError]          = useState('')
  const [loading,        setLoading]        = useState(false)
  const [pendingBooking, setPendingBooking] = useState<PendingBooking | null>(null)
  const [paymentStep,    setPaymentStep]    = useState<PaymentStep>('choice')
  const [pixPayment,     setPixPayment]     = useState<PixPayment | null>(null)
  const [pixLoading,     setPixLoading]     = useState(false)
  const [pixError,       setPixError]       = useState('')



  // Horários já ocupados para a data selecionada (reativo via Convex).
  const bookedTimes    = useQuery(api.appointments.getBookedTimesForDate, date ? { date } : 'skip') ?? []
  const availableTimes = TIMES.filter(t => !bookedTimes.includes(t) && !isPastTimeForDate(date, t))
  const isDateFullyBooked = !!date && availableTimes.length === 0

  // Pré-preenche o nome com o nome do usuário logado (editável).
  useEffect(() => {
    if (isLoaded && isSignedIn && user && !name) {
      const autoName = user.fullName || user.firstName || ''
      if (autoName) {
        // Mantém o nome do Clerk como sugestão editável no formulário.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setName(autoName)
        setNameAutoFilled(true)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, isSignedIn])

  // Limpa horário selecionado se ele for ocupado por outro cliente em tempo real.
  useEffect(() => {
    // Garante que o cliente não mantenha um horário que ficou indisponível.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (time && (bookedTimes.includes(time) || isPastTimeForDate(date, time))) setTime('')
  }, [bookedTimes, date, time])

  if (!isLoaded) return null

  const selectedServices = services?.filter(s => selected.has(s._id)) ?? []
  const total            = selectedServices.reduce((sum, s) => sum + s.price, 0)
  const formValid        = selected.size > 0 && date && time && name && phone && !isDateFullyBooked
  const buttonDisabled   = loading || (!!isSignedIn && !formValid)

  function toggleService(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  function formatBRL(v: number) {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  }

  function paymentReference() {
    return `barbearia-${date}-${time}-${Date.now()}`
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!isSignedIn) { openSignIn(); return }
    if (!formValid) return
    setError('')
    setPixError('')
    setPixPayment(null)
    setPaymentStep('choice')
    // Não cria ainda; apenas exibe o modal de escolha de pagamento.
    setPendingBooking({
      serviceNames: selectedServices.map(s => s.name),
      date,
      time,
      total,
      serviceIds: Array.from(selected) as Id<'services'>[],
    })
  }

  async function createPixPayment() {
    if (!pendingBooking) return
    setPixError('')
    setPixPayment(null)
    setPixLoading(true)
    try {
      const response = await fetch('/api/mercadopago/pix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceId: paymentReference(),
          customer: {
            name,
            phone,
            email: user?.primaryEmailAddress?.emailAddress ?? undefined,
          },
          serviceNames: pendingBooking.serviceNames,
          amount: pendingBooking.total,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.message || 'Não foi possível gerar o Pix agora.')
      }
      setPixPayment(data)
    } catch (err: unknown) {
      setPixError(err instanceof Error ? err.message : 'Não foi possível gerar o Pix agora.')
    } finally {
      setPixLoading(false)
    }
  }

  async function openCardPayment() {
    if (!pendingBooking) return
    setPixError('')
    setPixLoading(true)
    try {
      const response = await fetch('/api/mercadopago/card-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceId: paymentReference(),
          customer: {
            name,
            phone,
            email: user?.primaryEmailAddress?.emailAddress ?? undefined,
          },
          serviceNames: pendingBooking.serviceNames,
          amount: pendingBooking.total,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.message || 'Não foi possível abrir o pagamento por cartão.')
      }
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (err: unknown) {
      setPixError(err instanceof Error ? err.message : 'Não foi possível abrir o pagamento por cartão.')
    } finally {
      setPixLoading(false)
    }
  }

  async function copyPixCode() {
    if (!pixPayment?.qrCodeText) return
    try {
      await navigator.clipboard.writeText(pixPayment.qrCodeText)
      setPixError('Código Pix copiado.')
    } catch {
      setPixError('Não foi possível copiar automaticamente. Selecione e copie o código Pix.')
    }
  }

  function closePaymentFlow() {
    setPendingBooking(null)
    setPaymentStep('choice')
    setPixPayment(null)
    setPixError('')
  }

  async function handlePayment(payment: 'Pix' | 'Estabelecimento', openAppointmentsAfter = false) {
    if (!pendingBooking || !user) return
    setError('')
    setLoading(true)
    try {
      await createAppt({
        clientName:  name,
        clientPhone: phone,
        date:        pendingBooking.date,
        time:        pendingBooking.time,
        serviceIds:  pendingBooking.serviceIds,
        totalPrice:  pendingBooking.total,
        payment,
        clerkUserId: user.id,
        mpPaymentId: payment === 'Pix' ? pixPayment?.orderId : undefined,
      })
      onSuccess()
      onClose()
      if (openAppointmentsAfter) onOpenAppointments()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao agendar. Tente novamente.')
      setPendingBooking(null)
    } finally {
      setLoading(false)
    }
  }



  // Renderiza formulário e, quando necessário, o modal de pagamento sobreposto.
  return (
    <>
      {/* Formulário de agendamento permanece no DOM quando o modal de pagamento abre. */}
      <div className="modal-overlay active" onClick={e => e.target === e.currentTarget && !pendingBooking && onClose()}>
      <div className="modal booking-modal">
        <button type="button" className="modal-close" onClick={onClose}>X</button>
        <h2 className="modal-title">Agende seu horário</h2>
        <p className="modal-subtitle">Selecione os serviços, data, horário e seus dados.</p>

        {error && <div className="formAlert formAlert--error">{error}</div>}

        <form onSubmit={handleSubmit}>
          {/* Serviços disponíveis para montar o agendamento. */}
          <p className="modal-label">Serviços disponíveis</p>
          <div className="modal-services">
            {services === undefined ? (
              <p className="modalEmpty-state">
                Carregando serviços...
              </p>
            ) : services.map(svc => (
              <label key={svc._id} className={`service-option${selected.has(svc._id) ? ' selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={selected.has(svc._id)}
                  onChange={() => toggleService(svc._id)}
                />
                <div>
                  <strong>{svc.name}</strong>
                  <span>{formatBRL(svc.price)}</span>
                </div>
              </label>
            ))}
          </div>

          {/* Resumo do pedido antes da confirmação. */}
          <div className="booking-summary">
            <div className="selected-count">{selected.size} serviço(s) selecionado(s)</div>
            <div className="total-price">Total: {formatBRL(total)}</div>
          </div>

          {/* Dados do cliente e escolha de data/horário. */}
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="bookingDate" className={isDateFullyBooked ? 'formLabel--error' : ''}>
                Data {isDateFullyBooked && '- sem horários disponíveis'}
              </label>
              <div className="datePicker-wrap">
                <button
                  type="button"
                  id="agendamentoData-btn"
                  className={`datePicker-btn ${date ? 'datePicker-btn--filled' : ''} ${isDateFullyBooked ? 'datePicker-btn--error' : ''}`}
                  onClick={() => setShowDatePicker(open => !open)}
                >
                  {formatDateInput(date)}
                </button>
                {showDatePicker && (
                  <BookingDatePicker
                    selected={date}
                    onSelect={selectedDate => {
                      setDate(selectedDate)
                      setTime('')
                      setShowDatePicker(false)
                    }}
                  />
                )}
              </div>
              {isDateFullyBooked && (
                <p className="formHelp formHelp--error">
                  Todos os horários desta data já estão reservados. Escolha outra data.
                </p>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="bookingTime">
                Horário{' '}
                {date && !isDateFullyBooked && availableTimes.length < TIMES.length && (
                  <span className="formLabel-count">
                    ({availableTimes.length} disponíveis)
                  </span>
                )}
              </label>
              <select
                id="bookingTime"
                value={time}
                onChange={e => setTime(e.target.value)}
                required={!!isSignedIn}
                disabled={!date || isDateFullyBooked}
                className={!date || isDateFullyBooked ? 'field--disabled' : ''}
              >
                <option value="">
                  {!date ? 'Selecione uma data primeiro' : isDateFullyBooked ? 'Sem horários disponíveis' : 'Selecione um horário'}
                </option>
                {availableTimes.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="clientName" className="formLabel-inline">
                Nome do cliente
                {nameAutoFilled && name && (
                  <span className="formBadge">
                    preenchido automaticamente
                  </span>
                )}
              </label>
              <input
                type="text"
                id="clientName"
                placeholder="Digite seu nome"
                value={name}
                onChange={e => { setName(e.target.value); setNameAutoFilled(false) }}
                required={!!isSignedIn}
              />
              {nameAutoFilled && (
                <p className="formHelp">
                  Pode alterar para outro nome se preferir - seu perfil não será afetado.
                </p>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="clientPhone">Telefone</label>
              <input
                type="tel"
                id="clientPhone"
                placeholder="(00) 00000-0000"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                required={!!isSignedIn}
              />
            </div>

          </div>


          <button
            type="submit"
            className="btn-primary agendamentoSubmit-btn"
            disabled={buttonDisabled}
          >
            {!isSignedIn
              ? 'Faça o login para agendar'
              : `Confirmar agendamento${total > 0 ? ' · ' + formatBRL(total) : ''}`
            }
          </button>

        </form>
      </div>
    </div>

      {/* Modal de escolha de pagamento: mantém o formulário preenchido por baixo. */}
      {pendingBooking && paymentStep === 'choice' && (
        <PaymentChoiceModal
          booking={pendingBooking}
          loading={loading}
          error={error}
          formatBRL={formatBRL}
          onClose={closePaymentFlow}
          onPix={() => {
            setPixPayment(null)
            setPixError('')
            setPaymentStep('pix')
          }}
          onLocalPayment={() => handlePayment('Estabelecimento')}
          onMyAppointments={() => handlePayment('Estabelecimento', true)}
        />
      )}

      {/* Modal de confirmação de Pix: só abre após o cliente escolher Pix. */}
      {pendingBooking && paymentStep === 'pix' && (
        <PaymentModal
          booking={pendingBooking}
          pixPayment={pixPayment}
          pixLoading={pixLoading}
          loading={loading}
          error={pixError || error}
          formatBRL={formatBRL}
          onClose={closePaymentFlow}
          onCreatePix={createPixPayment}
          onCopyPix={copyPixCode}
          onCardPayment={openCardPayment}
          onAlreadyPaid={() => handlePayment('Pix')}
        />
      )}

    </>
  )
}

function BookingDatePicker({ selected, onSelect }: {
  selected: string
  onSelect: (date: string) => void
}) {
  const initialDate = selected || todayISO()
  const [viewYear, setViewYear] = useState(() => Number(initialDate.split('-')[0]))
  const [viewMonth, setViewMonth] = useState(() => Number(initialDate.split('-')[1]) - 1)

  const firstDay = new Date(viewYear, viewMonth, 1).getDay()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = Array(firstDay).fill(null)

  for (let day = 1; day <= daysInMonth; day++) cells.push(day)

  function previousMonth() {
    if (viewMonth === 0) {
      setViewMonth(11)
      setViewYear(year => year - 1)
      return
    }

    setViewMonth(month => month - 1)
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0)
      setViewYear(year => year + 1)
      return
    }

    setViewMonth(month => month + 1)
  }

  return (
    <div className="bookingCalendar">
      <div className="bookingCalendar-header">
        <button type="button" className="calendarArrow-btn" onClick={previousMonth}>‹</button>
        <strong>
          {MONTHS_PT[viewMonth]} {viewYear}
        </strong>
        <button type="button" className="calendarArrow-btn" onClick={nextMonth}>›</button>
      </div>

      <div className="bookingCalendar-weekdays">
        {['Dom','Seg','Ter','Qua','Qui','Sex','Sab'].map(day => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="bookingCalendar-grid">
        {cells.map((day, index) => {
          const iso = day ? toISO(viewYear, viewMonth, day) : ''
          const isSelected = !!day && iso === selected
          const isUnavailable = isDateUnavailableForBooking(iso)

          return (
            <button
              key={`${iso}-${index}`}
              disabled={!day || isUnavailable}
              onClick={() => day && !isUnavailable && onSelect(iso)}
              className={`bookingCalendar-day-btn ${!day ? 'bookingCalendar-day-btn--empty' : ''} ${isSelected ? 'bookingCalendar-day-btn--selected' : ''} ${isUnavailable ? 'bookingCalendar-day-btn--past' : ''}`}
            >
              {day || ''}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Modal para o cliente escolher como deseja confirmar o agendamento.
function PaymentChoiceModal({
  booking,
  loading,
  error,
  formatBRL,
  onClose,
  onPix,
  onLocalPayment,
  onMyAppointments,
}: {
  booking: PendingBooking
  loading: boolean
  error: string
  formatBRL: (value: number) => string
  onClose: () => void
  onPix: () => void
  onLocalPayment: () => void
  onMyAppointments: () => void
}) {
  return (
    <div
      className="modal-overlay active paymentOverlay"
      onClick={event => event.target === event.currentTarget && onClose()}
    >
      <div className="modal payment-modal paymentChoice-modal">
        <button type="button" className="modal-close" onClick={onClose}>X</button>

        <p className="payment-eyebrow">Forma de pagamento</p>
        <h2 className="payment-service-title">{booking.serviceNames.join(' + ')}</h2>
        <p className="payment-total">{formatBRL(booking.total)}</p>
        <p className="payment-total-label">Valor total</p>

        {error && <p className="payment-feedback">{error}</p>}

        <div className="paymentChoice-actions">
          <button type="button" className="payment-action primary" onClick={onPix} disabled={loading}>
            Pagamento por Pix
          </button>
          <button type="button" className="payment-action" onClick={onLocalPayment} disabled={loading}>
            {loading ? 'Confirmando...' : 'Pagamento no local'}
          </button>
          <button type="button" className="payment-action" onClick={onMyAppointments} disabled={loading}>
            {loading ? 'Confirmando...' : 'Meus agendamentos'}
          </button>
        </div>

        <p className="paymentChoice-note">
          Pix confirma o pagamento online. As outras opções criam o agendamento como pendente.
        </p>
      </div>
    </div>
  )
}

// Modal de pagamento via Pix.
function PaymentModal({
  booking,
  pixPayment,
  pixLoading,
  loading,
  error,
  formatBRL,
  onClose,
  onCreatePix,
  onCopyPix,
  onCardPayment,
  onAlreadyPaid,
}: {
  booking: PendingBooking
  pixPayment: PixPayment | null
  pixLoading: boolean
  loading: boolean
  error: string
  formatBRL: (value: number) => string
  onClose: () => void
  onCreatePix: () => void
  onCopyPix: () => void
  onCardPayment: () => void
  onAlreadyPaid: () => void
}) {
  const disabled = pixLoading || loading
  const confirmDisabled = disabled || !pixPayment?.orderId
  const pixRequested = useRef(false)
  const confirmingPayment = useRef(false)

  useEffect(() => {
    if (!pixRequested.current && !pixPayment && !pixLoading) {
      pixRequested.current = true
      onCreatePix()
    }
  }, [pixPayment, pixLoading, onCreatePix])

  useEffect(() => {
    if (!pixPayment?.orderId || loading) return

    let active = true

    async function checkPaymentStatus() {
      if (!pixPayment?.orderId || confirmingPayment.current) return

      try {
        const response = await fetch('/api/mercadopago/payment-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentId: pixPayment.orderId }),
        })
        const data = await response.json().catch(() => ({}))

        if (active && response.ok && data.status === 'approved') {
          confirmingPayment.current = true
          onAlreadyPaid()
        }
      } catch {
        // A checagem automática tenta de novo no próximo intervalo.
      }
    }

    checkPaymentStatus()
    const interval = window.setInterval(checkPaymentStatus, 4500)

    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [pixPayment?.orderId, loading, onAlreadyPaid])

  return (
        <div
          className="modal-overlay active paymentOverlay"
          onClick={e => e.target === e.currentTarget && onClose()}
        >
      <div className="modal payment-modal">
        <button type="button" className="modal-close" onClick={onClose}>X</button>

        <p className="payment-eyebrow">Pagamento</p>
        <h2 className="payment-service-title">{booking.serviceNames.join(' + ')}</h2>
        <p className="payment-total">{formatBRL(booking.total)}</p>
        <p className="payment-total-label">Valor total</p>

        <div className="payment-qr-card">
          {pixLoading ? (
            <div className="payment-qr-placeholder">Gerando Pix...</div>
          ) : pixPayment?.qrCodeImage ? (
            <img src={pixPayment.qrCodeImage} alt="QR Code Pix para pagamento" />
          ) : (
            <div className="payment-qr-placeholder">QR Code Pix</div>
          )}
        </div>

        {pixPayment?.setupRequired && (
          <p className="payment-setup-warning">
            Configure as credenciais do Mercado Pago para gerar o QR Code real.
          </p>
        )}

        {error && (
          <p className={error.includes('copiado') ? 'payment-feedback success' : 'payment-feedback'}>
            {error}
          </p>
        )}

        <div className="payment-actions">
          <button
            type="button"
            className="payment-action"
            onClick={onCopyPix}
            disabled={!pixPayment?.qrCodeText || disabled}
          >
            Copiar código do Pix
          </button>
          <button type="button" className="payment-action" onClick={onCardPayment} disabled={disabled}>
            Pagar com cartão
          </button>
        </div>

        {pixPayment?.qrCodeText && (
          <textarea
            className="payment-pix-code"
            readOnly
            value={pixPayment.qrCodeText}
            aria-label="Código Pix copia e cola"
          />
        )}

        {pixPayment?.orderId && (
          <p className="payment-auto-check">
            Aguardando confirmação automática do Mercado Pago...
          </p>
        )}

        <div className="payment-howto">
          <p>Como funciona</p>
          <ol>
            <li>Escaneie o QR Code Pix ou copie o código Pix.</li>
            <li>Se preferir cartão, clique em Pagar com cartão.</li>
            <li>Depois do pagamento, confirme em Já paguei.</li>
          </ol>
        </div>

        <div className="payment-confirm-area">
          <p>Já fez o pagamento pelo Pix?</p>
          <button type="button" className="payment-confirm" onClick={onAlreadyPaid} disabled={confirmDisabled}>
            {loading ? 'Confirmando...' : 'Já paguei - confirmar'}
          </button>
        </div>

        <p className="payment-secure">Pagamento seguro via Mercado Pago</p>
      </div>
    </div>
  )
}

function AppointmentsSectionLabel({ label }: { label: string }) {
  return (
    <div className="appointmentsSection-label">
      <span>{label}</span>
      <div />
    </div>
  )
}

export function AppointmentsModal({ onClose }: { onClose: () => void }) {
  const { user, isSignedIn, isLoaded } = useUser()
  const { getToken } = useAuth()
  const { openSignIn } = useClerk()
  const deleteAppt = useMutation(api.appointments.deleteAppointment)
  const updateStatus = useMutation(api.appointments.updateStatus)

  const appointments = useQuery(
    api.appointments.myAppointments,
    isSignedIn && user ? { clerkUserId: user.id } : 'skip'
  )

  const [cancelling, setCancelling] = useState<string | null>(null)
  const [deleting,   setDeleting]   = useState<string | null>(null)
  const [payingAppointmentId, setPayingAppointmentId] = useState<Id<'appointments'> | null>(null)
  const [appointmentPixPayment, setAppointmentPixPayment] = useState<PixPayment | null>(null)
  const [appointmentPixLoading, setAppointmentPixLoading] = useState(false)
  const [appointmentPixError, setAppointmentPixError] = useState('')
  const [confirmingPix, setConfirmingPix] = useState(false)

  // Data de hoje YYYY-MM-DD
  const today = new Date().toISOString().split('T')[0]

  function formatBRL(v: number) {
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  }
  function formatDate(iso: string) {
    const [y, m, d] = iso.split('-')
    return `${d}/${m}/${y}`
  }

  // Data já passou e não foi cancelada: cliente foi ao corte.
  function isRealizado(appt: { date: string; status: string }) {
    return appt.date < today && appt.status !== 'Cancelado'
  }
  // Data futura/hoje com status ativo: próximo agendamento.
  function isUpcoming(appt: { date: string; status: string }) {
    return appt.date >= today && (appt.status === 'Confirmado' || appt.status === 'Pendente')
  }

  async function handleCancel(id: Id<'appointments'>) {
    if (!window.confirm('Tem certeza que deseja cancelar este agendamento?')) return
    setCancelling(id)
    try {
      const token = await getToken()
      const response = await fetch('/api/appointments/cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          appointmentId: id,
          requesterClerkUserId: user?.id,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.message || 'Não foi possível cancelar este agendamento.')
      }
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : 'Não foi possível cancelar este agendamento.')
    } finally {
      setCancelling(null)
    }
  }

  async function handleDelete(id: Id<'appointments'>) {
    if (!window.confirm('Deseja remover este agendamento do seu histórico?')) return
    setDeleting(id)
    try { await deleteAppt({ id }) } finally { setDeleting(null) }
  }

  function closeAppointmentPayment() {
    setPayingAppointmentId(null)
    setAppointmentPixPayment(null)
    setAppointmentPixError('')
  }

  if (!isLoaded) return null

  const STATUS_CFG = {
    Confirmado: { label: 'CONFIRMADO', className: 'statusPill--confirmado' },
    Pendente:   { label: 'PENDENTE',   className: 'statusPill--pendente' },
    Cancelado:  { label: 'CANCELADO',  className: 'statusPill--faltou' },
    Concluido:  { label: 'CONCLUÍDO',  className: 'statusPill--concluido' },
    Realizado:  { label: 'REALIZADO',  className: 'statusPill--realizado' },
    Faltou:     { label: 'FALTOU',     className: 'statusPill--faltou' },
  }
  type StatusKey = keyof typeof STATUS_CFG

  type Appt = NonNullable<typeof appointments>[number]
  const upcoming: Appt[] = appointments?.filter(isUpcoming)        ?? []
  const history:  Appt[] = appointments?.filter(a => !isUpcoming(a)) ?? []
  const payingAppointment = appointments?.find(appt => appt._id === payingAppointmentId) ?? null

  function bookingFromAppointment(appt: Appt): PendingBooking {
    const serviceNames = (appt as Appt & { serviceNames?: string }).serviceNames || 'Serviço'

    return {
      serviceNames: [serviceNames],
      date: appt.date,
      time: appt.time,
      total: appt.totalPrice,
      serviceIds: appt.serviceIds,
    }
  }

  function openAppointmentPayment(appt: Appt) {
    setPayingAppointmentId(appt._id)
    setAppointmentPixPayment(null)
    setAppointmentPixError('')
  }

  async function createAppointmentPixPayment() {
    if (!payingAppointment) return
    const serviceNames = (payingAppointment as Appt & { serviceNames?: string }).serviceNames || 'Serviço'

    setAppointmentPixError('')
    setAppointmentPixPayment(null)
    setAppointmentPixLoading(true)
    try {
      const response = await fetch('/api/mercadopago/pix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceId: `barbearia-${payingAppointment._id}`,
          customer: {
            name: payingAppointment.clientName,
            phone: payingAppointment.clientPhone,
            email: user?.primaryEmailAddress?.emailAddress ?? undefined,
          },
          serviceNames: [serviceNames],
          amount: payingAppointment.totalPrice,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.message || 'Não foi possível gerar o Pix agora.')
      }
      setAppointmentPixPayment(data)
    } catch (err: unknown) {
      setAppointmentPixError(err instanceof Error ? err.message : 'Não foi possível gerar o Pix agora.')
    } finally {
      setAppointmentPixLoading(false)
    }
  }

  async function openAppointmentCardPayment() {
    if (!payingAppointment) return
    const serviceNames = (payingAppointment as Appt & { serviceNames?: string }).serviceNames || 'Serviço'

    setAppointmentPixError('')
    setAppointmentPixLoading(true)
    try {
      const response = await fetch('/api/mercadopago/card-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceId: `barbearia-${payingAppointment._id}`,
          customer: {
            name: payingAppointment.clientName,
            phone: payingAppointment.clientPhone,
            email: user?.primaryEmailAddress?.emailAddress ?? undefined,
          },
          serviceNames: [serviceNames],
          amount: payingAppointment.totalPrice,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.message || 'Não foi possível abrir o pagamento por cartão.')
      }
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (err: unknown) {
      setAppointmentPixError(err instanceof Error ? err.message : 'Não foi possível abrir o pagamento por cartão.')
    } finally {
      setAppointmentPixLoading(false)
    }
  }

  async function copyAppointmentPixCode() {
    if (!appointmentPixPayment?.qrCodeText) return
    try {
      await navigator.clipboard.writeText(appointmentPixPayment.qrCodeText)
      setAppointmentPixError('Código Pix copiado.')
    } catch {
      setAppointmentPixError('Não foi possível copiar automaticamente. Selecione e copie o código Pix.')
    }
  }

  async function confirmAppointmentPixPayment() {
    if (!payingAppointment) return
    setConfirmingPix(true)
    try {
      await updateStatus({
        id: payingAppointment._id,
        status: 'Confirmado',
        mpPaymentId: appointmentPixPayment?.orderId,
      })
      closeAppointmentPayment()
    } catch (err: unknown) {
      setAppointmentPixError(err instanceof Error ? err.message : 'Não foi possível confirmar o pagamento.')
    } finally {
      setConfirmingPix(false)
    }
  }

  // Botão reutilizável das ações do cliente.
  function Btn({ label, variant, disabled, onClick }: {
    label: string; variant: 'muted' | 'danger'; disabled?: boolean; onClick: () => void
  }) {
    return (
      <button
        className={`appointmentAction-btn appointmentAction-btn--${variant}`}
        disabled={disabled}
        onClick={onClick}
      >
        {label}
      </button>
    )
  }

  // Card de agendamento exibido no portal do cliente.
  function ApptCard({ appt, mode }: { appt: Appt; mode: 'upcoming' | 'history' }) {
    const realizado = isRealizado(appt)
    const statusKey = (realizado ? 'Realizado' : appt.status) as StatusKey
    const cfg = STATUS_CFG[statusKey] ?? STATUS_CFG.Concluido
    const isCancelling = cancelling === appt._id
    const isDeleting = deleting === appt._id

    return (
      <div className={`appointmentCard ${isDeleting ? 'appointmentCard--deleting' : ''}`}>
        <div className="appointmentCard-info">
          <div className="appointmentCard-header">
            <span className="appointmentCard-title">
              {(appt as Appt & { serviceNames?: string }).serviceNames || 'Serviço'}
            </span>
            <span className={`statusPill appointmentStatus ${cfg.className}`}>
              {cfg.label}
            </span>
          </div>
          <p className="appointmentCard-meta">
            {formatDate(appt.date)} às {appt.time} - {formatBRL(appt.totalPrice)}
          </p>
        </div>

        <div className="appointmentCard-actions">
          {mode === 'upcoming' ? (
            <>
              {appt.status === 'Pendente' && (
                <Btn
                  label="PAGAR"
                  variant="muted"
                  onClick={() => openAppointmentPayment(appt)}
                />
              )}
              <Btn
                label={isCancelling ? '...' : 'CANCELAR'}
                variant="danger"
                disabled={isCancelling}
                onClick={() => handleCancel(appt._id)}
              />
            </>
          ) : (
            <Btn
              label={isDeleting ? '...' : 'EXCLUIR'}
              variant="muted"
              disabled={isDeleting}
              onClick={() => handleDelete(appt._id)}
            />
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="modal-overlay active" onClick={e => e.target === e.currentTarget && onClose()}>
        <div className="modal">
          <button type="button" className="modal-close" onClick={onClose}>X</button>

          <p className="appointmentsModal-eyebrow">
            Portal do Cliente
          </p>
          <h2 className="modal-title appointmentsModal-title">Meus Agendamentos</h2>

          {!isSignedIn ? (
            <div className="appointmentsState">
              <p className="appointmentsState-text">Faça login para ver seus agendamentos.</p>
              <button className="btn-primary" onClick={() => openSignIn()}>Entrar</button>
            </div>

          ) : appointments === undefined ? (
            <div className="appointmentsState appointmentsState--loading">
              <p>Carregando agendamentos...</p>
            </div>

          ) : appointments.length === 0 ? (
            <div className="appointmentsState appointmentsState--empty">
              <p className="appointmentsState-heading">Nenhum agendamento encontrado.</p>
              <p className="appointmentsState-muted">Clique em &quot;Agendar agora&quot; para marcar seu horário!</p>
            </div>

          ) : (
            <div className="appointmentsList">
              {upcoming.length > 0 && (
                <div>
                  <AppointmentsSectionLabel label="Próximos Agendamentos" />
                  <div className="appointmentsGroup">
                    {upcoming.map(a => <ApptCard key={a._id} appt={a} mode="upcoming" />)}
                  </div>
                </div>
              )}
              {history.length > 0 && (
                <div>
                  <AppointmentsSectionLabel label="Histórico" />
                  <div className="appointmentsGroup">
                    {history.map(a => <ApptCard key={a._id} appt={a} mode="history" />)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {payingAppointment && (
        <PaymentModal
          booking={bookingFromAppointment(payingAppointment)}
          pixPayment={appointmentPixPayment}
          pixLoading={appointmentPixLoading}
          loading={confirmingPix}
          error={appointmentPixError}
          formatBRL={formatBRL}
          onClose={closeAppointmentPayment}
          onCreatePix={createAppointmentPixPayment}
          onCopyPix={copyAppointmentPixCode}
          onCardPayment={openAppointmentCardPayment}
          onAlreadyPaid={confirmAppointmentPixPayment}
        />
      )}
    </>
  )
}

