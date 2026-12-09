import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  signJwt,
  verifyJwt,
  verifyPassword
} from "../lib/crypto";

describe("crypto utilities", () => {
  it("encrypts and decrypts secrets roundtrip via AES-256-GCM", () => {
    const plain = "rahasia-mikrotik-nas-123";
    const encrypted = encryptSecret(plain);
    expect(encrypted).not.toBe(plain);
    expect(encrypted.split(":")).toHaveLength(3);
    expect(decryptSecret(encrypted)).toBe(plain);
  });

  it("hashes and verifies passwords with scrypt", () => {
    const hash = hashPassword("admin12345");
    expect(verifyPassword("admin12345", hash)).toBe(true);
    expect(verifyPassword("wrongpass", hash)).toBe(false);
  });

  it("signs and verifies JWT tokens", () => {
    const token = signJwt({ sub: "user_1", role: "Administrator" }, 3600);
    const decoded = verifyJwt(token);
    expect(decoded).not.toBeNull();
    expect(decoded?.sub).toBe("user_1");
    expect(verifyJwt(`${token}tampered`)).toBeNull();
  });
});
