// Decrypts the locked photo folders in the browser. Must match compress_photos.py.
const enc = new TextEncoder();

export const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function sha256Hex(text) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function deriveKey(answer, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(normalize(answer)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromB64(salt), iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
}

async function open(key, bytes) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12));
  return new Uint8Array(plain);
}

// Returns the section's photo entries (thumb = ready-to-use blob URL, full() = async blob URL),
// or null when the answer is wrong.
export async function unlockSection(lock, answer) {
  if (!window.crypto?.subtle) throw new Error('insecure-context');
  const key = await deriveKey(answer, lock.salt, lock.iter);
  let entries;
  try {
    entries = JSON.parse(new TextDecoder().decode(await open(key, fromB64(lock.data))));
  } catch {
    return null;
  }
  const fetchOpen = async (url) => {
    const res = await fetch(url);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return URL.createObjectURL(new Blob([await open(key, bytes)], { type: 'image/webp' }));
  };
  await Promise.all(
    entries.map(async (e) => {
      const src = e.src;
      let full;
      e.thumb = await fetchOpen(e.thumb);
      e.full = () => (full ??= fetchOpen(src));
    }),
  );
  return entries;
}
