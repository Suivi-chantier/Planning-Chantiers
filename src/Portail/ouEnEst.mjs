// src/Portail/ouEnEst.mjs — « Où en est votre projet ? » : accueil de l'espace client (/espace-client).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les données arrivent en
// paramètre (mêmes sections que l'écran : etatSection() de portailVue.mjs) ; la date du jour aussi.
// Façade front : ./ouEnEst.js (réexporte ce module).
//
// Ce que lit le client, pour chaque dossier affiché :
//   - l'étape en cours, expliquée en une ou deux phrases (ce qui se passe maintenant, pour lui) ;
//   - la prochaine étape ;
//   - qui agit : « Votre conseiller s'en occupe » ou « Nous avons besoin de vous : … », avec un lien
//     vers la rubrique concernée (actions à faire, documents à transmettre, informations à compléter).
//
// Le client agit QUAND un élément concret l'attend dans son espace : une tâche visible client non
// faite, une pièce demandée sans dépôt en cours de vérification ni validé, une partie de ses
// informations que son conseiller lui demande de revoir, ou — seulement pendant les étapes où il est
// l'acteur attendu (« acteur » = client dans TEXTES_ETAPES) — une partie de ses informations pas
// encore envoyée. Sinon, c'est son conseiller qui agit.
//
// Tâche 5b : la vue portail_etapes porte aussi client_doit_agir (vrai quand le bureau indique que
// l'étape attend le client ; jamais la valeur interne). Quand une étape en cours le porte et
// qu'aucune tâche, pièce ou information précise n'attend le client, celui-ci lit quand même « Nous
// avons besoin de vous », avec un texte propre à l'étape et un renvoi vers la carte de son conseiller
// si elle est affichée. Colonne absente (ancienne vue) ou fausse : comportement de la tâche 5.
//
// Une impossibilité reste visible : erreur de chargement, étape inconnue, aucune étape en cours,
// dossier terminé ou arrêté ont chacun leur texte ; jamais un code brut, jamais un bloc vide.
import { libelleEtape, ordreEtape, tachesClient, dateFr } from "./portailVue.mjs";
import { SECTIONS, avancementClient } from "./portailChamps.mjs";

/**
 * Textes client, une entrée par étape du parcours Dossier Invest (src/Invest/dossiers/parcours.mjs,
 * contrôlé par scripts/verif-portail-ou-en-est.mjs). Le titre est celui de libelleEtape() (mêmes noms
 * que la liste des étapes de l'écran).
 *   maintenant : ce qui se passe pendant l'étape, pour le client (affiché quand elle est en cours) ;
 *   ensuite    : ce qui l'attend dans cette étape (affiché quand elle est la prochaine) ;
 *   acteur     : qui agit par défaut — "client" (le client a des informations ou des pièces à
 *                fournir) ou "conseiller" ;
 *   attente    : ce que le conseiller attend du client quand le bureau indique que l'étape attend le
 *                client (client_doit_agir) sans tâche ni pièce précise (tâche 5b).
 */
const T = (cle, acteur, maintenant, ensuite, attente) => Object.freeze({ cle, titre: libelleEtape(cle), acteur, maintenant, ensuite, attente });
export const TEXTES_ETAPES = Object.freeze(Object.fromEntries([
  T("signature", "conseiller",
    "Nous finalisons ensemble votre lettre de mission. Elle fixe le cadre de notre accompagnement : dès qu'elle est signée, nous nous mettons au travail pour vous.",
    "Nous signons ensemble votre lettre de mission, qui fixe le cadre de notre accompagnement.",
    "Votre conseiller attend votre retour sur la lettre de mission"),
  T("collecte", "client",
    "Nous faisons connaissance avec votre situation : votre foyer, vos revenus, votre patrimoine et vos objectifs. Ces informations nous permettent de bâtir un projet qui vous ressemble.",
    "Vous nous présentez votre situation et vos objectifs, à votre rythme, directement depuis cet espace.",
    "Votre conseiller attend quelques précisions de votre part sur votre situation"),
  T("documents", "client",
    "Nous rassemblons les justificatifs utiles à votre projet. Chaque document transmis nous fait gagner du temps pour la suite.",
    "Vous nous transmettez les justificatifs utiles, en photo ou en PDF, depuis cet espace.",
    "Votre conseiller attend un ou plusieurs justificatifs de votre part"),
  T("analyse", "conseiller",
    "Votre conseiller étudie en détail votre situation : capacité d'emprunt, fiscalité, épargne disponible. Il revient vers vous avec ses conclusions.",
    "Votre conseiller étudie en détail votre situation financière et fiscale.",
    "Votre conseiller attend une précision de votre part pour finaliser l'étude de votre situation"),
  T("strategie", "conseiller",
    "Votre conseiller construit la stratégie d'investissement adaptée à vos objectifs : type de bien, secteur, budget et façon de détenir votre bien. Il vous la présente et l'ajuste avec vous.",
    "Votre conseiller vous propose une stratégie d'investissement sur mesure, que vous validez ensemble.",
    "Votre conseiller attend votre avis sur la stratégie qu'il vous a présentée"),
  T("recherche", "conseiller",
    "Nous cherchons pour vous les biens qui correspondent à votre stratégie. Nous en étudions beaucoup pour ne vous présenter que ceux qui le méritent vraiment.",
    "Nous recherchons les biens qui correspondent à votre stratégie.",
    "Votre conseiller attend un retour de votre part pour affiner la recherche"),
  T("opportunites", "conseiller",
    "Nous vous présentons les biens sélectionnés pour vous, avec leur étude détaillée. Prenez le temps de les découvrir : votre avis guide la suite.",
    "Nous vous présentons les biens sélectionnés pour vous, avec leur étude détaillée.",
    "Votre conseiller attend votre avis sur les biens qu'il vous a présentés"),
  T("financement", "conseiller",
    "Nous préparons votre dossier de financement et le présentons aux banques pour obtenir de bonnes conditions. Votre conseiller vous tient informé de chaque réponse.",
    "Nous préparons votre dossier de financement et le présentons aux banques.",
    "Votre conseiller attend un retour de votre part pour avancer sur votre financement"),
  T("structuration", "conseiller",
    "Nous mettons en place la façon de détenir votre bien la mieux adaptée à votre projet (en nom propre ou en société), avec les professionnels concernés.",
    "Nous mettons en place la façon de détenir votre bien la mieux adaptée à votre projet.",
    "Votre conseiller attend un retour de votre part pour mettre en place la détention de votre bien"),
  T("acquisition", "conseiller",
    "Nous vous accompagnons jusqu'à la signature chez le notaire : compromis, conditions, rendez-vous. Votre conseiller coordonne chaque intervenant pour vous.",
    "Nous vous accompagnons jusqu'à la signature chez le notaire.",
    "Votre conseiller attend un retour de votre part pour avancer vers la signature"),
  T("suivi", "conseiller",
    "Votre investissement est en place. Nous restons à vos côtés pour la suite : mise en location, travaux éventuels, nouveaux projets.",
    "Nous restons à vos côtés une fois votre investissement en place.",
    "Votre conseiller attend un retour de votre part"),
].map((e) => [e.cle, e])));

/** Texte d'une étape que le portail ne connaît pas encore : lisible, neutre, jamais la clé brute. */
export const ETAPE_INCONNUE = Object.freeze({
  cle: null, titre: "Votre projet suit son cours", acteur: "conseiller",
  maintenant: "Votre conseiller fait avancer votre projet. Il vous tiendra informé ici de chaque nouvelle étape.",
  ensuite: "Votre conseiller vous présentera la suite de votre accompagnement.",
  attente: "Votre conseiller attend un retour de votre part",
});
export const texteEtape = (cle) => TEXTES_ETAPES[cle] ?? ETAPE_INCONNUE;

// Statuts d'étape (valeurs de invest_dossier_etapes.statut). Tout autre statut est « inconnu ».
const ACTIFS = new Set(["en_cours", "en_attente", "bloquee"]);
const FINIS = new Set(["terminee", "non_applicable"]);
const A_VENIR = "a_venir";

/** Rang « au-delà de la dernière étape » : accompagnement terminé ou arrêté. */
const RANG_FIN = 100;

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/**
 * Pièces demandées encore à transmettre : sans dépôt en cours de vérification ni validé (un dépôt refusé est à
 * renvoyer). Seule règle, partagée par « Nous avons besoin de vous » et par le classement des rubriques
 * (rubriquesVue.mjs, tâche 4b du lancement). `pieces` : { etat: "pret", demandees, depots } ; autre état → [].
 */
export function piecesATransmettre(pieces) {
  if (pieces?.etat !== "pret") return [];
  const depots = Array.isArray(pieces.depots) ? pieces.depots : [];
  return (Array.isArray(pieces.demandees) ? pieces.demandees : [])
    .filter((p) => !depots.some((d) => d.piece_cle === p.id && (d.statut === "a_verifier" || d.statut === "accepte")));
}

/** Ce que le client a concrètement à faire (lien vers la rubrique de l'écran). */
function besoinsClient({ dossierId, taches, pieces, infos, aujourdhui, acteurEtape }) {
  const besoins = [];
  const incertain = [];
  // Tâches visibles client non faites (celles du dossier, ou sans dossier).
  if (taches?.etat === "erreur") incertain.push("taches");
  else if (taches?.etat === "ok") {
    const lignes = taches.lignes.filter((t) => t.dossier_id == null || dossierId == null || t.dossier_id === dossierId);
    const { aFaire } = tachesClient(lignes, aujourdhui);
    if (aFaire.length) {
      const retard = aFaire.filter((t) => t.enRetard).length;
      besoins.push({ cle: "taches", ancre: "pc-taches", lien: "Voir ce qui vous concerne",
        texte: `${pluriel(aFaire.length, "action vous attend", "actions vous attendent")}${!retard ? "" : retard === aFaire.length ? ", à faire au plus vite" : ` (dont ${retard} à faire au plus vite)`}` });
    }
  }
  // Pièces demandées : à transmettre tant qu'aucun dépôt n'est en vérification ni validé (un dépôt refusé est à renvoyer).
  if (pieces?.etat === "erreur") incertain.push("pieces");
  else if (pieces?.etat === "pret") {
    const reste = piecesATransmettre(pieces);
    if (reste.length) besoins.push({ cle: "pieces", ancre: "pc-pieces", lien: "Voir les documents demandés",
      texte: `${pluriel(reste.length, "document à nous transmettre", "documents à nous transmettre")}` });
  } else incertain.push("pieces-chargement");
  // Informations : une partie à revoir à la demande du conseiller, toujours ; une partie pas encore
  // envoyée, seulement pendant une étape où le client est l'acteur attendu (collecte, documents).
  if (infos?.etat === "erreur") { if (acteurEtape === "client") incertain.push("infos"); }
  else if (infos?.etat === "pret") {
    const rep = infos.reponses || {};
    const aRevoir = SECTIONS.filter((s) => rep[s.cle]?.statut === "refuse").length;
    const nonEnvoyees = acteurEtape === "client" ? SECTIONS.filter((s) => !["soumis", "valide", "refuse"].includes(rep[s.cle]?.statut)).length : 0;
    if (aRevoir || nonEnvoyees) {
      const morceaux = [];
      if (nonEnvoyees) morceaux.push(pluriel(nonEnvoyees, "partie de vos informations à compléter", "parties de vos informations à compléter"));
      if (aRevoir) morceaux.push(pluriel(aRevoir, "partie à revoir avec votre conseiller", "parties à revoir avec votre conseiller"));
      besoins.push({ cle: "infos", ancre: "pc-infos", lien: "Compléter vos informations", texte: morceaux.join(" et ") });
    }
  } else if (acteurEtape === "client") incertain.push("infos-chargement");
  return { besoins, incertain };
}

/**
 * Qui agit : « client » (au moins un besoin concret), « conseiller », « verification » (une rubrique
 * encore en chargement) ou « inconnu » (une rubrique illisible : on ne prétend pas que rien n'attend).
 */
function quiAgit(params, { silencieuxSansBesoin = false } = {}) {
  const { besoins, incertain } = besoinsClient(params);
  // Tâche 5b : le bureau indique que l'étape attend le client, sans rien de précis dans l'espace.
  if (!besoins.length) for (const e of params.etapesClient || []) {
    besoins.push({ cle: `etape-${e.cle}`, texte: `${texteEtape(e.cle).attente} : n'hésitez pas à le contacter.`,
      ...(params.conseillerAffiche ? { ancre: "pc-conseiller", lien: "Contacter votre conseiller" } : { ancre: null, lien: null }) });
  }
  if (besoins.length) {
    return { acteur: "client", titre: "Nous avons besoin de vous", besoins,
      texte: incertain.some((x) => !x.endsWith("-chargement")) ? "Certaines rubriques n'ont pas pu être vérifiées : regardez aussi plus bas." : "" };
  }
  if (incertain.some((x) => !x.endsWith("-chargement"))) {
    return { acteur: "inconnu", titre: "À vérifier de votre côté", besoins: [],
      texte: "Nous n'avons pas pu vérifier s'il vous reste quelque chose à faire. Consultez les rubriques ci-dessous ou contactez votre conseiller." };
  }
  if (incertain.length) return { acteur: "verification", titre: "Un instant", besoins: [], texte: "Nous vérifions s'il vous reste quelque chose à faire…" };
  if (silencieuxSansBesoin) return null;
  return { acteur: "conseiller", titre: "Votre conseiller s'en occupe", besoins: [],
    texte: "Vous n'avez rien à faire pour le moment : il vous tiendra informé ici." };
}

const prochaineApres = (triees, rang) => {
  const e = triees.find((x) => ordreEtape(x.etape) > rang && x.statut === A_VENIR);
  if (!e) return null;
  const t = texteEtape(e.etape);
  return { cle: e.etape, titre: t.titre, texte: t.ensuite };
};

/** Bloc « Où en est votre projet ? » d'un dossier. */
function blocDossier(d, etapesDossier, ctx) {
  const triees = [...etapesDossier].sort((a, b) => ordreEtape(a.etape) - ordreEtape(b.etape));
  const base = { dossierId: d.id, dossierLibelle: d.libelle || null, enAttente: "", depuis: "", paralleles: [], prochaine: null, rang: null, etapesEnCours: [] };
  const qui = (acteurEtape, opts, etapesClient = []) => quiAgit({ ...ctx, dossierId: d.id, acteurEtape, etapesClient }, opts);

  if (d.statut === "clos") {
    return { ...base, etat: "termine", rang: RANG_FIN, titre: "Votre accompagnement est terminé",
      texte: "Toutes les étapes de votre projet sont terminées. Merci de votre confiance : votre conseiller reste à votre disposition pour vos prochains projets.",
      qui: qui("conseiller", { silencieuxSansBesoin: true }) };
  }
  if (d.statut === "abandonne") {
    return { ...base, etat: "arrete", rang: RANG_FIN, titre: "Votre accompagnement est arrêté",
      texte: "Votre accompagnement a pris fin. Votre conseiller reste à votre disposition pour toute question.",
      qui: qui("conseiller", { silencieuxSansBesoin: true }) };
  }

  const actives = triees.filter((e) => ACTIFS.has(e.statut));
  const pause = d.statut === "suspendu" ? textePause(d.date_reprise_prevue, ctx.aujourdhui) : "";

  if (actives.length) {
    const cur = actives[0];
    const t = texteEtape(cur.etape);
    // Étapes en cours que le bureau indique en attente du client (strictement vrai : colonne absente = non).
    const etapesClient = actives.filter((e) => e.client_doit_agir === true).map((e) => ({ cle: e.etape }))
      .filter((e, i, l) => l.findIndex((x) => texteEtape(x.cle) === texteEtape(e.cle)) === i);
    const connues = actives.filter((e) => TEXTES_ETAPES[e.etape]);
    return { ...base, etat: TEXTES_ETAPES[cur.etape] ? "en_cours" : "inconnu", cle: cur.etape, titre: t.titre, texte: t.maintenant,
      rang: connues.length ? Math.max(...connues.map((e) => ordreEtape(e.etape))) : null,
      etapesEnCours: connues.map((e) => e.etape).filter((x, i, l) => l.indexOf(x) === i),
      depuis: cur.date_debut ? `En cours depuis le ${dateFr(cur.date_debut)}` : "",
      enAttente: pause || (cur.statut === "en_cours" ? ""
        : cur.client_doit_agir === true ? "Cette étape attend un retour de votre part pour avancer."
        : "Cette étape attend un élément pour avancer : votre conseiller vous tient informé."),
      paralleles: actives.slice(1).map((e) => texteEtape(e.etape).titre).filter((x, i, l) => l.indexOf(x) === i && x !== t.titre),
      prochaine: prochaineApres(triees, ordreEtape(cur.etape)),
      derniere: !!TEXTES_ETAPES[cur.etape] && !triees.some((x) => ordreEtape(x.etape) > ordreEtape(cur.etape) && x.statut === A_VENIR),
      qui: qui(t.acteur, undefined, etapesClient) };
  }

  // Aucune étape en cours : terminé, pas encore commencé, entre deux étapes, ou statut inconnu.
  const connus = triees.filter((e) => FINIS.has(e.statut) || e.statut === A_VENIR);
  const inconnus = triees.length - connus.length;
  const finies = triees.filter((e) => FINIS.has(e.statut));
  if (triees.length && inconnus === 0 && finies.length === triees.length) {
    return { ...base, etat: "termine", rang: RANG_FIN, titre: "Toutes les étapes sont terminées",
      texte: "Chaque étape de votre accompagnement est terminée. Merci de votre confiance : votre conseiller reste à votre disposition pour la suite.",
      qui: qui("conseiller", { silencieuxSansBesoin: true }) };
  }
  if (inconnus > 0) {
    return { ...base, etat: "inconnu", titre: ETAPE_INCONNUE.titre, texte: ETAPE_INCONNUE.maintenant, enAttente: pause,
      prochaine: prochaineApres(triees, -1), qui: qui("conseiller") };
  }
  if (!finies.some((e) => e.statut === "terminee")) {
    const p = prochaineApres(triees, -1);
    return { ...base, etat: "pas_commence", rang: -1, titre: "Votre projet va bientôt démarrer",
      texte: "Votre conseiller prépare votre dossier. La première étape s'affichera ici dès qu'elle commencera.", enAttente: pause,
      prochaine: p, qui: qui(p ? texteEtape(p.cle).acteur : "conseiller") };
  }
  const derniereFinie = [...triees].reverse().find((e) => e.statut === "terminee");
  const p = prochaineApres(triees, ordreEtape(derniereFinie.etape));
  return { ...base, etat: "entre_deux", rang: TEXTES_ETAPES[derniereFinie.etape] ? ordreEtape(derniereFinie.etape) + 0.5 : null, titre: "Votre conseiller prépare la suite",
    texte: `L'étape « ${texteEtape(derniereFinie.etape).titre} » est terminée. Votre conseiller prépare la prochaine étape de votre projet.`,
    enAttente: pause, prochaine: p, qui: qui("conseiller") };
}

// Tâche 3c (projet crm-frise-4-phases) : dossier décalé. La vue portail_dossier porte la date de reprise
// prévue du décalage EN COURS (jamais le motif ; nulle pour un décalage déjà repris ou sans date).
//   - sans date (ou date illisible) : le message d'avant, sans aucune date ;
//   - date à venir ou du jour : « en pause, reprise prévue le JJ/MM/AAAA » ;
//   - date passée : la date est rappelée sans rien promettre (« était prévue le … : votre conseiller vous
//     recontacte ») — la reprise reste manuelle côté bureau, le dossier peut rester en pause après la date.
export const TEXTE_PAUSE_SANS_DATE = "Votre accompagnement est en pause pour le moment. Votre conseiller reprendra contact avec vous pour la suite.";
export function textePause(dateReprise, aujourdhui) {
  const date = String(dateReprise ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return TEXTE_PAUSE_SANS_DATE;
  const jour = String(aujourdhui ?? "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(jour) && date < jour) {
    return `Votre accompagnement est en pause. La reprise était prévue le ${dateFr(date)} : votre conseiller vous recontacte pour la suite.`;
  }
  return `Votre accompagnement est en pause, reprise prévue le ${dateFr(date)}. Votre conseiller reprendra contact avec vous pour la suite.`;
}

/**
 * @param dossiers, etapes, taches  sections de l'écran ({ etat: "ok"|"vide"|"erreur", lignes }, etatSection())
 * @param pieces   { etat: "chargement"|"pret"|"erreur", demandees, depots }
 * @param infos    { etat: "chargement"|"pret"|"erreur", reponses }
 * @param aujourdhui  date du jour "AAAA-MM-JJ" (actions déjà attendues)
 * @param conseiller  section de la carte « Votre conseiller » (vue portail_conseiller) : quand elle
 *                    affiche un conseiller, « Nous avons besoin de vous » y renvoie (tâche 5b)
 * @returns liste de blocs (jamais vide). Un bloc :
 *   { etat: "en_cours"|"inconnu"|"entre_deux"|"pas_commence"|"termine"|"arrete"|"indisponible",
 *     titre, texte, depuis, enAttente, paralleles[], prochaine: { titre, texte } | null, derniere,
 *     qui: { acteur: "client"|"conseiller"|"verification"|"inconnu", titre, texte,
 *            besoins: [{ cle, texte, ancre, lien }] (ancre et lien nuls : pas de lien) } | null,
 *     dossierId, dossierLibelle,
 *     rang: position dans le parcours (ordreEtape) — rang de l'étape en cours la plus avancée ; -1 rien de
 *           commencé ; rang de la dernière étape terminée + 0,5 entre deux étapes ; 100 terminé ou arrêté ;
 *           null inconnu (étape inconnue, erreur de lecture),
 *     etapesEnCours: clés connues des étapes en cours (en cours, en attente ou bloquées) }
 *
 * Plusieurs dossiers : la base n'autorise qu'UN dossier non clos par client (index unique
 * invest_dossiers_un_non_clos_par_client) ; les dossiers clos sont l'historique. On montre donc le
 * dossier en cours (ouvert, actif ou en pause). Sans dossier en cours, le plus récent des dossiers
 * terminés ou arrêtés. Si jamais plusieurs dossiers en cours étaient visibles, un bloc par dossier.
 */
export function ouEnEstLeProjet({ dossiers, etapes, taches, pieces, infos, aujourdhui, conseiller } = {}) {
  const conseillerAffiche = conseiller?.etat === "ok" && Array.isArray(conseiller.lignes) && conseiller.lignes.length > 0;
  const ctx = { taches, pieces, infos, aujourdhui, conseillerAffiche };
  if (!dossiers || dossiers.etat === "erreur" || !etapes || etapes.etat === "erreur") {
    return [{ etat: "indisponible", titre: "Où en est votre projet ?", texte: "Impossible d'afficher où en est votre projet pour le moment. Réessayez dans quelques instants ou contactez votre conseiller.",
      depuis: "", enAttente: "", paralleles: [], prochaine: null, qui: null, dossierId: null, dossierLibelle: null, rang: null, etapesEnCours: [] }];
  }
  const lignes = Array.isArray(dossiers.lignes) ? dossiers.lignes : [];
  const etapesDe = (id) => (Array.isArray(etapes.lignes) ? etapes.lignes : []).filter((e) => e.dossier_id === id);
  if (!lignes.length) {
    return [{ etat: "pas_commence", titre: "Votre projet va bientôt démarrer",
      texte: "Votre conseiller prépare votre dossier. Il apparaîtra ici, avec chaque étape de votre accompagnement, dès qu'il sera prêt.",
      depuis: "", enAttente: "", paralleles: [], prochaine: null, dossierId: null, dossierLibelle: null, rang: -1, etapesEnCours: [],
      qui: quiAgit({ ...ctx, dossierId: null, acteurEtape: "conseiller" }) }];
  }
  const enCours = lignes.filter((d) => !["clos", "abandonne"].includes(d.statut));
  const retenus = enCours.length ? enCours
    : [[...lignes].sort((a, b) => String(b.date_ouverture || "").localeCompare(String(a.date_ouverture || "")))[0]];
  return retenus.map((d) => blocDossier(d, etapesDe(d.id), ctx));
}

/**
 * Repère du parcours pour les textes des autres rubriques (tâche 4a du lancement : un texte ne doit pas
 * présupposer une étape qui n'a pas commencé). Lu dans les blocs d'ouEnEstLeProjet(), pour que toutes les
 * rubriques suivent exactement l'étape affichée en haut de page.
 * @returns { connu: false } quand aucune position n'est sûre (erreur, étape inconnue) — les rubriques
 *          gardent alors un texte neutre — sinon { connu: true, rang, enCours: [clés], position } (le dossier
 *          le plus avancé s'il y en a plusieurs), où position[clé d'étape] vaut « avant » (pas encore
 *          commencée), « pendant » (en cours, en attente ou bloquée) ou « apres » (dépassée).
 */
export function repereParcours(blocs) {
  const surs = (Array.isArray(blocs) ? blocs : []).filter((b) => b && typeof b.rang === "number");
  if (!surs.length) return { connu: false, rang: null, enCours: [], position: {} };
  const rang = Math.max(...surs.map((b) => b.rang));
  const enCours = surs.flatMap((b) => b.etapesEnCours || []).filter((x, i, l) => l.indexOf(x) === i);
  const position = Object.fromEntries(Object.keys(TEXTES_ETAPES).map((cle) =>
    [cle, enCours.includes(cle) ? "pendant" : rang < ordreEtape(cle) ? "avant" : "apres"]));
  return { connu: true, rang, enCours, position };
}

/** Vrai quand « Où en est votre projet ? » affiche « Nous avons besoin de vous » (au moins un bloc). */
export const clientAttendu = (blocs) => (Array.isArray(blocs) ? blocs : []).some((b) => b?.qui?.acteur === "client");

/** Vrai quand « Nous avons besoin de vous » demande de compléter ou revoir « Vos informations ». */
export const infosAttendues = (blocs) => (Array.isArray(blocs) ? blocs : [])
  .some((b) => b?.qui?.acteur === "client" && b.qui.besoins.some((x) => x.cle === "infos"));

/** Phrase « rien à faire » de la rubrique « Ce qui vous concerne », cohérente avec le haut de page. */
export const TEXTES_RIEN_A_FAIRE = Object.freeze({
  conseiller: "Rien à faire de votre côté pour le moment : votre conseiller avance pour vous.",
  voirHaut: "Aucune autre action pour le moment. Ce que votre conseiller attend de vous est indiqué en haut de page, dans « Nous avons besoin de vous ».",
  neutre: "Aucune action à faire ici pour le moment.",
});

/**
 * Texte de « Ce qui vous concerne » quand aucune action n'y est listée : jamais « rien à faire » quand le
 * haut de page dit « Nous avons besoin de vous » (pièces, informations, retour attendu), ni quand il n'a
 * pas pu vérifier (« À vérifier de votre côté »).
 */
export function texteRienAFaire(blocs) {
  const qui = (Array.isArray(blocs) ? blocs : []).map((b) => b?.qui?.acteur).filter(Boolean);
  if (qui.includes("client")) return TEXTES_RIEN_A_FAIRE.voirHaut;
  if (qui.some((x) => x !== "conseiller")) return TEXTES_RIEN_A_FAIRE.neutre;
  return TEXTES_RIEN_A_FAIRE.conseiller;
}

export const TEXTES_INFOS = Object.freeze({
  chargement: "Chargement de vos informations…",
  erreur: "Impossible d'afficher vos informations pour le moment. Réessayez dans quelques instants ou contactez votre conseiller.",
  attendu: "Votre conseiller vous demande de compléter ou de revoir ces informations, comme indiqué en haut de page dans « Nous avons besoin de vous ».",
  maintenant: "Facultatif : vous pouvez dès maintenant compléter ces informations, votre conseiller s'en servira pour bâtir votre projet.",
  avantCollecte: `Facultatif pour le moment : votre conseiller vous proposera de compléter ces informations à l'étape « ${libelleEtape("collecte")} ». Vous pouvez aussi commencer dès maintenant, à votre rythme.`,
  facultatif: "Facultatif : vous pouvez compléter ou corriger vos informations à tout moment. Votre conseiller relit chaque envoi.",
  toutEnvoye: "Merci : toutes vos informations ont été envoyées à votre conseiller. Vous pouvez les corriger à tout moment.",
  ouvrirAttendu: "Compléter mes informations",
  ouvrir: "Voir mes informations",
  replier: "Replier mes informations",
});

/**
 * Présentation de la rubrique « Vos informations » (tâche 4a du lancement, I2) : le formulaire est replié par
 * défaut, et la phrase au-dessus suit l'étape réelle et le haut de page, pour ne jamais contredire « Vous
 * n'avez rien à faire pour le moment » :
 *   - « attendu » : le haut de page demande de compléter ou revoir ces informations (infosAttendues) ;
 *   - sinon « facultatif », avec un texte selon l'étape : avant la collecte, pendant une étape où le client
 *     fournit ses informations, après ; toutes les parties envoyées : un remerciement ;
 *   - « chargement » et « erreur » restent distincts (une erreur n'est jamais présentée comme facultative).
 * @param infos  { etat: "chargement"|"pret"|"erreur", reponses }
 * @param blocs  résultat d'ouEnEstLeProjet() (le même que le haut de page)
 * Tâche 4i (décision de Matthieu) : `ouverteParDefaut` vaut vrai EXACTEMENT dans le cas « attendu » (collecte en
 * cours ou partie à revoir : le haut de page dit « Nous avons besoin de vous ») ; faux sinon (facultatif avant la
 * collecte, remerciement quand tout est envoyé, étape inconnue). Erreur et chargement : pas de formulaire.
 * @returns { etat, texte, bouton?, progression?, ouverteParDefaut? } — progression = avancementClient() (même calcul que le formulaire)
 */
export function presentationInfos({ infos, blocs } = {}) {
  if (infos?.etat === "erreur") return { etat: "erreur", texte: TEXTES_INFOS.erreur };
  if (infos?.etat !== "pret") return { etat: "chargement", texte: TEXTES_INFOS.chargement };
  const p = avancementClient(infos.reponses || {});
  const progression = `${p.envoyees} partie${p.envoyees > 1 ? "s" : ""} sur ${p.total} envoyée${p.envoyees > 1 ? "s" : ""}`;
  if (infosAttendues(blocs)) return { etat: "attendu", texte: TEXTES_INFOS.attendu, bouton: TEXTES_INFOS.ouvrirAttendu, progression, ouverteParDefaut: true };
  const fin = { etat: "facultatif", bouton: TEXTES_INFOS.ouvrir, progression, ouverteParDefaut: false };
  if (p.envoyees >= p.total) return { ...fin, texte: TEXTES_INFOS.toutEnvoye };
  const r = repereParcours(blocs);
  if (!r.connu) return { ...fin, texte: TEXTES_INFOS.facultatif };
  if (r.enCours.some((cle) => texteEtape(cle).acteur === "client")) return { ...fin, texte: TEXTES_INFOS.maintenant };
  if (r.position.collecte === "avant") return { ...fin, texte: TEXTES_INFOS.avantCollecte };
  return { ...fin, texte: TEXTES_INFOS.facultatif };
}

/**
 * Tâche 4i : la rubrique « Vos informations » est-elle dépliée ? Le choix du client (il l'a ouverte ou repliée)
 * l'emporte toujours ; tant qu'il n'a rien choisi, c'est l'état par défaut de presentationInfos(). L'écran fige
 * ce défaut dès le premier affichage du formulaire : il ne rouvre ni ne referme jamais la rubrique tout seul
 * (par exemple quand la dernière partie vient d'être envoyée et que le haut de page change).
 * @param choix         true / false si le client (ou l'écran, en figeant le défaut) a tranché ; null sinon
 * @param presentation  résultat de presentationInfos()
 */
export const infosOuvertes = (choix, presentation) =>
  typeof choix === "boolean" ? choix : presentation?.ouverteParDefaut === true;
