import { describe, expect, it } from "vitest";
import { canAccessRoute, getRequiredPermission } from "./route-permissions";

describe("DASHBOARD_ROUTE_RULES (first match wins)", () => {
  it("gives configuracion subroutes their specific permission, not the generic one", () => {
    expect(getRequiredPermission("/dashboard/configuracion/usuarios")).toBe("users:view");
    expect(getRequiredPermission("/dashboard/configuracion/metodos-de-pago")).toBe(
      "payment-methods:view",
    );
    expect(getRequiredPermission("/dashboard/configuracion/productora")).toBe("settings:producer");
    expect(getRequiredPermission("/dashboard/configuracion/perfil")).toBe("settings:view");
  });

  it("keeps SELLER and MANAGER out of users and payment methods", () => {
    for (const role of ["SELLER", "MANAGER"] as const) {
      expect(canAccessRoute({ role }, "/dashboard/configuracion/usuarios")).toBe(false);
      expect(canAccessRoute({ role }, "/dashboard/configuracion/metodos-de-pago")).toBe(false);
      expect(canAccessRoute({ role }, "/dashboard/configuracion/perfil")).toBe(true);
    }
  });

  it("keeps SELLER out of bank transfer confirmation (it issues tickets)", () => {
    const path = "/dashboard/evento/ev1/transferencias";
    expect(getRequiredPermission(path)).toBe("events:edit");
    expect(canAccessRoute({ role: "SELLER" }, path)).toBe(false);
    expect(canAccessRoute({ role: "SELLER" }, "/dashboard/evento/ev1/ventas")).toBe(true);
    for (const role of ["OWNER", "ADMIN", "MANAGER"] as const) {
      expect(canAccessRoute({ role }, path)).toBe(true);
    }
  });

  it("lets OWNER and ADMIN in", () => {
    for (const role of ["OWNER", "ADMIN"] as const) {
      expect(canAccessRoute({ role }, "/dashboard/configuracion/usuarios")).toBe(true);
      expect(canAccessRoute({ role }, "/dashboard/configuracion/metodos-de-pago")).toBe(true);
    }
  });
});
