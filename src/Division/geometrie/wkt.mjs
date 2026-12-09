// Écriture WKT au format de Shapely et identifiants stables du redécoupage 3B (module pur).
//
// Shapely écrit les nombres avec GEOS (WKTWriter, précision par défaut 16) :
//   - 1e-4 ≤ |x| < 1e17 : notation fixe, écriture la plus courte qui relit le même nombre
//     (11.6 → « 11.6 »), dont les chiffres sont arrondis à 16 décimales (au pair en cas
//     d'égalité) s'il y en a plus (0.30000000000000004 → « 0.3 », -0.31699999999999995 →
//     « -0.317 », 1e16 → « 10000000000000000 ») ;
//   - sinon : écriture scientifique la plus courte (« 1e-7 », « 1.234e+17 ») ; 0 et -0 → « 0 ».
// Profero Plan (redistribution/state.py, rid) calcule les identifiants « sp-… », « pa-… »… par
// sha1 sur ce WKT dont chaque nombre est réécrit avec `f"{float(x):.3f}"` (Python : arrondi
// exact au pair, « -0.000 » conservé) : reproduit ici à l'identique.

/** Écriture décimale exacte « à la Python » : f"{x:.{n}f}" (arrondi au pair sur la valeur exacte). */
export function pythonFixe(x, n) {
  if (!Number.isFinite(x)) return x > 0 ? "inf" : x < 0 ? "-inf" : "nan";
  const negatif = x < 0 || Object.is(x, -0);
  const a = Math.abs(x);
  let s = a.toFixed(n);
  if (a < 1e21) {
    // toFixed arrondit les égalités « vers le haut » ; Python arrondit au pair.
    const exact = a.toFixed(100);
    const point = exact.indexOf(".");
    const reste = exact.slice(point + 1 + n);
    if (/^50*$/.test(reste)) {
      const tronque = exact.slice(0, point + 1 + n).replace(/\.$/, "");
      const dernier = Number(tronque.replace(".", "").slice(-1));
      if (dernier % 2 === 0) s = tronque;
    }
  }
  return (negatif ? "-" : "") + s;
}

/** Nombre écrit comme GEOS/Shapely dans un WKT. */
export function nombreWkt(x) {
  if (x === 0) return "0";
  if (!Number.isFinite(x)) return Number.isNaN(x) ? "NaN" : x > 0 ? "Inf" : "-Inf";
  const a = Math.abs(x);
  if (a >= 1e-4 && a < 1e17) {
    // écriture la plus courte qui relit le même nombre (ryu) ; au-delà de 16 décimales, ses
    // chiffres sont arrondis à 16 décimales, au pair en cas d'égalité (ryu d2sfixed de GEOS)
    const s = String(a);
    const [ent, dec = ""] = s.split(".");
    if (dec.length <= 16) return (x < 0 ? "-" : "") + s;
    const chiffres = ent + dec;
    const garder = chiffres.length - (dec.length - 16);
    let n = BigInt(chiffres.slice(0, garder));
    const reste = chiffres.slice(garder);
    const moitie = "5" + "0".repeat(reste.length - 1);
    if (reste > moitie || (reste === moitie && n % 2n === 1n)) n += 1n;
    let t = n.toString().padStart(17, "0");
    t = `${t.slice(0, t.length - 16)}.${t.slice(t.length - 16)}`.replace(/^0+(?=\d)/, "").replace(/0+$/, "").replace(/\.$/, "");
    return t === "0" ? "0" : (x < 0 ? "-" : "") + t;
  }
  // écriture scientifique la plus courte : « 1e-7 », « 1.234e+17 »
  return x.toExponential().replace(/e\+?(-?)(\d+)$/, (m, sg, d) => `e${sg || "+"}${d}`);
}

const coord = (c) => `${nombreWkt(c[0])} ${nombreWkt(c[1])}`;
const ferme = (anneau) => {
  if (!anneau.length) return anneau;
  const [a, b] = [anneau[0], anneau[anneau.length - 1]];
  return a[0] === b[0] && a[1] === b[1] ? anneau : [...anneau, a];
};
const anneauWkt = (a) => `(${ferme(a).map(coord).join(", ")})`;
const polygoneWkt = (rings) => `(${rings.map(anneauWkt).join(", ")})`;

/** WKT d'une géométrie GeoJSON, identique à `shape(geom).wkt` de Shapely 2.x. */
export function versWkt(g) {
  const t = g.type;
  const c = g.coordinates;
  const vide = (nom) => `${nom} EMPTY`;
  switch (t) {
    case "Point":
      return !c || !c.length ? vide("POINT") : `POINT (${coord(c)})`;
    case "LineString":
      return !c.length ? vide("LINESTRING") : `LINESTRING (${c.map(coord).join(", ")})`;
    case "LinearRing":
      return !c.length ? vide("LINEARRING") : `LINEARRING (${c.map(coord).join(", ")})`;
    case "Polygon":
      return !c.length || !c[0].length ? vide("POLYGON") : `POLYGON ${polygoneWkt(c)}`;
    case "MultiPoint":
      return !c.length ? vide("MULTIPOINT") : `MULTIPOINT (${c.map((p) => `(${coord(p)})`).join(", ")})`;
    case "MultiLineString":
      return !c.length ? vide("MULTILINESTRING")
        : `MULTILINESTRING (${c.map((l) => `(${l.map(coord).join(", ")})`).join(", ")})`;
    case "MultiPolygon":
      return !c.length ? vide("MULTIPOLYGON") : `MULTIPOLYGON (${c.map(polygoneWkt).join(", ")})`;
    case "GeometryCollection":
      return !g.geometries.length ? vide("GEOMETRYCOLLECTION")
        : `GEOMETRYCOLLECTION (${g.geometries.map(versWkt).join(", ")})`;
    default:
      throw new Error(`Type de géométrie inconnu : ${t}`);
  }
}

const estNombrePython = (s) => /^[-+]?((\d+(\.\d*)?)|(\.\d+))([eE][-+]?\d+)?$/.test(s)
  || /^[-+]?(inf|infinity|nan)$/i.test(s);

/** Clé normalisée de `rid` : WKT découpé, chaque nombre réécrit à 3 décimales. */
export function cleNormalisee(geomOuWkt) {
  const wkt = typeof geomOuWkt === "string" ? geomOuWkt : versWkt(geomOuWkt);
  return wkt.replaceAll("(", " ( ").replaceAll(")", " ) ").replaceAll(",", " , ")
    .split(/\s+/).filter(Boolean)
    .map((x) => (estNombrePython(x) ? pythonFixe(Number(/inf/i.test(x) ? (x.startsWith("-") ? -Infinity : Infinity) : x), 3) : x))
    .join(" ");
}

/** Identifiant stable « préfixe-sha1[:10] » (Profero Plan, redistribution/state.py : rid). */
export function identifiantStable(prefixe, geom) {
  return `${prefixe}-${sha1Hex(cleNormalisee(geom)).slice(0, 10)}`;
}

// ── sha1 (FIPS 180-4), sans dépendance : le module doit tourner dans le navigateur et sous Node.
export function sha1Hex(texte) {
  const octets = new TextEncoder().encode(texte);
  const l = octets.length;
  const nBlocs = ((l + 8) >> 6) + 1;
  const w = new Uint32Array(nBlocs * 16);
  for (let i = 0; i < l; i++) w[i >> 2] |= octets[i] << (24 - (i % 4) * 8);
  w[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
  w[nBlocs * 16 - 1] = l * 8;
  w[nBlocs * 16 - 2] = Math.floor((l * 8) / 2 ** 32);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const m = new Uint32Array(80);
  const rotl = (x, n) => (x << n) | (x >>> (32 - n));
  for (let b = 0; b < nBlocs; b++) {
    for (let t = 0; t < 16; t++) m[t] = w[b * 16 + t];
    for (let t = 16; t < 80; t++) m[t] = rotl(m[t - 3] ^ m[t - 8] ^ m[t - 14] ^ m[t - 16], 1);
    let a = h0, bb = h1, c = h2, d = h3, e = h4;
    for (let t = 0; t < 80; t++) {
      let f, k;
      if (t < 20) { f = (bb & c) | (~bb & d); k = 0x5a827999; }
      else if (t < 40) { f = bb ^ c ^ d; k = 0x6ed9eba1; }
      else if (t < 60) { f = (bb & c) | (bb & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = bb ^ c ^ d; k = 0xca62c1d6; }
      const tmp = (rotl(a, 5) + f + e + k + m[t]) >>> 0;
      e = d; d = c; c = rotl(bb, 30) >>> 0; bb = a; a = tmp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, "0")).join("");
}

/** Lecture d'un WKT 2D (POINT, LINESTRING, POLYGON, MULTI…, GEOMETRYCOLLECTION) en GeoJSON. */
export function lireWkt(texte) {
  let i = 0;
  const espaces = () => { while (/\s/.test(texte[i])) i++; };
  const mot = () => { espaces(); const m = /^[A-Za-z]+/.exec(texte.slice(i)); i += m ? m[0].length : 0; return m ? m[0].toUpperCase() : ""; };
  const attendre = (c) => { espaces(); if (texte[i] !== c) throw new Error(`WKT : « ${c} » attendu en position ${i}`); i++; };
  const vide = () => { espaces(); if (texte.startsWith("EMPTY", i)) { i += 5; return true; } return false; };
  const nombre = () => { espaces(); const m = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?|^-?(Inf|NaN)/.exec(texte.slice(i)); i += m[0].length; return Number(m[0].replace("Inf", "Infinity")); };
  const point = () => [nombre(), nombre()];
  const liste = (lecteur) => {
    if (vide()) return [];
    attendre("(");
    const out = [lecteur()];
    for (espaces(); texte[i] === ","; espaces()) { i++; out.push(lecteur()); }
    attendre(")");
    return out;
  };
  const pointEntreParentheses = () => { espaces(); if (texte[i] === "(") { i++; const p = point(); attendre(")"); return p; } return point(); };
  const geometrie = () => {
    const t = mot();
    switch (t) {
      case "POINT": { if (vide()) return { type: "Point", coordinates: [] }; attendre("("); const p = point(); attendre(")"); return { type: "Point", coordinates: p }; }
      case "LINESTRING": case "LINEARRING": return { type: "LineString", coordinates: liste(point) };
      case "POLYGON": return { type: "Polygon", coordinates: liste(() => liste(point)) };
      case "MULTIPOINT": return { type: "MultiPoint", coordinates: liste(pointEntreParentheses) };
      case "MULTILINESTRING": return { type: "MultiLineString", coordinates: liste(() => liste(point)) };
      case "MULTIPOLYGON": return { type: "MultiPolygon", coordinates: liste(() => liste(() => liste(point))) };
      case "GEOMETRYCOLLECTION": return { type: "GeometryCollection", geometries: liste(geometrie) };
      default: throw new Error(`WKT : type inconnu « ${t} »`);
    }
  };
  return geometrie();
}
