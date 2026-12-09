// Hauteurs d'un espace (lots 3A, et plus tard 3B) — réécriture de app/generator/heights.py de Profero Plan.
// Hauteur de référence + éléments de hauteur CONFIRMÉS du relevé ; volume encadré (borne basse / haute).
// Bloquant seulement si la borne HAUTE est sous 33 m³ ; jamais une autorisation sinon. Module pur.

import { contient, intersecte, touche } from "../geometrie/geometrie.mjs";
import { forme } from "../regles/formes.mjs";
import { pyFixed } from "../regles/pyCompat.mjs";

export const MIN_VOLUME_M3 = 33.0;
export const HABITABLE_MIN_HEIGHT_M = 1.80; // seuil présumé (surface habitable, CCH R156-1) — à valider juridiquement
export const HEIGHT_TYPES = ["SLOPED_CEILING", "HEIGHT_ZONE", "HEIGHT_POINT", "BEAM", "LEVEL_DIFFERENCE"];

/** Hauteur de référence d'une pièce : CEILING_HEIGHT confirmée, sinon hauteur du niveau. */
export function hauteurPiece(plan, roomSid, levelH) {
  const c = Object.values(plan.constraints).find((x) => x.type === "CEILING_HEIGHT" && x.target_stable_id === roomSid
    && x.confirmation === "CONFIRMED");
  const h = c ? (c.values?.height_m ?? null) : null;
  return h !== null ? h : levelH;
}

const toucheInterieur = (cg, geom) => (cg.type === "Point" ? contient(geom, cg) : intersecte(cg, geom) && !touche(cg, geom));

function issue(code, severity, message, refs = null, rule_id = "R13", required_validation = null) {
  return { code, severity, message, refs: refs ?? [], rule_id, required_validation };
}

/** Constats sur les hauteurs et le volume d'un espace (height_issues). */
export function constatsHauteurs(plan, geom, area, baseVolume, baseH) {
  if (baseVolume === null || baseH === null) {
    return [issue("HEIGHT_UNKNOWN", "UNKNOWN", "Hauteurs sous plafond inconnues : surface habitable et volume non certifiables.")];
  }
  const lows = [];
  const highs = [];
  const unknownRefs = [];
  const unconfirmed = [];
  const levelDiff = [];
  const lowRefs = [];
  for (const sid of Object.keys(plan.constraints).sort()) {
    const c = plan.constraints[sid];
    if (!HEIGHT_TYPES.includes(c.type) || !c.geometry) continue;
    if (!toucheInterieur(forme(c.geometry), geom)) continue;
    if (c.confirmation !== "CONFIRMED") {
      unconfirmed.push(sid);
      continue;
    }
    const v = c.values ?? {};
    const t = c.type;
    if (t === "LEVEL_DIFFERENCE") {
      levelDiff.push(sid);
      continue;
    }
    const lo = { SLOPED_CEILING: v.low_height_m, HEIGHT_ZONE: v.min_height_m, HEIGHT_POINT: v.height_m, BEAM: v.underside_height_m }[t] ?? null;
    const hi = { SLOPED_CEILING: v.high_height_m, HEIGHT_ZONE: v.max_height_m }[t] ?? null;
    if (lo === null) unknownRefs.push(sid);
    else {
      lows.push(lo);
      if (lo < HABITABLE_MIN_HEIGHT_M) lowRefs.push(sid);
    }
    if (hi !== null) highs.push(hi);
  }
  const out = [];
  if (!(lows.length || highs.length || unknownRefs.length)) {
    if (baseVolume < MIN_VOLUME_M3) {
      out.push(issue("LEGAL_MIN_VOLUME", "BLOCKING", `Volume ${pyFixed(baseVolume, 1)} m³ < 33 m³ (CCH L126-17, seuil présumé à valider juridiquement).`, null, "R12"));
    }
  } else {
    const loV = area * Math.min(baseH, ...lows);
    const hiV = Math.max(baseVolume, area * Math.max(baseH, ...highs));
    if (hiV < MIN_VOLUME_M3) {
      out.push(issue("LEGAL_MIN_VOLUME", "BLOCKING", `Volume au plus ${pyFixed(hiV, 1)} m³ < 33 m³ (hauteurs variables relevées ; CCH L126-17, seuil présumé à valider juridiquement).`, null, "R12"));
    } else if (loV < MIN_VOLUME_M3 || unknownRefs.length) {
      out.push(issue("VOLUME_TO_MEASURE", "UNKNOWN", `Hauteurs variables : volume entre ${pyFixed(loV, 1)} et ${pyFixed(hiV, 1)} m³`
        + (unknownRefs.length ? " (au moins une hauteur relevée sans valeur)" : "")
        + " ; seuil de 33 m³ non démontré.", unknownRefs, "R12", "Métré des hauteurs"));
    }
    if (lowRefs.length) {
      out.push(issue("LOW_HEIGHT_AREA", "CONDITIONAL", `Partie(s) sous ${pyFixed(HABITABLE_MIN_HEIGHT_M, 2)} m : surface habitable réglementaire inférieure à la surface géométrique (à déduire selon la convention applicable).`, lowRefs, "R13", "Métré des surfaces sous faible hauteur"));
    }
    if (unknownRefs.length) out.push(issue("HEIGHT_VALUE_UNKNOWN", "UNKNOWN", "Élément(s) de hauteur relevé(s) sans valeur.", unknownRefs));
  }
  if (levelDiff.length) {
    out.push(issue("LEVEL_DIFFERENCE", "UNKNOWN", "Différence de niveau dans l'espace : accessibilité et hauteurs à vérifier.", levelDiff, "R13", "Relevé altimétrique"));
  }
  if (unconfirmed.length) {
    out.push(issue("HEIGHT_UNCONFIRMED", "UNKNOWN", "Élément(s) de hauteur observé(s) ou supposé(s), non confirmé(s) : non exploité(s).", unconfirmed));
  }
  return out;
}
