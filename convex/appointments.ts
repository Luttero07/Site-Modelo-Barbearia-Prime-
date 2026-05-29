import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

// Criar um novo agendamento (verifica conflito de horário atomicamente)
export const create = mutation({
  args: {
    clientName:  v.string(),
    clientPhone: v.string(),
    date:        v.string(),
    time:        v.string(),
    serviceIds:  v.array(v.id("services")),
    totalPrice:  v.number(),
    payment:     v.union(v.literal("Pix"), v.literal("Estabelecimento")),
    clerkUserId: v.string(),
    mpPaymentId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Verifica se o horário já está ocupado
    const conflito = await ctx.db
      .query("appointments")
      .withIndex("by_date_time", q =>
        q.eq("date", args.date).eq("time", args.time)
      )
      .filter(q => q.neq(q.field("status"), "Cancelado"))
      .first();

    if (conflito) {
      throw new Error("Este horário já está reservado. Escolha outro horário.");
    }

    return ctx.db.insert("appointments", {
      ...args,
      status:    args.payment === "Pix" ? "Confirmado" : "Pendente",
      createdAt: Date.now(),
    });
  },
});

// Listar agendamentos do usuário logado — inclui nomes dos serviços resolvidos
export const myAppointments = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx, { clerkUserId }) => {
    const appointments = await ctx.db
      .query("appointments")
      .withIndex("by_clerk_user", q => q.eq("clerkUserId", clerkUserId))
      .order("desc")
      .collect();

    // Exclui registros que o cliente marcou como removidos do histórico
    const visible = appointments.filter(a => !a.deletedByClient);

    // Enriquece cada agendamento com os nomes dos serviços
    return Promise.all(
      visible.map(async (appt) => {
        const services = await Promise.all(appt.serviceIds.map(id => ctx.db.get(id)));
        const serviceNames = services
          .filter(Boolean)
          .map(s => s!.name)
          .join(" + ");
        return { ...appt, serviceNames };
      })
    );
  },
});

// Listar todos os agendamentos — para o painel admin (sem filtro de data)
export const listAll = query({
  args: {},
  handler: async (ctx) => {
    return ctx.db
      .query("appointments")
      .order("desc")
      .collect();
  },
});

// Listar agendamentos por data — para o painel admin com seletor de dia
// Exclui Cancelados e resolve nomes dos serviços
export const listByDate = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const appointments = await ctx.db
      .query("appointments")
      .withIndex("by_date", q => q.eq("date", date))
      .collect();

    // Filtra apenas os status visíveis no painel do barbeiro
    const VISIBLE = ["Confirmado", "Pendente", "Realizado", "Faltou"];
    const filtered = appointments.filter(a => VISIBLE.includes(a.status));

    // Ordena por horário (string "HH:MM" ordena lexicograficamente)
    filtered.sort((a, b) => a.time.localeCompare(b.time));

    // Enriquece com nomes dos serviços
    return Promise.all(
      filtered.map(async (appt) => {
        const services = await Promise.all(appt.serviceIds.map(id => ctx.db.get(id)));
        const serviceNames = services
          .filter(Boolean)
          .map(s => s!.name)
          .join(" + ");
        return { ...appt, serviceNames };
      })
    );
  },
});

// Atualizar status de um agendamento — ação do admin
export const updateStatus = mutation({
  args: {
    id:     v.id("appointments"),
    status: v.union(
      v.literal("Confirmado"),
      v.literal("Pendente"),
      v.literal("Cancelado"),
      v.literal("Concluido"),
      v.literal("Realizado"),
      v.literal("Faltou")
    ),
    mpPaymentId: v.optional(v.string()),
  },
  handler: async (ctx, { id, status, mpPaymentId }) => {
    await ctx.db.patch(id, { status, ...(mpPaymentId ? { mpPaymentId } : {}) });
  },
});

export const getRefundCandidate = query({
  args: {
    id: v.id("appointments"),
    requesterClerkUserId: v.string(),
    isAdmin: v.boolean(),
  },
  handler: async (ctx, { id, requesterClerkUserId, isAdmin }) => {
    const appt = await ctx.db.get(id);
    if (!appt) return null;
    if (!isAdmin && appt.clerkUserId !== requesterClerkUserId) return null;

    return {
      _id: appt._id,
      clientName: appt.clientName,
      clerkUserId: appt.clerkUserId,
      payment: appt.payment,
      status: appt.status,
      totalPrice: appt.totalPrice,
      mpPaymentId: appt.mpPaymentId,
      mpRefundId: appt.mpRefundId,
    };
  },
});

export const markCancelledAfterRefund = mutation({
  args: {
    id: v.id("appointments"),
    mpPaymentId: v.optional(v.string()),
    mpRefundId: v.optional(v.string()),
    mpRefundStatus: v.optional(v.string()),
    refundedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const appt = await ctx.db.get(args.id);
    if (!appt) throw new Error("Agendamento não encontrado.");
    if (appt.status === "Concluido" || appt.status === "Realizado") {
      throw new Error("Este agendamento não pode ser cancelado.");
    }

    await ctx.db.patch(args.id, {
      status: "Cancelado",
      ...(args.mpPaymentId ? { mpPaymentId: args.mpPaymentId } : {}),
      ...(args.mpRefundId ? { mpRefundId: args.mpRefundId } : {}),
      ...(args.mpRefundStatus ? { mpRefundStatus: args.mpRefundStatus } : {}),
      ...(args.refundedAt ? { refundedAt: args.refundedAt } : {}),
    });
  },
});

// Cancelar um agendamento — ação do próprio cliente
export const cancel = mutation({
  args: { id: v.id("appointments") },
  handler: async (ctx, { id }) => {
    const appt = await ctx.db.get(id);
    if (!appt) throw new Error("Agendamento não encontrado.");
    if (appt.status === "Cancelado" || appt.status === "Concluido") {
      throw new Error("Este agendamento não pode ser cancelado.");
    }
    if (appt.payment === "Pix" && !appt.mpRefundId) {
      throw new Error("Agendamentos pagos por Pix devem ser cancelados pelo fluxo de reembolso.");
    }
    await ctx.db.patch(id, { status: "Cancelado" });
  },
});

// Retorna os horários já ocupados para uma data específica
// Usado pelo modal de agendamento para ocultar slots indisponíveis
export const getBookedTimesForDate = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    if (!date) return [];
    const [appointments, blocked] = await Promise.all([
      ctx.db.query("appointments")
        .withIndex("by_date", q => q.eq("date", date))
        .filter(q => q.neq(q.field("status"), "Cancelado"))
        .collect(),
      ctx.db.query("blockedSlots")
        .withIndex("by_date", q => q.eq("date", date))
        .collect(),
    ]);
    const apptTimes    = appointments.map(a => a.time);
    const blockedTimes = blocked.map(b => b.time);
    return [...new Set([...apptTimes, ...blockedTimes])];
  },
});

// Remover agendamento do histórico do cliente — soft delete
// O registro permanece no banco e no painel admin; apenas fica oculto para o cliente.
export const deleteAppointment = mutation({
  args: { id: v.id("appointments") },
  handler: async (ctx, { id }) => {
    const appt = await ctx.db.get(id);
    if (!appt) throw new Error("Agendamento não encontrado.");
    // Soft delete: oculta do cliente, mantém visível no painel admin
    await ctx.db.patch(id, { deletedByClient: true });
  },
});
