// Discrétisation des arcs (ARC, arrondis « bulge » des LWPOLYLINE) en suites de points
// (module pur). Réécriture de `make_path(...).flattening(tolérance)` d'ezdxf 1.4.5 utilisé
// par Profero Plan : l'arc est d'abord converti en courbes de Bézier cubiques (une par quart
// de tour au plus), puis chaque courbe est subdivisée récursivement tant que l'écart entre la
// courbe et la corde dépasse la tolérance. Même algorithme, donc même nombre de points.

import { Repere, etendueAngle, procheReel, procheVec, normaliser, vectoriel, norme, fois, ajouter } from "./dxfTransformations.mjs";

const TAU = 2 * Math.PI;
const FACTEUR_TANGENTE = 4 / 3;
const modulo = (a, b) => ((a % b) + b) % b;

/** Paramètres des Bézier d'un arc unité (cubic_bezier_arc_parameters). */
function* parametresArc(debut, fin, segments = 1) {
  const delta = fin - debut;
  if (!(delta > 0)) throw new Error("Delta angle from start- to end angle has to be > 0.");
  let n = Math.ceil((delta / Math.PI) * 2);
  if (segments > n) n = segments;
  const pas = delta / n;
  const t = FACTEUR_TANGENTE * Math.tan(pas / 4);
  let angle = debut;
  let fin0 = [Math.cos(angle), Math.sin(angle), 0];
  for (let i = 0; i < n; i++) {
    const d = fin0;
    angle += pas;
    fin0 = [Math.cos(angle), Math.sin(angle), 0];
    yield [d, [d[0] - d[1] * t, d[1] + d[0] * t, 0], [fin0[0] + fin0[1] * t, fin0[1] - fin0[0] * t, 0], fin0];
  }
}

/** Ellipse de construction d'un arc (ConstructionEllipse.from_arc), angles en degrés. */
function ellipseArc(centreOcs, rayon, extrusion, debutDeg, finDeg) {
  rayon = Math.abs(rayon);
  const r = new Repere(extrusion);
  const centre = r.versSg(centreOcs);
  const grandAxe = r.versSg([rayon, 0, 0]);
  const ext = [...extrusion];
  const petitAxe = normaliser(vectoriel(ext, grandAxe), norme(grandAxe));
  return { centre, grandAxe, petitAxe, debut: debutDeg * Math.PI / 180, fin: finDeg * Math.PI / 180 };
}

const pointEllipse = (el, p) => ajouter(ajouter(el.centre, fois(normaliser(el.grandAxe), Math.cos(p) * norme(el.grandAxe))), fois(normaliser(el.petitAxe), Math.sin(p) * norme(el.petitAxe)));

/** Courbes de Bézier d'une ellipse (cubic_bezier_from_ellipse). */
function beziersEllipse(el) {
  const etendue = etendueAngle(el.debut, el.fin);
  if (Math.abs(etendue) < 1e-9) return [];
  const debut = modulo(el.debut, TAU);
  let fin = debut + etendue;
  while (debut > fin) fin += TAU;
  const out = [];
  for (const cps of parametresArc(debut, fin)) {
    out.push(cps.map((c) => [
      el.centre[0] + el.grandAxe[0] * c[0] + el.petitAxe[0] * c[1],
      el.centre[1] + el.grandAxe[1] * c[0] + el.petitAxe[1] * c[1],
      el.centre[2] + el.grandAxe[2] * c[0] + el.petitAxe[2] * c[1],
    ]));
  }
  return out;
}

const inverser = (courbes) => courbes.map((c) => [c[3], c[2], c[1], c[0]]).reverse();

/** Chemin : point de départ + commandes (["L", p] ou ["C", p1, p2, fin]). */
class Chemin {
  constructor(depart = [0, 0, 0]) { this.depart = depart; this.cmds = []; }
  get fin() { const c = this.cmds[this.cmds.length - 1]; return c ? c[c.length - 1] : this.depart; }
  ligne(p) { this.cmds.push(["L", p]); }
  ajouterBeziers(courbes) {
    if (!courbes.length) return;
    if (procheVec(this.fin, courbes[courbes.length - 1][3])) courbes = inverser(courbes);
    for (const [a, c1, c2, b] of courbes) {
      if (!procheVec(a, this.fin)) this.ligne(a);
      if (procheVec(a, c1, 1e-15, 0) && procheVec(b, c2, 1e-15, 0)) this.ligne(b);
      else this.cmds.push(["C", c1, c2, b]);
    }
  }
}

/** Point d'une Bézier cubique (FastCubicCurve d'ezdxf : décalée sur le premier point). */
function pointBezier(c, t) {
  const o = c[0];
  const t2 = t * t, u = 1 - t;
  const b = 3 * u * u * t, cc = 3 * u * t2, d = t2 * t;
  const r = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    r[k] += (c[1][k] - o[k]) * b;
    r[k] += (c[2][k] - o[k]) * cc;
    r[k] += (c[3][k] - o[k]) * d;
    r[k] += o[k];
  }
  return r;
}

const distance3 = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

/** Discrétisation adaptative d'une Bézier (Bezier4P.flattening, 4 segments minimum). */
function aplatirBezier(c, tolerance, segments = 4) {
  const pts = [c[0]];
  let niveau = 0, erreur = false;
  const aplatir = (a, b, ta, tb) => {
    if (niveau > 1000) { erreur = true; return; }
    niveau += 1;
    const tm = (ta + tb) * 0.5;
    const m = pointBezier(c, tm);
    const milieu = [a[0] + (b[0] - a[0]) * 0.5, a[1] + (b[1] - a[1]) * 0.5, a[2] + (b[2] - a[2]) * 0.5];
    if (distance3(m, milieu) < tolerance) pts.push(b);
    else { aplatir(a, m, ta, tm); aplatir(m, b, tm, tb); }
    niveau -= 1;
  };
  const dt = 1 / segments;
  let t0 = 0, depart = c[0];
  while (t0 < 1) {
    let t1 = t0 + dt, fin;
    if (procheReel(t1, 1, 1e-9, 1e-12)) { fin = c[3]; t1 = 1; } else fin = pointBezier(c, t1);
    niveau = 0;
    aplatir(depart, fin, t0, t1);
    if (erreur) throw new Error("Bezier4P flattening error, check for very large coordinates");
    t0 = t1;
    depart = fin;
  }
  return pts;
}

/** Points d'un chemin aplati (Path.flattening) ; aucun point pour un chemin vide. */
function aplatirChemin(ch, tolerance) {
  if (!ch.cmds.length) return [];
  const out = [ch.depart];
  let depart = ch.depart;
  for (const c of ch.cmds) {
    if (c[0] === "L") { out.push(c[1]); depart = c[1]; continue; }
    const pts = aplatirBezier([depart, c[1], c[2], c[3]], tolerance);
    out.push(...pts.slice(1));
    depart = c[3];
  }
  return out;
}

/** Points (repère général, unités du dessin) d'un ARC discrétisé à `tolerance` près. */
export function pointsArc(arc, tolerance) {
  const ch = new Chemin();
  if (Math.abs(arc.radius) > 1e-12) {
    const el = ellipseArc(arc.center, arc.radius, arc.extrusion, arc.start_angle, arc.end_angle);
    if (Math.abs(etendueAngle(el.debut, el.fin)) >= 1e-9) {
      ch.depart = pointEllipse(el, el.debut);
      ch.ajouterBeziers(beziersEllipse(el));
    }
  }
  return aplatirChemin(ch, tolerance);
}

const angle2 = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);

/** Arc d'un arrondi (bulge_to_arc) : centre, angles de début et de fin, rayon. */
function arcDeBulge(a, b, bulge) {
  const r = (Math.hypot(b[0] - a[0], b[1] - a[1]) * (1 + bulge * bulge)) / 4 / bulge;
  const ang = angle2(a, b) + (Math.PI / 2 - Math.atan(bulge) * 2);
  const c = [a[0] + Math.cos(ang) * r, a[1] + Math.sin(ang) * r];
  if (bulge < 0) return [c, angle2(c, b), angle2(c, a), Math.abs(r)];
  return [c, angle2(c, a), angle2(c, b), Math.abs(r)];
}

/** Points (repère général) d'une LWPOLYLINE à arrondis, discrétisée à `tolerance` près. */
export function pointsPolyligne(pl, tolerance) {
  const ch = new Chemin();
  const PROCHE = 1e-10;
  const arrondi = (p1, p2, bulge) => {
    if (procheVec(p1, p2, PROCHE, 0)) return;
    let [c, da, fa, r] = arcDeBulge(p1, p2, bulge);
    da = modulo(da, TAU); fa = modulo(fa, TAU);
    if (da > fa) fa += TAU;
    const el = ellipseArc([c[0], c[1], 0], r, [0, 0, 1], (da * 180) / Math.PI, (fa * 180) / Math.PI);
    let courbes = beziersEllipse(el);
    if (courbes.length && procheVec(courbes[0][0], p2, PROCHE, 0)) courbes = inverser(courbes);
    ch.ajouterBeziers(courbes);
  };
  let prec = null, bulgePrec = 0;
  for (const p of pl.points) {
    let bulge = p[4];
    if (Math.abs(bulge) < 1e-6) bulge = 0;
    const pt = [p[0], p[1], 0];
    if (prec === null) { ch.depart = pt; prec = pt; bulgePrec = bulge; continue; }
    if (bulgePrec) arrondi(prec, pt, bulgePrec);
    else ch.ligne(pt);
    prec = pt;
    bulgePrec = bulge;
  }
  if (pl.closed && !procheVec(ch.depart, ch.fin, PROCHE, 0)) {
    if (bulgePrec) arrondi(ch.fin, ch.depart, bulgePrec);
    else ch.ligne(ch.depart);
  }
  const r = new Repere(pl.extrusion);
  if (r.transforme || pl.elevation) {
    const vers = (p) => r.versSg([p[0], p[1], pl.elevation]);
    ch.depart = vers(ch.depart);
    ch.cmds = ch.cmds.map((c) => [c[0], ...c.slice(1).map(vers)]);
  }
  return aplatirChemin(ch, tolerance);
}
