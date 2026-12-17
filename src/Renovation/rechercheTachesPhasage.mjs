// ─────────────────────────────────────────────────────────────────────────────
// Recherche d'une tâche par son nom dans le phasage (projet « Phasage
// utilisable sur téléphone », tâche 4). Module PUR (façade
// rechercheTachesPhasage.js) : aucun accès Supabase, aucune horloge, aucun
// effet de bord. Les données arrivent en paramètre : les ouvrages et les lots
// déjà chargés par l'écran. Aucun calcul : on liste des tâches existantes.
//
// Correspondance : celle du phasage (libellesPhasageV1.tacheCorrespond), sur le
// nom affiché ET le libellé devis, insensible aux majuscules et aux accents.
// Lot d'un ouvrage : même règle que la colonne Lots de l'écran — un ouvrage
// sans lot, ou rattaché à un lot inconnu, est rangé sous « Sans lot »
// (identifiant "_orphans").
// ─────────────────────────────────────────────────────────────────────────────

import { nomTache, libelleOuvrage, tacheCorrespond } from "./libellesPhasageV1.mjs";

export const LOT_SANS_LOT = "_orphans";
export const NB_RESULTATS_MAX = 50;

// Texte comparé : minuscules, sans accents, espaces réduits (même règle que
// tacheCorrespond, exposée pour les contrôles).
export const normaliserRecherche = (s) => String(s ?? "")
  .replace(/\s+/g, " ").trim().toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Tâches du chantier dont le nom contient la recherche.
 * @param {Array} ouvrages ouvrages du phasage (chacun avec ses `taches`)
 * @param {Array} lots     lots de travaux { id, label }
 * @param {string} recherche texte saisi
 * @param {number} [max]   nombre maximum de résultats rendus
 * @returns {{ recherche: string, liste: Array, total: number }}
 *   liste : { tacheId, ouvrageId, lotId, nom, lot, ouvrage, tache }
 *   recherche vide → liste vide (rien n'est cherché).
 */
export function rechercherTachesPhasage(ouvrages, lots, recherche, max = NB_RESULTATS_MAX) {
  const q = normaliserRecherche(recherche);
  if (!q) return { recherche: "", liste: [], total: 0 };
  const lotsConnus = new Map((Array.isArray(lots) ? lots : []).map(l => [l.id, l]));
  const trouvees = [];
  for (const o of Array.isArray(ouvrages) ? ouvrages : []) {
    const lot = o?.lot_id ? lotsConnus.get(o.lot_id) : null;
    for (const t of Array.isArray(o?.taches) ? o.taches : []) {
      if (!t || !tacheCorrespond(t, recherche)) continue;
      trouvees.push({
        tacheId: t.id, ouvrageId: o.id,
        lotId: lot ? lot.id : LOT_SANS_LOT,
        nom: nomTache(t) || "(sans nom)",
        lot: lot ? (lot.label || "Lot") : "Sans lot",
        ouvrage: libelleOuvrage(o) || "(sans libellé)",
        tache: t,
      });
    }
  }
  return { recherche: q, liste: trouvees.slice(0, Math.max(0, max)), total: trouvees.length };
}
