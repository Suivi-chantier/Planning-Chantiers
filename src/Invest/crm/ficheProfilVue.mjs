// src/Invest/crm/ficheProfilVue.mjs — onglet « Profil » de la fiche client (projet fiche-client-salesforce, tâche 7).
//
// Module PUR : aucune base, aucune horloge (la date du jour / l'instant arrivent en paramètre), aucun effet de bord.
// Façade : ficheProfilVue.js. Écritures : profilEcriture.js (lit la ligne fraîche, applique le patch préparé ici).
//
// Profil investisseur = trois groupes :
//   · « Projet et financement » — budget, apport, capacité d'emprunt : les MÊMES champs que l'en-tête de la fiche
//     (besoinClient / capaciteEmprunt). Budget et apport sont dans `invest_clients.strategie_data` (budget_max, apport)
//     depuis toujours ; la capacité d'emprunt structurée est `strategie_data.capacite_emprunt` (nouvelle clé, tâche 7) ;
//     sans elle, le texte libre de l'étude patrimoniale est montré tel quel (lecture seule, source « étude ») ;
//   · « Objectifs » — objectif, rendement minimum, horizon, délai, type de bien, secteur, travaux, fiscalité,
//     remarques : clés de `strategie_data` (celles du « Dossier investisseur » du CRM, + horizon et type_bien) ;
//   · « Situation » — situation familiale et professionnelle, revenus, épargne : LUES, jamais recopiées. Revenus et
//     épargne = patrimoine du client (calculerSituation, mêmes montants que le bloc Patrimoine), sinon l'étude
//     patrimoniale (collecte.profil / patrimoine_financier, chemins du questionnaire du portail) ; situation = étude,
//     sinon les personnes du patrimoine. Elles se modifient dans le patrimoine (même onglet) ou l'étude.
// Une donnée absente : « non renseigné », jamais 0 ; une lecture impossible : « lecture impossible ».
//
// Validation par le conseiller (colonnes profil_valide_le / profil_valide_par_id / profil_valide_contenu) : le profil
// validé est photographié (valeurs affichées) ; « modifié depuis la validation » = la photo diffère du profil actuel,
// quel que soit l'écran qui a modifié la valeur (Profil, Dossier investisseur, patrimoine, étude).
// Source de chaque champ (préparé pour la tâche 8, questionnaire du portail) : `profil_sources[cle]` =
// { source: "conseiller" | "client", le, par_id }. Aujourd'hui seul le conseiller écrit ; rien n'est ouvert au client.

import { besoinClient } from "./avancementVue.mjs";
import { capaciteEmprunt, SOURCE_CAPACITE_PROFIL } from "./ficheOffres.mjs";

export const NON_RENSEIGNE = "non renseigné";
export const LECTURE_IMPOSSIBLE = "lecture impossible";
export const SOURCES_PROFIL = Object.freeze({ conseiller: "conseiller", client: "client" });
export const SOURCE_FICHE = "fiche client";

// Listes reprises du « Dossier investisseur » du CRM (_shared.jsx : CLIENT_STRATEGIES_INVEST, CLIENT_URGENCE_INVEST,
// CLIENT_TRAVAUX_ACCEPTES, CLIENT_FISCALITES_INVEST) : mêmes valeurs, les deux écrans écrivent la même clé.
export const OPTIONS_OBJECTIF = Object.freeze(["Cash-flow", "Patrimoine", "Fiscalité", "Revente à terme", "Diversification", "Premier investissement"]);
export const OPTIONS_DELAI = Object.freeze(["Immédiate", "1 à 3 mois", "3 à 6 mois", "6 à 12 mois", "Veille opportuniste"]);
export const OPTIONS_TRAVAUX = Object.freeze(["Léger", "Moyen", "Lourd", "Création de lots", "À éviter", "À préciser"]);
export const OPTIONS_FISCALITE = Object.freeze(["LMNP réel", "SCI IS", "SCI IR", "Location nue", "À arbitrer", "Non défini"]);
// Nouvelles clés (tâche 7).
export const OPTIONS_HORIZON = Object.freeze(["Moins de 5 ans", "5 à 10 ans", "10 à 20 ans", "Plus de 20 ans", "À préciser"]);
export const OPTIONS_TYPE_BIEN = Object.freeze(["Appartement", "Immeuble de rapport", "Maison", "Local commercial", "Parking / box", "Indifférent"]);

/**
 * Champs modifiables du profil : clé de `strategie_data`, type de saisie, bornes.
 * `budget` écrit aussi la colonne invest_clients.budget (comme le « Dossier investisseur » du CRM).
 */
export const CHAMPS_PROFIL = Object.freeze([
  { cle: "budget", groupe: "projet", libelle: "Budget", cleStrategie: "budget_max", type: "euros" },
  { cle: "apport", groupe: "projet", libelle: "Apport", cleStrategie: "apport", type: "euros" },
  { cle: "capacite", groupe: "projet", libelle: "Capacité d'emprunt", cleStrategie: "capacite_emprunt", type: "euros" },
  { cle: "objectif", groupe: "objectifs", libelle: "Objectif", cleStrategie: "objectif", type: "choix", options: OPTIONS_OBJECTIF },
  { cle: "rendement_min", groupe: "objectifs", libelle: "Rendement minimum", cleStrategie: "rendement_min", type: "pourcentage" },
  { cle: "horizon", groupe: "objectifs", libelle: "Horizon de détention", cleStrategie: "horizon", type: "choix", options: OPTIONS_HORIZON },
  { cle: "urgence", groupe: "objectifs", libelle: "Délai pour acheter", cleStrategie: "urgence", type: "choix", options: OPTIONS_DELAI },
  { cle: "type_bien", groupe: "objectifs", libelle: "Type de bien", cleStrategie: "type_bien", type: "choix", options: OPTIONS_TYPE_BIEN },
  { cle: "zones", groupe: "objectifs", libelle: "Secteur recherché", cleStrategie: "zones", type: "texte" },
  { cle: "travaux_acceptes", groupe: "objectifs", libelle: "Travaux acceptés", cleStrategie: "travaux_acceptes", type: "choix", options: OPTIONS_TRAVAUX },
  { cle: "fiscalite", groupe: "objectifs", libelle: "Fiscalité", cleStrategie: "fiscalite", type: "choix", options: OPTIONS_FISCALITE },
  { cle: "remarques", groupe: "objectifs", libelle: "Freins / remarques", cleStrategie: "remarques", type: "texte" },
].map((c) => Object.freeze(c)));

export const GROUPES_PROFIL = Object.freeze([
  Object.freeze({ cle: "projet", titre: "Projet et financement" }),
  Object.freeze({ cle: "objectifs", titre: "Objectifs" }),
  Object.freeze({ cle: "situation", titre: "Situation" }),
]);

const LONGUEUR_MAX_TEXTE = 500;
const plein = (v) => v !== undefined && v !== null && String(v).trim() !== "";
const objet = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

/** Montant en euros (« 210 000 € ») ; null si absent. */
export function euros(n) {
  if (!Number.isFinite(n)) return null;
  return `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;
}

/** Nombre saisi (« 250 000 », « 250000 € », « 4,5 ») → nombre ; null si illisible. */
export function lireNombre(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = String(v ?? "").replace(/[\s\u00a0\u202f€%]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Nom d'un utilisateur, ou null. */
const nomUtilisateur = (utilisateurs, id) => (id ? (utilisateurs || []).find((u) => u.id === id)?.nom ?? null : null);

/** Source d'un champ : texte court (« saisi par le conseiller (Nom), le 18/12/2026 »), ou null si non tracée. */
export function texteSource(entree, utilisateurs = []) {
  if (!entree || typeof entree !== "object") return null;
  const qui = entree.source === SOURCES_PROFIL.client ? "saisi par le client dans son espace" : "saisi par le conseiller";
  const nom = entree.source === SOURCES_PROFIL.client ? null : nomUtilisateur(utilisateurs, entree.par_id);
  return `${qui}${nom ? ` (${nom})` : ""}${entree.le ? `, le ${dateFr(entree.le)}` : ""}`;
}

/** Valeur brute d'un champ modifiable, telle que stockée (pour pré-remplir la saisie). */
function brute(client, champ) {
  const s = objet(client?.strategie_data);
  if (champ.cle === "budget") return plein(s.budget_max) ? s.budget_max : (Number(client?.budget) > 0 ? client.budget : "");
  return plein(s[champ.cleStrategie]) ? s[champ.cleStrategie] : "";
}

/** Une ligne modifiable du profil. */
function ligneModifiable(client, champ, sources, utilisateurs, structurationDonnees) {
  const base = { cle: champ.cle, libelle: champ.libelle, groupe: champ.groupe, type: champ.type, options: champ.options ?? null, modifiable: true };
  const source = texteSource(sources[champ.cle], utilisateurs);
  const valeurSaisie = String(brute(client, champ) ?? "");
  if (champ.cle === "budget" || champ.cle === "apport") {
    // Même lecture que l'en-tête (besoinClient) : un budget à 0 compte comme absent.
    const v = besoinClient(client ?? {})[champ.cle];
    return { ...base, valeur: v, texte: v !== null ? euros(v) : NON_RENSEIGNE, renseigne: v !== null, origine: SOURCE_FICHE, source, valeurSaisie: v !== null ? String(v) : "" };
  }
  if (champ.cle === "capacite") {
    // Même lecture que l'en-tête (capaciteEmprunt) : structurée, sinon texte libre de l'étude affiché tel quel.
    const c = capaciteEmprunt(client, structurationDonnees);
    return { ...base, valeur: c.valeur, texte: c.texte ?? NON_RENSEIGNE, renseigne: !!c.texte, origine: c.source, structuree: c.structuree, source: c.structuree ? source : null,
      valeurSaisie: c.structuree ? String(c.valeur) : "",
      remarque: c.texte && !c.structuree ? "texte libre de l'étude patrimoniale, affiché tel quel : saisir un montant le remplace ici et dans l'en-tête (l'étude n'est pas modifiée)" : null };
  }
  const s = objet(client?.strategie_data);
  const v = s[champ.cleStrategie];
  if (!plein(v)) return { ...base, valeur: null, texte: NON_RENSEIGNE, renseigne: false, origine: SOURCE_FICHE, source, valeurSaisie: "" };
  if (champ.type === "pourcentage") {
    const n = lireNombre(v);
    return { ...base, valeur: n ?? String(v).trim(), texte: n !== null ? `${String(n).replace(".", ",")} %` : String(v).trim(), renseigne: true, origine: SOURCE_FICHE, source, valeurSaisie };
  }
  return { ...base, valeur: String(v).trim(), texte: String(v).trim(), renseigne: true, origine: SOURCE_FICHE, source, valeurSaisie };
}

/** Ligne en lecture seule (situation). */
const lue = (cle, libelle, texte, origine, renseigne = true, lien = null) => ({ cle, libelle, groupe: "situation", modifiable: false, valeur: renseigne ? texte : null,
  texte: renseigne ? texte : NON_RENSEIGNE, renseigne, origine, source: null, lien });
const illisible = (cle, libelle, origine) => ({ cle, libelle, groupe: "situation", modifiable: false, valeur: null, texte: LECTURE_IMPOSSIBLE, renseigne: false, illisible: true, origine, source: null });

/**
 * Situation : lue dans l'étude patrimoniale (chemins du questionnaire du portail) ou le patrimoine du client.
 * @param patrimoine  vue.patrimoine (construireClient → calculerSituation) : revenusMensuels, epargneDisponible, incomplet, vide
 */
function lignesSituation({ structuration, structurationIllisible, patrimoine, patrimoineIllisible, personnes }) {
  const collecte = objet(objet(structuration?.donnees).collecte);
  const profilEtude = objet(collecte.profil);
  const finEtude = objet(collecte.patrimoine_financier);
  const pers = (personnes || []).filter((p) => p && !p.archive_le);
  const principale = pers.find((p) => !p.a_charge && /client|principal|moi|titulaire/i.test(String(p.lien || ""))) || pers.find((p) => !p.a_charge) || null;
  const out = [];

  // Situation familiale : étude (même chemin que le questionnaire du portail : collecte.profil.situation_familiale).
  if (structurationIllisible) out.push(illisible("situation_familiale", "Situation familiale", "étude patrimoniale"));
  else if (plein(profilEtude.situation_familiale)) {
    const regime = plein(profilEtude.regime_matrimonial) && profilEtude.regime_matrimonial !== "Non applicable" ? ` · ${profilEtude.regime_matrimonial}` : "";
    out.push(lue("situation_familiale", "Situation familiale", `${String(profilEtude.situation_familiale).trim()}${regime}`, "étude patrimoniale", true, "etude"));
  } else out.push(lue("situation_familiale", "Situation familiale", null, "étude patrimoniale", false, structuration ? "etude" : null));

  // Situation professionnelle : étude, sinon la personne principale du patrimoine.
  const proEtude = [profilEtude.statut_pro, profilEtude.profession].filter(plein).map((x) => String(x).trim()).join(" · ");
  const proPers = principale ? [principale.statut_professionnel, principale.profession].filter(plein).map((x) => String(x).trim()).join(" · ") : "";
  if (proEtude) out.push(lue("situation_pro", "Situation professionnelle", proEtude, "étude patrimoniale", true, "etude"));
  else if (proPers) out.push(lue("situation_pro", "Situation professionnelle", proPers, "patrimoine (personnes du foyer)", true, "patrimoine"));
  else if (structurationIllisible || patrimoineIllisible) out.push(illisible("situation_pro", "Situation professionnelle", structurationIllisible ? "étude patrimoniale" : "patrimoine"));
  else out.push(lue("situation_pro", "Situation professionnelle", null, "patrimoine ou étude patrimoniale", false, "patrimoine"));

  // Revenus : patrimoine (mêmes montants que le bloc Patrimoine), sinon revenus nets déclarés dans l'étude.
  const revEtude = lireNombre(profilEtude.revenus_nets_mois);
  if (patrimoineIllisible) out.push(illisible("revenus", "Revenus", "patrimoine"));
  else if (patrimoine && !patrimoine.incomplet && patrimoine.revenusMensuels != null) out.push(lue("revenus", "Revenus", `${euros(patrimoine.revenusMensuels)} / mois`, "patrimoine", true, "patrimoine"));
  else if (patrimoine && patrimoine.incomplet && !patrimoine.vide) out.push({ ...lue("revenus", "Revenus", null, "patrimoine", false, "patrimoine"), texte: "total incomplet (une donnée manque)" });
  else if (revEtude !== null && revEtude > 0) out.push(lue("revenus", "Revenus", `${euros(revEtude)} / mois nets (déclarés)`, "étude patrimoniale", true, "etude"));
  else if (structurationIllisible) out.push(illisible("revenus", "Revenus", "étude patrimoniale"));
  else out.push(lue("revenus", "Revenus", null, "patrimoine", false, "patrimoine"));

  // Épargne disponible : patrimoine, sinon liquidités déclarées dans l'étude.
  const liqEtude = lireNombre(finEtude.liquidites);
  if (patrimoineIllisible) out.push(illisible("epargne", "Épargne disponible", "patrimoine"));
  else if (patrimoine && patrimoine.epargneDisponible != null) out.push(lue("epargne", "Épargne disponible", euros(patrimoine.epargneDisponible), "patrimoine", true, "patrimoine"));
  else if (liqEtude !== null && liqEtude > 0) out.push(lue("epargne", "Épargne disponible", `${euros(liqEtude)} (liquidités déclarées)`, "étude patrimoniale", true, "etude"));
  else if (structurationIllisible) out.push(illisible("epargne", "Épargne disponible", "étude patrimoniale"));
  else out.push(lue("epargne", "Épargne disponible", null, "patrimoine", false, "patrimoine"));
  return out;
}

/** Photo du profil : { cle: texte affiché, ou null si non renseigné }. Sert à la validation et à la comparaison. */
export function instantaneProfil(lignes = []) {
  return Object.fromEntries(lignes.filter((l) => !l.illisible).map((l) => [l.cle, l.renseigne ? String(l.texte) : null]));
}

/**
 * État de la validation.
 * @returns {{ etat: "indisponible"|"jamais"|"valide"|"modifie"|"inverifiable", texte, ecarts: string[], le, par }}
 */
export function etatValidation({ client = null, lignes = [], utilisateurs = [] } = {}) {
  if (!client || !("profil_valide_le" in client)) {
    return { etat: "indisponible", texte: "Validation du profil : lecture impossible", ecarts: [], le: null, par: null };
  }
  if (!client.profil_valide_le) return { etat: "jamais", texte: "Profil jamais validé", ecarts: [], le: null, par: null };
  const par = nomUtilisateur(utilisateurs, client.profil_valide_par_id) || "utilisateur inconnu";
  const base = `Profil validé le ${dateFr(client.profil_valide_le)} par ${par}`;
  const photo = client.profil_valide_contenu;
  if (!photo || typeof photo !== "object") {
    return { etat: "inverifiable", texte: `${base} — contenu validé non enregistré : modifications non vérifiables`, ecarts: [], le: client.profil_valide_le, par };
  }
  const actuel = instantaneProfil(lignes);
  const libelles = new Map(lignes.map((l) => [l.cle, l.libelle]));
  // Un champ illisible aujourd'hui n'est pas compté comme modifié (on ne sait pas).
  const lisibles = new Set(lignes.filter((l) => !l.illisible).map((l) => l.cle));
  const ecarts = [...new Set([...Object.keys(actuel), ...Object.keys(photo)])]
    .filter((k) => lisibles.has(k) && (actuel[k] ?? null) !== (photo[k] ?? null))
    .map((k) => libelles.get(k) || k);
  return ecarts.length
    ? { etat: "modifie", texte: `${base} — modifié depuis la validation`, ecarts, le: client.profil_valide_le, par }
    : { etat: "valide", texte: base, ecarts: [], le: client.profil_valide_le, par };
}

/**
 * Profil investisseur affiché par l'onglet Profil.
 * @param donnees {
 *   client                 ligne invest_clients (strategie_data, budget, profil_*),
 *   structuration          ligne invest_structuration_patrimoniale (ou null),
 *   structurationIllisible true si l'étude n'a pas pu être lue,
 *   patrimoine             vue.patrimoine (construireClient), patrimoineIllisible true si une table du patrimoine n'a pas pu être lue,
 *   personnes              lignes invest_personnes du client,
 *   utilisateurs           [{ id, nom }]
 * }
 */
export function profilInvestisseur(donnees = {}) {
  const { client = null, structuration = null, structurationIllisible = false, patrimoine = null, patrimoineIllisible = false, personnes = [], utilisateurs = [] } = donnees;
  const sources = objet(client?.profil_sources);
  const etude = structurationIllisible ? null : structuration?.donnees ?? null;
  const modifiables = CHAMPS_PROFIL.map((c) => ligneModifiable(client, c, sources, utilisateurs, etude));
  if (structurationIllisible) {
    // Capacité sans montant structuré : le repli sur l'étude est illisible → « lecture impossible », pas « non renseigné ».
    const i = modifiables.findIndex((l) => l.cle === "capacite");
    if (!modifiables[i].structuree) modifiables[i] = { ...modifiables[i], texte: LECTURE_IMPOSSIBLE, renseigne: false, illisible: true };
  }
  const situation = lignesSituation({ structuration, structurationIllisible, patrimoine, patrimoineIllisible, personnes });
  const lignes = [...modifiables, ...situation];
  const groupes = GROUPES_PROFIL.map((g) => ({ ...g, lignes: lignes.filter((l) => l.groupe === g.cle) }));
  const renseignes = lignes.filter((l) => l.renseigne).length;
  return { groupes, lignes, renseignes, total: lignes.length, validation: etatValidation({ client, lignes, utilisateurs }) };
}

/**
 * Prépare l'écriture d'un champ du profil sur la ligne FRAÎCHE du client (relue juste avant).
 * Une saisie vide est refusée : rien n'est effacé. Les autres clés de strategie_data sont conservées.
 * @returns {{ patch: object }|{ erreur: string }}
 */
export function preparerChampProfil({ client = null, cle, saisie, auteurId = null, maintenant, source = SOURCES_PROFIL.conseiller } = {}) {
  const champ = CHAMPS_PROFIL.find((c) => c.cle === cle);
  if (!champ) return { erreur: "Champ du profil inconnu." };
  if (!client || typeof client !== "object") return { erreur: "Fiche client illisible : rien n'a été enregistré." };
  if (!maintenant) return { erreur: "Date d'enregistrement absente." };
  if (source !== SOURCES_PROFIL.conseiller) return { erreur: "Seul le conseiller saisit le profil depuis la fiche." };
  const t = String(saisie ?? "").trim();
  if (!t) return { erreur: "Valeur vide : rien n'est effacé. Saisissez une valeur ou appuyez sur Échap." };
  let valeur;
  if (champ.type === "euros") {
    const n = lireNombre(t);
    if (n === null) return { erreur: "Montant illisible : écrivez un nombre en euros (ex. 250 000)." };
    if (n <= 0) return { erreur: "Le montant doit être supérieur à 0 (une donnée absente reste « non renseigné »)." };
    valeur = Math.round(n);
  } else if (champ.type === "pourcentage") {
    const n = lireNombre(t);
    if (n === null || n < 0 || n > 100) return { erreur: "Pourcentage illisible : écrivez un nombre entre 0 et 100 (ex. 6,5)." };
    valeur = n;
  } else if (champ.type === "choix") {
    const actuel = String(objet(client.strategie_data)[champ.cleStrategie] ?? "").trim();
    if (!champ.options.includes(t) && t !== actuel) return { erreur: "Choix inconnu." };
    valeur = t;
  } else {
    if (t.length > LONGUEUR_MAX_TEXTE) return { erreur: `Texte trop long (${LONGUEUR_MAX_TEXTE} caractères au plus).` };
    valeur = t;
  }
  const strategie = { ...objet(client.strategie_data), [champ.cleStrategie]: valeur };
  const sources = { ...objet(client.profil_sources), [champ.cle]: { source, le: maintenant, par_id: auteurId || null } };
  const patch = { strategie_data: strategie, profil_sources: sources };
  // Budget : la colonne `budget` suit budget_max, comme l'enregistrement du « Dossier investisseur » du CRM.
  if (champ.cle === "budget") patch.budget = valeur;
  return { patch };
}

/**
 * Prépare la validation du profil par le conseiller : date, auteur, photo du profil affiché.
 * @returns {{ patch: object }|{ erreur: string }}
 */
export function preparerValidation({ profil = null, auteurId = null, maintenant } = {}) {
  if (!profil?.lignes?.length) return { erreur: "Profil illisible : validation impossible." };
  if (!auteurId) return { erreur: "Votre compte n'est relié à aucun utilisateur de l'application : la validation ne peut pas être signée." };
  if (!maintenant) return { erreur: "Date de validation absente." };
  if (profil.validation?.etat === "indisponible") return { erreur: "Validation indisponible : la fiche n'a pas pu être lue entièrement." };
  if (profil.lignes.some((l) => l.illisible)) return { erreur: "Une partie du profil est illisible : validation impossible tant qu'elle ne peut pas être lue." };
  if (!profil.lignes.some((l) => l.renseigne)) return { erreur: "Profil vide : rien à valider." };
  return { patch: { profil_valide_le: maintenant, profil_valide_par_id: auteurId, profil_valide_contenu: instantaneProfil(profil.lignes) } };
}

export { SOURCE_CAPACITE_PROFIL };
