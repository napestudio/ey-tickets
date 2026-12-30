import { prisma } from "@/lib/prisma";
import { Prisma, StockPackagePaymentStatus, StockPackageStatus } from "@prisma/client";
import {
  AdjustProducerStockInput,
  AdjustProducerStockResult,
  CreateStockPackageInput,
  StockPackageSummary,
} from "@/types/superadmin";
import { getProducerStockSummary, withProducerStockLock } from "@/lib/api/ticket-stock";

const PACKAGE_SUMMARY_SELECT = {
  id: true,
  producerId: true,
  quantity: true,
  unitPrice: true,
  totalPrice: true,
  status: true,
  paymentStatus: true,
  purchasedAt: true,
  expiresAt: true,
  notes: true,
  createdAt: true,
} satisfies Prisma.StockPackageSelect;

export async function getStockPackages(
  producerId: string
): Promise<StockPackageSummary[]> {
  const packages = await prisma.stockPackage.findMany({
    where: { producerId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      producerId: true,
      quantity: true,
      unitPrice: true,
      totalPrice: true,
      status: true,
      paymentStatus: true,
      purchasedAt: true,
      expiresAt: true,
      notes: true,
      createdAt: true,
    },
  });

  return packages.map((p) => ({
    ...p,
    unitPrice: p.unitPrice.toNumber(),
    totalPrice: p.totalPrice.toNumber(),
  }));
}

export async function createStockPackage(
  producerId: string,
  data: CreateStockPackageInput
): Promise<StockPackageSummary> {
  const pkg = await prisma.stockPackage.create({
    data: {
      producerId,
      quantity: data.quantity,
      unitPrice: data.unitPrice,
      totalPrice: data.totalPrice,
      paymentStatus: StockPackagePaymentStatus.PAID,
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
      notes: data.notes ?? null,
    },
    select: {
      id: true,
      producerId: true,
      quantity: true,
      unitPrice: true,
      totalPrice: true,
      status: true,
      paymentStatus: true,
      purchasedAt: true,
      expiresAt: true,
      notes: true,
      createdAt: true,
    },
  });

  return {
    ...pkg,
    unitPrice: pkg.unitPrice.toNumber(),
    totalPrice: pkg.totalPrice.toNumber(),
  };
}

export async function cancelStockPackage(
  producerId: string,
  packageId: string
): Promise<StockPackageSummary | null> {
  // Producer pool lock: the check and the cancel cannot interleave with a
  // concurrent ticket type creation/adjustment (see withProducerStockLock).
  return withProducerStockLock(producerId, async (tx) => {
    const existing = await tx.stockPackage.findFirst({
      where: { id: packageId, producerId },
    });

    if (!existing) return null;

    if (existing.status === "ACTIVE" && existing.paymentStatus === "PAID") {
      const summary = await getProducerStockSummary(producerId, tx);
      const committed = summary.usedByTicketTypes + summary.allocatedToMembers;
      const newPool = summary.totalPool - existing.quantity;

      if (newPool < committed) {
        throw Object.assign(
          new Error(
            `No se puede cancelar: el pool quedaría en ${newPool}, por debajo del stock comprometido (${committed}).`
          ),
          { status: 422 }
        );
      }
    }

    const pkg = await tx.stockPackage.update({
      where: { id: packageId },
      data: { status: StockPackageStatus.CANCELED },
      select: PACKAGE_SUMMARY_SELECT,
    });

    return {
      ...pkg,
      unitPrice: pkg.unitPrice.toNumber(),
      totalPrice: pkg.totalPrice.toNumber(),
    };
  });
}

export async function adjustProducerStock(
  producerId: string,
  input: AdjustProducerStockInput
): Promise<AdjustProducerStockResult> {
  const { action, quantity, reason } = input;

  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw Object.assign(
      new Error("La cantidad debe ser un entero positivo"),
      { status: 400 }
    );
  }

  // Producer pool lock: the committed check and the new package cannot
  // interleave with a concurrent ticket type creation/adjustment.
  return withProducerStockLock(producerId, async (tx) => {
    const summary = await getProducerStockSummary(producerId, tx);
    const currentPool = summary.totalPool;
    const committed = summary.usedByTicketTypes + summary.allocatedToMembers;

    let delta: number;
    if (action === "add") {
      delta = quantity;
    } else if (action === "remove") {
      delta = -quantity;
    } else {
      // "set"
      delta = quantity - currentPool;
    }

    const newPool = currentPool + delta;

    if (newPool < 0) {
      throw Object.assign(
        new Error(
          `No se puede reducir el pool a un valor negativo. Pool actual: ${currentPool}.`
        ),
        { status: 422 }
      );
    }

    if (newPool < committed) {
      throw Object.assign(
        new Error(
          `No se puede reducir el pool por debajo del stock comprometido. Comprometido: ${committed}, nuevo pool solicitado: ${newPool}.`
        ),
        { status: 422 }
      );
    }

    if (delta === 0) {
      return { previousPool: currentPool, newPool: currentPool, delta: 0, packageId: "" };
    }

    const noteParts = [
      "Ajuste administrativo superadmin",
      delta > 0 ? `+${delta}` : `${delta}`,
    ];
    if (reason) noteParts.push(`| Motivo: ${reason}`);
    const noteText = noteParts.join(" ");

    const pkg = await tx.stockPackage.create({
      data: {
        producerId,
        quantity: delta,
        unitPrice: new Prisma.Decimal(0),
        totalPrice: new Prisma.Decimal(0),
        status: "ACTIVE",
        paymentStatus: "PAID",
        notes: noteText,
      },
      select: { id: true },
    });

    return { previousPool: currentPool, newPool, delta, packageId: pkg.id };
  });
}
