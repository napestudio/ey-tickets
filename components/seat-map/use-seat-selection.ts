"use client";

import { getActionErrorMessage } from "@/lib/user-error";

import { useState, useCallback } from "react";
import { holdSeatAction, releaseSeatAction } from "@/lib/actions";
import { SeatHoldResult } from "@/types/seat";
import { useSecondsUntil } from "@/hooks/use-seconds-until";

const HOLD_EXPIRED_MESSAGE = "La reserva del asiento expiró. Seleccioná otro.";

interface SeatSelectionState {
  selectedSeat: SeatHoldResult | null;
  isHolding: boolean;
  error: string | null;
  secondsLeft: number | null;
  selectSeat: (seatId: string) => Promise<void>;
  releaseSelection: () => Promise<void>;
}

export function useSeatSelection(): SeatSelectionState {
  const [heldSeat, setHeldSeat] = useState<SeatHoldResult | null>(null);
  const [isHolding, setIsHolding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The hold's countdown. Once it reaches 0 the seat is treated as released
  // (derived, no effect): it's no longer ours, so it must never be released
  // from here later — by then another buyer may be holding it.
  const holdSecondsLeft = useSecondsUntil(heldSeat?.heldUntil ?? null);
  const holdExpired = heldSeat !== null && holdSecondsLeft === 0;
  const selectedSeat = holdExpired ? null : heldSeat;
  const secondsLeft = selectedSeat ? holdSecondsLeft : null;

  const selectSeat = useCallback(async (seatId: string) => {
    setIsHolding(true);
    setError(null);
    // Drop an expired hold right away so its message doesn't linger while the
    // new seat is being held.
    if (holdExpired) setHeldSeat(null);

    // Release previous selection if any
    if (selectedSeat) {
      try {
        await releaseSeatAction(selectedSeat.seatId);
      } catch {
        // ignore
      }
    }

    try {
      const seat = await holdSeatAction(seatId);
      setHeldSeat({
        seatId: seat.id,
        seatCode: seat.seatCode,
        ticketTypeId: seat.ticketTypeId ?? "",
        tableCapacity: seat.tableCapacity ?? null,
        heldUntil: new Date(seat.heldUntil!),
      });
    } catch (e) {
      setError(
        getActionErrorMessage(e, "No se pudo reservar el asiento.")
      );
      setHeldSeat(null);
    } finally {
      setIsHolding(false);
    }
  }, [selectedSeat, holdExpired]);

  const releaseSelection = useCallback(async () => {
    if (!selectedSeat) return;
    try {
      await releaseSeatAction(selectedSeat.seatId);
    } catch {
      // ignore
    }
    setHeldSeat(null);
    setError(null);
  }, [selectedSeat]);

  return {
    selectedSeat,
    isHolding,
    error: holdExpired ? HOLD_EXPIRED_MESSAGE : error,
    secondsLeft,
    selectSeat,
    releaseSelection,
  };
}
