"use client";

import type React from "react";
import Link from "next/link";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "../ui/form";
import { User } from "@/types/user";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  getMercadoPagoLinkConfig,
  unlinkMercadoPagoPaymentMethod,
  updatePaymentMethod,
} from "@/lib/actions";
import { toast } from "../ui/use-toast";
import type { SafePaymentMethod } from "@/types/payment-method";
import type { PaymentMethodInput } from "@/lib/validation/payment-method";
import { ConnectMercadoPagoButton } from "./connect-mercadopago-button";
import { MercadoPagoAccountBadge } from "./mercadopago-account-badge";

const paymentMethodSchema = z.object({
  type: z.enum(["CASH", "DIGITAL", "TRANSFER"], {
    required_error: "Seleccioná un método de pago",
  }),
  accountName: z.string().min(1, "Este campo es obligatorio"),
  apiKey: z.string().optional(),
  cbu: z.string().optional(),
  alias: z.string().optional(),
  transferEmail: z
    .string()
    .email("Ingresá un email válido")
    .optional()
    .or(z.literal("")),
  instructions: z.string().optional(),
  enabled: z.boolean().default(true),
  seller: z.string(),
  commissionPercentage: z.coerce
    .number()
    .min(0, "El valor mínimo es 0")
    .max(100, "El valor máximo es 100")
    .optional(),
});

type PaymentMethodForm = z.infer<typeof paymentMethodSchema>;

interface EditCustomerSettingsDialogProps {
  sellers?: User[];
  paymentMethod: SafePaymentMethod;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditPaymentMethodDialog({
  sellers,
  paymentMethod,
  open,
  onOpenChange,
}: EditCustomerSettingsDialogProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUnlinking, setIsUnlinking] = useState(false);
  const [oauthEnabled, setOauthEnabled] = useState<boolean | null>(null);

  const isDigital = paymentMethod.type === "DIGITAL";

  useEffect(() => {
    if (!open || !isDigital || oauthEnabled !== null) return;
    getMercadoPagoLinkConfig()
      .then((config) => setOauthEnabled(config.oauthEnabled))
      .catch(() => setOauthEnabled(false));
  }, [open, isDigital, oauthEnabled]);

  const form = useForm<PaymentMethodForm>({
    resolver: zodResolver(paymentMethodSchema),
    defaultValues: {
      type: paymentMethod.type,
      accountName: paymentMethod.name || "",
      // El token nunca viaja al cliente: vacío = mantener el actual
      apiKey: "",
      cbu: paymentMethod.cbu || "",
      alias: paymentMethod.alias || "",
      transferEmail: paymentMethod.transferEmail || "",
      instructions: paymentMethod.instructions || "",
      enabled: paymentMethod.enabled,
      seller: paymentMethod.userId || "",
      commissionPercentage: paymentMethod.commissionPercentage ?? undefined,
    },
  });

  const selectedMethod = paymentMethod.type;
  const linkedAccount = paymentMethod.mercadoPagoAccount;

  const handleLinked = () => {
    toast({ title: "Cuenta de MercadoPago vinculada" });
    router.refresh();
  };

  const handleUnlink = async () => {
    if (
      !window.confirm(
        "¿Desvincular la cuenta de MercadoPago? Los eventos que usan este método dejan de mostrar MercadoPago hasta que la vuelvas a vincular.",
      )
    ) {
      return;
    }
    setIsUnlinking(true);
    try {
      await unlinkMercadoPagoPaymentMethod(paymentMethod.id);
      toast({ title: "Cuenta desvinculada" });
      router.refresh();
      onOpenChange(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "No se pudo desvincular la cuenta",
        description: (error as Error).message,
      });
    } finally {
      setIsUnlinking(false);
    }
  };

  const buildPayload = (data: PaymentMethodForm): PaymentMethodInput => {
    const commissionPercentage = data.commissionPercentage ?? null;
    switch (data.type) {
      case "CASH":
        return {
          type: "CASH",
          name: data.accountName,
          userId: data.seller,
          enabled: data.enabled,
        };
      case "DIGITAL":
        return {
          type: "DIGITAL",
          name: data.accountName,
          apiKey: data.apiKey,
          enabled: data.enabled,
          commissionPercentage,
        };
      case "TRANSFER":
        return {
          type: "TRANSFER",
          name: data.accountName,
          cbu: data.cbu,
          alias: data.alias,
          transferEmail: data.transferEmail,
          instructions: data.instructions,
          enabled: data.enabled,
          commissionPercentage,
        };
    }
  };

  const onSubmit = async (data: PaymentMethodForm) => {
    setIsSubmitting(true);
    try {
      await updatePaymentMethod(buildPayload(data), paymentMethod.id);
      toast({ title: "Datos actualizados correctamente" });
      form.reset();
      onOpenChange(false);
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Error actualizando método de pago",
        description: (error as Error).message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-150 max-h-[80vh] overflow-hidden flex flex-col">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex flex-col flex-1 overflow-hidden"
            autoComplete="false"
          >
            <DialogHeader className="text-left">
              <DialogTitle>Editar Método de Pago</DialogTitle>
              <DialogDescription>
                Edita la información de: {paymentMethod.name}
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-6 overflow-y-auto pr-1">
              {selectedMethod && (
                <Card>
                  <CardHeader>
                    <CardTitle>Configuración</CardTitle>
                    <CardDescription>
                      Ingresa los campos requeridos para actualizar el método de
                      pago.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <FormField
                      control={form.control}
                      name="accountName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Nombre de la cuenta</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Ingresa el nombre de esta cuenta"
                              {...field}
                            />
                          </FormControl>
                          <FormDescription>
                            Este nombre se utiliza para identificar la cuenta.
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {selectedMethod === "CASH" && (
                      <>
                        {sellers && (
                          <FormField
                            control={form.control}
                            name="seller"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Vendedor asignado</FormLabel>
                                <Select
                                  onValueChange={field.onChange}
                                  defaultValue={field.value}
                                >
                                  <FormControl>
                                    <SelectTrigger>
                                      <SelectValue placeholder="Seleccionar vendedor" />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    {sellers?.map((seller) => (
                                      <SelectItem
                                        key={seller.id}
                                        value={seller.id!}
                                      >
                                        {seller.email}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </FormItem>
                            )}
                          />
                        )}
                      </>
                    )}

                    {selectedMethod === "DIGITAL" && (
                      <div className="rounded-lg border p-3 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium">
                            Cuenta de MercadoPago
                          </p>
                          <MercadoPagoAccountBadge method={paymentMethod} />
                        </div>
                        {linkedAccount && (
                          <p className="text-xs text-muted-foreground">
                            {linkedAccount.nickname || linkedAccount.email || "Cuenta vinculada"}
                            {!linkedAccount.liveMode && " · cuenta de prueba"}
                          </p>
                        )}
                        {paymentMethod.mercadoPagoLinkState === "needs_reconnect" && (
                          <p className="text-xs text-destructive">
                            MercadoPago dejó de aceptar la vinculación (por
                            ejemplo, si se revocó el acceso desde tu cuenta).
                            Reconectala para volver a cobrar.
                          </p>
                        )}
                        {!linkedAccount && oauthEnabled === true && (
                          <p className="text-xs text-muted-foreground">
                            Este método todavía no está vinculado: mientras
                            tanto MercadoPago no aparece como medio de pago en
                            los eventos que lo usan. Al vincularlo conserva sus
                            eventos asignados.
                          </p>
                        )}
                        {oauthEnabled === true && (
                          <div className="flex flex-wrap items-start gap-2">
                            <ConnectMercadoPagoButton
                              size="sm"
                              variant={linkedAccount ? "outline" : "default"}
                              label={linkedAccount ? "Reconectar" : "Vincular cuenta"}
                              getParams={() => ({
                                reconnectPaymentMethodId: paymentMethod.id,
                              })}
                              onLinked={handleLinked}
                            />
                            {linkedAccount && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="text-destructive"
                                disabled={isUnlinking}
                                onClick={handleUnlink}
                              >
                                {isUnlinking ? "Desvinculando..." : "Desvincular"}
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {selectedMethod === "DIGITAL" && oauthEnabled === false && !linkedAccount && (
                      <FormField
                        control={form.control}
                        name="apiKey"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Access Token MercadoPago</FormLabel>
                            <FormControl>
                              <Input
                                type="password"
                                autoComplete="off"
                                placeholder={
                                  paymentMethod.hasManualToken
                                    ? "Token cargado — dejá vacío para mantenerlo"
                                    : "Ingresa el Access Token de MercadoPago"
                                }
                                {...field}
                              />
                            </FormControl>
                            <FormDescription>
                              <Link
                                target="_blank"
                                href="https://www.mercadopago.com.ar/developers/es/docs/security/oauth/creation"
                              >
                                Cómo creo un AccessToken
                              </Link>
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}

                    {selectedMethod === "TRANSFER" && (
                      <>
                        <FormField
                          control={form.control}
                          name="cbu"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>CBU / CVU</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="Ingresa el CBU o CVU"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="alias"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Alias</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="Ingresa el alias"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="transferEmail"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Email para el comprobante</FormLabel>
                              <FormControl>
                                <Input
                                  type="email"
                                  placeholder="Ingresa el email"
                                  {...field}
                                />
                              </FormControl>
                              <FormDescription>
                                El comprador va a enviar el comprobante de la
                                transferencia a este email.
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="instructions"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Instrucciones adicionales (opcional)</FormLabel>
                              <FormControl>
                                <Textarea
                                  placeholder="Ej: la acreditación puede demorar 24-48hs, etc."
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </>
                    )}

                    <FormField
                      control={form.control}
                      name="commissionPercentage"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Comisión (%) - Opcional</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              placeholder="Ej: 5.99"
                              {...field}
                              value={field.value ?? ""}
                              onChange={(e) =>
                                field.onChange(
                                  e.target.value === ""
                                    ? undefined
                                    : e.target.valueAsNumber,
                                )
                              }
                            />
                          </FormControl>
                          <FormDescription>
                            Porcentaje que cobra tu método de pago por
                            transacción.
                            <span className="block text-xs text-neutral-500">
                              Dato no público. No afecta el valor de las
                              entradas. Se usa solo para éstadisticas.
                            </span>
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="enabled"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                          <div className="space-y-0.5">
                            <FormLabel>Habilitado</FormLabel>
                            {/* <FormDescription>
                              Una vez habilitado, este método de pago estará
                              disponible para su uso en la plataforma.
                            </FormDescription> */}
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </CardContent>
                </Card>
              )}
            </div>

            <DialogFooter className="shrink-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Guardando..." : "Guardar cambios"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
