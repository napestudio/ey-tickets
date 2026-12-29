import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SafePaymentMethod } from "@/types/payment-method";

type Props = {
  method: Pick<SafePaymentMethod, "type" | "mercadoPagoLinkState" | "mercadoPagoAccount">;
  className?: string;
};

/**
 * Estado de la vinculación con MercadoPago de un método DIGITAL. Reemplaza al
 * token que antes se imprimía en las tablas (nunca mostrar tokens).
 */
export function MercadoPagoAccountBadge({ method, className }: Props) {
  if (method.type !== "DIGITAL" || !method.mercadoPagoLinkState) return null;

  const account = method.mercadoPagoAccount;
  const accountLabel = account?.nickname || account?.email;

  switch (method.mercadoPagoLinkState) {
    case "linked":
      return (
        <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
          <Badge variant="outline" className="bg-green-500/15 text-green-700">
            Vinculada
          </Badge>
          {accountLabel && (
            <span className="text-xs text-muted-foreground truncate max-w-45">
              {accountLabel}
            </span>
          )}
          {account && !account.liveMode && (
            <Badge variant="outline" className="text-xs">
              Prueba
            </Badge>
          )}
        </div>
      );
    case "needs_reconnect":
      return (
        <Badge
          variant="outline"
          className={cn("bg-red-500/15 text-red-700", className)}
        >
          Requiere reconexión
        </Badge>
      );
    case "manual_token":
      return (
        <Badge variant="outline" className={cn("text-muted-foreground", className)}>
          Token manual
        </Badge>
      );
    case "unlinked":
      return (
        <Badge
          variant="outline"
          className={cn("bg-amber-500/15 text-amber-700", className)}
        >
          Sin vincular
        </Badge>
      );
  }
}
