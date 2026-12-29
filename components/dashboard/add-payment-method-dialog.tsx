"use client";

import type React from "react";
import Link from "next/link";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Wallet, Landmark, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
import { createPaymentMethod, getMercadoPagoLinkConfig } from "@/lib/actions";
import { toast } from "@/components/ui/use-toast";
import type { SafePaymentMethod } from "@/types/payment-method";
import type { PaymentMethodInput } from "@/lib/validation/payment-method";
import { ConnectMercadoPagoButton } from "./connect-mercadopago-button";

const paymentMethodSchema = z.object({
  type: z.enum(["mercadopago", "transfer"], {
    required_error: "Seleccioná un método de pago",
  }),
  // Con la vinculación OAuth el nombre es opcional (se usa el de la cuenta de MP)
  accountName: z.string().max(100, "Máximo 100 caracteres"),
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
  commissionPercentage: z.coerce
    .number()
    .min(0, "El valor mínimo es 0")
    .max(100, "El valor máximo es 100")
    .optional(),
});

type PaymentMethodForm = z.infer<typeof paymentMethodSchema>;

interface AddPaymentMethodDialogProps {
  trigger?: React.ReactNode;
  onCreated?: (method: SafePaymentMethod) => void;
}

/**
 * Alta de métodos de pago. La productora y el creador salen de la sesión
 * (server action), no de props. Para MercadoPago:
 * - Con OAuth configurado: botón "Vincular con MercadoPago" (popup).
 * - Sin OAuth (fallback): Access Token manual, como antes.
 */
export function AddPaymentMethodDialog({
  trigger,
  onCreated,
}: AddPaymentMethodDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [oauthEnabled, setOauthEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    if (!open || oauthEnabled !== null) return;
    getMercadoPagoLinkConfig()
      .then((config) => setOauthEnabled(config.oauthEnabled))
      .catch(() => setOauthEnabled(false));
  }, [open, oauthEnabled]);

  const form = useForm<PaymentMethodForm>({
    resolver: zodResolver(paymentMethodSchema),
    defaultValues: {
      type: "mercadopago",
      accountName: "",
      apiKey: "",
      cbu: "",
      alias: "",
      transferEmail: "",
      instructions: "",
      enabled: true,
      commissionPercentage: undefined,
    },
  });

  const { watch } = form;
  const selectedMethod = watch("type");
  const isMercadoPagoOAuth = selectedMethod === "mercadopago" && oauthEnabled === true;

  const finish = (method: SafePaymentMethod, title: string) => {
    toast({ title });
    form.reset();
    setOpen(false);
    onCreated?.(method);
  };

  /** Parámetros del popup de vinculación (validación sincrónica, sin await). */
  const getLinkParams = () => {
    const { accountName, commissionPercentage } = form.getValues();
    if (
      commissionPercentage !== undefined &&
      (Number.isNaN(commissionPercentage) ||
        commissionPercentage < 0 ||
        commissionPercentage > 100)
    ) {
      form.setError("commissionPercentage", {
        message: "Ingresá un valor entre 0 y 100",
      });
      return null;
    }
    return {
      name: accountName.trim() || null,
      commissionPercentage: commissionPercentage ?? null,
    };
  };

  const onSubmit = async (data: PaymentMethodForm) => {
    if (!data.accountName.trim()) {
      form.setError("accountName", { message: "Este campo es obligatorio" });
      return;
    }
    if (data.type === "mercadopago" && !data.apiKey?.trim()) {
      form.setError("apiKey", {
        message: "Ingresá el Access Token de MercadoPago",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: PaymentMethodInput =
        data.type === "mercadopago"
          ? {
              type: "DIGITAL",
              name: data.accountName,
              apiKey: data.apiKey,
              enabled: data.enabled,
              commissionPercentage: data.commissionPercentage ?? null,
            }
          : {
              type: "TRANSFER",
              name: data.accountName,
              cbu: data.cbu,
              alias: data.alias,
              transferEmail: data.transferEmail,
              instructions: data.instructions,
              enabled: data.enabled,
              commissionPercentage: data.commissionPercentage ?? null,
            };

      const method = await createPaymentMethod(payload);
      finish(method, "Método de pago creado");
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Error creando método de pago",
        description: (error as Error).message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const paymentOptions = [
    {
      id: "mercadopago",
      name: "MercadoPago",
      description: "Cobrá con tu cuenta de MercadoPago (Checkout Pro)",
      icon: <Wallet className="h-6 w-6" />,
    },
    {
      id: "transfer",
      name: "Transferencia",
      description: "Transferencia bancaria (CBU/CVU)",
      icon: <Landmark className="h-6 w-6" />,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Plus className="mr-2 h-4 w-4" />
            Método de pago
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-150 max-h-[80vh] overflow-hidden flex flex-col">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex flex-col flex-1 overflow-hidden"
            autoComplete="false"
          >
            <DialogHeader className="text-left">
              <DialogTitle>Agregar Método de Pago</DialogTitle>
              <DialogDescription>
                Agregar un método de pago para los eventos
              </DialogDescription>
            </DialogHeader>

            <div className="py-4 space-y-6 overflow-y-auto pr-1">
              <FormField
                control={form.control}
                name="type"
                render={({ field }) => (
                  <FormItem className="space-y-3">
                    <FormLabel className="text-base">
                      Seleccionar tipo
                    </FormLabel>
                    <FormControl>
                      <RadioGroup
                        onValueChange={field.onChange}
                        defaultValue={field.value}
                        className="grid grid-cols-1 gap-4 mt-3"
                      >
                        {paymentOptions.map((option) => (
                          <div key={option.id} className="space-y-0">
                            <FormItem className="flex items-center space-x-0">
                              <FormControl>
                                <RadioGroupItem
                                  value={option.id}
                                  id={option.id}
                                  className="sr-only peer"
                                />
                              </FormControl>
                              <FormLabel
                                htmlFor={option.id}
                                className="flex items-center justify-between w-full rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground has-data-[state=checked]:border-primary peer-data-[state=checked]:border-primary peer-data-[state=checked]:bg-primary/5"
                              >
                                <div className="flex items-center gap-4">
                                  <div className="rounded-full bg-muted p-2 text-primary">
                                    {option.icon}
                                  </div>
                                  <div className="space-y-1">
                                    <p className="text-sm font-medium leading-none">
                                      {option.name}
                                    </p>
                                    <p className="text-sm text-muted-foreground">
                                      {option.description}
                                    </p>
                                  </div>
                                </div>
                              </FormLabel>
                            </FormItem>
                          </div>
                        ))}
                      </RadioGroup>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {selectedMethod && (
                <Card>
                  <CardHeader>
                    <CardTitle>Configuración</CardTitle>
                    <CardDescription>
                      Ingresa los campos requeridos para crear un nuevo método
                      de pago.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <FormField
                      control={form.control}
                      name="accountName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            Nombre de la cuenta
                            {isMercadoPagoOAuth && " (opcional)"}
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Ingresa el nombre de esta cuenta"
                              {...field}
                            />
                          </FormControl>
                          <FormDescription>
                            {isMercadoPagoOAuth
                              ? "Si lo dejás vacío usamos el nombre de tu cuenta de MercadoPago."
                              : "Este nombre se utiliza para identificar la cuenta."}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {isMercadoPagoOAuth && (
                      <div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
                        Vas a ingresar a MercadoPago para autorizar a EYTickets
                        a cobrar las entradas en tu cuenta. El dinero de las
                        ventas se acredita directamente en tu cuenta de
                        MercadoPago.
                      </div>
                    )}

                    {selectedMethod === "mercadopago" && oauthEnabled === false && (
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
                                placeholder="Ingresa el Access Token de MercadoPago"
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

                    {selectedMethod === "transfer" && (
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

                    {!isMercadoPagoOAuth && (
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
                    )}
                  </CardContent>
                </Card>
              )}
            </div>

            <DialogFooter className="shrink-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              {isMercadoPagoOAuth ? (
                <ConnectMercadoPagoButton
                  getParams={getLinkParams}
                  onLinked={(method) => {
                    finish(method, "Cuenta de MercadoPago vinculada");
                    // La revalidación ocurrió en el callback (otra ventana):
                    // refrescar los server components de esta página.
                    // Conserva el estado cliente (p. ej. el wizard).
                    router.refresh();
                  }}
                />
              ) : (
                <Button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (selectedMethod === "mercadopago" && oauthEnabled === null)
                  }
                >
                  {isSubmitting ? "Agregando..." : "Agregar Método"}
                </Button>
              )}
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
