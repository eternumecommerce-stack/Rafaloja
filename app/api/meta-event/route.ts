import { after, type NextRequest } from "next/server";
import { BROWSER_EVENTS, sendBrowserEventToMeta, type BrowserEventName } from "@/lib/meta-capi";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/**
 * O navegador avisa aqui cada ViewContent / AddToCart / InitiateCheckout que disparou no Pixel,
 * com o mesmo event_id. O servidor reenvia pela API de Conversões (lib/meta-capi.ts) e a Meta
 * junta os dois. Responde na hora; o envio para a Meta roda depois da resposta.
 */

const EVENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const clip = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Só os campos conhecidos, com tipos e tamanhos conferidos (o navegador pode mandar qualquer coisa) */
function cleanCustom(input: unknown) {
  const c = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { currency: "USD", content_type: "product" };
  const value = Number(c.value);
  if (Number.isFinite(value) && value >= 0 && value < 100000) out.value = Math.round(value * 100) / 100;
  const items = Number(c.num_items);
  if (Number.isInteger(items) && items > 0 && items < 1000) out.num_items = items;
  if (Array.isArray(c.content_ids)) {
    const ids = c.content_ids.map((v) => clip(v, 100)).filter(Boolean).slice(0, 10);
    if (ids.length) out.content_ids = ids;
  }
  const name = clip(c.content_name, 200);
  if (name) out.content_name = name;
  return out;
}

export async function POST(req: NextRequest) {
  if (!(await rateLimit("meta-event", 120, 60_000))) return new Response(null, { status: 429 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  const name = body.name as BrowserEventName;
  const eventId = typeof body.eventId === "string" ? body.eventId : "";
  if (!BROWSER_EVENTS.includes(name) || !EVENT_ID_RE.test(eventId)) return new Response(null, { status: 400 });

  const url = clip(body.url, 500);
  const signals = {
    ip: await clientIp(),
    ua: clip(req.headers.get("user-agent"), 500),
    fbp: clip(req.cookies.get("_fbp")?.value, 200),
    fbc: clip(req.cookies.get("_fbc")?.value, 500),
  };
  after(() =>
    sendBrowserEventToMeta({
      name,
      eventId,
      url: url?.startsWith("http") ? url : undefined,
      custom: cleanCustom(body.custom),
      signals,
    }),
  );
  return new Response(null, { status: 204 });
}
