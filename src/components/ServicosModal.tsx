'use client'

import { useEffect, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'

type Service = {
  _id: Id<'services'>
  name: string
  price: number
  desc: string
  order: number
  active: boolean
}

type ServiceMode = 'normal' | 'editar' | 'excluir'
type ServiceView = 'lista' | 'form'

function formatBRL(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function ServicosModal({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<ServiceView>('lista')
  const [mode, setMode] = useState<ServiceMode>('normal')
  const [editing, setEditing] = useState<Service | null>(null)
  const [toDelete, setToDelete] = useState<Service | null>(null)
  const [busy, setBusy] = useState(false)
  const [formName, setFormName] = useState('')
  const [formPrice, setFormPrice] = useState('')
  const [formDesc, setFormDesc] = useState('')

  const services = (useQuery(api.services.list) ?? []) as Service[]
  const createSvc = useMutation(api.services.create)
  const updateSvc = useMutation(api.services.update)
  const removeSvc = useMutation(api.services.remove)
  const migrateSvc = useMutation(api.services.migrateDescToTime)

  useEffect(() => {
    migrateSvc()
  }, [migrateSvc])

  function openCreate() {
    setEditing(null)
    setFormName('')
    setFormPrice('')
    setFormDesc('')
    setView('form')
  }

  function openEdit(service: Service) {
    setEditing(service)
    setFormName(service.name)
    setFormPrice(String(service.price))
    setFormDesc(service.desc)
    setMode('normal')
    setView('form')
  }

  function backToList() {
    setView('lista')
    setMode('normal')
    setEditing(null)
    setToDelete(null)
  }

  async function handleSave() {
    const name = formName.trim()
    const price = parseFloat(formPrice.replace(',', '.'))
    const desc = formDesc.trim()

    if (!name || Number.isNaN(price) || price < 0) return

    setBusy(true)
    try {
      if (editing) {
        await updateSvc({ id: editing._id, name, price, desc })
      } else {
        await createSvc({ name, price, desc })
      }
      backToList()
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteFromForm() {
    if (!editing) return

    setBusy(true)
    try {
      await removeSvc({ id: editing._id })
      backToList()
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteConfirm() {
    if (!toDelete) return

    setBusy(true)
    try {
      await removeSvc({ id: toDelete._id })
      setToDelete(null)
      setMode('normal')
    } finally {
      setBusy(false)
    }
  }

  function toggleDeleteTarget(service: Service) {
    setToDelete(current => (current?._id === service._id ? null : service))
  }

  function toggleMode(nextMode: ServiceMode) {
    setMode(current => (current === nextMode ? 'normal' : nextMode))
    setToDelete(null)
  }

  return (
    <div className="adminModal-overlay" onClick={event => event.target === event.currentTarget && onClose()}>
      <div className="serviceAdmin-modal">
        <div className="serviceAdmin-header">
          <button className="serviceAdmin-close-btn" onClick={view === 'form' ? backToList : onClose}>
            X
          </button>
          <p className="serviceAdmin-eyebrow">Gestão de Serviços</p>
          <h3 className="serviceAdmin-title">
            {view === 'lista' ? 'Serviços' : editing ? 'Editar Serviço' : 'Novo Serviço'}
          </h3>
        </div>

        {view === 'lista' && (
          <>
            <div className="serviceAdmin-list">
              {services.map(service => {
                const checked = toDelete?._id === service._id
                const showCheck = mode === 'editar' || mode === 'excluir'

                return (
                  <div
                    key={service._id}
                    className={`serviceAdmin-item ${checked ? 'serviceAdmin-item--checked' : ''} ${
                      showCheck ? 'serviceAdmin-item--interactive' : ''
                    }`}
                    onClick={() => {
                      if (mode === 'editar') openEdit(service)
                      if (mode === 'excluir') toggleDeleteTarget(service)
                    }}
                  >
                    {showCheck && (
                      <input
                        className={`serviceAdmin-check ${mode === 'excluir' ? 'serviceAdmin-check--danger' : ''}`}
                        type="checkbox"
                        readOnly
                        checked={mode === 'editar' ? false : checked}
                      />
                    )}
                    <span className="serviceAdmin-name">{service.name}</span>
                    <span className="serviceAdmin-price">{formatBRL(service.price)}</span>
                    {service.desc && service.desc.length <= 12 && (
                      <span className="serviceAdmin-duration">{service.desc}</span>
                    )}
                  </div>
                )
              })}

              {mode === 'excluir' && toDelete && (
                <div className="serviceAdmin-deleteConfirm">
                  <p>
                    Você tem certeza que quer excluir <strong>&quot;{toDelete.name}&quot;</strong>?
                  </p>
                  <div className="serviceAdmin-confirmActions">
                    <button
                      className="serviceAdmin-confirm-btn serviceAdmin-confirm-btn--danger"
                      disabled={busy}
                      onClick={event => {
                        event.stopPropagation()
                        handleDeleteConfirm()
                      }}
                    >
                      {busy ? '...' : 'Confirmar exclusão'}
                    </button>
                    <button
                      className="serviceAdmin-confirm-btn serviceAdmin-confirm-btn--muted"
                      onClick={event => {
                        event.stopPropagation()
                        setToDelete(null)
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {mode === 'normal' && (
                <button className="serviceAdmin-add-btn" onClick={openCreate}>
                  <span>+</span>
                  Adicionar novo serviço
                </button>
              )}
            </div>

            <div className="serviceAdmin-footer">
              <FooterBtn
                label={mode === 'editar' ? 'Cancelar' : 'Editar'}
                variant="gold"
                active={mode === 'editar'}
                onClick={() => toggleMode('editar')}
              />
              <FooterBtn
                label={mode === 'excluir' ? 'Cancelar' : 'Excluir'}
                variant="danger"
                active={mode === 'excluir'}
                onClick={() => toggleMode('excluir')}
              />
            </div>
          </>
        )}

        {view === 'form' && (
          <>
            <div className="serviceAdmin-form">
              <FormField label="Nome do serviço">
                <input
                  className="serviceAdmin-input"
                  type="text"
                  value={formName}
                  onChange={event => setFormName(event.target.value)}
                  placeholder="Ex: Corte Masculino"
                />
              </FormField>

              <FormField label="Valor (R$)">
                <input
                  className="serviceAdmin-input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={formPrice}
                  onChange={event => setFormPrice(event.target.value)}
                  placeholder="Ex: 40"
                />
              </FormField>

              <FormField label="Tempo de realização">
                <input
                  className="serviceAdmin-input"
                  type="text"
                  value={formDesc}
                  onChange={event => setFormDesc(event.target.value)}
                  placeholder="Ex: 30 Min"
                />
              </FormField>
            </div>

            <div className="serviceAdmin-footer">
              {editing && (
                <FooterBtn
                  label={busy ? '...' : 'Excluir'}
                  variant="danger"
                  onClick={handleDeleteFromForm}
                  disabled={busy}
                />
              )}
              <FooterBtn
                label={busy ? '...' : 'Salvar'}
                variant="gold"
                active
                onClick={handleSave}
                disabled={busy || !formName.trim() || !formPrice}
              />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="serviceAdmin-field">
      <p>{label}</p>
      {children}
    </div>
  )
}

function FooterBtn({
  label,
  variant,
  active,
  disabled,
  onClick,
}: {
  label: string
  variant: 'gold' | 'danger'
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      className={`serviceAdmin-footer-btn serviceAdmin-footer-btn--${variant} ${
        active ? 'serviceAdmin-footer-btn--active' : ''
      }`}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  )
}
