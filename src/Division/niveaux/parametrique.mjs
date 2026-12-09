// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — présentation de la sortie paramétrique d'un niveau
// (module pur). La sortie elle-même vient du moteur (sortieParametrique /
// analyserPlan du module d'import, identique à Profero Plan) : rien n'est
// recalculé ici, on compte et on regroupe pour l'affichage.
// ─────────────────────────────────────────────────────────────────────────────

export const LIBELLES_CHAMPS = Object.freeze({
  elevation_m: "altitude Z", floor_thickness_m: "épaisseur de plancher", ceiling_height_m: "hauteur sous plafond",
  thickness_m: "épaisseur", height_m: "hauteur", sill_height_m: "hauteur d'allège",
  low_height_m: "hauteur basse", high_height_m: "hauteur haute",
});

/** Résumé affichable : nombres d'éléments et dimensions inconnues regroupées par champ. */
export function resumeParametrique(p) {
  if (!p) return null;
  const parChamp = {};
  for (const u of p.unknowns) {
    const cle = u.ref === "level" ? `niveau:${u.field}` : u.field;
    parChamp[cle] = (parChamp[cle] || 0) + 1;
  }
  const volumes = p.rooms.filter((r) => r.volume_m3 !== null);
  return {
    version: p.schema_version,
    niveau: { altitude: p.level.elevation_m ?? null, plancher: p.level.floor_thickness_m ?? null, hsp: p.level.ceiling_height_m ?? null },
    murs: p.walls.length, ouvertures: p.openings.length, pieces: p.rooms.length,
    liaisons: p.vertical_links.length, rampants: p.sloped_ceilings.length,
    piecesAvecVolume: volumes.length,
    inconnues: p.unknowns.length,
    inconnuesParChamp: Object.entries(parChamp).map(([cle, n]) => {
      const niveau = cle.startsWith("niveau:");
      const champ = niveau ? cle.slice(7) : cle;
      return { champ, niveau, nombre: n, libelle: LIBELLES_CHAMPS[champ] || champ };
    }),
  };
}

/** Nom du fichier téléchargé, comme l'original : parametrique_<niveau>.json. */
export const nomFichierParametrique = (libelle) => `parametrique_${String(libelle || "niveau").replace(/[^\p{L}\p{N}_-]+/gu, "_")}.json`;

/** Contenu du fichier, comme l'original : JSON indenté de 2 espaces. */
export const contenuParametrique = (p) => JSON.stringify(p, null, 2);
