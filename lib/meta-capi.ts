import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { META_PIXEL_ID } from "@/lib/meta-pixel";

/**
 * Meta API de Conversões (servidor → Meta). Envia o Purchase quando o Stripe confirma o pagamento,
 * mesmo que o cliente feche a aba antes da página de obrigado ou use bloqueador de anúncios.
 *
 * Deduplicação: o Pixel do navegador manda o mesmo Purchase com eventID = id do pedido
 * (components/checkout/PixelPurchase.tsx). Aqui o event_id é o mesmo, então a Meta conta uma vez só.
 *
 * Sem META_CAPI_ACCESS_TOKEN ou sem NEXT_PUBLIC_META_PIXEL_ID, nada é enviado.
 * META_TEST_EVENT_CODE (opcional) manda os eventos para "Eventos de teste" no Gerenciador de Eventos.
 */

const API_VERSION = "v21.0";

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
/** A Meta pede os dados pessoais normalizados (minúsculas, sem espaços) e com hash SHA-256 */
const hashed = (v: string | null | undefined, normalize: (s: string) => string = (s) => s.trim().toLowerCase()) => {
  const n = v ? normalize(v) : "";
  return n ? [sha256(n)] : undefined;
};
const lettersOnly = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, "");

/** Mesmo content_id usado no ViewContent / AddToCart / InitiateCheckout: o handle do produto */
export const purchaseContentIds = (items: { productId: string | null; product?: { handle: string } | null; id: string }[]) => [
  ...new Set(items.map((i) => i.product?.handle ?? i.productId ?? i.id)),
];

export async function sendPurchaseToMeta(orderId: string) {
  const token = process.env.META_CAPI_ACCESS_TOKEN;
  if (!token || !META_PIXEL_ID) return { skipped: true as const };

  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: { select: { handle: true } } } } },
    });
    if (!order) return { error: "order not found" };

    const address = (order.shippingAddress ?? {}) as Record<string, string | null>;
    const tracking = (order.tracking ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof tracking[k] === "string" ? (tracking[k] as string) : undefined);
    const [first, ...rest] = (order.customerName ?? "").trim().split(/\s+/);
    const ip = str("ip");
    const siteUrl = process.env.BETTER_AUTH_URL;

    const event = {
      event_name: "Purchase",
      event_time: Math.floor((order.paidAt ?? new Date()).getTime() / 1000),
      event_id: order.id,
      action_source: "website",
      ...(siteUrl ? { event_source_url: `${siteUrl.replace(/\/$/, "")}/checkout/success` } : {}),
      user_data: {
        em: hashed(order.email),
        ph: hashed(address.phone, (s) => s.replace(/\D/g, "")),
        fn: hashed(first, lettersOnly),
        ln: hashed(rest.join(" "), lettersOnly),
        ct: hashed(address.city, lettersOnly),
        st: hashed(address.state, lettersOnly),
        zp: hashed(address.postal_code, (s) => s.toLowerCase().replace(/\s/g, "")),
        country: hashed(address.country),
        external_id: hashed(order.email),
        ...(ip && ip !== "unknown" ? { client_ip_address: ip } : {}),
        ...(str("ua") ? { client_user_agent: str("ua") } : {}),
        ...(str("fbp") ? { fbp: str("fbp") } : {}),
        ...(str("fbc") ? { fbc: str("fbc") } : {}),
      },
      custom_data: {
        currency: "USD",
        value: order.subtotal.toNumber(),
        order_id: order.id,
        content_type: "product",
        content_ids: purchaseContentIds(order.items),
        num_items: order.items.reduce((n, i) => n + i.quantity, 0),
      },
    };

    const testCode = process.env.META_TEST_EVENT_CODE;
    const res = await fetch(`https://graph.facebook.com/${API_VERSION}/${META_PIXEL_ID}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data: [event], access_token: token, ...(testCode ? { test_event_code: testCode } : {}) }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const text = (await res.text().catch(() => "")).slice(0, 300);
      console.error(`[meta-capi] Purchase do pedido ${order.number}: HTTP ${res.status} ${text}`);
      return { error: `HTTP ${res.status}`, detail: text };
    }
    return { ok: true as const };
  } catch (e) {
    console.error(`[meta-capi] falha ao enviar Purchase do pedido ${orderId}`, e);
    return { error: e instanceof Error ? e.message : "unknown" };
  }
}
