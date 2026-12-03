import "server-only";
import { db } from "@/lib/db";
import { brand, customerService } from "@/lib/store";

/**
 * Email de confirmação do pedido, enviado pelo Resend (https://resend.com) quando o pagamento é
 * confirmado (lib/checkout.ts → markOrderPaid, só na primeira confirmação).
 *
 * Remetente: support@footcarestivon.shop (domínio verificado no Resend). As respostas do cliente
 * caem na caixa da Hostinger. Sem RESEND_API_KEY no .env, nada é enviado e a compra segue normal.
 */

const ENDPOINT = "https://api.resend.com/emails";
const FROM = process.env.ORDER_EMAIL_FROM || `${brand.name} <${customerService.email}>`;

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (n: number) => `$${n.toFixed(2)}`;

/** opts.to: manda para outro endereço (teste), sem registrar no pedido */
export async function sendOrderConfirmationEmail(orderId: string, opts: { to?: string } = {}) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { skipped: true as const };

  try {
    const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order?.email) return { error: "order without email" };

    const site = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
    const number = String(order.number).padStart(4, "0");
    const firstName = order.customerName?.trim().split(/\s+/)[0];
    const a = (order.shippingAddress ?? {}) as Record<string, string | null>;
    const total = order.subtotal.toNumber();

    const rows = order.items
      .map((i) => {
        const [title, variant] = i.title.split(" — ");
        const line = i.unitPrice.toNumber() * i.quantity;
        return `<tr>
  <td style="padding:12px 0;border-bottom:1px solid #eee">
    <div style="font-weight:600">${esc(title)}${i.quantity > 1 ? ` × ${i.quantity}` : ""}</div>
    ${variant ? `<div style="color:#707070;font-size:13px">${esc(variant)}</div>` : ""}
  </td>
  <td style="padding:12px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${money(line)}</td>
</tr>`;
      })
      .join("");

    const address = [
      order.customerName,
      [a.line1, a.line2].filter(Boolean).join(", "),
      [a.city, a.state, a.postal_code].filter(Boolean).join(" "),
      a.country,
    ]
      .filter(Boolean)
      .map(esc)
      .join("<br>");

    const trackUrl = site ? `${site}/pages/track-your-order` : "";
    const html = `<!DOCTYPE html>
<html><body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#011618">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:8px;padding:28px">
<tr><td>
  <div style="font-size:22px;font-weight:700;letter-spacing:3px">${esc(brand.wordmark)}</div>
  <h1 style="font-size:20px;margin:24px 0 8px">Thank you for your order${firstName ? `, ${esc(firstName)}` : ""}!</h1>
  <p style="margin:0 0 4px;color:#707070">Order #${number}</p>
  <p style="margin:16px 0">We received your payment and your order is being prepared. We'll email you again as soon as it ships.</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;font-size:14px">
    ${rows}
    <tr>
      <td style="padding:12px 0">Shipping</td>
      <td style="padding:12px 0;text-align:right">Free</td>
    </tr>
    <tr>
      <td style="padding:12px 0;font-weight:700">Total</td>
      <td style="padding:12px 0;text-align:right;font-weight:700">${money(total)} USD</td>
    </tr>
  </table>
  ${address ? `<h2 style="font-size:15px;margin:24px 0 6px">Shipping address</h2><p style="margin:0;color:#444;font-size:14px;line-height:1.5">${address}</p>` : ""}
  ${trackUrl ? `<p style="margin:28px 0 0"><a href="${esc(trackUrl)}" style="display:inline-block;background:#2d5b8f;color:#fff;text-decoration:none;padding:12px 22px;border-radius:5px;font-weight:600">Track your order</a></p>` : ""}
  <p style="margin:28px 0 0;font-size:13px;color:#707070">Questions? Just reply to this email or write to <a href="mailto:${esc(customerService.email)}" style="color:#2d5b8f">${esc(customerService.email)}</a>.</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;

    const text = [
      `Thank you for your order${firstName ? `, ${firstName}` : ""}!`,
      `Order #${number}`,
      "",
      ...order.items.map((i) => `${i.title} x${i.quantity}: ${money(i.unitPrice.toNumber() * i.quantity)}`),
      `Total: ${money(total)} USD`,
      "",
      trackUrl ? `Track your order: ${trackUrl}` : "",
      `Questions? Reply to this email or write to ${customerService.email}.`,
    ].join("\n");

    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
        // O mesmo pedido nunca gera dois emails, mesmo se o webhook e a página de obrigado chegarem juntos
        "Idempotency-Key": opts.to ? `order-confirmation-test-${order.id}-${Date.now()}` : `order-confirmation-${order.id}`,
      },
      body: JSON.stringify({
        from: FROM,
        to: [opts.to ?? order.email],
        reply_to: customerService.email,
        subject: `Order #${number} confirmed – ${brand.name}`,
        html,
        text,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      console.error(`[order-email] pedido ${order.number}: HTTP ${res.status} ${detail}`);
      return { error: `HTTP ${res.status}`, detail };
    }
    if (!opts.to) await db.orderEvent
      .create({ data: { orderId: order.id, type: "email", message: `Email de confirmação enviado para ${order.email}`, actor: "sistema" } })
      .catch(() => {});
    return { ok: true as const };
  } catch (e) {
    console.error(`[order-email] falha ao enviar confirmação do pedido ${orderId}`, e);
    return { error: e instanceof Error ? e.message : "unknown" };
  }
}
