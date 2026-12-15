// supabase/functions/_partage/prospectionSuivi.mjs — Règles de suivi des
// prospects (module pur).
//
// UNE SEULE SOURCE, partagée telle quelle par :
//   - le front : façades src/Invest/prospectionSuivi.mjs et .js
//     (`export * from …`), page Prospection (« À mettre à jour », « Ma journée ») ;
//   - Deno : fonction Edge invest-rappel-matin (rappel du matin des commerciaux),
//     via _partage/investRappelMatin.mjs ;
//   - scripts/verif-invest-prospection-suivi.mjs et verif-invest-rappel-matin.mjs.
// Ne rien importer de src/ (une fonction Edge ne déploie que son dossier et _partage).
//
// Trois règles de la page Prospection :
//   1. Motif de perte : un prospect ne passe en « Perdu » qu'avec un motif.
//   2. Prochaine action : un prospect actif a toujours une suite (quoi + quand,
//      date du jour ou à venir) quand on change son étape ou qu'on note un échange.
//   3. Remise à plat : la file des prospects actifs dont la suite est dépassée
//      ou absente, du plus ancien retard au plus récent.
//   4. Garde-fous contre les mises à jour « de façade » :
//      - prochaine action à 31 jours au plus, sauf prospect « long terme »
//        justifié (donnees.suivi.long_terme = { justification, depuis }) ;
//      - au plus 2 reports sans échange noté (donnees.suivi.reports_sans_echange) ;
//      - « Fait » exige un résultat (répondeur, échange, RDV pris…).
//
// Aucun accès Supabase, aucune horloge : le jour (« AAAA-MM-JJ ») arrive en
// paramètre. Façades front : src/Invest/prospectionSuivi.mjs et .js.

/** Motifs de perte proposés. L'identifiant est écrit dans invest_prospects.raison_perte. */
export const MOTIFS_PERTE = [
  { id: "prix", label: "Trop cher / honoraires" },
  { id: "pas_le_moment", label: "Pas le bon moment" },
  { id: "financement", label: "Financement refusé ou insuffisant" },
  { id: "injoignable", label: "Injoignable" },
  { id: "concurrent", label: "Parti ailleurs (concurrent, agence, seul)" },
  { id: "pas_serieux", label: "Projet pas sérieux / hors cible" },
  { id: "autre", label: "Autre" },
];

const STATUTS_TERMINES = ["perdu", "signe", "converti"];

/** Un prospect actif est encore dans le tunnel (ni perdu, ni signé, ni converti). */
export function estActif(statut) {
  return !STATUTS_TERMINES.includes(statut || "nouveau");
}

/** Libellé d'un motif enregistré ; texte libre ancien affiché tel quel ; vide = null. */
export function libelleMotifPerte(raison) {
  const r = String(raison || "").trim();
  if (!r) return null;
  const [id, ...reste] = r.split(" — ");
  const motif = MOTIFS_PERTE.find((m) => m.id === id);
  if (!motif) return r;
  const detail = reste.join(" — ").trim();
  return detail ? `${motif.label} — ${detail}` : motif.label;
}

/**
 * Contrôle d'une perte. Renvoie { ok, erreur, raison_perte } ; raison_perte est
 * la valeur à écrire en base (« id » ou « id — précision »).
 */
export function validerPerte({ motif, precision } = {}) {
  const m = MOTIFS_PERTE.find((x) => x.id === motif);
  if (!m) return { ok: false, erreur: "Choisis le motif de la perte." };
  const p = String(precision || "").trim();
  if (m.id === "autre" && !p) return { ok: false, erreur: "Pour « Autre », précise le motif en quelques mots." };
  return { ok: true, erreur: null, raison_perte: p ? `${m.id} — ${p}` : m.id };
}

function dateValide(v) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v || "").slice(0, 10)) && Number.isFinite(Date.parse(String(v).slice(0, 10)));
}

/**
 * Horizon maximal d'une prochaine action, en jours après aujourd'hui.
 * 31 et pas 30 : le report « +1 mois » (au plus 31 jours, ex. 15/12 → 15/01)
 * doit toujours rester possible.
 */
export const JOURS_MAX_SUITE = 31;

/** Dernière date acceptée pour une prochaine action (prospect non « long terme »). */
export function dateMaxSuite(jour) {
  return ajouterJours(jour, JOURS_MAX_SUITE);
}

/**
 * Contrôle d'une suite (prochaine action). Renvoie { ok, erreur }.
 * La date doit être le jour même ou plus tard : une suite déjà dépassée
 * n'est pas une suite. Sans l'option longTerme, elle doit aussi tomber au plus
 * JOURS_MAX_SUITE jours après le jour (contrôle fait seulement si le jour est donné).
 */
export function validerSuite({ prochaine_action, date_prochaine_action } = {}, jour, { longTerme = false } = {}) {
  if (!String(prochaine_action || "").trim()) return { ok: false, erreur: "Indique la prochaine action (appeler, envoyer un message…)." };
  if (!date_prochaine_action) return { ok: false, erreur: "Indique la date de la prochaine action." };
  if (!dateValide(date_prochaine_action)) return { ok: false, erreur: "Date de la prochaine action illisible." };
  if (jour && String(date_prochaine_action).slice(0, 10) < String(jour).slice(0, 10)) {
    return { ok: false, erreur: "La date de la prochaine action est déjà passée : choisis aujourd'hui ou plus tard." };
  }
  if (jour && !longTerme && String(date_prochaine_action).slice(0, 10) > dateMaxSuite(jour)) {
    return { ok: false, erreur: MESSAGE_TROP_LOIN };
  }
  return { ok: true, erreur: null };
}

export const MESSAGE_TROP_LOIN = `La prochaine action est à plus de ${JOURS_MAX_SUITE} jours : choisis une date plus proche, ou coche « Prospect long terme » avec une justification.`;

// ── Prospect « long terme » ──

/** Le prospect est-il marqué « long terme » (avec une justification) ? */
export function estLongTerme(donnees) {
  const lt = donnees?.suivi?.long_terme;
  return Boolean(lt && String(lt.justification || "").trim());
}

/** Contrôle de la case « Prospect long terme » : cochée, elle exige une justification. */
export function validerLongTerme({ coche, justification } = {}) {
  if (!coche) return { ok: true, erreur: null };
  if (!String(justification || "").trim()) {
    return { ok: false, erreur: "Prospect long terme : écris pourquoi (ex : projet prévu pour 2028, attend la vente de sa résidence)." };
  }
  return { ok: true, erreur: null };
}

/**
 * Valeur à écrire dans donnees.suivi.long_terme : { justification, depuis } si
 * la case est cochée (on garde la date d'origine si le prospect l'était déjà),
 * null sinon.
 */
export function longTermeAEcrire(ancien, { coche, justification } = {}, jour) {
  if (!coche) return null;
  const j = String(justification || "").trim();
  const depuis = ancien && String(ancien.justification || "").trim() && ancien.depuis ? ancien.depuis : String(jour).slice(0, 10);
  return { justification: j, depuis };
}

/** Suite complète : case long terme (justification) puis prochaine action. */
export function validerSuiteEtLongTerme(valeur = {}, jour) {
  const lt = validerLongTerme({ coche: valeur.long_terme, justification: valeur.justification_long_terme });
  if (!lt.ok) return lt;
  return validerSuite(valeur, jour, { longTerme: Boolean(valeur.long_terme) });
}

// ── Reports sans échange ──

/** Au-delà de ce nombre de reports sans échange noté, un nouveau report est refusé. */
export const MAX_REPORTS_SANS_ECHANGE = 2;

export const RAISON_REPORT_BLOQUE = `${MAX_REPORTS_SANS_ECHANGE} reports sans échange : note un échange, change l'étape ou classe perdu`;

/** Nombre de reports sans échange enregistrés (0 si absent ou illisible). */
export function reportsSansEchange(donnees) {
  const n = Number(donnees?.suivi?.reports_sans_echange);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Un nouveau report est-il permis ? Renvoie { ok, raison }. */
export function reportAutorise(donnees) {
  if (reportsSansEchange(donnees) >= MAX_REPORTS_SANS_ECHANGE) return { ok: false, raison: RAISON_REPORT_BLOQUE };
  return { ok: true, raison: null };
}

/** Libellé du compteur pour l'écran de remise à plat (null à 0). */
export function libelleReports(donnees) {
  const n = reportsSansEchange(donnees);
  if (!n) return null;
  return `Reporté ${n} fois sans échange`;
}

/**
 * Un enregistrement de fiche est-il un report ? Oui quand le prospect est actif,
 * garde son étape, avait déjà une date et que la nouvelle date est plus tard.
 * Fixer une date à un prospect qui n'en avait pas n'est pas un report.
 */
export function estUnReport(avant = {}, apres = {}) {
  if (!estActif(apres.statut) || (avant.statut || "nouveau") !== (apres.statut || "nouveau")) return false;
  const a = avant.date_prochaine_action;
  const b = apres.date_prochaine_action;
  if (!a || !b || !dateValide(a) || !dateValide(b)) return false;
  return String(b).slice(0, 10) > String(a).slice(0, 10);
}

// ── Résultat obligatoire pour « Fait » (remise à plat) ──

/**
 * Résultats proposés. « Répondeur / pas de réponse » n'est pas un échange :
 * il compte comme un report (sinon il suffirait de le cocher pour contourner
 * la limite des reports).
 */
export const RESULTATS_FAIT = [
  { id: "repondeur", label: "Répondeur / pas de réponse", echange: false },
  { id: "echange", label: "Échange", echange: true },
  { id: "rdv", label: "RDV pris", echange: true },
  { id: "pas_interesse", label: "Pas intéressé", echange: true },
  { id: "autre", label: "Autre", echange: true },
];

/**
 * Contrôle de « Fait, prochaine étape ». Renvoie { ok, erreur, resultat, reports }
 * où resultat est le libellé à écrire dans l'historique et reports la nouvelle
 * valeur du compteur. Un changement d'étape remet toujours le compteur à 0.
 */
export function validerFait({ resultat, changementEtape = false } = {}, donnees) {
  const r = RESULTATS_FAIT.find((x) => x.id === resultat);
  if (!r) return { ok: false, erreur: "Choisis le résultat de l'action (répondeur, échange, RDV pris…)." };
  if (changementEtape) return { ok: true, erreur: null, resultat: r.label, reports: 0 };
  if (r.echange) return { ok: true, erreur: null, resultat: r.label, reports: 0 };
  const a = reportAutorise(donnees);
  if (!a.ok) return { ok: false, erreur: `Répondeur : ${a.raison}.` };
  return { ok: true, erreur: null, resultat: r.label, reports: reportsSansEchange(donnees) + 1 };
}

/**
 * Nouvelles données du prospect avec un suivi modifié : on part de la valeur
 * lue en base (à jour) et on ne remplace que les clés de suivi données.
 */
export function donneesAvecSuivi(donnees, patchSuivi = {}) {
  const base = donnees && typeof donnees === "object" ? donnees : {};
  const suivi = base.suivi && typeof base.suivi === "object" ? base.suivi : {};
  return { ...base, suivi: { ...suivi, ...patchSuivi } };
}

/**
 * Une suite est à jour quand l'action est écrite et que sa date n'est pas dépassée.
 * Une date lointaine (au-delà de 31 jours) n'est pas un retard : la limite
 * s'applique quand on fixe une suite, pas pour juger une suite existante.
 */
export function suiteAJour(p, jour) {
  return validerSuite(p || {}, jour, { longTerme: true }).ok;
}

/** La date dépasse-t-elle l'horizon de 31 jours (prospect non « long terme ») ? */
export function depasseHorizon(date, jour, { longTerme = false } = {}) {
  if (longTerme || !date || !dateValide(date) || !jour) return false;
  return String(date).slice(0, 10) > dateMaxSuite(jour);
}

/** Ajoute n jours à une date « AAAA-MM-JJ » (calcul en UTC, sans horloge). */
export function ajouterJours(jour, n) {
  const d = new Date(`${String(jour).slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Ajoute n mois ; un 31 devient le dernier jour du mois visé. */
export function ajouterMois(jour, n) {
  const [a, m, j] = String(jour).slice(0, 10).split("-").map(Number);
  const cible = new Date(Date.UTC(a, m - 1 + n, 1));
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
  cible.setUTCDate(Math.min(j, dernier));
  return cible.toISOString().slice(0, 10);
}

/** Reports proposés dans la remise à plat. */
export const REPORTS = [
  { id: "3j", label: "+3 jours" },
  { id: "1s", label: "+1 semaine" },
  { id: "1m", label: "+1 mois" },
];

/** Nouvelle date d'un report, comptée à partir du jour (pas de l'ancienne date dépassée). */
export function dateReport(jour, id) {
  if (id === "3j") return ajouterJours(jour, 3);
  if (id === "1s") return ajouterJours(jour, 7);
  if (id === "1m") return ajouterMois(jour, 1);
  throw new Error(`Report inconnu : ${id}`);
}

/** Jours de retard d'une suite (0 si à jour ; null si aucune date). */
export function joursRetardSuite(p, jour) {
  const d = p?.date_prochaine_action;
  if (!d || !dateValide(d)) return null;
  const ecart = Math.round((Date.parse(String(jour).slice(0, 10)) - Date.parse(String(d).slice(0, 10))) / 86400000);
  return ecart > 0 ? ecart : 0;
}

/**
 * File de la remise à plat. Prospects actifs dont la suite est dépassée ou
 * absente. Les fiches du CRM Clients affichées en lecture (_depuisCrm) ne se
 * modifient pas ici : elles sont comptées à part, jamais mêlées à la file.
 * Ordre : sans date d'abord, puis du plus ancien retard au plus récent.
 */
export function fileRemiseAPlat(prospects, jour) {
  const file = [];
  let crmEnRetard = 0;
  for (const p of prospects || []) {
    if (!p || !estActif(p.statut) || suiteAJour(p, jour)) continue;
    if (p._depuisCrm) { crmEnRetard += 1; continue; }
    file.push(p);
  }
  const cle = (p) => (p.date_prochaine_action && dateValide(p.date_prochaine_action) ? String(p.date_prochaine_action).slice(0, 10) : "");
  file.sort((a, b) => cle(a).localeCompare(cle(b)) || String(a.id).localeCompare(String(b.id)));
  return { file, crmEnRetard };
}

/**
 * Répartition des prospects perdus par motif, pour l'onglet Analyse. Les
 * perdus sans motif (classés avant la règle) ont leur propre ligne : on ne
 * les range jamais dans « Autre ».
 */
export function repartitionMotifsPerte(prospects) {
  const perdus = (prospects || []).filter((p) => p?.statut === "perdu");
  const lignes = MOTIFS_PERTE.map((m) => ({ id: m.id, label: m.label, value: 0 }));
  let sansMotif = 0;
  let anciens = 0;
  for (const p of perdus) {
    const r = String(p.raison_perte || "").trim();
    if (!r) { sansMotif += 1; continue; }
    const ligne = lignes.find((l) => l.id === r.split(" — ")[0]);
    if (ligne) ligne.value += 1; else anciens += 1;
  }
  const res = lignes.filter((l) => l.value > 0);
  if (anciens) res.push({ id: "texte_libre", label: "Motif saisi en texte libre", value: anciens });
  if (sansMotif) res.push({ id: "sans_motif", label: "Sans motif (classés avant la règle)", value: sansMotif });
  return res.sort((a, b) => b.value - a.value);
}

// ── Conseiller responsable d'un prospect ──
//
// Le responsable est saisi à la main (« Tom Fourmond », « TOM FOURMOND »,
// parfois un prénom seul « Tom »). Même règle que la vue « Par conseiller » :
// clé sans accents ni majuscules ; deux clés désignent la même personne si
// elles sont égales ou si l'une est le début de l'autre suivi d'un espace
// (« tom » ↔ « tom fourmond »). Les variantes de Matthieu sont regroupées.

/** Clé de comparaison d'un nom de conseiller ("" si vide). */
export function cleConseiller(nom) {
  const n = String(nom || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  if (!n) return "";
  if (n === "matthieu" || n === "matthieu fumoleau" || n.includes("mf.centralisation") || (n.includes("matthieu") && n.includes("fumoleau"))) {
    return "matthieu-fumoleau";
  }
  return n;
}

/** Deux clés de conseiller désignent-elles la même personne ? (clé vide : jamais) */
export function memeConseiller(cleA, cleB) {
  if (!cleA || !cleB) return false;
  return cleA === cleB || cleA.startsWith(cleB + " ") || cleB.startsWith(cleA + " ");
}

/** La personne `nom` est-elle le responsable saisi `responsable` ? */
export function estResponsable(nom, responsable) {
  return memeConseiller(cleConseiller(nom), cleConseiller(responsable));
}

// ── Écran « À mettre à jour » des commerciaux ──

/** Seul ce rôle est conduit à l'écran « À mettre à jour ». */
export const ROLE_MISE_A_JOUR = "commercial";

/**
 * File « à mettre à jour » d'un commercial : la file de la remise à plat
 * (actifs en retard dès le 1er jour, ou sans suite ; fiches du CRM exclues)
 * restreinte aux prospects dont il est responsable. Un prospect sans
 * responsable ou d'un autre conseiller n'y est pas.
 */
export function fileMiseAJourCommercial(prospects, jour, nomCommercial) {
  const cle = cleConseiller(nomCommercial);
  if (!cle) return [];
  return fileRemiseAPlat(prospects, jour).file.filter((p) => memeConseiller(cle, cleConseiller(p.responsable)));
}

/**
 * État de l'écran « À mettre à jour » pour l'utilisateur.
 *   chargement : "en_cours" | "erreur" | "ok" (liste des prospects)
 * Renvoie { etat, ouvrir, file } avec etat :
 *   "non_concerne"  — rôle autre que commercial : jamais d'écran ;
 *   "en_attente"    — liste pas encore chargée : on ne conclut rien ;
 *   "impossible"    — liste non chargée, ou commercial sans nom : on ne peut
 *                     pas vérifier, et on le dit (jamais « rien à mettre à jour ») ;
 *   "a_jour"        — rien en retard : pas d'écran ;
 *   "a_mettre_a_jour" — au moins un prospect : l'écran s'ouvre.
 */
export function etatMiseAJour({ role, nom, prospects, jour, chargement } = {}) {
  if (role !== ROLE_MISE_A_JOUR) return { etat: "non_concerne", ouvrir: false, file: [] };
  if (chargement === "erreur") return { etat: "impossible", ouvrir: true, file: [], raison: "la liste des prospects n'a pas pu être chargée" };
  if (chargement !== "ok") return { etat: "en_attente", ouvrir: false, file: [] };
  if (!cleConseiller(nom)) return { etat: "impossible", ouvrir: true, file: [], raison: "ton nom n'est pas renseigné dans ton compte : impossible de retrouver tes prospects" };
  const file = fileMiseAJourCommercial(prospects, jour, nom);
  if (!file.length) return { etat: "a_jour", ouvrir: false, file };
  return { etat: "a_mettre_a_jour", ouvrir: true, file };
}

/** Texte d'explication de l'écran (n prospects en retard ou sans suite). */
export function texteMiseAJour(file, jour) {
  const sansSuite = file.filter((p) => joursRetardSuite(p, jour) === null || !String(p.prochaine_action || "").trim()).length;
  const enRetard = file.length - sansSuite;
  const morceaux = [];
  if (enRetard) morceaux.push(`${enRetard} prospect${enRetard > 1 ? "s" : ""} en retard`);
  if (sansSuite) morceaux.push(`${sansSuite} sans prochaine action datée`);
  return `Tu es responsable de ${morceaux.join(" et ")}. Mets-les à jour un par un : reporter, noter ce qui a été fait avec la prochaine étape, ou classer perdu.`;
}

/** Clé (stockage de session du navigateur) du jour où « Plus tard » a été choisi. */
export const CLE_MISE_A_JOUR_PLUS_TARD = "profero.invest.miseAJour.plusTard";

/** « Plus tard » : l'écran reste fermé pour la journée dans cette session. */
export function miseAJourRepoussee(valeurStockee, jour) {
  return Boolean(valeurStockee) && String(valeurStockee).slice(0, 10) === String(jour).slice(0, 10);
}

/**
 * À l'ouverture de la partie Invest : conduire l'utilisateur sur la page
 * Prospection (où l'écran « À mettre à jour » s'ouvre) ? Oui pour un commercial
 * qui voit la Prospection et n'a pas choisi « Plus tard » aujourd'hui. Les
 * autres rôles gardent leur page d'arrivée habituelle.
 */
export function conduireVersMiseAJour({ role, peutVoirProspection, valeurStockee, jour } = {}) {
  return role === ROLE_MISE_A_JOUR && Boolean(peutVoirProspection) && !miseAJourRepoussee(valeurStockee, jour);
}

// ── Blocage réel de la partie Invest (tâche 3b) ──
//
// Avant la date de bascule : période d'essai de la tâche 3a (écran fermable
// « Plus tard »), rien n'est bloqué. À partir de la date de bascule, un
// commercial dont la file « À mettre à jour » (fileMiseAJourCommercial, via
// etatMiseAJour : même règle, même module) n'est pas vide n'a plus accès qu'à
// cet écran. Dès que la file est vide : accès normal.
//
// La date se règle dans Réglages Invest (planning_config, clé ci-dessous,
// valeur { date_bascule: "AAAA-MM-JJ" }). Elle n'est pas codée en dur : la
// valeur par défaut ne sert que si aucun réglage n'est enregistré, ou s'il ne
// peut pas être lu (date décidée par Matthieu le 15/12/2026).

/** Clé planning_config du réglage de la date de bascule. */
export const CLE_CONFIG_BLOCAGE = "invest_blocage_commerciaux";

/** Date de bascule par défaut (décision de Matthieu du 15/12/2026). */
export const DATE_BASCULE_DEFAUT = "2027-01-04";

/**
 * Date de bascule à appliquer, d'après la lecture du réglage.
 *   lecture : { value, error } de planning_config (value = colonne jsonb, ou null si absente).
 * Renvoie { date, source, avertissement } :
 *   source "reglage"  — date lue dans le réglage ;
 *   source "defaut"   — aucun réglage enregistré : date par défaut ;
 *   source "illisible" — réglage illisible ou lecture en erreur : date par
 *                       défaut, avec un avertissement (jamais « pas de blocage »).
 */
export function dateBasculeDepuisReglage(lecture) {
  if (lecture?.error) {
    return { date: DATE_BASCULE_DEFAUT, source: "illisible", avertissement: `réglage de la date de blocage illisible (${lecture.error.message || "erreur inconnue"}) : date par défaut appliquée` };
  }
  const v = lecture?.value;
  if (v === null || v === undefined) return { date: DATE_BASCULE_DEFAUT, source: "defaut", avertissement: "" };
  const d = typeof v === "object" ? v.date_bascule : v;
  if (d && dateValide(d)) return { date: String(d).slice(0, 10), source: "reglage", avertissement: "" };
  return { date: DATE_BASCULE_DEFAUT, source: "illisible", avertissement: "réglage de la date de blocage invalide : date par défaut appliquée" };
}

/** Valeur à enregistrer pour une date choisie par l'admin (null si la date est invalide). */
export function valeurReglageBlocage(date) {
  return date && dateValide(date) ? { date_bascule: String(date).slice(0, 10) } : null;
}

/** Le blocage réel est-il en vigueur pour ce rôle ce jour-là ? (commercial, jour ≥ date de bascule) */
export function blocageEnVigueur({ role, jour, dateBascule } = {}) {
  if (role !== ROLE_MISE_A_JOUR) return false;
  if (!dateValide(jour) || !dateValide(dateBascule)) return false;
  return String(jour).slice(0, 10) >= String(dateBascule).slice(0, 10);
}

/**
 * État du blocage de la partie Invest pour l'utilisateur.
 * Mêmes entrées que etatMiseAJour, plus dateBascule.
 * Renvoie { etat, bloque, file, raison } avec etat :
 *   "non_concerne" — rôle autre que commercial : jamais bloqué ;
 *   "essai"        — avant la date de bascule : comportement de la tâche 3a
 *                    (écran fermable), rien n'est bloqué ;
 *   "verification" — liste pas encore chargée : la partie Invest reste fermée
 *                    le temps de vérifier (on ne débloque pas sans savoir) ;
 *   "impossible"   — liste non chargée (erreur) ou nom absent du compte : la
 *                    partie Invest reste fermée, l'écran dit pourquoi et
 *                    propose « Réessayer » (jamais un déblocage silencieux) ;
 *   "bloque"       — au moins un prospect à mettre à jour : seul l'écran
 *                    « À mettre à jour » est ouvert, sans « Plus tard » ;
 *   "libre"        — rien en retard : accès normal.
 */
export function etatBlocageInvest({ role, nom, prospects, jour, chargement, dateBascule } = {}) {
  if (role !== ROLE_MISE_A_JOUR) return { etat: "non_concerne", bloque: false, file: [] };
  if (!blocageEnVigueur({ role, jour, dateBascule })) return { etat: "essai", bloque: false, file: [] };
  const m = etatMiseAJour({ role, nom, prospects, jour, chargement });
  if (m.etat === "en_attente") return { etat: "verification", bloque: true, file: [] };
  if (m.etat === "impossible") return { etat: "impossible", bloque: true, file: [], raison: m.raison };
  if (m.etat === "a_mettre_a_jour") return { etat: "bloque", bloque: true, file: m.file };
  return { etat: "libre", bloque: false, file: [] };
}

// ── « Ma journée » ──
//
// La liste du jour d'une personne : ses prospects actifs (même rapprochement
// responsable ↔ personne que l'écran « À mettre à jour »), en trois blocs :
//   « En retard »        — suite dépassée ou absente (normalement vide grâce
//                          à l'écran « À mettre à jour ») ;
//   « Aujourd'hui »      — prochaine action datée d'aujourd'hui, ou RDV du jour ;
//   « À venir (7 jours) » — prochaine action ou RDV dans les 7 jours suivants.
// Un prospect n'est que dans un bloc (le premier qui convient, dans cet ordre).
// Les fiches du CRM Clients (_depuisCrm) ne s'y traitent pas : comptées à part.
//
// Tri dans chaque bloc (score = score de transformation de la page, sur 100,
// passé en paramètre ; sans score, 0 pour tous) :
//   En retard   : score décroissant, puis sans date d'abord, puis plus ancien retard ;
//   Aujourd'hui : score décroissant ;
//   À venir     : date la plus proche (action ou RDV), puis score décroissant.
// À égalité : identifiant, pour un ordre stable.

/** Nombre de jours couverts par le bloc « À venir ». */
export const JOURS_A_VENIR = 7;

/** Identifiant de la vue « Ma journée » dans la page Prospection. */
export const VUE_JOURNEE = "journee";

/** Vue d'arrivée sur la Prospection : « Ma journée » pour un commercial, le pipeline sinon. */
export function vueParDefaut(role) {
  return role === ROLE_MISE_A_JOUR ? VUE_JOURNEE : "pipeline";
}

/** Rôles qui peuvent afficher la journée d'un autre conseiller (lecture comme ailleurs dans la page). */
export const ROLES_CHOIX_CONSEILLER_JOURNEE = ["admin", "direction"];

export function peutChoisirConseillerJournee(role) {
  return ROLES_CHOIX_CONSEILLER_JOURNEE.includes(role);
}

export const BLOCS_JOURNEE = [
  { id: "retard", titre: "En retard" },
  { id: "aujourdhui", titre: "Aujourd'hui" },
  { id: "a_venir", titre: `À venir (${JOURS_A_VENIR} jours)` },
];

function jourDe(v) {
  return v && dateValide(v) ? String(v).slice(0, 10) : "";
}

/**
 * Bloc d'un prospect actif dans « Ma journée » : "retard" | "aujourdhui" |
 * "a_venir" | null (rien de prévu dans les 7 jours).
 */
export function blocJournee(p, jour) {
  if (!p || !estActif(p.statut)) return null;
  if (!suiteAJour(p, jour)) return "retard";
  const j = String(jour).slice(0, 10);
  const action = jourDe(p.date_prochaine_action);
  const rdv = jourDe(p.date_rdv);
  if (action === j || rdv === j) return "aujourdhui";
  const fin = ajouterJours(j, JOURS_A_VENIR);
  const dansFenetre = (d) => d > j && d <= fin;
  if (dansFenetre(action) || dansFenetre(rdv)) return "a_venir";
  return null;
}

/** Première date du prospect dans la fenêtre « À venir » (action ou RDV). */
function prochaineDate(p, jour) {
  const j = String(jour).slice(0, 10);
  const dates = [jourDe(p.date_prochaine_action), jourDe(p.date_rdv)].filter((d) => d && d > j).sort();
  return dates[0] || "";
}

/**
 * Ligne de « Ma journée » : { prospect, bloc, score, rdvDuJour, dateRdv, retard }.
 * retard : jours de retard (null sans date) ; rdvDuJour : RDV daté d'aujourd'hui.
 */
function ligneJournee(p, bloc, jour, score) {
  const rdv = jourDe(p.date_rdv);
  return {
    prospect: p,
    bloc,
    score: Number.isFinite(Number(score(p))) ? Number(score(p)) : 0,
    rdvDuJour: rdv === String(jour).slice(0, 10),
    dateRdv: rdv || null,
    retard: joursRetardSuite(p, jour),
  };
}

function trierBloc(id, lignes, jour) {
  const parId = (a, b) => String(a.prospect.id).localeCompare(String(b.prospect.id));
  const cleDate = (l) => jourDe(l.prospect.date_prochaine_action);
  if (id === "retard") return lignes.sort((a, b) => b.score - a.score || cleDate(a).localeCompare(cleDate(b)) || parId(a, b));
  if (id === "a_venir") return lignes.sort((a, b) => prochaineDate(a.prospect, jour).localeCompare(prochaineDate(b.prospect, jour)) || b.score - a.score || parId(a, b));
  return lignes.sort((a, b) => b.score - a.score || parId(a, b));
}

/**
 * Journée d'une personne.
 *   chargement : "en_cours" | "erreur" | "ok" (liste des prospects)
 *   score      : fonction (prospect) => nombre (score de transformation)
 * Renvoie { etat, raison, blocs, actifsAMonNom, crmAMonNom } avec etat :
 *   "en_attente"     — liste en cours de chargement : on ne conclut rien ;
 *   "impossible"     — liste non chargée, ou nom absent : on le dit
 *                      (jamais « aucun prospect ») ;
 *   "aucun_prospect" — la personne n'est responsable d'aucun prospect actif ;
 *   "rien_de_prevu"  — des prospects, mais rien en retard ni dans les 7 jours ;
 *   "ok"             — au moins une ligne.
 * blocs : [{ id, titre, lignes }] toujours dans l'ordre En retard, Aujourd'hui, À venir.
 */
export function journeeConseiller({ prospects, jour, nom, chargement, score } = {}) {
  const vides = () => BLOCS_JOURNEE.map((b) => ({ ...b, lignes: [] }));
  if (chargement === "erreur") return { etat: "impossible", raison: "la liste des prospects n'a pas pu être chargée", blocs: vides(), actifsAMonNom: null, crmAMonNom: 0 };
  if (chargement !== "ok") return { etat: "en_attente", raison: null, blocs: vides(), actifsAMonNom: null, crmAMonNom: 0 };
  const cle = cleConseiller(nom);
  if (!cle) return { etat: "impossible", raison: "aucun nom de conseiller : impossible de retrouver les prospects à ce nom", blocs: vides(), actifsAMonNom: null, crmAMonNom: 0 };
  const noter = typeof score === "function" ? score : () => 0;
  const blocs = vides();
  let actifsAMonNom = 0;
  let crmAMonNom = 0;
  for (const p of prospects || []) {
    if (!p || !estActif(p.statut) || !memeConseiller(cle, cleConseiller(p.responsable))) continue;
    const bloc = blocJournee(p, jour);
    if (p._depuisCrm) { if (bloc) crmAMonNom += 1; continue; }
    actifsAMonNom += 1;
    if (bloc) blocs.find((b) => b.id === bloc).lignes.push(ligneJournee(p, bloc, jour, noter));
  }
  for (const b of blocs) trierBloc(b.id, b.lignes, jour);
  const total = blocs.reduce((s, b) => s + b.lignes.length, 0);
  const etat = !actifsAMonNom ? "aucun_prospect" : total ? "ok" : "rien_de_prevu";
  return { etat, raison: null, blocs, actifsAMonNom, crmAMonNom };
}

// ── Saisie rapide d'un appel (« Appelé ») ──

/**
 * Après un appel, que proposer ?
 *   passerEnRdv : « RDV pris » et le prospect est avant l'étape RDV
 *                 (nouveau, contact, à relancer) ;
 *   classerPerdu : « Pas intéressé ».
 */
export function propositionsApresAppel(resultat, statut) {
  const s = String(statut || "nouveau");
  const avantRdv = s === "nouveau" || s === "contact" || s.startsWith("relance");
  return { passerEnRdv: resultat === "rdv" && avantRdv, classerPerdu: resultat === "pas_interesse" };
}

/**
 * Contrôle de la saisie rapide d'un appel, avant enregistrement. Mêmes règles
 * que « Fait, prochaine étape » : résultat obligatoire, répondeur = report
 * (refusé au 3e sans échange, sauf changement d'étape), suite datée valide
 * (31 jours maximum sauf long terme justifié). Renvoie { ok, erreur }.
 */
export function validerAppel({ resultat, suite, changementEtape = false } = {}, donnees, jour) {
  const f = validerFait({ resultat, changementEtape }, donnees);
  if (!f.ok) return { ok: false, erreur: f.erreur };
  const v = validerSuiteEtLongTerme(suite || {}, jour);
  if (!v.ok) return v;
  return { ok: true, erreur: null };
}

/** Texte de l'historique pour un appel : « Appel · résultat : X · note : … ». */
export function resumeAppel(resultatLibelle, note) {
  const n = String(note || "").trim();
  return `Appel · résultat : ${resultatLibelle}${n ? ` · note : ${n}` : ""}`;
}
