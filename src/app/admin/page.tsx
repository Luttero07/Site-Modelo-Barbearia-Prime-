'use client'

import { Fragment, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, useUser } from '@clerk/nextjs'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { AgendaModal } from '../../components/AgendaModal'
import { ServicosModal } from '../../components/ServicosModal'

function formatBRL(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function todayISO() {
  return new Date().toISOString().split('T')[0]
}

function shiftDate(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00`)
  date.setDate(date.getDate() + days)
  return date.toISOString().split('T')[0]
}

function formatDateLabel(iso: string) {
  const [year, month, day] = iso.split('-')
  return `${day}/${month}/${year}`
}

function toISO(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

type ActionStatus = 'Confirmado' | 'Pendente' | 'Realizado' | 'Faltou'

type ApptData = {
  _id: Id<'appointments'>
  clientName: string
  clientPhone: string
  totalPrice: number
  payment: 'Pix' | 'Estabelecimento'
  status: string
  serviceNames?: string
}

type ScheduleRow = {
  time: string
  status: string
  appointment: ApptData | null
}

const STATUS_CFG: Record<string, { label: string; className: string }> = {
  Confirmado: { label: 'CONFIRMADO', className: 'statusPill--confirmado' },
  Pendente: { label: 'PENDENTE', className: 'statusPill--pendente' },
  Realizado: { label: 'REALIZADO', className: 'statusPill--realizado' },
  Faltou: { label: 'FALTOU', className: 'statusPill--faltou' },
  Bloqueado: { label: 'BLOQUEADO', className: 'statusPill--bloqueado' },
  Disponivel: { label: 'DISPONÍVEL', className: 'statusPill--disponivel' },
}

function tableTextClass(kind: 'time' | 'name' | 'service' | 'phone' | 'payment' | 'value', appointment: ApptData | null) {
  if (kind === 'time') return 'adminTable-text adminTable-text--time'
  if (!appointment) return 'adminTable-text adminTable-text--empty'
  if (kind === 'name') return 'adminTable-text adminTable-text--name'
  if (kind === 'payment') {
    return `adminTable-text adminTable-text--payment ${
      appointment.payment === 'Pix' ? 'adminTable-text--pix' : 'adminTable-text--local'
    }`
  }
  if (kind === 'value') return 'adminTable-text adminTable-text--value'
  return 'adminTable-text'
}

export default function AdminPage() {
  const { user, isLoaded } = useUser()
  const { getToken } = useAuth()
  const router = useRouter()
  const isAdmin = user?.publicMetadata?.role === 'admin'

  const [selectedDate, setSelectedDate] = useState(todayISO())
  const [updating, setUpdating] = useState<string | null>(null)
  const [actionAppt, setActionAppt] = useState<ApptData | null>(null)
  const [showAgenda, setShowAgenda] = useState(false)
  const [showServicos, setShowServicos] = useState(false)
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [togglingSlot, setTogglingSlot] = useState<string | null>(null)
  const [expandedRow, setExpandedRow] = useState<string | null>(null)

  const updateStatus = useMutation(api.appointments.updateStatus)
  const blockSlots = useMutation(api.schedule.blockSlots)
  const unblockSlots = useMutation(api.schedule.unblockSlots)
  const schedule = useQuery(api.schedule.getScheduleForDate, { date: selectedDate })

  useEffect(() => {
    if (isLoaded && user !== undefined && !isAdmin) router.replace('/')
  }, [isLoaded, isAdmin, user, router])

  if (!isLoaded) {
    return <div className="adminLoading-state">Verificando acesso...</div>
  }

  if (!isAdmin) return null

  const rows = (schedule ?? []) as ScheduleRow[]
  const apptRows = rows.filter(row => row.appointment !== null)
  const totalAgendamentos = apptRows.length
  const faturamentoPrevisto = apptRows.reduce((sum, row) => sum + (row.appointment?.totalPrice ?? 0), 0)
  const pagamentosPix = apptRows
    .filter(row => row.status === 'Realizado' && row.appointment?.payment === 'Pix')
    .reduce((sum, row) => sum + (row.appointment?.totalPrice ?? 0), 0)
  const aReceberLocal = apptRows
    .filter(row => row.status === 'Realizado' && row.appointment?.payment === 'Estabelecimento')
    .reduce((sum, row) => sum + (row.appointment?.totalPrice ?? 0), 0)
  const lucroTotal = apptRows
    .filter(row => row.status === 'Realizado')
    .reduce((sum, row) => sum + (row.appointment?.totalPrice ?? 0), 0)

  async function handleStatus(id: Id<'appointments'>, status: ActionStatus | 'Cancelado') {
    setUpdating(id)
    try {
      if (status === 'Cancelado') {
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
            requesterIsAdmin: isAdmin,
          }),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(data.message || 'Não foi possível cancelar este agendamento.')
        }
      } else {
        await updateStatus({ id, status })
      }
      setActionAppt(null)
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : 'Não foi possível atualizar este agendamento.')
    } finally {
      setUpdating(null)
    }
  }

  async function handleToggleSlot(time: string, currentStatus: string) {
    setTogglingSlot(time)
    try {
      if (currentStatus === 'Disponivel') {
        await blockSlots({ date: selectedDate, times: [time] })
      } else if (currentStatus === 'Bloqueado') {
        await unblockSlots({ date: selectedDate, times: [time] })
      }
    } finally {
      setTogglingSlot(null)
    }
  }

  return (
    <section className="admin-dashboard" id="admin">
      <div className="container">
        {/* Cabeçalho do painel administrativo. */}
        <div className="section-title">
          <h2>Painel do barbeiro</h2>
          <p className="adminDashboard-subtitle">
            Bem-vindo, <strong>{user?.firstName ?? 'barbeiro'}</strong>! Gerencie sua agenda e faturamento.
          </p>
        </div>

        {/* Navegação de data da agenda. */}
        <div className="adminDateNav">
          <DateNavButton onClick={() => setSelectedDate(date => shiftDate(date, -1))}>‹ Anterior</DateNavButton>
          <div className="adminDateNav-pickerWrap">
            <button
              type="button"
              className="adminDateNav-current-btn"
              onClick={() => setShowDatePicker(open => !open)}
            >
              <span>{formatDateLabel(selectedDate)}</span>
            </button>
            {showDatePicker && (
              <AdminDatePicker
                selected={selectedDate}
                onSelect={date => {
                  setSelectedDate(date)
                  setShowDatePicker(false)
                }}
              />
            )}
          </div>
          <DateNavButton onClick={() => setSelectedDate(date => shiftDate(date, 1))}>Próximo ›</DateNavButton>
        </div>

        {/* Indicadores financeiros e operacionais do dia. */}
        <div className="dashboard-cards adminDashboard-cards">
          <DashCard title="Agendamentos hoje" value={String(totalAgendamentos)} />
          <DashCard title="Faturamento previsto" value={formatBRL(faturamentoPrevisto)} />
          <DashCard title="Pagamentos Pix" value={formatBRL(pagamentosPix)} />
          <DashCard title="A receber no local" value={formatBRL(aReceberLocal)} />
          <DashCard title="Lucro total" value={formatBRL(lucroTotal)} highlight />
        </div>

        {schedule === undefined ? (
          <div className="adminDashboard-loading">
            <p>Carregando agenda...</p>
          </div>
        ) : (
          <div className="adminTable-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="adminTable-col--time">Horário</th>
                  <th className="adminTable-col--client">Cliente</th>
                  <th className="adminTable-col--service">Serviço</th>
                  <th className="adminTable-col--phone">Telefone</th>
                  <th className="adminTable-col--payment">Pagamento</th>
                  <th className="adminTable-col--value">Valor</th>
                  <th className="adminTable-col--status">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const cfg = STATUS_CFG[row.status]
                  const appt = row.appointment
                  const canAct = row.status === 'Confirmado' || row.status === 'Pendente'
                  const isSlotToggle = row.status === 'Disponivel' || row.status === 'Bloqueado'
                  const clickable = canAct || isSlotToggle
                  const isToggling = togglingSlot === row.time
                  const title = canAct
                    ? 'Clique para atualizar status'
                    : isSlotToggle
                      ? 'Clique para bloquear/desbloquear'
                      : undefined

                  return (
                    <Fragment key={row.time}>
                    <tr
                      className={`adminTable-row ${!appt ? 'adminTable-row--empty' : ''} ${
                        appt && updating === appt._id ? 'adminTable-row--updating' : ''
                      }`}
                      aria-expanded={expandedRow === row.time}
                      onClick={() => setExpandedRow(current => (current === row.time ? null : row.time))}
                    >
                      <td className={`${tableTextClass('time', appt)} adminTable-col--time`}>{row.time}</td>
                      <td className={`${tableTextClass('name', appt)} adminTable-col--client`}>{appt?.clientName ?? '—'}</td>
                      <td className={`${tableTextClass('service', appt)} adminTable-col--service`}>{appt?.serviceNames ?? '—'}</td>
                      <td className={`${tableTextClass('phone', appt)} adminTable-col--phone`}>{appt?.clientPhone ?? '—'}</td>
                      <td className={`${tableTextClass('payment', appt)} adminTable-col--payment`}>
                        {appt ? (appt.payment === 'Pix' ? 'Pix' : 'Local') : '—'}
                      </td>
                      <td className={`${tableTextClass('value', appt)} adminTable-col--value`}>
                        {appt ? formatBRL(appt.totalPrice) : '—'}
                      </td>
                      <td className="adminTable-col--status">
                        {cfg ? (
                          <span
                            className={`statusPill ${cfg.className} ${clickable ? 'statusPill--clickable' : ''} ${
                              isToggling ? 'statusPill--loading' : ''
                            }`}
                            onClick={event => {
                              event.stopPropagation()
                              if (canAct && appt) setActionAppt(appt)
                              if (isSlotToggle) handleToggleSlot(row.time, row.status)
                            }}
                            title={title}
                          >
                            {isToggling ? '...' : cfg.label}
                          </span>
                        ) : (
                          <span className="adminTable-text adminTable-text--empty">{row.status}</span>
                        )}
                      </td>
                    </tr>
                    <tr className={`adminTable-detailsRow ${expandedRow === row.time ? 'adminTable-detailsRow--open' : ''}`}>
                      <td colSpan={7}>
                        {appt ? (
                          <div className="adminTable-details">
                            <span><strong>Serviço</strong><em className="adminTable-detailValue">{appt.serviceNames ?? '—'}</em></span>
                            <span><strong>Telefone</strong><em className="adminTable-detailValue">{appt.clientPhone}</em></span>
                            <span><strong>Pagamento</strong><em className="adminTable-detailValue">{appt.payment === 'Pix' ? 'Pix' : 'Local'}</em></span>
                            <span><strong>Valor</strong><em className="adminTable-detailValue">{formatBRL(appt.totalPrice)}</em></span>
                            {cfg && (
                              <span className="adminTable-detailStatus">
                                <strong>Status</strong>
                                <span
                                  className={`statusPill ${cfg.className} ${clickable ? 'statusPill--clickable' : ''} ${
                                    isToggling ? 'statusPill--loading' : ''
                                  }`}
                                  onClick={event => {
                                    event.stopPropagation()
                                    if (canAct && appt) setActionAppt(appt)
                                  }}
                                  title={canAct ? 'Clique para atualizar status' : undefined}
                                >
                                  {isToggling ? '...' : cfg.label}
                                </span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="adminTable-detailsEmpty">Nenhum agendamento neste horário.</p>
                        )}
                      </td>
                    </tr>
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Ações de gestão do painel. */}
        <div className="adminManagement-actions">
          <MgmtBtn label="Agendas" onClick={() => setShowAgenda(true)} />
          <MgmtBtn label="Serviços" onClick={() => setShowServicos(true)} />
        </div>
      </div>

      {actionAppt && (
        <div className="adminAction-overlay" onClick={event => event.target === event.currentTarget && setActionAppt(null)}>
          <div className="adminAction-modal">
            <button className="adminAction-close-btn" onClick={() => setActionAppt(null)}>
              X
            </button>
            <p className="adminAction-eyebrow">Atualizar status</p>
            <h3 className="adminAction-title">{actionAppt.clientName}</h3>
            <p className="adminAction-meta">
              {actionAppt.serviceNames ?? 'Serviço'} · {formatBRL(actionAppt.totalPrice)}
            </p>
            <p className={`adminAction-payment ${actionAppt.payment === 'Pix' ? 'adminAction-payment--pix' : ''}`}>
              Pagamento: {actionAppt.payment === 'Pix' ? 'Pix' : 'No local'}
            </p>
            <div className="adminAction-buttons">
              <ModalBtn label="Marcar como Realizado" variant="realizado" disabled={!!updating} onClick={() => handleStatus(actionAppt._id, 'Realizado')} />
              <ModalBtn label="Marcar como Falta" variant="faltou" disabled={!!updating} onClick={() => handleStatus(actionAppt._id, 'Faltou')} />
              <ModalBtn
                label="Cancelar agendamento"
                variant="cancelar"
                disabled={!!updating}
                onClick={() => {
                  if (window.confirm(`Cancelar agendamento de ${actionAppt.clientName}?`)) {
                    handleStatus(actionAppt._id, 'Cancelado')
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}

      {showAgenda && <AgendaModal onClose={() => setShowAgenda(false)} />}
      {showServicos && <ServicosModal onClose={() => setShowServicos(false)} />}
    </section>
  )
}

function DashCard({ title, value, highlight }: { title: string; value: string; highlight?: boolean }) {
  return (
    <div className={`dashboard-card ${highlight ? 'dashboard-card--highlight' : ''}`}>
      <h3>{title}</h3>
      <strong>{value}</strong>
    </div>
  )
}

function ModalBtn({
  label,
  variant,
  disabled,
  onClick,
}: {
  label: string
  variant: 'realizado' | 'faltou' | 'cancelar'
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      className={`adminAction-btn adminAction-btn--${variant}`}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

function MgmtBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="adminManagement-btn" onClick={onClick}>
      {label}
    </button>
  )
}

function DateNavButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button className="adminDateNav-btn" onClick={onClick}>
      {children}
    </button>
  )
}

function AdminDatePicker({ selected, onSelect }: { selected: string; onSelect: (date: string) => void }) {
  const [viewYear, setViewYear] = useState(() => Number(selected.split('-')[0]))
  const [viewMonth, setViewMonth] = useState(() => Number(selected.split('-')[1]) - 1)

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
    <div className="adminCalendar">
      <div className="adminCalendar-header">
        <button type="button" className="calendarArrow-btn" onClick={previousMonth}>
          ‹
        </button>
        <strong>
          {MONTHS_PT[viewMonth]} {viewYear}
        </strong>
        <button type="button" className="calendarArrow-btn" onClick={nextMonth}>
          ›
        </button>
      </div>

      <div className="adminCalendar-weekdays">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'].map(day => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="adminCalendar-grid">
        {cells.map((day, index) => {
          const iso = day ? toISO(viewYear, viewMonth, day) : ''
          const isSelected = iso === selected

          return (
            <button
              key={`${iso}-${index}`}
              className={`adminCalendar-day-btn ${isSelected ? 'adminCalendar-day-btn--selected' : ''}`}
              disabled={!day}
              onClick={() => day && onSelect(iso)}
            >
              {day || ''}
            </button>
          )
        })}
      </div>
    </div>
  )
}
