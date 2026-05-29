import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

// Lista todos os serviços ativos, ordenados pelo campo 'order'
export const list = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("services").collect();
    return all
      .filter(s => s.active)
      .sort((a, b) => a.order - b.order);
  },
});

// Cria um novo serviço com order automático (sempre o último)
export const create = mutation({
  args: {
    name:  v.string(),
    price: v.number(),
    desc:  v.string(),
  },
  handler: async (ctx, { name, price, desc }) => {
    const all = await ctx.db.query("services").collect();
    const maxOrder = all.reduce((m, s) => Math.max(m, s.order), 0);
    return ctx.db.insert("services", { name, price, desc, active: true, order: maxOrder + 1 });
  },
});

// Atualiza nome, preço e tempo de um serviço existente
export const update = mutation({
  args: {
    id:    v.id("services"),
    name:  v.string(),
    price: v.number(),
    desc:  v.string(),
  },
  handler: async (ctx, { id, name, price, desc }) => {
    await ctx.db.patch(id, { name, price, desc });
  },
});

// Soft-delete: oculta o serviço sem apagar do banco
export const remove = mutation({
  args: { id: v.id("services") },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, { active: false });
  },
});

// Popula o banco com os serviços iniciais (rode UMA VEZ via: npx convex run services:seed)
export const seed = mutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query("services").first();
    if (existing) return "Serviços já cadastrados. Nada foi alterado.";

    const servicos = [
      { name: "Corte Masculino", price: 40, desc: "30 Min", active: true, order: 1 },
      { name: "Barba",           price: 30, desc: "20 Min", active: true, order: 2 },
      { name: "Sobrancelha",     price: 15, desc: "10 Min", active: true, order: 3 },
      { name: "Pezinho",         price: 15, desc: "15 Min", active: true, order: 4 },
      { name: "Bigode",          price: 10, desc: "10 Min", active: true, order: 5 },
      { name: "Corte + Barba",   price: 70, desc: "50 Min", active: true, order: 6 },
    ];

    for (const s of servicos) {
      await ctx.db.insert("services", s);
    }

    return `${servicos.length} serviços inseridos com sucesso!`;
  },
});

// Migra os dados antigos (desc = texto longo) para o formato "X Min"
// Executa apenas nos registros cujo desc é longo (> 12 chars)
export const migrateDescToTime = mutation({
  args: {},
  handler: async (ctx) => {
    const tempoMap: Record<string, string> = {
      "Corte Masculino": "30 Min",
      "Barba":           "20 Min",
      "Sobrancelha":     "10 Min",
      "Pezinho":         "15 Min",
      "Bigode":          "10 Min",
      "Corte + Barba":   "50 Min",
    };

    const all = await ctx.db.query("services").collect();
    let updated = 0;

    for (const svc of all) {
      // Só migra registros com desc longa (dados antigos)
      if (svc.desc.length > 12) {
        const tempo = tempoMap[svc.name] ?? "—";
        await ctx.db.patch(svc._id, { desc: tempo });
        updated++;
      }
    }

    return `${updated} serviço(s) migrado(s).`;
  },
});
