// src/Invest/quotidien/quotidienBrouillons.mjs — Quotidien immobilier, tâche 16 du projet portail-client-invest :
// brouillons d'articles rédigés par l'IA chaque jour ouvré (prêts à 7 h, heure de Paris), file de validation, e-mail
// du matin à la SEULE adresse Profero de Matthieu.
//
// MODULE PUR : aucun accès réseau ni Supabase, aucune horloge, aucun effet de bord ; les éléments collectés, la date
// d'édition, le profil de l'utilisateur et la réponse du modèle arrivent en paramètre. Façade front :
// ./quotidienBrouillons.js. L'appel au modèle, la lecture et l'écriture en base et l'envoi de l'e-mail sont dans
// api/_cron/cron-quotidien-brouillons.js ; la validation par l'écran passe par la fonction de base
// invest_quotidien_decider_article (supabase/migrations/20261214180000_quotidien_brouillons.sql), qui applique les
// MÊMES règles que peutDecider() ci-dessous (la base fait foi : l'écran ne fait que griser un bouton).
//
// Règles (skill quotidien-immobilier, fichier projet) :
//   - MATIÈRE : seules les sources officielles et les indicateurs INSEE servent à rédiger. La PRESSE (titres et
//     visuels d'éditeurs, page interne seulement) et la famille « reference » (Observatoire Crédit Logement / CSA,
//     Euribor : leurs encarts seulement) sont EXCLUES, ainsi que toute source inconnue du catalogue.
//   - Chaque brouillon cite ses sources (nom, lien, date) : elles sont reconstruites depuis les éléments collectés,
//     JAMAIS depuis le texte du modèle ; un lien cité par le modèle qui n'est pas celui d'un élément fourni fait
//     rejeter le brouillon.
//   - VALIDATION : taux, conditions bancaires, marché → un conseiller (ou Matthieu) ; lois et réglementation,
//     fiscalité, jurisprudence → Matthieu UNIQUEMENT ; un article qui touche plusieurs rubriques suit la règle la plus
//     stricte ; une rubrique inconnue suit la règle la plus stricte. Rien n'est publié sans validation.
//   - E-MAIL DU MATIN : destinataire unique et figé, l'adresse Profero de Matthieu (« Envoie moi le quotidien sur mon
//     adresse Profero. Je veux tester sur mon adresse avant de la tester sur les clients », 11/12/2026). Jamais une
//     liste de clients, jamais un autre destinataire : verrouDestinataires() refuse toute autre liste.
//   - Une impossibilité reste visible : rédaction en échec, source non lue, collecte absente, coupe-circuit IA : l'e-mail
//     et la file le disent, jamais « rien aujourd'hui ».
import { SOURCES_QUOTIDIEN, RUBRIQUES_QUOTIDIEN, sourceParId, familleSource, nettoyerTexte, jourSemaine } from "./quotidienCollecte.mjs";

// ── Constantes ──────────────────────────────────────────────────────────────────────────────────────────
/** Adresse Profero de Matthieu : SEUL destinataire de l'e-mail du matin, SEUL valideur des lois, fiscalité, jurisprudence. */
export const ADRESSE_MATTHIEU = "matthieu.fumoleau@groupe-profero.com";
export const DESTINATAIRES_QUOTIDIEN = Object.freeze([ADRESSE_MATTHIEU]);
export const RUBRIQUES_MATTHIEU = Object.freeze(["lois", "fiscalite", "jurisprudence"]);
export const RUBRIQUES_CONSEILLER = Object.freeze(["taux", "conditions_bancaires", "marche"]);
/** Rôles Invest admis à valider une rubrique « conseiller » (le rôle « conseiller » et ceux qui l'encadrent ou l'exercent). */
export const ROLES_CONSEILLER = Object.freeze(["conseiller", "commercial", "direction", "admin", "super_admin"]);
export const FAMILLES_MATIERE = Object.freeze(["officielle", "indicateur"]);
export const SUJET_RECAP = "recap_week_end";
export const SUJETS = Object.freeze([...RUBRIQUES_QUOTIDIEN, SUJET_RECAP]);
export const MAX_ELEMENTS_SUJET = 8;
export const STATUTS_ARTICLE = Object.freeze(["brouillon", "valide", "refuse"]);
export const MENTION_ARTICLE = "Information générale, ne constitue pas un conseil personnalisé.";
export const LONGUEURS_ARTICLE = Object.freeze({ titre: 160, chapo: 800, corps: 6000, impact: 2000, motif: 500 });
export const PAGE_FILE = "https://planning-chantiers.vercel.app/";

export const LIBELLES_SUJETS = {
  taux: "Taux", conditions_bancaires: "Conditions bancaires", lois: "Lois et réglementation", fiscalite: "Fiscalité",
  jurisprudence: "Jurisprudence", marche: "Marché", [SUJET_RECAP]: "Récapitulatif du week-end",
};
export const LIBELLES_VALIDEUR = { matthieu: "À valider par Matthieu", conseiller: "À valider par un conseiller" };

const echapper = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const normEmail = (e) => String(e ?? "").trim().toLowerCase();
const normRole = (r) => String(r ?? "").trim().toLowerCase().replace(/\s+/g, "_");

// ── Destinataires : verrou ───────────────────────────────────────────────────────────────────────────────
/** Vrai SEULEMENT pour une liste réduite exactement à l'adresse Profero de Matthieu. */
export function destinatairesAutorises(liste) {
  const l = Array.isArray(liste) ? liste : [liste];
  return l.length === 1 && normEmail(l[0]) === ADRESSE_MATTHIEU;
}
/** Lève une erreur si la liste n'est pas exactement [adresse de Matthieu]. Appelé juste avant l'envoi. */
export function verrouDestinataires(liste) {
  if (!destinatairesAutorises(liste)) throw new Error("Quotidien : envoi refusé — le seul destinataire autorisé est l'adresse Profero de Matthieu.");
  return [ADRESSE_MATTHIEU];
}

// ── Matière ─────────────────────────────────────────────────────────────────────────────────────────────
/** Une source peut-elle servir de matière à un article ? Officielle ou indicateur INSEE ; presse, reference, inconnue : non. */
export function estMatiereAutorisee(sourceId) {
  const s = sourceParId(sourceId);
  return !!s && FAMILLES_MATIERE.includes(familleSource(s));
}
export const estLundi = (jour) => jourSemaine(jour) === 1;

/** Qui doit valider : la règle la plus stricte des rubriques touchées ; rien ou inconnu = Matthieu. */
export function valideurRequis(rubriques) {
  const r = (Array.isArray(rubriques) ? rubriques : [rubriques]).filter(Boolean);
  if (!r.length) return "matthieu";
  if (r.some((x) => !RUBRIQUES_CONSEILLER.includes(x))) return "matthieu";
  return "conseiller";
}

const ordreDate = (a, b) => String(b.date_publication || "").localeCompare(String(a.date_publication || "")) || String(a.titre || "").localeCompare(String(b.titre || ""));

/**
 * Choisit la matière du jour. `elements` = lignes de invest_quotidien_elements ; `edition` = « AAAA-MM-JJ » (jour de
 * Paris) ; `dejaUtilises` = identifiants d'éléments déjà repris dans un article ; `sujetsExistants` = sujets déjà
 * rédigés pour cette édition (une relance à la main ne refait pas un brouillon déjà écrit).
 * Seuls les éléments collectés pour CETTE édition comptent. Le lundi, ce qui a été publié le samedi ou le dimanche
 * (periode « week_end ») forme le récapitulatif du week-end ; le reste est groupé par rubrique.
 */
export function choisirMatiere({ elements = [], edition, dejaUtilises = [], sujetsExistants = [] } = {}) {
  const utilises = new Set(dejaUtilises);
  const existants = new Set(sujetsExistants);
  const ecartes = { presse: 0, reference: 0, inconnue: 0, deja_utilises: 0, autre_edition: 0 };
  const groupes = new Map();
  const lundi = estLundi(edition);
  for (const el of Array.isArray(elements) ? elements : []) {
    if (!el || el.edition !== edition) { ecartes.autre_edition++; continue; }
    const src = sourceParId(el.source_id);
    if (!src) { ecartes.inconnue++; continue; }
    const fam = familleSource(src);
    if (fam === "presse") { ecartes.presse++; continue; }
    if (!FAMILLES_MATIERE.includes(fam)) { ecartes.reference++; continue; }
    if (el.id && utilises.has(el.id)) { ecartes.deja_utilises++; continue; }
    if (!RUBRIQUES_QUOTIDIEN.includes(el.rubrique)) { ecartes.inconnue++; continue; }
    const sujet = lundi && el.periode === "week_end" ? SUJET_RECAP : el.rubrique;
    if (!groupes.has(sujet)) groupes.set(sujet, []);
    groupes.get(sujet).push(el);
  }
  const sujets = [], dejaRediges = [];
  let nonRepris = 0;
  for (const sujet of SUJETS) {
    const els = groupes.get(sujet);
    if (!els || !els.length) continue;
    if (existants.has(sujet)) { dejaRediges.push(sujet); continue; }
    const tries = [...els].sort(ordreDate);
    nonRepris += Math.max(0, tries.length - MAX_ELEMENTS_SUJET);
    const retenus = tries.slice(0, MAX_ELEMENTS_SUJET);
    const rubriques = RUBRIQUES_QUOTIDIEN.filter((r) => retenus.some((e) => e.rubrique === r));
    sujets.push({ sujet, rubriques, valideur: valideurRequis(rubriques), elements: retenus, non_repris: Math.max(0, tries.length - MAX_ELEMENTS_SUJET) });
  }
  return { sujets, ecartes, deja_rediges: dejaRediges, non_repris: nonRepris };
}

// ── Prompt ──────────────────────────────────────────────────────────────────────────────────────────────
const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const NOMS_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
/** « 2026-12-11 » → « 11 décembre 2026 » ; illisible → null. */
export function dateFr(jour) {
  const m = String(jour ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return `${+m[3] === 1 ? "1er" : +m[3]} ${NOMS_MOIS[+m[2] - 1]} ${m[1]}`;
}
export const jourFr = (jour) => { const d = dateFr(jour); return d ? `${NOMS_JOURS[jourSemaine(jour)]} ${d}` : String(jour ?? ""); };
const nomSource = (id) => sourceParId(id)?.nom || id;

export const CONSIGNES_SYSTEME = [
  "Tu rédiges un brouillon d'article pour le quotidien immobilier de Profero, un cabinet qui accompagne des investisseurs immobiliers.",
  "Ce brouillon sera relu et validé par un humain avant toute publication.",
  "Ligne éditoriale : pédagogique (explique, pas de jargon sans explication), posture d'expert terrain sobre, sans effet d'annonce, orientée investisseur : qu'est-ce que ça change pour quelqu'un qui investit dans l'immobilier ? Le lecteur ne connaît pas forcément Profero.",
  "RÈGLES ABSOLUES :",
  "- Tu n'utilises QUE les faits contenus dans les éléments fournis (titre, résumé, date, source). Aucune connaissance extérieure, aucun chiffre, aucune date, aucun seuil, aucun article de loi qui ne figure pas dans ces éléments.",
  "- Chaque chiffre que tu écris figure dans un élément fourni, et tu indiques sa source et sa date dans la phrase.",
  "- Si un élément est trop succinct pour être expliqué, tu écris moins et tu renvoies à la source : tu n'inventes pas le contenu du texte.",
  "- Aucune promesse de rendement, aucun conseil personnalisé (« vous devriez acheter… »), aucune recommandation de produit.",
  "- Pas de point d'exclamation. Vouvoiement. Pas d'adresse web dans le texte : les liens vont seulement dans « sources ».",
  "- Choisis le fait le plus important pour un investisseur comme sujet principal ; ne mentionne les autres éléments que s'ils sont liés.",
  "FORMAT : réponds UNIQUEMENT par un objet JSON valide, sans texte autour ni balises markdown, de la forme exacte :",
  '{"titre": "court, factuel", "chapo": "2 ou 3 phrases : le fait, daté", "corps": "l\'explication, en quelques paragraphes courts séparés par une ligne vide", "impact": "Ce que ça change pour un investisseur : concret et prudent", "sources": ["lien exact d\'un élément fourni que tu as utilisé", "..."]}',
].join("\n");

/** Prompt d'un sujet : consignes + éléments (titre, résumé, date, source, lien). Aucune donnée hors des éléments. */
export function construirePrompt(sujet, { edition } = {}) {
  const lignes = (sujet?.elements || []).map((el, i) => [
    `Élément ${i + 1}`,
    `  Source : ${nomSource(el.source_id)}`,
    `  Rubrique : ${LIBELLES_SUJETS[el.rubrique] || el.rubrique}`,
    `  Date de publication : ${dateFr(el.date_publication) || "non indiquée par la source"}`,
    `  Titre : ${nettoyerTexte(el.titre, 300)}`,
    `  Résumé publié par la source : ${el.resume ? nettoyerTexte(el.resume, 600) : "(aucun)"}`,
    `  Lien : ${el.lien}`,
  ].join("\n"));
  const recap = sujet?.sujet === SUJET_RECAP;
  const consigne = recap
    ? "Rédige le récapitulatif du week-end : ce qui a été publié samedi et dimanche dans les sources officielles, en un seul article."
    : `Rédige un article de la rubrique « ${LIBELLES_SUJETS[sujet?.sujet] || sujet?.sujet} ».`;
  return {
    system: CONSIGNES_SYSTEME,
    messages: [{ role: "user", content: `Édition du ${jourFr(edition)}. ${consigne}\n\nÉléments collectés (seule matière autorisée) :\n\n${lignes.join("\n\n")}` }],
  };
}

// ── Sortie du modèle ────────────────────────────────────────────────────────────────────────────────────
/** Lit la réponse texte du modèle : JSON brut, ou JSON entouré de balises de code. null si illisible. */
export function lireSortieModele(texte) {
  const t = String(texte ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { const j = JSON.parse(t); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { /* suite */ }
  const i = t.indexOf("{"), k = t.lastIndexOf("}");
  if (i >= 0 && k > i) { try { const j = JSON.parse(t.slice(i, k + 1)); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { /* illisible */ } }
  return null;
}

const INTERDITS = [
  [/rendement\s+(garanti|assuré|certain)/i, "promesse de rendement"],
  [/sans\s+(aucun\s+)?risque/i, "« sans risque »"],
  [/vous\s+devriez|nous\s+vous\s+(conseillons|recommandons)|achetez\b|investissez\s+(dès|maintenant)/i, "conseil personnalisé"],
  [/https?:\/\/|www\./i, "adresse web dans le texte (les liens vont dans « sources »)"],
];
const nombres = (t) => (String(t ?? "").match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(",", ".").replace(/^0+(?=\d)/, ""));

/**
 * Vérifie un brouillon rendu par le modèle. Bloquant (erreurs) : champ manquant ou trop long, point d'exclamation dans
 * le titre, interdit éditorial, aucune source, lien cité qui n'est pas celui d'un élément fourni. Non bloquant
 * (alertes, montrées au valideur) : chiffres absents des éléments fournis (à vérifier à la source).
 */
export function verifierBrouillon(sortie, sujet) {
  const erreurs = [];
  if (!sortie || typeof sortie !== "object") return { ok: false, erreurs: ["réponse illisible (JSON attendu)"], alertes: {} };
  for (const champ of ["titre", "chapo", "corps", "impact"]) {
    const v = sortie[champ];
    if (typeof v !== "string" || !v.trim()) erreurs.push(`« ${champ} » manquant`);
    else if (v.length > LONGUEURS_ARTICLE[champ]) erreurs.push(`« ${champ} » trop long (${v.length} > ${LONGUEURS_ARTICLE[champ]})`);
  }
  if (typeof sortie.titre === "string" && sortie.titre.includes("!")) erreurs.push("point d'exclamation dans le titre");
  const textes = ["titre", "chapo", "corps", "impact"].map((c) => (typeof sortie[c] === "string" ? sortie[c] : "")).join("\n");
  for (const [re, motif] of INTERDITS) if (re.test(textes)) erreurs.push(`interdit : ${motif}`);
  const liensFournis = new Map((sujet?.elements || []).map((el) => [el.lien, el]));
  const cites = Array.isArray(sortie.sources) ? sortie.sources.map((s) => (typeof s === "string" ? s : s?.lien)).filter(Boolean) : [];
  if (!cites.length) erreurs.push("aucune source citée");
  const inconnus = cites.filter((l) => !liensFournis.has(l));
  if (inconnus.length) erreurs.push(`lien cité absent des éléments fournis : ${inconnus.slice(0, 3).join(", ")}`);
  const matiere = new Set((sujet?.elements || []).flatMap((el) => [
    ...nombres(el.titre), ...nombres(el.resume), ...nombres(el.date_publication), ...nombres(dateFr(el.date_publication)),
  ]));
  const chiffres = [...new Set(nombres(textes))].filter((n) => !matiere.has(n));
  return { ok: erreurs.length === 0, erreurs, alertes: chiffres.length ? { chiffres_non_retrouves: chiffres.slice(0, 20) } : {} };
}

/** Ligne à écrire dans invest_quotidien_articles. Sources reconstruites depuis les éléments (jamais depuis le modèle). */
export function articlePourBase(sortie, sujet, { edition, redactionId = null, alertes = {} } = {}) {
  const cites = new Set((Array.isArray(sortie?.sources) ? sortie.sources : []).map((s) => (typeof s === "string" ? s : s?.lien)));
  const utilises = (sujet?.elements || []).filter((el) => cites.has(el.lien));
  return {
    redaction_id: redactionId,
    edition,
    sujet: sujet.sujet,
    rubriques: sujet.rubriques,
    valideur_requis: valideurRequis(sujet.rubriques),
    titre: String(sortie.titre).trim(),
    chapo: String(sortie.chapo).trim(),
    corps: String(sortie.corps).trim(),
    impact: String(sortie.impact).trim(),
    mention: MENTION_ARTICLE,
    sources: utilises.map((el) => ({ nom: nomSource(el.source_id), lien: el.lien, date_publication: el.date_publication || null })),
    element_ids: (sujet.elements || []).map((el) => el.id).filter(Boolean),
    alertes,
    statut: "brouillon",
  };
}

const ligneSource = (s) => `${s.nom} — ${s.lien} — ${s.date_publication ? `publié le ${dateFr(s.date_publication)}` : "date de publication non indiquée par la source"}`;
/** Article en texte brut, au format de la ligne éditoriale (titre, chapô, corps, impact, sources, mention). */
export function texteArticle(a) {
  return [
    a.titre, "", a.chapo, "", a.corps, "", "Ce que ça change pour un investisseur", a.impact, "",
    `Source${(a.sources || []).length > 1 ? "s" : ""}`, ...(a.sources || []).map((s) => `- ${ligneSource(s)}`), "", a.mention || MENTION_ARTICLE,
  ].join("\n");
}

// ── Validation ──────────────────────────────────────────────────────────────────────────────────────────
export const TEXTES_DECISION = {
  dejaDecide: "Cet article a déjà été traité.",
  reserveMatthieu: "Seul Matthieu peut valider un article de loi, de fiscalité ou de jurisprudence.",
  pasConseiller: "Votre rôle ne permet pas de valider les articles du quotidien.",
  pasAcces: "Vous n'avez pas accès aux actualités immobilières.",
  motifRequis: "Indiquez pourquoi l'article est refusé.",
};
/**
 * Règle de validation, identique à la fonction de base invest_quotidien_decider_article (qui fait foi) :
 * Matthieu peut tout décider ; une rubrique « Matthieu » (loi, fiscalité, jurisprudence, ou rubrique inconnue) ne peut
 * être décidée QUE par lui ; une rubrique « conseiller » par un collaborateur Invest ayant la page Actualités et un rôle
 * de ROLES_CONSEILLER. Valider et refuser suivent la même règle.
 */
export function peutDecider({ article, utilisateur } = {}) {
  if (!article || article.statut !== "brouillon") return { ok: false, motif: TEXTES_DECISION.dejaDecide };
  if (normEmail(utilisateur?.email) === ADRESSE_MATTHIEU) return { ok: true, motif: null };
  const requis = article.valideur_requis === "conseiller" && valideurRequis(article.rubriques) === "conseiller" ? "conseiller" : "matthieu";
  if (requis === "matthieu") return { ok: false, motif: TEXTES_DECISION.reserveMatthieu };
  if (utilisateur?.peutVoirActualites === false) return { ok: false, motif: TEXTES_DECISION.pasAcces };
  if (!ROLES_CONSEILLER.includes(normRole(utilisateur?.role))) return { ok: false, motif: TEXTES_DECISION.pasConseiller };
  return { ok: true, motif: null };
}

/** Message lisible d'un refus de la fonction de base (jamais un message technique brut). */
export function messageErreurDecision(error) {
  const m = String(error?.message || "");
  if (/Matthieu/.test(m)) return TEXTES_DECISION.reserveMatthieu;
  if (/déjà/.test(m)) return TEXTES_DECISION.dejaDecide;
  if (/motif/.test(m)) return TEXTES_DECISION.motifRequis;
  if (/rôle|autoris/i.test(m)) return TEXTES_DECISION.pasConseiller;
  return "La décision n'a pas pu être enregistrée. Réessayez dans un instant.";
}

export const TEXTES_FILE = {
  titre: "Brouillons à valider",
  avertissement: "Rédigés automatiquement à partir des sources officielles. Rien n'est publié sans validation.",
  chargement: "Chargement des brouillons…",
  basePasAJour: "La rédaction des brouillons n'est pas encore installée sur la base.",
  erreur: "Impossible de lire les brouillons pour le moment. Cela ne veut pas dire qu'il n'y en a pas : réessayez dans un instant.",
  vide: "Aucun brouillon en attente de validation.",
  chiffres: "Chiffres à vérifier à la source (absents des éléments collectés) :",
};
/** État de la file de validation (lecture des brouillons + profil). États distincts : chargement, base_pas_a_jour, erreur, vide, brouillons. */
export function etatFileValidation(lecture, utilisateur) {
  if (lecture === undefined) return { etat: "chargement", brouillons: [] };
  const err = lecture?.error;
  if (err) {
    const msg = String(err.message || "");
    const absente = String(err.code || "") === "42P01" || String(err.code || "") === "PGRST205" || (/invest_quotidien_articles/.test(msg) && /exist|schema cache/i.test(msg));
    return { etat: absente ? "base_pas_a_jour" : "erreur", brouillons: [] };
  }
  const lignes = Array.isArray(lecture?.data) ? lecture.data.filter((a) => a && a.statut === "brouillon") : [];
  if (!lignes.length) return { etat: "vide", brouillons: [] };
  const brouillons = [...lignes].sort((a, b) => String(b.edition).localeCompare(String(a.edition)) || SUJETS.indexOf(a.sujet) - SUJETS.indexOf(b.sujet))
    .map((a) => ({ ...a, libelleSujet: LIBELLES_SUJETS[a.sujet] || a.sujet, libelleValideur: LIBELLES_VALIDEUR[a.valideur_requis] || LIBELLES_VALIDEUR.matthieu,
      edition_fr: jourFr(a.edition), decision: peutDecider({ article: a, utilisateur }), chiffres: a.alertes?.chiffres_non_retrouves || [] }));
  return { etat: "brouillons", brouillons };
}

// ── E-mail du matin (à Matthieu seulement) ─────────────────────────────────────────────────────────────
/**
 * `collecte` = { etat: "terminee" | "absente" | "en_cours" | "illisible", non_lues: [noms de sources officielles non lues] } ;
 * `echecs` = [{ sujet, motif }] ; `coupure` = motif si l'IA n'a pas été appelée (coupe-circuit, plafond, clé absente).
 * Renvoie { to, subject, html, text } ; `to` vaut TOUJOURS [adresse de Matthieu].
 */
export function construireEmailQuotidien({ edition, articles = [], echecs = [], matiere = {}, collecte = {}, coupure = null, lienPage = PAGE_FILE } = {}) {
  const n = articles.length;
  const constats = [];
  if (collecte.etat === "absente") constats.push("La collecte des sources de ce matin n'a pas eu lieu : les brouillons ne reprennent pas les publications du jour.");
  else if (collecte.etat === "en_cours") constats.push("La collecte des sources de ce matin n'était pas terminée au moment de la rédaction.");
  else if (collecte.etat === "illisible") constats.push("L'état de la collecte de ce matin n'a pas pu être lu.");
  if ((collecte.non_lues || []).length) constats.push(`Source${collecte.non_lues.length > 1 ? "s" : ""} indisponible${collecte.non_lues.length > 1 ? "s" : ""} ce matin (cela ne veut pas dire qu'il n'y a rien de nouveau) : ${collecte.non_lues.join(", ")}.`);
  if (coupure) constats.push(`Rédaction automatique non lancée : ${coupure}.`);
  for (const e of echecs) constats.push(`Rédaction en échec — ${LIBELLES_SUJETS[e.sujet] || e.sujet} : ${e.motif}. Relance possible à la main.`);
  if (matiere.non_repris) constats.push(`${matiere.non_repris} élément(s) collecté(s) non repris (plus de ${MAX_ELEMENTS_SUJET} dans une rubrique) : à consulter sur la page « Actualités immobilières ».`);
  let resume;
  if (n) resume = `${n} brouillon${n > 1 ? "s" : ""} à valider pour l'édition du ${jourFr(edition)}.`;
  else if (echecs.length || coupure) resume = `Aucun brouillon ce matin (${jourFr(edition)}) : la rédaction n'a pas abouti, voir ci-dessous.`;
  else if (collecte.etat && collecte.etat !== "terminee") resume = `Aucun brouillon ce matin (${jourFr(edition)}) : la collecte des sources n'est pas disponible, voir ci-dessous.`;
  else if ((matiere.deja_rediges || []).length || matiere.ecartes?.deja_utilises) resume = `Aucun nouveau brouillon (${jourFr(edition)}) : les publications collectées ont déjà été reprises dans des brouillons.`;
  else resume = `Aucun brouillon ce matin (${jourFr(edition)}) : aucune nouvelle publication officielle collectée depuis le dernier passage.`;
  const subject = `[Essai interne] Quotidien immobilier — ${n ? `${n} brouillon${n > 1 ? "s" : ""} à valider` : "aucun brouillon"} — ${jourFr(edition)}`;
  const avert = "Essai interne : cet e-mail n'est envoyé qu'à l'adresse Profero de Matthieu. Rien n'est publié ni envoyé aux clients sans validation.";

  const text = [
    resume, "", avert, "",
    ...(constats.length ? ["À savoir :", ...constats.map((c) => `- ${c}`), ""] : []),
    ...articles.flatMap((a, i) => [`──── Brouillon ${i + 1} — ${LIBELLES_SUJETS[a.sujet] || a.sujet} — ${LIBELLES_VALIDEUR[a.valideur_requis] || LIBELLES_VALIDEUR.matthieu}`,
      ...(a.alertes?.chiffres_non_retrouves?.length ? [`${TEXTES_FILE.chiffres} ${a.alertes.chiffres_non_retrouves.join(", ")}`] : []), texteArticle(a), ""]),
    `Valider ou refuser : espace Invest → « Actualités immobilières » → « Brouillons à valider » (${lienPage}).`,
  ].join("\n");

  const MARINE = "#071426", OR = "#d6a84c", CREME = "#f7f1e5", ENCRE = "#111827", DISCRET = "#667085";
  const para = (t) => String(t || "").split(/\n{2,}/).map((p) => `<p style="margin:0 0 10px">${echapper(p).replace(/\n/g, "<br>")}</p>`).join("");
  const blocArticle = (a, i) => `
<div style="border:1px solid #e5e7eb;border-left:4px solid ${OR};border-radius:10px;padding:14px 16px;margin:0 0 18px;background:#fff">
  <div style="font-size:12px;color:${DISCRET};margin-bottom:6px">Brouillon ${i + 1} · ${echapper(LIBELLES_SUJETS[a.sujet] || a.sujet)} · <strong>${echapper(LIBELLES_VALIDEUR[a.valideur_requis] || LIBELLES_VALIDEUR.matthieu)}</strong></div>
  ${a.alertes?.chiffres_non_retrouves?.length ? `<div style="color:#b45309;font-size:13px;font-weight:700;margin-bottom:8px">${echapper(TEXTES_FILE.chiffres)} ${echapper(a.alertes.chiffres_non_retrouves.join(", "))}</div>` : ""}
  <h2 style="font-size:18px;margin:0 0 8px;color:${MARINE}">${echapper(a.titre)}</h2>
  <div style="font-weight:600;margin-bottom:10px">${para(a.chapo)}</div>
  ${para(a.corps)}
  <div style="font-weight:700;color:${MARINE};margin:12px 0 4px">Ce que ça change pour un investisseur</div>
  ${para(a.impact)}
  <div style="font-size:13px;color:${DISCRET};margin-top:10px">Source${(a.sources || []).length > 1 ? "s" : ""} :<br>${(a.sources || []).map((s) => `<a href="${echapper(s.lien)}" style="color:#133477">${echapper(s.nom)}</a> — ${s.date_publication ? `publié le ${echapper(dateFr(s.date_publication))}` : "date de publication non indiquée par la source"}`).join("<br>")}</div>
  <div style="font-size:12px;color:${DISCRET};font-style:italic;margin-top:8px">${echapper(a.mention || MENTION_ARTICLE)}</div>
</div>`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:${CREME};font-family:Inter,Arial,sans-serif;color:${ENCRE};font-size:15px;line-height:1.5">
<div style="max-width:680px;margin:0 auto;padding:18px 14px">
  <div style="background:${MARINE};color:${OR};padding:14px 16px;border-radius:10px 10px 0 0;font-weight:800;letter-spacing:2px">PROFERO · QUOTIDIEN IMMOBILIER</div>
  <div style="background:#fff;padding:14px 16px;border-radius:0 0 10px 10px;margin-bottom:16px">
    <div style="font-size:16px;font-weight:700;margin-bottom:6px">${echapper(resume)}</div>
    <div style="font-size:12.5px;color:${DISCRET}">${echapper(avert)}</div>
  </div>
  ${constats.length ? `<div style="background:#fff7ed;border:1px solid #fdba74;border-radius:10px;padding:12px 14px;margin-bottom:16px"><div style="font-weight:700;margin-bottom:4px">À savoir</div>${constats.map((c) => `<div>• ${echapper(c)}</div>`).join("")}</div>` : ""}
  ${articles.map(blocArticle).join("")}
  <div style="font-size:13px;color:${DISCRET}">Valider ou refuser : espace Invest → « Actualités immobilières » → « Brouillons à valider » — <a href="${echapper(lienPage)}" style="color:#133477">ouvrir l'application</a>.</div>
</div></body></html>`;
  return { to: [...DESTINATAIRES_QUOTIDIEN], subject, html, text };
}

/** Résumé des sources de matière non lues au dernier passage du jour (noms lisibles, sans motif technique). */
export function sourcesMatiereNonLues(collectes = []) {
  const lues = new Map((Array.isArray(collectes) ? collectes : []).map((c) => [c.source_id, c.statut]));
  return SOURCES_QUOTIDIEN.filter((s) => FAMILLES_MATIERE.includes(familleSource(s)) && lues.get(s.id) !== "reussie").map((s) => s.nom);
}
