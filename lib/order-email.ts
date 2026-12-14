import "server-only";
import { db } from "@/lib/db";
import { brand, customerService } from "@/lib/store";
import type { Prisma } from "@/lib/generated/prisma/client";
import { eventType, JOURNEY_START, nextStep, type StepKey } from "@/lib/order-journey";

export { JOURNEY_START, nextStep, type StepKey };

/**
 * Jornada pós-compra por email (8 emails, D0 → D20), enviada pelo Resend (https://resend.com).
 *
 * - D0 sai na hora em que o pagamento é confirmado (lib/checkout.ts → markOrderPaid).
 * - Os outros saem pelo cron diário (app/api/cron/order-journey), contando os dias desde o pagamento.
 * - Emails que afirmam um fato só saem quando o status do pedido no painel confirma:
 *   D7 ("enviado") e D9–D15 ("a caminho") pedem o pedido marcado como Enviado; D20 pede Entregue.
 * - Cada email sai uma vez só por pedido: o envio fica registrado no histórico do pedido
 *   (OrderEvent type "email:D7" etc.) e o Resend recebe uma chave de idempotência.
 *
 * Remetente: support@footcarestivon.shop. As respostas caem na caixa da Hostinger.
 * Sem RESEND_API_KEY no .env, nada é enviado e a compra segue normal.
 */

const ENDPOINT = "https://api.resend.com/emails";
const FROM = process.env.ORDER_EMAIL_FROM || `${brand.name} <${customerService.email}>`;
const TEAM = `The ${brand.name} Team`;

type Order = Prisma.OrderGetPayload<{ include: { items: true } }>;

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (n: number) => `$${n.toFixed(2)}`;
const siteUrl = () => (process.env.BETTER_AUTH_URL ?? "https://www.footcarestivon.shop").replace(/\/$/, "");
const orderNo = (o: Order) => String(o.number).padStart(4, "0");
const firstName = (o: Order) => o.customerName?.trim().split(/\s+/)[0] || "";
const trackUrl = (o: Order) => `${siteUrl()}/pages/track-your-order?order=${orderNo(o)}`;

const p = (text: string) => `<p style="margin:0 0 14px;line-height:1.55">${text}</p>`;
const button = (href: string, label: string) =>
  `<p style="margin:22px 0"><a href="${esc(href)}" style="display:inline-block;background:#2d5b8f;color:#fff;text-decoration:none;padding:12px 22px;border-radius:5px;font-weight:600">${esc(label)}</a></p>`;

/** Caixa com o "código de rastreio" da loja: número do pedido + link da área de rastreio */
const trackingBox = (o: Order) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;background:#f3f6fa;border-radius:6px">
<tr><td style="padding:16px 18px;font-size:14px;line-height:1.6">
  <div style="color:#707070">Tracking code</div>
  <div style="font-size:20px;font-weight:700;letter-spacing:1px">#${orderNo(o)}</div>
  <div style="color:#444;margin-top:6px">To track it, open the link below and enter the email you used to place your order.</div>
</td></tr>
</table>
${button(trackUrl(o), "Track your order")}`;

/** Página de rastreio da transportadora, já com o código (Other = 17track, que rastreia qualquer uma) */
function carrierLink(carrier: string | null, code: string) {
  const c = encodeURIComponent(code);
  switch ((carrier ?? "").toUpperCase()) {
    case "USPS":
      return { name: "USPS", url: `https://tools.usps.com/go/TrackConfirmAction?tLabels=${c}` };
    case "UPS":
      return { name: "UPS", url: `https://www.ups.com/track?tracknum=${c}` };
    case "FEDEX":
      return { name: "FedEx", url: `https://www.fedex.com/fedextrack/?trknbr=${c}` };
    case "DHL":
      return { name: "DHL", url: `https://www.dhl.com/us-en/home/tracking/tracking-express.html?tracking-id=${c}` };
    default:
      return { name: carrier && carrier.toLowerCase() !== "other" ? carrier : "", url: `https://t.17track.net/en#nums=${c}` };
  }
}

/**
 * Bloco extra só para pedidos com código da transportadora preenchido no painel:
 * o cliente também pode rastrear direto na transportadora. Sem código, não aparece nada.
 */
function carrierBox(o: Order) {
  const code = o.trackingNumber?.trim();
  if (!code) return "";
  const { name, url } = carrierLink(o.trackingCarrier, code);
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 4px;border:1px solid #e3e8ef;border-radius:6px">
<tr><td style="padding:16px 18px;font-size:14px;line-height:1.6">
  <div style="font-weight:700">You can also track your package directly with the carrier.</div>
  ${name ? `<div style="color:#444;margin-top:6px">Carrier: <strong>${esc(name)}</strong></div>` : ""}
  <div style="color:#444">Tracking number: <strong style="letter-spacing:0.5px">${esc(code)}</strong></div>
</td></tr>
</table>
${button(url, name ? `Track on ${name}` : "Track with the carrier")}`;
}

function summary(o: Order) {
  const rows = o.items
    .map((i) => {
      const [title, variant] = i.title.split(" — ");
      return `<tr>
  <td style="padding:10px 0;border-bottom:1px solid #eee">
    <div style="font-weight:600">${esc(title)}${i.quantity > 1 ? ` × ${i.quantity}` : ""}</div>
    ${variant ? `<div style="color:#707070;font-size:13px">${esc(variant)}</div>` : ""}
  </td>
  <td style="padding:10px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${money(i.unitPrice.toNumber() * i.quantity)}</td>
</tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0 6px;font-size:14px">
${rows}
<tr><td style="padding:10px 0">Shipping</td><td style="padding:10px 0;text-align:right">Free</td></tr>
<tr><td style="padding:10px 0;font-weight:700">Total</td><td style="padding:10px 0;text-align:right;font-weight:700">${money(o.subtotal.toNumber())} USD</td></tr>
</table>`;
}

function layout(o: Order, heading: string, body: string) {
  return `<!DOCTYPE html>
<html><body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#011618">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:8px;padding:28px">
<tr><td style="font-size:15px">
  <div style="font-size:22px;font-weight:700;letter-spacing:3px">${esc(brand.wordmark)}</div>
  <h1 style="font-size:20px;margin:24px 0 6px">${esc(heading)}</h1>
  <p style="margin:0 0 18px;color:#707070;font-size:13px">Order #${orderNo(o)}</p>
  ${body}
  <p style="margin:26px 0 0;font-size:13px;color:#707070">Need help? Just reply to this email or write to <a href="mailto:${esc(customerService.email)}" style="color:#2d5b8f">${esc(customerService.email)}</a>.<br>${esc(TEAM)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

const hello = (o: Order) => p(firstName(o) ? `Hello ${esc(firstName(o))},` : "Hello,");

/**
 * Os 8 emails, adaptados da jornada pós-venda para a Stivon: só em inglês, sem cupons,
 * "código de rastreio" = número do pedido + área de rastreio da loja.
 */
const STEPS: Record<StepKey, { day: number; subject: string; heading: string; body: (o: Order) => string }> = {
  D0: {
    day: 0,
    subject: "Order confirmed",
    heading: "Order confirmed",
    body: (o) =>
      hello(o) +
      p("Your order has been successfully placed.") +
      p("We are now preparing it for shipment. You will receive your tracking code within the next few days.") +
      summary(o),
  },
  D1: {
    day: 1,
    subject: "Order in preparation",
    heading: "Your order is being prepared",
    body: (o) =>
      hello(o) +
      p("Your order is currently being processed and prepared for shipment.") +
      p("Your tracking code will be sent to you within the next few days."),
  },
  D4: {
    day: 4,
    subject: "Order processing update",
    heading: "Final stage of preparation",
    body: (o) =>
      hello(o) +
      p("Your order is in the final stage of preparation and is getting ready to leave our distribution center.") +
      p("You will receive your tracking code shortly."),
  },
  D7: {
    day: 7,
    subject: "Order shipped",
    heading: "Your order has been shipped",
    body: (o) =>
      hello(o) +
      p("Good news: your order has been shipped.") +
      trackingBox(o) +
      carrierBox(o) +
      p("Tracking updates may take a few days to appear."),
  },
  D9: {
    day: 9,
    subject: "Order in transit",
    heading: "Your order is on its way",
    body: (o) =>
      hello(o) +
      p("Your order is on its way and is now in transit.") +
      p("Tracking updates may take a few days to reflect new movements.") +
      button(trackUrl(o), "Track your order") +
      carrierBox(o),
  },
  D12: {
    day: 12,
    subject: "Delivery update",
    heading: "Delivery update",
    body: (o) =>
      hello(o) +
      p("Your order is currently progressing through the logistics network.") +
      p("At this stage, it may go through intermediate processing before final delivery, and tracking updates may take a few days to reflect this stage.") +
      p("Most orders are delivered within the expected timeframe. If you need any assistance, our support team is here to help.") +
      button(trackUrl(o), "Track your order") +
      carrierBox(o),
  },
  D15: {
    day: 15,
    subject: "Final delivery stage",
    heading: "Final delivery stage",
    body: (o) =>
      hello(o) +
      p("Your order is in the final stage of delivery.") +
      p("Local carrier handling may vary depending on your area. Please keep an eye on your tracking for the final updates.") +
      button(trackUrl(o), "Track your order") +
      carrierBox(o),
  },
  D20: {
    day: 20,
    subject: "Order delivered",
    heading: "Your order has been delivered",
    body: (o) =>
      hello(o) +
      p("Your order has been delivered. We hope you enjoy your new shoes!") +
      p("If you need any support, please contact us. We'll be pleased to assist you."),
  },
};

async function sendStep(order: Order, step: StepKey, to?: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { skipped: true as const };
  if (!order.email) return { error: "order without email" };

  const s = STEPS[step];
  const html = layout(order, s.heading, s.body(order));
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
      // O mesmo email nunca sai duas vezes para o mesmo pedido
      "Idempotency-Key": to ? `journey-test-${step}-${order.id}-${Date.now()}` : `journey-${step}-${order.id}`,
    },
    body: JSON.stringify({
      from: FROM,
      to: [to ?? order.email],
      reply_to: customerService.email,
      subject: `${s.subject} – Order #${orderNo(order)}`,
      html,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    console.error(`[order-email] ${step} pedido ${order.number}: HTTP ${res.status} ${detail}`);
    return { error: `HTTP ${res.status}`, detail };
  }
  if (!to) {
    await db.orderEvent
      .create({ data: { orderId: order.id, type: eventType(step), message: `Email ${step} (${s.subject}) enviado para ${order.email}`, actor: "sistema" } })
      .catch(() => {});
  }
  return { ok: true as const };
}

/** D0: confirmação na hora do pagamento. opts.to manda para outro endereço (teste), sem registrar no pedido. */
export async function sendOrderConfirmationEmail(orderId: string, opts: { to?: string } = {}) {
  try {
    const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) return { error: "order not found" };
    return await sendStep(order, "D0", opts.to);
  } catch (e) {
    console.error(`[order-email] falha ao enviar confirmação do pedido ${orderId}`, e);
    return { error: e instanceof Error ? e.message : "unknown" };
  }
}

/**
 * Para testes: manda um email da jornada de um pedido para outro endereço. `preview` muda dados só
 * na memória (ex.: um código de rastreio de exemplo); nada é gravado no pedido nem no histórico.
 */
export async function sendJourneyTest(
  orderId: string,
  step: StepKey,
  to: string,
  preview: Partial<Pick<Order, "trackingNumber" | "trackingCarrier">> = {},
) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) return { error: "order not found" };
  return sendStep({ ...order, ...preview }, step, to);
}

/** Rodada do cron: passa pelos pedidos pagos da jornada e manda o email devido de cada um */
export async function runOrderJourney(now = new Date()) {
  const orders = await db.order.findMany({
    where: {
      status: { in: ["PAID", "FULFILLED", "SHIPPED", "DELIVERED"] },
      paidAt: { gte: JOURNEY_START, lte: now },
      email: { not: null },
    },
    include: { items: true, events: { where: { type: { startsWith: "email:" } }, select: { type: true } } },
    orderBy: { paidAt: "asc" },
    take: 80, // ~50s por rodada; o que sobrar sai na próxima
  });

  const result = { checked: orders.length, sent: [] as string[], errors: [] as string[] };
  for (const order of orders) {
    const step = nextStep(order, new Set(order.events.map((e) => e.type)), now);
    if (!step) continue;
    const r = await sendStep(order, step);
    if ("ok" in r) result.sent.push(`#${orderNo(order)} ${step}`);
    else if ("error" in r) result.errors.push(`#${orderNo(order)} ${step}: ${r.error}`);
    // O Resend aceita poucas requisições por segundo
    await new Promise((r) => setTimeout(r, 600));
  }
  return result;
}
