// src/Portail/hierarchieVue.mjs — ORGANISATION de l'espace client (/espace-client), tâche 4l du lancement du portail
// (maquettes du 17/12/2026, validées par Matthieu : « Oui, mets en place avec le bouton fixe et la date »).
//
// Ce que le premier écran du téléphone doit dire, dans cet ordre :
//   A. en-tête personnalisé : où en est le projet (phrase construite à partir de l'étape) et date de dernière mise à
//      jour du dossier (jamais inventée) ;
//   B. « À faire de votre côté » : tout ce qui attend le client, chaque ligne avec son bouton ;
//   C. « Votre avancement » : frise, « En ce moment », « Prochaine étape » ; la liste des étapes repliée ;
//   D. « Préparé pour vous » : ce que le conseiller a préparé (seulement ce qui a du contenu) ;
//   E. le conseiller (compact) et les messages ; F. « Vos informations » ; G. actualités courtes ;
//   H. « Bientôt dans votre espace », replié, en dernier.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il ne recalcule rien : il relit les blocs
// d'ouEnEstLeProjet() (même étape, même « qui agit » que le reste de l'écran), l'état de réponse des propositions
// donné par la base (etat_reponse), les messages tels que sectionMessages() les lit, le plan de rubriquesEspace()
// et la date de modification des étapes donnée par la vue portail_etapes (colonne updated_at).
// Façade front : ./hierarchieVue.js.
import { dateFr } from "./portailVue.mjs";

export const TEXTES_HIERARCHIE = Object.freeze({
  aFaireTitre: "À faire de votre côté",
  rien: "Rien à faire pour le moment : votre conseiller s'en occupe.",
  avancementTitre: "Votre avancement",
  toutesEtapes: "Voir toutes les étapes",
  replierEtapes: "Masquer les étapes",
  prepareTitre: "Préparé pour vous",
  repondre: "Répondre",
  lireMessage: "Lire le message",
  lireMessages: "Lire les messages",
  ecrire: "Écrire",
  fermer: "Fermer",
  derniereEtape: "C'est la dernière étape de votre accompagnement.",
  /** « Voir la rubrique à venir » / « Voir les N rubriques à venir ». */
  bientotVoir: (n) => (n > 1 ? `Voir les ${n} rubriques à venir` : "Voir la rubrique à venir"),
  bientotMasquer: "Masquer les rubriques à venir",
  /** Bouton fixe du téléphone : « Contacter Matthieu », ou « Contacter votre conseiller » sans prénom. */
  contacter: (prenom) => (prenom ? `Contacter ${prenom}` : "Contacter votre conseiller"),
});

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
const g = (t) => `«\u00a0${t}\u00a0»`; // guillemets insécables : jamais un « seul en fin de ligne
const liste = (x) => (Array.isArray(x) ? x : []);

/**
 * A. Phrase personnalisée sous « Bonjour … », construite avec les MÊMES blocs que « Votre avancement ».
 *   en cours  : « Votre projet en est à l'étape « X ». Prochaine étape : « Y ». »
 *               (dernière étape : « … C'est la dernière étape de votre accompagnement. »)
 *   autres    : titre du bloc (« Votre projet va bientôt démarrer », « Toutes les étapes sont terminées »…),
 *               suivi de la prochaine étape quand elle est connue.
 * @returns texte, ou null (lecture impossible, aucun bloc) : l'écran garde alors sa phrase générique, jamais un
 *          faux résultat.
 */
export function phraseSituation(blocs) {
  const b = liste(blocs)[0];
  if (!b || b.etat === "indisponible" || !b.titre) return null;
  const suite = b.prochaine?.titre ? ` Prochaine étape\u00a0: ${g(b.prochaine.titre)}.` : "";
  if (b.etat === "en_cours") {
    return `Votre projet en est à l'étape ${g(b.titre)}.${suite || (b.derniere ? ` ${TEXTES_HIERARCHIE.derniereEtape}` : "")}`;
  }
  return `${String(b.titre).replace(/[.\s]+$/, "")}.${suite}`;
}

const JOUR_PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * A. « Dernière mise à jour le JJ/MM/AAAA » : la date de modification la plus récente parmi les étapes VISIBLES du
 * dossier montré (celui des blocs ; la vue portail_etapes ne renvoie que les dossiers montrés au client), jour de
 * Paris. Aucune date lisible (colonne absente, base pas encore à jour, lecture impossible) : null, rien n'est
 * affiché — jamais une date inventée ni la date du jour.
 * @param etapes  section de l'écran ({ etat, lignes }) ; chaque ligne peut porter updated_at (horodatage ISO).
 * @param blocs   résultat d'ouEnEstLeProjet() : limite aux dossiers affichés (facultatif).
 */
export function derniereMiseAJour(etapes, blocs) {
  if (etapes?.etat !== "ok" || !Array.isArray(etapes.lignes)) return null;
  const montres = new Set(liste(blocs).map((b) => b?.dossierId).filter(Boolean));
  const t = etapes.lignes
    .filter((e) => !montres.size || montres.has(e?.dossier_id))
    // Postgres renvoie des microsecondes : on garde les millisecondes, que tout navigateur sait lire.
    .map((e) => (typeof e?.updated_at === "string" ? Date.parse(e.updated_at.replace(/(\.\d{3})\d+/, "$1")) : NaN))
    .filter(Number.isFinite);
  if (!t.length) return null;
  return `Dernière mise à jour le ${dateFr(JOUR_PARIS.format(new Date(Math.max(...t))))}`;
}

/**
 * B. Bloc « À faire de votre côté ».
 *   - ce que « qui agit » demande au client (pièces, informations à compléter quand l'étape le demande, actions,
 *     étape qui attend un retour) : lignes déjà écrites par ouEnEst.mjs, avec leur bouton ;
 *   - une proposition qui attend sa réponse (etat_reponse lu en base) ;
 *   - un nouveau message du conseiller (pas encore lu par le client).
 * @returns { etat: "a_faire", lignes: [{ cle, texte, ancre, lien }], note: { etat, texte } | null }
 *        | { etat: "inconnu" | "verification", texte }   on ne sait pas : jamais « rien à faire »
 *        | { etat: "rien", texte }                         le conseiller s'en occupe
 *        | { etat: "aucun" }                               accompagnement terminé ou arrêté : pas de bloc
 */
export function aFaireClient({ blocs = [], propositions, messages } = {}) {
  const lignes = [];
  for (const b of liste(blocs)) {
    if (b?.qui?.acteur === "client") for (const x of liste(b.qui.besoins)) if (!lignes.some((l) => l.cle === x.cle)) lignes.push(x);
  }
  const enAttente = (propositions?.etat === "ok" ? liste(propositions.lignes) : []).filter((l) => l?.etat_reponse === "en_attente").length;
  if (enAttente) lignes.push({ cle: "propositions", ancre: "pc-propositions", lien: TEXTES_HIERARCHIE.repondre,
    texte: pluriel(enAttente, "proposition attend votre réponse", "propositions attendent votre réponse") });
  const nonLus = (messages?.etat === "ok" ? liste(messages.lignes) : []).filter((m) => m?.auteur === "profero" && !m.lu_client_le).length;
  if (nonLus) lignes.push({ cle: "messages", ancre: "pc-messages", lien: nonLus > 1 ? TEXTES_HIERARCHIE.lireMessages : TEXTES_HIERARCHIE.lireMessage,
    texte: pluriel(nonLus, "nouveau message de votre conseiller", "nouveaux messages de votre conseiller") });
  const qui = liste(blocs).map((b) => b?.qui).filter(Boolean);
  const inconnu = qui.find((q) => q.acteur === "inconnu");
  const verif = qui.find((q) => q.acteur === "verification");
  const doute = inconnu ? { etat: "inconnu", texte: inconnu.texte } : verif ? { etat: "verification", texte: verif.texte } : null;
  if (lignes.length) return { etat: "a_faire", lignes, note: doute };
  if (doute) return doute;
  if (qui.some((q) => q.acteur === "conseiller")) return { etat: "rien", texte: TEXTES_HIERARCHIE.rien };
  return { etat: "aucun" };
}

/**
 * D. Rubriques regroupées sous « Préparé pour vous », dans cet ordre (seulement celles qui ont du contenu) : les
 * critères de recherche définis ensemble, les biens, les propositions, les documents du conseiller, les nouvelles.
 */
export const PREPARE = Object.freeze(["recherche", "biens", "propositions", "documents", "evenements"]);
/** Rubriques où le client a une action : carte complète juste après « Votre avancement » (le bloc B y renvoie). */
export const ACTIONS = Object.freeze(["pieces", "taches", "infos"]);

/**
 * Répartit le plan de rubriquesEspace() selon l'organisation validée le 17/12/2026. Aucune rubrique n'est perdue :
 * ce qui n'est placé nulle part ailleurs va dans `autres` (affiché juste après « Préparé pour vous »). « projet »
 * (la liste des étapes) est dans « Votre avancement » ; « conseiller » et « messages » ont leur place fixe.
 * Une rubrique en erreur reste visible : elle est dans `actions` (groupe « attente ») ou dans `prepare` / `autres`.
 * @returns {{ actions: string[], prepare: string[], infos: string[], autres: string[], actualites: boolean }}
 */
export function hierarchieEspace(plan = {}) {
  const ordre = liste(plan.ordre);
  const groupes = plan.groupes || {};
  const actions = ACTIONS.filter((c) => ordre.includes(c) && groupes[c] === "attente");
  const prepare = PREPARE.filter((c) => ordre.includes(c) && (groupes[c] === "contenu" || groupes[c] === "attente"));
  const infos = ordre.includes("infos") && !actions.includes("infos") ? ["infos"] : [];
  const places = new Set([...actions, ...prepare, ...infos, "projet", "conseiller", "messages", "actualites"]);
  return { actions, prepare, infos, autres: ordre.filter((c) => !places.has(c)), actualites: ordre.includes("actualites") };
}

/** Prénom affiché sur le bouton fixe : premier mot du nom du conseiller ; vide si inconnu (texte générique). */
export function prenomConseiller(nom) {
  const mot = String(nom ?? "").trim().split(/\s+/)[0] || "";
  return /\p{L}/u.test(mot) ? mot : "";
}
