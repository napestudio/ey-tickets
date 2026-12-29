import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import TransferOrdersTable, { PendingTransferOrder } from "./transfer-orders-table";

/** Orders are loaded by the page (in parallel with the header) and passed in. */
export default function TransferOrdersTab({
  eventId,
  orders,
}: {
  eventId: string;
  orders: PendingTransferOrder[];
}) {
  return (
    <Card className="max-w-[90vw]">
      <CardHeader>
        <CardTitle>Transferencias pendientes</CardTitle>
        <CardDescription>
          Confirmá el pago una vez que recibas el comprobante del comprador
          para emitir sus entradas.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <TransferOrdersTable eventId={eventId} orders={orders} />
      </CardContent>
    </Card>
  );
}
