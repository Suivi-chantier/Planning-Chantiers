// ─────────────────────────────────────────────────────────────────────────────
// FACTURATION D'UNE OPÉRATION — onglet « Facturation » de la page Opération
// (projet refonte-page-operation-fiche-chantier, tâche 5).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données (chantiers, phasages, lignes du cycle de vie, factures, réglages)
// arrivent en paramètre. Façade front : facturationOperation.js.
//
// AUCUN NOUVEAU CALCUL. Pour chaque logement, on enchaîne EXACTEMENT les
// fonctions de la fiche chantier :
//   - phasage retenu         : trouverPhasage (factureAEmettre.mjs) ;
//   - états du cycle de vie  : etatsCycleVie (cycleVie.mjs) ;
//   - échéancier, marché HT  : etatFacturationChantier (factureAEmettre.mjs),
//     avec prixVenduPhasage et avancementPhasage — les mêmes que le job
//     serveur des « factures à émettre », qui reproduit déjà la fiche ;
//   - factures ProGBat       : composerFacturesProgbat + croiserEcheancierProgbat
//     (facturesProgbatAffichage.mjs) ;
//   - chiffres du bandeau    : bandeauFacturation (ci-dessous), que le bloc
//     Facturation de la fiche (FacturationChantier.jsx) utilise lui aussi.
// Le total de l'opération est la SOMME des valeurs affichées par logement, et
// seulement quand chaque logement a sa valeur ; sinon il est « incomplet » et
// nomme les logements manquants (une impossibilité reste visible).
// ─────────────────────────────────────────────────────────────────────────────

import { ECHEANCIER_DEFAUT, normaliserEcheancier } from "./facturationClient.mjs";
import { etatFacturationChantier, trouverPhasage, prixVenduPhasage, avancementPhasage } from "./factureAEmettre.mjs";
import { etatsCycleVie } from "./cycleVie.mjs";
import { composerFacturesProgbat, croiserEcheancierProgbat } from "./facturesProgbatAffichage.mjs";
import { estChantierActif, estChantierArchive, statutDuChantier } from "./chantierActif.mjs";

// Colonnes lues pour les factures ProGBat et leurs règlements : les mêmes pour
// la fiche (FacturationChantier.jsx) et l'opération — une seule liste.
export const COLONNES_FACTURES_PROGBAT = "id,chantier_id,numero,date_facture,montant_ttc,ligne_id,ligne_nom,ligne_id_verrouille,progbat_bill_id,progbat_bill_code,progbat_type,progbat_situation_number,progbat_synced_at";
export const COLONNES_REGLEMENTS_PROGBAT = "id,facture_id,date_reglement,montant,progbat_transaction_id,annule";

// Réglage Admin → Facturation (planning_config.echeancier_facturation) :
// échéancier par défaut et rôles prévenus. Valeur absente ou vide → null
// (l'appelant garde le défaut Profero, comme la fiche).
export function lireReglageEcheancier(value) {
  if (!value || typeof value !== "object") return { echeancier: null, roles: null };
  return {
    echeancier: Array.isArray(value.lignes) && value.lignes.length > 0 ? normaliserEcheancier(value.lignes) : null,
    roles: Array.isArray(value.roles) ? value.roles : null,
  };
}

// Les chiffres du bandeau « Facturé · Encaissé · Reste à facturer » de la
// fiche. Dès qu'une échéance porte une facture ProGBat, ils passent sur
// l'équivalent HT de l'échéancier (croisement) ; sinon ce sont les totaux du
// calcul manuel. Code déplacé de FacturationChantier.jsx, sans changement.
export function bandeauFacturation({ croisement, totaux = {} } = {}) {
  return croisement?.actif ? {
    emis: croisement.totaux.facture_ht,
    encaisse: croisement.totaux.encaisse_ht,
    resteAFacturer: croisement.totaux.reste_a_facturer_ht,
    resteAEncaisser: croisement.totaux.reste_a_encaisser_ht,
    pctEmis: croisement.totaux.pct_facture,
    pctEncaisse: croisement.totaux.pct_encaisse,
  } : {
    emis: totaux.emis, encaisse: totaux.encaisse,
    resteAFacturer: totaux.resteAFacturer, resteAEncaisser: totaux.resteAEncaisser,
    pctEmis: totaux.pctEmis, pctEncaisse: totaux.pctEncaisse,
  };
}

// Prochaine étape de facturation, lue dans l'échéancier tel que la fiche
// l'affiche : échéances « à émettre » d'abord, sinon la prochaine prévue.
// Une échéance couverte par une facture ProGBat n'est ni à émettre ni prévue.
export function prochaineEcheance({ lignes = [], croisement = null } = {}) {
  const couverte = (l) => !!croisement?.parLigne?.has?.(String(l.id));
  const aEmettre = lignes.filter((l) => l.statut === "a_emettre" && !couverte(l));
  if (aEmettre.length) {
    return { type: "a_emettre", nombre: aEmettre.length, nom: aEmettre[0].nom, montant: aEmettre[0].montantAttendu, declencheur: aEmettre[0].declencheurLibelle };
  }
  const prevue = lignes.find((l) => l.statut === "attente" && !couverte(l));
  if (prevue) return { type: "prevue", nombre: 1, nom: prevue.nom, montant: prevue.montantAttendu, declencheur: prevue.declencheurLibelle };
  return lignes.length ? { type: "aucune" } : { type: "sans_echeancier" };
}

const nomStatut = (c) => {
  if (estChantierArchive(c)) return "archivé";
  const s = statutDuChantier(c);
  return s === "a_l_etude" ? "à l'étude" : s === "perdu" ? "perdu" : "hors exploitation";
};

/**
 * Facturation d'UN logement, telle que sa fiche l'affiche.
 *
 * @param chantier          ligne de chantiers
 * @param phasages          TOUS les phasages (la fiche cherche dans la liste complète)
 * @param lignesCycleVie    lignes de chantier_cycle_vie de ce logement
 * @param facturesManuelles chantier_factures_client source « manuel » de ce logement
 * @param facturesProgbat   chantier_factures_client source « progbat » de ce logement
 * @param reglementsProgbat règlements de ces factures ProGBat
 * @param echeancierDefaut  réglage Admin, sinon ECHEANCIER_DEFAUT
 * @param phaseIds          ids des phases (Admin → Phases)
 * @param erreur            lecture impossible pour ce logement (texte) | null
 *
 * → { id, nom, etat: "ok" | "indisponible" | "exclu", raison?, ref, refSource,
 *     bandeau, prochaine, progbat: { nombre, totalTTC, nonRattachees } }
 */
export function facturationLogement({
  chantier, phasages = [], lignesCycleVie = [], facturesManuelles = [],
  facturesProgbat = [], reglementsProgbat = [], echeancierDefaut = ECHEANCIER_DEFAUT,
  phaseIds, erreur = null,
} = {}) {
  const base = { id: chantier?.id, nom: chantier?.nom || chantier?.id || "" };
  if (!estChantierActif(chantier, { inclureTermines: true })) {
    return { ...base, etat: "exclu", raison: `pas de facturation : ${nomStatut(chantier)}` };
  }
  if (erreur) return { ...base, etat: "indisponible", raison: `facturation illisible : ${erreur}` };
  const avecId = (phasages || []).filter((p) => p.chantier_id === chantier.id);
  if (avecId.length > 1) {
    return { ...base, etat: "indisponible", raison: `${avecId.length} phasages reliés à ce logement : la fiche pourrait ne pas lire le même. Voir la fiche.` };
  }
  const phasage = trouverPhasage(phasages || [], chantier);
  if (!phasage) return { ...base, etat: "indisponible", raison: "aucun phasage : la fiche n'affiche pas encore de facturation." };
  if (avecId.length === 0) {
    return { ...base, etat: "indisponible", raison: "phasage retrouvé seulement par le nom : voir la fiche." };
  }

  const meta = phasage?.plan_travaux?.meta || {};
  const { etats } = etatsCycleVie({ meta, lignes: lignesCycleVie || [] });
  const { montantRefFact, etatFact } = etatFacturationChantier({
    meta, echeancierDefaut,
    prixVendu: prixVenduPhasage(phasage),
    factures: facturesManuelles || [],
    avancement: avancementPhasage(phasage, phaseIds),
    etatsEtapes: etats,
  });
  const ref = montantRefFact?.montant || 0;
  const progbatCompose = composerFacturesProgbat(facturesProgbat || [], reglementsProgbat || []);
  const croisement = croiserEcheancierProgbat({
    lignesEtat: etatFact?.lignes || [],
    actives: progbatCompose.factures_actives,
    montantReference: ref,
    totauxManuels: etatFact?.totaux || {},
  });
  const idsLignes = new Set((etatFact?.lignes || []).map((l) => String(l.id)));
  const nonRattachees = progbatCompose.factures_actives
    .filter((e) => !idsLignes.has(String(e?.facture?.ligne_id ?? "").trim())).length;
  return {
    ...base,
    etat: "ok",
    ref,
    refSource: montantRefFact?.source || "phasage",
    bandeau: bandeauFacturation({ croisement, totaux: etatFact?.totaux || {} }),
    prochaine: prochaineEcheance({ lignes: etatFact?.lignes || [], croisement }),
    progbat: {
      nombre: progbatCompose.totaux.nombre,
      totalTTC: progbatCompose.totaux.total_facture,
      nonRattachees,
    },
  };
}

const somme2 = (vals) => Math.round(vals.reduce((s, v) => s + (Number(v) || 0), 0) * 100) / 100;

/**
 * Total de l'opération = somme des valeurs affichées par logement.
 * Logements exclus (à l'étude, perdus, archivés) : hors total, listés à part.
 * Un seul logement « indisponible » → total null, incomplet = ses noms.
 * Le pourcentage n'est pas additionné (ce serait un nouveau calcul).
 */
export function agregerFacturationOperation(logements = []) {
  const pris = logements.filter((l) => l.etat !== "exclu");
  const exclus = logements.filter((l) => l.etat === "exclu");
  const incomplet = pris.filter((l) => l.etat !== "ok").map((l) => ({ id: l.id, nom: l.nom, raison: l.raison }));
  const ok = pris.filter((l) => l.etat === "ok");
  const total = pris.length > 0 && incomplet.length === 0 ? {
    ref: somme2(ok.map((l) => l.ref)),
    emis: somme2(ok.map((l) => l.bandeau.emis)),
    encaisse: somme2(ok.map((l) => l.bandeau.encaisse)),
    resteAFacturer: somme2(ok.map((l) => l.bandeau.resteAFacturer)),
    aEmettre: ok.reduce((s, l) => s + (l.prochaine?.type === "a_emettre" ? l.prochaine.nombre : 0), 0),
  } : null;
  return { pris, exclus, incomplet, total, aucunLogement: pris.length === 0 };
}

/** Chantier → { chantier_id: [lignes] } (utilitaire de regroupement). */
export function grouperParChantier(lignes = [], cle = "chantier_id") {
  const out = {};
  for (const l of lignes || []) (out[l?.[cle]] ||= []).push(l);
  return out;
}
