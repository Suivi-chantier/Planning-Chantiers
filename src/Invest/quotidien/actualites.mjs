// src/Invest/quotidien/actualites.mjs — page « Actualités immobilières » de l'espace Invest (décision de Matthieu du
// 14/12/2026 : l'onglet Quotidien quitte les Réglages pour la barre principale, visible de tous les rôles Invest).
// MODULE PUR : aucun accès Supabase, aucune horloge, aucun effet de bord ; la lecture des tables invest_quotidien_* et
// l'instant « maintenant » arrivent en paramètre. Façade front : ./actualites.js. Chargement : Actualites.jsx ;
// affichage : ActualitesEcran.jsx.
//
// Invariant « une impossibilité reste visible » : chaque situation a son propre état, jamais confondu avec une autre —
//   chargement · base_pas_a_jour (collecte pas encore installée) · erreur (lecture impossible) · jamais (aucun passage)
//   · interrompu (dernier passage commencé et jamais terminé) · en_cours · en_retard (> 4 jours ouvrés sans passage)
//   · aucune_nouveaute (passage réussi, rien de nouveau dans les sources lues) · actualites (éléments à afficher).
// Le nombre de sources NON LUES au dernier passage (échec, non configurée, absente) est toujours indiqué, sans détail
// technique : le détail (motifs, clés) reste dans le panneau des administrateurs (CollecteQuotidien.jsx).
// Les éléments collectés ne sont PAS des articles : résumés tels que publiés par les sources officielles.
//
// Marché et presse (décision de Matthieu du 14/12/2026), lus à part et affichés en blocs distincts :
//   - encart « Marché immobilier » : dernière valeur de chaque indicateur INSEE (une source par série) ; une série en
//     échec au dernier passage est signalée sur sa ligne, sans masquer les autres ;
//   - « La presse immobilière » (presse nationale) : cartes titre + journal + date + visuel de l'éditeur (ou visuel
//     neutre Profero) ; jamais de texte d'article. Pas de rubrique locale (Le Monde et Google Actualités retirés le
//     14/12/2026 pour leurs conditions d'utilisation).
// États distincts de chaque bloc : lecture impossible (erreur) ≠ journaux non lus au dernier passage (source en panne)
// ≠ pas encore collecté ≠ rien de nouveau cette semaine.
//
// Taux (décision de Matthieu du 14/12/2026) : encart « Taux du mois » = Observatoire Crédit Logement / CSA (publication
// la plus récente, en premier) puis Banque de France via la BCE, chacun avec sa source et son mois ; encart « Euribor 3
// mois » = moyenne mensuelle BCE et sa variation, avec un bouton vers le site officiel de l'EMMI pour le taux du jour
// (licence EMMI : aucune valeur quotidienne n'est lue ni recopiée). Encart absent si la source n'a jamais rien donné ;
// lecture impossible = message d'erreur ; source en échec au dernier passage = signalée sur sa ligne.
import { SOURCES_QUOTIDIEN, RUBRIQUES_QUOTIDIEN, LONGUEURS, sourceParId, nettoyerTexte, lienAbsolu, jourParis, ajouterJours, estJourOuvre,
  familleSource, imageSure, titreNormalise } from "./quotidienCollecte.mjs";

export const PAGE_ACTUALITES = "actualites";
export const FENETRE_SEMAINE_JOURS = 7;
export const RETARD_JOURS_OUVRES = 4;
export const INTERRUPTION_MINUTES = 15;

export const LIBELLES_RUBRIQUES = {
  taux: "Taux",
  conditions_bancaires: "Conditions bancaires",
  lois: "Lois et réglementation",
  fiscalite: "Fiscalité",
  jurisprudence: "Jurisprudence",
  marche: "Marché",
};

export const TEXTES_ACTUALITES = {
  titre: "Actualités immobilières",
  sousTitre: "Taux, banques, lois, fiscalité, jurisprudence et marché, lus chaque jour ouvré dans les sources officielles, avec les titres de la presse immobilière.",
  avertissement: "Sources officielles, résumés tels que publiés. Les articles rédigés par Profero arriveront plus tard.",
  chargement: "Chargement des actualités…",
  baseNonAJour: "La collecte des actualités n'est pas encore installée. Les actualités apparaîtront ici dès sa mise en service.",
  erreur: "Impossible de lire les actualités pour le moment. Cela ne veut pas dire qu'il n'y en a pas : réessayez dans un instant ou prévenez un administrateur.",
  jamais: "La collecte n'a pas encore eu lieu. Premier passage prévu un jour ouvré à 6 h 15 (heure de Paris).",
  aucuneNouveaute: "Aucune nouvelle actualité dans les sources lues.",
  sectionEdition: "Édition du",
  sectionSemaine: "Plus tôt cette semaine",
  weekEnd: "week-end",
  dateInconnue: "Date de publication non indiquée par la source",
  panneauAdmin: "État des sources (administrateurs)",
  tauxTitre: "Taux du mois",
  tauxMentionBdf: "Source : Banque de France, publiée par la BCE — environ deux mois de décalage",
  tauxErreur: "Taux du mois : lecture impossible pour le moment (cela ne veut pas dire qu'il n'y a pas de nouvelle valeur).",
  tauxMentionCreditLogement: "Source : Observatoire Crédit Logement / CSA",
  tauxEchec: "lecture impossible au dernier passage (source indisponible)",
  tauxDerniere: "dernière valeur connue",
  euriborTitre: "Euribor 3 mois",
  euriborMention: "Taux de référence des crédits marchands de biens — moyenne mensuelle, source BCE",
  euriborBouton: "Euribor du jour (site officiel EMMI)",
  euriborNote: "Taux quotidien consultable sur le site de l'EMMI (inscription gratuite, 24 h de décalage)",
  euriborErreur: "Euribor 3 mois : lecture impossible pour le moment (cela ne veut pas dire qu'il n'y a pas de nouvelle valeur).",
  marcheTitre: "Marché immobilier",
  marcheMention: "Source : INSEE (indices trimestriels ou mensuels, publiés avec plusieurs semaines de décalage)",
  marcheErreur: "Marché immobilier : lecture impossible pour le moment (cela ne veut pas dire qu'il n'y a pas de nouvelle valeur).",
  marcheEchec: "lecture impossible au dernier passage (source indisponible)",
  marcheDerniere: "dernière valeur connue",
  marcheJamais: "pas encore collecté",
  marcheAucune: "série lue, aucune valeur enregistrée pour le moment",
  presseTitre: "La presse immobilière",
  presseAvertissement: "Titres et liens vers les journaux ; aucun texte d'article n'est repris. Pour l'équipe Profero uniquement.",
  presseErreur: "Lecture impossible pour le moment (cela ne veut pas dire qu'il n'y a pas de titres).",
  presseJamais: "Pas encore collecté : premier passage prévu un jour ouvré à 6 h 15 (heure de Paris).",
  presseVide: "Rien de nouveau cette semaine dans les journaux lus.",
  presseToutEnPanne: "Aucun journal n'a pu être lu lors du dernier passage : les titres manquent (sources indisponibles).",
  journalInconnu: "journal non indiqué",
  presseVoirPlus: "Voir plus d'articles",
  pressePlafond: (n) => `Seuls les ${n} titres les plus récents ont pu être lus : des titres plus anciens de la semaine ne sont pas affichés.`,
  elementsPlafond: (n) => `Seules les ${n} actualités les plus récentes ont pu être lues : d'autres actualités de la semaine ne sont pas affichées.`,
};
/**
 * Presse (14/12/2026) : les cartes s'affichent par TRANCHES de 30 ; le bouton « Voir plus d'articles » affiche la tranche
 * suivante (rien n'est perdu en silence). PRESSE_MAX = taille d'une tranche (nom gardé pour les appels existants).
 */
export const PRESSE_MAX = 30;
export const PRESSE_TRANCHE = PRESSE_MAX;
/**
 * Plafonds de LECTURE en base (Actualites.jsx). Une lecture qui renvoie autant de lignes que son plafond a peut-être
 * laissé des lignes de côté : la page le dit (pressePlafond, elementsPlafond), jamais en silence.
 */
export const LECTURE_PRESSE_MAX = 300;
export const LECTURE_ELEMENTS_MAX = 200;
/** Plafond atteint ? `lecture` = { data, error, limite } ; limite absente = pas de plafond connu. */
export const plafondAtteint = (lecture) => Number.isInteger(lecture?.limite) && lecture.limite > 0 && Array.isArray(lecture?.data) && lecture.data.length >= lecture.limite;
/**
 * Cartes affichées d'un bloc de presse avec `nbVisibles` cartes demandées (multiple de la tranche, fourni par l'écran).
 * → { cartes, restantes, bouton } ; bouton = null quand tout est affiché, sinon { libelle, suivant } (suivant = nouveau
 * nombre de cartes visibles après un clic : une tranche de plus).
 */
export function cartesAffichees(bloc, nbVisibles = PRESSE_TRANCHE) {
  const toutes = Array.isArray(bloc?.cartes) ? bloc.cartes : [];
  const n = Number.isInteger(nbVisibles) && nbVisibles > 0 ? nbVisibles : PRESSE_TRANCHE;
  const cartes = toutes.slice(0, n), restantes = toutes.length - cartes.length;
  return { cartes, restantes, bouton: restantes > 0
    ? { libelle: `${TEXTES_ACTUALITES.presseVoirPlus} (${restantes} restant${restantes > 1 ? "s" : ""})`, suivant: n + PRESSE_TRANCHE } : null };
}
/** Site officiel de l'EMMI (administrateur de l'Euribor) : simple lien, aucune donnée n'y est lue. */
export const EMMI_EURIBOR_URL = "https://www.emmi-benchmarks.eu/benchmarks/euribor/rate/";
/** Sources de l'encart « Taux du mois », dans l'ordre d'affichage (la publication la plus récente en premier). */
export const SOURCES_TAUX_DU_MOIS = ["credit_logement_csa", "banque_de_france"];
export const SOURCE_EURIBOR = "bce_euribor_trois_mois";
/** Sources lues à part pour les encarts de taux (lecture `taux` de la page, sans fenêtre). */
export const SOURCES_ENCARTS_TAUX = [...SOURCES_TAUX_DU_MOIS, SOURCE_EURIBOR];

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const jourFr = (j) => (j ? String(j).split("-").reverse().join("/") : "");
const jourLong = (j) => { if (!j) return ""; const d = new Date(`${j}T12:00:00Z`); return Number.isNaN(d.getTime()) ? jourFr(j) : `${JOURS[d.getUTCDay()]} ${jourFr(j)}`; };
const dateHeure = (ts) => {
  const d = new Date(String(ts ?? ""));
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d).replace(" ", " à ").replace(":", " h ");
};
const tableAbsente = (e) => ["42P01", "PGRST205"].includes(String(e?.code || "")) || (/invest_quotidien_/.test(String(e?.message || "")) && /does not exist|could not find|schema cache/i.test(String(e?.message || "")));

/** Vrai pour le rôle administrateur Invest (et ses variantes historiques « Admin », « Super Admin »). */
export function estAdministrateurInvest(role) {
  const r = String(role || "").trim().replace(/\s+/g, "_").toLowerCase();
  return r === "admin" || r === "super_admin" || r === "administrateur";
}

/** Jours ouvrés (lundi-vendredi) strictement après `depuis` et jusqu'à `jusqua` inclus. */
export function joursOuvresEntre(depuis, jusqua) {
  if (!depuis || !jusqua || jusqua <= depuis) return 0;
  let n = 0;
  for (let j = ajouterJours(depuis, 1); j <= jusqua && n < 400; j = ajouterJours(j, 1)) if (estJourOuvre(j)) n++;
  return n;
}

/** Premier jour de la fenêtre lue par la page (édition comprise), à partir de l'instant fourni par l'écran. */
export function debutFenetre(maintenant) {
  const auj = jourParis(maintenant);
  return auj ? ajouterJours(auj, -FENETRE_SEMAINE_JOURS) : null;
}

/** Nombre de sources non lues au passage `p` (échec, non configurée, ou absente d'un passage terminé alors qu'elle a déjà été collectée). */
export function sourcesNonLues(p, collectes) {
  if (!p) return 0;
  const ici = (collectes || []).filter((c) => c.passage_id === p.id);
  return SOURCES_QUOTIDIEN.filter((s) => {
    const c = ici.find((x) => x.source_id === s.id);
    // Absente d'un passage terminé : non lue — sauf source jamais collectée (ajoutée après ce passage).
    if (!c) return p.statut === "termine" && (collectes || []).some((x) => x.source_id === s.id);
    return c.statut !== "reussie";
  }).length;
}

const ligneNonLues = (n) => (n > 0
  ? `${n} source${n > 1 ? "s" : ""} sur ${SOURCES_QUOTIDIEN.length} n'${n > 1 ? "ont" : "a"} pas pu être lue${n > 1 ? "s" : ""} lors du dernier passage (indisponible${n > 1 ? "s" : ""} ou pas encore configurée${n > 1 ? "s" : ""}).`
  : "");

/** Regroupe des éléments par rubrique, dans l'ordre des rubriques de la skill. */
export function grouperParRubrique(elements) {
  return RUBRIQUES_QUOTIDIEN.map((r) => ({ rubrique: r, libelle: LIBELLES_RUBRIQUES[r], elements: elements.filter((e) => e.rubrique === r) }))
    .filter((g) => g.elements.length > 0);
}

function versElement(e) {
  const source = sourceParId(e.source_id);
  const titre = nettoyerTexte(e.titre, LONGUEURS.titre);
  const lien = lienAbsolu(e.lien);
  if (!titre || !lien) return null;
  const rubrique = RUBRIQUES_QUOTIDIEN.includes(e.rubrique) ? e.rubrique : (source?.rubrique || null);
  if (!rubrique) return null;
  return {
    titre, lien, rubrique,
    resume: nettoyerTexte(e.resume, LONGUEURS.resume) || "",
    source: source?.nom || nettoyerTexte(e.source_id, 60),
    date: e.date_publication ? jourFr(e.date_publication) : null, // null : affiché « date de publication non indiquée par la source »
    weekEnd: e.periode === "week_end",
    edition: e.edition || null,
  };
}

/** État d'une source au passage `p` : reussie, echec (statut ≠ reussie, ou absente d'un passage terminé alors qu'elle a déjà été lue), jamais. */
export function etatSourceAuPassage(source, collectes, p) {
  const lignes = (collectes || []).filter((c) => c.source_id === source.id);
  const ici = p ? lignes.find((c) => c.passage_id === p.id) : null;
  return ici ? (ici.statut === "reussie" ? "reussie" : "echec") : (!lignes.length ? "jamais" : (p?.statut === "termine" ? "echec" : "reussie"));
}

/** Lignes d'une source, la plus récente d'abord (édition puis clé décroissantes : la clé finit par le mois « AAAA-MM »). */
const plusRecentes = (lignes, id) => lignes.filter((e) => e && e.source_id === id)
  .sort((a, b) => String(b.edition || "").localeCompare(String(a.edition || "")) || String(b.cle || "").localeCompare(String(a.cle || "")));

/** Valeur d'une source de taux pour un encart : { id, source, titre?, lien?, resume?, alerte, ton } ou null (rien à montrer). */
function ligneTaux(id, lignes, collectes, p) {
  const T = TEXTES_ACTUALITES;
  const src = sourceParId(id);
  if (!src) return null;
  const el = plusRecentes(lignes, id).map(versElement).find(Boolean) || null;
  const etat = etatSourceAuPassage(src, collectes, p);
  if (!el && etat !== "echec") return null; // jamais collectée (ou rien de lisible) : pas de ligne
  const alerte = etat === "echec" ? (el ? `${T.tauxEchec} — ${T.tauxDerniere}` : T.tauxEchec) : null;
  return { id, source: src.nom, ...(el ? { titre: el.titre, lien: el.lien, resume: el.resume } : {}), alerte, ton: etat === "echec" ? "erreur" : "neutre" };
}

/**
 * Encart « Taux du mois » (décisions de Matthieu du 14/12/2026) : Observatoire Crédit Logement / CSA puis Banque de
 * France via la BCE, le dernier élément de chacune. `lectureTaux` = {data, error} : éléments des sources de taux lus à
 * part (sans fenêtre : une statistique mensuelle n'est collectée qu'une fois par mois) ; `elements` = éléments de la
 * semaine (repli). Retour : null si aucune ligne ; { erreur } si la lecture a échoué (jamais confondu avec « pas de
 * taux ») ; sinon { lignes: [{ id, source, titre?, lien?, resume?, mention, alerte, ton }] }. Une source en échec au
 * dernier passage reste visible sur sa ligne (avec sa dernière valeur connue s'il y en a une).
 */
export function tauxDuMois(lectureTaux, elements = [], collectes = [], p = null) {
  if (lectureTaux?.error) return { erreur: TEXTES_ACTUALITES.tauxErreur };
  const toutes = [...(Array.isArray(lectureTaux?.data) ? lectureTaux.data : []), ...(Array.isArray(elements) ? elements : [])];
  const lignes = SOURCES_TAUX_DU_MOIS.map((id) => ligneTaux(id, toutes, collectes, p)).filter(Boolean)
    .map((l) => ({ ...l, mention: l.id === "banque_de_france" ? TEXTES_ACTUALITES.tauxMentionBdf : TEXTES_ACTUALITES.tauxMentionCreditLogement }));
  return lignes.length ? { lignes } : null;
}

/**
 * Encart « Euribor 3 mois » (décision de Matthieu du 14/12/2026) : moyenne mensuelle publiée par la BCE et sa variation,
 * la mention de référence, un bouton vers le site officiel de l'EMMI (taux du jour : aucune valeur quotidienne lue ni
 * recopiée) et sa note. Retour : null si la lecture n'est pas demandée ou si l'Euribor n'a jamais été collecté ;
 * { erreur } si la lecture a échoué ; sinon { titre?, lien?, resume?, alerte, ton, mention, bouton: { libelle, url }, note }.
 */
export function euriborTroisMois(lectureTaux, collectes = [], p = null) {
  const T = TEXTES_ACTUALITES;
  if (lectureTaux === undefined) return null;
  if (!lectureTaux || lectureTaux.error) return { erreur: T.euriborErreur };
  const l = ligneTaux(SOURCE_EURIBOR, Array.isArray(lectureTaux.data) ? lectureTaux.data : [], collectes, p);
  if (!l) return null;
  return { ...l, mention: T.euriborMention, bouton: { libelle: T.euriborBouton, url: EMMI_EURIBOR_URL }, note: T.euriborNote };
}

/**
 * État de la page. `lecture` = { passages: {data, error}, collectes: {data, error}, elements: {data, error} }
 * (undefined pendant le chargement), plus `taux` facultatif ({data, error} : dernier élément de la rubrique taux) ;
 * `maintenant` (Date ou ISO) est fourni par l'écran.
 * Retour : { etat, ton, titre, entete: [lignes], nonLues, taux, sections: [{ titre, groupes: [{ rubrique, libelle, elements }] }] }.
 * L'élément montré dans l'encart « Taux du mois » n'est pas répété dans les sections.
 */
export function etatActualites(lecture, maintenant) {
  const T = TEXTES_ACTUALITES;
  const base = { titre: T.titre, entete: [], nonLues: 0, taux: null, euribor: null, sections: [] };
  if (lecture === undefined) return { ...base, etat: "chargement", ton: "neutre", entete: [T.chargement] };
  const parts = ["passages", "collectes", "elements"].map((k) => lecture?.[k]);
  const err = parts.map((p) => (!p ? { message: "lecture absente" } : p.error)).find(Boolean);
  if (err) return tableAbsente(err)
    ? { ...base, etat: "base_pas_a_jour", ton: "attention", entete: [T.baseNonAJour] }
    : { ...base, etat: "erreur", ton: "erreur", entete: [T.erreur] };
  const passages = Array.isArray(lecture.passages.data) ? lecture.passages.data : [];
  const collectes = Array.isArray(lecture.collectes.data) ? lecture.collectes.data : [];
  const p = passages[0];
  if (!p) return { ...base, etat: "jamais", ton: "neutre", entete: [T.jamais] };

  const aujourdhui = jourParis(maintenant);
  const debut = aujourdhui ? ajouterJours(aujourdhui, -FENETRE_SEMAINE_JOURS) : null;
  // Sections : sources officielles seulement (presse et indicateurs ont leurs propres blocs).
  const bruts = (Array.isArray(lecture.elements.data) ? lecture.elements.data : [])
    .filter((e) => !debut || !e.edition || e.edition >= debut)
    .filter((e) => familleSource(sourceParId(e.source_id)) === "officielle");
  const elements = bruts.map(versElement).filter(Boolean);
  const taux = tauxDuMois(lecture.taux, bruts, collectes, p);
  const euribor = euriborTroisMois(lecture.taux, collectes, p);
  const duJour = elements.filter((e) => e.edition === p.edition);
  const avant = elements.filter((e) => e.edition !== p.edition);
  const dansEncart = new Set((taux?.lignes || []).filter((l) => l.titre).map((l) => `${l.lien}\n${l.titre}`));
  const horsEncart = (liste) => liste.filter((e) => !dansEncart.has(`${e.lien}\n${e.titre}`));
  const sections = [];
  if (horsEncart(duJour).length) sections.push({ titre: `${T.sectionEdition} ${jourLong(p.edition)}`, groupes: grouperParRubrique(horsEncart(duJour)) });
  if (horsEncart(avant).length) sections.push({ titre: T.sectionSemaine, groupes: grouperParRubrique(horsEncart(avant)) });

  const nonLues = sourcesNonLues(p, collectes);
  const minutes = (new Date(maintenant).getTime() - new Date(p.debut_le).getTime()) / 60000;
  const dernierJour = jourParis(p.debut_le) || p.edition;
  const retard = joursOuvresEntre(dernierJour, aujourdhui) > RETARD_JOURS_OUVRES;
  const entete = [];
  let etat, ton;
  if (p.statut === "en_cours" && minutes > INTERRUPTION_MINUTES) {
    etat = "interrompu"; ton = "erreur";
    entete.push(`Le dernier passage de la collecte (commencé le ${dateHeure(p.debut_le)}) a été interrompu : certaines sources n'ont pas été lues. Les actualités ci-dessous peuvent être incomplètes.`);
  } else if (p.statut === "en_cours") {
    etat = "en_cours"; ton = "info";
    entete.push(`Collecte en cours (commencée le ${dateHeure(p.debut_le)}). Actualisez dans quelques minutes.`);
  } else if (retard) {
    // En retard : on ne dit PAS « aucune nouvelle actualité » — on ne sait pas ce qui a été publié depuis.
    etat = "en_retard"; ton = "erreur";
    entete.push(`Dernier passage : ${dateHeure(p.debut_le)}.`);
  } else if (duJour.length === 0) {
    etat = "aucune_nouveaute"; ton = "neutre";
    entete.push(`${T.aucuneNouveaute.replace(/\.$/, "")} lors du passage du ${dateHeure(p.debut_le)}.`);
  } else {
    etat = "actualites"; ton = "neutre";
    entete.push(`Dernier passage : ${dateHeure(p.debut_le)}.`);
  }
  if (retard) {
    ton = "erreur";
    entete.unshift(`Collecte en retard : aucun passage depuis le ${jourLong(dernierJour)}, soit plus de ${RETARD_JOURS_OUVRES} jours ouvrés. Les actualités récentes manquent ; un administrateur est à prévenir.`);
  }
  if (p.statut === "termine" && nonLues > 0) {
    entete.push(ligneNonLues(nonLues));
    if (ton === "neutre") ton = "attention";
  }
  // Plafond de lecture des actualités officielles atteint : des actualités de la semaine peuvent manquer. Visible.
  if (plafondAtteint(lecture.elements)) {
    entete.push(T.elementsPlafond(lecture.elements.limite));
    if (ton === "neutre") ton = "attention";
  }
  const marche = marcheImmobilier(lecture.indicateurs, collectes, p);
  const presse = blocPresse(lecture.presse, collectes, p, "presse", debut);
  return { ...base, etat, ton, entete, nonLues, taux, euribor, sections, marche, presse };
}

/**
 * État de chaque source d'une famille au passage `p` : reussie, echec (non lue à ce passage alors qu'elle l'a déjà
 * été, ou statut ≠ reussie), jamais (aucune collecte connue : source ajoutée après le dernier passage).
 */
export function etatsFamille(famille, collectes, p) {
  return SOURCES_QUOTIDIEN.filter((s) => familleSource(s) === famille).map((s) => ({ source: s, etat: etatSourceAuPassage(s, collectes, p) }));
}

/**
 * Encart « Marché immobilier » : dernière valeur de chaque indicateur INSEE (`lectureIndicateurs` = {data, error},
 * sans fenêtre : une valeur trimestrielle n'est collectée qu'une fois). Une ligne par série, dans l'ordre du
 * catalogue : valeur (titre, lien, résumé de l'INSEE), et, si la série n'a pas pu être lue au dernier passage, la
 * mention « lecture impossible au dernier passage » — jamais confondue avec « pas de nouvelle valeur ».
 * Retour : null (lecture non demandée), { erreur }, ou { mention, lignes: [{ id, nom, titre?, lien?, resume?, alerte? }] }.
 */
export function marcheImmobilier(lectureIndicateurs, collectes = [], p = null) {
  const T = TEXTES_ACTUALITES;
  if (lectureIndicateurs === undefined) return null;
  if (!lectureIndicateurs || lectureIndicateurs.error) return { erreur: T.marcheErreur };
  const rows = (Array.isArray(lectureIndicateurs.data) ? lectureIndicateurs.data : [])
    .slice().sort((a, b) => String(b.edition || "").localeCompare(String(a.edition || "")) || String(b.cle || "").localeCompare(String(a.cle || "")));
  const lignes = etatsFamille("indicateur", collectes, p).map(({ source, etat }) => {
    const r = rows.find((x) => x.source_id === source.id);
    const titre = r ? nettoyerTexte(r.titre, LONGUEURS.titre) : "", lien = r ? lienAbsolu(r.lien) : "";
    const valeur = titre && lien ? { titre, lien, resume: nettoyerTexte(r.resume, LONGUEURS.resume) || "" } : null;
    const alerte = etat === "echec" ? (valeur ? `${T.marcheEchec} — ${T.marcheDerniere}` : T.marcheEchec)
      : !valeur ? (etat === "jamais" ? T.marcheJamais : T.marcheAucune) : null;
    return { id: source.id, nom: source.serie?.libelle || source.nom, ...(valeur || {}), alerte, ton: etat === "echec" ? "erreur" : "neutre" };
  });
  return { mention: T.marcheMention, lignes };
}

/**
 * Bloc de presse (`famille` = « presse ») : TOUTES les cartes des 7 derniers jours lues (affichées par tranches de 30 :
 * cartesAffichees), le même article une seule fois (titre normalisé), plus récentes d'abord. Visuel : adresse https de
 * l'éditeur ou null (visuel neutre). Plafond de lecture atteint (lecture.limite) : une ligne le dit.
 * Retour : null (lecture non demandée), { erreur }, ou { cartes, lignes: [états], ton, vide, tranche, plafond }.
 */
export function blocPresse(lecture, collectes = [], p = null, famille = "presse", debut = null) {
  const T = TEXTES_ACTUALITES;
  if (lecture === undefined) return null;
  if (!lecture || lecture.error) return { erreur: T.presseErreur, cartes: [], lignes: [], ton: "erreur" };
  const vus = new Set();
  const cartes = (Array.isArray(lecture.data) ? lecture.data : [])
    .filter((e) => familleSource(sourceParId(e.source_id)) === famille)
    .filter((e) => !debut || !e.edition || e.edition >= debut)
    .slice().sort((a, b) => String(b.date_publication || "").localeCompare(String(a.date_publication || "")) || String(b.cree_le || "").localeCompare(String(a.cree_le || "")))
    .map((e) => {
      const titre = nettoyerTexte(e.titre, LONGUEURS.titre), lien = lienAbsolu(e.lien);
      if (!titre || !lien) return null;
      const src = sourceParId(e.source_id);
      return { titre, lien, journal: nettoyerTexte(e.journal, LONGUEURS.journal) || src?.journal || T.journalInconnu,
        date: e.date_publication ? jourFr(e.date_publication) : null, image: imageSure(e.image_url), source_id: e.source_id };
    })
    .filter((c) => { if (!c) return false; const k = titreNormalise(c.titre); if (vus.has(k)) return false; vus.add(k); return true; });
  const etats = etatsFamille(famille, collectes, p);
  const enPanne = etats.filter((x) => x.etat === "echec").length, jamais = etats.filter((x) => x.etat === "jamais").length;
  const lignes = [];
  let ton = "neutre";
  if (jamais === etats.length) lignes.push(T.presseJamais);
  else if (enPanne === etats.length - jamais && enPanne > 0) { lignes.push(T.presseToutEnPanne); ton = "erreur"; }
  else if (enPanne > 0) { lignes.push(`${enPanne} journal${enPanne > 1 ? "s" : ""} sur ${etats.length} n'${enPanne > 1 ? "ont" : "a"} pas pu être lu${enPanne > 1 ? "s" : ""} lors du dernier passage (source${enPanne > 1 ? "s" : ""} indisponible${enPanne > 1 ? "s" : ""}).`); ton = "attention"; }
  if (!cartes.length && ton !== "erreur" && jamais < etats.length) lignes.push(T.presseVide);
  const plafond = plafondAtteint(lecture);
  if (plafond) { lignes.push(T.pressePlafond(lecture.limite)); if (ton === "neutre") ton = "attention"; }
  return { cartes, lignes, ton, vide: cartes.length === 0, tranche: PRESSE_TRANCHE, plafond };
}
