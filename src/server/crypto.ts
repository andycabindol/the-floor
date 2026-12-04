import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Short, unambiguous code that is easy to type on a TV remote or laptop. */
export function newSessionCode(length = 6): string {
  let out = "";
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

export function isSessionCode(id: string): boolean {
  return /^[A-Z0-9]{4,12}$/.test(id);
}
