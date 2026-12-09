// Comportements de Python 3.12 reproduits à l'identique pour l'import DXF (module pur).
//
// Profero Plan (Python) arrondit, mesure des distances et parcourt des ensembles d'entiers :
// pour obtenir les mêmes résultats (mêmes accrochages au millimètre, mêmes listes dans le
// même ordre), ces opérations sont refaites ici exactement comme CPython les fait.

/** round(x) de Python vers un entier : arrondi au plus proche, au pair en cas d'égalité. */
export function arrondiPair(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

// produit exact a*b = p + e (découpage de Veltkamp, sans FMA)
const SCINDE = 134217729; // 2^27 + 1
function produitExact(a, b) {
  const p = a * b;
  let t = SCINDE * a;
  const ah = t - (t - a), al = a - ah;
  t = SCINDE * b;
  const bh = t - (t - b), bl = b - bh;
  const e = ((ah * bh - p) + ah * bl + al * bh) + al * bl;
  return [p, e];
}

/**
 * math.hypot(x, y) / math.dist de Python 3.12 : racine de x² + y² correctement arrondie
 * (somme des carrés calculée exactement, puis une correction de Newton, comme CPython).
 */
export function hypot(x, y) {
  x = Math.abs(x); y = Math.abs(y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return Number.isNaN(x) || Number.isNaN(y) ? (x === Infinity || y === Infinity ? Infinity : NaN) : Infinity;
  if (x === 0) return y;
  if (y === 0) return x;
  // mise à l'échelle par une puissance de 2 (exacte) pour éviter dépassements et sous-dépassements
  const m = Math.max(x, y);
  const e = Math.floor(Math.log2(m));
  const k = Math.pow(2, -e);
  const xs = x * k, ys = y * k;
  const [p1, e1] = produitExact(xs, xs);
  const [p2, e2] = produitExact(ys, ys);
  // somme double-double des quatre termes
  let s = p1 + p2;
  let err = (p1 - (s - (s - p1))) + (p2 - (s - p1)) + e1 + e2;
  const t = s + err;
  err = err - (t - s);
  s = t;
  let h = Math.sqrt(s);
  // correction : h += (s - h²) / (2h), avec h² exact
  const [hh, he] = produitExact(h, h);
  const r = ((s - hh) - he) + err;
  h += r / (2 * h);
  return h / k;
}

export const dist = (a, b) => hypot(a[0] - b[0], a[1] - b[1]);

/** statistics.median de Python. */
export function mediane(valeurs) {
  const v = [...valeurs].sort((a, b) => a - b);
  const n = v.length;
  if (!n) throw new Error("no median for empty data");
  return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

/**
 * Ordre d'itération d'un ensemble Python d'entiers positifs (`set`), construit en ajoutant
 * les valeurs dans l'ordre donné (CPython 3.12, setobject.c : sondage linéaire puis
 * perturbation, agrandissement de la table aux 3/5). Renvoie les valeurs distinctes dans
 * l'ordre où Python les parcourt.
 */
export function ordreEnsemblePython(valeurs) {
  const LINEAIRE = 9, DECALAGE = 5;
  let masque = 7;
  let table = new Array(8).fill(null);
  let remplis = 0;
  const inserer = (t, m, v) => {
    let perturbe = v, i = v & m;
    for (;;) {
      if (t[i] === null) { t[i] = v; return; }
      if (i + LINEAIRE <= m) {
        for (let j = 1; j <= LINEAIRE; j++) if (t[i + j] === null) { t[i + j] = v; return; }
      }
      perturbe = Math.floor(perturbe / 32);
      i = (i * 5 + 1 + perturbe) & m;
    }
  };
  for (const v of valeurs) {
    if (!Number.isInteger(v) || v < 0 || v >= 2 ** 30) throw new Error("ordreEnsemblePython : entiers positifs seulement");
    // présence ?
    let perturbe = v, i = v & masque, trouve = false, libre = -1;
    sonde: for (;;) {
      const sondes = i + LINEAIRE <= masque ? LINEAIRE : 0;
      for (let j = 0; j <= sondes; j++) {
        const x = table[i + j];
        if (x === null) { libre = i + j; break sonde; }
        if (x === v) { trouve = true; break sonde; }
      }
      perturbe = Math.floor(perturbe / 2 ** DECALAGE);
      i = (i * 5 + 1 + perturbe) & masque;
    }
    if (trouve) continue;
    table[libre] = v;
    remplis += 1;
    if (remplis * 5 >= masque * 3) {
      let taille = 8;
      const minimum = remplis > 50000 ? remplis * 2 : remplis * 4;
      while (taille <= minimum) taille *= 2;
      const nouvelle = new Array(taille).fill(null);
      for (const x of table) if (x !== null) inserer(nouvelle, taille - 1, x);
      table = nouvelle;
      masque = taille - 1;
    }
  }
  return table.filter((x) => x !== null);
}

/** repr() d'une valeur Python simple (chaîne, nombre, None, liste, dictionnaire). */
export function reprPython(v) {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "string") {
    const q = v.includes("'") && !v.includes('"') ? '"' : "'";
    let s = "";
    for (const ch of v) {
      const c = ch.codePointAt(0);
      if (ch === "\\") s += "\\\\";
      else if (ch === q) s += `\\${q}`;
      else if (ch === "\n") s += "\\n";
      else if (ch === "\r") s += "\\r";
      else if (ch === "\t") s += "\\t";
      else if (c < 0x20 || c === 0x7f) s += `\\x${c.toString(16).padStart(2, "0")}`;
      else s += ch;
    }
    return q + s + q;
  }
  if (typeof v === "number") {
    if (Number.isInteger(v) && !Object.is(v, -0)) return String(v);
    return String(v);
  }
  if (Array.isArray(v)) return `[${v.map(reprPython).join(", ")}]`;
  return `{${Object.entries(v).map(([k, x]) => `${reprPython(k)}: ${reprPython(x)}`).join(", ")}}`;
}

/** Comparaison de deux listes de nombres comme Python (ordre lexicographique). */
export function compareListes(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return a.length - b.length;
}

/** Comparaison de chaînes par points de code (sorted() de Python). */
export function compareChaines(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
