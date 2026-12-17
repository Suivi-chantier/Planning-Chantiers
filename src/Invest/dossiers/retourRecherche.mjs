// src/Invest/dossiers/retourRecherche.mjs — Geste « Le projet ne se fait pas → retour à la recherche »
// (projet issue-projet-client, tâche 2).
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour et l'instant sont passés en
// paramètre), aucun effet de bord. Il prépare, dans l'ordre, les écritures que le composant
// RetourRecherche.jsx exécute ensuite une par une :
//   1. étapes situées APRÈS la Recherche qui ne sont pas déjà « à venir » → « à venir » avec le motif
//      (preparerRetourAVenir de transitions.mjs ; la base exige le même motif) ;
//   2. Recherche → « en cours », prochaine action « Relancer la recherche », sans échéance, Profero qui agit ;
//   3. tâches encore ouvertes des étapes remises à venir → « non concerné » (tacheEtat.mjs) ;
//   4. acquisition (le bien) choisie → abandonnée, avec la date du jour et le motif (colonnes existantes
//      abandon_le / abandon_motif de invest_dossier_acquisitions : le bien reste dans l'historique) ;
//   5. option « Reprendre la recherche plus tard, le … » (projet crm-frise-4-phases, tâche 3b) : le dossier est
//      décalé (decalageDossier.mjs, preparerDecalage) jusqu'à cette date, et la Recherche rouverte prend cette
//      date pour échéance (au lieu de « sans échéance »). Le décalage est écrit EN DERNIER : si une écriture
//      précédente échoue, le dossier n'est pas mis en pause alors que ses étapes sont à moitié reprises.
// Rien n'est jamais supprimé. Une écriture qui échoue au milieu est dite précisément
// (messageEchecRetourRecherche).
//
// Étapes d'opération (operation_id renseigné) : aujourd'hui la base les interdit (contrainte
// invest_etapes_operation_t1 : operation_id toujours vide) — financement, structuration, acquisition et
// suivi existent au niveau du dossier, à titre transitoire. Si une telle ligne apparaît un jour (Tranche 5),
// elle n'est PAS remise à venir par ce geste (preparerRetourAVenir la refuse) : elle est listée dans
// `ignorees` et le récapitulatif le dit. Le bon geste sera alors d'abandonner l'opération entière.
//
// Façade front : ./retourRecherche.js (export * from "./retourRecherche.mjs").

import { ETAPES_PARCOURS, CLES_ETAPES, STATUTS_ETAPE } from "./parcours.mjs";
import { preparerRetourAVenir, commentaireAvecMotif, transitionAutorisee } from "./transitions.mjs";
import { preparerGesteTache, STATUTS_TACHE_OUVERTE } from "../crm/tacheEtat.mjs";
import { preparerDecalage, LIBELLE_GESTE_DECALER } from "../crm/decalageDossier.mjs";

export const LIBELLE_OPTION_PLUS_TARD = "Reprendre la recherche plus tard, le …";
/** Motif du décalage déduit du motif du retour : financement refusé → « Financement à retravailler ». */
export function motifDecalageDuRetour(cleRetour, motifTexte) {
  return cleRetour === "financement_refuse"
    ? { cle: "financement", precision: "" }
    : { cle: "autre", precision: `Projet tombé : ${motifTexte}` };
}

export const LIBELLE_GESTE_RETOUR_RECHERCHE = "Le projet ne se fait pas → retour à la recherche";
export const LIBELLE_COMMENTAIRE_RECHERCHE = "Retour à la recherche";
export const PROCHAINE_ACTION_RECHERCHE = "Relancer la recherche";
export const SANS_BIEN = "aucun";

/** Motifs proposés au conseiller. « Autre » exige une précision. */
export const MOTIFS_RETOUR_RECHERCHE = Object.freeze([
  Object.freeze({ cle: "financement_refuse", libelle: "Financement refusé" }),
  Object.freeze({ cle: "urbanisme_refuse", libelle: "Urbanisme refusé" }),
  Object.freeze({ cle: "vendeur_retire", libelle: "Le vendeur se retire" }),
  Object.freeze({ cle: "autre", libelle: "Autre" }),
]);

const texte = (v) => String(v ?? "").trim();
const ordre = (cle) => CLES_ETAPES.indexOf(cle);
const ORDRE_RECHERCHE = ordre("recherche");
const dateFr = (iso) => String(iso ?? "").slice(0, 10).split("-").reverse().join("/");
const libelleEtape = (cle) => {
  const ref = ETAPES_PARCOURS.find((e) => e.cle === cle);
  return ref ? `${ref.numero}. ${ref.libelle}` : String(cle ?? "");
};

/** Clés des étapes situées après la Recherche dans le parcours. */
export const ETAPES_APRES_RECHERCHE = Object.freeze(CLES_ETAPES.filter((c) => ordre(c) > ORDRE_RECHERCHE));

/**
 * Le geste est-il proposé dans « Autres actions » de cette étape ?
 * @param {string} cle            étape ouverte
 * @param {object} contexte       { clos, lignes } — lignes du dossier si l'appelant les a ; absentes (null),
 *                                l'existence de la Recherche est vérifiée à l'ouverture du geste.
 */
export function gesteRetourRechercheDisponible(cle, { clos = false, lignes = null } = {}) {
  if (clos) return false;
  if (!ETAPES_APRES_RECHERCHE.includes(cle)) return false;
  if (Array.isArray(lignes)) return lignes.some((l) => l && !l.operation_id && l.etape === "recherche");
  return true;
}

/** Motif complet (« Financement refusé — banque X ») ou erreurs. Autre sans précision : refusé. */
export function texteMotifRetour(saisie = {}) {
  const m = MOTIFS_RETOUR_RECHERCHE.find((x) => x.cle === texte(saisie.motif));
  const precision = texte(saisie.precision);
  if (!m) return { texte: "", erreurs: ["Choisissez pourquoi le projet ne se fait pas."] };
  if (m.cle === "autre" && !precision) return { texte: "", erreurs: ["Précisez le motif (obligatoire pour « Autre »)."] };
  if (m.cle === "autre") return { texte: precision, erreurs: [] };
  return { texte: precision ? `${m.libelle} — ${precision}` : m.libelle, erreurs: [] };
}

/** Acquisitions qui peuvent être marquées abandonnées : ni déjà abandonnées, ni acte signé (contrainte de la base). Plus avancée d'abord. */
export function acquisitionsAbandonnables(acquisitions = []) {
  const poids = (a) => (texte(a.compromis_signe_le) ? 2 : texte(a.offre_acceptee_le) ? 1 : 0);
  return (Array.isArray(acquisitions) ? acquisitions : [])
    .filter((a) => a?.id && !texte(a.abandon_le) && !texte(a.acte_signe_le))
    .map((a, i) => ({ a, i }))
    .sort((x, y) => poids(y.a) - poids(x.a) || x.i - y.i)
    .map(({ a }) => a);
}

/** Nom affiché d'une acquisition (le bien). */
export function nomAcquisition(a) {
  return texte(a?.libelle) || "acquisition sans libellé";
}

/**
 * Prépare toutes les écritures du geste, dans l'ordre.
 * @param {object} p
 * @param {object[]} p.lignes        lignes invest_dossier_etapes du dossier (toutes)
 * @param {object[]} p.taches        tâches invest_mission_actions du dossier (id, action_title, status, etape, dossier_id)
 * @param {object[]} p.acquisitions  lignes invest_dossier_acquisitions du dossier
 * @param {object}   p.saisie        { motif, precision, acquisition_id, plusTard, dateReprise } (acquisition_id = id ou SANS_BIEN ;
 *                                    plusTard + dateReprise AAAA-MM-JJ future = option « reprendre la recherche plus tard »)
 * @param {object}   p.dossier       ligne invest_dossiers (id, statut, colonnes de décalage) — exigée seulement avec plusTard
 * @param {string}   p.monId         collaborateur qui fait le geste (balle Profero), peut être vide
 * @param {string}   p.aujourdhui    AAAA-MM-JJ
 * @param {string}   p.maintenantIso instant ISO (tâches, acquisition)
 * @returns {{ erreurs: string[], ecritures: object[], ignorees: object[], recap: object|null }}
 */
export function preparerRetourRecherche({ lignes = [], taches = [], acquisitions = [], saisie = {}, dossier = null, monId = "", aujourdhui = "", maintenantIso = "" } = {}) {
  const echec = (erreurs) => ({ erreurs, ecritures: [], ignorees: [], recap: null });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(aujourdhui))) return echec(["Date du jour manquante."]);
  if (!texte(maintenantIso) || Number.isNaN(Date.parse(maintenantIso))) return echec(["Heure de l'enregistrement manquante."]);
  const erreurs = [];
  const motif = texteMotifRetour(saisie);
  erreurs.push(...motif.erreurs);

  const duDossier = (Array.isArray(lignes) ? lignes : []).filter(Boolean);
  const recherche = duDossier.find((l) => !l.operation_id && l.etape === "recherche");
  if (!recherche) erreurs.push("Ce dossier n'a pas d'étape Recherche : le retour à la recherche est impossible.");

  const abandonnables = acquisitionsAbandonnables(acquisitions);
  const choix = texte(saisie.acquisition_id);
  let acquisition = null;
  if (abandonnables.length) {
    if (!choix) erreurs.push("Indiquez le bien abandonné (ou « aucun bien »).");
    else if (choix !== SANS_BIEN) {
      acquisition = abandonnables.find((a) => a.id === choix) ?? null;
      if (!acquisition) erreurs.push("Ce bien ne peut plus être marqué abandonné : rechargez l'écran.");
    }
  } else if (choix && choix !== SANS_BIEN) erreurs.push("Ce bien ne peut plus être marqué abandonné : rechargez l'écran.");

  // Option « reprendre plus tard » : date future obligatoire, décalage préparé par le même service que le geste seul.
  let decalage = null;
  if (saisie.plusTard) {
    if (!dossier?.id) erreurs.push("Dossier non lu : le décalage ne peut pas être préparé.");
    else if (!motif.erreurs.length) {
      const d = preparerDecalage(dossier, motifDecalageDuRetour(texte(saisie.motif), motif.texte), saisie.dateReprise, aujourdhui, { monId, maintenantIso });
      if (d.erreurs.length) erreurs.push(...d.erreurs);
      else decalage = d;
    }
  }
  if (erreurs.length) return echec([...new Set(erreurs)]);

  const motifTexte = motif.texte;
  const motifAvecBien = acquisition ? `${motifTexte} (bien abandonné : ${nomAcquisition(acquisition)})` : motifTexte;
  const ecritures = [];
  const ignorees = [];

  // 1. Étapes après la Recherche → « à venir ».
  const apres = duDossier
    .filter((l) => ETAPES_APRES_RECHERCHE.includes(l.etape))
    .sort((a, b) => ordre(a.etape) - ordre(b.etape));
  const remises = [];
  for (const l of apres) {
    if (l.operation_id) { ignorees.push({ id: l.id, etape: l.etape, raison: "étape d'opération : non remise à venir par ce geste" }); continue; }
    if (l.statut === "a_venir") continue;
    const retire = [];
    if (texte(l.prochaine_action)) retire.push(`prochaine action retirée : « ${texte(l.prochaine_action)} »`);
    if (texte(l.echeance)) retire.push(`échéance retirée : ${dateFr(l.echeance)}`);
    const r = preparerRetourAVenir(l, retire.length ? `${motifAvecBien} (${retire.join(" ; ")})` : motifAvecBien, aujourdhui);
    if (r.erreurs.length) return echec(r.erreurs.map((e) => `${libelleEtape(l.etape)} : ${e}`));
    remises.push(l);
    ecritures.push({
      type: "etape_a_venir", id: l.id, etape: l.etape, avant: l.statut,
      patch: { ...r.patch, prochaine_action: null, prochaine_action_id: null, echeance: null },
    });
  }

  // 2. Recherche → en cours, « Relancer la recherche », sans échéance, Profero.
  if (recherche.statut !== "en_cours" && !transitionAutorisee(recherche.statut, "en_cours")) {
    return echec([`Recherche : passage « ${STATUTS_ETAPE[recherche.statut] ?? recherche.statut} » → « En cours » interdit.`]);
  }
  const patchRecherche = {
    prochaine_action: PROCHAINE_ACTION_RECHERCHE, prochaine_action_id: null, echeance: decalage ? decalage.recap.dateReprise : null,
    balle: "profero", balle_utilisateur_id: texte(monId) || null, balle_tiers_libelle: null,
    commentaire: commentaireAvecMotif(recherche.commentaire, LIBELLE_COMMENTAIRE_RECHERCHE, motifAvecBien, aujourdhui),
  };
  if (recherche.statut !== "en_cours") patchRecherche.statut = "en_cours";
  ecritures.push({ type: "recherche", id: recherche.id, etape: "recherche", avant: recherche.statut, patch: patchRecherche });

  // 3. Tâches ouvertes des étapes remises à venir → « non concerné ».
  const etapesRemises = new Set(remises.map((l) => l.etape));
  const ouvertes = (Array.isArray(taches) ? taches : []).filter((t) => t?.id && etapesRemises.has(t.etape)
    && (!recherche.dossier_id || t.dossier_id === recherche.dossier_id) && STATUTS_TACHE_OUVERTE.includes(t.status));
  if (ouvertes.length) {
    let patchTaches = null;
    for (const t of ouvertes) {
      const r = preparerGesteTache(t, "non_concerne", maintenantIso);
      if (r.erreur) return echec([`Tâche « ${t.action_title ?? t.id} » : ${r.erreur}`]);
      patchTaches = r.patch; // identique pour toute tâche ouverte (aucune n'est « faite »)
    }
    ecritures.push({ type: "taches_non_concerne", ids: ouvertes.map((t) => t.id), titres: ouvertes.map((t) => t.action_title ?? ""), patch: patchTaches });
  }

  // 4. Bien abandonné, gardé dans l'historique avec le motif.
  if (acquisition) {
    ecritures.push({
      type: "acquisition_abandon", id: acquisition.id, libelle: nomAcquisition(acquisition),
      patch: { abandon_le: aujourdhui, abandon_motif: motifTexte, updated_at: maintenantIso },
    });
  }

  // 5. Décalage du dossier (option), en dernier.
  if (decalage) {
    ecritures.push({ type: "dossier_decale", id: dossier.id, statutLu: dossier.statut, dateReprise: decalage.recap.dateReprise, patch: decalage.patch });
  }

  const recap = {
    motif: motifTexte,
    decalage: decalage ? { dateReprise: decalage.recap.dateReprise, motif: decalage.recap.motif } : null,
    etapes: remises.map((l) => ({ etape: l.etape, libelle: libelleEtape(l.etape), avant: STATUTS_ETAPE[l.statut] ?? l.statut })),
    taches: ouvertes.length,
    bien: acquisition ? nomAcquisition(acquisition) : null,
    sansBienRaison: acquisition ? null : (abandonnables.length ? "aucun bien choisi" : "aucune acquisition en cours enregistrée dans l'onglet Acquisition"),
    recherche: { avant: STATUTS_ETAPE[recherche.statut] ?? recherche.statut },
    ignorees: ignorees.map((x) => `${libelleEtape(x.etape)} (${x.raison})`),
    phrase: phraseRecap(remises.length, ouvertes.length, acquisition ? nomAcquisition(acquisition) : null, decalage ? decalage.recap.dateReprise : null),
  };
  return { erreurs: [], ecritures, ignorees, recap };
}

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/** « X étapes remises à venir, Y tâches passées non concerné, bien « … » marqué abandonné, Recherche rouverte ». */
export function phraseRecap(nEtapes, nTaches, bien, dateReprise = null) {
  return [
    pluriel(nEtapes, "étape remise à venir", "étapes remises à venir"),
    pluriel(nTaches, "tâche passée « non concerné »", "tâches passées « non concerné »"),
    bien ? `bien « ${bien} » marqué abandonné` : "aucun bien marqué abandonné",
    dateReprise ? `Recherche rouverte (échéance ${dateFr(dateReprise)})` : "Recherche rouverte",
    ...(dateReprise ? [`dossier décalé jusqu'au ${dateFr(dateReprise)}`] : []),
  ].join(", ");
}

/** Ce que dit une écriture une fois faite (ou à faire). */
export function libelleEcriture(e) {
  if (!e) return "";
  if (e.type === "etape_a_venir") return `étape ${libelleEtape(e.etape)} remise à venir`;
  if (e.type === "recherche") return e.patch?.echeance ? `Recherche rouverte (« Relancer la recherche », échéance ${dateFr(e.patch.echeance)})` : "Recherche rouverte (« Relancer la recherche », sans échéance)";
  if (e.type === "taches_non_concerne") return pluriel(e.ids.length, "tâche passée « non concerné »", "tâches passées « non concerné »");
  if (e.type === "acquisition_abandon") return `bien « ${e.libelle} » marqué abandonné`;
  if (e.type === "dossier_decale") return `dossier décalé jusqu'au ${dateFr(e.dateReprise)}`;
  return String(e.type);
}

/**
 * Écriture à moitié faite : dit ce qui est fait et ce qui ne l'est pas.
 * @param {object[]} ecritures  écritures préparées, dans l'ordre
 * @param {number}   index      position de l'écriture qui a échoué
 * @param {string}   raison     message de la base ou « modification refusée … »
 */
export function messageEchecRetourRecherche(ecritures = [], index = 0, raison = "") {
  const r = texte(raison).replace(/[.\s]+$/, "") || "raison inconnue";
  const faites = ecritures.slice(0, index).map(libelleEcriture);
  const restantes = ecritures.slice(index).map(libelleEcriture);
  const fait = faites.length ? `Déjà fait : ${faites.join(" ; ")}.` : "Rien n'a été modifié.";
  return `Retour à la recherche interrompu : ${libelleEcriture(ecritures[index])} impossible (${r}). ${fait} `
    + `Pas fait : ${restantes.join(" ; ")}. Rien n'a été supprimé ; terminez les points restants à la main (étapes, tâches, onglet Acquisition`
    + `${ecritures.slice(index).some((x) => x.type === "dossier_decale") ? `, « ${LIBELLE_GESTE_DECALER} » sur la fiche` : ""}).`;
}

/** Message de réussite. */
export function messageReussiteRetourRecherche(recap) {
  return `Le projet ne se fait pas (${recap?.motif ?? ""}) : ${recap?.phrase ?? ""}.`;
}
