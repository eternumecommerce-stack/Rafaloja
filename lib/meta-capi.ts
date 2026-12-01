import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { META_PIXEL_ID } from "@/lib/meta-pixel";

/**
 * Meta API de Conversões (servidor → Meta).
 *
 * - Purchase: enviado quando o Stripe confirma o pagamento (sendPurchaseToMeta), mesmo que o cliente
 *   feche a aba antes da página de obrigado ou use bloqueador de anúncios.
 * - ViewContent / AddToCart / InitiateCheckout: o navegador dispara o Pixel e avisa o servidor
 *   (app/api/meta-event), que reenvia pela API com IP, user agent e cookies _fbp/_fbc.
 *
 * Deduplicação: navegador e servidor mandam o mesmo event_id (no Purchase, o id do pedido),
 * então a Meta conta uma vez só.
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

/** Dados do navegador que ligam o evento ao clique no anúncio (sem dados pessoais) */
export type BrowserSignals = { ip?: string; ua?: string; fbp?: string; fbc?: string };

const browserUserData = (s: BrowserSignals) => ({
  ...(s.ip && s.ip !== "unknown" ? { client_ip_address: s.ip } : {}),
  ...(s.ua ? { client_user_agent: s.ua } : {}),
  ...(s.fbp ? { fbp: s.fbp } : {}),
  ...(s.fbc ? { fbc: s.fbc } : {}),
});

type MetaEvent = {
  event_name: string;
  event_time: number;
  event_id: string;
  action_source: "website";
  event_source_url?: string;
  user_data: Record<string, unknown>;
  custom_data: Record<string, unknown>;
};

const capiEnabled = () => Boolean(process.env.META_CAPI_ACCESS_TOKEN && META_PIXEL_ID);

async function postToMeta(event: MetaEvent) {
  const testCode = process.env.META_TEST_EVENT_CODE;
  const res = await fetch(`https://graph.facebook.com/${API_VERSION}/${META_PIXEL_ID}/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      data: [event],
      access_token: process.env.META_CAPI_ACCESS_TOKEN,
      ...(testCode ? { test_event_code: testCode } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 300);
    console.error(`[meta-capi] ${event.event_name} ${event.event_id}: HTTP ${res.status} ${text}`);
    return { error: `HTTP ${res.status}`, detail: text };
  }
  return { ok: true as const };
}

/** Mesmo content_id usado no ViewContent / AddToCart / InitiateCheckout: o handle do produto */
export const purchaseContentIds = (items: { productId: string | null; product?: { handle: string } | null; id: string }[]) => [
  ...new Set(items.map((i) => i.product?.handle ?? i.productId ?? i.id)),
];

/** Eventos do funil que o navegador repassa ao servidor (o Purchase sai só do pagamento confirmado) */
export const BROWSER_EVENTS = ["ViewContent", "AddToCart", "InitiateCheckout"] as const;
export type BrowserEventName = (typeof BROWSER_EVENTS)[number];

export async function sendBrowserEventToMeta(input: {
  name: BrowserEventName;
  eventId: string;
  url?: string;
  custom: Record<string, unknown>;
  signals: BrowserSignals;
}) {
  if (!capiEnabled()) return { skipped: true as const };
  try {
    return await postToMeta({
      event_name: input.name,
      event_time: Math.floor(Date.now() / 1000),
      event_id: input.eventId,
      action_source: "website",
      ...(input.url ? { event_source_url: input.url } : {}),
      user_data: browserUserData(input.signals),
      custom_data: input.custom,
    });
  } catch (e) {
    console.error(`[meta-capi] falha ao enviar ${input.name}`, e);
    return { error: e instanceof Error ? e.message : "unknown" };
  }
}

export async function sendPurchaseToMeta(orderId: string) {
  if (!capiEnabled()) return { skipped: true as const };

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
    const siteUrl = process.env.BETTER_AUTH_URL;

    return await postToMeta({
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
        ...browserUserData({ ip: str("ip"), ua: str("ua"), fbp: str("fbp"), fbc: str("fbc") }),
      },
      custom_data: {
        currency: "USD",
        value: order.subtotal.toNumber(),
        order_id: order.id,
        content_type: "product",
        content_ids: purchaseContentIds(order.items),
        num_items: order.items.reduce((n, i) => n + i.quantity, 0),
      },
    });
  } catch (e) {
    console.error(`[meta-capi] falha ao enviar Purchase do pedido ${orderId}`, e);
    return { error: e instanceof Error ? e.message : "unknown" };
  }
}
