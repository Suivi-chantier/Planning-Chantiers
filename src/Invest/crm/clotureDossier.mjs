// src/Invest/crm/clotureDossier.mjs — « Clôturer le dossier » / « Rouvrir le dossier » et vue « Archives » du CRM
// Clients (projet crm-frise-4-phases, tâche 4).
//
// Décisions de Matthieu (17/12/2026) : la phase 4 Suivi se termine par une clôture MANUELLE avec motif ; les dossiers
// clôturés, perdus ou abandonnés vont dans une archive séparée (pas dans la frise), consultables avec leur motif et
// leurs documents (dont l'acte).
//
// Module PUR : aucun accès Supabase, aucune horloge (date du jour en paramètre). Façade front : ./clotureDossier.js.
//
// Données : statuts EXISTANTS de invest_dossiers (STATUTS_DOSSIER : clos, abandonne) et colonnes existantes
// date_cloture, motif_cloture. Aucune migration. Règles de la base relues le 17/12/2026 :
//   - contrainte invest_dossiers_motif_cloture : clos / abandonne exigent un motif non vide ;
//   - contrainte invest_dossiers_dates : date_cloture >= date_ouverture ;
//   - déclencheur invest_dossiers_avant_ecriture : pose date_cloture (jour courant) si elle est vide au passage à
//     clos / abandonne, la VIDE au retour vers un statut en cours (le motif reste sur la ligne) ;
//   - déclencheur invest_dossiers_journal : « Statut du dossier : Actif → Abandonné (motif) » dans le journal, avec le
//     statut d'avant (c'est là que la réouverture le retrouve).
// Rien n'est supprimé : étapes, tâches, documents, jalons restent ; la réouverture garde le dernier motif de clôture.

import { STATUTS_DOSSIER, STATUTS_DOSSIER_NON_CLOS } from "../dossiers/parcours.mjs";
import { acteSigneVue } from "../dossiers/signatureNotaire.mjs";
import { jaugePhase } from "./phasesCrm.mjs";

export const LIBELLE_GESTE_CLOTURER = "Clôturer le dossier";
export const LIBELLE_GESTE_ROUVRIR = "Rouvrir le dossier";
/** Statuts archivés : seuls ceux-là sont dans l'archive, jamais dans la frise. */
export const STATUTS_ARCHIVES = Object.freeze(["clos", "abandonne"]);
/** Statuts d'où l'on clôture : tout dossier en cours, décalé (suspendu) compris. */
export const STATUTS_CLOTURABLES = STATUTS_DOSSIER_NON_CLOS;
export const LONGUEUR_MAX_MOTIF_CLOTURE = 500;

/** Motifs proposés ; le statut écrit dépend du motif (seul « Projet terminé » donne « clos »). */
export const MOTIFS_CLOTURE = Object.freeze([
  Object.freeze({ cle: "termine", libelle: "Projet terminé (bien loué / revendu)", statut: "clos" }),
  Object.freeze({ cle: "client_renonce", libelle: "Client renonce", statut: "abandonne" }),
  Object.freeze({ cle: "projet_abandonne", libelle: "Projet abandonné", statut: "abandonne" }),
  Object.freeze({ cle: "autre", libelle: "Autre", statut: "abandonne" }),
]);
/** Motif d'une clôture faite avant ce geste (reprise, recette, mission Offre 2 transmise…) : texte libre, gardé tel quel. */
export const MOTIF_ANTERIEUR = Object.freeze({ cle: "anterieur", libelle: "Clôture antérieure (motif libre)" });

const texte = (v) => String(v ?? "").trim();
const estDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(texte(v)) && !Number.isNaN(Date.parse(`${texte(v)}T12:00:00Z`));
const jour = (v) => (texte(v) ? texte(v).slice(0, 10) : "");
export const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const liste = (v) => (Array.isArray(v) ? v : []);

export const estArchive = (dossier) => STATUTS_ARCHIVES.includes(dossier?.statut);

/**
 * Motif complet à enregistrer dans motif_cloture. `motif` = clé de MOTIFS_CLOTURE, ou { cle, precision }.
 * « Autre » exige une précision (« Autre : … ») ; sinon la précision s'ajoute après un tiret.
 */
export function texteMotifCloture(motif) {
  const cle = texte(typeof motif === "object" && motif ? motif.cle : motif);
  const precision = texte(typeof motif === "object" && motif ? motif.precision : "");
  const m = MOTIFS_CLOTURE.find((x) => x.cle === cle);
  if (!m) return { texte: "", statut: null, erreurs: ["Choisissez le motif de la clôture (obligatoire)."] };
  if (m.cle === "autre" && !precision) return { texte: "", statut: null, erreurs: ["Précisez le motif (obligatoire pour « Autre »)."] };
  const t = m.cle === "autre" ? `Autre : ${precision}` : (precision ? `${m.libelle} — ${precision}` : m.libelle);
  if (t.length > LONGUEUR_MAX_MOTIF_CLOTURE) return { texte: "", statut: null, erreurs: [`Motif trop long (${LONGUEUR_MAX_MOTIF_CLOTURE} caractères au plus).`] };
  return { texte: t, statut: m.statut, erreurs: [] };
}

/** Catégorie d'un motif enregistré (filtre de l'archive) : retrouvée par le début du texte, sinon « clôture antérieure ». */
export function categorieMotif(motifTexte) {
  const t = texte(motifTexte);
  if (!t) return MOTIF_ANTERIEUR;
  const m = MOTIFS_CLOTURE.find((x) => (x.cle === "autre" ? t.startsWith("Autre : ") : (t === x.libelle || t.startsWith(`${x.libelle} — `))));
  return m ? { cle: m.cle, libelle: m.libelle } : MOTIF_ANTERIEUR;
}

/**
 * Prépare la clôture d'un dossier.
 * @param {object} dossier     ligne invest_dossiers (id, statut, date_ouverture)
 * @param {string|object} motif clé de MOTIFS_CLOTURE ou { cle, precision }
 * @param {string} aujourdhui  AAAA-MM-JJ : date de clôture écrite
 * @returns {{ erreurs: string[], patch: object|null, recap: object|null }}
 *   patch = { statut, motif_cloture, date_cloture } : une seule écriture, rien d'autre n'est touché ni supprimé.
 */
export function preparerCloture(dossier, motif, aujourdhui) {
  const erreurs = [];
  if (!estDate(aujourdhui)) return { erreurs: ["Date du jour manquante."], patch: null, recap: null };
  if (!dossier?.id) erreurs.push("Dossier introuvable.");
  else if (estArchive(dossier)) erreurs.push("Ce dossier est déjà clôturé.");
  else if (!STATUTS_CLOTURABLES.includes(dossier.statut)) erreurs.push("Statut du dossier illisible : clôture impossible.");
  const m = texteMotifCloture(motif);
  erreurs.push(...m.erreurs);
  if (dossier?.date_ouverture && estDate(jour(dossier.date_ouverture)) && jour(dossier.date_ouverture) > aujourdhui) {
    erreurs.push(`Le dossier est ouvert le ${dateFr(dossier.date_ouverture)} : il ne peut pas être clôturé avant.`);
  }
  if (erreurs.length) return { erreurs, patch: null, recap: null };
  const patch = { statut: m.statut, motif_cloture: m.texte, date_cloture: aujourdhui };
  return {
    erreurs: [],
    patch,
    recap: {
      statut: m.statut,
      statutLibelle: STATUTS_DOSSIER[m.statut],
      statutAvant: dossier.statut,
      motif: m.texte,
      dateCloture: aujourdhui,
      phrase: `Dossier ${dossier.reference || ""} clôturé le ${dateFr(aujourdhui)} (« ${STATUTS_DOSSIER[m.statut]} » : ${m.texte})`.replace("Dossier  ", "Dossier "),
    },
  };
}

/**
 * Statut du dossier juste avant sa dernière clôture, lu dans le journal du dossier (événements
 * « dossier_statut_change » écrits par la base). null si le journal ne le dit pas.
 */
export function statutAvantCloture(evenements = [], dossierId = null) {
  const ev = liste(evenements)
    .filter((e) => e && e.type === "dossier_statut_change" && (!dossierId || e.dossier_id === dossierId) && STATUTS_ARCHIVES.includes(e.apres?.statut))
    .sort((a, b) => String(b.survenu_le || "").localeCompare(String(a.survenu_le || "")) || (Number(b.ordre) || 0) - (Number(a.ordre) || 0))[0];
  const s = ev?.avant?.statut;
  return STATUTS_DOSSIER_NON_CLOS.includes(s) ? s : null;
}

/**
 * Prépare la réouverture d'un dossier archivé : retour au statut d'avant la clôture (lu dans le journal), sinon « actif ».
 * Motif obligatoire : il est noté dans le fil d'activité du client (invest_notes), la base ne gardant que le changement de
 * statut. Le motif de clôture reste sur la ligne (historique) ; la base vide date_cloture.
 */
export function preparerReouverture(dossier, motif, statutAvant = null) {
  const erreurs = [];
  if (!dossier?.id) erreurs.push("Dossier introuvable.");
  else if (!estArchive(dossier)) erreurs.push("Ce dossier n'est pas clôturé.");
  const m = texte(motif);
  if (!m) erreurs.push("Indiquez le motif de la réouverture (obligatoire).");
  else if (m.length > LONGUEUR_MAX_MOTIF_CLOTURE) erreurs.push(`Motif trop long (${LONGUEUR_MAX_MOTIF_CLOTURE} caractères au plus).`);
  if (erreurs.length) return { erreurs, patch: null, note: null, recap: null };
  const vers = STATUTS_DOSSIER_NON_CLOS.includes(statutAvant) ? statutAvant : "actif";
  const de = STATUTS_DOSSIER[dossier.statut];
  return {
    erreurs: [],
    patch: { statut: vers },
    note: { type: "commentaire", contenu: `Dossier ${dossier.reference || ""} rouvert (${de} → ${STATUTS_DOSSIER[vers]}) : ${m}`.replace("Dossier  ", "Dossier ") },
    recap: {
      statut: vers, statutLibelle: STATUTS_DOSSIER[vers], deduit: STATUTS_DOSSIER_NON_CLOS.includes(statutAvant), motif: m,
      phrase: `Dossier ${dossier.reference || ""} rouvert : statut « ${STATUTS_DOSSIER[vers]} », il revient dans la frise`.replace("Dossier  ", "Dossier "),
    },
  };
}

/** Message d'échec d'une écriture (rien d'autre n'a été modifié). */
export function messageEchecCloture(geste, raison) {
  const r = texte(raison).replace(/[.\s]+$/, "") || "raison inconnue";
  return `${geste === "reouverture" ? LIBELLE_GESTE_ROUVRIR : LIBELLE_GESTE_CLOTURER} : impossible (${r}). Rien n'a été modifié.`;
}

/** Dossiers de l'archive : clos et abandonnés seulement. */
export function dossiersArchives(dossiers = []) {
  return liste(dossiers).filter(estArchive);
}

const nomClient = (c) => (c ? [texte(c.nom), texte(c.prenom)].filter(Boolean).join(" ") || "Client sans nom" : "Client introuvable");

/**
 * Lignes de la vue « Archives ».
 * @param dossiers     lignes invest_dossiers (tous : seuls clos / abandonne sont gardés)
 * @param clients      invest_clients
 * @param utilisateurs utilisateurs (conseiller)
 * @param parDossier   Map dossierId → { donnees, lignes } (donneesPhasesParDossier, même lecture que la frise) ou null
 * @param illisible    true si les données des jalons n'ont pas pu être lues
 * Phase atteinte = jauge figée : la phase que les jalons donnent aujourd'hui, calculée comme pour un dossier en cours
 * (même module que la frise). Acte = acteSigneVue sur les documents « Acte authentique » (même source que la fiche).
 */
export function lignesArchive({ dossiers = [], clients = [], utilisateurs = [], parDossier = null, illisible = false } = {}) {
  const parClient = new Map(liste(clients).map((c) => [c.id, c]));
  return dossiersArchives(dossiers).map((d) => {
    const lu = parDossier instanceof Map ? parDossier.get(d.id) : null;
    let phase = null;
    if (illisible) phase = { etat: "illisible", libelle: "phase non lisible" };
    else if (!lu) phase = { etat: "chargement", libelle: "lecture des jalons…" };
    else {
      // Figée : calculée comme si le dossier était encore en cours (le statut archivé sort sinon de la frise).
      const j = jaugePhase({ ...lu.donnees, dossier: { ...lu.donnees.dossier, statut: "actif" } }, lu.lignes);
      phase = j.jauge
        ? { etat: "ok", cle: j.jauge.phase, libelle: j.jauge.libelle, atteints: j.jauge.atteints, total: j.jauge.total }
        : { etat: "indeterminee", libelle: j.horsFrise?.libelle || "phase indéterminée" };
    }
    const cat = categorieMotif(d.motif_cloture);
    const date = estDate(jour(d.date_cloture)) ? jour(d.date_cloture) : null;
    return {
      dossierId: d.id,
      clientId: d.client_id,
      client: nomClient(parClient.get(d.client_id)),
      reference: d.reference || "sans référence",
      libelle: d.libelle || null,
      statut: d.statut,
      statutLibelle: STATUTS_DOSSIER[d.statut],
      motif: texte(d.motif_cloture) || "motif non renseigné",
      motifCategorie: cat.cle,
      motifCategorieLibelle: cat.libelle,
      dateCloture: date,
      dateClotureLibelle: date ? dateFr(date) : "date de clôture non renseignée",
      annee: date ? date.slice(0, 4) : null,
      conseiller: liste(utilisateurs).find((u) => u.id === d.conseiller_id)?.nom || null,
      phase,
      acte: lu ? acteSigneVue(lu.donnees.pieces) : null,
    };
  }).sort((a, b) => String(b.dateCloture || "").localeCompare(String(a.dateCloture || "")) || a.client.localeCompare(b.client, "fr"));
}

/** Filtre de l'archive : recherche (client, référence, motif), catégorie de motif, année (« sans » = sans date). */
export function filtrerArchive(lignes = [], { q = "", motif = "", annee = "" } = {}) {
  const r = texte(q).toLowerCase();
  return liste(lignes).filter((l) => (!r || [l.client, l.reference, l.motif, l.libelle].some((v) => String(v || "").toLowerCase().includes(r)))
    && (!motif || l.motifCategorie === motif)
    && (!annee || (annee === "sans" ? !l.annee : l.annee === annee)));
}

/** Choix proposés dans les filtres : motifs et années présents (avec leur nombre), « sans date » si besoin. */
export function optionsArchive(lignes = []) {
  const motifs = [...MOTIFS_CLOTURE.map((m) => ({ cle: m.cle, libelle: m.libelle })), { ...MOTIF_ANTERIEUR }]
    .map((m) => ({ ...m, nombre: liste(lignes).filter((l) => l.motifCategorie === m.cle).length }))
    .filter((m) => m.nombre > 0);
  const annees = [...new Set(liste(lignes).map((l) => l.annee).filter(Boolean))].sort().reverse()
    .map((a) => ({ cle: a, libelle: a, nombre: liste(lignes).filter((l) => l.annee === a).length }));
  const sans = liste(lignes).filter((l) => !l.annee).length;
  if (sans) annees.push({ cle: "sans", libelle: "Date non renseignée", nombre: sans });
  return { motifs, annees };
}
