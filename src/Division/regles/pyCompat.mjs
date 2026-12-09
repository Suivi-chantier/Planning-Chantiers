// Équivalents exacts de quelques comportements numériques de Python utilisés par Profero Plan
// (arrondi, somme, écriture des nombres dans les messages). Module pur, sans dépendance.
//
// Pourquoi : « mêmes résultats que Profero Plan » ; un arrondi ou une somme calculés autrement
// peuvent changer la 2e décimale d'une note ou le texte d'un message.

/** Développement décimal exact (chaîne, sans signe) de |x|, jusqu'à 100 chiffres après la virgule. */
function decimalExact(x) {
  return Math.abs(x).toFixed(100);
}

/**
 * round(x, n) de Python : arrondi de la valeur binaire EXACTE, au pair en cas d'égalité parfaite.
 * (toFixed de JavaScript arrondit l'égalité vers le haut : 0.125 -> 0.13 au lieu de 0.12.)
 */
export function pyRound(x, n = 0) {
  if (!Number.isFinite(x)) return x;
  const s = decimalExact(x);
  const [ent, frac = ""] = s.split(".");
  const garde = frac.slice(0, n);
  const reste = frac.slice(n);
  let chiffres = ent + garde; // entier décimal à arrondir
  const premier = reste.charCodeAt(0) - 48;
  const apres = reste.slice(1);
  let monter = false;
  if (premier > 5) monter = true;
  else if (premier === 5) {
    if (/[1-9]/.test(apres)) monter = true;
    else {
      const dernier = chiffres.charCodeAt(chiffres.length - 1) - 48;
      monter = dernier % 2 === 1; // égalité parfaite : au pair
    }
  }
  if (monter) {
    const tab = chiffres.split("").map(Number);
    let i = tab.length - 1;
    while (i >= 0) {
      if (tab[i] === 9) {
        tab[i] = 0;
        i -= 1;
      } else {
        tab[i] += 1;
        break;
      }
    }
    if (i < 0) tab.unshift(1);
    chiffres = tab.join("");
  }
  const lg = chiffres.length;
  const texte = n > 0 ? `${chiffres.slice(0, lg - n) || "0"}.${chiffres.slice(lg - n)}` : chiffres;
  const v = Number(texte);
  return x < 0 ? -v : v;
}

/** Format f"{x:.Nf}" de Python (arrondi exact au pair). */
export function pyFixed(x, n) {
  const t = Math.abs(pyRound(x, n)).toFixed(n);
  return x < 0 || Object.is(x, -0) ? `-${t}` : t; // Python garde le signe : f"{-0.001:.2f}" = "-0.00"
}

/**
 * sum() de Python 3.12 sur des nombres flottants : somme compensée de Neumaier
 * (premier terme ajouté tel quel, compensation ajoutée à la fin si non nulle).
 * Une liste vide vaut 0.
 */
export function pySum(valeurs) {
  let i = 0;
  const n = valeurs.length;
  if (n === 0) return 0;
  // Python additionne d'abord les entiers exactement, puis passe en flottant au premier flottant.
  // Ici, tous les nombres sont des flottants JavaScript : on applique Neumaier dès le 2e terme.
  let f = 0 + valeurs[i];
  i += 1;
  let c = 0.0;
  for (; i < n; i += 1) {
    const x = valeurs[i];
    const t = f + x;
    if (Math.abs(f) >= Math.abs(x)) c += (f - t) + x;
    else c += (x - t) + f;
    f = t;
  }
  if (c !== 0 && Number.isFinite(c)) f += c;
  return f;
}

/** repr() d'un flottant Python (« 3.0 », « 0.35 », « 1e-05 »). */
export function pyFloatRepr(x) {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const a = Math.abs(x);
  if (a >= 1e16 || a < 1e-4) {
    let [m, e] = x.toExponential().split("e");
    const ev = Number(e);
    const es = `${ev < 0 ? "-" : "+"}${String(Math.abs(ev)).padStart(2, "0")}`;
    return `${m}e${es}`;
  }
  const s = String(x);
  return Number.isInteger(x) ? `${s}.0` : s;
}

/** str() d'une valeur Python simple, telle qu'écrite dans un f-string. */
export function pyStr(v, entier = false) {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return entier && Number.isInteger(v) ? String(v) : pyFloatRepr(v);
  return String(v);
}

/** repr() d'une chaîne Python. */
export function pyStrRepr(s) {
  if (s.includes("'") && !s.includes('"')) return `"${s}"`;
  return `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/** repr() d'une liste de chaînes Python : ['a', 'b']. */
export function pyListRepr(liste) {
  return `[${liste.map((x) => (typeof x === "string" ? pyStrRepr(x) : pyStr(x))).join(", ")}]`;
}

/** Format f"{x:g}" de Python (6 chiffres significatifs, zéros inutiles retirés). */
export function pyG(x) {
  if (x === 0) return "0";
  if (!Number.isFinite(x)) return Number.isNaN(x) ? "nan" : x > 0 ? "inf" : "-inf";
  const exp = Math.floor(Math.log10(Math.abs(Number(x.toPrecision(6)))));
  if (exp < -4 || exp >= 6) {
    let [m, e] = x.toExponential(5).split("e");
    m = m.replace(/\.?0+$/, "");
    const ev = Number(e);
    return `${m}e${ev < 0 ? "-" : "+"}${String(Math.abs(ev)).padStart(2, "0")}`;
  }
  const t = x.toFixed(Math.max(0, 5 - exp));
  return t.includes(".") ? t.replace(/\.?0+$/, "") : t;
}
