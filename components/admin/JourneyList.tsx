"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import { orderNo, type OrderStatusValue } from "@/lib/admin-shared";
import { JOURNEY_STEPS, type JourneyView } from "@/lib/order-journey";
import { JourneyDots, WAIT_SHIP, lastKey, ordinal } from "./journey";
import { Card, EmptyState, StatusPill, inputCls } from "./ui";

export type JourneyOrder = {
  id: string;
  number: number;
  name: string | null;
  email: string | null;
  status: OrderStatusValue;
  journey: JourneyView;
};

/** Aba "Jornada de emails" em Mensagens: em que mensagem cada cliente está */
export default function JourneyList({ orders }: { orders: JourneyOrder[] }) {
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  // Quantos clientes em cada mensagem (pela última enviada)
  const counts = useMemo(() => {
    const c: Record<string, number> = { WAIT_SHIP: 0 };
    for (const o of orders) {
      const k = lastKey(o.journey);
      c[k] = (c[k] ?? 0) + 1;
      if (o.journey.next?.waiting === WAIT_SHIP) c.WAIT_SHIP++;
    }
    return c;
  }, [orders]);

  const q = search.trim().toLowerCase().replace(/^#/, "");
  const list = orders.filter((o) => {
    if (filter === "WAIT_SHIP") {
      if (o.journey.next?.waiting !== WAIT_SHIP) return false;
    } else if (filter !== "ALL" && lastKey(o.journey) !== filter) return false;
    if (!q) return true;
    return [String(o.number), String(o.number).padStart(4, "0"), o.name, o.email].filter(Boolean).some((v) => v!.toLowerCase().includes(q));
  });

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 md:flex-row">
        <label className="relative md:w-[26rem]">
          <span className="sr-only">Filtrar pela mensagem da jornada</span>
          <Icon name="mail" size={20} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className={`${inputCls} py-3 pl-11`}>
            <option value="ALL" className="bg-[#16141b]">
              Todas as mensagens ({orders.length})
            </option>
            {JOURNEY_STEPS.map((s, i) => (
              <option key={s.key} value={s.key} className="bg-[#16141b]">
                {ordinal(i)} · {s.key} {s.subject} ({counts[s.key] ?? 0})
              </option>
            ))}
            <option value="WAIT_SHIP" className="bg-[#16141b]">
              Aguardando marcar Enviado ({counts.WAIT_SHIP})
            </option>
            <option value="none" className="bg-[#16141b]">
              Nenhuma mensagem ainda ({counts.none ?? 0})
            </option>
            <option value="out" className="bg-[#16141b]">
              Fora da jornada ({counts.out ?? 0})
            </option>
          </select>
        </label>
        <div className="relative flex-1">
          <Icon name="search" size={20} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nº do pedido, nome ou email"
            className={`${inputCls} py-3 pl-11`}
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        {list.length === 0 ? (
          <EmptyState icon="mark_email_read" text="Nenhum cliente nesta mensagem." />
        ) : (
          <ul className="divide-y divide-white/5">
            {list.map((o) => (
              <li key={o.id}>
                {/* Abre o pedido em Pedidos (lá dá para marcar Enviado/Entregue) */}
                <Link
                  href={`/admin/orders?open=${o.id}`}
                  className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-white/[0.03] md:flex-row md:items-center md:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      <span className="mr-2 font-mono text-[12px] text-white/45">{orderNo(o.number)}</span>
                      {o.name || "—"}
                    </p>
                    <p className="truncate text-[12px] text-white/40">{o.email}</p>
                  </div>
                  <StatusPill status={o.status} />
                  <div className="md:w-72">
                    <JourneyDots journey={o.journey} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
