// The App Store appAccountToken for a Landmark Hunters account (StoreKit 2
// purchase option appAccountToken). Apple copies it into every transaction
// and every App Store Server Notification for that purchase, so the server
// (api/_lib/appStore.js) can tell which account bought it and refuse a
// transaction made for a different account.
//
// It's a UUID v5 (RFC 9562, name-based, SHA-1) of the Firebase uid in our
// own fixed namespace: the same uid always gives the same token, on the
// phone and on the server, with nothing stored. The namespace must never
// change, or every past purchase stops matching its account.
//
// Plain synchronous JS (no Node crypto, no WebCrypto) so the app and the
// server import this one file.

export const APP_ACCOUNT_TOKEN_NAMESPACE = 'b1bcaecd-2429-4234-9f55-422690046568';

function utf8Bytes(s) {
  return Array.from(new TextEncoder().encode(String(s)));
}

function uuidBytes(uuid) {
  const hex = uuid.replace(/-/g, '');
  const out = [];
  for (let i = 0; i < 32; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

const rotl = (x, n) => (x << n) | (x >>> (32 - n));

// SHA-1 of a byte array, as 20 bytes.
function sha1(bytes) {
  const msg = bytes.slice();
  const bitLen = msg.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  // 64-bit big-endian length; our inputs are far under 2^32 bits.
  for (let i = 7; i >= 0; i--) msg.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Array(80);
  for (let off = 0; off < msg.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = (msg[off + i * 4] << 24) | (msg[off + i * 4 + 1] << 16) | (msg[off + i * 4 + 2] << 8) | msg[off + i * 4 + 3];
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let i = 0; i < 80; i++) {
      let f;
      let k;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const t = (rotl(a, 5) + f + e + k + w[i]) | 0;
      e = d;
      d = c;
      c = rotl(b, 30);
      b = a;
      a = t;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }
  const out = [];
  for (const h of [h0, h1, h2, h3, h4]) out.push((h >>> 24) & 0xff, (h >>> 16) & 0xff, (h >>> 8) & 0xff, h & 0xff);
  return out;
}

// UUID v5 of `name` in `namespace` (both strings), lowercase.
export function uuidV5(name, namespace) {
  const hash = sha1([...uuidBytes(namespace), ...utf8Bytes(name)]).slice(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// The token for this account, or null without a uid.
export function deriveAppAccountToken(uid) {
  if (typeof uid !== 'string' || !uid) return null;
  return uuidV5(uid, APP_ACCOUNT_TOKEN_NAMESPACE);
}

// Apple returns the token as the UUID string it was given; compare without
// caring about case.
export const sameAppAccountToken = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
