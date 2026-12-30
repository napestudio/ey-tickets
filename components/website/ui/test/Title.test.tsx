import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Title } from "@/components/website/ui/Title";

/**
 * Convención de tokens:
 * Los bloques "size", "color" y "weight" mapean 1:1 con los tokens en tokens.ts.
 * Al agregar un valor nuevo a titleSizeTokens, colorTokens o weightTokens,
 * agregar la fila correspondiente al it.each del bloque correcto en el mismo commit.
 *
 * Ejemplo — agregar size="2xl":
 *   tokens.ts   → 2xl: "text-[10rem]"
 *   este archivo → ["2xl", "text-[10rem]"],
 */

describe("Title", () => {
  // ─── Tag semántico ───────────────────────────────────────────────────────

  it("renderiza como <h2> por defecto", () => {
    render(<Title>Título</Title>);
    expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
  });

  it.each([1, 2, 3, 4, 5, 6] as const)("as=h%i renderiza el heading correcto", (level) => {
    render(<Title as={`h${level}`}>Título</Title>);
    expect(screen.getByRole("heading", { level })).toBeInTheDocument();
  });

  // ─── Tamaño según el nivel ───────────────────────────────────────────────
  // Title ya no tiene props de tamaño, color ni peso (e0c3604): el tamaño sale
  // del nivel del heading y el color/peso se pasan por className.

  it.each([
    ["h1", "text-5xl"],
    ["h2", "text-4xl"],
    ["h3", "text-3xl"],
    ["h4", "text-2xl"],
    ["h5", "text-xl"],
    ["h6", "text-base"],
  ] as const)("as=%s aplica el tamaño de ese nivel", (as, cls) => {
    render(<Title as={as}>Título</Title>);
    expect(screen.getByRole("heading")).toHaveClass(cls);
  });

  it("h2 por defecto usa text-4xl", () => {
    render(<Title>Título</Title>);
    expect(screen.getByRole("heading")).toHaveClass("text-4xl");
  });

  // ─── className extra ─────────────────────────────────────────────────────

  it("acepta className adicional", () => {
    render(<Title className="tracking-tight">Título</Title>);
    expect(screen.getByRole("heading")).toHaveClass("tracking-tight");
  });

  // ─── Contenido ───────────────────────────────────────────────────────────

  it("renderiza el texto correctamente", () => {
    render(<Title>Mi título</Title>);
    expect(screen.getByRole("heading", { name: "Mi título" })).toBeInTheDocument();
  });
});
