// Import d'un plan DXF (module pur) : réécriture de `importers/dxf.py` de Profero Plan.
// Rien n'est supprimé silencieusement : tout élément non reconnu va au rapport d'import.
//
// Étapes : lecture (dxfLecture), unités et mise en mètres (aucune unité devinée), parcours
// des entités (blocs décomposés, portes et fenêtres reconnues par leur nom), puis
// reconstruction (marqueurs de relevé, contours fermés à partir de segments, murs et
// ouvertures par traits parallèles, emprise extérieure), regroupement en plans (G1, G2…),
// avertissements et rapport. Le résultat garde la forme des réponses de référence
// (`import` de tests/division/references/<plan>.json) : objets « obj-0001 »… dans l'ordre.

import { lireDxf, ErreurDxf } from "./dxfLecture.mjs";
import { entitesVirtuelles } from "./dxfTransformations.mjs";
import { pointsArc, pointsPolyligne } from "./dxfCourbes.mjs";
import { VERSION_CLASSIFIEUR, classerBloc, classerCalque, verifierCorrespondance } from "./classification.mjs";
import { construirePolygone, pointInterieur } from "../geometrie/geometrie.mjs";
import { pyFixed } from "../regles/pyCompat.mjs";
import { reprPython, compareChaines } from "./python.mjs";
import { erreurApi } from "./reconstruction.mjs";
import { postTraitement } from "./importeurPost.mjs";

export const INSUNITS_TO_M = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1.0 };
export const INSUNITS_NAME = { 0: "UNSPECIFIED", 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m" };
export const UNITES = { mm: 0.001, cm: 0.01, m: 1.0 };
export const FLATTEN_TOLERANCE_M = 0.005;
export const MAX_BLOCK_DEPTH = 5;
export const MAX_REPORT_ITEMS = 5000;

/** Erreur d'import au format ApiError de Profero Plan. */
export class ErreurImport extends Error {
  constructor(code, message, recoverable = true) {
    super(message);
    this.name = "ErreurImport";
    this.erreur = { code, message, field: null, recoverable, geometry_refs: null };
  }
}

export class Contexte {
  constructor(facteur, correspondance, blocs) {
    this.f = facteur;
    this.correspondance = correspondance;
    this.blocs = blocs;
    this.elements = [];
    this.polylignes = [];
    this.nonReconnus = [];
    this.ignores = new Map();
    this.journal = [];
    this.tolDessin = FLATTEN_TOLERANCE_M / facteur;
    this.lignes = [];
    this.points = [];
    this.cercles = [];
    this.avertissements = [];
    this.ecartes = [];
    this.absorbes = {};
    this.groupesPlans = [];
    this.mursDetectes = 0;
  }
  nonReconnu(type, layer, handle, raison) {
    this.ignores.set(type, (this.ignores.get(type) || 0) + 1);
    if (this.nonReconnus.length < MAX_REPORT_ITEMS) this.nonReconnus.push({ entity_type: type, layer, handle, reason: raison });
  }
  m(v) { return [Number(v[0]) * this.f, Number(v[1]) * this.f]; }
}

/** Élément importé (ImportedElement). */
export const element = (kind, layer, geometry, handle, element_type = null, classification = "UNKNOWN", classification_source = "NONE", area_m2 = null, label_point = null, properties = {}) =>
  ({ kind, layer, geometry, handle, element_type, classification, classification_source, area_m2, label_point, properties });

function proprietesMur(props) {
  if (!("const_width_m" in props)) props.const_width_m = null;
  props.thickness_m = props.const_width_m;
  props.thickness_source = props.thickness_m ? "POLYLINE_WIDTH" : "UNKNOWN";
  props.structural_status = "UNKNOWN"; // jamais déduit d'un nom de calque
  props.height_m = null; // préparation 3D : inconnue tant que non saisie
}

/** _finish : classe l'élément, ferme et valide les contours fermés, ajoute l'élément. */
export function terminer(ctx, t, kind, layer, handle, pts, ferme, props) {
  const [etype, etat, source] = classerCalque(layer, ctx.correspondance);
  let geometry = { type: "LineString", coordinates: pts };
  let area = null, label = null;
  if (etype === "DOOR" && t === "ARC") {
    props.swing_path_m = pts;
    props.opening_direction = "ARC_DETECTED";
    props.width_m = props.radius_m;
    props.hinge_m = props.center_m;
  }
  if (ferme) {
    const memes = pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
    const anneau = memes ? pts : [...pts, pts[0]];
    const r = construirePolygone(anneau.map((p) => [p[0], p[1]]));
    if (r.ok) {
      kind = "POLYGON";
      area = r.surface_m2;
      geometry = { type: "Polygon", coordinates: [r.polygone.coordinates[0].map((c) => [c[0], c[1]])] };
      const rp = pointInterieur(r.polygone);
      label = [rp[0], rp[1]];
    } else {
      props.geometry_error = erreurApi(r);
      geometry = { type: "LineString", coordinates: anneau };
    }
    props.closed = true;
  }
  if (etype === "WALL") proprietesMur(props);
  delete props.const_width_m;
  ctx.elements.push(element(kind, layer, geometry, handle, etype, etat, source, area, label, props));
}

function ajouterCourbe(ctx, e, layer, handle, props) {
  const t = e.type;
  if (t === "LINE") { // mise en attente : reconstruction des contours après lecture complète
    const a = ctx.m(e.start), b = ctx.m(e.end);
    ctx.lignes.push({ a, b, layer, handle, props: { ...props } });
    ctx.polylignes.push({ layer, points_m: [a, b], closed: false, handle });
    return;
  }
  let pts, ferme;
  if (t === "ARC") {
    pts = pointsArc(e, ctx.tolDessin).map((v) => ctx.m(v));
    ferme = false;
    Object.assign(props, {
      center_m: ctx.m(e.center), radius_m: Number(e.radius) * ctx.f,
      start_deg: Number(e.start_angle), end_deg: Number(e.end_angle), flatten_tolerance_m: FLATTEN_TOLERANCE_M,
    });
  } else {
    ferme = t === "POLYLINE" ? (e.flags & 1) === 1 : e.closed;
    const bruts = (t === "LWPOLYLINE" ? e.points : e.vertices.map((v) => v.location)).map((p) => ctx.m(p));
    const arrondis = t === "LWPOLYLINE" && e.points.some((p) => Math.abs(p[4]) > 1e-12);
    if (arrondis) {
      pts = pointsPolyligne(e, ctx.tolDessin).map((v) => ctx.m(v));
      props.flatten_tolerance_m = FLATTEN_TOLERANCE_M;
    } else pts = bruts;
    const largeur = t === "LWPOLYLINE" ? Number(e.const_width || 0) : 0;
    props.const_width_m = largeur > 0 ? largeur * ctx.f : null;
  }
  if (pts.length < 2) {
    ctx.nonReconnu(t, layer, handle, "moins de 2 sommets exploitables");
    return;
  }
  const kind = t === "ARC" ? "ARC" : "POLYLINE";
  terminer(ctx, t, kind, layer, handle, pts, ferme, props);
  if (t === "LWPOLYLINE" || t === "POLYLINE") ctx.polylignes.push({ layer, points_m: pts, closed: ferme, handle });
}

function insertionPorteFenetre(ctx, ins, etype, etat, source, handle) {
  const props = {
    block_name: ins.name, rotation_deg: Number(ins.rotation), x_scale: Number(ins.xscale), y_scale: Number(ins.yscale),
    mirrored: Number(ins.xscale) * Number(ins.yscale) < 0, opening_direction: "UNKNOWN",
  };
  try {
    for (const v of entitesVirtuelles(ins, ctx.blocs)) {
      if (v.type === "ARC") {
        Object.assign(props, {
          opening_direction: "ARC_DETECTED", swing_path_m: pointsArc(v, ctx.tolDessin).map((p) => ctx.m(p)),
          hinge_m: ctx.m(v.center), width_m: Number(v.radius) * ctx.f,
        });
        break;
      }
    }
  } catch (exc) {
    ctx.journal.push(`Bloc ${ins.name} (${handle}) : sens d'ouverture non déterminé (${exc.message})`);
  }
  const p = ctx.m(ins.insert);
  ctx.elements.push(element("POINT", ins.layer, { type: "Point", coordinates: p }, handle, etype, etat, source, null, ctx.m(ins.insert), props));
}

/** Annotation : conservée et affichable ; n'influence jamais la géométrie ni la classification. */
function ajouterTexte(ctx, e, layer, handle, props) {
  const t = e.type;
  const texte = t === "MTEXT" ? texteBrutMtext(e.text) : e.text;
  const q = ctx.m(e.insert);
  Object.assign(props, { role: "ANNOTATION", text: String(texte), height_m: Number(t === "MTEXT" ? e.char_height : e.height) * ctx.f, rotation_deg: Number(e.rotation ?? 0) });
  ctx.elements.push(element("TEXT", layer, { type: "Point", coordinates: q }, handle, null, "UNKNOWN", "ANNOTATION", null, q, props));
}

const SPECIAUX = { c: "Ø", d: "°", p: "±", "%": "%" };
/** Texte d'un MTEXT sans codes de mise en forme (fast_plain_mtext d'ezdxf). */
export function texteBrutMtext(texte) {
  const brut = texte.replace(/\^(.)/gu, (m, c) => String.fromCodePoint((((c.codePointAt(0) - 64) % 126) + 126) % 126));
  let pile = [...brut].reverse();
  const out = [];
  while (pile.length) {
    let c = pile.pop();
    if (c === "\\") {
      if (!pile.length) break;
      c = pile.pop();
      if ("\\{}".includes(c)) out.push(c);
      else if ("PNLlOoKkX".includes(c)) {
        if (c === "P") out.push("\n");
        else if (c === "N") out.push(" ");
      } else {
        const empile = c === "S", premier = c;
        const recherche = [...pile];
        let fin = false;
        while (c !== ";") {
          if (!recherche.length) { fin = true; break; }
          c = recherche.pop();
          if (empile && c !== ";") out.push(c);
        }
        if (fin) { out.push("\\", premier); } else pile = recherche;
      }
    } else if (c === "{" || c === "}") {
      // marqueurs de groupe ignorés
    } else if (c === "%") {
      if (pile.length && pile[pile.length - 1] === "%") {
        pile.pop();
        if (pile.length) {
          const code = pile.pop();
          const l = SPECIAUX[code.toLowerCase()];
          if (l) out.push(l); else out.push("%", "%", code);
        }
      } else out.push(c);
    } else out.push(c);
  }
  return out.join("");
}

function nombreDansTexte(s) {
  const m = /-?\d+(?:[.,]\d+)?/.exec(s || "");
  return m ? Number(m[0].replace(",", ".")) : null;
}

/** Cote linéaire/alignée : la mesure GÉOMÉTRIQUE fait foi ; le texte n'est qu'un contrôle. */
function ajouterCote(ctx, e, layer, handle, props) {
  const base = e.dimtype & 15;
  if (base !== 0 && base !== 1) {
    ctx.nonReconnu("DIMENSION", layer, handle, `type de cote ${base} non pris en charge (seules linéaire/alignée)`);
    return;
  }
  const p2 = ctx.m(e.defpoint2), p3 = ctx.m(e.defpoint3);
  let mesure;
  if (base === 0) {
    const a = (e.angle ?? 0) * (Math.PI / 180);
    const d = [Math.cos(a), Math.sin(a)];
    mesure = Math.abs((e.defpoint3[0] - e.defpoint2[0]) * d[0] + (e.defpoint3[1] - e.defpoint2[1]) * d[1]);
  } else {
    mesure = Math.hypot(e.defpoint3[0] - e.defpoint2[0], e.defpoint3[1] - e.defpoint2[1], (e.defpoint3[2] ?? 0) - (e.defpoint2[2] ?? 0));
  }
  const mesuree = mesure * ctx.f;
  const surcharge = String(e.text ?? "");
  const affichee = surcharge === "" || surcharge === "<>" ? null : surcharge;
  const valeur = affichee ? nombreDansTexte(affichee.replace(/<>/g, "")) : null;
  const texteM = valeur !== null ? valeur * ctx.f : null;
  let ecart = null;
  if (texteM !== null) {
    ecart = Math.abs(texteM - mesuree) > Math.max(0.005, 0.01 * mesuree);
    if (ecart) {
      ctx.avertissements.push({ code: "DIMENSION_TEXT_MISMATCH", layer, handle,
        message: `Cote affichée « ${affichee} » ≠ mesure géométrique ${pyFixed(mesuree, 3)} m ; la géométrie n'est pas modifiée.` });
    }
  }
  Object.assign(props, { role: "ANNOTATION", measured_m: mesuree, text_override: affichee, text_value_m: texteM,
    text_mismatch: ecart, note: "La cote affichée ne remplace jamais la géométrie." });
  ctx.elements.push(element("DIMENSION", layer, { type: "LineString", coordinates: [p2, p3] }, handle, null, "UNKNOWN", "ANNOTATION", null, null, props));
}

/** Parcours des entités (blocs décomposés jusqu'à 5 niveaux). */
function parcourir(ctx, entites, profondeur = 0, parent = null) {
  for (const e of entites) {
    const t = e.type;
    const layer = String(e.layer);
    const handle = e.handle || parent || "?";
    const props = { source_handle: handle };
    if (parent) props.from_block_insert = parent;
    try {
      if (t === "INSERT") {
        const bname = e.name;
        let [etype, etat, source] = classerBloc(bname);
        if (etype === null) [etype, etat, source] = classerCalque(layer, ctx.correspondance);
        if (etype === "DOOR" || etype === "WINDOW") insertionPorteFenetre(ctx, e, etype, etat, source, handle);
        else if (profondeur >= MAX_BLOCK_DEPTH) ctx.nonReconnu(t, layer, handle, `bloc ${bname} : profondeur d'imbrication > ${MAX_BLOCK_DEPTH}`);
        else {
          ctx.journal.push(`Bloc ${bname} (${handle}) : décomposé en entités`);
          parcourir(ctx, entitesVirtuelles(e, ctx.blocs), profondeur + 1, handle);
        }
      } else if (t === "LINE" || t === "ARC" || t === "LWPOLYLINE" || t === "POLYLINE") {
        ajouterCourbe(ctx, e, layer, handle, props);
      } else if (t === "POINT") {
        const q = ctx.m(e.location);
        ctx.points.push({ p: [q[0], q[1]], layer, handle });
      } else if (t === "CIRCLE") {
        const c = ctx.m(e.center);
        ctx.cercles.push({ c: [c[0], c[1]], r: Number(e.radius) * ctx.f, layer, handle });
      } else if (t === "TEXT" || t === "MTEXT") {
        ajouterTexte(ctx, e, layer, handle, props);
      } else if (t === "DIMENSION") {
        ajouterCote(ctx, e, layer, handle, props);
      } else {
        ctx.nonReconnu(t, layer, handle, "type d'entité non pris en charge en V1");
      }
    } catch (exc) { // jamais de perte silencieuse
      ctx.nonReconnu(t, layer, handle, `erreur de lecture : ${exc.message}`);
    }
  }
}

function rapport(ctx, journal) {
  const parEtat = {}, parType = {}, calques = new Map();
  for (const el of ctx.elements) {
    parEtat[el.classification] = (parEtat[el.classification] || 0) + 1;
    const ty = el.element_type || "UNCLASSIFIED";
    parType[ty] = (parType[ty] || 0) + 1;
    if (!calques.has(el.layer)) calques.set(el.layer, { layer: el.layer, entities: 0, classifications: {} });
    const ly = calques.get(el.layer);
    ly.entities += 1;
    const k = `${ty}:${el.classification}`;
    ly.classifications[k] = (ly.classifications[k] || 0) + 1;
  }
  for (const u of ctx.nonReconnus) {
    if (!calques.has(u.layer)) calques.set(u.layer, { layer: u.layer, entities: 0, classifications: {} });
    const ly = calques.get(u.layer);
    ly.classifications.UNRECOGNIZED = (ly.classifications.UNRECOGNIZED || 0) + 1;
  }
  return {
    classifier_version: VERSION_CLASSIFIEUR,
    elements_by_classification: parEtat,
    elements_by_type: parType,
    layers: [...calques.values()].sort((a, b) => compareChaines(a.layer, b.layer)),
    unrecognized: ctx.nonReconnus,
    unrecognized_truncated: ctx.nonReconnus.length >= MAX_REPORT_ITEMS,
    discarded: ctx.ecartes.slice(0, MAX_REPORT_ITEMS),
    absorbed: ctx.absorbes,
    warnings: ctx.avertissements,
    plan_groups: ctx.groupesPlans,
    walls_from_parallel_lines: ctx.mursDetectes,
    reconstruction: { snap_tolerance_m: 0.001, marker_max_m: 0.1, wall_thickness_range_m: [0.04, 0.9], plan_gap_m: 1.0 },
    log: journal,
  };
}

const commencePar = (o, texte) => texte.split("").every((c, i) => o[i] === c.charCodeAt(0));

/**
 * Import d'un DXF (import_dxf de Profero Plan).
 * `donnees` : octets du fichier (Uint8Array / ArrayBuffer) ou texte déjà décodé.
 * Options : `unites` ("mm" | "cm" | "m") imposée par l'utilisateur, `correspondance`
 * (calque -> WALL | DOOR | WINDOW | ROOM | OPENING), `groupePlan` ("G1"…) pour n'importer
 * qu'un plan. Renvoie le résultat au format des références, ou lève ErreurImport.
 */
export function importerDxfBrut(donnees, { unites = null, correspondance = null, groupePlan = null } = {}) {
  const octets = typeof donnees === "string" ? null : donnees instanceof Uint8Array ? donnees : new Uint8Array(donnees);
  if (octets ? !octets.length : !donnees.length) throw new ErreurImport("IMPORT_EMPTY_FILE", "Fichier vide.");
  if (octets ? commencePar(octets, "AC") : donnees.startsWith("AC")) {
    throw new ErreurImport("IMPORT_DWG_UNSUPPORTED", "Format DWG non pris en charge nativement : exportez le plan en DXF.");
  }
  if (correspondance && Object.keys(correspondance).length) {
    const msg = verifierCorrespondance(correspondance);
    if (msg) throw new ErreurImport("IMPORT_BAD_MAPPING", msg);
  }
  let doc;
  try {
    doc = lireDxf(octets ?? donnees);
  } catch (e) {
    if (e instanceof ErreurDxf) throw new ErreurImport("IMPORT_CORRUPT_FILE", `Fichier DXF illisible ou corrompu : ${e.message}`);
    throw e;
  }
  const journal = [];
  const brut = doc.entete.$INSUNITS;
  const code = typeof brut === "number" ? Math.trunc(brut) : brut === undefined ? 0 : Number.parseInt(String(brut), 10) || 0;
  let nom = code in INSUNITS_NAME ? INSUNITS_NAME[code] : `CODE_${code}`;
  let facteur, confirmees;
  if (unites) {
    if (!(unites in UNITES)) throw new ErreurImport("IMPORT_BAD_UNITS", `Unité inconnue : ${unites}`);
    facteur = UNITES[unites]; nom = unites; confirmees = true;
    journal.push(`Unité imposée par l'utilisateur : ${unites} (en-tête : ${code in INSUNITS_NAME ? INSUNITS_NAME[code] : "None"})`);
  } else if (code in INSUNITS_TO_M) {
    facteur = INSUNITS_TO_M[code]; confirmees = true;
    journal.push(`Unité lue dans l'en-tête DXF : ${nom}`);
  } else {
    throw new ErreurImport("IMPORT_UNITS_UNKNOWN", "Unité absente du DXF : précisez-la (mm, cm, m). Aucune unité n'est devinée.");
  }
  const ctx = new Contexte(facteur, correspondance && Object.keys(correspondance).length ? correspondance : null, doc.blocs);
  parcourir(ctx, doc.entites);
  postTraitement(ctx);
  if (groupePlan !== null && groupePlan !== undefined) {
    const connus = ctx.groupesPlans.map((p) => p.label);
    if (!connus.includes(groupePlan)) throw new ErreurImport("IMPORT_BAD_PLAN_GROUP", `Plan « ${groupePlan} » inconnu (disponibles : ${reprPython(connus)}).`);
    ctx.elements = ctx.elements.filter((el) => el.properties.plan_group === groupePlan);
    ctx.avertissements = ctx.avertissements.filter((w) => w.code !== "MULTIPLE_PLANS");
    journal.push(`Seul le plan ${groupePlan} est importé (${connus.length} plans détectés)`);
  }
  for (const [t, n] of [...ctx.ignores.entries()].sort((a, b) => compareChaines(a[0], b[0]))) journal.push(`Éléments non reconnus conservés au rapport : ${t} x${n}`);
  journal.push(...ctx.journal);
  const calques = [...new Set([...ctx.elements.map((el) => el.layer), ...ctx.nonReconnus.map((u) => u.layer)])].sort(compareChaines);
  const rap = rapport(ctx, journal);
  rap.selected_plan_group = groupePlan ?? null;
  return {
    unites_origine: nom,
    facteur_vers_m: facteur,
    unites_confirmees: confirmees,
    statut_lecture: "NEEDS_CONFIRMATION",
    transformation: { type: "scale", scale: facteur, translate: [0.0, 0.0], note: "coord_m = coord_source * scale ; aucune translation ni rotation" },
    calques,
    entites_ignorees: Object.fromEntries(ctx.ignores),
    journal,
    polylignes: ctx.polylignes,
    elements: ctx.elements.map((el, i) => ({ id: `obj-${String(i + 1).padStart(4, "0")}`, ...el })),
    rapport: rap,
  };
}
