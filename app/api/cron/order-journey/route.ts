import { runOrderJourney } from "@/lib/order-email";

/**
 * Jornada pós-compra: a Vercel chama esta rota uma vez por dia (vercel.json → crons) e cada
 * pedido recebe o email do dia em que está (lib/order-email.ts). Protegida por CRON_SECRET:
 * a Vercel manda "Authorization: Bearer <CRON_SECRET>" quando a variável existe no projeto.
 */
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await runOrderJourney();
  console.log("[order-journey]", JSON.stringify(result));
  return Response.json(result);
}
