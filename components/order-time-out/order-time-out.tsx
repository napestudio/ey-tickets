"use client";
import { useSecondsUntil } from "@/hooks/use-seconds-until";
import { expireOrder } from "@/lib/actions";
import { ORDER_PAYMENT_WINDOW_MS } from "@/lib/constants";
import { Order } from "@/types/order";
import { useEffect } from "react";

export default function OrderTimeOut({ order }: { order: Order }) {
  const orderId = order.id;
  const deadline = new Date(order.createdAt).getTime() + ORDER_PAYMENT_WINDOW_MS;
  const timeLeft = useSecondsUntil(deadline);

  // Once the countdown reaches zero, expire the pending order server-side
  // (expireOrder revalidates the page, which then shows it as expired).
  useEffect(() => {
    if (timeLeft === 0 && order.status === "PENDING" && orderId) {
      void expireOrder(orderId);
    }
  }, [timeLeft, order.status, orderId]);

  // The clock only exists on the client (null during server render/hydration).
  if (timeLeft === null) {
    return <span>Cargando...</span>;
  }

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const formattedTime = `${minutes.toString().padStart(2, "0")}:${seconds
    .toString()
    .padStart(2, "0")}`;

  return (
    <div className="flex max-2-md mx-auto justify-center text-white">
      <h5 className="scroll-m-20 text-xl uppercase font-medium tracking-tight lg:text-2xl text-white text-stroke text-center">
        Tu orden expira en:
        <span className="font-bold text-3xl"> {formattedTime}</span>
      </h5>
    </div>
  );
}
