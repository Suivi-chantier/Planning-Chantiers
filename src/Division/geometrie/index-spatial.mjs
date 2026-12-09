// Index spatial (module pur) : arbre STR, réponses dans le même ordre que Shapely.
//
// Reprise de GEOS TemplateSTRtree (Shapely : STRtree(geoms, node_capacity=10)) : regroupement
// des rectangles en tranches verticales triées par centre x, puis par centre y. L'ordre des
// réponses d'une requête est l'ordre de l'arbre (pas l'ordre d'insertion) : Profero Plan s'en
// sert (reconstruction des murs, ordre des propositions), il est donc reproduit à l'identique,
// y compris le tri de la bibliothèque C++ (std::sort de libstdc++, non stable) pour les ex-aequo.

import { enveloppe } from "./mesures.mjs";

// ── std::sort de libstdc++ (introsort + tri par insertion final), reproduit à l'identique ──
const SEUIL = 16;
function triInsertion(a, deb, fin, inf) {
  if (deb === fin) return;
  for (let i = deb + 1; i < fin; i++) {
    const v = a[i];
    if (inf(v, a[deb])) {
      for (let k = i; k > deb; k--) a[k] = a[k - 1];
      a[deb] = v;
    } else insertionNonGardee(a, i, inf);
  }
}
function insertionNonGardee(a, i, inf) {
  const v = a[i];
  let k = i - 1;
  while (inf(v, a[k])) {
    a[k + 1] = a[k];
    k--;
  }
  a[k + 1] = v;
}
function medianeEnTete(a, res, x, y, z, inf) {
  const echanger = (i) => { const t = a[res]; a[res] = a[i]; a[i] = t; };
  if (inf(a[x], a[y])) {
    if (inf(a[y], a[z])) echanger(y);
    else if (inf(a[x], a[z])) echanger(z);
    else echanger(x);
  } else if (inf(a[x], a[z])) echanger(x);
  else if (inf(a[y], a[z])) echanger(z);
  else echanger(y);
}
function partitionNonGardee(a, deb, fin, pivot, inf) {
  for (;;) {
    while (inf(a[deb], a[pivot])) deb++;
    fin--;
    while (inf(a[pivot], a[fin])) fin--;
    if (!(deb < fin)) return deb;
    const t = a[deb]; a[deb] = a[fin]; a[fin] = t;
    deb++;
  }
}
function ajusterTas(a, base, trou, n, v, inf) {
  const haut = trou;
  let second = trou;
  while (second < Math.floor((n - 1) / 2)) {
    second = 2 * (second + 1);
    if (inf(a[base + second], a[base + second - 1])) second--;
    a[base + trou] = a[base + second];
    trou = second;
  }
  if ((n & 1) === 0 && second === Math.floor((n - 2) / 2)) {
    second = 2 * (second + 1);
    a[base + trou] = a[base + second - 1];
    trou = second - 1;
  }
  let parent = Math.floor((trou - 1) / 2);
  while (trou > haut && inf(a[base + parent], v)) {
    a[base + trou] = a[base + parent];
    trou = parent;
    parent = Math.floor((trou - 1) / 2);
  }
  a[base + trou] = v;
}
function triParTas(a, deb, fin, inf) {
  const n = fin - deb;
  if (n >= 2) {
    for (let parent = Math.floor((n - 2) / 2); ; parent--) {
      ajusterTas(a, deb, parent, n, a[deb + parent], inf);
      if (parent === 0) break;
    }
  }
  for (let der = fin; der - deb > 1;) {
    der--;
    const v = a[der];
    a[der] = a[deb];
    ajusterTas(a, deb, 0, der - deb, v, inf);
  }
}
function boucleIntrosort(a, deb, fin, profondeur, inf) {
  while (fin - deb > SEUIL) {
    if (profondeur === 0) {
      triParTas(a, deb, fin, inf);
      return;
    }
    profondeur--;
    const mil = deb + Math.floor((fin - deb) / 2);
    medianeEnTete(a, deb, deb + 1, mil, fin - 1, inf);
    const coupe = partitionNonGardee(a, deb + 1, fin, deb, inf);
    boucleIntrosort(a, coupe, fin, profondeur, inf);
    fin = coupe;
  }
}
/** std::sort(a.begin()+deb, a.begin()+fin, inf) de libstdc++ (tri en place). */
export function triCpp(a, inf, deb = 0, fin = a.length) {
  if (fin - deb < 2) return a;
  boucleIntrosort(a, deb, fin, 2 * (31 - Math.clz32(fin - deb)), inf);
  if (fin - deb > SEUIL) {
    triInsertion(a, deb, deb + SEUIL, inf);
    for (let i = deb + SEUIL; i < fin; i++) insertionNonGardee(a, i, inf);
  } else triInsertion(a, deb, fin, inf);
  return a;
}

// ── arbre STR ───────────────────────────────────────────────────────────────────────────
const seCoupent = (e, f) => !(f[0] > e[2] || f[2] < e[0] || f[1] > e[3] || f[3] < e[1]);

/**
 * Arbre STR. `elements` : géométries GeoJSON ou rectangles [xmin, ymin, xmax, ymax] ; les
 * éléments vides sont ignorés (comme Shapely) mais gardent leur indice.
 */
export class ArbreSTR {
  constructor(elements, capacite = 10) {
    this.capacite = capacite;
    this.noeuds = [];
    elements.forEach((g, i) => {
      const env = Array.isArray(g) && typeof g[0] === "number" ? g : g ? enveloppe(g) : null;
      if (env) this.noeuds.push({ env, item: i, enfants: null });
    });
    this.nbElements = this.noeuds.length;
    this.racine = null;
    this.construire();
  }
  tranches(n) { return Math.ceil(Math.sqrt(Math.ceil(n / this.capacite))); }
  construire() {
    if (!this.noeuds.length) return;
    let debut = 0, nombre = this.noeuds.length;
    while (nombre > 1) {
      this.creerParents(debut, nombre);
      debut += nombre;
      nombre = this.noeuds.length - debut;
    }
    this.racine = this.noeuds[this.noeuds.length - 1];
    this.noeuds.forEach((n, i) => { n.pos = i; });
  }
  creerParents(debut, nombre) {
    const nbTranches = this.tranches(nombre);
    const parTranche = Math.ceil(nombre / nbTranches);
    const fin = debut + nombre;
    triCpp(this.noeuds, (a, b) => a.env[0] + a.env[2] < b.env[0] + b.env[2], debut, fin);
    let dt = debut;
    for (let j = 0; j < nbTranches; j++) {
      const n = Math.min(fin - dt, parTranche);
      const ft = dt + n;
      triCpp(this.noeuds, (a, b) => a.env[1] + a.env[3] < b.env[1] + b.env[3], dt, ft);
      for (let p = dt; p < ft;) {
        const k = Math.min(this.capacite, ft - p);
        const enfants = this.noeuds.slice(p, p + k);
        const env = [Infinity, Infinity, -Infinity, -Infinity];
        for (const c of enfants) {
          env[0] = Math.min(env[0], c.env[0]); env[1] = Math.min(env[1], c.env[1]);
          env[2] = Math.max(env[2], c.env[2]); env[3] = Math.max(env[3], c.env[3]);
        }
        this.noeuds.push({ env, item: null, enfants });
        p += k;
      }
      dt = ft;
    }
  }
  /** Indices des éléments dont le rectangle englobant touche `g` (géométrie ou rectangle), ordre de l'arbre. */
  requete(g) {
    const env = Array.isArray(g) && typeof g[0] === "number" ? g : enveloppe(g);
    const out = [];
    if (!this.racine || !env || !seCoupent(this.racine.env, env)) return out;
    const visiter = (n) => {
      for (const c of n.enfants) {
        if (!seCoupent(c.env, env)) continue;
        if (c.enfants === null) out.push(c.item);
        else visiter(c);
      }
    };
    if (this.racine.enfants === null) out.push(this.racine.item);
    else visiter(this.racine);
    return out;
  }
  /**
   * Paires d'éléments dont les rectangles se touchent (TemplateSTRtree::queryPairs), dans
   * l'ordre de GEOS. `visiteur(i, j)` renvoie false pour interrompre la recherche en cours ;
   * comme dans GEOS, l'interruption ne vaut que pour la feuille courante : la boucle externe
   * reprend avec la feuille suivante (comportement reproduit car il influe sur les messages
   * de validation).
   */
  paires(visiteur) {
    if (this.nbElements < 2) return;
    const parcourir = (q, n) => {
      for (const c of n.enfants) {
        if (c.enfants === null) {
          if (c.pos > q.pos && seCoupent(c.env, q.env) && visiteur(q.item, c.item) === false) return false;
        } else if (seCoupent(c.env, q.env) && parcourir(q, c) === false) return false;
      }
      return true;
    };
    for (let i = 0; i < this.nbElements; i++) parcourir(this.noeuds[i], this.racine);
  }
  /** Éléments dans l'ordre des feuilles de l'arbre (TemplateSTRtree::items). */
  elementsOrdonnes() {
    return this.noeuds.slice(0, this.nbElements).map((n) => n.item);
  }
}
