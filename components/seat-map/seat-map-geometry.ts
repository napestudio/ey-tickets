import type { PublicSeatMapElement } from "@/types/seat";

/**
 * Geometry of the buyer seat map. It reproduces the venue editor exactly
 * (app/(dashboard)/dashboard/components/venue-map-editor/venue-element-*.tsx)
 * so buyers see what the producer designed:
 * - one grid cell = 40px;
 * - ROW: starts at (x*40, y*40); each seat takes `seatSpacing` px, the seat
 *   circle is `seatSpacing - 4`, row height = circle + 8; rotates around the
 *   middle of its left edge; the row label sits after the last seat (+8px),
 *   unrotated;
 * - TABLE and blocks (STAGE/TEXT/ENTRANCE/EXIT): x*40, y*40, w*40, h*40,
 *   rotating around their center.
 */
export const CELL_SIZE = 40;
const ROW_LABEL_GAP = 8;
const LABEL_CHAR_WIDTH = 7;

export type Point = { x: number; y: number };

export function rotatePoint(p: Point, origin: Point, degrees: number): Point {
  if (!degrees) return p;
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return {
    x: origin.x + dx * cos - dy * sin,
    y: origin.y + dx * sin + dy * cos,
  };
}

export type RowLayout = {
  kind: "row";
  /** Unrotated frame; draw inside <g transform={rotate(rotation, origin)}>. */
  left: number;
  top: number;
  width: number;
  height: number;
  origin: Point;
  rotation: number;
  seatSize: number;
  /** Seat centers in the unrotated frame, same order as element.seats. */
  seatCenters: Point[];
  /** Row label anchor, already rotated (the text itself is not rotated). */
  labelAnchor: Point;
};

export type BoxLayout = {
  kind: "box";
  left: number;
  top: number;
  width: number;
  height: number;
  center: Point;
  rotation: number;
};

export type ElementLayout = RowLayout | BoxLayout;

export function layoutElement(element: PublicSeatMapElement): ElementLayout {
  const left = element.x * CELL_SIZE;
  const top = element.y * CELL_SIZE;

  if (element.type === "ROW") {
    const spacing = element.seatSpacing;
    const seatSize = spacing - 4;
    const count = Math.max(element.seatCount ?? 0, element.seats.length);
    const width = count * spacing;
    const height = seatSize + 8;
    const origin = { x: left, y: top + height / 2 };
    const seatCenters = element.seats.map((_, i) => ({
      x: left + i * spacing + seatSize / 2,
      y: top + height / 2,
    }));
    const labelAnchor = rotatePoint(
      { x: left + width + ROW_LABEL_GAP, y: top + height / 2 },
      origin,
      element.rotation,
    );
    return {
      kind: "row",
      left,
      top,
      width,
      height,
      origin,
      rotation: element.rotation,
      seatSize,
      seatCenters,
      labelAnchor,
    };
  }

  const width = element.width * CELL_SIZE;
  const height = element.height * CELL_SIZE;
  return {
    kind: "box",
    left,
    top,
    width,
    height,
    center: { x: left + width / 2, y: top + height / 2 },
    rotation: element.rotation,
  };
}

function corners(left: number, top: number, width: number, height: number): Point[] {
  return [
    { x: left, y: top },
    { x: left + width, y: top },
    { x: left, y: top + height },
    { x: left + width, y: top + height },
  ];
}

/** Points that bound an element once rotated (row labels included). */
function boundingPoints(element: PublicSeatMapElement, layout: ElementLayout): Point[] {
  if (layout.kind === "row") {
    const points = corners(layout.left, layout.top, layout.width, layout.height).map((p) =>
      rotatePoint(p, layout.origin, layout.rotation),
    );
    if (element.rowLabel) {
      const labelWidth = element.rowLabel.length * LABEL_CHAR_WIDTH + 4;
      points.push(
        { x: layout.labelAnchor.x, y: layout.labelAnchor.y - 8 },
        { x: layout.labelAnchor.x + labelWidth, y: layout.labelAnchor.y + 8 },
      );
    }
    return points;
  }
  return corners(layout.left, layout.top, layout.width, layout.height).map((p) =>
    rotatePoint(p, layout.center, layout.rotation),
  );
}

export type ViewBox = { minX: number; minY: number; width: number; height: number };

/** viewBox that fits every (rotated) element, with padding. */
export function computeViewBox(
  elements: PublicSeatMapElement[],
  layouts: ElementLayout[],
  padding = 24,
): ViewBox {
  const points = elements.flatMap((e, i) => boundingPoints(e, layouts[i]));
  if (points.length === 0) return { minX: 0, minY: 0, width: 400, height: 200 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs) - padding;
  const minY = Math.min(...ys) - padding;
  return {
    minX,
    minY,
    width: Math.max(...xs) + padding - minX,
    height: Math.max(...ys) + padding - minY,
  };
}
