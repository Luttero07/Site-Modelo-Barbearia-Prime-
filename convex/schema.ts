import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({

  // Catálogo de serviços (substitui o array hardcoded no Modals.tsx)
  services: defineTable({
    name:   v.string(),   // "Corte Masculino"
    price:  v.number(),   // 40
    desc:   v.string(),   // "Corte moderno..."
    active: v.boolean(),  // ocultar sem precisar deletar
    order:  v.number(),   // ordem de exibição na lista
  }),

  // Tabela principal de agendamentos
  appointments: defineTable({
    clientName:  v.string(),               // nome do cliente
    clientPhone: v.string(),               // telefone
    date:        v.string(),               // "2026-05-15" (ISO)
    time:        v.string(),               // "10:00"
    serviceIds:  v.array(v.id("services")), // serviços escolhidos
    totalPrice:  v.number(),               // valor total calculado
    payment:     v.union(
                   v.literal("Pix"),
                   v.literal("Estabelecimento")
                 ),
    status:      v.union(
                   v.literal("Confirmado"),
                   v.literal("Pendente"),
                   v.literal("Cancelado"),
                   v.literal("Concluido"),
                   v.literal("Realizado"),
                   v.literal("Faltou")
                 ),
    clerkUserId: v.string(),  // ID do usuário logado no Clerk
    createdAt:   v.number(),  // Date.now()
    deletedByClient: v.optional(v.boolean()), // soft-delete: oculta do cliente, mantém no admin
    mpPaymentId: v.optional(v.string()), // ID do pagamento Mercado Pago para reembolso Pix
    mpRefundId: v.optional(v.string()), // ID do reembolso Mercado Pago
    mpRefundStatus: v.optional(v.string()),
    refundedAt: v.optional(v.number()),
  })
    .index("by_date",       ["date"])
    .index("by_date_time",  ["date", "time"])
    .index("by_clerk_user", ["clerkUserId"])
    .index("by_status",     ["status"]),

  // Horários bloqueados pelo admin (sem agendamento de cliente)
  blockedSlots: defineTable({
    date: v.string(), // "2026-05-15"
    time: v.string(), // "09:00"
  })
    .index("by_date",      ["date"])
    .index("by_date_time", ["date", "time"]),

});
