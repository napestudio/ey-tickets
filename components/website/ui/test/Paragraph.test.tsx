import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Paragraph } from "@/components/website/ui/Paragraph";

/**
 * Convención de tokens:
 * Los bloques "size", "color" y "weight" mapean 1:1 con los tokens en tokens.ts.
 * Al agregar un valor nuevo a textSizeTokens, colorTokens o weightTokens,
 * agregar la fila correspondiente al it.each del bloque correcto en el mismo commit.
 *
 * Ejemplo — agregar weight="medium":
 *   tokens.ts   → medium: "font-medium"
 *   este archivo → ["medium", "font-medium"],
 *   (repetir también en RichText.test.tsx y Title.test.tsx)
 */

describe("Paragraph", () => {
  // ─── Renderizado base ────────────────────────────────────────────────────

  it("renderiza siempre como <p>", () => {
    render(<Paragraph>texto</Paragraph>);
    expect(screen.getByText("texto").tagName).toBe("P");
  });

  it("renderiza el texto correctamente", () => {
    render(<Paragraph>Hola mundo</Paragraph>);
    expect(screen.getByText("Hola mundo")).toBeInTheDocument();
  });

  // ─── Sizes — textSizeTokens ──────────────────────────────────────────────
  // Al agregar un valor nuevo a textSizeTokens, agregar una fila acá.
  // (repetir también en RichText.test.tsx)

  it.each([
    ["xs", "text-sm"],
    ["sm", "text-base"],
    ["md", "text-xl"],
  ] as const)("size=%s aplica la clase correcta", (size, cls) => {
    render(<Paragraph size={size}>texto</Paragraph>);
    expect(screen.getByText("texto")).toHaveClass(cls);
  });

  // ─── Color y peso ────────────────────────────────────────────────────────
  // Paragraph ya no tiene props de color ni de peso (e0c3604): se pasan por
  // className (ver colorTokens en tokens.ts). La fuente base es Nebulica.

  it("usa la fuente base del sistema", () => {
    render(<Paragraph>texto</Paragraph>);
    expect(screen.getByText("texto")).toHaveClass("font-nebulica");
  });

  // ─── Defaults ────────────────────────────────────────────────────────────

  it("aplica size=sm por defecto", () => {
    render(<Paragraph>texto</Paragraph>);
    expect(screen.getByText("texto")).toHaveClass("text-base");
  });

  // ─── className extra ─────────────────────────────────────────────────────

  it("acepta className adicional", () => {
    render(<Paragraph className="max-w-prose">texto</Paragraph>);
    expect(screen.getByText("texto")).toHaveClass("max-w-prose");
  });
});
