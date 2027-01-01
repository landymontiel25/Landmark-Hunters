// The App Store appAccountToken for an account (StoreKit 2): a UUID v5 of
// the Firebase uid in the namespace below. The app sends it with every
// purchase and the server (/api/store-verify) checks that a signed
// transaction's appAccountToken matches the signed-in uid, so a purchase is
// tied to the account that made it. Both sides must use this exact
// namespace and derivation. Pure JS (no crypto.subtle), so it's the same
// sync function in the browser, the iPhone app and Node.
export const APP_ACCOUNT_TOKEN_NAMESPACE = '6f1c3a52-8d1e-5b4a-9c7e-2f0d8a1b3c4d';

const rotl = (x, n) => (x << n) | (x >>> (32 - n));

// SHA-1 of a byte array, as 20 bytes.
function sha1(bytes) {
  const len = bytes.length;
  const words = ((len + 8) >> 6) + 1;
  const w = new Uint32Array(words * 16);
  for (let i = 0; i < len; i += 1) w[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  w[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
  w[words * 16 - 1] = len * 8;
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const m = new Uint32Array(80);
  for (let b = 0; b < words; b += 1) {
    for (let t = 0; t < 16; t += 1) m[t] = w[b * 16 + t];
    for (let t = 16; t < 80; t += 1) m[t] = rotl(m[t - 3] ^ m[t - 8] ^ m[t - 14] ^ m[t - 16], 1);
    let a = h0;
    let bb = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let t = 0; t < 80; t += 1) {
      let f;
      let k;
      if (t < 20) {
        f = (bb & c) | (~bb & d);
        k = 0x5a827999;
      } else if (t < 40) {
        f = bb ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (t < 60) {
        f = (bb & c) | (bb & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = bb ^ c ^ d;
        k = 0xca62c1d6;
      }
      const tmp = (rotl(a, 5) + f + e + k + m[t]) >>> 0;
      e = d;
      d = c;
      c = rotl(bb, 30) >>> 0;
      bb = a;
      a = tmp;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + bb) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }
  const out = new Uint8Array(20);
  [h0, h1, h2, h3, h4].forEach((h, i) => {
    out[i * 4] = h >>> 24;
    out[i * 4 + 1] = (h >>> 16) & 0xff;
    out[i * 4 + 2] = (h >>> 8) & 0xff;
    out[i * 4 + 3] = h & 0xff;
  });
  return out;
}

const uuidBytes = (uuid) => {
  const hex = uuid.replace(/-/g, '');
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};

// RFC 4122 UUID v5 (SHA-1) of `name` in `namespace`, lower case.
export function uuidV5(name, namespace) {
  const ns = uuidBytes(namespace);
  const nameBytes = new TextEncoder().encode(String(name));
  const all = new Uint8Array(ns.length + nameBytes.length);
  all.set(ns);
  all.set(nameBytes, ns.length);
  const h = sha1(all).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const hex = Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// The token for this uid; null without one.
export const deriveAppAccountToken = (uid) => (uid ? uuidV5(uid, APP_ACCOUNT_TOKEN_NAMESPACE) : null);
