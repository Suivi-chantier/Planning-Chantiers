// src/Invest/quotidien/quotidienCollecte.mjs — Quotidien immobilier, tâche 15 du projet portail-client-invest :
// catalogue des sources officielles, lecture (parsing) de ce qu'elles renvoient, normalisation des éléments et
// état affiché au bureau. MODULE PUR : aucun accès réseau ni Supabase, aucune horloge, aucun effet de bord ; les
// réponses des sources, la date d'édition et les variables d'environnement arrivent en paramètre. Façade front :
// ./quotidienCollecte.js. Le téléchargement et l'écriture en base sont dans api/_cron/cron-quotidien-collecte.js.
//
// Règles (skill quotidien-immobilier) :
//   - sources officielles pour la matière des articles ; la PRESSE (décision de Matthieu du 14/12/2026) n'est collectée
//     que pour la page interne « Actualités immobilières » des collaborateurs Invest : TITRE + LIEN + nom du journal +
//     visuel fourni par le flux (adresse de l'éditeur, jamais copié chez nous), AUCUN texte d'article (ni description
//     ni résumé du flux : resume toujours null) ; jamais sur le site public ni le portail client ;
//   - UNE SOURCE EN ÉCHEC RESTE VISIBLE : une réponse illisible ou d'un format inattendu est un ÉCHEC avec motif,
//     jamais « rien de nouveau » ; une page d'actualités sans aucune actualité reconnue est un format inattendu ;
//   - une source qui demande une clé absente est « non configurée » (avec la clé manquante), jamais simulée.
// Le week-end n'est pas collecté (passage du lundi au vendredi) : le passage du lundi reprend ce qui a été
// publié depuis le vendredi. Seul un élément PUBLIÉ un samedi ou un dimanche (date de publication, jour de Paris) est
// marqué « week_end » pour le récapitulatif du lundi, quel que soit le jour du passage (correction du 14/12/2026).

export const RUBRIQUES_QUOTIDIEN = ["taux", "conditions_bancaires", "lois", "fiscalite", "jurisprudence", "marche"];
export const STATUTS_COLLECTE = ["reussie", "echec", "non_configuree"];
export const STATUTS_PASSAGE = ["en_cours", "termine"];
export const FENETRE_JOURS = 7;
export const LONGUEURS = { titre: 300, resume: 600, lien: 600, cle: 300, motif: 400, image: 600, journal: 120 };
/**
 * Familles de sources : officielle (matière des articles), presse immobilière nationale, indicateur INSEE, et
 * « reference » (décision de Matthieu du 14/12/2026) : taux de référence affichés dans leurs encarts de la page
 * « Actualités immobilières » (Observatoire Crédit Logement / CSA, Euribor 3 mois), jamais dans les sections
 * d'actualités ni comme matière d'article (l'Observatoire ne figure pas parmi les sources autorisées de la skill).
 */
export const FAMILLES = ["officielle", "presse", "indicateur", "reference"];

const MOTS_IMMOBILIER = /logement|loyer|immobili|construction|b[âa]timent|foncier|habitat|copropri|indice de r[ée]f[ée]rence des loyers|\bIRL\b|\bICC\b|\bILAT\b|permis de construire|mises? en chantier/i;

// Taux des crédits immobiliers : statistique mensuelle de la Banque de France (taux d'intérêt des banques, « MIR »),
// publiée en libre accès, sans clé, par le portail de données de la BCE (décision de Matthieu du 14/12/2026 : remplace
// l'ancienne source à clé, inaccessible). Série relevée en réel le 14/12/2026 : taux annuel moyen des NOUVEAUX crédits à l'habitat
// accordés aux particuliers en France, toutes durées de fixation du taux. Si la série ne renvoie aucune observation, la
// collecte est un ÉCHEC « série introuvable » (jamais « rien de nouveau »).
export const SERIE_BCE_TAUX = {
  code: "MIR.M.FR.B.A2C.A.R.A.2250.EUR.N",
  libelle: "Taux moyen des crédits immobiliers en France",
  page: "https://data.ecb.europa.eu/data/datasets/MIR/MIR.M.FR.B.A2C.A.R.A.2250.EUR.N",
  intro: "Statistique mensuelle de la Banque de France publiée par la BCE",
  descriptif: "taux moyen des nouveaux crédits à l'habitat accordés aux particuliers en France",
};
// Euribor 3 mois (décision de Matthieu du 14/12/2026 : « taux de référence pour les crédits marchands ») : MOYENNE
// MENSUELLE des valeurs quotidiennes publiée par la BCE (série relevée en réel le 14/12/2026, TITLE « Euribor 3-month -
// Historical close, average of observations through period »). La série quotidienne (FM/D.U2…) répond 404 : non
// utilisée. Le taux du jour est publié par l'EMMI sous licence (usage commercial payant) : on n'en lit ni n'en recopie
// rien ; la page renvoie seulement vers le site officiel de l'EMMI (bouton, voir actualites.mjs).
export const SERIE_BCE_EURIBOR = {
  code: "FM.M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA",
  libelle: "Euribor 3 mois, moyenne mensuelle",
  page: "https://data.ecb.europa.eu/data/datasets/FM/FM.M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA",
  intro: "Statistique publiée par la BCE",
  descriptif: "Euribor 3 mois, moyenne mensuelle des valeurs quotidiennes",
};
// Observatoire Crédit Logement / CSA : page d'accueil HTML, sans flux ni API (relevée en réel le 14/12/2026 ;
// https://www.lobservatoirecreditlogement.fr/ redirige vers cette adresse). Lue par parserCreditLogement.
export const PAGE_CREDIT_LOGEMENT = "https://lobservatoire.creditlogement.fr/";
export const OBSERVATIONS_BCE = 3; // les 3 derniers mois : la valeur nouvelle et la précédente pour la variation

// Constructeurs des sources presse et indicateurs (catalogue ci-dessous).
function presse(id, journal, url, site, { generaliste = false } = {}) {
  return { id, nom: `Presse — ${journal}`, famille: "presse", journal, rubrique: "marche", format: "rss_presse", url, site, cles: [], verifie: true,
    filtre: (it) => estDansLeThemePresse(it.titre, { generaliste }).garde };
}
function indicateur(id, idbank, libelle, mode, frequence) {
  return { id, nom: `INSEE — ${libelle}`, famille: "indicateur", rubrique: "marche", format: "insee_sdmx", site: "https://www.insee.fr/", cles: [], verifie: true,
    serie: { idbank, libelle, mode, frequence, page: `https://www.insee.fr/fr/statistiques/serie/${idbank}` } };
}
export const familleSource = (source) => source?.famille || "officielle";
export const estPresse = (source) => familleSource(source) === "presse";

/**
 * Catalogue des sources. `cles` : variables d'environnement (côté Vercel) nécessaires ; vide = source ouverte.
 * `verifie` : format relevé sur la vraie source le 11/12/2026 (true) ou documenté mais non vérifiable sans clé (false).
 */
export const SOURCES_QUOTIDIEN = [
  { id: "banque_de_france", nom: "Banque de France (via BCE) — taux moyen des nouveaux crédits immobiliers aux particuliers", rubrique: "taux", format: "bce_csv",
    site: "https://data.ecb.europa.eu/", cles: [], verifie: true },
  // ── Taux de référence (décision de Matthieu du 14/12/2026), famille « reference » : encarts de la page seulement.
  { id: "credit_logement_csa", nom: "Observatoire Crédit Logement / CSA — taux moyen des crédits immobiliers (publication mensuelle)", famille: "reference",
    rubrique: "taux", format: "html_credit_logement", url: PAGE_CREDIT_LOGEMENT, site: PAGE_CREDIT_LOGEMENT, cles: [], verifie: true },
  { id: "bce_euribor_trois_mois", nom: "BCE — Euribor 3 mois, moyenne mensuelle", famille: "reference", rubrique: "taux", format: "bce_csv",
    serie: SERIE_BCE_EURIBOR, site: "https://data.ecb.europa.eu/", cles: [], verifie: true },
  { id: "legifrance", nom: "Légifrance — Journal officiel (textes logement, bail, urbanisme)", rubrique: "lois", format: "legifrance",
    site: "https://www.legifrance.gouv.fr/", cles: ["PISTE_CLIENT_ID", "PISTE_CLIENT_SECRET"], verifie: true,
    inscription: "application PISTE (piste.gouv.fr, gratuit) abonnée à l'API Légifrance",
    // La recherche Légifrance ramène tout le Journal officiel (passage réel du 14/12/2026 : 50 lus, une poignée dans le
    // thème) : chaque texte passe par le filtre thématique ci-dessous, les écartés sont comptés « hors_sujet ».
    filtre: (it) => estDansLeThemeJo({ titre: it.titre, nature: it.categorie }).garde,
    pagination: { taille: 50, pagesMax: 8 } },
  { id: "judilibre", nom: "Judilibre — Cour de cassation, 3e chambre civile", rubrique: "jurisprudence", format: "judilibre",
    site: "https://www.courdecassation.fr/", cles: ["PISTE_CLIENT_ID", "PISTE_CLIENT_SECRET"], verifie: false,
    inscription: "même application PISTE, abonnée aussi à l'API Judilibre",
    // Pas de filtre par titre : la requête est déjà restreinte à la 3e chambre civile (baux, copropriété, construction,
    // vente immobilière, urbanisme) ET aux mots du thème (voir requeteSource) ; le titre d'une décision (« Cour de
    // cassation, 3e chambre civile, date, n° ») ne dit rien du sujet.
    pagination: { taille: 50, pagesMax: 4 } },
  { id: "bofip", nom: "BOFiP-Impôts — actualités", rubrique: "fiscalite", format: "rss",
    url: "https://bofip.impots.gouv.fr/bofip/ext/rss.xml?actualites=1", site: "https://bofip.impots.gouv.fr/", cles: [], verifie: true },
  { id: "service_public", nom: "Service-public.fr — actualités des particuliers", rubrique: "lois", format: "html_service_public",
    url: "https://www.service-public.gouv.fr/particuliers/actualites", site: "https://www.service-public.gouv.fr/", cles: [], verifie: true,
    // La page « Actualités des particuliers » parle de tout (transports, tabac, soldes, retraites, procurations… : relevé
    // réel du 14/12/2026, 2 actualités immobilières sur 22). Même filtre thématique que le Journal officiel, appliqué au
    // titre puis au thème affiché sur la carte (« Dette locative », « Vente et acquisition »…) ; écartés = « hors_sujet ».
    filtre: (it) => estDansLeThemeServicePublic({ titre: it.titre, categorie: it.categorie }).garde },
  // ANIL : spécialisée logement, pas de filtre (le filtre écarterait à tort « Pompe à chaleur : une nouvelle aide… »).
  { id: "anil", nom: "ANIL — actualités du logement", rubrique: "lois", format: "html_anil",
    url: "https://www.anil.org/actualites-evenements/", site: "https://www.anil.org/", cles: [], verifie: true },
  { id: "insee", nom: "INSEE — publications conjoncturelles (logement, loyers, construction)", rubrique: "marche", format: "rss",
    url: "https://www.insee.fr/fr/flux/3", site: "https://www.insee.fr/", cles: [], verifie: true, filtre: MOTS_IMMOBILIER },
  // ── Presse immobilière nationale (décision de Matthieu du 14/12/2026 : titres + lien + visuel du flux, usage interne).
  // Flux relevés en réel le 14/12/2026 (HTTP 200). Presse SPÉCIALISÉE : pas de filtre thématique, seulement les
  // exclusions évidentes (sport, concours de beauté…). 20 Minutes est GÉNÉRALISTE : filtre thématique complet.
  // Refusés (403/404, non branchés) : Les Échos, Capital, Courrier de l'Ouest, Nouvelle République, Gazette des
  // communes, Le Moniteur, actu.fr, flux Ouest-France par ville (paramètres ignorés : renvoie la une nationale).
  // Retirés (décision de Matthieu du 14/12/2026, conditions d'utilisation des flux) : Le Monde (« usage strictement
  // personnel, non professionnel et non collectif ») et Google Actualités (lecteur personnel, non commercial) — donc
  // pas de rubrique locale Angers / Pays de la Loire pour l'instant. verif-quotidien-collecte refuse leur retour.
  presse("presse_figaro_immobilier", "Le Figaro Immobilier", "https://www.lefigaro.fr/rss/figaro_immobilier.xml", "https://immobilier.lefigaro.fr/"),
  presse("presse_bfm_immo", "BFM Immo", "https://www.bfmtv.com/rss/immobilier/", "https://www.bfmtv.com/"),
  presse("presse_journal_agence", "Journal de l'Agence", "https://www.journaldelagence.com/feed", "https://www.journaldelagence.com/"),
  presse("presse_vingt_minutes", "20 Minutes Immobilier", "https://www.20minutes.fr/feeds/rss-immobilier.xml", "https://www.20minutes.fr/", { generaliste: true }),
  // ── Indicateurs du marché : séries de la Banque de données macroéconomiques de l'INSEE (SDMX, sans clé), lues le
  // 14/12/2026. UNE SOURCE PAR SÉRIE : une série en échec ne masque pas les autres et reste visible (« source
  // indisponible »). Non trouvés en série : le nombre de transactions de logements anciens (publié seulement dans le
  // tableur de chaque « Informations rapides », adresse qui change à chaque trimestre) ; aucun indice Notaires-INSEE
  // pour Angers, le Maine-et-Loire ou les Pays de la Loire (régions publiées : Île-de-France, Hauts-de-France,
  // Auvergne-Rhône-Alpes, PACA ; agglomérations : Lyon, Lille, Marseille) → l'indice « province » est le plus proche.
  indicateur("insee_irl", "001515333", "Indice de référence des loyers (IRL)", "indice", "T"),
  indicateur("insee_prix_anciens", "010567059", "Prix des logements anciens (France métropolitaine)", "evolution", "T"),
  indicateur("insee_prix_anciens_province", "010567073", "Prix des logements anciens (province)", "evolution", "T"),
  indicateur("insee_icc", "000008630", "Indice du coût de la construction (ICC)", "indice", "T"),
  indicateur("insee_index_batiment", "001710986", "Index du bâtiment BT01 (tous corps d'état)", "indice", "M"),
  indicateur("insee_ilc", "001532540", "Indice des loyers commerciaux (ILC)", "indice", "T"),
];

// ── Filtre thématique du Journal officiel (Légifrance) ────────────────────────────────────────────────────
// Le Journal officiel publie chaque jour des dizaines de textes sans rapport avec l'immobilier (nominations, avis de
// vacance d'emploi, concours, délégations de signature, crédits budgétaires, informations parlementaires…). Un texte
// est GARDÉ seulement si son titre contient un mot du thème immobilier ET qu'il n'est pas un texte administratif
// générique. Le test se fait sur le titre sans accents ni majuscules (« Arrêté » = « arrete »), et sur la nature du
// texte (« INFORMATIONS_PARLEMENTAIRES » = toujours écarté). Ajuster ces deux listes = changer ce que voient tous les
// rôles Invest sur la page « Actualités immobilières » : le contrôle verif-quotidien-collecte fige les cas réels.
export const pourFiltre = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}+/gu, "").replace(/[’ʼ`]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();
export const THEME_JO = {
  garder: new RegExp([
    "\\blogements?\\b", "\\bloyers?\\b", "\\bbail\\b", "\\bbaux\\b", "\\bbailleurs?\\b", "\\blocataires?\\b", "\\blocati(?:f|fs|ve|ves)\\b",
    "\\blocations? (?:meublees?|nues?|saisonnieres?|touristiques?|d'habitation|de logements?|de locaux|de courte duree)", "\\bmeubles? de tourisme",
    "\\bcopropriet", "\\burbanisme\\b", "permis de construire", "permis d'amenager", "declarations? prealables?", "\\blotissements?\\b",
    "\\bconstructions?\\b", "\\bconstruire\\b", "\\bconstructeurs?\\b", "\\bhabitations?\\b", "\\bhabitat\\b",
    "\\bimmobiliere?s?\\b", "\\bimmeubles?\\b", "\\bbatiments?\\b", "\\bfonciere?s?\\b",
    "performance energetique", "renovation energetique", "diagnostics? de performance", "\\bdpe\\b", "maprimerenov", "economies d'energie", "\\bcee\\b",
    "audit energetique", "passoires? (?:energetiques?|thermiques?)", "decence energetique",
    "aides? a la pierre", "\\bfnap\\b", "\\banah\\b", "renovation urbaine", "\\banru\\b", "\\bhlm\\b", "accession (?:sociale )?a la propriete",
    "\\bifi\\b", "plus-values? immobili", "\\busure\\b", "pret a taux zero", "\\bptz\\b", "\\bnotaires?\\b", "\\bnotari", "droits? de mutation", "droits? d'enregistrement",
    "residences? (?:principales?|secondaires?)", "zones? tendues?", "\\bexpropriation", "\\bpreemption", "\\bamiante\\b",
    "monuments? historiques?", "sites? patrimoniaux remarquables?", "secteurs? sauvegardes?", "\\bmalraux\\b", "\\bpinel\\b", "\\bdenormandie\\b", "loc'avantages",
    "adaptation au changement climatique", "catastrophes? naturelles?", "retrait-gonflement",
  ].join("|")),
  ecarter: new RegExp([
    "^(?:documents (?:et publications|deposes|publies)|conference des presidents|ordre du jour|seances?|commissions?)$",
    "avis de vacance", "vacance d'(?:un )?emplois?", "appel a candidatures?",
    "\\bnomination", "\\bnommant\\b", "cessation de fonctions", "fin de fonctions", "admission a la retraite", "tableau d'avancement", "liste d'aptitude", "titularisation",
    "delegations? de signature", "\\bconcours\\b", "examens? professionnels?", "\\brecrutement", "postes offerts",
    "(?:ouverture|transfert|virement|annulation|report)s? de credits", "fonds de concours",
    "domaine public de l'etat", "immobilier de l'etat", "participation financiere", "prise de participation",
    "legion d'honneur", "ordre national du merite", "\\bmedailles?\\b",
  ].join("|")),
  naturesEcartees: ["informations_parlementaires", "informations parlementaires"],
};
/** Texte du Journal officiel dans le thème immobilier ? → { garde, raison } (raison : « generique », « hors_theme », « theme »). */
export function estDansLeThemeJo({ titre, nature } = {}) {
  const t = pourFiltre(nettoyerTexte(titre, 1000));
  if (!t) return { garde: false, raison: "hors_theme" };
  if (THEME_JO.naturesEcartees.includes(pourFiltre(nature)) || THEME_JO.ecarter.test(t)) return { garde: false, raison: "generique" };
  return THEME_JO.garder.test(t) ? { garde: true, raison: "theme" } : { garde: false, raison: "hors_theme" };
}
/**
 * Actualité de service-public.fr dans le thème immobilier ? (14/12/2026) → { garde, raison }. Même filtre que le
 * Journal officiel (THEME_JO) : le titre d'abord ; un titre générique (« participation financière »…) est écarté ; sinon
 * le thème affiché sur la carte (badge : « Dette locative », « Logement »…) peut faire garder l'actualité.
 */
export function estDansLeThemeServicePublic({ titre, categorie } = {}) {
  const t = estDansLeThemeJo({ titre });
  if (t.garde || t.raison === "generique") return t;
  return nettoyerTexte(categorie, 200) && estDansLeThemeJo({ titre: categorie }).garde ? { garde: true, raison: "theme" } : t;
}
// ── Filtre thématique de la presse (14/12/2026) ─────────────────────────────────────────────────────────
// Presse GÉNÉRALISTE (20 Minutes) : un titre est gardé s'il parle de marché, prix, ventes, crédit,
// logement, construction, promoteurs, bailleurs, copropriété, urbanisme local ou rénovation, ET s'il n'est ni un fait
// divers ni hors sujet évident. Presse SPÉCIALISÉE immobilier : seules les exclusions évidentes s'appliquent. Les
// écartés sont comptés « hors_sujet ». Le test porte sur le TITRE seul (aucun texte d'article n'est lu ni gardé), sans
// accents ni majuscules. Les cas réels du 14/12/2026 sont figés par verif-quotidien-collecte.
export const THEME_PRESSE = {
  garder: new RegExp([
    "\\bimmobili", "\\blogements?\\b", "\\bloger\\b", "\\bloyers?\\b", "\\blocati(?:f|fs|ve|ves|on|ons)\\b", "\\blocataires?\\b",
    "\\b(?:co)?proprietaires?\\b", "\\bcopropriet", "\\bprimo-accedants?\\b", "acces(?:sion)? a la propriete", "\\bbailleurs?\\b", "\\bbail\\b", "\\bhlm\\b",
    "\\bprix (?:de l'immobilier|des logements|des maisons|des appartements|au m)", "\\bm2\\b", "m²", "metres? carres",
    "credits? immobiliers?", "\\btaux (?:immobiliers?|d'interet|de credit|d'emprunt)", "\\bemprunt", "\\bprets? (?:immobiliers?|a taux zero)", "\\bptz\\b", "\\bnotaires?\\b",
    "\\bmaisons?\\b", "\\bappartements?\\b", "\\b\\d pieces?\\b", "\\bimmeubles?\\b", "\\bresidences?\\b", "\\bterrains?\\b", "\\bfonci", "\\bpromoteurs?\\b",
    "\\bconstructions?\\b", "\\bconstruire\\b", "\\bconstruit(?:e|s|es)?\\b", "mises? en chantier", "premiere pierre", "\\bchantiers?\\b", "permis de construire",
    "\\binconstructible", "\\burbanisme\\b", "\\bplu\\b", "\\bzac\\b", "\\bfriches?\\b", "\\breconversion\\b",
    "\\brenov", "\\brehabilit", "\\bdpe\\b", "\\bpassoires?\\b", "economies? d'energie", "\\bcee\\b",
    "meubles? (?:de )?touristiques?", "\\bairbnb\\b", "\\brendements?\\b", "\\bsru\\b", "mixite sociale", "\\bsquat", "\\bexpulsion",
    "agences? immobilieres?", "\\bmandataires?\\b", "\\bhabitat\\b", "\\bbatiments?\\b",
  ].join("|")),
  // Exclusions évidentes (toute presse, spécialisée comprise) : sport, concours de beauté, santé, spectacles.
  evident: new RegExp(["\\bmiss\\b", "\\bgrippe\\b", "\\bepidemi", "\\bligue 1\\b", "\\bfootball", "\\bmatch\\b", "cyclo-cross", "coupe de france",
    "chef etoile", "chef de l'annee", "\\bfilms?\\b", "\\bcinema\\b", "\\bhoroscope"].join("|")),
  // Faits divers et hors sujet (presse généraliste seulement).
  faitsDivers: new RegExp(["\\bmeurtr", "\\bfeminicide", "\\bsuicide", "\\btue(?:e|s|es)?\\b", "\\bmort(?:e|s|es)?\\b", "\\bdeced", "\\bdeces\\b",
    "\\bincendie", "\\bpompiers?\\b", "\\bagress", "\\bviolences?\\b", "\\bfrapp", "\\bprison\\b", "\\bcondamne", "garde a vue", "\\bpolice\\b",
    "\\bgendarm", "\\bcambriol", "\\bepr2?\\b", "\\bnucleaire", "\\bpiratage", "\\bcyberattaque", "\\binsecticide", "\\btoxique",
    "lady gaga", "stephane plaza"].join("|")),
};
/** Titre de presse dans le thème ? → { garde, raison } (raison : « exclu », « hors_theme », « theme »). */
export function estDansLeThemePresse(titre, { generaliste = true } = {}) {
  const t = pourFiltre(nettoyerTexte(titre, 1000));
  if (!t) return { garde: false, raison: "hors_theme" };
  if (THEME_PRESSE.evident.test(t) || (generaliste && THEME_PRESSE.faitsDivers.test(t))) return { garde: false, raison: "exclu" };
  if (!generaliste) return { garde: true, raison: "theme" };
  return THEME_PRESSE.garder.test(t) ? { garde: true, raison: "theme" } : { garde: false, raison: "hors_theme" };
}
/** Un élément d'une source passe-t-il son filtre ? (filtre = expression sur titre + résumé + catégorie, ou fonction). */
export function passeFiltre(source, it) {
  if (!source?.filtre) return true;
  if (typeof source.filtre === "function") return Boolean(source.filtre(it));
  return source.filtre.test(`${it.titre} ${it.resume} ${it.categorie}`);
}

export const sourceParId = (id) => SOURCES_QUOTIDIEN.find((s) => s.id === id) || null;

/** Erreur de format : la source a répondu, mais pas ce qu'on attendait. Toujours un ÉCHEC visible. */
export class ErreurFormat extends Error {
  constructor(message) { super(message); this.name = "ErreurFormat"; }
}

// ── Texte ────────────────────────────────────────────────────────────────────────────────────────────────
const ENTITES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", hellip: "…", rsquo: "’", lsquo: "‘", laquo: "«", raquo: "»",
  eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", acirc: "â", ccedil: "ç", ocirc: "ô", ucirc: "û", icirc: "î", euml: "ë", iuml: "ï", ndash: "–", mdash: "—", euro: "€", deg: "°" };
export function decoderEntites(t) {
  return String(t ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return Object.prototype.hasOwnProperty.call(ENTITES, e.toLowerCase()) ? ENTITES[e.toLowerCase()] : m;
  });
}
/** Texte lisible : CDATA ouvert, balises retirées, entités décodées, blancs réduits, longueur bornée. */
export function nettoyerTexte(t, max = 10000) {
  const s = decoderEntites(String(t ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<\/?(?:abbr|span|em|strong|a|b|i|sup|sub)\b[^>]*>/gi, "").replace(/<[^>]*>/g, " "))
    .replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

// ── Dates (jour calendaire « AAAA-MM-JJ », heure de Paris ; aucune horloge) ────────────────────────────────
const MOIS = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const jourValide = (a, m, j) => {
  const d = new Date(Date.UTC(a, m - 1, j));
  return a >= 1990 && a <= 2100 && d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
};
const iso = (a, m, j) => `${a}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
/** Jour de Paris d'un instant (Date ou chaîne horodatée). null si illisible. */
export function jourParis(instant) {
  const d = instant instanceof Date ? instant : new Date(String(instant ?? ""));
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
/** Lit une date de publication : « 11 décembre 2026 », « 1er décembre 2026 », « 09/12/2026 », ISO, RFC 822. */
export function lireDate(texte) {
  const t = nettoyerTexte(texte, 200);
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return jourValide(+m[1], +m[2], +m[3]) ? iso(+m[1], +m[2], +m[3]) : null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(t) || /^[A-Z][a-z]{2}, \d{1,2} [A-Z][a-z]{2} \d{4}/.test(t)) return jourParis(t);
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) return jourValide(+m[3], +m[2], +m[1]) ? iso(+m[3], +m[2], +m[1]) : null;
  m = t.toLowerCase().match(/\b(\d{1,2})(?:er)?\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)\s+(\d{4})\b/);
  if (m) { const mo = MOIS[m[2]]; return jourValide(+m[3], mo, +m[1]) ? iso(+m[3], mo, +m[1]) : null; }
  return null;
}
const versJour = (s) => { const [a, m, j] = String(s).split("-").map(Number); return Date.UTC(a, m - 1, j); };
export const ajouterJours = (jour, n) => new Date(versJour(jour) + n * 86400000).toISOString().slice(0, 10);
/** 0 = dimanche … 6 = samedi. */
export const jourSemaine = (jour) => new Date(versJour(jour)).getUTCDay();
export const estJourOuvre = (jour) => { const j = jourSemaine(jour); return j >= 1 && j <= 5; };

/**
 * Période d'un élément (correction du 14/12/2026) : « week_end » SEULEMENT si sa date de publication (jour de Paris
 * « AAAA-MM-JJ », déjà convertie par lireDate) tombe un samedi ou un dimanche, QUEL QUE SOIT le jour du passage. Un
 * texte publié du lundi au vendredi est « jour », même relevé par le passage du lundi suivant. Un élément sans date
 * (taux BCE, indicateurs INSEE…) n'est jamais « week_end » : on ne sait pas quand il a été publié.
 * Le second paramètre (édition) n'est plus lu ; il reste accepté pour les appels existants.
 */
export function periodeElement(datePublication, _edition) {
  const d = String(datePublication ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !jourValide(+d.slice(0, 4), +d.slice(5, 7), +d.slice(8, 10))) return "jour";
  return estJourOuvre(d) ? "jour" : "week_end";
}

// ── Lecture des réponses ───────────────────────────────────────────────────────────────────────────────
const champXml = (bloc, nom) => {
  const m = bloc.match(new RegExp(`<${nom}\\b[^>]*>([\\s\\S]*?)</${nom}>`, "i"));
  return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim() : "";
};
/** Flux RSS 2.0. Un flux valide sans <item> = source lue, rien de nouveau. Autre chose qu'un flux = ErreurFormat. */
export function parserRss(xml) {
  const t = String(xml ?? "");
  if (!/<rss\b[^>]*>/i.test(t) || !/<channel\b[^>]*>/i.test(t)) throw new ErreurFormat("la réponse n'est pas un flux RSS (page d'erreur ou format changé)");
  if (!/<\/channel>/i.test(t)) throw new ErreurFormat("flux RSS incomplet (réponse coupée)");
  return [...t.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => ({
    titre: champXml(m[1], "title"), lien: champXml(m[1], "link"), description: champXml(m[1], "description"),
    date: champXml(m[1], "pubDate") || champXml(m[1], "dc:date"), guid: champXml(m[1], "guid"), categorie: champXml(m[1], "category"),
    image: visuelItem(m[1]),
  }));
}
const attribut = (balise, nom) => { const m = balise.match(new RegExp(`\\s${nom}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i")); return m ? decoderEntites(m[1] ?? m[2] ?? "") : ""; };
/**
 * Visuel d'un élément de flux, seulement s'il est FOURNI PAR LE FLUX : <media:content url> (sauf medium/type vidéo ou
 * audio), <media:thumbnail url>, <enclosure url type="image/…">. Premier trouvé, dans cet ordre. Jamais deviné dans
 * le texte de la description. La sûreté (https, longueur) est vérifiée à la normalisation (imageSure).
 */
export function visuelItem(bloc) {
  const b = String(bloc ?? "");
  for (const m of b.matchAll(/<media:content\b[^>]*>/gi)) {
    const medium = attribut(m[0], "medium").toLowerCase(), type = attribut(m[0], "type").toLowerCase();
    if (/video|audio/.test(medium) || /^(video|audio)\//.test(type)) continue;
    const u = attribut(m[0], "url"); if (u) return u;
  }
  for (const m of b.matchAll(/<media:thumbnail\b[^>]*>/gi)) { const u = attribut(m[0], "url"); if (u) return u; }
  for (const m of b.matchAll(/<enclosure\b[^>]*>/gi)) { if (/^image\//i.test(attribut(m[0], "type"))) { const u = attribut(m[0], "url"); if (u) return u; } }
  return "";
}
/** Page « Actualités » de service-public.gouv.fr (cartes data-test="carte"). Aucune carte = ErreurFormat. */
export function parserServicePublic(html) {
  const t = String(html ?? "");
  const blocs = t.split(/data-test="carte"/).slice(1);
  const items = [];
  for (const b of blocs) {
    const a = b.match(/<a\s[^>]*href="(https:\/\/www\.service-public\.(?:gouv\.)?fr\/particuliers\/actualites\/A\d+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const desc = (b.match(/data-test="carte-description"[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || "";
    const badge = (b.match(/data-test="carte-badge"[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || "";
    items.push({ titre: a[2], lien: a[1], date: desc, description: "", categorie: badge, guid: "" });
  }
  if (!items.length) throw new ErreurFormat("aucune actualité reconnue sur la page service-public.fr (structure de la page changée)");
  return items;
}
/** Page « Toutes nos actualités » de l'ANIL (cartes news--item). Aucune carte = ErreurFormat. */
export function parserAnil(html) {
  const t = String(html ?? "");
  const blocs = t.split(/class="bloc--cards-item news--item/).slice(1);
  const items = [];
  for (const b of blocs) {
    const a = b.match(/<p class="title"[^>]*>\s*<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const date = (b.match(/<p class="date">([\s\S]*?)<\/p>/i) || [])[1] || "";
    const desc = (b.match(/<p class="desc">([\s\S]*?)<\/p>/i) || [])[1] || "";
    items.push({ titre: a[2], lien: a[1], date, description: desc, categorie: "", guid: "" });
  }
  if (!items.length) throw new ErreurFormat("aucune actualité reconnue sur la page de l'ANIL (structure de la page changée)");
  return items;
}
const lireJson = (texte, nom) => {
  try { return typeof texte === "string" ? JSON.parse(texte) : texte; } catch { throw new ErreurFormat(`réponse ${nom} illisible (JSON attendu)`); }
};
/** Lecteur CSV (RFC 4180) : champs entre guillemets (virgules et "" doublés compris), fins de ligne CRLF ou LF. */
export function lireCsv(texte) {
  const t = String(texte ?? "").replace(/^\uFEFF/, "");
  const lignes = [];
  let ligne = [], champ = "", guillemets = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (guillemets) {
      if (c === '"' && t[i + 1] === '"') { champ += '"'; i++; }
      else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === ",") { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      ligne.push(champ); lignes.push(ligne); ligne = []; champ = "";
    } else champ += c;
  }
  if (guillemets) throw new ErreurFormat("réponse CSV coupée (guillemet non fermé)");
  if (champ !== "" || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return lignes.filter((l) => l.some((x) => x.trim() !== ""));
}
const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 2026-10 » → « octobre 2026 ». */
export const moisFr = (periode) => { const [a, m] = String(periode).split("-").map(Number); return `${NOMS_MOIS[m - 1]} ${a}`; };
const centiemes = (n) => `${Math.trunc(Math.abs(n) / 100)},${String(Math.abs(n) % 100).padStart(2, "0")}`;
/** Écart en centièmes de point → « +0,04 point », « -0,25 point », « +2,10 points », « stable ». */
const libelleEcart = (d) => (d === 0 ? "stable" : `${d > 0 ? "+" : "-"}${centiemes(d)} ${Math.abs(d) >= 200 ? "points" : "point"}`);
/**
 * Variation sur un mois, calculée sur les valeurs AFFICHÉES (arrondies au centième) pour que le titre reste cohérent :
 * « +0,04 point », « -0,25 point », « +2,10 points », « stable ».
 */
export function variationPoints(valeur, precedente) {
  return libelleEcart(Math.round(valeur * 100) - Math.round(precedente * 100));
}
/**
 * Portail de données de la BCE, format « csvdata » (relevé en réel le 14/12/2026) : une ligne d'en-tête (KEY, FREQ, …,
 * TIME_PERIOD, OBS_VALUE, …, TITLE, …) puis une ligne par mois. On publie UN élément : le dernier mois, avec sa
 * variation sur le mois précédent. Clé « <série>:<AAAA-MM> » : un mois n'est enregistré qu'une fois.
 * Date de publication : la BCE n'en donne pas (TIME_PERIOD est le mois MESURÉ, publié environ deux mois plus tard) ;
 * on n'en invente pas : date vide → l'élément n'est jamais écarté par la fenêtre de 7 jours, et c'est la clé qui
 * empêche de le réenregistrer ; la nouveauté du mois apparaît donc une seule fois, au passage qui la découvre.
 * Réponse vide, CSV sans les colonnes attendues, autre série, mois ou valeur illisibles = ÉCHEC avec motif.
 * Sert aussi à l'Euribor 3 mois (SERIE_BCE_EURIBOR, même format, autre série : `serie` en paramètre).
 */
export function parserBceCsv(texte, serie = SERIE_BCE_TAUX) {
  if (!String(texte ?? "").trim()) throw new ErreurFormat("réponse vide de la BCE (série introuvable ou service indisponible)");
  const lignes = lireCsv(texte);
  const entete = (lignes[0] || []).map((x) => x.trim());
  const [iCle, iMois, iValeur] = ["KEY", "TIME_PERIOD", "OBS_VALUE"].map((n) => entete.indexOf(n));
  if (iCle < 0 || iMois < 0 || iValeur < 0) throw new ErreurFormat("réponse BCE illisible (CSV attendu avec les colonnes KEY, TIME_PERIOD et OBS_VALUE)");
  const obs = lignes.slice(1).map((l) => {
    const cle = String(l[iCle] ?? "").trim(), mois = String(l[iMois] ?? "").trim(), brut = String(l[iValeur] ?? "").trim();
    if (cle !== serie.code) throw new ErreurFormat(`réponse BCE inattendue : série « ${cle || "vide"} » au lieu de ${serie.code}`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) throw new ErreurFormat(`réponse BCE inattendue : mois illisible « ${mois || "vide"} »`);
    if (!/^-?\d+(\.\d+)?$/.test(brut)) throw new ErreurFormat(`réponse BCE inattendue : valeur non numérique pour ${moisFr(mois)} (« ${brut || "vide"} »)`);
    return { mois, valeur: Number(brut) };
  }).sort((a, b) => a.mois.localeCompare(b.mois));
  if (!obs.length) throw new ErreurFormat(`série BCE introuvable ou vide : ${serie.code}`);
  const der = obs[obs.length - 1], prec = obs.length > 1 ? obs[obs.length - 2] : null;
  const fmt = (v) => `${v < 0 ? "-" : ""}${centiemes(Math.round(v * 100))}`;
  const variation = prec ? variationPoints(der.valeur, prec.valeur) : null;
  const suffixe = variation === null ? "variation sur un mois non disponible" : variation === "stable" ? "stable sur un mois" : `${variation} sur un mois`;
  return [{
    titre: `${serie.libelle} — ${moisFr(der.mois)} : ${fmt(der.valeur)} % (${suffixe})`,
    lien: serie.page,
    description: `${serie.intro || SERIE_BCE_TAUX.intro} (série ${serie.code}) : ${serie.descriptif || SERIE_BCE_TAUX.descriptif}, ${moisFr(der.mois)} : ${fmt(der.valeur)} %${prec ? ` ; ${moisFr(prec.mois)} : ${fmt(prec.valeur)} %` : ""}.`,
    date: "", guid: `${serie.code}:${der.mois}`, categorie: "",
  }];
}
/**
 * Observatoire Crédit Logement / CSA (page d'accueil HTML relevée en réel le 14/12/2026). Une fois le HTML nettoyé, le
 * bloc lu est : « Novembre 2026 Dernière publication mensuelle Crédit Logement / CSA … 3,66 % Taux moyen ▲ + 0,18 vs
 * octobre 256 mois Durée moyenne ▲ + 4 mois vs octobre ». Lecture STRICTE : mois et année juste avant le titre du bloc,
 * taux moyen (deux décimales), variation signée comparée au mois précédent, durée moyenne en mois. Tout écart = ÉCHEC
 * « présentation de la page modifiée » : jamais un taux deviné, jamais « rien de nouveau ». Seuls ces chiffres sont
 * repris (aucun texte de la page). Clé « credit_logement:AAAA-MM » ; aucune date de publication inventée.
 */
const MOIS_TEXTE = "janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre";
const MODIFIEE = "présentation de la page de l'Observatoire Crédit Logement / CSA modifiée";
export function parserCreditLogement(html) {
  const brut = String(html ?? "");
  if (!brut.trim()) throw new ErreurFormat("page de l'Observatoire Crédit Logement / CSA vide");
  const t = nettoyerTexte(brut.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " "), 500000);
  const i = t.search(/Derni[èe]re publication mensuelle Cr[ée]dit Logement \/ CSA/i);
  if (i < 0) throw new ErreurFormat(`${MODIFIEE} (bloc « Dernière publication mensuelle » introuvable)`);
  const m = t.slice(Math.max(0, i - 40), i).match(new RegExp(`(${MOIS_TEXTE})\\s+(\\d{4})\\s*$`, "i"));
  if (!m) throw new ErreurFormat(`${MODIFIEE} (mois de la publication illisible)`);
  const numMois = MOIS[m[1].toLowerCase()], annee = Number(m[2]);
  if (!numMois || annee < 2000 || annee > 2100) throw new ErreurFormat(`${MODIFIEE} (mois de la publication illisible)`);
  const periode = `${annee}-${String(numMois).padStart(2, "0")}`;
  const bloc = t.slice(i, i + 1000);
  const tx = bloc.match(new RegExp(`(\\d{1,2}),(\\d{2}) ?% Taux moyen (?:[▲▼►=] )?(?:([+\\-−–]) ?)?(\\d{1,2}),(\\d{2}) vs\\.? (${MOIS_TEXTE})\\b`, "i"));
  if (!tx) throw new ErreurFormat(`${MODIFIEE} (taux moyen ou variation illisible)`);
  const taux = Number(tx[1]) * 100 + Number(tx[2]);
  let ecart = Number(tx[4]) * 100 + Number(tx[5]);
  if (ecart !== 0 && !tx[3]) throw new ErreurFormat(`${MODIFIEE} (variation du taux sans signe)`);
  if (tx[3] && tx[3] !== "+") ecart = -ecart;
  if (taux <= 0 || taux >= 2000) throw new ErreurFormat(`${MODIFIEE} (taux moyen hors de toute plage plausible : ${centiemes(taux)} %)`);
  const moisPrec = numMois === 1 ? 12 : numMois - 1;
  if (MOIS[tx[6].toLowerCase()] !== moisPrec) throw new ErreurFormat(`${MODIFIEE} (variation comparée à « ${tx[6]} » au lieu de ${NOMS_MOIS[moisPrec - 1]})`);
  const du = bloc.match(/(\d{2,3}) mois Dur[ée]e moyenne\b/i);
  if (!du) throw new ErreurFormat(`${MODIFIEE} (durée moyenne illisible)`);
  const duree = Number(du[1]);
  if (duree < 60 || duree > 480) throw new ErreurFormat(`${MODIFIEE} (durée moyenne hors de toute plage plausible : ${duree} mois)`);
  const variation = libelleEcart(ecart);
  return [{
    titre: `Taux moyen des crédits immobiliers (Observatoire Crédit Logement / CSA) — ${moisFr(periode)} : ${centiemes(taux)} % (${variation === "stable" ? "stable" : variation} sur un mois ; durée moyenne ${duree} mois)`,
    lien: PAGE_CREDIT_LOGEMENT, description: "", date: "", guid: `credit_logement:${periode}`, categorie: "",
  }];
}
/** Légifrance, recherche dans le fonds JORF (format documenté, NON VÉRIFIÉ sans clé). */
export function parserLegifrance(texte) {
  const j = lireJson(texte, "Légifrance");
  if (!j || !Array.isArray(j.results)) throw new ErreurFormat("réponse Légifrance inattendue (liste « results » absente)");
  return j.results.map((r) => {
    const t = Array.isArray(r?.titles) && r.titles[0] ? r.titles[0] : {};
    const id = String(t.cid || t.id || r?.id || "");
    const d = r?.datePublication ?? r?.dateSignature ?? r?.date ?? "";
    return { titre: t.title || r?.title || "", lien: /^JORFTEXT\d+$/.test(id) ? `https://www.legifrance.gouv.fr/jorf/id/${id}` : "",
      description: r?.nature ? `Nature : ${r.nature}` : "", date: typeof d === "number" ? new Date(d).toISOString() : String(d || ""), guid: id, categorie: r?.nature || "" };
  });
}
/** Judilibre, recherche (format documenté, NON VÉRIFIÉ sans clé). */
export function parserJudilibre(texte) {
  const j = lireJson(texte, "Judilibre");
  if (!j || !Array.isArray(j.results)) throw new ErreurFormat("réponse Judilibre inattendue (liste « results » absente)");
  return j.results.map((r) => ({
    titre: r?.number ? `Cour de cassation, ${r.chamber === "civ3" ? "3e chambre civile" : (r.chamber || "chambre non précisée")}${lireDate(r.decision_date) ? `, ${jourFr(lireDate(r.decision_date))}` : ""}, n° ${r.number}` : "",
    lien: /^[0-9a-f]{24}$/i.test(String(r?.id || "")) ? `https://www.courdecassation.fr/decision/${r.id}` : "",
    description: [r?.summary, Array.isArray(r?.themes) ? r.themes.join(" ; ") : ""].filter(Boolean).join(" — "),
    date: r?.decision_date || "", guid: String(r?.id || ""), categorie: r?.solution || "",
  }));
}
// ── Indicateurs INSEE (Banque de données macroéconomiques, SDMX 2.1, relevé en réel le 14/12/2026) ─────────────
// Réponse : <Series IDBANK=… TITLE_FR=… DECIMALS=…><Obs TIME_PERIOD="2026-Q3" OBS_VALUE="148.06" OBS_STATUS="A"/>…
// Série inconnue : HTTP 404 avec <mes:Error> (« Aucun résultat ne correspond à cette requête »).
export const OBSERVATIONS_INSEE = { T: 5, M: 13 }; // de quoi retrouver la même période un an plus tôt
const NOM_PERIODE = { T: "trimestre", M: "mois" };
/** « 2026-Q3 » → « 3e trimestre 2026 », « 2026-Q1 » → « 1er trimestre 2026 », « 2026-09 » → « septembre 2026 ». */
export function periodeInseeFr(p) {
  const t = String(p).match(/^(\d{4})-Q([1-4])$/);
  if (t) return `${t[2] === "1" ? "1er" : `${t[2]}e`} trimestre ${t[1]}`;
  return moisFr(p);
}
const periodeDecalee = (p, n) => { // n périodes plus tôt (même fréquence)
  const t = String(p).match(/^(\d{4})-Q([1-4])$/);
  if (t) { const i = Number(t[1]) * 4 + Number(t[2]) - 1 - n; return `${Math.floor(i / 4)}-Q${(i % 4) + 1}`; }
  const [a, m] = String(p).split("-").map(Number); const i = a * 12 + m - 1 - n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
};
const arrondi = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
/** Nombre à la française : « 148,06 », « 2 103 ». */
export function nombreFr(v, decimales) {
  const [ent, dec] = Math.abs(arrondi(v, decimales)).toFixed(decimales).split(".");
  return `${v < 0 ? "−" : ""}${ent.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}${dec ? `,${dec}` : ""}`;
}
/** Évolution en % de ref à v, arrondie à `decimales` : « +1,57 % », « −0,2 % », « stable ». null si incalculable. */
export function evolutionPct(v, ref, decimales) {
  if (!Number.isFinite(v) || !Number.isFinite(ref) || ref === 0) return null;
  const e = arrondi((v / ref - 1) * 100, decimales);
  if (e === 0) return "stable";
  return `${e > 0 ? "+" : "−"}${nombreFr(Math.abs(e), decimales)} %`;
}
/**
 * Série INSEE → UN élément : la dernière période publiée. Clé « <idbank>:<période> » : une période n'est enregistrée
 * qu'une fois. Aucune date de publication inventée (date vide, comme la BCE). Titre selon le mode de la série :
 *   evolution : « Prix des logements anciens (France métropolitaine) — 3e trimestre 2026 : −0,2 % sur un trimestre,
 *               −1,1 % sur un an (source INSEE, valeur provisoire) »
 *   indice    : « Indice de référence des loyers (IRL) — 3e trimestre 2026 : 148,06 (+1,57 % sur un an, source INSEE) »
 * Réponse vide, message d'erreur SDMX, autre série, période ou valeur illisible = ÉCHEC avec motif.
 */
export function parserInseeSdmx(texte, serie) {
  const t = String(texte ?? "");
  if (!serie?.idbank) throw new Error("série INSEE non précisée");
  if (!t.trim()) throw new ErreurFormat(`réponse vide de l'INSEE (série ${serie.idbank})`);
  if (/<(?:\w+:)?Error\b/.test(t)) {
    const msg = nettoyerTexte((t.match(/<(?:\w+:)?Text\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Text>/) || [])[1] || "", 200);
    throw new ErreurFormat(`série INSEE introuvable : ${serie.idbank}${msg ? ` (« ${msg} »)` : ""}`);
  }
  const s = t.match(/<Series\b([^>]*)>([\s\S]*?)<\/Series>/);
  if (!s) throw new ErreurFormat(`réponse INSEE illisible (aucune série ${serie.idbank} dans la réponse)`);
  const idbank = attribut(s[1], "IDBANK");
  if (idbank !== serie.idbank) throw new ErreurFormat(`réponse INSEE inattendue : série « ${idbank || "vide"} » au lieu de ${serie.idbank}`);
  const freq = serie.frequence === "M" ? "M" : "T";
  const motif = freq === "T" ? /^\d{4}-Q[1-4]$/ : /^\d{4}-(0[1-9]|1[0-2])$/;
  const decimalesAttr = attribut(s[1], "DECIMALS");
  const obs = [...s[2].matchAll(/<Obs\b[^>]*>/g)].map((m) => {
    const periode = attribut(m[0], "TIME_PERIOD"), brut = attribut(m[0], "OBS_VALUE");
    if (!motif.test(periode)) throw new ErreurFormat(`réponse INSEE inattendue : période illisible « ${periode || "vide"} » (série ${serie.idbank})`);
    if (!/^-?\d+(\.\d+)?$/.test(brut)) throw new ErreurFormat(`réponse INSEE inattendue : valeur non numérique pour ${periodeInseeFr(periode)} (« ${brut || "vide"} », série ${serie.idbank})`);
    return { periode, valeur: Number(brut), provisoire: attribut(m[0], "OBS_STATUS") === "P" };
  }).sort((a, b) => a.periode.localeCompare(b.periode));
  if (!obs.length) throw new ErreurFormat(`série INSEE vide : ${serie.idbank}`);
  const der = obs[obs.length - 1];
  const trouver = (p) => obs.find((o) => o.periode === p) || null;
  const prec = trouver(periodeDecalee(der.periode, 1)), an = trouver(periodeDecalee(der.periode, freq === "T" ? 4 : 12));
  const dec = /^\d$/.test(decimalesAttr) ? Number(decimalesAttr) : 2;
  const nom = NOM_PERIODE[freq];
  const mention = `source INSEE${der.provisoire ? ", valeur provisoire" : ""}`;
  const phrase = (e, sur) => (e === null ? `variation sur ${sur} non disponible` : e === "stable" ? `stable sur ${sur}` : `${e} sur ${sur}`);
  let titre;
  if (serie.mode === "evolution") {
    titre = `${serie.libelle} — ${periodeInseeFr(der.periode)} : ${phrase(prec ? evolutionPct(der.valeur, prec.valeur, 1) : null, `un ${nom}`)}, ${phrase(an ? evolutionPct(der.valeur, an.valeur, 1) : null, "un an")} (${mention})`;
  } else {
    titre = `${serie.libelle} — ${periodeInseeFr(der.periode)} : ${nombreFr(der.valeur, dec)} (${phrase(an ? evolutionPct(der.valeur, an.valeur, 2) : null, "un an")}, ${mention})`;
  }
  const libelleInsee = nettoyerTexte(attribut(s[1], "TITLE_FR"), 200);
  const valeurs = [der, prec, an].filter(Boolean).filter((o, i, l) => l.indexOf(o) === i)
    .map((o) => `${periodeInseeFr(o.periode)} : ${nombreFr(o.valeur, dec)}${o.provisoire ? " (provisoire)" : ""}`).join(" ; ");
  return [{
    titre, lien: serie.page, date: "", guid: `${serie.idbank}:${der.periode}`, categorie: "",
    description: `Série INSEE ${serie.idbank}${libelleInsee ? ` (« ${libelleInsee} »)` : ""} — ${valeurs}.`,
  }];
}

export const PARSEURS = { rss: parserRss, rss_presse: parserRss, html_service_public: parserServicePublic, html_anil: parserAnil,
  bce_csv: parserBceCsv, html_credit_logement: parserCreditLogement, legifrance: parserLegifrance, judilibre: parserJudilibre, insee_sdmx: parserInseeSdmx };

// ── Requêtes (construites ici, envoyées par le job ; l'authentification est ajoutée par le job) ─────────────
export const PISTE_JETON = "https://oauth.piste.gouv.fr/api/oauth/token";
const MOTS_LEGIFRANCE = "logement bail loyer immobilier copropriété urbanisme construction location";
const MOTS_JUDILIBRE = "bail copropriété vente immobilier construction location";
/**
 * Requête HTTP d'une source pour l'édition donnée (jour de Paris « AAAA-MM-JJ ») et la page voulue (1 = première).
 * Légifrance : fonds JORF, fenêtre de 7 jours (facette DATE_PUBLICATION), tri par date de publication décroissante,
 * 50 textes par page (taille vérifiée en réel le 14/12/2026 ; la documentation annonce 100 au plus, non essayé).
 * La recherche « UN_DES_MOTS » sur tout le texte (typeChamp ALL) ne trie presque rien : ces mots figurent dans le
 * corps de la plupart des textes du JO. Le vrai tri est le filtre thématique (estDansLeThemeJo) ; la pagination
 * (source.pagination, menée par le job) évite d'être plafonné à la première page.
 */
export function requeteSource(source, { edition, page = 1 }) {
  const debut = ajouterJours(edition, -FENETRE_JOURS);
  const taille = source.pagination?.taille || 50;
  const p = Number.isInteger(page) && page >= 1 ? page : 1;
  switch (source.format) {
    case "bce_csv": {
      const [flux, ...reste] = (source.serie || SERIE_BCE_TAUX).code.split(".");
      return { url: `https://data-api.ecb.europa.eu/service/data/${flux}/${reste.join(".")}?lastNObservations=${OBSERVATIONS_BCE}&format=csvdata`, methode: "GET", auth: null };
    }
    case "legifrance":
      return { url: "https://api.piste.gouv.fr/dila/legifrance/lf-engine-app/search", methode: "POST", auth: "piste", corps: {
        fond: "JORF", recherche: { champs: [{ typeChamp: "ALL", criteres: [{ typeRecherche: "UN_DES_MOTS", valeur: MOTS_LEGIFRANCE, operateur: "ET" }], operateur: "ET" }],
          filtres: [{ facette: "DATE_PUBLICATION", dates: { start: debut, end: edition } }], pageNumber: p, pageSize: taille, operateur: "ET",
          sort: "PUBLICATION_DATE_DESC", typePagination: "DEFAUT" } } };
    case "insee_sdmx":
      return { url: `https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/${source.serie.idbank}?lastNObservations=${OBSERVATIONS_INSEE[source.serie.frequence] || 5}`, methode: "GET", auth: null };
    case "judilibre": {
      const q = new URLSearchParams({ query: MOTS_JUDILIBRE, operator: "or", jurisdiction: "cc", chamber: "civ3", date_start: debut, date_end: edition, page_size: String(taille), page: String(p - 1), sort: "date", order: "desc" });
      return { url: `https://api.piste.gouv.fr/cassation/judilibre/v1.0/search?${q}`, methode: "GET", auth: "piste" };
    }
    default:
      return { url: source.url, methode: "GET", auth: null };
  }
}

/**
 * Nombre total de résultats annoncé par la source dans sa réponse (Légifrance « totalResultNumber », Judilibre
 * « total »), ou null si elle n'en annonce pas. Sert au job à savoir s'il reste des pages et combien de textes n'ont
 * pas été lus quand la limite de pages ou de temps est atteinte.
 */
export function totalAnnonce(source, texte) {
  let j;
  try { j = typeof texte === "string" ? JSON.parse(texte) : texte; } catch { return null; }
  const n = source.format === "legifrance" ? j?.totalResultNumber : source.format === "judilibre" ? j?.total : undefined;
  return Number.isInteger(n) && n >= 0 ? n : null;
}
/**
 * Bilan de la pagination d'un passage : `recus` éléments reçus, `total` annoncé (ou null), `derniereComplete` = la
 * dernière page lue était pleine, `arret` = on s'est arrêté sur la limite de pages ou de temps.
 * → { non_lus, tronque } : non_lus = nombre connu de textes non lus (null si la source n'annonce pas de total).
 */
export function bilanPagination({ recus, total, derniereComplete, arret }) {
  if (Number.isInteger(total)) { const n = Math.max(0, total - recus); return { non_lus: n, tronque: n > 0 }; }
  return { non_lus: null, tronque: Boolean(arret && derniereComplete) };
}

/** Clés manquantes d'une source (env = variables d'environnement, passées en paramètre). */
export function etatConfiguration(source, env = {}) {
  const manquantes = (source.cles || []).filter((k) => !String(env?.[k] ?? "").trim());
  return { configuree: manquantes.length === 0, manquantes,
    motif: manquantes.length ? `clé d'accès absente : ${manquantes.join(", ")} — à obtenir : ${source.inscription || "inscription auprès de la source"}` : "" };
}
/** Motif d'échec lisible, borné, sans aucune valeur secrète. */
export function motifEchec(erreur, secrets = []) {
  let m = String(erreur?.message || erreur || "erreur inconnue");
  for (const s of secrets) if (s && String(s).length >= 4) m = m.split(String(s)).join("***");
  m = nettoyerTexte(m, LONGUEURS.motif);
  return m || "erreur inconnue";
}

// ── Normalisation ──────────────────────────────────────────────────────────────────────────────────────
/** Lien absolu https (relatif → site de la source) ; vide si autre chose. */
export function lienAbsolu(lien, site) {
  const brut = decoderEntites(String(lien ?? "").trim());
  if (!brut) return "";
  let u;
  try { u = new URL(brut, site || undefined); } catch { return ""; }
  if (u.protocol === "http:" && /(^|\.)gouv\.fr$|(^|\.)insee\.fr$|(^|\.)anil\.org$/.test(u.hostname)) u.protocol = "https:";
  if (u.protocol !== "https:") return "";
  u.hash = "";
  const s = u.toString();
  return s.length <= LONGUEURS.lien ? s : "";
}
/** Visuel sûr : adresse https absolue de l'éditeur, ≤ 600 caractères ; sinon null (l'écran affiche le visuel neutre). */
export function imageSure(url) {
  const brut = decoderEntites(String(url ?? "").trim());
  if (!/^https:\/\//i.test(brut) || /[\s"'<>]/.test(brut)) return null;
  let u; try { u = new URL(brut); } catch { return null; }
  if (u.protocol !== "https:" || !u.hostname.includes(".")) return null;
  const v = u.toString();
  return v.length <= LONGUEURS.image ? v : null;
}
const PARAMS_SUIVI = /^(?:utm_.*|at_.*|xtor|xtref|fbclid|gclid|ns_.*)$/i;
/** Lien de presse : lien absolu https, paramètres de suivi publicitaire retirés (utm_*, at_*, xtor…). */
export function lienPresse(lien, site) {
  const l = lienAbsolu(lien, site);
  if (!l) return "";
  const u = new URL(l);
  for (const k of [...u.searchParams.keys()]) if (PARAMS_SUIVI.test(k)) u.searchParams.delete(k);
  return u.toString();
}
/** Titre normalisé pour reconnaître le même article d'un journal à l'autre (sans accents, ponctuation ni casse). */
export const titreNormalise = (t) => pourFiltre(t).replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Doublons de presse ENTRE sources (le même article dans deux journaux, ou déjà enregistré
 * par une autre source les jours précédents) : même lien ou même titre normalisé (≥ 12 caractères). Le premier, dans
 * l'ordre du catalogue, est gardé ; les suivants sont retirés et comptés
 * « doublons ». `connus` = [{ source_id, titre, lien }] déjà en base (lus par le job ; une ligne de la MÊME source n'est
 * pas un doublon : c'est l'unicité (source_id, cle) de la base qui l'écarte). Ne touche pas aux autres familles.
 */
export function dedoublonnerPresse(resultats, connus = []) {
  const liens = new Map(), titres = new Map(); // clé → { source_id, base }
  const noter = (m, k, v) => { if (k && !m.has(k)) m.set(k, v); };
  for (const c of Array.isArray(connus) ? connus : []) {
    noter(liens, String(c?.lien || ""), { source_id: c?.source_id, base: true });
    const tn = titreNormalise(c?.titre); if (tn.length >= 12) noter(titres, tn, { source_id: c?.source_id, base: true });
  }
  const doublon = (m, k, sid) => { const v = k ? m.get(k) : null; return Boolean(v && (!v.base || v.source_id !== sid)); };
  return (Array.isArray(resultats) ? resultats : []).map((r) => {
    const src = sourceParId(r?.source_id);
    if (!r || r.statut !== "reussie" || !estPresse(src) || !Array.isArray(r.elements)) return r;
    const elements = [];
    let doublons = 0;
    for (const e of r.elements) {
      const tn = titreNormalise(e.titre);
      if (doublon(liens, e.lien, r.source_id) || (tn.length >= 12 && doublon(titres, tn, r.source_id))) { doublons++; continue; }
      liens.set(e.lien, { source_id: r.source_id, base: false });
      if (tn.length >= 12) titres.set(tn, { source_id: r.source_id, base: false });
      elements.push(e);
    }
    return { ...r, elements, compte: { ...r.compte, retenus: elements.length, doublons } };
  });
}

/** Clé d'unicité d'un élément dans sa source (identifiant stable, sinon le lien). */
export function cleElement(item, lien) {
  const g = nettoyerTexte(item?.guid, LONGUEURS.cle);
  if (g && !/^https?:/i.test(g)) return g;
  return (lien || g || "").replace(/\/+$/, "").slice(0, LONGUEURS.cle);
}
const dateItem = (item) => lireDate(item?.date) || lireDate((String(item?.description || "").match(/publi[ée] le ([0-9/]{10})/i) || [])[1]);

/**
 * Éléments normalisés d'une source pour une édition (jour de Paris du passage).
 * Retour : { elements, compte: { lus, retenus, anciens, hors_sujet, illisibles } }.
 * Tous les éléments illisibles (aucun titre ou lien exploitable) = ErreurFormat : jamais « rien de nouveau ».
 */
export function normaliserElements(source, items, { edition }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(edition || ""))) throw new Error("édition manquante (jour de Paris AAAA-MM-JJ)");
  const limite = ajouterJours(edition, -FENETRE_JOURS);
  const compte = { lus: 0, retenus: 0, anciens: 0, hors_sujet: 0, illisibles: 0 };
  const vus = new Set();
  const elements = [];
  const presse = estPresse(source);
  for (const it of Array.isArray(items) ? items : []) {
    compte.lus++;
    // Presse : nom du journal fixé par le catalogue (un flux = un journal).
    const journal = presse ? (nettoyerTexte(source.journal, LONGUEURS.journal) || null) : null;
    const titre = nettoyerTexte(it?.titre, LONGUEURS.titre);
    const lien = presse ? lienPresse(it?.lien, source.site) : lienAbsolu(it?.lien, source.site);
    const cle = cleElement(it, lien);
    if (!titre || !lien || !cle) { compte.illisibles++; continue; }
    // Presse : AUCUN texte d'article gardé (ni description ni résumé du flux) ; le filtre ne lit que le titre.
    const resume = presse ? "" : nettoyerTexte(it?.description, LONGUEURS.resume);
    if (!passeFiltre(source, { titre, resume, categorie: presse ? "" : nettoyerTexte(it?.categorie, 200) })) { compte.hors_sujet++; continue; }
    const date = dateItem(it);
    if (date && date < limite) { compte.anciens++; continue; }
    if (vus.has(cle)) continue;
    vus.add(cle);
    elements.push({ source_id: source.id, cle, titre, lien, resume: resume || null, date_publication: date, rubrique: source.rubrique,
      periode: periodeElement(date, edition), edition, ...(presse ? { image_url: imageSure(it?.image), journal } : {}) });
  }
  if (compte.lus > 0 && compte.illisibles === compte.lus) throw new ErreurFormat(`${compte.lus} élément(s) reçus, aucun lisible (titre ou lien absent : format changé)`);
  compte.retenus = elements.length;
  return { elements, compte };
}

/** Lit la réponse d'une source puis normalise. Lève ErreurFormat si la réponse n'a pas le format attendu. */
export function lireSource(source, texte, { edition }) {
  const parseur = PARSEURS[source.format];
  if (!parseur) throw new Error(`format de source inconnu : ${source.format}`);
  return normaliserElements(source, source.serie ? parseur(texte, source.serie) : parseur(texte), { edition });
}

// ── Écran du bureau : dernier passage, par source ──────────────────────────────────────────────────────
export const TEXTES_COLLECTE_BUREAU = {
  titre: "Quotidien immobilier — collecte des sources",
  chargement: "Chargement de l'état de la collecte…",
  erreur: "Impossible de lire l'état de la collecte. Cela ne veut pas dire qu'il n'y a pas d'actualité : réessayez ou prévenez un administrateur.",
  baseNonAJour: "La collecte n'est pas encore installée sur la base (mise en service à faire).",
  jamais: "La collecte n'a encore jamais tourné (premier passage prévu un jour ouvré à 6 h 15, heure de Paris).",
  sourceJamais: "pas encore collectée",
  rienDeNouveau: "source lue, rien de nouveau",
};
const dateHeure = (ts) => {
  const d = new Date(String(ts ?? ""));
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d).replace(" ", " à ").replace(":", " h ");
};
const jourFr = (j) => (j ? String(j).split("-").reverse().join("/") : "");
const pluriel = (n, s, p) => `${n} ${n > 1 ? p : s}`;
const tableAbsente = (e) => ["42P01", "PGRST205"].includes(String(e?.code || "")) || (/invest_quotidien_/.test(String(e?.message || "")) && /does not exist|could not find|schema cache/i.test(String(e?.message || "")));

/**
 * État affiché au bureau. `lecture` = { passages: {data, error}, collectes: {data, error}, elements: {data, error} }
 * (undefined pendant le chargement). `maintenant` (Date ou ISO) est fourni par l'écran.
 * États distincts : chargement, erreur de lecture, base pas à jour, jamais tourné, passage en cours / interrompu,
 * et par source : réussie avec nouveautés, réussie « source lue, rien de nouveau », échec (motif), non configurée
 * (clé manquante), pas collectée au dernier passage, jamais collectée.
 */
export function etatCollecteBureau(lecture, maintenant) {
  const T = TEXTES_COLLECTE_BUREAU;
  const base = { titre: T.titre, entete: [], sources: [], elements: [] };
  if (lecture === undefined) return { ...base, etat: "chargement", ton: "neutre", entete: [T.chargement] };
  const parts = ["passages", "collectes", "elements"].map((k) => lecture?.[k]);
  const err = parts.map((p) => (!p ? { message: "lecture absente" } : p.error)).find(Boolean);
  if (err) return tableAbsente(err) ? { ...base, etat: "base_pas_a_jour", ton: "attention", entete: [T.baseNonAJour] } : { ...base, etat: "erreur", ton: "erreur", entete: [T.erreur] };
  const passages = Array.isArray(lecture.passages.data) ? lecture.passages.data : [];
  const collectes = Array.isArray(lecture.collectes.data) ? lecture.collectes.data : [];
  const p = passages[0];
  if (!p) return { ...base, etat: "jamais", ton: "neutre", entete: [T.jamais],
    sources: SOURCES_QUOTIDIEN.map((s) => ({ id: s.id, nom: s.nom, etat: "jamais", ton: "neutre", ligne: T.sourceJamais })) };
  const ilYa = (ts) => (new Date(maintenant).getTime() - new Date(ts).getTime()) / 60000;
  let etat = "termine", ton = "neutre";
  const entete = [];
  if (p.statut === "en_cours") {
    if (ilYa(p.debut_le) > 15) { etat = "interrompu"; ton = "erreur"; entete.push(`Dernier passage commencé le ${dateHeure(p.debut_le)} et jamais terminé : la collecte a été interrompue. Les sources sans ligne ci-dessous n'ont pas été lues.`); }
    else { etat = "en_cours"; ton = "info"; entete.push(`Passage en cours (commencé le ${dateHeure(p.debut_le)}).`); }
  } else {
    entete.push(`Dernier passage : ${dateHeure(p.debut_le)} — édition du ${jourFr(p.edition)}.`);
  }
  if (maintenant && ilYa(p.debut_le) > 4 * 24 * 60) { ton = "erreur"; etat = etat === "termine" ? "ancien" : etat; entete.push("Aucun passage depuis plus de 4 jours : la tâche planifiée ne tourne peut-être plus."); }
  const sources = SOURCES_QUOTIDIEN.map((s) => {
    const dernier = collectes.filter((c) => c.source_id === s.id).sort((a, b) => String(b.cree_le).localeCompare(String(a.cree_le)))[0];
    const ici = dernier && dernier.passage_id === p.id;
    const quand = dernier ? dateHeure(dernier.cree_le) : "";
    if (!dernier) return { id: s.id, nom: s.nom, etat: "jamais", ton: "attention", ligne: `${T.sourceJamais}${p.statut === "en_cours" ? "" : " (absente du dernier passage)"}` };
    const pasIci = ici ? "" : ` — ATTENTION : pas lue au dernier passage (dernière lecture le ${quand})`;
    switch (dernier.statut) {
      case "reussie": {
        const n = Number(dernier.nb_nouveaux) || 0, lus = Number(dernier.nb_lus) || 0;
        const d = dernier.details && typeof dernier.details === "object" ? dernier.details : {};
        const hs = Number(d.hors_sujet) || 0;
        const db = Number(d.doublons) || 0;
        const ecartes = `${hs > 0 ? `, ${pluriel(hs, "écarté car hors du thème immobilier", "écartés car hors du thème immobilier")}` : ""}${db > 0 ? `, ${pluriel(db, "doublon d'un autre journal écarté", "doublons d'autres journaux écartés")}` : ""}`;
        const ligne = n > 0 ? `${pluriel(n, "nouvel élément", "nouveaux éléments")} (${pluriel(lus, "élément lu", "éléments lus")}${ecartes})`
          : hs > 0 && hs === lus ? `${T.rienDeNouveau} dans le thème (${pluriel(lus, "élément lu", "éléments lus")}, tous hors du thème immobilier)`
          : `${T.rienDeNouveau}${hs > 0 ? " dans le thème" : ""} (${pluriel(lus, "élément lu", "éléments lus")}${ecartes}, ${hs > 0 ? "les autres" : "tous"} déjà collectés ou hors période)`;
        // Limite de pages ou de temps atteinte : des textes n'ont pas été lus. Visible, jamais confondu avec « rien ».
        const tronque = d.tronque === true ? ` — ATTENTION : ${Number.isInteger(d.non_lus) ? pluriel(d.non_lus, "texte non lu", "textes non lus") : "des textes n'ont pas été lus"} (limite de pages atteinte)` : "";
        return { id: s.id, nom: s.nom, etat: n > 0 ? "nouveautes" : "rien_de_nouveau", ton: !ici || tronque ? "attention" : (n > 0 ? "info" : "neutre"), ligne: `${ligne}${tronque}${pasIci}`, quand };
      }
      case "echec":
        return { id: s.id, nom: s.nom, etat: "echec", ton: "erreur", ligne: `SOURCE INDISPONIBLE — ${nettoyerTexte(dernier.motif) || "échec sans motif"}${pasIci}`, quand };
      case "non_configuree":
        return { id: s.id, nom: s.nom, etat: "non_configuree", ton: "attention", ligne: `NON CONFIGURÉE — ${nettoyerTexte(dernier.motif) || "clé d'accès absente"}${pasIci}`, quand };
      default:
        return { id: s.id, nom: s.nom, etat: "inconnu", ton: "attention", ligne: `statut inconnu « ${nettoyerTexte(dernier.statut) || "vide"} »${pasIci}`, quand };
    }
  });
  if (sources.some((s) => s.ton === "erreur") && ton !== "erreur") ton = "attention";
  const elements = (Array.isArray(lecture.elements.data) ? lecture.elements.data : []).map((e) => ({
    source: sourceParId(e.source_id)?.nom || e.source_id, titre: nettoyerTexte(e.titre, LONGUEURS.titre), lien: lienAbsolu(e.lien),
    date: e.date_publication ? jourFr(e.date_publication) : "date non indiquée par la source", weekEnd: e.periode === "week_end",
  })).filter((e) => e.titre && e.lien);
  return { ...base, etat, ton, entete, sources, elements };
}
