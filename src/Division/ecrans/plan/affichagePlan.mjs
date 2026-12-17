// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — affichage du plan (tâche 6) : règles PURES reprises
// de l'éditeur Konva de Profero Plan (features/editor : viewport.ts, grid.ts,
// layers.ts, style.ts, labels.ts). Façade : affichagePlan.js.
//
// Transformation d'AFFICHAGE seulement : les coordonnées (mètres, Y vers le
// haut) et les surfaces viennent du moteur et ne sont jamais modifiées ni
// recalculées. Le résumé lit `area_m2` tel que l'import l'a écrit.
// ─────────────────────────────────────────────────────────────────────────────
import { DESSIN } from "../couleursPlan.mjs";
import { nomsPieces } from "../nomsPieces.mjs";
import { CALQUES_DOUBLONS_IMAPPER, profilImapperApplique } from "../../import/profilImapper.mjs";

// ── Calques d'affichage (layers.ts) ──────────────────────────────────────────
// Tâche 8 (projet design) : rangés derrière le bouton « Calques ». Par défaut,
// seuls les calques utiles (architecture) sont affichés ; les textes, cotes et
// traits bruts du relevé restent à un clic, et la légende dit combien
// d'éléments sont masqués (calquesMasques) : rien ne disparaît sans le dire.
export const CALQUES = Object.freeze([
  { cle: "enveloppe", libelle: "Enveloppe", visible: true, categorie: "Architecture" },
  { cle: "pieces", libelle: "Pièces", visible: true, categorie: "Architecture" },
  { cle: "murs", libelle: "Murs", visible: true, categorie: "Architecture" },
  { cle: "ouvertures", libelle: "Ouvertures", visible: true, categorie: "Architecture" },
  { cle: "contours", libelle: "Contours non reconnus", visible: true, categorie: "Architecture" },
  { cle: "annotations", libelle: "Textes et cotes", visible: false, categorie: "Annotations" },
  { cle: "faces", libelle: "Faces de murs (traits source)", visible: false, categorie: "Relevé brut" },
  { cle: "autres", libelle: "Autres traits", visible: false, categorie: "Relevé brut" },
  { cle: "releve", libelle: "Points de relevé", visible: false, categorie: "Relevé brut" },
  { cle: "stations", libelle: "Stations de scan", visible: false, categorie: "Relevé brut" },
]);
export const CATEGORIES_CALQUES = Object.freeze(["Architecture", "Annotations", "Relevé brut"]);
export const visibiliteParDefaut = () => new Set(CALQUES.filter((c) => c.visible).map((c) => c.cle));
/** Calques masqués qui contiennent des éléments : [{ cle, libelle, nombre }] (légende du plan). */
export const calquesMasques = (visibles, parCalque) => CALQUES.filter((c) => !visibles.has(c.cle) && parCalque[c.cle])
  .map((c) => ({ cle: c.cle, libelle: c.libelle, nombre: parCalque[c.cle] }));

/**
 * Hauteur du cadre du plan (px) adaptée à la fenêtre (tâche 8) : fixe pendant
 * l'affichage, la page défile normalement autour (pas de défilement imbriqué).
 */
export function hauteurPlanEcran(hauteurFenetre) {
  if (!Number.isFinite(hauteurFenetre)) return 520;
  return Math.min(640, Math.max(320, Math.round(hauteurFenetre * 0.62)));
}

/** Seuil (px) de changement de largeur du cadre qui déclenche « Ajuster à l'écran » (panneau latéral ouvert ou fermé). */
export const SEUIL_RECADRAGE_PX = 24;

/** Calque d'affichage d'un objet du plan. */
export function calqueDe(o) {
  const role = o?.properties?.role;
  if (role === "SURVEY_POINTS") return "releve";
  if (role === "SCAN_STATION") return "stations";
  if (role === "ENVELOPE") return "enveloppe";
  if (role === "WALL_FACE" || role === "WALL_FACE_UNPAIRED") return "faces";
  if (o.kind === "TEXT" || o.kind === "DIMENSION") return "annotations";
  if (o.element_type === "ROOM") return "pieces";
  if (o.element_type === "WALL") return "murs";
  if (["OPENING", "DOOR", "WINDOW"].includes(o.element_type)) return "ouvertures";
  // Points isolés d'un calque de relevé iMapper (V-SURV-PTS-…) : nuage de points de relevé.
  if (o.kind === "POINT" && /SURV-PTS/i.test(o.layer || "")) return "releve";
  if (o.kind === "POLYGON") return "contours";
  return "autres";
}

// ── Style (style.ts) : identifié = trait plein, proposé = tirets, inconnu = pointillés ──
export const STYLE_CLASSIFICATION = Object.freeze({
  IDENTIFIED: { libelle: "Identifié", tirets: null },
  PROPOSED: { libelle: "Proposé, à confirmer", tirets: [8, 4] },
  UNKNOWN: { libelle: "Inconnu", tirets: [2, 3] },
});

export function styleObjet(o, selectionne = false) {
  // Couleurs de dessin : ../couleursPlan.mjs (DESSIN.element, DESSIN.remplissage).
  const E = DESSIN.element;
  const R = DESSIN.remplissage;
  const couleur = o.element_type === "WALL" ? E.WALL
    : o.element_type === "DOOR" ? E.DOOR
    : o.element_type === "WINDOW" ? E.WINDOW
    : o.element_type === "OPENING" ? E.OPENING
    : o.element_type === "ROOM" ? E.ROOM
    : o.properties?.role === "ENVELOPE" ? E.ENVELOPE
    : E.AUTRE;
  const remplissage = o.kind !== "POLYGON" ? undefined
    : o.element_type === "WALL" ? (o.classification === "IDENTIFIED" ? R.murIdentifie : R.mur)
    : o.element_type === "ROOM" ? R.piece
    : o.properties?.role === "ENVELOPE" ? R.enveloppe
    : R.autre;
  return {
    trait: selectionne ? DESSIN.selection : couleur,
    epaisseur: selectionne ? 3 : o.properties?.role === "ENVELOPE" ? 2.5 : o.element_type === "WALL" ? 1.6 : o.element_type === "OPENING" ? 4 : 1.2,
    tirets: STYLE_CLASSIFICATION[o.classification]?.tirets ?? undefined,
    remplissage,
    opacite: o.properties?.geometry_error ? 0.6 : 1,
  };
}

// ── Vue (viewport.ts) : monde (m, Y vers le haut) → écran (px, Y vers le bas) ──
export const ECHELLE_MIN = 2;
export const ECHELLE_MAX = 5000;
export const PAS_ZOOM = 1.2;
const borne = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const versEcran = (vue, [x, y]) => [vue.decalX + x * vue.echelle, vue.decalY - y * vue.echelle];
export const versMonde = (vue, [sx, sy]) => [(sx - vue.decalX) / vue.echelle, (vue.decalY - sy) / vue.echelle];
export const transformationGroupe = (vue) => ({ x: vue.decalX, y: vue.decalY, scaleX: vue.echelle, scaleY: -vue.echelle });

/** Zoom centré sur un point écran : le point du plan sous le curseur (ou entre les doigts) reste fixe. */
export function zoomerEn(vue, ecran, facteur) {
  const echelle = borne(vue.echelle * facteur, ECHELLE_MIN, ECHELLE_MAX);
  const [wx, wy] = versMonde(vue, ecran);
  return { echelle, decalX: ecran[0] - wx * echelle, decalY: ecran[1] + wy * echelle };
}
export const deplacer = (vue, dx, dy) => ({ ...vue, decalX: vue.decalX + dx, decalY: vue.decalY + dy });

/** Cadre une emprise dans la zone (largeur × hauteur) avec une marge en px. */
export function cadrer(b, largeur, hauteur, marge = 40) {
  const w = Math.max(b.maxX - b.minX, 1e-6);
  const h = Math.max(b.maxY - b.minY, 1e-6);
  const echelle = borne(Math.min((largeur - 2 * marge) / w, (hauteur - 2 * marge) / h), ECHELLE_MIN, ECHELLE_MAX);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return { echelle, decalX: largeur / 2 - cx * echelle, decalY: hauteur / 2 + cy * echelle };
}

/** Pincement à deux doigts : nouvelle vue à partir de la vue au début du geste. */
export function pincer(vueDepart, [a0, b0], [a1, b1]) {
  const d0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1;
  const d1 = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]) || 1;
  const c0 = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2];
  const c1 = [(a1[0] + b1[0]) / 2, (a1[1] + b1[1]) / 2];
  const z = zoomerEn(vueDepart, c0, d1 / d0);
  return deplacer(z, c1[0] - c0[0], c1[1] - c0[1]);
}

export function aplatir(coords) {
  const out = [];
  for (const c of coords) out.push(c[0], c[1]);
  return out;
}

/** Emprise du niveau pour le cadrage : objets architecturaux (hors points et stations de relevé). */
export function emprise(objets) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const parcourir = (c) => {
    if (Array.isArray(c) && c.length === 2 && typeof c[0] === "number" && typeof c[1] === "number") {
      x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]);
    } else if (Array.isArray(c)) c.forEach(parcourir);
  };
  for (const o of objets) if (!["releve", "stations"].includes(calqueDe(o))) parcourir(o.geometry?.coordinates);
  return Number.isFinite(x0) ? { minX: x0, minY: y0, maxX: x1, maxY: y1 } : null;
}

// ── Grille et échelle (grid.ts) ──────────────────────────────────────────────
export function pasRond(echelle, cible = 80) {
  const brut = cible / echelle;
  const p = 10 ** Math.floor(Math.log10(brut));
  for (const m of [1, 2, 5, 10]) if (m * p >= brut) return m * p;
  return 10 * p;
}
export function lignesGrille(vue, largeur, hauteur, pas) {
  const [x0, y1] = versMonde(vue, [0, 0]);
  const [x1, y0] = versMonde(vue, [largeur, hauteur]);
  const d = Math.max(0, -Math.floor(Math.log10(pas)) + 1);
  const xs = [], ys = [];
  for (let x = Math.ceil(x0 / pas) * pas; x <= x1 && xs.length < 2000; x += pas) xs.push(Number(x.toFixed(d)));
  for (let y = Math.ceil(y0 / pas) * pas; y <= y1 && ys.length < 2000; y += pas) ys.push(Number(y.toFixed(d)));
  return { xs, ys };
}
export function barreEchelle(echelle, maxPx = 150) {
  const metres = pasRond(echelle, maxPx * 0.6);
  return { metres, px: metres * echelle, libelle: metres >= 1 ? `${metres} m` : `${Math.round(metres * 1000)} mm` };
}

// ── Nombres (affichage) ──────────────────────────────────────────────────────
/** Surface venue du moteur → texte « 11,70 m² » ; null / absente → null (l'écran écrit « inconnue »). */
export function texteSurface(v) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
  return `${Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;
}

/**
 * Étiquettes des pièces affichées : { id, surface, ancre, anneau, nom }. Noms : nomsPieces.mjs, calculés sur
 * `tous` les objets du plan (numéros stables, quels que soient les calques affichés). `nomsFournis` :
 * noms « Pièce N » lus dans le PDF iMapper (tâche 2 du projet plan-decoupe-premiers-retours), sinon null.
 */
export function piecesEtiquetables(objets, tous = objets, nomsFournis = null) {
  const noms = nomsPieces({ objects: Object.fromEntries(tous.map((o) => [o.id, o])) }, { noms: nomsFournis });
  return objets.filter((o) => o.element_type === "ROOM" && o.kind === "POLYGON" && o.label_point)
    .map((o) => ({ id: o.id, surface: o.area_m2 ?? null, ancre: o.label_point, anneau: o.geometry.coordinates[0], nom: noms[o.id]?.nom ?? null }));
}

// ── Étiquettes de surface (labels.ts) ────────────────────────────────────────
const LARG_CAR = 6.6, HAUT_LIGNE = 14;
const chevauche = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
function boiteEcran(vue, anneau) {
  const pts = anneau.map((p) => versEcran(vue, p));
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])) };
}
/**
 * Étiquettes des pièces : surface (moteur) si elle tient dans la pièce sans
 * chevaucher une autre ; nom en plus au zoom rapproché. Surface absente : « surface inconnue ».
 */
export function placerEtiquettes(pieces, vue, taille, selection = null) {
  const zone = { x0: 0, y0: 0, x1: taille.w, y1: taille.h };
  const detail = vue.echelle >= 90;
  const ordre = [...pieces].sort((a, b) => (a.id === selection ? -1 : b.id === selection ? 1 : (b.surface ?? 0) - (a.surface ?? 0)));
  const places = [], out = [];
  for (const p of ordre) {
    const lignes = [texteSurface(p.surface) ?? "surface inconnue", ...(detail && p.nom ? [p.nom] : [])];
    const largeur = Math.max(...lignes.map((l) => l.length)) * LARG_CAR + 6;
    const hauteur = lignes.length * HAUT_LIGNE;
    const piece = boiteEcran(vue, p.anneau);
    const [ax, ay] = versEcran(vue, p.ancre);
    const b = { x0: ax - largeur / 2, x1: ax + largeur / 2, y0: ay - hauteur / 2, y1: ay + hauteur / 2 };
    const tient = piece.x1 - piece.x0 >= largeur + 4 && piece.y1 - piece.y0 >= hauteur + 2;
    if (!chevauche(b, zone) || (!tient && p.id !== selection) || places.some((q) => chevauche(q, b))) continue;
    places.push(b);
    out.push({ cle: p.id, x: b.x0, y: b.y0, largeur, lignes });
  }
  return out;
}

// ── Sélection (pick.ts, simplifié) ───────────────────────────────────────────
function dansAnneau([x, y], anneau) {
  let dedans = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i], [xj, yj] = anneau[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}
function distSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
/**
 * Objet sous le point (mètres) : traits et points à moins de `tol` m d'abord,
 * puis le plus petit contour qui contient le point (ordre d'affichage seulement).
 */
export function objetSous(objets, p, tol) {
  let meilleur = null, dMin = tol;
  const contenants = [];
  for (const o of objets) {
    const g = o.geometry;
    if (!g) continue;
    if (g.type === "LineString") {
      for (let i = 1; i < g.coordinates.length; i++) {
        const d = distSegment(p, g.coordinates[i - 1], g.coordinates[i]);
        if (d <= dMin) { dMin = d; meilleur = o.id; }
      }
    } else if (g.type === "Point") {
      const d = Math.hypot(p[0] - g.coordinates[0], p[1] - g.coordinates[1]);
      if (d <= dMin) { dMin = d; meilleur = o.id; }
    } else if (g.type === "Polygon" && dansAnneau(p, g.coordinates[0])) contenants.push(o);
  }
  if (meilleur) return meilleur;
  // À surface égale (contour iMapper en double d'une pièce), la pièce l'emporte.
  const piece = (o) => (o.element_type === "ROOM" ? 0 : 1);
  contenants.sort((a, b) => ((a.area_m2 ?? Infinity) - (b.area_m2 ?? Infinity)) || piece(a) - piece(b));
  return contenants[0]?.id ?? null;
}

// ── Résumé à côté du plan ────────────────────────────────────────────────────
/**
 * Résumé d'un état de plan : pièces (surface moteur `area_m2`), total, enveloppe,
 * contours non reconnus, comptes. Aucune surface n'est recalculée : le total
 * est la somme des surfaces du moteur, et devient `null` (inconnu) dès qu'une
 * pièce n'a pas de surface. `analyse` : résultat d'analyserPlan (affiché tel quel).
 */
export function resumePlan(etat, analyse = null, { noms = null } = {}) {
  const objets = Object.entries(etat?.objects || {}).map(([id, o]) => ({ id, ...o }));
  const nommees = nomsPieces(etat, { noms });
  const pieces = objets.filter((o) => o.element_type === "ROOM" && o.kind === "POLYGON").sort((a, b) => nommees[a.id].numero - nommees[b.id].numero)
    .map((o) => ({ id: o.id, nom: nommees[o.id].nom, numero: nommees[o.id].numero, aDefinir: nommees[o.id].aDefinir, calque: o.layer ?? null,
      surface: o.area_m2 ?? null, groupe: o.properties?.plan_group ?? null }));
  const sansSurface = pieces.filter((p) => p.surface === null).length;
  // Pièces en double : même contour déclaré sur deux calques (même point d'étiquette et même surface du moteur).
  const vues = new Map();
  for (const o of objets.filter((x) => x.element_type === "ROOM" && x.kind === "POLYGON")) {
    const cle = `${JSON.stringify(o.label_point)}|${o.area_m2}`;
    vues.set(cle, [...(vues.get(cle) || []), o.id]);
  }
  const doublons = [...vues.values()].filter((ids) => ids.length > 1);
  const enveloppes = objets.filter((o) => o.properties?.role === "ENVELOPE")
    .map((o) => ({ id: o.id, surface: o.area_m2 ?? null, groupe: o.properties?.plan_group ?? null }));
  const tousContours = objets.filter((o) => calqueDe(o) === "contours")
    .map((o) => ({ id: o.id, calque: o.layer, surface: o.area_m2 ?? null, classement: o.classification }));
  // Relevé iMapper (réglage appliqué) : les contours des calques doublons (A-AREA…) répètent les pièces ;
  // ils sont mis à part, avec la pièce de même surface quand il y en a une (affichage seulement).
  const imapper = profilImapperApplique(objets);
  const estDoublon = (c) => imapper && CALQUES_DOUBLONS_IMAPPER.includes(String(c.calque || "").toUpperCase());
  const contours = tousContours.filter((c) => !estDoublon(c));
  const doublonsImapper = tousContours.filter(estDoublon).map((c) => {
    const p = c.surface === null ? null : pieces.find((x) => x.surface !== null && Math.abs(x.surface - c.surface) < 0.005);
    return { ...c, pieceId: p?.id ?? null, piece: p?.nom ?? null };
  });
  const compte = (f) => objets.filter(f).length;
  return {
    pieces,
    surfaceTotale: pieces.length && !sansSurface ? pieces.reduce((s, p) => s + p.surface, 0) : null,
    piecesSansSurface: sansSurface,
    doublons,
    enveloppes,
    contours,
    doublonsImapper,
    murs: compte((o) => o.element_type === "WALL"),
    mursProposes: compte((o) => o.element_type === "WALL" && o.classification === "PROPOSED"),
    ouvertures: compte((o) => ["OPENING", "DOOR", "WINDOW"].includes(o.element_type)),
    ouverturesProposees: compte((o) => ["OPENING", "DOOR", "WINDOW"].includes(o.element_type) && o.classification === "PROPOSED"),
    inconnus: compte((o) => o.classification === "UNKNOWN"),
    contoursInvalides: compte((o) => o.properties?.geometry_error),
    elements: objets.length,
    blocages: analyse?.validation_geometrie?.blocages ?? null,
    revue: analyse?.revue ?? null,
    inconnuesParametriques: analyse?.parametrique?.unknowns?.length ?? null,
  };
}
