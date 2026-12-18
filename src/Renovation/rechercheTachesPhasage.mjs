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
  const trouvees = tachesDuChantier(ouvrages, lots, (t) => tacheCorrespond(t, recherche));
  return { recherche: q, liste: trouvees.slice(0, Math.max(0, max)), total: trouvees.length };
}

// Parcourt les tâches du chantier et rend, pour celles que `garder` retient,
// la fiche de résultat commune (nom, lot › ouvrage, identifiants pour s'y
// rendre). Même fiche pour les trois recherches (tâche, pièce, ouvrier).
function tachesDuChantier(ouvrages, lots, garder) {
  const lotsConnus = new Map((Array.isArray(lots) ? lots : []).map(l => [l.id, l]));
  const trouvees = [];
  for (const o of Array.isArray(ouvrages) ? ouvrages : []) {
    const lot = o?.lot_id ? lotsConnus.get(o.lot_id) : null;
    for (const t of Array.isArray(o?.taches) ? o.taches : []) {
      if (!t || !garder(t)) continue;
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
  return trouvees;
}

// ─── Recherche unique du téléphone (projet « Phasage sur téléphone, interface
// repensée (v2) », tâche 2) : une tâche par son nom (ci-dessus), une PIÈCE par
// son nom (→ ses tâches) et un OUVRIER par son nom ou ses initiales (→ ses
// tâches). Aucun calcul : on regroupe des tâches existantes.

// Initiales d'un ouvrier (2 lettres max) : la règle des pastilles du phasage,
// déplacée ici pour être la même partout (PhasageV2 l'importe).
export function initialesOuvrier(nom) {
  if (!nom) return "?";
  const parts = String(nom).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/**
 * Recherche unique : tâches, pièces et ouvriers.
 * @param {Array} ouvrages ouvrages du phasage (chacun avec ses `taches`)
 * @param {Array} lots     lots de travaux { id, label }
 * @param {Array} pieces   pièces du chantier { id, nom } (piecesDuPhasage)
 * @param {string} recherche texte saisi
 * @param {number} [max]   nombre maximum de tâches rendues par groupe
 * @returns {{ recherche, taches, pieces, ouvriers, total }}
 *   taches   : résultat de rechercherTachesPhasage ;
 *   pieces   : [{ id, nom, liste, total }] pièces dont le nom correspond ;
 *   ouvriers : [{ nom, initiales, liste, total }] ouvriers dont le nom
 *              contient la recherche, ou dont les initiales l'égalent ;
 *   total    : nombre de tâches trouvées, plus une ligne par pièce trouvée
 *              sans tâche (0 → « Aucun résultat »).
 */
export function rechercherPhasage(ouvrages, lots, pieces, recherche, max = NB_RESULTATS_MAX) {
  const q = normaliserRecherche(recherche);
  if (!q) return { recherche: "", taches: { recherche: "", liste: [], total: 0 }, pieces: [], ouvriers: [], total: 0 };
  const borne = (l) => l.slice(0, Math.max(0, max));
  const taches = rechercherTachesPhasage(ouvrages, lots, recherche, max);

  const piecesTrouvees = (Array.isArray(pieces) ? pieces : [])
    .filter(p => p && p.id && normaliserRecherche(p.nom).includes(q))
    .map(p => {
      const l = tachesDuChantier(ouvrages, lots, (t) => t.piece_id === p.id);
      return { id: p.id, nom: p.nom, liste: borne(l), total: l.length };
    });

  // Ouvriers : ceux qui sont affectés à au moins une tâche (t.ouvriers), dans
  // l'ordre où on les rencontre. Initiales comparées sans espace (« s t »).
  const qCompacte = q.replace(/ /g, "");
  const noms = [];
  for (const o of Array.isArray(ouvrages) ? ouvrages : []) {
    for (const t of Array.isArray(o?.taches) ? o.taches : []) {
      for (const n of Array.isArray(t?.ouvriers) ? t.ouvriers : []) {
        if (n && !noms.includes(n)) noms.push(n);
      }
    }
  }
  const ouvriers = noms
    .filter(n => normaliserRecherche(n).includes(q)
      || (qCompacte.length <= 3 && normaliserRecherche(initialesOuvrier(n)) === qCompacte))
    .map(n => {
      const l = tachesDuChantier(ouvrages, lots, (t) => Array.isArray(t.ouvriers) && t.ouvriers.includes(n));
      return { nom: n, initiales: initialesOuvrier(n), liste: borne(l), total: l.length };
    });

  const total = taches.total + piecesTrouvees.reduce((s, p) => s + p.total, 0) + ouvriers.reduce((s, o) => s + o.total, 0)
    + piecesTrouvees.filter(p => p.total === 0).length;
  return { recherche: q, taches, pieces: piecesTrouvees, ouvriers, total };
}
