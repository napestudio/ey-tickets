import PaymentMethodsTable from "@/components/dashboard/payment-methods-table";
import { getMyPaymentMethods, getUsersByType } from "@/lib/actions";
import { Session } from "next-auth";
import Box from "@/components/dashboard/box";

export default async function PosLoader({
  producerId,
}: {
  producerId: string;
  session: Session;
}) {
  const sellers = await getUsersByType(producerId, "SELLER");

  // Admins ven todos los de la productora; el resto, los que crearon (lo resuelve la action)
  const allMethods = await getMyPaymentMethods();

  const methods = (allMethods ?? []).filter((m) => m.type === "CASH");

  if (!methods.length) {
    return <Box>No hay Puntos de Venta creados</Box>;
  }

  return (
    <PaymentMethodsTable methods={methods} sellers={sellers} />
  );
}
