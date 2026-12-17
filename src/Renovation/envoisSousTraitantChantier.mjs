// ─────────────────────────────────────────────────────────────────────────────
// envoisSousTraitantChantier — ce que le sous-traitant a envoyé, vu par Profero
// sur la fiche chantier (projet « Chantiers sous-traités », tâche 13).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// lignes de sous_traitant_comptes_rendus et sous_traitant_depots arrivent en
// paramètre. Façade front : envoisSousTraitantChantier.js.
//
// Une impossibilité reste visible : tables pas encore créées → « bientôt
// disponible » ; lecture en échec → dit, jamais « aucun envoi ».
// ─────────────────────────────────────────────────────────────────────────────

import { libelleCompteRendu, estCompteRenduHebdo } from "../SousTraitant/semaineCompteRendu.mjs";

export const TYPES_DOCUMENT = Object.freeze({
  decennale: "Assurance décennale",
  urssaf: "Attestation URSSAF (vigilance)",
  kbis: "Extrait Kbis",
  attestation: "Autre attestation",
  autre: "Autre document",
});

const txt = (v) => (v == null ? "" : String(v));
const dateFr = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(txt(iso));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

/** Les tables des envois n'existent pas encore (migration 20261212092942 non appliquée). */
export function tablesEnvoisAbsentes(error) {
  if (!error) return false;
  const code = txt(error.code);
  if (code === "42P01" || code === "PGRST205") return true;
  const msg = txt(error.message);
  return /sous_traitant_(depots|comptes_rendus)/.test(msg) && /does not exist|schema cache|n'existe pas|could not find/i.test(msg);
}

/**
 * Regroupe les envois pour l'affichage.
 * @param {{ comptesRendus: object[], photos: object[], documents: object[] }} p
 *   photos : dépôts « photo » reçus de CE chantier ; documents : dépôts
 *   « document » reçus de la fiche du sous-traitant.
 * @returns {{ comptesRendus: { id, date, libelle, hebdo, texte, auteur, photos: { id, chemin, nom }[] }[],
 *             photosSansCompteRendu: { id, chemin, nom, date }[], documents: { id, type, nom, chemin, date, auteur }[], vide: boolean }}
 */
export function regrouperEnvois({ comptesRendus = [], photos = [], documents = [] } = {}) {
  const parCr = new Map();
  const seules = [];
  for (const p of Array.isArray(photos) ? photos : []) {
    if (!p || !p.chemin) continue;
    const photo = { id: txt(p.id), chemin: txt(p.chemin), nom: txt(p.nom_fichier) || "photo", date: dateFr(p.recu_le) };
    if (p.compte_rendu_id) {
      const k = txt(p.compte_rendu_id);
      if (!parCr.has(k)) parCr.set(k, []);
      parCr.get(k).push(photo);
    } else seules.push(photo);
  }
  const crs = (Array.isArray(comptesRendus) ? comptesRendus : []).filter((r) => r && r.id != null).map((r) => ({
    id: txt(r.id),
    date: dateFr(r.date_jour) || "date inconnue",
    // « Semaine du … au … » ou « Journée du … » : même libellé que l'espace sous-traitant
    // (critère ancien / nouveau dans src/SousTraitant/semaineCompteRendu.mjs).
    libelle: libelleCompteRendu(r.date_jour),
    hebdo: estCompteRenduHebdo(r.date_jour),
    texte: txt(r.texte).trim() || null,
    auteur: txt(r.auteur).trim() || "Sous-traitant",
    photos: parCr.get(txt(r.id)) || [],
  }));
  const docs = (Array.isArray(documents) ? documents : []).filter((d) => d && d.chemin).map((d) => ({
    id: txt(d.id), type: TYPES_DOCUMENT[txt(d.type_document)] || "Document", nom: txt(d.nom_fichier) || "document",
    chemin: txt(d.chemin), date: dateFr(d.recu_le), auteur: txt(d.auteur).trim() || null,
  }));
  return { comptesRendus: crs, photosSansCompteRendu: seules, documents: docs, vide: !crs.length && !seules.length && !docs.length };
}
