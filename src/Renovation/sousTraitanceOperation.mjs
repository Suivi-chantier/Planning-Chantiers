// ─────────────────────────────────────────────────────────────────────────────
// sousTraitanceOperation — badge et raccourci « Tout sous-traiter » de la page
// d'une opération (projet « Chantiers sous-traités », tâche 3 ;
// docs/projets/chantiers-sous-traites.md, étape 1).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : sousTraitanceOperation.js. Il ne calcule AUCUN chiffre : il
// s'appuie sur sousTraitance.mjs (état de l'opération, chantiers pris en
// compte) et prépare la liste de chantiers à enregistrer par le circuit
// existant (saveConfig("chantiers", …) → chantiersDonnees.sauverChantiers →
// calculerEcritures : seuls les chantiers et les champs modifiés partent).
//
// Règles :
//   - le réglage reste porté par le CHANTIER : le raccourci ne fait que
//     poser mode_execution sur chacun ;
//   - chantiers concernés = ceux pris en compte par etatSousTraitanceOperation
//     (ni archivés, ni « à l'étude », ni « perdus ») : le raccourci donne
//     exactement l'état que le badge affichera ensuite ;
//   - seul mode_execution change : le sous-traitant, le montant du contrat et
//     les dates d'intervention se règlent chantier par chantier (fiche
//     chantier) et ne sont jamais effacés, même au retour en interne ;
//   - opération interne : aucun badge.
// ─────────────────────────────────────────────────────────────────────────────

import { estChantierActif } from "./chantierActif.mjs";
import {
  MODE_INTERNE, MODE_SOUS_TRAITE, estSousTraite, normaliserModeExecution,
  etatSousTraitanceOperation, libelleEtatOperation,
  ETAT_OPERATION_INTERNE, ETAT_OPERATION_PARTIELLE, ETAT_OPERATION_TOTALE,
} from "./sousTraitance.mjs";

const s = (n) => (n > 1 ? "s" : "");

/** Chantiers de l'opération pris en compte (même règle que etatSousTraitanceOperation). */
export function chantiersPrisEnCompte(chantiersOp) {
  return (Array.isArray(chantiersOp) ? chantiersOp : [])
    .filter((c) => c && typeof c === "object" && estChantierActif(c, { inclureTermines: true }));
}

/**
 * Badge de l'opération : null pour une opération interne, sinon
 * { etat, libelle, titre } (titre = info-bulle, ex. « 2 chantiers sur 3 sous-traités »).
 */
export function badgeSousTraitanceOperation(chantiersOp) {
  const etat = etatSousTraitanceOperation(chantiersOp);
  const libelle = libelleEtatOperation(etat);
  if (etat === ETAT_OPERATION_INTERNE || !libelle) return null;
  const pris = chantiersPrisEnCompte(chantiersOp);
  const n = pris.filter(estSousTraite).length;
  const titre = etat === ETAT_OPERATION_TOTALE
    ? `${n === 1 ? "Le chantier est sous-traité" : `Les ${n} chantiers sont sous-traités`}`
    : `${n} chantier${s(n)} sur ${pris.length} sous-traité${s(n)}`;
  return { etat, libelle, titre };
}

/**
 * Raccourcis proposés sur l'opération :
 *   - toutSousTraiter : au moins un chantier pris en compte est interne ;
 *   - toutInterne     : au moins un chantier pris en compte est sous-traité.
 * Aucun chantier pris en compte → aucun raccourci.
 */
export function raccourcisSousTraitance(chantiersOp) {
  const pris = chantiersPrisEnCompte(chantiersOp);
  const n = pris.filter(estSousTraite).length;
  return { toutSousTraiter: n < pris.length, toutInterne: n > 0 };
}

/**
 * Prépare le passage de tous les chantiers pris en compte de l'opération
 * dans le mode voulu.
 * @param {Array}  chantiers    liste COMPLÈTE des chantiers de l'application
 *                              (celle que saveConfig("chantiers", …) enregistre)
 * @param {string} operationId
 * @param {string} mode         'sous_traite' | 'interne'
 * @returns {{ mode, liste, modifies: Array<{id, nom}>, dejaDansLeMode: number, ecartes: number }}
 *   liste = nouvelle liste complète (mêmes objets pour les chantiers inchangés,
 *   copie avec mode_execution pour les autres) ; ecartes = chantiers de
 *   l'opération non pris en compte (à l'étude, perdus, archivés), laissés tels quels.
 */
export function planBasculeOperation(chantiers, operationId, mode) {
  const cible = normaliserModeExecution(mode);
  const tous = Array.isArray(chantiers) ? chantiers : [];
  const id = operationId == null ? "" : String(operationId);
  const modifies = [];
  let dejaDansLeMode = 0;
  let ecartes = 0;
  const liste = tous.map((c) => {
    if (!id || !c || typeof c !== "object" || String(c.operation_id ?? "") !== id) return c;
    if (!estChantierActif(c, { inclureTermines: true })) { ecartes += 1; return c; }
    if (normaliserModeExecution(c.mode_execution) === cible) { dejaDansLeMode += 1; return c; }
    modifies.push({ id: c.id, nom: c.nom || "sans nom" });
    return { ...c, mode_execution: cible };
  });
  return { mode: cible, liste, modifies, dejaDansLeMode, ecartes };
}

/** Texte de la demande de confirmation (null si rien à modifier). */
export function texteConfirmationBascule(plan, nomOperation = "") {
  if (!plan || !plan.modifies?.length) return null;
  const n = plan.modifies.length;
  const op = nomOperation ? ` de l'opération « ${nomOperation} »` : "";
  const noms = plan.modifies.map((m) => `  • ${m.nom}`).join("\n");
  const lignes = plan.mode === MODE_SOUS_TRAITE
    ? [
      `Passer ${n} chantier${s(n)}${op} en « Sous-traité » ?`,
      "",
      noms,
      "",
      "Le sous-traitant, le montant du contrat et les dates d'intervention se règlent ensuite sur la fiche de chaque chantier.",
    ]
    : [
      `Repasser ${n} chantier${s(n)}${op} en « Interne » ?`,
      "",
      noms,
      "",
      "Le sous-traitant, le montant et les dates déjà saisis sont conservés sur chaque chantier.",
    ];
  if (plan.ecartes > 0) {
    lignes.push(`Non modifié${s(plan.ecartes)} : ${plan.ecartes} chantier${s(plan.ecartes)} à l'étude ou perdu${s(plan.ecartes)}.`);
  }
  return lignes.join("\n");
}

/** Message affiché après l'enregistrement (ok ou erreur). */
export function messageResultatBascule(plan, resultat) {
  const erreurs = Array.isArray(resultat?.erreurs) ? resultat.erreurs : [];
  if (erreurs.length) {
    return { ton: "erreur", texte: `Enregistrement impossible : ${erreurs.join(" ; ")}. Rechargez la page pour voir l'état réel des chantiers.` };
  }
  const n = plan?.modifies?.length || 0;
  return plan?.mode === MODE_SOUS_TRAITE
    ? { ton: "ok", texte: `${n} chantier${s(n)} passé${s(n)} en « Sous-traité ». Réglez le sous-traitant et le montant du contrat sur la fiche de chaque chantier.` }
    : { ton: "ok", texte: `${n} chantier${s(n)} repassé${s(n)} en « Interne ».` };
}

export { MODE_INTERNE, MODE_SOUS_TRAITE, ETAT_OPERATION_INTERNE, ETAT_OPERATION_PARTIELLE, ETAT_OPERATION_TOTALE };
