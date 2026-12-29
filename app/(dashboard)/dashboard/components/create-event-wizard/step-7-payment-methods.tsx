"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, Landmark, CreditCard, Banknote, Plus } from "lucide-react";
import Box from "@/components/dashboard/box";
import { useToast } from "@/components/ui/use-toast";
import { getProducerPaymentMethods } from "@/lib/actions";
import { AddPaymentMethodDialog } from "@/components/dashboard/add-payment-method-dialog";
import { MercadoPagoAccountBadge } from "@/components/dashboard/mercadopago-account-badge";
import type { SafePaymentMethod } from "@/types/payment-method";

type PaymentType = SafePaymentMethod["type"];

const TYPE_LABELS: Record<PaymentType, string> = {
  CASH: "Punto de venta",
  DIGITAL: "MercadoPago",
  TRANSFER: "Transferencia",
};

const TYPE_COLORS: Record<PaymentType, string> = {
  CASH: "bg-green-500",
  DIGITAL: "bg-blue-500",
  TRANSFER: "bg-amber-500",
};

function PaymentMethodIcon({ type }: { type: PaymentType }) {
  const base = `h-9 w-9 flex items-center justify-center rounded-md text-white shrink-0 ${TYPE_COLORS[type]}`;
  if (type === "DIGITAL") {
    return (
      <div className={base}>
        <CreditCard className="h-5 w-5" />
      </div>
    );
  }
  if (type === "CASH") {
    return (
      <div className={base}>
        <Banknote className="h-5 w-5" />
      </div>
    );
  }
  return (
    <div className={base}>
      <Landmark className="h-5 w-5" />
    </div>
  );
}

interface Step7PaymentMethodsProps {
  isLoading: boolean;
  onComplete: (selectedMethodIds: string[]) => void;
  onBack: () => void;
}

export function Step7PaymentMethods({
  isLoading,
  onComplete,
  onBack,
}: Step7PaymentMethodsProps) {
  const { toast } = useToast();
  const [methods, setMethods] = useState<SafePaymentMethod[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isFetching, setIsFetching] = useState(true);

  useEffect(() => {
    // La productora sale de la sesión (server action)
    getProducerPaymentMethods()
      .then((data) => {
        setMethods(data ?? []);
      })
      .catch(() => {
        toast({
          variant: "destructive",
          title: "Error cargando métodos de pago",
        });
      })
      .finally(() => setIsFetching(false));
  }, [toast]);

  function toggleMethod(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleMethodCreated(method: SafePaymentMethod) {
    // Vincular una cuenta de MP ya existente devuelve el mismo método: reemplazar
    setMethods((prev) =>
      prev.some((m) => m.id === method.id)
        ? prev.map((m) => (m.id === method.id ? method : m))
        : [...prev, method],
    );
    setSelectedIds((prev) => {
      const next = new Set(prev);
      // Solo se permite un método DIGITAL y uno TRANSFER por evento
      if (method.type !== "CASH") {
        for (const m of methods) {
          if (m.type === method.type) next.delete(m.id);
        }
      }
      next.add(method.id);
      return next;
    });
  }

  return (
    <div className="space-y-5">
      <Box>
        <div className="space-y-4">
          <div>
            <h2 className="font-bold">Métodos de pago</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Seleccioná los métodos de pago habilitados para este evento. Podés modificarlos después.
            </p>
          </div>

          {isFetching ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : methods.length === 0 ? (
            <div className="text-center py-6 space-y-3">
              <p className="text-sm text-muted-foreground">
                No tenés métodos de pago configurados.
              </p>
              <AddPaymentMethodDialog
                onCreated={handleMethodCreated}
                trigger={
                  <Button type="button" variant="outline" size="sm" disabled={isLoading}>
                    <Plus className="mr-2 h-4 w-4" />
                    Crear método de pago
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="space-y-2">
              {methods.map((method) => {
                const isSelected = selectedIds.has(method.id);

                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => toggleMethod(method.id)}
                    disabled={isLoading}
                    className={`w-full flex items-center gap-3 p-3 rounded-lg border-2 text-left transition-all ${
                      isSelected
                        ? "border-ey-turquoise bg-ey-turquoise/5"
                        : "border-border hover:border-muted-foreground/40"
                    }`}
                  >
                    <PaymentMethodIcon type={method.type} />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">
                        {method.name ?? TYPE_LABELS[method.type]}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {TYPE_LABELS[method.type]}
                        {method.alias && ` · ${method.alias}`}
                        {method.cbu && ` · CBU: ${method.cbu}`}
                      </p>
                      <MercadoPagoAccountBadge method={method} className="mt-1" />
                    </div>
                    <div
                      className={`h-5 w-5 rounded-full border-2 shrink-0 transition-colors ${
                        isSelected
                          ? "bg-ey-turquoise border-ey-turquoise"
                          : "border-muted-foreground/40"
                      }`}
                    />
                  </button>
                );
              })}
              <AddPaymentMethodDialog
                onCreated={handleMethodCreated}
                trigger={
                  <Button type="button" variant="ghost" size="sm" disabled={isLoading}>
                    <Plus className="mr-2 h-4 w-4" />
                    Agregar otro método de pago
                  </Button>
                }
              />
            </div>
          )}
        </div>
      </Box>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack} disabled={isLoading}>
          Volver
        </Button>
        <Button
          type="button"
          onClick={() => onComplete(Array.from(selectedIds))}
          disabled={isLoading || isFetching}
        >
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Creando evento...
            </>
          ) : (
            "Crear evento"
          )}
        </Button>
      </div>
    </div>
  );
}
