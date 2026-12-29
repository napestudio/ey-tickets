import { Lock } from "lucide-react";

import { PRODUCER_BLOCKED_MESSAGE } from "@/lib/auth/action-guards";

/**
 * Shown while the producer is SUSPENDED / IN_DEBT / DELETED. Mutations and sales
 * are blocked server-side (assertProducerOperational, createSecureOrder); this
 * banner only explains why.
 */
export default function ProducerSuspendedBanner() {
  return (
    <div
      role="alert"
      className="mb-6 flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
    >
      <Lock className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="space-y-1">
        <p className="font-semibold">Panel en modo solo lectura</p>
        <p>{PRODUCER_BLOCKED_MESSAGE} Mientras tanto no se pueden vender entradas ni crear o modificar eventos.</p>
      </div>
    </div>
  );
}
