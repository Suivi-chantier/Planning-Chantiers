// ─────────────────────────────────────────────────────────────────────────────
// Argent PRÉVU par le Planning semaine (demande de François du 04/12/2026).
//
// Pour chaque ligne de planning liée à une tâche du phasage :
//   argent prévu = valeur au devis de la tâche × part de la tâche posée ce jour
//   part posée   = heures de main-d'œuvre de la ligne (durée × nb d'ouvriers)
//                  ÷ heures prévues de la tâche,
//   plafonnée à ce qu'il reste à faire sur la tâche (100 % − avancement).
// Valeur au devis de la tâche : valeurDevisTache (chantierFinance.mjs), la
// MÊME pondération que la production réelle du Bilan (prix × avancement).
// C'est donc ce que la journée rapportera si le travail planifié est fait.
//
// Une impossibilité reste visible, jamais 0 € :
//   - ligne pas encore liée au phasage       → « non chiffrée » ;
//   - tâche introuvable / sans heures prévues → « non chiffrée » ;
//   - ligne sans durée                        → « non chiffrée » ;
//   - phasage du chantier illisible           → total inconnu.
// Rapportent 0 € pour de vrai (comme dans la production réelle) : les lignes
// libres (absence, trajet, « pas une tâche du chantier »), les tâches hors
// devis et les reprises.
//
// Module PUR : aucune dépendance Supabase, aucune horloge, aucun effet de bord.
// ─────────────────────────────────────────────────────────────────────────────

import { valeurDevisTache } from "../chantierFinance.mjs";
import { etatLiaisonLigne, lignesDeCellule } from "./liaisonPlanningV1.mjs";

const round2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const str = v => (v == null ? "" : String(v).trim());

export const EXPLICATION_ARGENT_PREVU =
  "Argent prévu : ce que rapporteront les tâches planifiées si elles sont faites — la part du prix au devis "
  + "de chaque tâche du phasage correspondant aux heures posées (durée × nombre d'ouvriers ÷ heures prévues de la tâche), "
  + "sans dépasser ce qu'il reste à faire sur la tâche. Même calcul que la production du Bilan. "
  + "Une ligne pas encore liée au phasage ne peut pas être chiffrée : elle est comptée à part, jamais à 0 €. "
  + "Les lignes libres (absence, trajet…), les tâches hors devis et les reprises ne rapportent rien.";

export const fmtEur = v => {
  if (v == null) return "—";
  const r = Math.round(v);
  return `${r < 0 ? "−" : ""}${Math.abs(r).toLocaleString("fr-FR")} €`;
};

/** Index tache_id → { tache, ouvrage } des ouvrages d'un phasage. */
export function indexerTachesPhasage(ouvrages = []) {
  const idx = new Map();
  for (const o of Array.isArray(ouvrages) ? ouvrages : []) {
    for (const t of Array.isArray(o?.taches) ? o.taches : []) {
      if (t?.id != null && !idx.has(String(t.id))) idx.set(String(t.id), { tache: t, ouvrage: o });
    }
  }
  return idx;
}

/**
 * Argent prévu d'une ligne de planning.
 * @returns {{ statut: "chiffree"|"zero"|"non_liee"|"tache_introuvable"|"sans_heures"|"sans_duree", montant: number|null }}
 */
export function argentPrevuLigne({ ligne, ouvriersCase = [], index }) {
  const etat = etatLiaisonLigne(ligne);
  if (etat === "vide" || etat === "libre") return { statut: "zero", montant: 0 };
  if (etat === "a_lier") return { statut: "non_liee", montant: null };
  const e = index?.get(str(ligne.tache_id));
  if (!e) return { statut: "tache_introuvable", montant: null };
  const v = valeurDevisTache(e.tache, e.ouvrage);
  if (!v.compte) return { statut: "zero", montant: 0 };
  const duree = parseFloat(ligne.duree) || 0;
  if (duree <= 0) return { statut: "sans_duree", montant: null };
  if (!(v.heures > 0)) return { statut: "sans_heures", montant: null };
  const cibles = Array.isArray(ligne.ouvriers) && ligne.ouvriers.length > 0 ? ligne.ouvriers : (ouvriersCase || []);
  const heuresMO = duree * (cibles.length || 1);
  const resteFrac = Math.max(0, 100 - Math.max(0, Math.min(100, parseFloat(e.tache.avancement) || 0))) / 100;
  const frac = Math.min(heuresMO / v.heures, resteFrac);
  return { statut: "chiffree", montant: round2(v.valeur * frac) };
}

/**
 * Argent prévu d'un ensemble de cases (un jour, ou toute la semaine).
 * @param {Array}  args.cases     [{ chantierId, ouvriers, taches, planifie }]
 * @param {object} args.phasages  { [chantierId]: { ouvrages } } ; null = lecture impossible
 * @returns {{ total: number|null, totalConnu: number, nbNonChiffrees: number,
 *            chantiersIllisibles: number, texte: string, detail: string }}
 */
export function argentPrevuCases({ cases = [], phasages = null } = {}) {
  let totalConnu = 0, nbNonChiffrees = 0, nbChiffrees = 0, illisibles = new Set();
  const indexes = new Map();
  for (const c of Array.isArray(cases) ? cases : []) {
    const id = str(c?.chantierId);
    const lignes = lignesDeCellule(c);
    if (lignes.length === 0) continue;
    const aChiffrer = lignes.filter(l => etatLiaisonLigne(l) === "liee");
    let index = null;
    if (aChiffrer.length > 0) {
      if (phasages == null || !phasages[id]) {
        // Phasage absent ou illisible : chaque ligne liée reste non chiffrée.
        if (phasages == null) illisibles.add(id);
      } else {
        if (!indexes.has(id)) indexes.set(id, indexerTachesPhasage(phasages[id].ouvrages));
        index = indexes.get(id);
      }
    }
    for (const l of lignes) {
      const r = argentPrevuLigne({ ligne: l, ouvriersCase: c.ouvriers || [], index: index || new Map() });
      if (r.montant == null) nbNonChiffrees += 1;
      else { totalConnu = round2(totalConnu + r.montant); if (r.statut === "chiffree") nbChiffrees += 1; }
    }
  }
  const chantiersIllisibles = illisibles.size;
  const total = chantiersIllisibles === 0 && nbNonChiffrees === 0 ? totalConnu : null;
  let texte;
  if (chantiersIllisibles > 0) texte = "prévu : phasage illisible";
  else if (nbChiffrees === 0 && nbNonChiffrees === 0) texte = totalConnu === 0 && cases.some(c => lignesDeCellule(c).length) ? fmtEur(0) : "—";
  else texte = fmtEur(totalConnu) + (nbNonChiffrees > 0 ? " +" : "");
  const detail = nbNonChiffrees > 0
    ? `${nbNonChiffrees} ligne${nbNonChiffrees > 1 ? "s" : ""} non chiffrée${nbNonChiffrees > 1 ? "s" : ""} (pas liée${nbNonChiffrees > 1 ? "s" : ""} au phasage ou sans durée) : le total est un minimum.`
    : "";
  return { total, totalConnu, nbNonChiffrees, chantiersIllisibles, texte, detail };
}
