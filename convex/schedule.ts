import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

// Horários fixos da barbearia
export const SLOT_TIMES = ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'];

// ─── Agenda completa por data (admin) ─────────────────────────────────────────
// Retorna TODOS os horários do dia com status: appointment, Bloqueado ou Disponivel
export const getScheduleForDate = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const [allAppts, blocked] = await Promise.all([
      ctx.db.query("appointments").withIndex("by_date", q => q.eq("date", date)).collect(),
      ctx.db.query("blockedSlots").withIndex("by_date", q => q.eq("date", date)).collect(),
    ]);

    const blockedSet = new Set(blocked.map(b => b.time));
    // Apenas agendamentos ativos (não cancelados)
    const active = allAppts.filter(a => a.status !== "Cancelado");

    return await Promise.all(
      SLOT_TIMES.map(async (time) => {
        const appt = active.find(a => a.time === time);
        if (appt) {
          const svcs = await Promise.all(appt.serviceIds.map(id => ctx.db.get(id)));
          const serviceNames = svcs.filter(Boolean).map(s => s!.name).join(" + ");
          return { time, status: appt.status as string, appointment: { ...appt, serviceNames } };
        }
        if (blockedSet.has(time)) return { time, status: "Bloqueado", appointment: null };
        return { time, status: "Disponivel", appointment: null };
      })
    );
  },
});

// ─── Slots simples por data (para o modal de agenda) ─────────────────────────
// Retorna apenas { time, status } para cada horário — mais leve para o modal
export const getSlotsForDate = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const [allAppts, blocked] = await Promise.all([
      ctx.db.query("appointments").withIndex("by_date", q => q.eq("date", date)).collect(),
      ctx.db.query("blockedSlots").withIndex("by_date", q => q.eq("date", date)).collect(),
    ]);
    const blockedSet = new Set(blocked.map(b => b.time));
    const active = allAppts.filter(a => a.status !== "Cancelado");

    return SLOT_TIMES.map(time => {
      const appt = active.find(a => a.time === time);
      if (appt) return { time, status: appt.status as string };
      if (blockedSet.has(time)) return { time, status: "Bloqueado" };
      return { time, status: "Disponivel" };
    });
  },
});

// ─── Bloquear horários específicos ───────────────────────────────────────────
export const blockSlots = mutation({
  args: { date: v.string(), times: v.array(v.string()) },
  handler: async (ctx, { date, times }) => {
    for (const time of times) {
      const exists = await ctx.db
        .query("blockedSlots")
        .withIndex("by_date_time", q => q.eq("date", date).eq("time", time))
        .first();
      if (!exists) await ctx.db.insert("blockedSlots", { date, time });
    }
  },
});

// ─── Desbloquear horários específicos ────────────────────────────────────────
export const unblockSlots = mutation({
  args: { date: v.string(), times: v.array(v.string()) },
  handler: async (ctx, { date, times }) => {
    for (const time of times) {
      const slot = await ctx.db
        .query("blockedSlots")
        .withIndex("by_date_time", q => q.eq("date", date).eq("time", time))
        .first();
      if (slot) await ctx.db.delete(slot._id);
    }
  },
});

// ─── Datas totalmente bloqueadas no mês (para colorir o calendário) ────────────
// Retorna array "YYYY-MM-DD" onde TODOS os SLOT_TIMES estão bloqueados e sem agendamentos ativos
export const getFullyBlockedDatesForMonth = query({
  args: { yearMonth: v.string() }, // ex: "2026-05"
  handler: async (ctx, { yearMonth }) => {
    const from = yearMonth + "-01";
    const to   = yearMonth + "-31";

    const [blocked, appts] = await Promise.all([
      ctx.db.query("blockedSlots")
        .filter(q => q.and(q.gte(q.field("date"), from), q.lte(q.field("date"), to)))
        .collect(),
      ctx.db.query("appointments")
        .filter(q => q.and(
          q.gte(q.field("date"), from),
          q.lte(q.field("date"), to),
          q.neq(q.field("status"), "Cancelado"),
        ))
        .collect(),
    ]);

    const apptDates = new Set(appts.map(a => a.date));

    const byDate = new Map<string, Set<string>>();
    for (const b of blocked) {
      if (!byDate.has(b.date)) byDate.set(b.date, new Set());
      byDate.get(b.date)!.add(b.time);
    }

    const result: string[] = [];
    for (const [date, times] of byDate.entries()) {
      if (!apptDates.has(date) && SLOT_TIMES.every(t => times.has(t))) result.push(date);
    }
    return result;
  },
});
