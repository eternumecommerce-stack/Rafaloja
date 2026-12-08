import { Suspense } from "react";
import AdminLoading from "@/app/admin/loading";
import MessagesManager from "@/components/admin/MessagesManager";
import { requireAdminPage } from "@/lib/admin";
import type { OrderStatusValue } from "@/lib/admin-shared";
import { db } from "@/lib/db";
import { journeyView } from "@/lib/order-journey";

async function AdminMessagesPageContent() {
  await requireAdminPage();
  const [messages, subscribers, orders] = await Promise.all([
    db.contactMessage.findMany({ orderBy: { createdAt: "desc" }, take: 500 }),
    db.newsletterSubscriber.findMany({ orderBy: { createdAt: "desc" } }),
    // Jornada de emails: pedidos pagos (checkouts sem pagamento e cancelados não recebem a jornada)
    db.order.findMany({
      where: { status: { notIn: ["PENDING", "CANCELLED"] } },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        id: true,
        number: true,
        customerName: true,
        email: true,
        status: true,
        paidAt: true,
        events: { where: { type: { startsWith: "email" } }, select: { type: true, createdAt: true } },
      },
    }),
  ]);
  const now = new Date();
  return (
    <MessagesManager
      journey={orders.map((o) => ({
        id: o.id,
        number: o.number,
        name: o.customerName,
        email: o.email,
        status: o.status as OrderStatusValue,
        journey: journeyView(o, now),
      }))}
      messages={messages.map((m) => ({ id: m.id, name: m.name, email: m.email, phone: m.phone, message: m.message, status: m.status, createdAt: m.createdAt.toISOString() }))}
      subscribers={subscribers.map((s) => ({ id: s.id, email: s.email, source: s.source, createdAt: s.createdAt.toISOString() }))}
    />
  );
}

// O conteúdo lê a sessão e o banco: fica dentro de Suspense para a navegação no painel ser instantânea
export default function AdminMessagesPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <AdminMessagesPageContent />
    </Suspense>
  );
}
