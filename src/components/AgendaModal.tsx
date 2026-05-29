'use client'

import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'

function todayISO() {
  return new Date().toISOString().split('T')[0]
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

const STATUS_SLOT: Record<string, { label: string; className: string }> = {
  Confirmado: { label: 'CONFIRMADO', className: 'agendaSlot-status--confirmado' },
  Pendente: { label: 'PENDENTE', className: 'agendaSlot-status--pendente' },
  Realizado: { label: 'REALIZADO', className: 'agendaSlot-status--realizado' },
  Faltou: { label: 'FALTOU', className: 'agendaSlot-status--faltou' },
  Bloqueado: { label: 'BLOQUEADO', className: 'agendaSlot-status--bloqueado' },
  Disponivel: { label: 'DISPONÍVEL', className: 'agendaSlot-status--disponivel' },
}

type AgendaView = 'calendar' | 'horarios'

function MonthCalendar({
  selected,
  onSelect,
  blockedDates,
  onMonthChange,
}: {
  selected: string
  onSelect: (date: string) => void
  blockedDates: Set<string>
  onMonthChange?: (yearMonth: string) => void
}) {
  const [viewYear, setViewYear] = useState(() => parseInt(selected.split('-')[0]))
  const [viewMonth, setViewMonth] = useState(() => parseInt(selected.split('-')[1]) - 1)
  const firstDay = new Date(viewYear, viewMonth, 1).getDay()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const today = todayISO()
  const cells: (number | null)[] = Array(firstDay).fill(null)

  for (let day = 1; day <= daysInMonth; day++) cells.push(day)

  function changeMonth(direction: -1 | 1) {
    const nextMonth = viewMonth + direction
    const normalizedMonth = nextMonth < 0 ? 11 : nextMonth > 11 ? 0 : nextMonth
    const nextYear = nextMonth < 0 ? viewYear - 1 : nextMonth > 11 ? viewYear + 1 : viewYear

    setViewMonth(normalizedMonth)
    setViewYear(nextYear)
    onMonthChange?.(`${nextYear}-${String(normalizedMonth + 1).padStart(2, '0')}`)
  }

  return (
    <div className="agendaCalendar">
      <div className="agendaCalendar-header">
        <button className="calendarArrow-btn" onClick={() => changeMonth(-1)}>
          ‹
        </button>
        <span>
          {MONTHS_PT[viewMonth]} {viewYear}
        </span>
        <button className="calendarArrow-btn" onClick={() => changeMonth(1)}>
          ›
        </button>
      </div>

      <div className="agendaCalendar-weekdays">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(day => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="agendaCalendar-grid">
        {cells.map((day, index) => {
          const iso = day ? toISO(viewYear, viewMonth, day) : ''
          const isSelected = iso === selected
          const isToday = iso === today
          const isPast = iso < today && iso !== ''
          const isBlocked = blockedDates.has(iso)

          return (
            <button
              key={`${iso}-${index}`}
              className={`agendaCalendar-day-btn ${isSelected ? 'agendaCalendar-day-btn--selected' : ''} ${
                isToday ? 'agendaCalendar-day-btn--today' : ''
              } ${isPast ? 'agendaCalendar-day-btn--past' : ''} ${
                isBlocked ? 'agendaCalendar-day-btn--blocked' : ''
              }`}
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

export function AgendaModal({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<AgendaView>('calendar')
  const [calDate, setCalDate] = useState(todayISO())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [viewYearMonth, setViewYearMonth] = useState(() => todayISO().slice(0, 7))

  const blockSlots = useMutation(api.schedule.blockSlots)
  const unblockSlots = useMutation(api.schedule.unblockSlots)
  const slots = useQuery(api.schedule.getSlotsForDate, { date: calDate }) ?? []
  const blockedDatesRaw = useQuery(api.schedule.getFullyBlockedDatesForMonth, { yearMonth: viewYearMonth }) ?? []
  const blockedDates = new Set(blockedDatesRaw)

  function clearMsg() {
    setMsg('')
  }

  async function handleBlockDate() {
    clearMsg()
    const hasAppt = slots.some(slot => !['Disponivel', 'Bloqueado'].includes(slot.status))

    if (hasAppt) {
      setMsg('Não é possível bloquear esta data pois já existem clientes agendados.')
      return
    }

    const allBlocked = slots.every(slot => slot.status === 'Bloqueado')
    setBusy(true)

    try {
      if (allBlocked) {
        await unblockSlots({ date: calDate, times: slots.map(slot => slot.time) })
      } else {
        await blockSlots({
          date: calDate,
          times: slots.filter(slot => slot.status === 'Disponivel').map(slot => slot.time),
        })
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleBlockSlots() {
    clearMsg()

    if (selected.size === 0) {
      setMsg('Selecione ao menos um horário.')
      return
    }

    const selectedSlots = slots.filter(slot => selected.has(slot.time))
    const hasAppt = selectedSlots.some(slot => !['Disponivel', 'Bloqueado'].includes(slot.status))

    if (hasAppt) {
      setMsg('Não é possível bloquear este horário pois já existe um cliente agendado.')
      return
    }

    const allBlocked = selectedSlots.every(slot => slot.status === 'Bloqueado')
    setBusy(true)

    try {
      if (allBlocked) {
        await unblockSlots({ date: calDate, times: selectedSlots.map(slot => slot.time) })
      } else {
        await blockSlots({
          date: calDate,
          times: selectedSlots.filter(slot => slot.status === 'Disponivel').map(slot => slot.time),
        })
      }
    } finally {
      setBusy(false)
      setSelected(new Set())
    }
  }

  function dateBlockLabel() {
    if (!slots.length) return 'Bloquear'
    const hasAppt = slots.some(slot => !['Disponivel', 'Bloqueado'].includes(slot.status))
    if (hasAppt) return 'Bloquear'
    return slots.every(slot => slot.status === 'Bloqueado') ? 'Desbloquear' : 'Bloquear'
  }

  function slotBlockLabel() {
    if (selected.size === 0) return 'Bloquear'
    const selectedSlots = slots.filter(slot => selected.has(slot.time))
    const hasAppt = selectedSlots.some(slot => !['Disponivel', 'Bloqueado'].includes(slot.status))
    if (hasAppt) return 'Bloquear'
    return selectedSlots.every(slot => slot.status === 'Bloqueado') ? 'Desbloquear' : 'Bloquear'
  }

  function toggleSlot(time: string) {
    clearMsg()
    setSelected(previous => {
      const next = new Set(previous)
      if (next.has(time)) {
        next.delete(time)
      } else {
        next.add(time)
      }
      return next
    })
  }

  return (
    <div className="adminModal-overlay" onClick={event => event.target === event.currentTarget && onClose()}>
      <div className="adminModal">
        <button className="adminModal-close-btn" onClick={onClose}>
          X
        </button>

        <p className="adminModal-eyebrow">Gestão de Agenda</p>
        <h3 className="adminModal-title">
          {view === 'calendar' ? 'Bloqueio de Agendas' : `Horários - ${calDate.split('-').reverse().join('/')}`}
        </h3>

        {view === 'calendar' && (
          <>
            <MonthCalendar
              selected={calDate}
              onSelect={date => {
                setCalDate(date)
                clearMsg()
              }}
              blockedDates={blockedDates}
              onMonthChange={setViewYearMonth}
            />

            {msg && <p className="adminModal-message">{msg}</p>}

            <div className="adminModal-actions">
              <ActionBtn
                label="Horários"
                variant="gold"
                disabled={busy}
                onClick={() => {
                  clearMsg()
                  setSelected(new Set())
                  setView('horarios')
                }}
              />
              <ActionBtn label={dateBlockLabel()} variant="blue" disabled={busy} onClick={handleBlockDate} />
            </div>
          </>
        )}

        {view === 'horarios' && (
          <>
            <div className="agendaSlots-scroll">
              <div className="agendaSlots-inner">
                {slots.map(slot => {
                  const cfg = STATUS_SLOT[slot.status] ?? STATUS_SLOT.Disponivel
                  const checked = selected.has(slot.time)

                  return (
                    <label key={slot.time} className={`agendaSlot ${checked ? 'agendaSlot--selected' : ''}`}>
                      <div className="agendaSlot-info">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSlot(slot.time)}
                        />
                        <span className="agendaSlot-time">{slot.time}</span>
                      </div>
                      <span className={`agendaSlot-status ${cfg.className}`}>{cfg.label}</span>
                    </label>
                  )
                })}
              </div>
            </div>

            {msg && <p className="adminModal-message">{msg}</p>}

            <div className="adminModal-actions adminModal-actions--compact">
              <ActionBtn
                label="Voltar"
                variant="muted"
                disabled={busy}
                onClick={() => {
                  setView('calendar')
                  clearMsg()
                  setSelected(new Set())
                }}
              />
              <ActionBtn label={slotBlockLabel()} variant="blue" disabled={busy} onClick={handleBlockSlots} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function ActionBtn({
  label,
  variant,
  disabled,
  onClick,
}: {
  label: string
  variant: 'gold' | 'blue' | 'muted'
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button className={`adminModalAction-btn adminModalAction-btn--${variant}`} disabled={disabled} onClick={onClick}>
      {label}
    </button>
  )
}
