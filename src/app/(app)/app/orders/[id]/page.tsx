import type { Metadata } from "next";

import { OrderScreen } from "@/components/app/order/order-screen";

export const metadata: Metadata = { title: "Your order" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderScreen id={id} />;
}
