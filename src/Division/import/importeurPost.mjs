// Fin de l'import DXF (module pur) : marqueurs -> contours -> murs par paires parallèles ->
// plans. Réécriture de `_post_process`, `_detect_walls` et `_group_plans`
// (importers/dxf.py de Profero Plan).

import { classerCalque } from "./classification.mjs";
import { detecterMarqueurs, reconstruireContours, regrouperPlans, proprietesPolygone, contourExterieur, cle, SNAP_TOLERANCE_M } from "./reconstruction.mjs";
import { detecterMursParalleles } from "./reconstructionMurs.mjs";
import { pySum, pyFixed } from "../regles/pyCompat.mjs";
import { compareChaines } from "./python.mjs";
// import circulaire maîtrisé : importeur.mjs n'appelle postTraitement qu'après chargement
import { terminer, element } from "./importeur.mjs";

const estMur = (ctx, layer) => classerCalque(layer, ctx.correspondance)[0] === "WALL";

function* sommetsPolygones(ctx, layer) {
  for (const el of ctx.elements) {
    if (el.layer === layer && el.kind === "POLYGON") yield* el.geometry.coordinates[0];
  }
}

/** Une face de mur n'est pas un mur : déclassée, conservée. */
function enFace(el, source) {
  if (el.properties.role === "WALL_FACE" || el.properties.role === "WALL_FACE_UNPAIRED") return;
  el.element_type = null; el.classification = "UNKNOWN"; el.classification_source = source;
  for (const k of ["thickness_m", "thickness_source", "structural_status", "height_m"]) delete el.properties[k];
  el.properties.role = source;
}

function detecterMurs(ctx) {
  const segs = [];
  ctx.elements.forEach((el, i) => {
    if (el.element_type === "WALL" && el.kind === "LINE" && el.geometry.coordinates.length === 2) segs.push({ id: i, coords: el.geometry.coordinates, layer: el.layer });
  });
  if (segs.length < 2) return;
  const pieces = ctx.elements.filter((el) => el.element_type === "ROOM" && el.kind === "POLYGON").map((el) => ({ type: "Polygon", coordinates: [el.geometry.coordinates[0]] }));
  const murs = detecterMursParalleles(segs, pieces);
  const calquesApparies = new Set();
  for (const w of murs) {
    const faces = w.face_ids.map((i) => ctx.elements[i]);
    if (w.kind === "WALL") {
      calquesApparies.add(w.layer);
      ctx.elements.push(element("LINE", w.layer, { type: "LineString", coordinates: w.axis }, faces[0].handle, "WALL", "PROPOSED", "PARALLEL_LINES", null, null, {
        thickness_m: w.thickness_m, thickness_source: "PARALLEL_LINES", length_m: w.length_m, footprint_m: w.footprint,
        face_handles: faces.map((f) => f.handle), structural_status: "UNKNOWN", height_m: null, derived: true,
        note: "Mur déduit de deux lignes parallèles : proposition à confirmer.",
      }));
    } else {
      ctx.elements.push(element("LINE", w.layer, { type: "LineString", coordinates: w.axis }, faces[0].handle, "OPENING", "PROPOSED", "PAIRED_RETURNS", null, null, {
        width_m: w.thickness_m, wall_thickness_m: w.length_m, footprint_m: w.footprint, face_handles: faces.map((f) => f.handle),
        opening_kind: "UNKNOWN", sill_height_m: null, height_m: null, opening_direction: "UNKNOWN", derived: true,
        note: "Ouverture déduite de deux retours de mur parallèles : porte ou fenêtre à confirmer ; hauteurs inconnues.",
      }));
    }
    for (const f of faces) enFace(f, "WALL_FACE");
  }
  // Calque dessiné en double trait : une ligne restée seule est une face/retour, pas un mur entier.
  let seules = 0;
  for (const el of ctx.elements) {
    if (calquesApparies.has(el.layer) && el.kind === "LINE" && el.element_type === "WALL" && el.classification_source !== "PARALLEL_LINES") {
      enFace(el, "WALL_FACE_UNPAIRED");
      seules += 1;
    }
  }
  if (seules) {
    ctx.avertissements.push({ code: "WALL_FACES_UNPAIRED", count: seules,
      message: `${seules} ligne(s) de mur sans vis-à-vis (retours, extrémités, jonctions) : conservées comme faces, à vérifier.` });
  }
  const nOuv = murs.filter((w) => w.kind === "OPENING").length;
  if (nOuv) ctx.journal.push(`${nOuv} ouverture(s) proposée(s) par appariement de retours de mur`);
  const nMurs = murs.filter((w) => w.kind === "WALL").length;
  ctx.mursDetectes = nMurs;
  const parCalque = new Map();
  for (const sg of segs) {
    if (!parCalque.has(sg.layer)) parCalque.set(sg.layer, []);
    parCalque.get(sg.layer).push(sg.coords);
  }
  for (const [layer, coords] of parCalque) {
    const env = contourExterieur(coords);
    if (env === null) continue;
    const r = proprietesPolygone(env.coordinates[0].map((c) => [c[0], c[1]]));
    if (!r.ok) continue;
    ctx.elements.push(element("POLYGON", layer, r.geometry, "*", null, "PROPOSED", "WALL_LINES_OUTER_BOUNDARY", r.surface, r.label, {
      role: "ENVELOPE", derived: true,
      note: "Emprise extérieure déduite des faces de murs (surface hors œuvre au sol, murs compris).",
    }));
  }
  if (nMurs) ctx.journal.push(`${nMurs} mur(s) proposé(s) par appariement de lignes parallèles`);
}

function regrouper(ctx) {
  const items = ctx.elements.map((el) => ({ geometry: el.geometry, role: el.properties.role ?? null, layer: el.layer }));
  const { etiquettes, plans } = regrouperPlans(items);
  ctx.elements.forEach((el, i) => { el.properties.plan_group = etiquettes[i]; });
  for (const p of plans) {
    const membres = ctx.elements.filter((el) => el.properties.plan_group === p.label);
    const pieces = membres.filter((el) => el.element_type === "ROOM" && el.area_m2 !== null);
    const env = membres.find((el) => el.properties.role === "ENVELOPE");
    Object.assign(p, {
      elements: membres.length,
      rooms: pieces.length,
      rooms_area_m2: pySum(pieces.map((r) => r.area_m2)),
      walls_proposed: membres.filter((el) => el.classification_source === "PARALLEL_LINES").length,
      openings_proposed: membres.filter((el) => el.classification_source === "PAIRED_RETURNS").length,
      envelope_area_m2: env ? env.area_m2 : null,
      survey_layers: [...new Set(membres.filter((el) => el.kind === "MULTIPOINT").map((el) => el.layer))].sort(compareChaines),
    });
  }
  ctx.groupesPlans = plans;
  if (plans.length > 1) {
    ctx.avertissements.push({ code: "MULTIPLE_PLANS", message: `${plans.length} plans distincts détectés : importez-en un seul par niveau (option plan_group).` });
  }
  for (const el of ctx.elements) {
    if (el.kind === "MULTIPOINT" && el.properties.plan_group === null) {
      ctx.avertissements.push({ code: "SURVEY_WITHOUT_PLAN", layer: el.layer, message: "Relevé sans plan dessiné correspondant (zone scannée non tracée ?)." });
    }
  }
}

/** Marqueurs -> contours -> murs par paires parallèles -> plans (_post_process). */
export function postTraitement(ctx) {
  const mk = detecterMarqueurs(ctx.lignes, ctx.points, ctx.cercles);
  ctx.absorbes = mk.absorbes;
  for (const m of mk.objets) ctx.elements.push(element("MULTIPOINT", m.layer, m.geometry, "*", null, "PROPOSED", "MARKER_PATTERN", null, null, m.properties));

  const parCalque = new Map();
  for (const ln of mk.lignes) {
    if (!parCalque.has(ln.layer)) parCalque.set(ln.layer, []);
    parCalque.get(ln.layer).push(ln);
  }
  const extremites = new Map();
  for (const [layer, lns] of parCalque) {
    const res = reconstruireContours(lns);
    const mur = estMur(ctx, layer);
    if (mur) {
      // Sur un calque de murs, une boucle fermée est une suite de FACES de murs : segments
      // conservés pour l'appariement.
      for (const poly of res.polygones) res.gardees.push(...poly.lines);
      res.polygones = [];
    }
    extremites.set(layer, new Set(lns.flatMap((ln) => [cle(ln.a), cle(ln.b)])));
    for (const poly of res.polygones) {
      const props = { ...poly.props, reconstructed_from: "LINE", segment_count: poly.segment_count, source_handles: poly.handles,
        snap_tolerance_m: SNAP_TOLERANCE_M, source_handle: poly.handles[0] };
      terminer(ctx, "LINE", "POLYGON", layer, poly.handles[0], poly.ring.slice(0, -1).map((p) => [p[0], p[1]]), true, props);
    }
    for (const ln of res.gardees) terminer(ctx, "LINE", "LINE", layer, ln.handle, [[ln.a[0], ln.a[1]], [ln.b[0], ln.b[1]]], false, { ...ln.props });
    for (const ln of res.degenerees) {
      ctx.ecartes.push({ entity_type: "LINE", layer, handle: ln.handle, reason: "segment de longueur nulle (≤ 1 µm ou extrémités confondues à 1 mm)" });
    }
    for (const inc of mur ? [] : res.incompletes) {
      const ecart = inc.gap_m !== null ? `${pyFixed(inc.gap_m, 3)} m` : "?";
      ctx.avertissements.push({ code: "CONTOUR_INCOMPLETE", layer, handles: inc.handles.slice(0, 20), open_ends_m: inc.open_ends_m,
        message: `Contour ouvert (${inc.segment_count} segments, écart ${ecart}) : non fermé automatiquement.` });
    }
    for (const inv of res.invalides) ctx.avertissements.push({ code: "CONTOUR_INVALID", layer, handles: inv.handles.slice(0, 20), message: inv.error.message });
    if (res.accroches) ctx.journal.push(`Calque ${layer} : ${res.accroches} extrémité(s) accrochée(s) à ${pyFixed(SNAP_TOLERANCE_M * 1000, 0)} mm`);
  }

  const sommetsAbsorbes = new Map();
  for (const p of mk.points) {
    const k = cle(p.p);
    let absorbe = (extremites.get(p.layer) || new Set()).has(k);
    if (!absorbe) for (const q of sommetsPolygones(ctx, p.layer)) if (cle(q) === k) { absorbe = true; break; }
    if (absorbe) {
      sommetsAbsorbes.set(p.layer, (sommetsAbsorbes.get(p.layer) || 0) + 1);
      continue;
    }
    ctx.elements.push(element("POINT", p.layer, { type: "Point", coordinates: [p.p[0], p.p[1]] }, p.handle, null, "UNKNOWN", "NONE", null, [p.p[0], p.p[1]], { source_handle: p.handle }));
  }
  for (const [layer, n] of sommetsAbsorbes) {
    if (!ctx.absorbes[layer]) ctx.absorbes[layer] = {};
    ctx.absorbes[layer].POINT_VERTEX = n;
  }
  for (const c of mk.cercles) ctx.nonReconnu("CIRCLE", c.layer, c.handle, "cercle isolé : type non exploité en V1");

  detecterMurs(ctx);
  regrouper(ctx);
}
