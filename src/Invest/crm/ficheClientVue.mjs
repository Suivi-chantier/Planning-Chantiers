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
//   · capacité d'emprunt : capaciteBancaire (ficheOffres.mjs), source de la carte de mission actuelle ;
//   · phase, jauge, jalon en cours, jalon cochable : vueJalons (jalonsCoches.mjs → jaugePhase / phaseDuDossier),
//     même lecture que la frise et le bloc « Jalons » ; phase atteinte d'un dossier archivé : lignesArchive ;
//   · dernier échange : derniersContacts (crmV2Vue.mjs), la date de la colonne « Dernier échange » de la Synthèse ;
//   · motif et date de clôture : lignesArchive / categorieMotif (clotureDossier.mjs) ; décalage : etatDecalage.
//
// UNE IMPOSSIBILITÉ RESTE VISIBLE : une donnée absente vaut `null` avec le texte « non renseigné » (jamais 0 €,
// jamais une valeur inventée) ; une lecture impossible est dite « lecture impossible », pas « non renseigné ».

import { friseCartes, joursDeRetard } from "./friseCartes.mjs";
import { besoinClient, lignesAvancement } from "./avancementVue.mjs";
import { capaciteBancaire } from "./ficheOffres.mjs";
import { vueJalons } from "./jalonsCoches.mjs";
import { PHASES_CRM } from "./phasesCrm.mjs";
import { derniersContacts } from "./crmV2Vue.mjs";
import { lignesArchive, estArchive } from "./clotureDossier.mjs";
import { etatDecalage } from "./decalageDossier.mjs";
import { STATUTS_DOSSIER, STATUTS_DOSSIER_NON_CLOS } from "../dossiers/parcours.mjs";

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
  const capacite = capaciteBancaire(structuration?.donnees ?? null);
  const carte = illisible ? null : carteDuDossier({ ligne, client, phases }, aujourdhui);
  const sansMission = illisible ? LECTURE_IMPOSSIBLE : AUCUNE_MISSION;

  const chiffres = [
    besoin.budget !== null ? renseigne("budget", besoin.budget, euros(besoin.budget), "fiche client")
      : absent("budget", NON_RENSEIGNE, "fiche client"),
    besoin.apport !== null ? renseigne("apport", besoin.apport, euros(besoin.apport), SOURCE_APPORT)
      : absent("apport", NON_RENSEIGNE, SOURCE_APPORT),
    capacite ? renseigne("capacite", capacite, capacite, "étude patrimoniale (capacité bancaire / refinancement)")
      : absent("capacite", NON_RENSEIGNE, "étude patrimoniale (capacité bancaire / refinancement)"),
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
