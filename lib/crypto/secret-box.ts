import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Cifrado simétrico (AES-256-GCM) para secretos que se guardan en la DB
 * (tokens de MercadoPago) o viajan en cookies (state de OAuth).
 *
 * Formato: `v1.<iv>.<authTag>.<ciphertext>` (base64url). El prefijo de versión
 * deja la puerta abierta a rotar la key sin romper los valores existentes.
 *
 * La key sale de MP_TOKEN_ENCRYPTION_KEY: 32 bytes en base64
 * (`openssl rand -base64 32`). Solo usar desde código de servidor.
 */

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function getKey(): Buffer {
  const raw = process.env.MP_TOKEN_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error("MP_TOKEN_ENCRYPTION_KEY no está configurada");
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("MP_TOKEN_ENCRYPTION_KEY debe ser de 32 bytes en base64");
  }
  return key;
}

export function hasEncryptionKey(): boolean {
  try {
    getKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptSecret(encoded: string): string {
  const [version, iv, tag, ciphertext] = encoded.split(".");
  if (version !== VERSION || !iv || !tag || !ciphertext) {
    throw new Error("Formato de secreto cifrado inválido");
  }
  const decipher = createDecipheriv(
    ALGORITHM,
    getKey(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
