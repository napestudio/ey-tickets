import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Shown to producers whose legacy manual-token MercadoPago methods were deleted
 * on 2026-12-29 (Producer.mercadoPagoRelinkRequired). The flag is cleared when
 * they link an account (upsertLinkedAccount), so the banner disappears.
 */
export default function MercadoPagoRelinkBanner() {
  return (
    <div
      role="alert"
      className="mb-6 flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="space-y-1 text-sm">
          <p className="font-semibold">Volvé a vincular tu cuenta de MercadoPago</p>
          <p>
            Cambiamos la forma de cobrar con MercadoPago: ahora la cuenta se
            vincula con un clic y ya no se usa el Access Token. Por eso
            eliminamos tus métodos de MercadoPago anteriores. Hasta que vincules
            tu cuenta, tus eventos no van a mostrar MercadoPago como medio de
            pago.
          </p>
        </div>
      </div>
      <Button asChild size="sm" className="shrink-0">
        <Link href="/dashboard/configuracion/metodos-de-pago">
          Vincular MercadoPago
        </Link>
      </Button>
    </div>
  );
}
