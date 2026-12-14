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
import { SOURCES_QUOTIDIEN, RUBRIQUES_QUOTIDIEN, LONGUEURS, sourceParId, nettoyerTexte, lienAbsolu, jourParis, ajouterJours, estJourOuvre } from "./quotidienCollecte.mjs";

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
  sousTitre: "Taux, banques, lois, fiscalité, jurisprudence et marché, lus chaque jour ouvré dans les sources officielles.",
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
};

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

/** Nombre de sources non lues au passage `p` (échec, non configurée, ou absente d'un passage terminé). */
export function sourcesNonLues(p, collectes) {
  if (!p) return 0;
  const ici = (collectes || []).filter((c) => c.passage_id === p.id);
  return SOURCES_QUOTIDIEN.filter((s) => {
    const c = ici.find((x) => x.source_id === s.id);
    if (!c) return p.statut === "termine";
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

/**
 * Encart « Taux du mois » (décision de Matthieu du 14/12/2026) : le dernier élément de la rubrique taux, lu à part
 * (`lectureTaux` = {data, error}, sans limite de fenêtre : une statistique mensuelle n'est collectée qu'une fois par
 * mois) et, à défaut de cette lecture, parmi les éléments de la semaine. Le plus récent = édition puis clé décroissantes
 * (la clé Banque de France finit par le mois « AAAA-MM »). Retour : null si aucun élément taux n'existe ; { erreur }
 * si la lecture a échoué (jamais confondu avec « pas de taux ») ; sinon l'élément et la mention de source.
 */
export function tauxDuMois(lectureTaux, elements = []) {
  if (lectureTaux?.error) return { erreur: TEXTES_ACTUALITES.tauxErreur };
  const lignes = [...(Array.isArray(lectureTaux?.data) ? lectureTaux.data : []), ...(Array.isArray(elements) ? elements : [])]
    .filter((e) => e && e.rubrique === "taux")
    .sort((a, b) => String(b.edition || "").localeCompare(String(a.edition || "")) || String(b.cle || "").localeCompare(String(a.cle || "")));
  for (const e of lignes) {
    const el = versElement(e);
    if (!el) continue;
    const mention = e.source_id === "banque_de_france" ? TEXTES_ACTUALITES.tauxMentionBdf : `Source : ${el.source}`;
    return { titre: el.titre, resume: el.resume, lien: el.lien, source: el.source, mention };
  }
  return null;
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
  const base = { titre: T.titre, entete: [], nonLues: 0, taux: null, sections: [] };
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
  const bruts = (Array.isArray(lecture.elements.data) ? lecture.elements.data : [])
    .filter((e) => !debut || !e.edition || e.edition >= debut);
  const elements = bruts.map(versElement).filter(Boolean);
  const taux = tauxDuMois(lecture.taux, bruts);
  const duJour = elements.filter((e) => e.edition === p.edition);
  const avant = elements.filter((e) => e.edition !== p.edition);
  const horsEncart = (liste) => (taux?.lien ? liste.filter((e) => !(e.lien === taux.lien && e.titre === taux.titre)) : liste);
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
  return { ...base, etat, ton, entete, nonLues, taux, sections };
}
