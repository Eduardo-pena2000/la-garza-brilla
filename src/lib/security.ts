function fallbackHash(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  return `h64:${combined}`;
}

export async function hashRoomPassword(roomId: string, rawPassword: string): Promise<string> {
  const clean = rawPassword.trim();
  if (!clean) return "";
  const payload = `${roomId}:${clean}`;
  try {
    if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
      const bytes = new TextEncoder().encode(payload);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return `sha256:${hex}`;
    }
  } catch {
    // Fallback below
  }
  return fallbackHash(payload);
}

export async function verifyRoomPassword(
  roomId: string,
  inputPassword: string,
  storedPassword?: string | null
): Promise<boolean> {
  if (!storedPassword) return true;
  const cleanInput = inputPassword.trim();
  if (storedPassword.startsWith("sha256:") || storedPassword.startsWith("h64:")) {
    const hashed = await hashRoomPassword(roomId, cleanInput);
    return hashed === storedPassword;
  }
  return cleanInput === storedPassword.trim();
}
