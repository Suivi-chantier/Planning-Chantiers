// src/Portail/rubriquesVue.mjs — ORDRE des rubriques de l'espace client (/espace-client) et bloc
// « Bientôt dans votre espace » (tâche 4b du lancement du portail, constats I1 et U5 de l'audit).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les données arrivent en paramètre
// (les mêmes sections que l'écran) ; le classement réutilise les fonctions qui fabriquent déjà chaque carte
// (criteresRecherche, biensSelectionnes, propositionsRecues, presentationInfos, tachesClient…) : une rubrique
// est classée exactement d'après ce que sa carte afficherait, sans recalcul parallèle.
// Façade front : ./rubriquesVue.js (réexporte ce module).
//
// Ordre lu par le client sur son téléphone :
//   1. « Où en est votre projet ? » (toujours en premier, hors de ce module) ;
//   2. ce qu'on attend de lui (groupe « attente ») : actions à faire, documents à transmettre, informations
//      demandées, proposition qui attend sa réponse — et toute rubrique de ce type illisible (erreur) : on ne
//      sait pas si quelque chose l'attend, elle ne descend donc jamais en bas ;
//   3. son conseiller (toujours à cette place, quel que soit son état) ;
//   4. ce qui a du contenu (groupe « contenu »), dans l'ordre habituel ; une rubrique en ERREUR ou encore en
//      CHARGEMENT reste ici, à sa place, avec son propre message — jamais dans « Bientôt » ;
//   5. les actualités (aperçu des plus récentes) ;
//   6. « Bientôt dans votre espace » : une ligne courte par rubrique réellement VIDE (lue sans erreur, rien à
//      montrer), avec le texte selon l'étape déjà écrit pour sa carte (tâche 4a), mot pour mot.
//
// Doublons retirés (l'information est déjà donnée, une seule fois, dans « Où en est votre projet ? ») :
//   - « Votre projet » sans dossier affiché (« Votre conseiller prépare votre dossier… ») ;
//   - « Ce qui vous concerne » sans aucune action, quand le haut de page dit déjà qui agit (« Votre conseiller
//     s'en occupe » / « Nous avons besoin de vous »).
// Une erreur n'est jamais retirée ni rangée dans « Bientôt » : elle reste visible avec son message.
import { tachesClient } from "./portailVue.mjs";
import { repereParcours, presentationInfos, piecesATransmettre } from "./ouEnEst.mjs";
import { criteresRecherche, TEXTES_RECHERCHE } from "./rechercheVue.mjs";
import { biensSelectionnes, TEXTES_BIENS } from "./biensVue.mjs";
import { propositionsRecues, TEXTES_PROPOSITIONS } from "./propositionsVue.mjs";

/** Textes des rubriques « Documents à nous transmettre », « Documents de votre conseiller », « Les nouvelles de votre dossier ». */
export const TEXTES_RUBRIQUES = Object.freeze({
  bientotTitre: "Bientôt dans votre espace",
  bientotIntro: "Ces rubriques se rempliront au fil de votre accompagnement.",
  piecesTitre: "Documents à nous transmettre",
  piecesVide: "Votre conseiller ne vous a pas demandé de document pour le moment.",
  piecesEnvoyer: "Envoyer un document à votre conseiller",
  documentsTitre: "Documents de votre conseiller",
  documentsVide: "Votre conseiller ne vous a pas encore partagé de document. Ils apparaîtront ici.",
  evenementsTitre: "Les nouvelles de votre dossier",
  evenementsVide: "Pas encore de nouvelle : votre conseiller vous tiendra informé ici.",
});

/** Ordre habituel des rubriques à l'intérieur de chaque groupe (et dans « Bientôt »). */
export const ORDRE_RUBRIQUES = Object.freeze(["projet", "recherche", "biens", "propositions", "messages", "taches", "infos", "pieces", "documents", "evenements"]);

const lignes = (s) => (s && Array.isArray(s.lignes) ? s.lignes : []);

/**
 * Classe chaque rubrique de l'espace client.
 * @param espace      { dossiers, taches, documents, evenements, conseiller, recherche, biens, propositions, messages, actualites }
 *                    (sections etatSection() de l'écran ; undefined = chargement)
 * @param infos       « Vos informations » : { etat: "chargement"|"pret"|"erreur", reponses }
 * @param pieces      « Documents à nous transmettre » : { etat: "chargement"|"pret"|"erreur", demandees, depots }
 * @param aujourdhui  date du jour "AAAA-MM-JJ" (propositions arrivées à échéance, actions en retard)
 * @param blocs       résultat d'ouEnEstLeProjet() — le MÊME que le haut de page
 * @returns {{
 *   ordre: string[],                       // rubriques rendues en carte, dans l'ordre (« conseiller » et « actualites » compris)
 *   groupes: Record<string, "attente"|"conseiller"|"contenu"|"actualites"|"bientot"|"omise">,
 *   bientot: { cle: string, titre: string, texte: string }[],   // lignes du bloc « Bientôt dans votre espace »
 *   omises: { cle: string, raison: string }[],                  // doublons retirés (jamais une erreur)
 * }}
 */
export function rubriquesEspace({ espace = {}, infos, pieces, aujourdhui = "", blocs = [] } = {}) {
  const repere = repereParcours(blocs);
  const groupes = {};
  const bientot = {};
  const omises = [];
  const quiAffiche = (Array.isArray(blocs) ? blocs : []).some((b) => b && b.qui);

  // Votre projet (dossier et liste des étapes) : vide = doublon de « Où en est votre projet ? ».
  const dossiers = espace.dossiers;
  if (dossiers?.etat === "erreur") groupes.projet = "contenu";
  else if (lignes(dossiers).length) groupes.projet = "contenu";
  else { groupes.projet = "omise"; omises.push({ cle: "projet", raison: "« Où en est votre projet ? » dit déjà que le dossier est en préparation" }); }

  // Votre recherche, biens : vide → « Bientôt » avec le texte de la carte ; erreur et chargement restent à leur place.
  for (const [cle, r, titre] of [
    ["recherche", criteresRecherche(espace.recherche, repere), TEXTES_RECHERCHE.titre],
    ["biens", biensSelectionnes(espace.biens, repere), TEXTES_BIENS.titre],
  ]) {
    if (r.etat === "vide") { groupes[cle] = "bientot"; bientot[cle] = { cle, titre, texte: r.texte }; } else groupes[cle] = "contenu";
  }

  // Propositions : une proposition qui attend la réponse du client (état lu en base) remonte avec « ce qu'on attend de vous ».
  const p = propositionsRecues(espace.propositions, aujourdhui, repere);
  if (p.etat === "vide") { groupes.propositions = "bientot"; bientot.propositions = { cle: "propositions", titre: TEXTES_PROPOSITIONS.titre, texte: p.texte }; }
  else if (p.etat === "pret" && lignes(espace.propositions).some((l) => l && l.etat_reponse === "en_attente")) groupes.propositions = "attente";
  else groupes.propositions = "contenu";

  // Messages : toujours une carte (le client peut écrire à son conseiller même sans échange).
  groupes.messages = "contenu";

  // Ce qui vous concerne : actions à faire → en haut ; erreur → en haut (on ne sait pas si une action attend) ;
  // seulement des actions faites → contenu ; rien du tout → doublon du haut de page quand celui-ci dit qui agit.
  const taches = espace.taches;
  if (taches?.etat === "erreur") groupes.taches = "attente";
  else {
    const t = tachesClient(lignes(taches), aujourdhui);
    if (t.aFaire.length) groupes.taches = "attente";
    else if (t.terminees.length || !quiAffiche) groupes.taches = "contenu";
    else { groupes.taches = "omise"; omises.push({ cle: "taches", raison: "« Où en est votre projet ? » dit déjà qui agit" }); }
  }

  // Vos informations : demandées ou illisibles → en haut ; facultatives (formulaire replié) ou en chargement → contenu.
  const i = presentationInfos({ infos, blocs });
  groupes.infos = i.etat === "attendu" || i.etat === "erreur" ? "attente" : "contenu";

  // Documents à nous transmettre : pièces encore à envoyer ou illisibles → en haut ; rien de demandé ni d'envoyé → « Bientôt ».
  if (pieces?.etat === "erreur") groupes.pieces = "attente";
  else if (pieces?.etat !== "pret") groupes.pieces = "contenu";
  else if (piecesATransmettre(pieces).length) groupes.pieces = "attente";
  else if ((Array.isArray(pieces.demandees) && pieces.demandees.length) || (Array.isArray(pieces.depots) && pieces.depots.length)) groupes.pieces = "contenu";
  else { groupes.pieces = "bientot"; bientot.pieces = { cle: "pieces", titre: TEXTES_RUBRIQUES.piecesTitre, texte: TEXTES_RUBRIQUES.piecesVide }; }

  // Documents de votre conseiller, nouvelles du dossier : vide → « Bientôt » ; erreur → à sa place.
  for (const [cle, s, titre, texte] of [
    ["documents", espace.documents, TEXTES_RUBRIQUES.documentsTitre, TEXTES_RUBRIQUES.documentsVide],
    ["evenements", espace.evenements, TEXTES_RUBRIQUES.evenementsTitre, TEXTES_RUBRIQUES.evenementsVide],
  ]) {
    if (s?.etat === "vide" || (s?.etat === "ok" && !lignes(s).length)) { groupes[cle] = "bientot"; bientot[cle] = { cle, titre, texte }; } else groupes[cle] = "contenu";
  }

  groupes.conseiller = "conseiller";
  const actualites = espace.actualites;
  const avecActualites = !!actualites && actualites.etat !== "masque";
  groupes.actualites = avecActualites ? "actualites" : "omise";

  const du = (g) => ORDRE_RUBRIQUES.filter((cle) => groupes[cle] === g);
  return {
    ordre: [...du("attente"), "conseiller", ...du("contenu"), ...(avecActualites ? ["actualites"] : [])],
    groupes,
    bientot: du("bientot").map((cle) => bientot[cle]),
    omises,
  };
}

// ── Deux colonnes sur ordinateur (tâche 4g du lancement, constat C1 de l'audit) ─────────────────────────
//
// Sur un téléphone ou une tablette étroite, rien ne change : une colonne, dans l'ordre de rubriquesEspace().
// Quand la place RÉELLEMENT disponible (largeur du cadre de l'espace, pas celle de la fenêtre : l'aperçu
// « Voir comme le client » du bureau est plus étroit que l'écran) atteint SEUIL_DEUX_COLONNES, la page se
// partage en deux :
//   - colonne principale : « Où en est votre projet ? », ce qu'on attend du client, son projet et le contenu
//     de son dossier, puis « Bientôt dans votre espace » (les rubriques à venir de ce même dossier) ;
//   - colonne latérale : la relation avec Profero — « Votre conseiller », « Messages », puis les actualités.
// Ordre de lecture (lecteur d'écran, clavier) : celui de l'écran, colonne principale puis colonne latérale ;
// à l'intérieur de chaque colonne, l'ordre du téléphone est conservé tel quel.
// Une rubrique où le client a une action (groupe « attente », erreur comprise) n'est jamais déplacée : elle
// reste en tête de la colonne principale. Une erreur reste à sa place dans sa colonne, avec son message.

/**
 * Largeur disponible (px) à partir de laquelle l'espace passe en deux colonnes. 940 : une tablette en
 * hauteur (jusqu'à 834 px) reste en une colonne ; un ordinateur de 1 024 px et plus passe en deux colonnes ;
 * l'aperçu du bureau sur un écran de 1 280 px (environ 970 px de place) montre la même mise en page que le
 * client sur ce même écran.
 */
export const SEUIL_DEUX_COLONNES = 940;

/** Rubriques de la colonne latérale (relation avec Profero), dans cet ordre. */
export const COLONNE_LATERALE = Object.freeze(["conseiller", "messages", "actualites"]);

/** Vrai si la largeur disponible (nombre de px) permet deux colonnes ; inconnue → une colonne (téléphone). */
export function deuxColonnes(largeur) {
  return typeof largeur === "number" && Number.isFinite(largeur) && largeur >= SEUIL_DEUX_COLONNES;
}

/**
 * Répartit les rubriques du plan (résultat de rubriquesEspace()) entre les deux colonnes.
 * Aucune rubrique n'est ajoutée ni perdue : principale + laterale = plan.ordre (même ordre relatif).
 * @returns {{ principale: string[], laterale: string[] }}
 */
export function colonnesEspace(plan = {}) {
  const ordre = Array.isArray(plan.ordre) ? plan.ordre : [];
  const groupes = plan.groupes || {};
  const laterale = (cle) => COLONNE_LATERALE.includes(cle) && groupes[cle] !== "attente";
  return { principale: ordre.filter((cle) => !laterale(cle)), laterale: ordre.filter(laterale) };
}
