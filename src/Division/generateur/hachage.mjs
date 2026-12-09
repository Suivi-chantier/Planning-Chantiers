// Empreintes du générateur 3A : sha256 (empreinte d'un scénario) et uuid5 (identifiant d'un lot),
// identiques à hashlib.sha256 et uuid.uuid5 de Python. Module pur, sans dépendance (navigateur,
// Web Worker et Node).

const utf8 = (texte) => new TextEncoder().encode(texte);

function blocs(octets) {
  const l = octets.length;
  const n = ((l + 8) >> 6) + 1;
  const w = new Uint32Array(n * 16);
  for (let i = 0; i < l; i += 1) w[i >> 2] |= octets[i] << (24 - (i % 4) * 8);
  w[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
  w[n * 16 - 1] = (l * 8) >>> 0;
  w[n * 16 - 2] = Math.floor((l * 8) / 2 ** 32);
  return { w, n };
}

const rotl = (x, k) => (x << k) | (x >>> (32 - k));
const rotr = (x, k) => (x >>> k) | (x << (32 - k));
const hex = (mots) => mots.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");

/** sha1 (FIPS 180-4) d'une suite d'octets : 20 octets. */
export function sha1Octets(octets) {
  const { w, n } = blocs(octets);
  let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const m = new Uint32Array(80);
  for (let b = 0; b < n; b += 1) {
    for (let t = 0; t < 16; t += 1) m[t] = w[b * 16 + t];
    for (let t = 16; t < 80; t += 1) m[t] = rotl(m[t - 3] ^ m[t - 8] ^ m[t - 14] ^ m[t - 16], 1);
    let [a, bb, c, d, e] = h;
    for (let t = 0; t < 80; t += 1) {
      let f;
      let k;
      if (t < 20) { f = (bb & c) | (~bb & d); k = 0x5a827999; } else if (t < 40) { f = bb ^ c ^ d; k = 0x6ed9eba1; } else if (t < 60) { f = (bb & c) | (bb & d) | (c & d); k = 0x8f1bbcdc; } else { f = bb ^ c ^ d; k = 0xca62c1d6; }
      const tmp = (rotl(a, 5) + f + e + k + m[t]) >>> 0;
      e = d; d = c; c = rotl(bb, 30) >>> 0; bb = a; a = tmp;
    }
    h = [h[0] + a, h[1] + bb, h[2] + c, h[3] + d, h[4] + e].map((x) => x >>> 0);
  }
  const out = new Uint8Array(20);
  h.forEach((x, i) => { out[i * 4] = x >>> 24; out[i * 4 + 1] = (x >>> 16) & 255; out[i * 4 + 2] = (x >>> 8) & 255; out[i * 4 + 3] = x & 255; });
  return out;
}

const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** sha256 (FIPS 180-4) d'un texte UTF-8, en hexadécimal (hashlib.sha256(texte.encode()).hexdigest()). */
export function sha256Hex(texte) {
  const { w, n } = blocs(utf8(texte));
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const m = new Uint32Array(64);
  for (let b = 0; b < n; b += 1) {
    for (let t = 0; t < 16; t += 1) m[t] = w[b * 16 + t];
    for (let t = 16; t < 64; t += 1) {
      const s0 = rotr(m[t - 15], 7) ^ rotr(m[t - 15], 18) ^ (m[t - 15] >>> 3);
      const s1 = rotr(m[t - 2], 17) ^ rotr(m[t - 2], 19) ^ (m[t - 2] >>> 10);
      m[t] = (m[t - 16] + s0 + m[t - 7] + s1) >>> 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let t = 0; t < 64; t += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[t] + m[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & bb) ^ (a & c) ^ (bb & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    [a, bb, c, d, e, f, g, hh].forEach((x, i) => { h[i] = (h[i] + x) >>> 0; });
  }
  return hex(h);
}

/** uuid.uuid5(espace, nom) de Python : espace = UUID texte, nom = texte UTF-8. */
export function uuid5(espace, nom) {
  const ns = espace.replace(/-/g, "");
  const nsOctets = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) nsOctets[i] = parseInt(ns.slice(i * 2, i * 2 + 2), 16);
  const n = utf8(nom);
  const tout = new Uint8Array(16 + n.length);
  tout.set(nsOctets, 0);
  tout.set(n, 16);
  const h = sha1Octets(tout).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const s = [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
