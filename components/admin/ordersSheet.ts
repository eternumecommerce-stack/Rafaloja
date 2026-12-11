import { STATUS_LABEL } from "@/lib/admin-shared";
import type { AdminOrder } from "./OrdersManager";

/**
 * Planilha de vendas do painel (CSV que abre direto no Excel / Google Sheets).
 * Excel em português usa ";" como separador e precisa do BOM para mostrar acentos certos.
 */

/** Data local "aaaa-mm-dd" (o formato do <input type="date">) */
export const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const br = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
/** Número com vírgula decimal, como o Excel em português espera */
const num = (n: number) => n.toFixed(2).replace(".", ",");

/**
 * Aspas escapadas e proteção contra fórmula: texto do cliente que começa com = + - @ ganha um
 * prefixo para o Excel não executar. Telefone (+1 770...) leva só um espaço, para não aparecer o "'".
 */
const cell = (v: unknown) => {
  const s = String(v ?? "");
  const safe = /^\+[\d\s().-]{6,}$/.test(s) ? " " + s : /^[=+\-@]/.test(s) ? "'" + s : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

const HEADER = [
  "Pedido",
  "Data",
  "Status",
  "Cliente",
  "Email",
  "Telefone",
  "Endereço",
  "Cidade",
  "Estado",
  "CEP",
  "País",
  "Produtos",
  "Qtd. itens",
  "Total (USD)",
  "Código de rastreio",
  "Transportadora",
  "Enviado em",
  "Entregue em",
  "Emails da jornada",
];

export function ordersToCsv(orders: AdminOrder[]) {
  const rows = orders.map((o) => {
    const a = o.address;
    return [
      `#${String(o.number).padStart(4, "0")}`,
      br(o.createdAt),
      STATUS_LABEL[o.status],
      o.name,
      o.email,
      o.phone,
      a ? [a.line1, a.line2].filter(Boolean).join(", ") : "",
      a?.city,
      a?.state,
      a?.postalCode,
      a?.country,
      o.items.map((i) => `${i.quantity}x ${i.title}`).join(" | "),
      o.items.reduce((n, i) => n + i.quantity, 0),
      num(o.total),
      o.trackingNumber,
      o.trackingCarrier,
      br(o.shippedAt),
      br(o.deliveredAt),
      o.journey.sent.map((s) => s.key).join(" "),
    ]
      .map(cell)
      .join(";");
  });
  return "﻿" + [HEADER.map(cell).join(";"), ...rows].join("\r\n");
}

export function downloadOrdersSheet(orders: AdminOrder[], from: string, to: string) {
  const period = from || to ? `${from || "inicio"}_a_${to || localDay(new Date())}` : `ate_${localDay(new Date())}`;
  const url = URL.createObjectURL(new Blob([ordersToCsv(orders)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `vendas_${period}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
