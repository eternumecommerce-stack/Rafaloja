"use client";

import { dateTime } from "@/lib/admin-shared";
import { JOURNEY_STEPS, type JourneyView } from "@/lib/order-journey";
import { Card, labelCls } from "./ui";

/** Peças da jornada de emails (D0 → D20) usadas em Pedidos e em Mensagens */

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Última mensagem enviada da jornada (o filtro usa a chave; "none" = nenhuma ainda, "out" = fora da jornada) */
export function lastKey(j: JourneyView) {
  if (!j.inJourney && j.sent.length === 0) return "out";
  const last = JOURNEY_STEPS.filter((s) => j.sent.some((x) => x.key === s.key)).pop();
  return last?.key ?? "none";
}
export const ordinal = (i: number) => `${i + 1}ª mensagem`;
export const WAIT_SHIP = "marcar como Enviado";

/** Texto do próximo email da jornada ("D4 · 10/12 12:00" ou "D7 · aguardando marcar como Enviado") */
export function nextText(j: JourneyView) {
  if (!j.inJourney) return "Fora da jornada";
  if (!j.next) return j.sent.length ? "Jornada concluída" : "—";
  return `${j.next.key} · ${j.next.at ? shortDate(j.next.at) : `aguardando ${j.next.waiting}`}`;
}

/** Coluna "Emails": uma bolinha por email (cheia = enviado, contorno = próximo) + o próximo */
export function JourneyDots({ journey }: { journey: JourneyView }) {
  const sent = new Set(journey.sent.map((s) => s.key));
  const lastIndex = JOURNEY_STEPS.findIndex((s) => s.key === lastKey(journey));
  return (
    <div>
      <div className="flex items-center gap-1">
        {JOURNEY_STEPS.map((s) => {
          const done = sent.has(s.key);
          const isNext = journey.next?.key === s.key;
          return (
            <span
              key={s.key}
              title={`${s.key} · ${s.subject}${done ? " · enviado" : isNext ? " · próximo" : ""}`}
              className={`size-2.5 rounded-full ${
                done ? "bg-accent" : isNext ? "border-2 border-accent" : journey.inJourney ? "bg-white/15" : "bg-white/[0.06]"
              }`}
            />
          );
        })}
        <span className="ml-1.5 text-[12px] font-semibold text-white/70">
          {sent.size}/{JOURNEY_STEPS.length}
        </span>
      </div>
      {lastIndex >= 0 && (
        <p className="mt-1 whitespace-nowrap text-[12px] text-white/75">
          {ordinal(lastIndex)} · {JOURNEY_STEPS[lastIndex].key}
        </p>
      )}
      <p className="whitespace-nowrap text-[11px] text-white/40">Próximo: {nextText(journey)}</p>
    </div>
  );
}

/** Lista completa dos emails da jornada no detalhe do pedido */
export function JourneyCard({ journey }: { journey: JourneyView }) {
  const sentAt = new Map(journey.sent.map((s) => [s.key, s.at]));
  return (
    <Card className="p-4">
      <p className={labelCls}>Emails da jornada</p>
      {!journey.inJourney && (
        <p className="mb-3 text-[12px] text-white/45">Pedido fora da jornada automática (pago antes de 02/12 ou sem email).</p>
      )}
      <ol className="space-y-2 text-[13px]">
        {JOURNEY_STEPS.map((s) => {
          const at = sentAt.get(s.key);
          const isNext = journey.next?.key === s.key;
          return (
            <li key={s.key} className="flex items-start gap-3">
              <span className={`mt-1 size-2.5 shrink-0 rounded-full ${at ? "bg-accent" : isNext ? "border-2 border-accent" : "bg-white/15"}`} />
              <div className="min-w-0 flex-1">
                <p className={at || isNext ? "text-white/85" : "text-white/40"}>
                  <span className="font-mono text-[12px]">{s.key}</span> · {s.subject}
                </p>
                <p className="text-[11px] text-white/35">
                  {at
                    ? `Enviado em ${dateTime(at)}`
                    : isNext
                      ? journey.next?.at
                        ? `Próximo · previsto para ${shortDate(journey.next.at)}`
                        : `Próximo · aguardando ${journey.next?.waiting}`
                      : "—"}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
