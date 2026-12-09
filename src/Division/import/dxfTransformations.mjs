// Repères et transformations des entités DXF (module pur) : repère propre à l'entité (OCS,
// « arbitrary axis algorithm »), matrice d'un bloc inséré, et entités « virtuelles » d'un
// bloc (son contenu placé à l'emplacement de l'insertion). Réécriture des fonctions d'ezdxf
// 1.4.5 utilisées par Profero Plan (Matrix44, OCS, OCSTransform, Insert.matrix44,
// virtual_entities), avec les mêmes conventions (vecteurs lignes, angles en degrés).

import { ErreurDxf } from "./dxfLecture.mjs";

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

// ── vecteurs [x, y, z] ──────────────────────────────────────────────────────────────────
export const ajouter = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const soustraire = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const fois = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const scalaire = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vectoriel = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norme = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export function normaliser(a, longueur = 1) {
  const n = norme(a);
  if (n === 0) throw new ErreurDxf("float division by zero");
  return fois(a, longueur / n);
}
/** isclose d'ezdxf (tolérances relative 1e-9 et absolue 1e-12 par défaut). */
export const procheReel = (a, b, rel = 1e-9, abs = 1e-12) => {
  const d = Math.abs(b - a);
  return d <= Math.abs(rel * b) || d <= Math.abs(rel * a) || d <= abs;
};
export const procheVec = (a, b, rel = 1e-9, abs = 1e-12) => procheReel(a[0], b[0], rel, abs) && procheReel(a[1], b[1], rel, abs) && procheReel(a[2], b[2], rel, abs);
export const angleVec = (a) => Math.atan2(a[1], a[0]);
export const depuisAngle = (a, l = 1) => [Math.cos(a) * l, Math.sin(a) * l, 0];

// ── matrices 4 x 4 (vecteurs lignes, comme ezdxf) ───────────────────────────────────────
export const identite = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function produit(m1, m2) {
  const r = new Array(16);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      r[i * 4 + j] = m1[i * 4] * m2[j] + m1[i * 4 + 1] * m2[4 + j] + m1[i * 4 + 2] * m2[8 + j] + m1[i * 4 + 3] * m2[12 + j];
    }
  }
  return r;
}
export const transformer = (m, v) => [
  v[0] * m[0] + v[1] * m[4] + v[2] * m[8] + m[12],
  v[0] * m[1] + v[1] * m[5] + v[2] * m[9] + m[13],
  v[0] * m[2] + v[1] * m[6] + v[2] * m[10] + m[14],
];
export const transformerDirection = (m, v) => [
  v[0] * m[0] + v[1] * m[4] + v[2] * m[8],
  v[0] * m[1] + v[1] * m[5] + v[2] * m[9],
  v[0] * m[2] + v[1] * m[6] + v[2] * m[10],
];
const ucs = (ux, uy, uz) => [ux[0], ux[1], ux[2], 0, uy[0], uy[1], uy[2], 0, uz[0], uz[1], uz[2], 0, 0, 0, 0, 1];
function rotationAxe(axe, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), u = 1 - c;
  const [x, y, z] = normaliser(axe);
  return [
    x * x * u + c, y * x * u + z * s, x * z * u - y * s, 0,
    x * y * u - z * s, y * y * u + c, y * z * u + x * s, 0,
    x * z * u + y * s, y * z * u - x * s, z * z * u + c, 0,
    0, 0, 0, 1,
  ];
}

// ── repère propre à l'entité (OCS) ──────────────────────────────────────────────────────
const Z = [0, 0, 1];
export class Repere {
  constructor(extrusion = Z) {
    const az = normaliser(extrusion);
    this.transforme = !procheVec(az, Z);
    if (this.transforme) {
      let ax = Math.abs(az[0]) < 1 / 64 && Math.abs(az[1]) < 1 / 64 ? vectoriel([0, 1, 0], az) : vectoriel(Z, az);
      ax = normaliser(ax);
      const ay = normaliser(vectoriel(az, ax));
      this.ux = ax; this.uy = ay; this.uz = az;
    } else {
      this.ux = [1, 0, 0]; this.uy = [0, 1, 0]; this.uz = Z;
    }
  }
  versSg(p) {
    if (!this.transforme) return [p[0], p[1], p[2] ?? 0];
    const z = p[2] ?? 0;
    return [
      p[0] * this.ux[0] + p[1] * this.uy[0] + z * this.uz[0],
      p[0] * this.ux[1] + p[1] * this.uy[1] + z * this.uz[1],
      p[0] * this.ux[2] + p[1] * this.uy[2] + z * this.uz[2],
    ];
  }
  depuisSg(p) {
    if (!this.transforme) return [p[0], p[1], p[2] ?? 0];
    return [scalaire(p, this.ux), scalaire(p, this.uy), scalaire(p, this.uz)];
  }
}

/** Écart angulaire positif d'un arc (arc_angle_span_rad d'ezdxf). */
export function etendueAngle(debut, fin) {
  const TAU = 2 * Math.PI;
  if (procheReel(debut, fin, 1e-9, 1e-12)) return 0;
  const mod = (a, b) => ((a % b) + b) % b;
  debut = mod(debut, TAU);
  if (procheReel(debut, mod(fin, TAU), 1e-9, 1e-12)) return TAU;
  if (!procheReel(fin, TAU, 1e-9, 1e-12)) fin = mod(fin, TAU);
  if (fin < debut) fin += TAU;
  return fin - debut;
}

/** OCSTransform d'ezdxf : passage d'un repère d'entité à l'autre par une matrice. */
export class TransformationRepere {
  constructor(extrusion, m, ancien = null, nouveau = null) {
    this.m = m;
    if (ancien) {
      this.ancien = ancien; this.nouveau = nouveau; this.uniforme = true;
      return;
    }
    this.ancien = new Repere(extrusion);
    const x = transformerDirection(m, this.ancien.versSg([1, 0, 0]));
    const y = transformerDirection(m, this.ancien.versSg([0, 1, 0]));
    this.uniforme = Math.abs(scalaire(x, x) - scalaire(y, y)) <= Math.max(1e-9 * Math.max(scalaire(x, x), scalaire(y, y)), 1e-9);
    this.nouveau = new Repere(normaliser(vectoriel(x, y)));
  }
  get nouvelleExtrusion() { return this.nouveau.uz; }
  sommet(v) { return this.nouveau.depuisSg(transformer(this.m, this.ancien.versSg(v))); }
  direction(v) { return this.nouveau.depuisSg(transformerDirection(this.m, this.ancien.versSg(v))); }
  longueur(v) { return norme(transformerDirection(this.m, this.ancien.versSg(v))); }
  angle(a) { return angleVec(this.direction(depuisAngle(a))); }
  angleDeg(a) { return this.angle(a * RAD) * DEG; }
  anglesArcDeg(debut, fin) {
    debut *= RAD; fin *= RAD;
    let etendue = etendueAngle(debut, fin);
    const nd = this.angle(debut), nf = this.angle(fin);
    let nouvelle;
    if (procheReel(etendue, Math.PI, 1e-9, 0)) {
      etendue = 1;
      nouvelle = etendueAngle(nd, this.angle(debut + 1));
    } else if (procheReel(etendue, 2 * Math.PI, 1e-9, 0)) {
      return [nd * DEG, (nd + 2 * Math.PI) * DEG];
    } else nouvelle = etendueAngle(nd, nf);
    if (procheReel(etendue, nouvelle, 1e-8, 0)) return [nd * DEG, nf * DEG];
    return [nf * DEG, nd * DEG];
  }
}

/** Matrice d'un bloc inséré (Insert.matrix44 d'ezdxf). */
export function matriceInsertion(ins, bloc) {
  const r = new Repere(ins.extrusion);
  let m = ucs(fois(r.versSg([1, 0, 0]), ins.xscale), fois(r.versSg([0, 1, 0]), ins.yscale), fois(r.uz, ins.zscale));
  const a = ins.rotation * RAD;
  if (a) m = produit(m, rotationAxe(r.uz, a));
  let p = r.versSg(ins.insert);
  if (bloc) p = soustraire(p, transformerDirection(m, bloc.base));
  m[12] = p[0]; m[13] = p[1]; m[14] = p[2];
  return m;
}

// ── transformation d'une copie d'entité ─────────────────────────────────────────────────
class EchelleNonUniforme extends Error {}

function transformerExtrusionSansRepere(e, m) {
  let ext = e.extrusion;
  if (norme(ext) === 0) ext = Z;
  const n = transformerDirection(m, ext);
  e.extrusion = norme(n) === 0 ? Z : normaliser(n);
}

function transformerInsertion(e, m) {
  const r = new Repere(e.extrusion);
  let ux = transformerDirection(m, r.ux), uy = transformerDirection(m, r.uy), uz = transformerDirection(m, r.uz);
  const sx = norme(ux) * e.xscale, sz = norme(uz) * e.zscale;
  let sy = norme(uy) * e.yscale;
  ux = normaliser(ux); uy = normaliser(uy); uz = normaliser(uz);
  const tol = 1e-12;
  if (Math.abs(scalaire(ux, uz)) > tol || Math.abs(scalaire(ux, uy)) > tol || Math.abs(scalaire(uz, uy)) > tol) {
    return false; // repère non orthogonal : décomposé directement (voir entitesVirtuelles)
  }
  if (!procheVec(vectoriel(uz, ux), uy, 1e-9, tol)) sy = -sy;
  const t = new TransformationRepere(null, m, new Repere(e.extrusion), new Repere(uz));
  e.insert = t.sommet(e.insert);
  e.rotation = t.angleDeg(e.rotation);
  e.extrusion = uz;
  e.xscale = sx; e.yscale = sy; e.zscale = sz;
  return true;
}

function transformerEntite(e, m) {
  switch (e.type) {
    case "LINE":
      e.start = transformer(m, e.start); e.end = transformer(m, e.end);
      transformerExtrusionSansRepere(e, m);
      return true;
    case "POINT":
      e.location = transformer(m, e.location);
      transformerExtrusionSansRepere(e, m);
      return true;
    case "CIRCLE": case "ARC": {
      const t = new TransformationRepere(e.extrusion, m);
      if (!t.uniforme) throw new EchelleNonUniforme("CIRCLE/ARC does not support non uniform scaling");
      e.extrusion = t.nouvelleExtrusion;
      e.center = t.sommet(e.center);
      e.radius = t.longueur([e.radius, 0, 0]);
      if (e.type === "ARC" && !procheReel(etendueAngle(e.start_angle * RAD, e.end_angle * RAD) * DEG, 360, 1e-9, 0)) {
        [e.start_angle, e.end_angle] = t.anglesArcDeg(e.start_angle, e.end_angle);
      }
      return true;
    }
    case "LWPOLYLINE": {
      const t = new TransformationRepere(e.extrusion, m);
      if (!t.uniforme && e.points.some((p) => p[4])) throw new EchelleNonUniforme("LWPOLYLINE containing arcs (bulges) does not support non uniform scaling");
      const largeur = (w) => (Math.abs(w) > 1e-12 ? Math.max(t.longueur([Math.abs(w), 0, 0]), t.longueur([0, Math.abs(w), 0])) : 0);
      const sommets = e.points.map((p) => t.sommet([p[0], p[1], e.elevation]));
      e.points = e.points.map((p, i) => [sommets[i][0], sommets[i][1], largeur(p[2]), largeur(p[3]), p[4]]);
      if (sommets.length) e.elevation = sommets[0][2];
      if (e.const_width !== null) e.const_width = largeur(e.const_width);
      e.extrusion = t.nouvelleExtrusion;
      return true;
    }
    case "POLYLINE":
      for (const v of e.vertices) v.location = transformer(m, v.location);
      return true;
    case "TEXT": {
      if (!e.align_point) e.align_point = e.insert;
      const t = new TransformationRepere(e.extrusion, m);
      e.insert = t.sommet(e.insert);
      e.align_point = t.sommet(e.align_point);
      const rot = e.rotation ?? 0;
      const nr = t.angleDeg(rot);
      let ys = t.longueur(depuisAngle((rot + 90) * RAD));
      if (!t.uniforme) {
        const ob = nr + 90 - angleVec(t.direction(depuisAngle((rot + 90 - e.oblique) * RAD))) * DEG;
        ys *= Math.cos(ob * RAD);
      }
      e.height *= ys;
      e.rotation = nr;
      e.extrusion = t.nouvelleExtrusion;
      return true;
    }
    case "MTEXT": {
      const r = new Repere(e.extrusion);
      const dir = e.text_direction ?? r.versSg(depuisAngle((e.rotation ?? 0) * RAD));
      const ancienneHauteur = normaliser(vectoriel(e.extrusion, dir));
      const nd = transformerDirection(m, dir);
      const x = transformerDirection(m, r.versSg([1, 0, 0])), y = transformerDirection(m, r.versSg([0, 1, 0]));
      const nouvelleExt = normaliser(vectoriel(x, y));
      const nh = transformerDirection(m, ancienneHauteur);
      e.insert = transformer(m, e.insert);
      e.char_height *= norme(nh);
      e.text_direction = normaliser(nd);
      e.rotation = null; // rotation remplacée par la direction du texte (ezdxf)
      e.extrusion = nouvelleExt;
      return true;
    }
    case "INSERT":
      return transformerInsertion(e, m);
    case "DIMENSION": {
      const t = new TransformationRepere(e.extrusion, m);
      if (e.angle !== null) e.angle = t.angleDeg(e.angle);
      for (const k of ["defpoint", "defpoint2", "defpoint3", "defpoint4"]) e[k] = transformer(m, e[k]);
      e.extrusion = t.nouvelleExtrusion;
      return true;
    }
    default:
      return null; // type non transformable : ignoré (comme ezdxf)
  }
}

const copier = (e) => {
  const c = { ...e, handle: null, der: e.der, tags: e.tags };
  for (const k of ["start", "end", "location", "center", "insert", "align_point", "text_direction", "defpoint", "defpoint2", "defpoint3", "defpoint4", "extrusion"]) {
    if (Array.isArray(e[k])) c[k] = [...e[k]];
  }
  if (e.points) c.points = e.points.map((p) => [...p]);
  if (e.vertices) c.vertices = e.vertices.map((v) => ({ ...v, location: [...v.location] }));
  return c;
};

/** Arc → ellipse (échelle non uniforme) : conservée comme entité ELLIPSE (non exploitée). */
const ellipse = (e) => ({ type: "ELLIPSE", handle: null, layer: e.layer, extrusion: e.extrusion, der: new Map(), tags: [] });

/** Segments d'une LWPOLYLINE en LINE / ARC virtuels (LWPolyline.virtual_entities). */
function segmentsPolyligne(e) {
  const out = [];
  const r = new Repere(e.extrusion);
  const pts = e.points;
  const n = pts.length;
  const paires = [];
  for (let i = 0; i + 1 < n; i++) paires.push([pts[i], pts[i + 1]]);
  if (e.closed && n > 1) paires.push([pts[n - 1], pts[0]]);
  for (const [a, b] of paires) {
    if (a[4]) {
      out.push({ type: "ARC", handle: null, layer: e.layer, extrusion: e.extrusion, der: new Map(), tags: [] });
    } else {
      out.push({ type: "LINE", handle: null, layer: e.layer, extrusion: [0, 0, 1], der: new Map(), tags: [],
        start: r.versSg([a[0], a[1], e.elevation]), end: r.versSg([b[0], b[1], e.elevation]) });
    }
  }
  return out;
}

/**
 * Entités virtuelles d'une insertion de bloc (virtual_entities d'ezdxf) : copies sans
 * poignée, placées par la matrice de l'insertion. `blocs` : définitions lues par lireDxf.
 */
export function entitesVirtuelles(ins, blocs) {
  const bloc = blocs.get(String(ins.name).toUpperCase());
  if (!bloc) throw new ErreurDxf(`Required block definition for "${ins.name}" does not exist.`);
  const m = matriceInsertion(ins, bloc);
  const out = [];
  const traiter = (liste) => {
    for (const source of liste) {
      if (source.type === "ATTDEF") continue;
      const c = copier(source);
      try {
        const ok = transformerEntite(c, m);
        if (ok === null) continue;
        if (ok === false) { traiter(entitesVirtuelles(source, blocs)); continue; }
        out.push(c);
      } catch (err) {
        if (!(err instanceof EchelleNonUniforme)) throw err;
        if (c.type === "ARC" || c.type === "CIRCLE") {
          if (Math.abs(source.radius) > 1e-12) out.push(ellipse(c));
        } else if (c.type === "LWPOLYLINE") traiter(segmentsPolyligne(source));
      }
    }
  };
  traiter(bloc.entites);
  return out;
}
