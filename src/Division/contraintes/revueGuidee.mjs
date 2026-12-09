// Revue guidée du niveau — réécriture PURE de l'écran Contraintes de Profero Plan
// (apps/web/src/spaces/ConstraintsSpace.tsx : buildReview, thèmes de GuidedReview, bouton
// « Confirmer les N éléments proposés »).
//
// Classe les informations RÉELLES (revue du plan + rapport de préparation 3A) en quatre niveaux, sans
// en masquer aucune. Aucune donnée n'est présentée comme validée par défaut : sans mur identifié, la
// structure reste « inconnue ».
//
// revue : revueNiveau(etat) (validationNiveau.mjs) ; preparation : rapportPreparation (générateur 3A,
// tâche 12) ou null s'il n'a pas pu être calculé.

export const NIVEAUX_REVUE = Object.freeze([
  { cle: "blocking", titre: "Blocages", genre: "blocking" },
  { cle: "confirm", titre: "Informations indispensables à confirmer", genre: "conditional" },
  { cle: "reserve", titre: "Réserves techniques", genre: "unknown" },
  { cle: "info", titre: "Informations complémentaires", genre: "info" },
]);

const DEJA_LISTES = ["WALLS_UNKNOWN", "OPENINGS_UNTYPED", "ROOMS_UNCONFIRMED"];
const A_CONFIRMER = ["NO_ENTRANCE", "NO_KNOWN_CONNECTION"];

/** Éléments de revue par niveau : { blocking, confirm, reserve, info } ; chaque élément { cle, texte, refs }. */
export function construireRevue(rv, prep) {
  const out = { blocking: [], confirm: [], reserve: [], info: [] };
  if (!rv) return out;
  const vus = new Set();
  for (const b of [...(prep?.blockers ?? []), ...(rv.geometry_blockers ?? [])]) {
    if (vus.has(b.code)) continue;
    vus.add(b.code);
    out.blocking.push({ cle: b.code, texte: b.message, refs: b.refs });
  }
  for (const m of prep?.missing ?? []) if (A_CONFIRMER.includes(m.code)) out.confirm.push({ cle: m.code, texte: m.message });
  const nonConf = Object.values(rv.unconfirmed_elements).flat();
  if (nonConf.length) {
    out.confirm.push({ cle: "UNCONFIRMED", refs: nonConf,
      texte: `${nonConf.length} élément(s) proposé(s) à confirmer (${Object.entries(rv.unconfirmed_elements).map(([k, v]) => `${k} ${v.length}`).join(", ")}).` });
  }
  if (rv.walls_structure_unknown.length) {
    out.reserve.push({ cle: "WALLS", refs: rv.walls_structure_unknown,
      texte: `${rv.walls_structure_unknown.length} mur(s) sur ${rv.walls_total} de nature structurelle inconnue.` });
  }
  for (const m of prep?.missing ?? []) {
    if (!A_CONFIRMER.includes(m.code)) {
      out.reserve.push({ cle: m.code, texte: m.message, refs: m.code === "HEIGHTS_UNKNOWN" ? rv.rooms_without_ceiling_height : undefined });
    }
  }
  if (rv.openings_type_unknown.length) {
    out.reserve.push({ cle: "OPENINGS", refs: rv.openings_type_unknown,
      texte: `${rv.openings_type_unknown.length} ouverture(s) de nature inconnue (porte ou fenêtre).` });
  }
  if (rv.unconfirmed_constraints.length) {
    out.reserve.push({ cle: "CONSTRAINTS", refs: rv.unconfirmed_constraints,
      texte: `${rv.unconfirmed_constraints.length} contrainte(s) non confirmée(s).` });
  }
  for (const u of prep?.uncertainties ?? []) {
    if (DEJA_LISTES.includes(u.code)) continue; // déjà listés ci-dessus
    out.info.push({ cle: u.code, texte: u.message, refs: u.refs });
  }
  if (rv.constraints_with_unknown_values.length) {
    out.info.push({ cle: "VALUES", refs: rv.constraints_with_unknown_values.map((x) => x.stable_id),
      texte: `${rv.constraints_with_unknown_values.length} contrainte(s) avec des valeurs inconnues.` });
  }
  if (rv.locked.length) out.info.push({ cle: "LOCKED", texte: `${rv.locked.length} élément(s) verrouillé(s).`, refs: rv.locked });
  return out;
}

/**
 * Revue par thème (Structure, Accès, Ouvertures, Réseaux, Circulations, Hauteurs, Autres contraintes) :
 * [{ nom, genre (validated | blocking | conditional | unknown | info), texte, refs }].
 * Sans rapport de préparation, les comptes qui en dépendent restent « … » / 0 comme l'original.
 */
export function themesRevue(rv, prep) {
  const c = prep?.confirmed;
  return [
    { nom: "Structure", genre: !rv.walls_total || rv.walls_structure_unknown.length ? "unknown" : "validated",
      texte: rv.walls_total ? `${rv.walls_total - rv.walls_structure_unknown.length}/${rv.walls_total} murs qualifiés` : "aucun mur identifié sur ce plan",
      refs: rv.walls_structure_unknown },
    { nom: "Accès", genre: c && c.entrances ? (c.known_connections ? "validated" : "conditional") : "blocking",
      texte: c ? `${c.entrances} entrée(s), ${c.known_connections} passage(s) connu(s)` : "…" },
    { nom: "Ouvertures", genre: rv.openings_type_unknown.length || !c?.windows_known ? "unknown" : "validated",
      texte: `${c?.windows_known ?? 0} fenêtre(s) connue(s), ${rv.openings_type_unknown.length} ouverture(s) à typer`, refs: rv.openings_type_unknown },
    { nom: "Réseaux", genre: c?.soil_stacks_known ? "validated" : "unknown", texte: `${c?.soil_stacks_known ?? 0} chute(s) EU/EV confirmée(s)` },
    { nom: "Circulations", genre: c?.common_rooms?.length ? "validated" : "info", texte: `${c?.common_rooms?.length ?? 0} circulation(s) désignée(s)`, refs: c?.common_rooms },
    { nom: "Hauteurs", genre: rv.rooms_without_ceiling_height.length || !c?.rooms_total ? "unknown" : "validated",
      texte: `${rv.rooms_without_ceiling_height.length} pièce(s) sans hauteur sous plafond`, refs: rv.rooms_without_ceiling_height },
    { nom: "Autres contraintes", genre: rv.unconfirmed_constraints.length || rv.constraints_with_unknown_values.length ? "unknown" : "validated",
      texte: `${rv.unconfirmed_constraints.length} non confirmée(s), ${rv.constraints_with_unknown_values.length} avec valeurs inconnues`, refs: rv.unconfirmed_constraints },
  ];
}

/** Libellé court d'un genre (colonne « statut » des thèmes). */
export const LIBELLE_GENRE = Object.freeze({ validated: "ok", blocking: "bloquant", conditional: "à confirmer", unknown: "inconnu", info: "info" });

/** Opération du bouton « Confirmer les N éléments proposés » (types inchangés ; annulable). */
export function operationConfirmerTout(rv) {
  return { op: "confirm_elements", stable_ids: Object.values(rv.unconfirmed_elements).flat() };
}

/** Comptes affichés en tête de revue. */
export const comptesRevue = (g) => ({ blocages: g.blocking.length, aConfirmer: g.confirm.length, reserves: g.reserve.length, complements: g.info.length });
