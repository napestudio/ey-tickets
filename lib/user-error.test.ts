import { describe, expect, it, vi } from "vitest";

import {
  UserError,
  getActionErrorMessage,
  rethrowUnlessUserError,
} from "./user-error";

describe("UserError", () => {
  it("carries its message in the digest (what survives production builds)", () => {
    const error = new UserError("Alcanzaste el límite de validadores.");
    expect(error).toBeInstanceOf(Error);
    expect(error.digest).toContain("Alcanzaste el límite de validadores.");
  });
});

describe("getActionErrorMessage", () => {
  it("reads a UserError thrown on the server", () => {
    expect(getActionErrorMessage(new UserError("No autorizado."), "x")).toBe("No autorizado.");
  });

  it("reads the digest of the production client error (message omitted)", () => {
    const fromServer = new UserError("Sin stock disponible.");
    const prodClientError = Object.assign(
      new Error("An error occurred in the Server Components render. The specific message is omitted in production builds"),
      { digest: fromServer.digest },
    );
    expect(getActionErrorMessage(prodClientError, "x")).toBe("Sin stock disponible.");
  });

  it("falls back for internal errors, digests from Next and non-errors", () => {
    expect(getActionErrorMessage(new Error("P2002 unique constraint"), "Intentá de nuevo.")).toBe("Intentá de nuevo.");
    expect(getActionErrorMessage(Object.assign(new Error("x"), { digest: "1234567" }), "f")).toBe("f");
    expect(getActionErrorMessage("boom", "f")).toBe("f");
    expect(getActionErrorMessage(null, "f")).toBe("f");
  });
});

describe("rethrowUnlessUserError", () => {
  it("lets a UserError through", () => {
    const error = new UserError("Productora suspendida.");
    expect(() => rethrowUnlessUserError(error, "Error editando el evento")).toThrow(error);
  });

  it("replaces anything else with a generic, non user-facing error", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      rethrowUnlessUserError(new Error("connection reset"), "Error editando el evento");
      expect.unreachable();
    } catch (error) {
      expect(error).not.toBeInstanceOf(UserError);
      expect((error as Error).message).toBe("Error editando el evento");
    }
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
