import { Button } from "@/components/ui/button";

import { getDiscountCodesByProducer } from "@/lib/api/descuento-code";
import { Plus } from "lucide-react";
import { getSession } from "@/lib/auth/get-session";
import Link from "next/link";

import { DiscountCode } from "@/types/discount-code";
import CodeCard from "../components/code-card/code-card";

export default async function Codes() {
  const session = await getSession();
  if (!session) return;
  const producerId = session.user.producerId;
  if (!producerId) return;
  const discountCode = await getDiscountCodesByProducer(producerId);

  return (
    <>
      <Button asChild variant="secondary">
        <Link href={"/dashboard/nuevo-codigo"}>
          <Plus className="mr-2" /> Nuevo código
        </Link>
      </Button>
      <div className="flex flex-col items-center gap-8 p-4 md:p-8 w-full">
        {discountCode &&
          discountCode.map((discountCode) => (
            <CodeCard
              discountCode={discountCode as DiscountCode}
              key={discountCode.id}
            />
          ))}
      </div>
    </>
  );
}
