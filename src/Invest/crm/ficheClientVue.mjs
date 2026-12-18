// src/Invest/crm/ficheClientVue.mjs — Vue de la nouvelle fiche client, style « Salesforce » (maquette B).
// Projet fiche-client-salesforce, tâche 1 (module) ; tâche 2 : branché dans l'en-tête de la fiche (FicheEntete.jsx).
//
// Module PUR : aucune dépendance Supabase, aucune horloge, aucun effet de bord. La date du jour (`aujourdhui`,
// AAAA-MM-JJ) et toutes les données arrivent en paramètre. Façade front : ./ficheClientVue.js.
//
// MÊME CHIFFRE = MÊME SERVICE (CLAUDE.md) — ce module ne recalcule rien, il relit :
//   · prochaine action, échéance, retard, qui agit, conseiller, décalage : la CARTE de la frise, obtenue en appelant
//     friseCartes (friseCartes.mjs) sur la ligne de lignesAvancement du dossier — exactement ce que voit la frise ;
//   · jours de retard : joursDeRetard (friseCartes.mjs), la fonction de la frise ;
//   · budget et apport : besoinClient (avancementVue.mjs), source de la carte et de la Synthèse. Les deux sont lus sur
//     la FICHE CLIENT (invest_clients.strategie_data, saisie « Modifier le client » ; budget : repli invest_clients.budget).
//     Décision du 18/12/2026 (question 1 posée à Matthieu, choix par défaut en attendant sa réponse) : l'apport de
//     l'en-tête est celui de la fiche client ; s'il diffère de celui du questionnaire de la mission
//     (questionnaire_data, affiché par la carte de mission), c'est celui de la fiche client qui est montré ici ;
//   · capacité d'emprunt : capaciteEmprunt (ficheOffres.mjs) — champ structuré du Profil (tâche 7), sinon texte libre de l'étude ;
//   · phase, jauge, jalon en cours, jalon cochable : vueJalons (jalonsCoches.mjs → jaugePhase / phaseDuDossier),
//     même lecture que la frise et le bloc « Jalons » ; phase atteinte d'un dossier archivé : lignesArchive ;
//   · dernier échange : derniersContacts (crmV2Vue.mjs), la date de la colonne « Dernier échange » de la Synthèse ;
//   · motif et date de clôture : lignesArchive / categorieMotif (clotureDossier.mjs) ; décalage : etatDecalage.
//
// UNE IMPOSSIBILITÉ RESTE VISIBLE : une donnée absente vaut `null` avec le texte « non renseigné » (jamais 0 €,
// jamais une valeur inventée) ; une lecture impossible est dite « lecture impossible », pas « non renseigné ».

import { friseCartes, joursDeRetard } from "./friseCartes.mjs";
import { besoinClient, lignesAvancement } from "./avancementVue.mjs";
import { capaciteEmprunt, filtrerActivite } from "./ficheOffres.mjs";
import { vueJalons } from "./jalonsCoches.mjs";
import { PHASES_CRM } from "./phasesCrm.mjs";
import { derniersContacts } from "./crmV2Vue.mjs";
import { lignesArchive, estArchive } from "./clotureDossier.mjs";
import { etatDecalage } from "./decalageDossier.mjs";
import { STATUTS_DOSSIER, STATUTS_DOSSIER_NON_CLOS } from "../dossiers/parcours.mjs";
import { pilotageDossier, etapeAAgir } from "../dossiers/pilotage.mjs";
import { offreDe, patchLettre } from "../dossiers/offres.mjs";
import { gestesDisponibles, preparerGeste } from "../dossiers/transitions.mjs";
import { gestesTache, STATUTS_TACHE_OUVERTE } from "./tacheEtat.mjs";
import { STATUTS_BANQUE, STATUTS_DOSSIER as STATUTS_DOSSIER_BANCAIRE, STATUTS_RETENABLES, erreursBanque, ligneBanqueAEcrire } from "../dossiers/calculFinancement.mjs";
import { valeurDe } from "../dossiers/questionnaireDossier.mjs";

export const NON_RENSEIGNE = "non renseigné";
export const LECTURE_IMPOSSIBLE = "lecture impossible";
export const AUCUNE_MISSION = "aucune mission en cours";
export const AUCUN_ECHANGE = "aucun échange noté";
export const LONGUEUR_RESUME = 80;
/** Source de l'apport de l'en-tête (décision du 18/12/2026) : la fiche client, jamais le questionnaire de la mission. */
export const SOURCE_APPORT = "fiche client";

// Les 6 chiffres de l'en-tête, dans l'ordre de la maquette B.
export const CHIFFRES_EN_TETE = Object.freeze([
  Object.freeze({ cle: "budget", libelle: "Budget" }),
  Object.freeze({ cle: "apport", libelle: "Apport" }),
  Object.freeze({ cle: "capacite", libelle: "Capacité d'emprunt" }),
  Object.freeze({ cle: "conseiller", libelle: "Conseiller" }),
  Object.freeze({ cle: "qui_agit", libelle: "Qui agit" }),
  Object.freeze({ cle: "prochaine_action", libelle: "Prochaine action" }),
]);

const texte = (v) => String(v ?? "").trim();
const liste = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
const jour = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

/** Montant en euros, espaces fines simples (« 210 000 € ») ; null si absent. */
export function euros(n) {
  if (!Number.isFinite(n)) return null;
  return `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;
}

const renseigne = (cle, valeur, texteValeur, source) => ({ ...CHIFFRES_EN_TETE.find((c) => c.cle === cle), valeur, texte: texteValeur, renseigne: true, source });
const absent = (cle, raison, source) => ({ ...CHIFFRES_EN_TETE.find((c) => c.cle === cle), valeur: null, texte: raison, renseigne: false, source });

/** Lecture { erreurs, parDossier } (sourcesPhases.mjs) normalisée ; null = pas encore lue. */
function phasesNormalisees(phases) {
  if (!phases) return null;
  const parDossier = phases.parDossier instanceof Map ? phases.parDossier : new Map(Object.entries(phases.parDossier ?? {}));
  return { erreurs: liste(phases.erreurs), parDossier };
}

/**
 * Carte de la frise pour UN dossier : friseCartes appelée sur sa seule ligne (même calcul, même résultat).
 * null si le dossier n'est pas en cours (clos / abandonné : pas de carte, comme dans la frise).
 */
export function carteDuDossier({ ligne = null, client = null, phases = null } = {}, aujourdhui) {
  if (!ligne?.enCours) return null;
  const f = friseCartes({ lignes: [ligne], clients: client ? [client] : [], aujourdhui, phases: phasesNormalisees(phases) });
  return f.cartes[0] ?? null;
}

/**
 * En-tête chiffré de la fiche (maquette B) : nom, référence et les 6 chiffres.
 * @param donnees {
 *   client        ligne invest_clients (nom, prénom, budget, strategie_data, telephone, email),
 *   ligne         ligne de lignesAvancement du dossier mis en avant (en cours), ou null si aucune mission en cours,
 *   structuration ligne invest_structuration_patrimoniale (ou null) : capacité d'emprunt,
 *   phases        { erreurs, parDossier } (sourcesPhases.mjs) — facultatif ici (seule la phase en dépend),
 *   illisible     true si les missions / étapes n'ont pas pu être lues
 * }
 * @returns {{ nom, reference, chiffres: object[], prochaineAction: object, decalage: object|null, carte: object|null }}
 *   Chaque chiffre : { cle, libelle, valeur, texte, renseigne, source }. Une valeur absente : valeur null,
 *   texte « non renseigné » (ou « lecture impossible », « aucune mission en cours ») — jamais 0.
 */
export function enTeteFiche(donnees = {}, aujourdhui) {
  const { client = null, ligne = null, structuration = null, phases = null, illisible = false } = donnees;
  const besoin = besoinClient(client ?? {});
  // Capacité d'emprunt (tâche 7) : le champ structuré du Profil (strategie_data.capacite_emprunt), sinon le texte libre
  // de l'étude patrimoniale affiché tel quel — même lecture que l'onglet Profil (capaciteEmprunt, ficheOffres.mjs).
  const capacite = capaciteEmprunt(client, structuration?.donnees ?? null);
  const carte = illisible ? null : carteDuDossier({ ligne, client, phases }, aujourdhui);
  const sansMission = illisible ? LECTURE_IMPOSSIBLE : AUCUNE_MISSION;

  const chiffres = [
    besoin.budget !== null ? renseigne("budget", besoin.budget, euros(besoin.budget), "fiche client")
      : absent("budget", NON_RENSEIGNE, "fiche client"),
    besoin.apport !== null ? renseigne("apport", besoin.apport, euros(besoin.apport), SOURCE_APPORT)
      : absent("apport", NON_RENSEIGNE, SOURCE_APPORT),
    capacite.texte ? renseigne("capacite", capacite.valeur, capacite.texte, capacite.source)
      : absent("capacite", NON_RENSEIGNE, capacite.source),
    carte ? (carte.conseiller ? renseigne("conseiller", carte.conseiller, carte.conseiller, "mission") : absent("conseiller", NON_RENSEIGNE, "mission"))
      : (client && texte(client.conseiller) && !illisible ? renseigne("conseiller", texte(client.conseiller), texte(client.conseiller), "fiche client")
        : absent("conseiller", illisible ? LECTURE_IMPOSSIBLE : NON_RENSEIGNE, "fiche client")),
    carte ? (carte.quiDoitAgir && carte.quiDoitAgir !== "non renseigné" && carte.quiDoitAgir !== "non renseignée"
      ? renseigne("qui_agit", carte.quiDoitAgir, carte.quiDoitAgir, "étape en cours")
      : absent("qui_agit", carte.etapeCle || ligne?.etapeActuelle ? NON_RENSEIGNE : "aucune étape en cours", "étape en cours"))
      : absent("qui_agit", sansMission, "étape en cours"),
  ];

  // Prochaine action : celle de la carte (lignesAvancement → missionPilotee), retard = joursDeRetard de la frise.
  let prochaineAction;
  if (!carte) {
    prochaineAction = { etat: illisible ? "illisible" : "sans_mission", action: null, echeance: null, enRetard: false, retardJours: null, texte: sansMission };
  } else if (!carte.action) {
    prochaineAction = { etat: "aucune", action: null, echeance: carte.echeance, enRetard: false, retardJours: null, texte: "Aucune prochaine action — à écrire" };
  } else {
    const enRetard = !!ligne?.signaux?.enRetard;
    const retardJours = joursDeRetard(ligne, aujourdhui);
    const ech = jour(ligne?.echeance);
    prochaineAction = {
      etat: "ok", action: carte.action, echeance: carte.echeance, echeanceIso: ech, enRetard, retardJours,
      texte: carte.action,
      detail: ech ? `${dateFr(ech).slice(0, 5)}${enRetard ? ` · retard ${retardJours ?? "?"} j` : ""}` : "sans date",
    };
  }
  chiffres.push(prochaineAction.etat === "ok"
    ? { ...renseigne("prochaine_action", prochaineAction.action, prochaineAction.texte, "étape en cours"), enRetard: prochaineAction.enRetard, retardJours: prochaineAction.retardJours, detail: prochaineAction.detail }
    : absent("prochaine_action", prochaineAction.texte, "étape en cours"));

  const nom = [texte(client?.nom).toUpperCase(), texte(client?.prenom)].filter(Boolean).join(" ") || "Client sans nom";
  return {
    nom,
    reference: ligne?.reference ?? null,
    chiffres,
    prochaineAction,
    decalage: carte?.decalage ?? null,
    carte,
  };
}

/**
 * Chemin des 4 phases en chevrons + jalons de la phase + bouton « Cocher « <jalon> » ».
 * @param donnees { dossier (ligne invest_dossiers), phases { erreurs, parDossier }, aujourdhui facultatif }
 * @returns {{
 *   etat: "ok" | "hors_frise" | "indeterminee" | "illisible" | "chargement" | "archive",
 *   phases: [{ cle, numero, libelle, etat: "fait" | "en_cours" | "a_venir" | "inconnu", jauge: "2/4"|null }],
 *   phase, enCours, jalons: [...], bouton: { libelle, jalon } | null, boutonAbsent: string|null, raison
 * }}
 * Bouton « Cocher » ABSENT (choix documenté) quand : la phase n'est pas lisible ou pas déterminée, le dossier est hors
 * frise (mission non signée), décalé (statut suspendu : rien ne se coche tant qu'il n'est pas repris), clos ou
 * abandonné (consultation seule), tous les jalons de la phase sont atteints, ou le jalon en cours est déjà prouvé
 * par les données (jalonCochable faux : il garde sa source, comme dans le bloc « Jalons »).
 */
export function cheminFiche(donnees = {}) {
  const { dossier = null, aujourdhui = null } = donnees;
  const ph = phasesNormalisees(donnees.phases);
  const inconnues = (etat = "inconnu") => PHASES_CRM.map((p) => ({ cle: p.cle, numero: p.numero, libelle: p.libelle, etat, jauge: null }));
  const vide = (etat, raison, boutonAbsent) => ({ etat, phases: inconnues(), phase: null, enCours: null, jalons: [], bouton: null, boutonAbsent, raison });

  if (!dossier?.id) return vide("illisible", "dossier inconnu", "dossier inconnu");
  if (ph && ph.erreurs.length) return vide("illisible", `données des jalons illisibles (${ph.erreurs.join(" · ")})`, "phase non lisible");
  const lu = ph?.parDossier.get(dossier.id);
  if (!ph || !lu?.donnees) return vide("chargement", "lecture des jalons…", "phase pas encore lue");

  // Dossier archivé : phase atteinte figée, par la même fonction que la vue « Archives ».
  if (estArchive(dossier)) {
    const a = lignesArchive({ dossiers: [dossier], parDossier: new Map([[dossier.id, lu]]) })[0];
    const idx = a?.phase?.etat === "ok" ? PHASES_CRM.findIndex((p) => p.cle === a.phase.cle) : -1;
    return {
      etat: "archive",
      phases: PHASES_CRM.map((p, i) => ({ cle: p.cle, numero: p.numero, libelle: p.libelle,
        etat: idx < 0 ? "inconnu" : i < idx ? "fait" : i === idx ? "en_cours" : "a_venir",
        jauge: i === idx ? `${a.phase.atteints}/${a.phase.total}` : null })),
      phase: idx < 0 ? null : { cle: a.phase.cle, libelle: a.phase.libelle, atteints: a.phase.atteints, total: a.phase.total },
      enCours: null, jalons: [], bouton: null, boutonAbsent: "dossier clos ou abandonné : consultation seule",
      raison: a ? `${a.statutLibelle} — phase atteinte : ${a.phase.libelle}` : "dossier archivé",
    };
  }

  const v = vueJalons(lu.donnees, lu.lignes || []);
  if (v.horsFrise) return { ...vide("hors_frise", `${v.horsFrise.libelle} (${v.raison})`, "dossier hors frise"), phases: inconnues("a_venir") };
  if (v.indeterminee || !v.phase) return vide("indeterminee", v.raison, "phase indéterminée");

  const idx = PHASES_CRM.findIndex((p) => p.cle === v.phase.cle);
  const courante = v.phases.find((p) => p.cle === v.phase.cle);
  const enCours = v.enCours;
  const jalons = courante.jalons.map((j) => ({
    cle: j.cle, libelle: j.libelle, etat: j.etat, etatLibelle: j.etatLibelle, date: j.date, source: j.source,
    enCours: enCours?.cle === j.cle, cochable: j.cochable,
  }));
  const decale = etatDecalage(dossier, aujourdhui).decale;
  // Argument de preparerJalon, construit EXACTEMENT comme le bloc « Jalons » de la fiche dossier (JalonsDossier.jsx) :
  // tous les jalons lus par vueJalons, par clé, et les lignes cochées à la main. Le geste d'écriture est le même
  // (enregistrerJalon, jalonsEcriture.js → preparerJalon).
  const cochage = { id: dossier.id, statut: dossier.statut, jalons: Object.fromEntries(v.phases.flatMap((p) => p.jalons).map((j) => [j.cle, j])), lignes: lu.lignes || [] };
  const jalonEnCours = enCours ? jalons.find((j) => j.cle === enCours.cle) : null;
  let boutonAbsent = null;
  if (decale) boutonAbsent = "dossier décalé : à reprendre avant de cocher un jalon";
  else if (!jalonEnCours) boutonAbsent = "tous les jalons de la phase sont atteints";
  else if (!jalonEnCours.cochable) boutonAbsent = `« ${jalonEnCours.libelle} » est déjà prouvé par les données`;
  return {
    etat: "ok",
    phases: PHASES_CRM.map((p, i) => ({ cle: p.cle, numero: p.numero, libelle: p.libelle,
      etat: i < idx ? "fait" : i === idx ? "en_cours" : "a_venir",
      jauge: i === idx ? `${v.jauge.atteints}/${v.jauge.total}` : null })),
    phase: { ...v.phase, atteints: v.jauge.atteints, total: v.jauge.total, points: v.points },
    enCours: enCours ? { cle: enCours.cle, libelle: enCours.libelle, etat: enCours.etat } : null,
    jalons,
    bouton: boutonAbsent ? null : { libelle: `Cocher « ${jalonEnCours.libelle} »`, jalon: jalonEnCours.cle },
    boutonAbsent,
    cochage: boutonAbsent ? null : cochage,
    raison: v.raison,
  };
}

const LIBELLES_ECHANGE = Object.freeze({ appel: "Appel", "rendez-vous": "Rendez-vous", relance: "Relance" });

/** Résumé court : première ligne, coupée à LONGUEUR_RESUME caractères (« … »). */
export function resumeCourt(contenu, max = LONGUEUR_RESUME) {
  const l = texte(contenu).split("\n").map((x) => x.trim()).find(Boolean) ?? "";
  return l.length > max ? `${l.slice(0, max - 1).trimEnd()}…` : l;
}

/**
 * Dernier échange avec le client : même date que la colonne « Dernier échange » de la Synthèse (derniersContacts :
 * appels, rendez-vous, relances notés), avec son type et un résumé court.
 * @param notes   lignes invest_notes du client, ou null si la lecture a échoué
 * @returns {{ etat: "ok" | "aucun" | "illisible", date, type, resume, texte }}
 */
export function dernierEchange(notes, clientId = null) {
  if (notes === null || notes === undefined) return { etat: "illisible", date: null, type: null, resume: null, texte: `Dernier échange : ${LECTURE_IMPOSSIBLE}` };
  const siennes = liste(notes).filter((n) => !clientId || n.client_id === clientId);
  const id = clientId ?? siennes[0]?.client_id ?? null;
  const date = id ? derniersContacts(siennes).get(id) ?? null : null;
  if (!date) return { etat: "aucun", date: null, type: null, resume: null, texte: AUCUN_ECHANGE };
  const n = siennes
    .filter((x) => LIBELLES_ECHANGE[x.type] && jour(String(x.date || x.created_at || "")) === date)
    .sort((a, b) => String(b.date || b.created_at || "").localeCompare(String(a.date || a.created_at || "")))[0];
  const type = LIBELLES_ECHANGE[n.type];
  const resume = resumeCourt(n.contenu) || null;
  return { etat: "ok", date, type, resume, auteur: texte(n.auteur) || null,
    texte: `${type.toLowerCase()} ${dateFr(date).slice(0, 5)}${resume ? `, « ${resume} »` : ""}` };
}

/**
 * Missions du client, empilées : en cours d'abord (la plus récente en haut, dépliées), puis les archivées (clôture la
 * plus récente d'abord, date inconnue en dernier), repliées, avec leur motif (categorieMotif via lignesArchive).
 * @param dossiers lignes invest_dossiers du client ; @param aujourdhui pour l'état de décalage (facultatif)
 */
export function missionsEmpilees(dossiers = [], aujourdhui = null) {
  const tous = liste(dossiers).filter((d) => d.id);
  const dateMission = (d) => jour(d.date_ouverture) ?? jour(d.created_at) ?? null;
  const enCours = tous.filter((d) => STATUTS_DOSSIER_NON_CLOS.includes(d.statut))
    .sort((a, b) => String(dateMission(b) ?? "").localeCompare(String(dateMission(a) ?? "")) || String(b.reference ?? "").localeCompare(String(a.reference ?? "")))
    .map((d) => ({
      dossierId: d.id, reference: d.reference || "sans référence", libelle: d.libelle || null,
      statut: d.statut, statutLibelle: STATUTS_DOSSIER[d.statut] ?? d.statut, enCours: true, depliee: true,
      date: dateMission(d), decalage: etatDecalage(d, aujourdhui),
      motif: null, motifCategorie: null, dateCloture: null, dateClotureLibelle: null,
    }));
  // Archivées : lignesArchive donne déjà l'ordre (clôture la plus récente d'abord), le motif et sa catégorie.
  const archives = lignesArchive({ dossiers: tous }).map((a) => ({
    dossierId: a.dossierId, reference: a.reference, libelle: a.libelle,
    statut: a.statut, statutLibelle: a.statutLibelle, enCours: false, depliee: false,
    date: a.dateCloture, decalage: null,
    motif: a.motif, motifCategorie: a.motifCategorieLibelle, dateCloture: a.dateCloture, dateClotureLibelle: a.dateClotureLibelle,
  }));
  // Statut inconnu (ni en cours ni archivé) : gardé en fin de pile, jamais perdu.
  const autres = tous.filter((d) => !STATUTS_DOSSIER_NON_CLOS.includes(d.statut) && !estArchive(d)).map((d) => ({
    dossierId: d.id, reference: d.reference || "sans référence", libelle: d.libelle || null,
    statut: d.statut ?? null, statutLibelle: `statut ${NON_RENSEIGNE}`, enCours: false, depliee: false,
    date: dateMission(d), decalage: null, motif: null, motifCategorie: null, dateCloture: null, dateClotureLibelle: null,
  }));
  return [...enCours, ...archives, ...autres];
}

/**
 * Mission montrée dans l'en-tête et le chemin (tâche 2) : la mission mise en avant (clic sur une carte du CRM, action
 * d'une notification) si elle est en cours ; sinon la première des missions empilées (en cours la plus récente ; à
 * défaut la dernière archivée, consultée en lecture seule). null si le client n'a aucune mission.
 * @returns {{ dossier: object|null, enCours: boolean, autresEnCours: number, enCoursIds: string[] }}
 */
export function dossierDeLaFiche({ dossiers = [], enAvant = null } = {}, aujourdhui = null) {
  const tous = liste(dossiers).filter((d) => d.id);
  const pile = missionsEmpilees(tous, aujourdhui);
  const enCoursIds = pile.filter((m) => m.enCours).map((m) => m.dossierId);
  const choisi = (enAvant && enCoursIds.includes(enAvant) ? enAvant : null) ?? pile[0]?.dossierId ?? null;
  const dossier = tous.find((d) => d.id === choisi) ?? null;
  const enCours = !!dossier && enCoursIds.includes(dossier.id);
  return { dossier, enCours, enCoursIds, autresEnCours: Math.max(0, enCoursIds.length - (enCours ? 1 : 0)) };
}

/**
 * Ligne d'avancement d'UN dossier, par lignesAvancement (la fonction qui nourrit l'Avancement, la Synthèse et la frise) :
 * la fiche ne calcule rien d'autre. null si le dossier n'est pas fourni ou pas en cours.
 */
export function ligneDuDossier({ dossier = null, client = null, etapes = [], taches = [], utilisateurs = [] } = {}, aujourdhui) {
  if (!dossier?.id) return null;
  const l = lignesAvancement({ dossiers: [dossier], clients: client ? [client] : [], etapes, taches, utilisateurs, aujourdhui })[0] ?? null;
  return l?.enCours ? l : null;
}

/** Libellé « + N autre(s) mission(s) en cours » ; null s'il n'y en a pas. */
export function autresMissionsTexte(n) {
  return n > 0 ? `+ ${n} autre${n > 1 ? "s" : ""} mission${n > 1 ? "s" : ""} en cours` : null;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Onglet « Dossier » (projet fiche-client-salesforce, tâche 3) : missions empilées, blocs « Informations de la mission »,
// « Financement » (à partir de la phase Achat) et « Tâches de l'étape ». Toujours aucun recalcul :
//   · étape où agir, prochaine action, échéance : pilotageDossier → etapeAAgir (l'étape dont actionDuJour tire la
//     prochaine action de la carte de la frise) ; modification : preparerGeste (transitions.mjs), le geste d'étape de
//     la mission ; lettre de mission : patchLettre (offres.mjs), le geste de la fiche mission ;
//   · compromis, dossier bancaire, offre de prêt : les JALONS lus par vueJalons — mêmes états, dates et sources que le
//     chemin des 4 phases et la frise ;
//   · financement : les lignes invest_dossier_financements / invest_dossier_banques lues par le chargement des phases
//     (sourcesPhases.mjs) — les MÊMES lignes qui cochent « Dossier bancaire » et « Offre de prêt ». Le bloc ne coche
//     rien lui-même : un dossier « prêt » / « transmis » ou une banque en « offre reçue » est relu, et phasesCrm coche
//     le jalon ;
//   · courtier : colonne invest_dossier_financements.courtier (réponse de Matthieu du 18/12/2026 : « ajoute le champ
//     courtier ») ; vide : le courtier déclaré dans le questionnaire de la mission est montré en SUGGESTION, jamais
//     recopié.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Le Financement s'affiche à partir de cette phase du chemin. */
export const PHASE_FINANCEMENT = "achat";
export const SOURCE_COURTIER = "financement de la mission";
export const SOURCE_COURTIER_QUESTIONNAIRE = "questionnaire de la mission (déclaration du client)";
const RANG_ACHAT = PHASES_CRM.findIndex((p) => p.cle === PHASE_FINANCEMENT);

const nombreOuNull = (v) => { if (v == null || v === "") return null; const n = Number(String(v).replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const pourcent = (n) => (n === null ? null : `${String(Math.round(n * 100) / 100).replace(".", ",")} %`);
const vide = (v) => v === null || v === undefined || v === "";
const champ = (cle, libelle, valeur, { source = null, modifiable = null, attention = false, texteAbsent = NON_RENSEIGNE } = {}) => ({
  cle, libelle, valeur: vide(valeur) ? null : valeur, texte: vide(valeur) ? texteAbsent : String(valeur), renseigne: !vide(valeur), source, modifiable, attention,
});

/** Jalon lu par vueJalons (toutes phases), ou null si la phase n'est pas lisible. */
function jalonLu(dossier, phases, cle) {
  const ph = phasesNormalisees(phases);
  const lu = ph?.parDossier.get(dossier?.id);
  if (!lu?.donnees || ph.erreurs.length) return null;
  const v = vueJalons(lu.donnees, lu.lignes || []);
  return v.phases.flatMap((p) => p.jalons).find((j) => j.cle === cle) ?? null;
}

function texteJalon(j) {
  if (!j) return { etat: "inconnu", texte: LECTURE_IMPOSSIBLE, date: null, source: null, fait: false };
  const fait = j.etat === "fait";
  return { etat: j.etat, texte: fait ? (j.date ? `atteint le ${dateFr(j.date)}` : "atteint (date non renseignée)") : String(j.etatLibelle || NON_RENSEIGNE).toLowerCase(),
    date: j.date ?? null, source: j.source ?? null, fait };
}

/**
 * Informations de la mission (bloc repliable, modifiable sur place).
 * @param donnees { dossier, etapes, taches, utilisateurs, phases }
 * @returns {{ champs, etape, modifiable, raison }} — chaque champ : { cle, libelle, valeur, texte, renseigne, source,
 *   modifiable: null | { type: "texte"|"date", cible: "dossier"|"lettre"|"etape", … } } ; null = lecture seule.
 */
export function informationsMission({ dossier = null, etapes = [], taches = [], utilisateurs = [], phases = null } = {}, aujourdhui) {
  if (!dossier?.id) return { champs: [], etape: null, modifiable: false, raison: "mission inconnue" };
  const enCours = STATUTS_DOSSIER_NON_CLOS.includes(dossier.statut);
  const p = enCours ? pilotageDossier({ dossier, etapes, taches, utilisateurs, aujourdhui }) : null;
  const aAgir = etapeAAgir(p);
  const ligneEtape = aAgir ? liste(etapes).find((e) => e.id === aAgir.id) ?? null : null;
  const gestes = ligneEtape ? gestesDisponibles(ligneEtape).map((g) => g.cle) : [];
  const offre = offreDe(dossier.type_mission);
  const lettreSignee = dossier.lettre_mission_statut === "signee";
  const compromis = texteJalon(jalonLu(dossier, phases, "compromis_signe"));
  const nomEtape = aAgir?.libelle ?? null;
  const champs = [
    champ("mission", "Mission", [dossier.reference || "sans référence", offre.court || offre.libelle].filter(Boolean).join(" · "), { source: "mission" }),
    champ("projet", "Projet", texte(dossier.libelle) || null, { source: "mission",
      modifiable: enCours ? { type: "texte", cible: "dossier", maxLongueur: 200, valeur: texte(dossier.libelle) } : null }),
    champ("signee_le", "Lettre de mission signée le", lettreSignee && jour(dossier.lettre_mission_signee_le) ? dateFr(jour(dossier.lettre_mission_signee_le)) : null, {
      source: `lettre de mission : ${dossier.lettre_mission_statut ? String(dossier.lettre_mission_statut).replace(/_/g, " ") : NON_RENSEIGNE}`,
      modifiable: enCours ? { type: "date", cible: "lettre", valeur: jour(dossier.lettre_mission_signee_le) ?? "", max: aujourdhui } : null }),
    champ("compromis", "Compromis signé", compromis.fait ? (compromis.date ? dateFr(compromis.date) : "signé (date non renseignée)") : null, {
      source: compromis.source || "onglet Acquisition de la mission", texteAbsent: compromis.etat === "inconnu" ? LECTURE_IMPOSSIBLE : NON_RENSEIGNE }),
    champ("etape", "Étape en cours", nomEtape ? `${nomEtape}${aAgir.statut !== "en_cours" ? ` (${String(aAgir.statutLibelle || "").toLowerCase()})` : ""}` : null,
      { source: "étape de la mission", texteAbsent: enCours ? "aucune étape en cours" : "mission close" }),
    champ("prochaine_action", "Prochaine action", aAgir?.prochaineAction ?? null, { source: nomEtape ? `étape ${nomEtape}` : "aucune étape en cours",
      modifiable: ligneEtape && gestes.includes("prochaine_action") ? { type: "texte", cible: "etape", geste: "prochaine_action", etapeId: ligneEtape.id, maxLongueur: 300, valeur: aAgir?.prochaineAction ?? "" } : null }),
    champ("echeance", "Échéance", aAgir?.echeance ? dateFr(aAgir.echeance) : null, { source: nomEtape ? `étape ${nomEtape}` : "aucune étape en cours",
      attention: !!aAgir?.echeanceDepassee,
      modifiable: ligneEtape && gestes.includes("echeance") ? { type: "date", cible: "etape", geste: "echeance", etapeId: ligneEtape.id, valeur: aAgir?.echeance ?? "" } : null }),
  ];
  return { champs, etape: aAgir ? { id: aAgir.id, cle: aAgir.etape, libelle: aAgir.libelle } : null, modifiable: enCours,
    raison: enCours ? null : "mission close : consultation seule" };
}

/**
 * Prépare une modification sur place d'un champ des Informations de la mission (rien n'est écrit si `erreurs` n'est pas
 * vide ; une valeur vide est refusée : rien n'est effacé). Préparations existantes : patchLettre, preparerGeste.
 * @returns {{ table, id, patch, erreurs }}
 */
export function preparerChampMission({ dossier, etapes = [], champ: c, saisie }, aujourdhui) {
  const non = (m) => ({ table: null, id: null, patch: null, erreurs: [m] });
  const m = c?.modifiable;
  if (!dossier?.id || !m) return non("Ce champ n'est pas modifiable ici.");
  if (!STATUTS_DOSSIER_NON_CLOS.includes(dossier.statut)) return non("Mission close : consultation seule.");
  const v = texte(saisie);
  if (m.cible === "dossier") {
    if (!v) return non("Le projet ne peut pas être vide (rien n'est effacé).");
    if (v.length > (m.maxLongueur ?? 200)) return non(`${m.maxLongueur ?? 200} caractères au plus.`);
    return { table: "invest_dossiers", id: dossier.id, patch: { libelle: v }, erreurs: [] };
  }
  if (m.cible === "lettre") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return non("Indiquez la date de signature (rien n'est effacé).");
    try { return { table: "invest_dossiers", id: dossier.id, patch: patchLettre(dossier, "signee", v, aujourdhui), erreurs: [] }; }
    catch (e) { return non(e.message); }
  }
  if (m.cible === "etape") {
    const ligne = liste(etapes).find((e) => e.id === m.etapeId);
    if (!ligne) return non("Étape introuvable : rechargez la fiche.");
    if (!v) return non(m.geste === "echeance" ? "Indiquez une date (rien n'est effacé)." : "La prochaine action ne peut pas être vide (rien n'est effacé).");
    if (m.maxLongueur && v.length > m.maxLongueur) return non(`${m.maxLongueur} caractères au plus.`);
    const r = preparerGeste(ligne, m.geste, m.geste === "echeance" ? { echeance: v } : { prochaine_action: v, prochaine_action_id: ligne.prochaine_action_id ?? "" }, aujourdhui);
    return r.erreurs.length ? non(r.erreurs.join(" ")) : { table: "invest_dossier_etapes", id: ligne.id, patch: r.patch, erreurs: [] };
  }
  return non("Champ inconnu.");
}

/**
 * Courtier du financement : colonne invest_dossier_financements.courtier. Vide : suggestion lue dans le questionnaire
 * de la mission (« indiqué dans le questionnaire : X »), jamais recopiée ; sinon « non renseigné ».
 */
export function courtierFinancement(financement, dossier) {
  const saisi = texte(financement?.courtier);
  const r = dossier?.questionnaire_data || {};
  const oui = valeurDe(r, "banque__courtier");
  const nom = texte(valeurDe(r, "banque__courtier_nom"));
  const suggestion = oui === "non" ? null : nom || null;
  if (saisi) return { valeur: saisi, texte: saisi, renseigne: true, source: SOURCE_COURTIER, suggestion: null };
  return { valeur: null, texte: NON_RENSEIGNE, renseigne: false, source: SOURCE_COURTIER,
    suggestion: suggestion ? { texte: `indiqué dans le questionnaire : ${suggestion}`, valeur: suggestion, source: SOURCE_COURTIER_QUESTIONNAIRE } : null };
}

/**
 * Bloc « Financement » d'une mission : visible à partir de la phase Achat (phase du chemin, cheminFiche). Avant Achat,
 * il reste visible si des données de financement existent déjà (rien n'est caché ni perdu).
 * @param donnees { dossier (ligne invest_dossiers complète), phases { erreurs, parDossier } }
 */
export function financementMission({ dossier = null, phases = null } = {}) {
  const ph = phasesNormalisees(phases);
  const lu = dossier?.id ? ph?.parDossier.get(dossier.id) : null;
  const lisible = !!lu?.donnees && !(ph?.erreurs.length);
  const chemin = cheminFiche({ dossier, phases });
  const rang = chemin.phase ? PHASES_CRM.findIndex((p) => p.cle === chemin.phase.cle) : -1;
  const financement = lisible ? lu.donnees.financement ?? null : null;
  const banquesLues = lisible ? liste(lu.donnees.banques) : [];
  const aDesDonnees = !!financement || banquesLues.length > 0;
  let visible; let raison;
  if (!ph) { visible = false; raison = "lecture des phases en cours…"; }
  else if (!lisible) { visible = false; raison = ph.erreurs.length ? `financement : ${LECTURE_IMPOSSIBLE} (${ph.erreurs.join(" · ")})` : `financement : ${LECTURE_IMPOSSIBLE}`; }
  else if (rang >= RANG_ACHAT) { visible = true; raison = null; }
  else if (aDesDonnees) { visible = true; raison = `affiché car des données de financement existent déjà (phase : ${chemin.phase?.libelle ?? "non déterminée"})`; }
  else { visible = false; raison = `le financement s'affiche à partir de la phase Achat (phase actuelle : ${chemin.phase?.libelle ?? (chemin.etat === "hors_frise" ? "hors frise" : "non déterminée")})`; }

  const banques = banquesLues.slice().sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""))).map((b) => {
    const accorde = nombreOuNull(b.montant_accorde), demande = nombreOuNull(b.montant_demande), taux = nombreOuNull(b.taux_pct);
    const depuis = jour(b.reponse_le) ?? jour(b.demande_le);
    return {
      id: b.id, banque: texte(b.banque) || "banque sans nom", statut: b.statut, statutLibelle: STATUTS_BANQUE[b.statut] ?? b.statut ?? NON_RENSEIGNE,
      refus: ["refus", "abandon"].includes(b.statut),
      montant: accorde ?? demande, montantTexte: accorde !== null ? `${euros(accorde)} accordés` : demande !== null ? `${euros(demande)} demandés` : NON_RENSEIGNE,
      taux, tauxTexte: taux === null ? NON_RENSEIGNE : pourcent(taux),
      depuis, depuisTexte: depuis ? dateFr(depuis) : NON_RENSEIGNE, validite: jour(b.validite_offre_le), ligne: b,
    };
  });
  const accords = banques.filter((b) => STATUTS_RETENABLES.includes(b.statut));
  const offres = banques.filter((b) => ["offre_recue", "offre_acceptee"].includes(b.statut));
  const dossierBancaire = financement
    ? { statut: financement.dossier_statut, texte: STATUTS_DOSSIER_BANCAIRE[financement.dossier_statut] ?? financement.dossier_statut ?? NON_RENSEIGNE,
      transmisLe: jour(financement.transmis_le), auteur: texte(financement.updated_by) || null, modifieLe: jour(financement.updated_at) }
    : { statut: null, texte: NON_RENSEIGNE, transmisLe: null, auteur: null, modifieLe: null };
  return {
    visible, raison, phase: chemin.phase?.libelle ?? null,
    modifiable: STATUTS_DOSSIER_NON_CLOS.includes(dossier?.statut) && lisible,
    dossierBancaire, banques,
    accordPrincipe: accords.length
      ? { renseigne: true, texte: accords.map((b) => `${b.banque}${b.depuis ? ` le ${dateFr(b.depuis)}` : ""}`).join(" · ") }
      : { renseigne: false, texte: banques.length ? "aucun accord pour l'instant" : NON_RENSEIGNE },
    offrePret: offres.length
      ? { renseigne: true, texte: offres.map((b) => `${b.banque}${b.depuis ? ` le ${dateFr(b.depuis)}` : ""}${b.validite ? `, valable jusqu'au ${dateFr(b.validite)}` : ""}`).join(" · ") }
      : { renseigne: false, texte: banques.length ? "aucune offre pour l'instant" : NON_RENSEIGNE },
    courtier: courtierFinancement(financement, dossier),
    // Jalons cochés par ces données : lus par vueJalons (phasesCrm), jamais recalculés ici.
    jalons: ["dossier_bancaire", "offre_pret"].map((cle) => {
      const j = jalonLu(dossier, phases, cle);
      return { cle, libelle: j?.libelle ?? (cle === "dossier_bancaire" ? "Dossier bancaire" : "Offre de prêt"), ...texteJalon(j) };
    }),
  };
}

/**
 * Prépare l'écriture d'une banque depuis la fiche (ajout ou modification d'UNE ligne) : mêmes contrôles (erreursBanque)
 * et même ligne écrite (ligneBanqueAEcrire) que l'onglet Financement de la mission. Jamais de suppression. Seules les
 * colonnes montrées par la fiche sont envoyées : contact, garantie, conditions… d'une banque existante restent intacts.
 */
export function preparerBanque({ dossier, existante = null, patch = {}, nouvelId = null, maintenant }) {
  if (!dossier?.id || !dossier.client_id) return { ligne: null, erreurs: ["Mission inconnue."] };
  if (!STATUTS_DOSSIER_NON_CLOS.includes(dossier.statut)) return { ligne: null, erreurs: ["Mission close : consultation seule."] };
  const id = existante?.id ?? nouvelId;
  if (!id) return { ligne: null, erreurs: ["Identifiant de la banque manquant."] };
  const b = { statut: "a_consulter", retenue: false, ...(existante || {}), ...patch, id };
  if (!STATUTS_BANQUE[b.statut]) return { ligne: null, erreurs: ["Statut de banque inconnu."] };
  const erreurs = erreursBanque(b);
  if (erreurs.length) return { ligne: null, erreurs };
  const complete = ligneBanqueAEcrire(b, { dossierId: dossier.id, clientId: dossier.client_id, maintenant });
  return { ligne: Object.fromEntries(COLONNES_BANQUE_FICHE.map((k) => [k, complete[k]])), erreurs: [] };
}
export const COLONNES_BANQUE_FICHE = Object.freeze(["id", "dossier_id", "client_id", "banque", "statut", "montant_demande", "montant_accorde", "taux_pct",
  "demande_le", "reponse_le", "validite_offre_le", "retenue", "updated_at"]);

/**
 * Prépare une écriture du financement de la mission (invest_dossier_financements, une ligne par mission) : avancement
 * du dossier bancaire (« transmis » exige une date passée, comme le geste de l'onglet Financement ; les autres statuts
 * retirent la date) ou courtier. Trace : updated_by / updated_at, comme l'onglet Financement.
 * @param saisie { statut?, transmisLe?, courtier? } — seules les clés fournies sont écrites.
 */
export function preparerFinancement({ dossier, saisie = {}, auteur = null, maintenant }, aujourdhui) {
  if (!dossier?.id || !dossier.client_id) return { ligne: null, erreurs: ["Mission inconnue."] };
  if (!STATUTS_DOSSIER_NON_CLOS.includes(dossier.statut)) return { ligne: null, erreurs: ["Mission close : consultation seule."] };
  const ligne = { dossier_id: dossier.id, client_id: dossier.client_id, updated_by: auteur || null, updated_at: maintenant };
  if ("statut" in saisie) {
    if (!STATUTS_DOSSIER_BANCAIRE[saisie.statut]) return { ligne: null, erreurs: ["Avancement du dossier bancaire inconnu."] };
    ligne.dossier_statut = saisie.statut;
    ligne.transmis_le = null;
    if (saisie.statut === "transmis") {
      const d = jour(saisie.transmisLe);
      if (!d) return { ligne: null, erreurs: ["Indiquez la date de transmission aux banques."] };
      if (aujourdhui && d > aujourdhui) return { ligne: null, erreurs: ["La date de transmission ne peut pas être dans le futur."] };
      ligne.transmis_le = d;
    }
  }
  if ("courtier" in saisie) {
    const c = texte(saisie.courtier);
    if (!c) return { ligne: null, erreurs: ["Le courtier ne peut pas être vide (rien n'est effacé)."] };
    if (c.length > 200) return { ligne: null, erreurs: ["200 caractères au plus."] };
    ligne.courtier = c;
  }
  if (!("dossier_statut" in ligne) && !("courtier" in ligne)) return { ligne: null, erreurs: ["Rien à enregistrer."] };
  return { ligne, erreurs: [] };
}

/**
 * Tâches de l'étape où agir (même étape que la prochaine action) : ouvertes d'abord (échéance la plus proche), puis
 * faites, non concernées en dernier. Jamais supprimées : décocher = « rouvrir ».
 */
export function tachesEtape({ dossier = null, etapes = [], taches = [], utilisateurs = [] } = {}, aujourdhui) {
  const info = informationsMission({ dossier, etapes, taches, utilisateurs }, aujourdhui);
  const siennes = liste(taches).filter((t) => t.dossier_id === dossier?.id);
  const ouverte = (t) => STATUTS_TACHE_OUVERTE.includes(t.status);
  if (!info.etape) {
    return { etape: null, taches: [], faites: 0, total: 0, autresOuvertes: siennes.filter(ouverte).length,
      texte: STATUTS_DOSSIER_NON_CLOS.includes(dossier?.statut) ? "aucune étape en cours" : "mission close : consultation seule" };
  }
  const rang = (t) => (ouverte(t) ? 0 : t.status === "fait" ? 1 : 2);
  const lignes = siennes.filter((t) => t.etape === info.etape.cle)
    .sort((a, b) => rang(a) - rang(b) || String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")))
    .map((t) => {
      const g = gestesTache(t).map((x) => x.cle);
      return { id: t.id, titre: texte(t.action_title) || "Tâche sans intitulé", statut: t.status, faite: t.status === "fait", nonConcernee: t.status === "non_concerne",
        echeance: jour(t.due_date), enRetard: ouverte(t) && !!jour(t.due_date) && jour(t.due_date) < aujourdhui,
        geste: g.includes("faite") ? "faite" : g.includes("rouvrir") ? "rouvrir" : null, ligne: t };
    });
  const comptees = lignes.filter((t) => !t.nonConcernee);
  return { etape: info.etape, taches: lignes, faites: comptees.filter((t) => t.faite).length, total: comptees.length,
    autresOuvertes: siennes.filter((t) => t.etape !== info.etape.cle && ouverte(t)).length,
    texte: lignes.length ? null : "aucune tâche pour cette étape" };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Colonne « Activité » et onglet « Historique » (projet fiche-client-salesforce, tâche 4). Toujours aucun recalcul :
//   · saisie d'un échange : la note est écrite comme toutes les notes de la fiche (invest_notes, SaisieNote) ; la
//     prochaine action et sa date passent par preparerChampMission → preparerGeste, le geste d'étape déjà utilisé par
//     les Informations de la mission (onglet Dossier, tâche 3) — même étape (etapeAAgir), même table, mêmes refus ;
//   · échange ou non : seules les notes appel / rendez-vous / relance sont des échanges (LIBELLES_ECHANGE, la règle de
//     dernierEchange et de la Synthèse, confirmée par Matthieu le 18/12/2026) ; une note interne n'en est pas un ;
//   · À venir : les actions déjà calculées par actionsAFaire (ficheOffres.mjs : prochaine action des missions, tâches
//     ouvertes, pièces, vérifications) + les rendez-vous notés à une date future ;
//   · Passé / Historique : historiqueClient (notes + événements des missions) + les jalons atteints lus par vueJalons
//     (mêmes états et dates que le chemin des 4 phases), du plus récent au plus ancien.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Types proposés à la saisie (mêmes valeurs que les notes existantes). `echange` : compte comme « dernier échange ». */
export const TYPES_SAISIE = Object.freeze([
  ["appel", "Appel"], ["rendez-vous", "Rendez-vous"], ["relance", "Relance"], ["commentaire", "Note interne"], ["document", "Document"], ["autre", "Autre"],
].map(([cle, libelle]) => Object.freeze({ cle, libelle, echange: !!LIBELLES_ECHANGE[cle] })));

/** Une note est-elle un échange avec le client ? (appel, rendez-vous, relance — jamais une note interne). */
export const estEchange = (type) => !!LIBELLES_ECHANGE[type];

export const PASSE_NOMBRE = 5;

/**
 * Où la saisie rapide écrit la prochaine action : l'étape où agir de la mission montrée (même champ que les
 * Informations de la mission). @returns {{ possible, raison, etape, action, echeance, champs }}
 */
export function cibleProchaineAction({ dossier = null, etapes = [], taches = [], utilisateurs = [], illisible = false } = {}, aujourdhui) {
  const non = (raison) => ({ possible: false, raison, etape: null, action: null, echeance: null, champs: {} });
  if (illisible) return non(`missions du client : ${LECTURE_IMPOSSIBLE}`);
  if (!dossier?.id) return non(AUCUNE_MISSION);
  const info = informationsMission({ dossier, etapes, taches, utilisateurs }, aujourdhui);
  if (!info.modifiable) return non(info.raison || "mission close : consultation seule");
  const action = info.champs.find((c) => c.cle === "prochaine_action");
  const echeance = info.champs.find((c) => c.cle === "echeance");
  if (!info.etape) return non("aucune étape en cours");
  if (!action?.modifiable && !echeance?.modifiable) return non(`étape ${info.etape.libelle} : prochaine action non modifiable dans son état actuel`);
  return { possible: true, raison: null, etape: info.etape, action: action?.valeur ?? null, echeance: echeance?.modifiable?.valeur || null,
    champs: { prochaine_action: action?.modifiable ? action : null, echeance: echeance?.modifiable ? echeance : null } };
}

/**
 * Saisie d'un échange en une fois : type + compte rendu (note) et/ou prochaine action + date (étape). Rien n'est écrit
 * si `erreurs` n'est pas vide. Une prochaine action laissée vide ne change rien (rien n'est effacé).
 * @returns {{ note: object|null, etape: { table, id, patch }|null, erreurs: string[], echange: boolean }}
 */
export function preparerEchange({ client = null, auteur = "", type = "commentaire", contenu = "", prochaineAction = "", echeance = "",
  dossier = null, etapes = [], taches = [], utilisateurs = [], illisible = false } = {}, aujourdhui) {
  const erreurs = [];
  const t = TYPES_SAISIE.find((x) => x.cle === type);
  const cr = texte(contenu), pa = texte(prochaineAction), ech = texte(echeance);
  if (!client?.id) erreurs.push("Client inconnu.");
  if (!t) erreurs.push("Type d'échange inconnu.");
  if (!cr && !pa && !ech) erreurs.push("Écrivez un compte rendu ou une prochaine action.");
  let etape = null;
  if (pa || ech) {
    const cible = cibleProchaineAction({ dossier, etapes, taches, utilisateurs, illisible }, aujourdhui);
    if (!cible.possible) erreurs.push(`Prochaine action non enregistrable : ${cible.raison}.`);
    else {
      let patch = {}, id = null;
      for (const [cle, saisie] of [["prochaine_action", pa], ["echeance", ech]]) {
        if (!saisie) continue;
        const c = cible.champs[cle];
        if (!c) { erreurs.push(cle === "echeance" ? "La date n'est pas modifiable pour cette étape." : "La prochaine action n'est pas modifiable pour cette étape."); continue; }
        const p = preparerChampMission({ dossier, etapes, champ: c, saisie }, aujourdhui);
        if (p.erreurs.length) erreurs.push(...p.erreurs);
        else { patch = { ...patch, ...p.patch }; id = p.id; }
      }
      if (id && !erreurs.length) etape = { table: "invest_dossier_etapes", id, patch };
    }
  }
  if (erreurs.length) return { note: null, etape: null, erreurs, echange: false };
  const note = cr ? { client_id: client.id, auteur: texte(auteur), type: t.cle, contenu: cr } : null;
  return { note, etape, erreurs: [], echange: !!note && t.echange };
}

/**
 * « À venir » de la colonne Activité : actions de actionsAFaire (déjà triées) + rendez-vous notés à une date future.
 * @returns {{ etat: "ok"|"illisible", actions, total, rendezVous, rendezVousEtat: "ok"|"illisible" }}
 */
export function aVenirFiche({ actions = null, illisible = false, notes = [], notesIllisibles = false } = {}, aujourdhui) {
  const toutes = illisible || !actions ? [] : liste(actions.tout);
  const rendezVous = notesIllisibles ? [] : liste(notes)
    .filter((n) => n.type === "rendez-vous" && jour(String(n.date || "")) && jour(String(n.date)) > aujourdhui)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((n) => ({ id: n.id, date: jour(String(n.date)), texte: resumeCourt(n.contenu) || "Rendez-vous", auteur: texte(n.auteur) || null }));
  return { etat: illisible || !actions ? "illisible" : "ok", actions: toutes, total: toutes.length, rendezVous, rendezVousEtat: notesIllisibles ? "illisible" : "ok" };
}

/**
 * Historique complet du client : historiqueClient (notes + événements des missions) et jalons atteints de chaque
 * mission (vueJalons), du plus récent au plus ancien ; un jalon atteint sans date est rangé en dernier.
 * @returns {{ items, jalonsEtat: "ok"|"chargement"|"illisible"|"aucun" }} — « chargement » : phases pas encore lues.
 */
export function historiqueFiche({ historique = [], dossiers = [], phases = null } = {}) {
  const ph = phasesNormalisees(phases);
  const tous = liste(dossiers).filter((d) => d.id);
  let jalonsEtat = tous.length ? "ok" : "aucun";
  const jalons = [];
  if (tous.length && !ph) jalonsEtat = "chargement";
  else if (tous.length && ph.erreurs.length) jalonsEtat = "illisible";
  else for (const d of tous) {
    const lu = ph.parDossier.get(d.id);
    if (!lu?.donnees) { jalonsEtat = "illisible"; continue; }
    for (const j of vueJalons(lu.donnees, lu.lignes || []).phases.flatMap((p) => p.jalons)) {
      if (j.etat !== "fait") continue;
      jalons.push({ id: `j-${d.id}-${j.cle}`, genre: "mission", typeEvenement: "jalon_atteint", quand: jour(j.date) ?? null, type: "Jalon",
        texte: `${j.libelle} atteint${j.date ? "" : " (date non renseignée)"}${j.source ? ` — ${j.source}` : ""}`, auteur: null, mission: d.reference || "sans référence", ordre: 0 });
    }
  }
  const items = [...liste(historique), ...jalons]
    .sort((a, b) => String(b.quand || "").localeCompare(String(a.quand || "")) || (b.ordre || 0) - (a.ordre || 0));
  return { items, jalonsEtat };
}

/** « Passé » : les derniers événements (hors événements techniques), PASSE_NOMBRE au plus. */
export function passeFiche(items = [], nombre = PASSE_NOMBRE) {
  const visibles = filtrerActivite(liste(items), { filtre: "tout", technique: false });
  return { items: visibles.slice(0, nombre), total: visibles.length, reste: Math.max(0, visibles.length - nombre) };
}
