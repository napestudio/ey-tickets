import { z } from "zod";

/**
 * Schemas compartidos entre los diálogos del dashboard y las server actions.
 * El servidor SIEMPRE vuelve a validar: lo que valida el cliente es solo UX.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const commissionPercentageSchema = z
  .number()
  .min(0, "El valor mínimo es 0")
  .max(100, "El valor máximo es 100")
  .nullable()
  .optional()
  .transform((v) => v ?? null);

export const paymentMethodNameSchema = z
  .string()
  .trim()
  .min(1, "Este campo es obligatorio")
  .max(100, "Máximo 100 caracteres");

/** Punto de venta (CASH): vendedor asignado. */
const pointOfSaleFields = {
  name: paymentMethodNameSchema,
  userId: z.string().min(1, "Punto de venta requiere un vendedor asignado"),
  enabled: z.boolean().default(true),
};

export const pointOfSaleInputSchema = z.object(pointOfSaleFields);

export type PointOfSaleInput = z.input<typeof pointOfSaleInputSchema>;

/** Alta/edición de métodos DIGITAL (token manual), TRANSFER y CASH. */
export const paymentMethodInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("CASH"), ...pointOfSaleFields }),
  z.object({
    type: z.literal("DIGITAL"),
    name: paymentMethodNameSchema,
    // Token manual legacy: solo se acepta mientras OAuth no está configurado.
    // En edición, vacío = mantener el token actual.
    apiKey: optionalText(500),
    enabled: z.boolean().default(true),
    commissionPercentage: commissionPercentageSchema,
  }),
  z.object({
    type: z.literal("TRANSFER"),
    name: paymentMethodNameSchema,
    cbu: optionalText(30),
    alias: optionalText(60),
    transferEmail: z
      .string()
      .trim()
      .email("Ingresá un email válido")
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => (v ? v : null)),
    instructions: optionalText(1000),
    enabled: z.boolean().default(true),
    commissionPercentage: commissionPercentageSchema,
  }),
]);

export type PaymentMethodInput = z.input<typeof paymentMethodInputSchema>;
export type PaymentMethodData = z.output<typeof paymentMethodInputSchema>;

/** Datos del comprador en el checkout público. */
export const buyerDataSchema = z.object({
  name: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(50),
  dni: z.string().regex(/^[1-9]\d{7}$/),
});

export type BuyerDataInput = z.input<typeof buyerDataSchema>;
