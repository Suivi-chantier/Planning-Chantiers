// Polygonisation et découpe par une ligne (module pur), dans le même ordre que Shapely.
//
// Reprise de GEOS Polygonizer (algorithme JTS, licence EDL-1.0) : graphe planaire des lignes
// noeudées, suppression des pendants et des arêtes de coupure, anneaux minimaux, trous
// rattachés au plus petit contour qui les contient. La découpe reproduit `shapely.ops.split`
// (polygone / ligne) : union du contour et de la ligne, polygonisation, puis conservation des
// morceaux dont le point représentatif est à l'intérieur du polygone. L'ordre des morceaux et
// le sommet de départ de chaque anneau sont ceux de Shapely : les identifiants stables de la
// variante 3B en dépendent.

import { ArbreSTR, triCpp } from "./index-spatial.mjs";
import { localiserDansAnneau, localiserPoint, pointInterieur, polygonesDe, lignesDe, estAntihoraire, EXTERIEUR, INTERIEUR } from "./mesures.mjs";
import { orientation, memePoint } from "./robuste.mjs";
import { union } from "./superposition.mjs";
import { validerSurface } from "./validation.mjs";

const quadrant = (dx, dy) => (dx >= 0 ? (dy >= 0 ? 0 : 3) : dy >= 0 ? 1 : 2);

class Arete {
  constructor(de, vers, ptDirection, sens, ligne) {
    this.de = de;
    this.vers = vers;
    this.p1 = ptDirection;
    this.sens = sens;
    this.ligne = ligne;
    this.quad = quadrant(ptDirection[0] - de.pt[0], ptDirection[1] - de.pt[1]);
    this.marquee = false;
    this.etiquette = -1;
    this.suivante = null;
    this.anneau = null;
    this.sym = null;
  }
  comparer(e) {
    if (this.quad > e.quad) return 1;
    if (this.quad < e.quad) return -1;
    return orientation(e.de.pt, e.p1, this.p1);
  }
}

class Graphe {
  constructor() {
    this.noeuds = new Map();
    this.aretes = [];
  }
  noeud(pt) {
    const cle = `${pt[0]},${pt[1]}`;
    let n = this.noeuds.get(cle);
    if (!n) {
      n = { pt, sortantes: [], triees: true };
      this.noeuds.set(cle, n);
    }
    return n;
  }
  ajouterLigne(coords) {
    const pts = coords.filter((p, i) => i === 0 || !memePoint(p, coords[i - 1]));
    if (pts.length < 2) return;
    const a = this.noeud(pts[0]), b = this.noeud(pts[pts.length - 1]);
    const d0 = new Arete(a, b, pts[1], true, coords);
    const d1 = new Arete(b, a, pts[pts.length - 2], false, coords);
    d0.sym = d1;
    d1.sym = d0;
    a.sortantes.push(d0); a.triees = false;
    b.sortantes.push(d1); b.triees = false;
    this.aretes.push(d0, d1);
  }
  sortantes(n) {
    if (!n.triees) {
      triCpp(n.sortantes, (x, y) => x.comparer(y) < 0);
      n.triees = true;
    }
    return n.sortantes;
  }
  noeudsTries() {
    return [...this.noeuds.values()].sort((m, n) => m.pt[0] - n.pt[0] || m.pt[1] - n.pt[1]);
  }
  supprimerPendants() {
    const pile = this.noeudsTries().filter((n) => n.sortantes.length === 1);
    const degreActif = (n) => n.sortantes.filter((e) => !e.marquee).length;
    while (pile.length) {
      const n = pile.pop();
      for (const e of this.sortantes(n)) { e.marquee = true; e.sym.marquee = true; }
      for (const e of this.sortantes(n)) {
        if (degreActif(e.vers) === 1) pile.push(e.vers);
      }
    }
  }
  calculerSuivantesHoraires() {
    for (const n of this.noeudsTries()) {
      let debut = null, prec = null;
      for (const e of this.sortantes(n)) {
        if (e.marquee) continue;
        if (!debut) debut = e;
        if (prec) prec.sym.suivante = e;
        prec = e;
      }
      if (prec) prec.sym.suivante = debut;
    }
  }
  static aretesDeLAnneau(depart) {
    const out = [];
    let e = depart;
    do { out.push(e); e = e.suivante; } while (e !== depart);
    return out;
  }
  etiqueterAnneaux() {
    const departs = [];
    let etiquette = 1;
    for (const e of this.aretes) {
      if (e.marquee || e.etiquette >= 0) continue;
      departs.push(e);
      for (const x of Graphe.aretesDeLAnneau(e)) x.etiquette = etiquette;
      etiquette++;
    }
    return departs;
  }
  supprimerCoupures() {
    this.calculerSuivantesHoraires();
    this.etiqueterAnneaux();
    for (const e of this.aretes) {
      if (e.marquee) continue;
      if (e.etiquette === e.sym.etiquette) { e.marquee = true; e.sym.marquee = true; }
    }
  }
  suivantesAntihoraires(n, etiquette) {
    const es = this.sortantes(n);
    let premiere = null, precEntrante = null;
    for (let i = es.length; i > 0; i--) {
      const e = es[i - 1], sym = e.sym;
      const sortante = e.etiquette === etiquette ? e : null;
      const entrante = sym.etiquette === etiquette ? sym : null;
      if (!sortante && !entrante) continue;
      if (entrante) precEntrante = entrante;
      if (sortante) {
        if (precEntrante) { precEntrante.suivante = sortante; precEntrante = null; }
        if (!premiere) premiere = sortante;
      }
    }
    if (precEntrante) precEntrante.suivante = premiere;
  }
  anneaux() {
    this.calculerSuivantesHoraires();
    for (const e of this.aretes) e.etiquette = -1;
    const maximaux = this.etiqueterAnneaux();
    for (const depart of maximaux) {
      const etiquette = depart.etiquette;
      const noeudsInter = [];
      let e = depart;
      do {
        if (this.sortantes(e.de).filter((x) => x.etiquette === etiquette).length > 1) noeudsInter.push(e.de);
        e = e.suivante;
      } while (e !== depart);
      for (const n of noeudsInter) this.suivantesAntihoraires(n, etiquette);
    }
    const liste = [];
    for (const e of this.aretes) {
      if (e.marquee || e.anneau) continue;
      const anneau = { aretes: [], trous: [] };
      let x = e;
      do { anneau.aretes.push(x); x.anneau = anneau; x = x.suivante; } while (x !== e);
      liste.push(anneau);
    }
    return liste;
  }
}

function coordonneesAnneau(anneau) {
  const out = [];
  for (const e of anneau.aretes) {
    const c = e.sens ? e.ligne : [...e.ligne].reverse();
    for (const p of c) if (!out.length || !memePoint(out[out.length - 1], p)) out.push(p);
  }
  return out;
}
const env = (r) => {
  const e = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of r) {
    e[0] = Math.min(e[0], p[0]); e[1] = Math.min(e[1], p[1]);
    e[2] = Math.max(e[2], p[0]); e[3] = Math.max(e[3], p[1]);
  }
  return e;
};
const envContient = (e, f) => f[0] >= e[0] && f[2] <= e[2] && f[1] >= e[1] && f[3] <= e[3];
const envEgales = (e, f) => e[0] === f[0] && e[1] === f[1] && e[2] === f[2] && e[3] === f[3];

/**
 * Polygonisation de lignes déjà noeudées (Shapely `polygonize`). `lignes` : liste de listes
 * de points. Renvoie la liste des polygones GeoJSON, dans l'ordre de Shapely.
 */
export function polygoniser(lignes) {
  const g = new Graphe();
  for (const l of lignes) if (l.length) g.ajouterLigne(l);
  g.supprimerPendants();
  g.supprimerCoupures();
  const contours = [], trous = [];
  for (const a of g.anneaux()) {
    a.pts = coordonneesAnneau(a);
    if (a.pts.length <= 3 || !memePoint(a.pts[0], a.pts[a.pts.length - 1])) continue;
    if (!validerSurface({ type: "Polygon", coordinates: [a.pts] }).valide) continue;
    a.env = env(a.pts);
    (estAntihoraire(a.pts) ? trous : contours).push(a);
  }
  const index = new ArbreSTR(contours.map((c) => c.env));
  for (const t of trous) {
    let min = null;
    for (const i of index.requete(t.env)) {
      const c = contours[i];
      if (envEgales(c.env, t.env) || !envContient(c.env, t.env)) continue;
      const pt = t.pts.find((p) => !c.pts.some((q) => memePoint(p, q)));
      if (pt && localiserDansAnneau(pt, c.pts) !== EXTERIEUR && (!min || envContient(min.env, c.env))) min = c;
    }
    if (min) min.trous.push(t.pts);
  }
  return contours.map((c) => ({ type: "Polygon", coordinates: [c.pts, ...c.trous] }));
}

/** Lignes d'une géométrie quelconque (contour des polygones compris). */
function lignesDeContour(g) {
  if (g.type === "Polygon" || g.type === "MultiPolygon") {
    const ls = polygonesDe(g).flat();
    return ls.length === 1 ? { type: "LineString", coordinates: ls[0] } : { type: "MultiLineString", coordinates: ls };
  }
  return g;
}

/**
 * Découpe d'un polygone (ou multipolygone) par une ligne, comme `shapely.ops.split`.
 * Renvoie une GeometryCollection de polygones (le polygone entier si la ligne ne le coupe pas).
 */
export function decouper(g, ligne) {
  const morceaux = [];
  for (const poly of polygonesDe(g)) {
    const p = { type: "Polygon", coordinates: poly };
    const noeude = union(lignesDeContour(p), ligne);
    for (const m of polygoniser(lignesDe(noeude))) {
      if (localiserPoint(pointInterieur(m), p) === INTERIEUR) morceaux.push(m);
    }
  }
  return { type: "GeometryCollection", geometries: morceaux };
}
