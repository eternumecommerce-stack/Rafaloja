/**
 * Regras da jornada pós-compra por email (D0 → D20), sem nada de servidor: usadas pelo envio
 * (lib/order-email.ts, cron diário) e pela coluna "Emails" do painel (/admin/orders).
 */

/** Pedidos pagos antes desta data não entram na jornada (evita mandar a sequência para clientes antigos) */
export const JOURNEY_START = new Date("2026-12-02T00:00:00Z");

export type StepKey = "D0" | "D1" | "D4" | "D7" | "D9" | "D12" | "D15" | "D20";

/** Os 8 emails, na ordem, com o dia (contado do pagamento) e o assunto */
export const JOURNEY_STEPS: { key: StepKey; day: number; subject: string }[] = [
  { key: "D0", day: 0, subject: "Order confirmed" },
  { key: "D1", day: 1, subject: "Order in preparation" },
  { key: "D4", day: 4, subject: "Order processing update" },
  { key: "D7", day: 7, subject: "Order shipped" },
  { key: "D9", day: 9, subject: "Order in transit" },
  { key: "D12", day: 12, subject: "Delivery update" },
  { key: "D15", day: 15, subject: "Final delivery stage" },
  { key: "D20", day: 20, subject: "Order delivered" },
];
const DAY_OF = Object.fromEntries(JOURNEY_STEPS.map((s) => [s.key, s.day])) as Record<StepKey, number>;

/** Tipo do registro no histórico do pedido que marca o email como enviado */
export const eventType = (step: StepKey) => `email:${step}`;

/** O cron da Vercel roda todo dia às 15:00 UTC (vercel.json) */
export const CRON_HOUR_UTC = 15;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Qual email este pedido deve receber agora (no máximo um por rodada do cron), ou null.
 * Os emails de "preparação" (D1, D4) não saem se o pedido já foi enviado; os de "a caminho"
 * (D9, D12, D15) só depois do D7 e enquanto o pedido não foi entregue. D7 e D20 esperam o status.
 */
export function nextStep(order: { status: string; paidAt: Date | null }, sent: Set<string>, now = new Date()): StepKey | null {
  if (!order.paidAt) return null;
  const day = Math.floor((now.getTime() - order.paidAt.getTime()) / DAY_MS);
  const shipped = order.status === "SHIPPED" || order.status === "DELIVERED";
  const delivered = order.status === "DELIVERED";
  const done = (s: StepKey) => sent.has(eventType(s));

  if (delivered && day >= 20) return done("D20") ? null : "D20";
  if (delivered) return null; // entregue antes do D20: o D20 espera o dia 20; o resto não faz mais sentido

  if (shipped) {
    if (day < 7) return null;
    if (!done("D7")) return "D7";
    // Só o email "a caminho" da fase atual (sem mandar os atrasados de uma vez)
    const transit = (["D15", "D12", "D9"] as const).find((s) => day >= DAY_OF[s]);
    return transit && !done(transit) ? transit : null;
  }

  // Ainda não enviado: só os emails de preparação, cada um na sua janela
  if (day >= 1 && day < 4) return done("D1") ? null : "D1";
  if (day >= 4 && day < 7) return done("D4") ? null : "D4";
  return null;
}

export type JourneyView = {
  /** false: pago antes da jornada começar, sem email ou sem pagamento */
  inJourney: boolean;
  sent: { key: StepKey; at: string }[];
  /** Próximo email previsto: data da rodada do cron, ou o que ele está esperando */
  next: { key: StepKey; at: string | null; waiting: string | null } | null;
};

const PAID = ["PAID", "FULFILLED", "SHIPPED", "DELIVERED"];

/** Situação da jornada de um pedido, para o painel */
export function journeyView(
  order: { status: string; paidAt: Date | null; email: string | null; events: { type: string; createdAt: Date }[] },
  now = new Date(),
): JourneyView {
  const sent = JOURNEY_STEPS.flatMap((s) => {
    // O D0 enviado antes da jornada existir ficou registrado como "email"
    const e = order.events.find((ev) => ev.type === eventType(s.key) || (s.key === "D0" && ev.type === "email"));
    return e ? [{ key: s.key, at: e.createdAt.toISOString() }] : [];
  });
  const inJourney = Boolean(order.email && order.paidAt && order.paidAt >= JOURNEY_START && PAID.includes(order.status));
  if (!inJourney || !order.paidAt) return { inJourney, sent, next: null };

  const sentTypes = new Set(sent.map((s) => eventType(s.key)));
  // Simula as próximas rodadas do cron (uma por dia), sem mudar o status do pedido
  const run = new Date(now);
  run.setUTCHours(CRON_HOUR_UTC, 0, 0, 0);
  if (run <= now) run.setUTCDate(run.getUTCDate() + 1);
  for (let i = 0; i < 25; i++, run.setUTCDate(run.getUTCDate() + 1)) {
    const step = nextStep(order, sentTypes, run);
    if (step) return { inJourney, sent, next: { key: step, at: run.toISOString(), waiting: null } };
  }

  // Nenhum email pelo calendário: está esperando uma etapa no painel
  const shipped = order.status === "SHIPPED" || order.status === "DELIVERED";
  if (!shipped && !sentTypes.has(eventType("D7")))
    return { inJourney, sent, next: { key: "D7", at: null, waiting: "marcar como Enviado" } };
  if (order.status !== "DELIVERED" && !sentTypes.has(eventType("D20")))
    return { inJourney, sent, next: { key: "D20", at: null, waiting: "marcar como Entregue" } };
  return { inJourney, sent, next: null };
}
