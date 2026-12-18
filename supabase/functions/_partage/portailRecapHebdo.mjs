// supabase/functions/_partage/portailRecapHebdo.mjs
//
// RÉCAPITULATIF HEBDOMADAIRE envoyé à un client Profero Invest qui a un accès
// actif à son espace client (projet « Portail client Invest », tâche 14 ;
// règle de Matthieu : « pas d'e-mail à chaque événement : un récapitulatif
// hebdomadaire »).
//
// RÈGLE DE MATTHIEU DU 18/12/2026 (lancement, tâche 4m) — elle remplace, pour
// la semaine sans nouveauté, l'ancienne règle « une semaine sans nouveauté
// n'envoie pas d'e-mail vide » : « pour l'e-mail de récap hebdo, il faut
// mettre en avant l'actualité économique et immobilière si jamais nous n'avons
// pas de nouvelles à apporter sur le dossier du client » (« OK, ça me va »).
//   - semaine AVEC nouveauté sur le dossier : e-mail inchangé (« Cette semaine
//     pour vous », « Ce qui vous attend ») ;
//   - semaine SANS nouveauté : e-mail « L'actualité de la semaine » : au plus 3
//     articles du quotidien immobilier VALIDÉS, publiés pendant la période du
//     récapitulatif (les 7 jours qui précèdent le calcul, la même que « Cette
//     semaine pour vous »), choisis parmi ceux que l'espace client affiche
//     (mêmes règles : statut « valide », titre présent, rubrique « Actualités
//     immobilières » ouverte aux clients, les 20 plus récents) ; pour chacun
//     rubrique, date, titre et résumé court, puis le bouton vers l'espace
//     client (aucun lien externe) ; la mention « Information générale, ne
//     constitue pas un conseil personnalisé. » ; une ligne sur le dossier
//     (étape en cours et prochaine action, mêmes textes que le récapitulatif),
//     omise si l'étape en cours n'est pas connue ;
//   - ni nouveauté ni article : aucun e-mail (« rien_a_dire », motif clair) ;
//   - donnée manquante ou illisible (dossier OU actualités quand il faut s'en
//     servir) : « erreur », aucun e-mail. Une impossibilité n'est jamais un
//     « rien de nouveau ».
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun réseau, aucun effet
// de bord. Les données (ce que voit le client, lu par la fonction de la base
// portail_recap_donnees à travers les vues portail_* ; les articles validés et
// l'interrupteur de la rubrique, lus par la fonction Edge en SELECT) et
// « maintenant » arrivent en paramètre. Seul import : le modèle unique des
// e-mails clients.
// Lu par :
//   - Deno : la fonction Edge portail-recap-hebdo (import "../_partage/portailRecapHebdo.mjs") ;
//   - le front : façade src/Portail/portailRecapHebdo.js (dernier récap sur la fiche client) ;
//   - le contrôle : scripts/verif-portail-recap-hebdo.mjs.
// Il ne peut rien importer de src/ (une fonction Edge ne déploie que son
// dossier et _partage) : les noms d'étapes (src/Portail/portailVue.mjs), la
// règle « pièce encore à transmettre » (src/Portail/ouEnEst.mjs) et les règles
// des actualités (src/Portail/actualitesVue.mjs : rubriques, mention, résumé
// court, article publiable) sont recopiés ici ; le contrôle vérifie qu'ils
// restent IDENTIQUES.
//
// Ce que dit l'e-mail d'une semaine avec nouveauté (vocabulaire du client, vouvoiement) :
//   « Cette semaine pour vous » — nouveautés de la semaine écoulée :
//     étapes commencées ou terminées, propositions reçues, messages du
//     conseiller, documents partagés, nouvelles informations sur le dossier,
//     nouveaux documents demandés, nouvelles actions à faire ;
//   « Ce qui vous attend » — propositions en attente de réponse avec
//     l'échéance, messages non lus, documents à transmettre, actions à faire,
//     étape qui attend un retour du client ; puis la prochaine action.
// Ce qu'il ne dit JAMAIS : texte des messages, libellé des documents, montant,
// honoraires, note interne, vendeur, agence, prix, nom d'un collaborateur
// autre que le conseiller de la carte « Votre conseiller » ; ni, pour les
// actualités, le corps de l'article, ses sources, qui l'a validé ni un lien
// externe.
//
// Décision : « erreur » si une donnée manque ou est illisible (aucun e-mail,
// motif noté) ; « rien_a_dire » si ni nouveauté ni article (aucun e-mail) ;
// « envoyer » sinon (type « nouveautes » ou « actualites »).

import { construireEmailClient, ErreurModeleEmail } from "./emailClientModele.mjs";

export { ErreurModeleEmail };

export const VERSION_RECAP = "2";
/** Réglage planning_config de l'interrupteur d'envoi réel ({"envoi_reel": true|false}). */
export const CLE_INTERRUPTEUR = "portail_recap_hebdo";
export const MOTIF_BLOQUE = "envoi réel pas encore autorisé";
export const FENETRE_JOURS = 7;
export const STATUTS_RECAP = Object.freeze(["envoye", "rien_a_dire", "erreur", "bloque", "en_cours"]);
/** Sections attendues de portail_recap_donnees (chacune un tableau). */
export const SECTIONS_RECAP = Object.freeze(["dossiers", "etapes", "taches", "documents", "evenements", "conseiller", "propositions", "messages", "pieces_demandees", "depots"]);
/** Colonnes lues par section : le contrôle vérifie que la fonction de la base ne lit rien de plus. */
export const COLONNES_RECAP = Object.freeze({
  client: ["prenom", "nom"],
  dossiers: ["id", "statut"],
  etapes: ["id", "dossier_id", "etape", "statut", "date_debut", "date_fin", "client_doit_agir"],
  taches: ["id", "dossier_id", "status", "due_date"],
  documents: ["id", "partage_le"],
  evenements: ["id", "survenu_le"],
  conseiller: ["nom_complet", "telephone", "whatsapp", "lien_rdv"],
  propositions: ["id", "envoye_le", "titre", "ville", "repondre_avant", "etat_reponse"],
  messages: ["id", "envoye_le", "auteur", "lu_client_le"],
  pieces_demandees: ["id"],
  depots: ["piece_cle", "statut"],
});
export const LIEN_ESPACE_DEFAUT = "https://app.groupe-profero.com/espace-client";

// ─── Noms des étapes : mêmes que src/Portail/portailVue.mjs (vérifié par le contrôle) ───
export const ETAPES_RECAP = Object.freeze([
  ["signature", "Signature de la mission"], ["collecte", "Collecte de vos informations"],
  ["documents", "Vos documents"], ["analyse", "Analyse de votre situation"],
  ["strategie", "Stratégie d'investissement"], ["recherche", "Recherche de biens"],
  ["opportunites", "Opportunités"], ["financement", "Financement"],
  ["structuration", "Structuration"], ["acquisition", "Acquisition"], ["suivi", "Suivi"],
]);
const LIBELLE = Object.freeze(Object.fromEntries(ETAPES_RECAP));
const ORDRE = Object.freeze(Object.fromEntries(ETAPES_RECAP.map(([c], i) => [c, i])));
export const libelleEtapeRecap = (cle) => LIBELLE[cle] ?? (cle ? String(cle).replace(/_/g, " ") : "Étape");

const ACTIFS = new Set(["en_cours", "en_attente", "bloquee"]);
const JOUR_MS = 86400000;

// ─── Dates (heure de Paris), sans horloge ────────────────────────────────────
const FMT_PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function partiesParis(ms) {
  const p = Object.fromEntries(FMT_PARIS.formatToParts(ms).map((x) => [x.type, x.value]));
  return { a: Number(p.year), m: Number(p.month), j: Number(p.day), h: p.hour, min: p.minute };
}
/** Instant ISO → millisecondes, ou null si illisible. */
export function instant(iso) {
  if (typeof iso !== "string" || !iso.trim()) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}
const deux = (n) => String(n).padStart(2, "0");
/** Jour de Paris « AAAA-MM-JJ » d'un instant (ms). */
export function jourParis(ms) {
  const p = partiesParis(ms);
  return `${p.a}-${deux(p.m)}-${deux(p.j)}`;
}
/** « 18/12/2026 » */
export const dateCourte = (jour) => (typeof jour === "string" && /^\d{4}-\d{2}-\d{2}/.test(jour) ? jour.slice(0, 10).split("-").reverse().join("/") : "");
/** « 18/12/2026 à 14 h 05 » en heure de Paris ; "" si illisible (même forme que dateHeureFr du portail). */
export function dateHeureParis(iso) {
  const ms = instant(iso);
  if (ms == null) return "";
  const p = partiesParis(ms);
  return `${deux(p.j)}/${deux(p.m)}/${p.a} à ${p.h} h ${p.min}`;
}
const numeroJour = (a, m, j) => Math.floor(Date.UTC(a, m - 1, j) / JOUR_MS);
/** Semaine ISO « AAAA-Www » du jour de Paris d'un instant ISO ; null si illisible. */
export function semaineIsoParis(iso) {
  const ms = instant(iso);
  if (ms == null) return null;
  const { a, m, j } = partiesParis(ms);
  const n = numeroJour(a, m, j);
  const joursem = ((n + 3) % 7 + 7) % 7 + 1; // lundi = 1 … dimanche = 7 (1970-01-01 = jeudi)
  const jeudi = n - joursem + 4;
  let annee = a;
  if (jeudi < numeroJour(a, 1, 1)) annee = a - 1;
  else if (jeudi >= numeroJour(a + 1, 1, 1)) annee = a + 1;
  const semaine = Math.floor((jeudi - numeroJour(annee, 1, 1)) / 7) + 1;
  return `${annee}-W${deux(semaine)}`;
}
/** Période couverte : les 7 jours qui précèdent « maintenant ». */
export function fenetreRecap(maintenantIso) {
  const fin = instant(maintenantIso);
  if (fin == null) return null;
  const debut = fin - FENETRE_JOURS * JOUR_MS;
  return {
    debut: isoDepuisMs(debut),
    fin: isoDepuisMs(fin), semaine: semaineIsoParis(maintenantIso),
    debutMs: debut, finMs: fin, jourDebut: jourParis(debut), jourFin: jourParis(fin),
  };
}
function isoDepuisMs(ms) {
  // ISO UTC sans horloge : reconstruit depuis les parties UTC.
  const d = Math.floor(ms / JOUR_MS);
  let reste = ms - d * JOUR_MS;
  const h = Math.floor(reste / 3600000); reste -= h * 3600000;
  const mi = Math.floor(reste / 60000); reste -= mi * 60000;
  const s = Math.floor(reste / 1000); const msr = reste - s * 1000;
  // jour civil UTC depuis le numéro de jour (algorithme des jours civils)
  const z = d + 719468; const era = Math.floor(z / 146097); const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const jj = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const mm = mp < 10 ? mp + 3 : mp - 9;
  const aa = yoe + era * 400 + (mm <= 2 ? 1 : 0);
  return `${aa}-${deux(mm)}-${deux(jj)}T${deux(h)}:${deux(mi)}:${deux(s)}.${String(msr).padStart(3, "0")}Z`;
}

// ─── Interrupteur ────────────────────────────────────────────────────────────
/**
 * Valeur du réglage planning_config « portail_recap_hebdo ». Envoi réel SEULEMENT si
 * `envoi_reel` vaut exactement true ; absent, illisible ou autre valeur → coupé (motif dit pourquoi).
 */
export function lireInterrupteur(valeur, { erreurLecture = false } = {}) {
  if (erreurLecture) return { envoiReel: false, motif: "réglage d'envoi illisible : aucun envoi" };
  if (valeur == null) return { envoiReel: false, motif: `${MOTIF_BLOQUE} (réglage absent)` };
  if (typeof valeur !== "object" || Array.isArray(valeur)) return { envoiReel: false, motif: `${MOTIF_BLOQUE} (réglage illisible)` };
  return valeur.envoi_reel === true ? { envoiReel: true, motif: "" } : { envoiReel: false, motif: MOTIF_BLOQUE };
}

// ─── Contenu ─────────────────────────────────────────────────────────────────
const texte = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
const dansFenetre = (iso, f) => { const ms = instant(iso); return ms != null && ms > f.debutMs && ms <= f.finMs; };
const jourDansFenetre = (jour, f) => typeof jour === "string" && /^\d{4}-\d{2}-\d{2}/.test(jour) && jour.slice(0, 10) > f.jourDebut && jour.slice(0, 10) <= f.jourFin;

/** Pièces encore à transmettre : demandées, sans dépôt en vérification ni accepté (même règle que ouEnEst.mjs). */
export function piecesRestantes(demandees = [], depots = []) {
  return demandees.filter((p) => !depots.some((d) => d.piece_cle === p.id && (d.statut === "a_verifier" || d.statut === "accepte")));
}

// ─── Actualités (règle du 18/12/2026) : mêmes règles que src/Portail/actualitesVue.mjs ───
/** Interrupteur de la rubrique « Actualités immobilières » de l'espace client (même clé que actualitesVue). */
export const CLE_INTERRUPTEUR_ACTUALITES = "portail_actualites_clients";
/** Articles que l'espace client peut afficher au plus (même limite que la fonction portail_actualites). */
export const ARTICLES_SERVIS_MAX = 20;
/** Articles mis en avant dans l'e-mail, au plus. */
export const ARTICLES_RECAP_MAX = 3;
/** Colonnes lues par la fonction Edge (jamais select *) : rien d'interne (ni valideur, ni motif, ni corps). */
export const COLONNES_ACTUALITES = Object.freeze(["id", "edition", "sujet", "titre", "chapo", "statut", "decide_le"]);
/** Mention obligatoire, à l'identique de MENTION_ACTUALITES (actualitesVue.mjs). */
export const MENTION_ACTUALITES_RECAP = "Information générale, ne constitue pas un conseil personnalisé.";
const RUBRIQUES_RECAP = Object.freeze({
  taux: "Taux",
  conditions_bancaires: "Conditions bancaires",
  lois: "Lois et réglementation",
  fiscalite: "Fiscalité",
  jurisprudence: "Jurisprudence",
  marche: "Marché",
  recap_week_end: "Récapitulatif du week-end",
});
/** Libellé de rubrique (même règle que libelleRubrique) : une clé inconnue reste lisible (« Actualité »). */
export const libelleRubriqueRecap = (sujet) => RUBRIQUES_RECAP[sujet] || "Actualité";
/** Ouvert seulement pour { visible_clients: true } (même règle que interrupteurOuvert et la fonction de base). */
export const interrupteurActualitesOuvert = (valeur) => !!valeur && typeof valeur === "object" && !Array.isArray(valeur) && valeur.visible_clients === true;
/** Résumé court (même règle que resumeCourt d'actualitesVue) : phrases entières, sinon dernier mot entier et « … ». */
export function resumeCourtRecap(texteBrut, max = 170) {
  const t = String(texteBrut ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  let garde = "";
  for (const ph of t.split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Þ«0-9])/u)) {
    const suite = garde ? `${garde} ${ph}` : ph;
    if (suite.length > max) break;
    garde = suite;
  }
  if (garde) return garde;
  const coupe = t.slice(0, max);
  const dernier = coupe.lastIndexOf(" ");
  const mots = (dernier > 0 ? coupe.slice(0, dernier) : coupe).replace(/[\s,;:.!?«(\u2013\u2014-]+$/u, "");
  return `${mots || coupe}…`;
}

/**
 * Actualités lues par la fonction Edge → état utilisable par contenuRecap.
 * @param reglage        valeur planning_config « portail_actualites_clients » (null si aucune ligne)
 * @param erreurReglage  texte d'erreur de cette lecture ("" si aucune)
 * @param lignes         articles lus (statut « valide », COLONNES_ACTUALITES, les plus récents d'abord)
 * @param erreurLignes   texte d'erreur de cette lecture ("" si aucune)
 * @returns {{ etat: "ok", ouvert: boolean, articles: object[] } | { etat: "erreur", motif: string }}
 */
export function actualitesRecap({ reglage = null, erreurReglage = "", lignes = null, erreurLignes = "" } = {}) {
  if (erreurReglage) return { etat: "erreur", motif: "lecture impossible : réglage des actualités" };
  const ouvert = interrupteurActualitesOuvert(reglage);
  if (!ouvert) return { etat: "ok", ouvert: false, articles: [] };
  if (erreurLignes || !Array.isArray(lignes)) return { etat: "erreur", motif: "lecture impossible : actualités" };
  return { etat: "ok", ouvert: true, articles: lignes.slice(0, ARTICLES_SERVIS_MAX) };
}

/**
 * Articles mis en avant : ceux que l'espace client affiche (statut « valide », titre présent — double filet,
 * comme articleClient), validés pendant la période du récapitulatif, dans l'ordre de l'espace client (édition
 * la plus récente, puis validation la plus récente), ARTICLES_RECAP_MAX au plus.
 */
export function articlesDeLaSemaine(articles, f) {
  const liste = (Array.isArray(articles) ? articles : []).slice(0, ARTICLES_SERVIS_MAX)
    .filter((a) => a && typeof a === "object" && a.statut === "valide" && texte(a.titre) && dansFenetre(a.decide_le, f));
  liste.sort((a, b) => String(b.edition || "").localeCompare(String(a.edition || "")) || (instant(b.decide_le) ?? 0) - (instant(a.decide_le) ?? 0));
  return liste.slice(0, ARTICLES_RECAP_MAX).map((a) => ({
    id: String(a.id ?? ""),
    rubrique: libelleRubriqueRecap(a.sujet),
    date: dateCourte(typeof a.edition === "string" ? a.edition : ""),
    titre: texte(a.titre).slice(0, 200),
    resume: resumeCourtRecap(a.chapo),
  }));
}

function controlerDonnees(donnees) {
  if (!donnees || typeof donnees !== "object" || Array.isArray(donnees)) return "lecture impossible : aucune donnée reçue";
  if (donnees.compte_portail === false) return "aucun accès actif à l'espace client";
  if (donnees.compte_portail !== true) return "lecture impossible : accès à l'espace client non confirmé";
  for (const s of SECTIONS_RECAP) if (!Array.isArray(donnees[s])) return `lecture impossible : ${s}`;
  if (donnees.client != null && typeof donnees.client !== "object") return "lecture impossible : client";
  return null;
}

/**
 * Contenu du récapitulatif d'un client.
 * @param donnees    réponse de portail_recap_donnees (ou null)
 * @param maintenant instant ISO du calcul
 * @param precedent  `elements` du dernier récapitulatif ENVOYÉ à ce client (ou null) : pièces et
 *                   actions déjà signalées, pour ne compter comme nouvelles que les autres
 * @param actualites résultat d'actualitesRecap() (lu une fois par la fonction Edge) ; utilisé seulement les
 *                   semaines sans nouveauté. Absent ou en erreur ces semaines-là : « erreur », jamais « rien ».
 * @returns {{ decision: "envoyer"|"rien_a_dire"|"erreur", type: "nouveautes"|"actualites"|null, motif, semaine,
 *             periode, client, conseiller, nouveautes: string[], attentes: string[], prochaine: string,
 *             actualites: object[], ligneDossier: string, elements }}
 */
export function contenuRecap({ donnees, maintenant, precedent = null, actualites = undefined } = {}) {
  const f = fenetreRecap(maintenant);
  const vide = { type: null, nouveautes: [], attentes: [], prochaine: "", actualites: [], ligneDossier: "", client: null, conseiller: null, elements: {} };
  if (!f || !f.semaine) return { ...vide, decision: "erreur", motif: "date du calcul illisible", semaine: null, periode: null };
  const periode = { debut: f.debut, fin: f.fin };
  const probleme = controlerDonnees(donnees);
  if (probleme) return { ...vide, decision: "erreur", motif: probleme, semaine: f.semaine, periode };

  const d = donnees;
  const client = { prenom: texte(d.client?.prenom), nom: texte(d.client?.nom) };
  const c = d.conseiller[0] || null;
  const conseiller = c ? { nom: texte(c.nom_complet), telephone: c.telephone, whatsapp: c.whatsapp, lienRdv: c.lien_rdv } : null;
  const prec = precedent && typeof precedent === "object" ? precedent : {};
  const dejaPieces = new Set(Array.isArray(prec.pieces) ? prec.pieces : []);
  const dejaTaches = new Set(Array.isArray(prec.taches) ? prec.taches : []);
  const aujourdhui = f.jourFin;

  // Dossiers visibles en cours (les étapes d'un dossier clos ou arrêté ne sont plus annoncées).
  const dossiersArretes = new Set(d.dossiers.filter((x) => x.statut === "clos" || x.statut === "abandonne").map((x) => x.id));
  const etapes = d.etapes.filter((e) => !dossiersArretes.has(e.dossier_id))
    .sort((a, b) => (ORDRE[a.etape] ?? 99) - (ORDRE[b.etape] ?? 99));

  const nouveautes = [];
  const compteurs = {};
  // Étapes
  const terminees = etapes.filter((e) => e.statut === "terminee" && jourDansFenetre(e.date_fin, f));
  const commencees = etapes.filter((e) => ACTIFS.has(e.statut) && jourDansFenetre(e.date_debut, f));
  const unique = (l) => l.filter((x, i) => l.indexOf(x) === i);
  for (const t of unique(terminees.map((e) => libelleEtapeRecap(e.etape)))) nouveautes.push(`Étape terminée : « ${t} »`);
  for (const t of unique(commencees.map((e) => libelleEtapeRecap(e.etape)))) nouveautes.push(`Nouvelle étape en cours : « ${t} »`);
  compteurs.etapes = terminees.length + commencees.length;
  // Propositions reçues
  const nomProposition = (p) => { const t = texte(p.titre).slice(0, 120); const v = texte(p.ville).slice(0, 60); return t ? `« ${t} »${v && !t.includes(v) ? ` (${v})` : ""}` : (v ? `un projet à ${v}` : "un projet d'investissement"); };
  const propositionsRecues = d.propositions.filter((p) => dansFenetre(p.envoye_le, f));
  for (const p of propositionsRecues) nouveautes.push(`Nouvelle proposition d'investissement : ${nomProposition(p)}`);
  compteurs.propositions = propositionsRecues.length;
  // Messages du conseiller
  const msgConseiller = d.messages.filter((m) => m.auteur === "profero");
  const msgSemaine = msgConseiller.filter((m) => dansFenetre(m.envoye_le, f) && !m.lu_client_le);
  if (msgSemaine.length) nouveautes.push(pluriel(msgSemaine.length, "nouveau message de votre conseiller", "nouveaux messages de votre conseiller"));
  compteurs.messages = msgSemaine.length;
  // Documents partagés
  const docs = d.documents.filter((x) => dansFenetre(x.partage_le, f));
  if (docs.length) nouveautes.push(pluriel(docs.length, "nouveau document partagé avec vous", "nouveaux documents partagés avec vous"));
  compteurs.documents = docs.length;
  // Informations publiées sur le dossier
  const evts = d.evenements.filter((x) => dansFenetre(x.survenu_le, f));
  if (evts.length) nouveautes.push(pluriel(evts.length, "nouvelle information sur votre dossier", "nouvelles informations sur votre dossier"));
  compteurs.evenements = evts.length;
  // Pièces demandées : nouvelles = pas encore signalées dans un récapitulatif envoyé
  const restantes = piecesRestantes(d.pieces_demandees, d.depots);
  const piecesNouvelles = restantes.filter((p) => !dejaPieces.has(p.id));
  if (piecesNouvelles.length) nouveautes.push(pluriel(piecesNouvelles.length, "nouveau document demandé par votre conseiller", "nouveaux documents demandés par votre conseiller"));
  compteurs.pieces_nouvelles = piecesNouvelles.length;
  // Actions à faire : nouvelles = pas encore signalées
  const aFaire = d.taches.filter((t) => t.status !== "fait" && t.status !== "non_concerne")
    .sort((a, b) => String(a.due_date || "9999").localeCompare(String(b.due_date || "9999")));
  const actionsNouvelles = aFaire.filter((t) => !dejaTaches.has(t.id));
  if (actionsNouvelles.length) nouveautes.push(pluriel(actionsNouvelles.length, "nouvelle action vous attend", "nouvelles actions vous attendent"));
  compteurs.actions_nouvelles = actionsNouvelles.length;

  // Ce qui attend le client (rappels : jamais une raison d'envoyer à eux seuls).
  const attentes = [];
  const prochaines = [];
  const enAttente = d.propositions.filter((p) => p.etat_reponse === "en_attente")
    .sort((a, b) => String(a.repondre_avant || "9999").localeCompare(String(b.repondre_avant || "9999")));
  for (const p of enAttente) {
    const avant = dateHeureParis(p.repondre_avant);
    const ligne = `Votre réponse à la proposition ${nomProposition(p)}${avant ? `, avant le ${avant}` : ""}`;
    attentes.push(ligne); prochaines.push(`répondre à la proposition ${nomProposition(p)}${avant ? ` avant le ${avant}` : ""}`);
  }
  const retard = aFaire.filter((t) => t.due_date && String(t.due_date).slice(0, 10) < aujourdhui);
  if (aFaire.length) {
    const premiere = aFaire.find((t) => t.due_date);
    attentes.push(`${pluriel(aFaire.length, "action à faire", "actions à faire")}${retard.length ? ` (dont ${retard.length} à faire au plus vite)` : premiere ? ` (la première avant le ${dateCourte(String(premiere.due_date))})` : ""}`);
    prochaines.push(retard.length ? "faire au plus vite les actions en retard de votre espace client" : "faire les actions qui vous attendent dans votre espace client");
  }
  if (restantes.length) {
    attentes.push(pluriel(restantes.length, "document à nous transmettre", "documents à nous transmettre"));
    prochaines.push("nous transmettre les documents demandés depuis votre espace client");
  }
  const nonLus = msgConseiller.filter((m) => !m.lu_client_le).length;
  if (nonLus) {
    attentes.push(pluriel(nonLus, "message de votre conseiller à lire", "messages de votre conseiller à lire"));
    prochaines.push("lire les messages de votre conseiller");
  }
  const etapesClient = unique(etapes.filter((e) => ACTIFS.has(e.statut) && e.client_doit_agir === true).map((e) => libelleEtapeRecap(e.etape)));
  for (const t of etapesClient) {
    attentes.push(`Votre conseiller attend un retour de votre part pour l'étape « ${t} »`);
    prochaines.push(`donner à votre conseiller le retour attendu pour l'étape « ${t} »`);
  }
  const prochaine = prochaines.length ? `Votre prochaine action : ${prochaines[0]}.` : "Vous n'avez rien à faire pour le moment : votre conseiller avance pour vous et vous tient informé.";

  const elements = {
    version: VERSION_RECAP,
    compteurs,
    pieces: restantes.map((p) => String(p.id)).filter(Boolean).slice(0, 200),
    taches: aFaire.map((t) => String(t.id)).filter(Boolean).slice(0, 200),
  };
  const commun = { semaine: f.semaine, periode, client, conseiller, nouveautes, attentes, prochaine };
  if (nouveautes.length) {
    return { ...commun, decision: "envoyer", type: "nouveautes", motif: "", actualites: [], ligneDossier: "", elements: { ...elements, type: "nouveautes" } };
  }

  // Semaine sans nouveauté (règle du 18/12/2026) : l'actualité de la semaine, si des articles validés existent.
  if (!actualites || typeof actualites !== "object" || (actualites.etat !== "ok" && actualites.etat !== "erreur")) {
    return { ...commun, decision: "erreur", type: null, motif: "lecture impossible : actualités non reçues", actualites: [], ligneDossier: "", elements };
  }
  if (actualites.etat === "erreur") {
    return { ...commun, decision: "erreur", type: null, motif: texte(actualites.motif) || "lecture impossible : actualités", actualites: [], ligneDossier: "", elements };
  }
  const articles = actualites.ouvert === true ? articlesDeLaSemaine(actualites.articles, f) : [];
  if (!articles.length) {
    const motif = actualites.ouvert === true
      ? "ni nouveauté sur le dossier ni actualité validée publiée cette semaine : aucun e-mail"
      : "aucune nouveauté sur le dossier, et la rubrique Actualités n'est pas ouverte aux clients : aucun e-mail";
    return { ...commun, decision: "rien_a_dire", type: null, motif, actualites: [], ligneDossier: "", elements };
  }
  return { ...commun, decision: "envoyer", type: "actualites", motif: "", actualites: articles, ligneDossier: ligneDossier(etapes, prochaine),
    elements: { ...elements, type: "actualites", actualites: articles.map((a) => a.id).filter(Boolean) } };
}

/**
 * Ligne courte sur le dossier, pour l'e-mail d'une semaine sans nouveauté : l'étape réellement en cours (même phrase
 * que l'en-tête de l'espace client : « Votre projet en est à l'étape « X ». ») puis la prochaine action (texte du
 * récapitulatif). Aucune étape en cours lisible (dossier pas commencé, toutes terminées, clé absente) : "" — la ligne
 * est omise, jamais une étape inventée.
 */
export function ligneDossier(etapes, prochaine) {
  const liste = Array.isArray(etapes) ? etapes : [];
  const nommer = (l) => [...new Set(l.filter((e) => typeof e?.etape === "string" && e.etape).map((e) => libelleEtapeRecap(e.etape)))];
  let titres = nommer(liste.filter((e) => e?.statut === "en_cours"));
  if (!titres.length) titres = nommer(liste.filter((e) => ACTIFS.has(e?.statut)));
  if (!titres.length) return "";
  const g = (t) => `« ${t} »`;
  const etape = titres.length === 1 ? `Votre projet en est à l'étape ${g(titres[0])}.`
    : `Votre projet en est aux étapes ${titres.slice(0, -1).map(g).join(", ")} et ${g(titres[titres.length - 1])}.`;
  return texte(prochaine) ? `${etape} ${texte(prochaine)}` : etape;
}

// ─── E-mail ──────────────────────────────────────────────────────────────────
export const TEXTES_RECAP = Object.freeze({
  sujet: "Votre semaine avec Profero Invest",
  surtitre: "Récapitulatif de la semaine",
  titre: "Votre projet avance",
  intro: "Voici ce qui s'est passé pour vous cette semaine dans votre espace client.",
  attentes: "Ce qui vous attend :",
  detail: "Retrouvez le détail dans votre espace client.",
  messagerie: "Pour échanger avec votre conseiller, utilisez la messagerie de votre espace client : réponse sous 24 h ouvrées.",
  bouton: "Ouvrir mon espace client",
  raison: "Vous recevez ce récapitulatif parce que vous disposez d'un espace client Profero Invest. Il vous est envoyé les semaines où votre dossier a évolué ou, à défaut, quand une actualité immobilière a été publiée.",
  apercu: "Aperçu envoyé à un collaborateur Profero : ce message n'a pas été envoyé au client.",
});

/** Semaine sans nouveauté sur le dossier : l'actualité de la semaine (règle de Matthieu du 18/12/2026). */
export const TEXTES_RECAP_ACTUALITES = Object.freeze({
  sujet: "L'actualité immobilière de la semaine avec Profero Invest",
  titre: "L'actualité de la semaine",
  intro: "Pas de nouveauté sur votre dossier cette semaine. Voici l'actualité économique et immobilière à retenir, expliquée simplement par Profero à partir des sources officielles.",
  lire: "Retrouvez ces articles en entier dans votre espace client, rubrique « Actualités immobilières ».",
  apercu: (titre) => `Cette semaine : ${titre}`,
});

/**
 * E-mail du récapitulatif, au modèle unique. Refuse (ErreurModeleEmail) si le contenu n'est pas « envoyer »
 * ou si le lien de l'espace client n'est pas accepté par le modèle : rien ne part.
 */
export function construireEmailRecap({ contenu, lienEspace = LIEN_ESPACE_DEFAUT, apercu = false } = {}) {
  if (contenu && contenu.decision === "envoyer" && contenu.type === "actualites") return emailActualites({ contenu, lienEspace, apercu });
  if (!contenu || contenu.decision !== "envoyer" || !Array.isArray(contenu.nouveautes) || !contenu.nouveautes.length) {
    throw new ErreurModeleEmail("champ_obligatoire", "nouveautes", "Aucune nouveauté : le récapitulatif ne doit pas être envoyé.");
  }
  const appel = contenu.client?.prenom || contenu.client?.nom || "";
  const paragraphes = [TEXTES_RECAP.intro, { liste: contenu.nouveautes }];
  if (contenu.attentes.length) paragraphes.push(TEXTES_RECAP.attentes, { liste: contenu.attentes });
  paragraphes.push(contenu.prochaine, TEXTES_RECAP.detail, { note: TEXTES_RECAP.messagerie });
  return construireEmailClient({
    sujet: apercu ? `[Aperçu] ${TEXTES_RECAP.sujet}` : TEXTES_RECAP.sujet,
    surtitre: TEXTES_RECAP.surtitre,
    titre: TEXTES_RECAP.titre,
    apercu: contenu.nouveautes[0],
    salutation: appel ? `Bonjour ${appel},` : "Bonjour,",
    paragraphes,
    bouton: { libelle: TEXTES_RECAP.bouton, lien: lienEspace },
    signature: ["L'équipe Profero Invest"],
    conseiller: contenu.conseiller || undefined,
    raisonEnvoi: TEXTES_RECAP.raison,
    mentions: apercu ? [TEXTES_RECAP.apercu] : [],
  });
}

/** E-mail d'une semaine sans nouveauté : 1 à 3 articles validés, la mention obligatoire, la ligne du dossier. */
function emailActualites({ contenu, lienEspace, apercu }) {
  const T = TEXTES_RECAP_ACTUALITES;
  const articles = Array.isArray(contenu.actualites) ? contenu.actualites : [];
  if (!articles.length || articles.length > ARTICLES_RECAP_MAX || articles.some((a) => !texte(a?.titre))) {
    throw new ErreurModeleEmail("champ_obligatoire", "actualites", `Il faut de 1 à ${ARTICLES_RECAP_MAX} articles validés, chacun avec un titre.`);
  }
  const appel = contenu.client?.prenom || contenu.client?.nom || "";
  const paragraphes = [T.intro];
  for (const a of articles) {
    const tete = [texte(a.rubrique) || "Actualité", texte(a.date)].filter(Boolean).join(" · ");
    paragraphes.push({ note: tete }, [texte(a.titre), texte(a.resume)].filter(Boolean).join("\n"));
  }
  paragraphes.push({ note: MENTION_ACTUALITES_RECAP });
  if (texte(contenu.ligneDossier)) paragraphes.push(texte(contenu.ligneDossier));
  paragraphes.push(T.lire, { note: TEXTES_RECAP.messagerie });
  return construireEmailClient({
    sujet: apercu ? `[Aperçu] ${T.sujet}` : T.sujet,
    surtitre: TEXTES_RECAP.surtitre,
    titre: T.titre,
    apercu: T.apercu(texte(articles[0].titre)).slice(0, 200),
    salutation: appel ? `Bonjour ${appel},` : "Bonjour,",
    paragraphes,
    bouton: { libelle: TEXTES_RECAP.bouton, lien: lienEspace },
    signature: ["L'équipe Profero Invest"],
    conseiller: contenu.conseiller || undefined,
    raisonEnvoi: TEXTES_RECAP.raison,
    mentions: apercu ? [TEXTES_RECAP.apercu] : [],
  });
}

/** Lien de l'espace client à partir de l'adresse du site (PORTAIL_SITE_URL), même règle que l'invitation. */
export const lienEspaceClient = (site) => `${String(site || "https://app.groupe-profero.com").replace(/\/+$/, "")}/espace-client`;

// ─── Aperçu : jamais au client ───────────────────────────────────────────────
/**
 * Adresse acceptée pour un aperçu : une adresse @groupe-profero.com d'un collaborateur ACTIF, différente de
 * l'adresse de connexion du client. @returns { ok, email } | { ok: false, motif }
 */
export function destinataireApercu(brut, { collaborateursActifs = [], adresseClient = "" } = {}) {
  const email = texte(brut).toLowerCase();
  if (!/^[^\s@<>"'(),;:]+@groupe-profero\.com$/.test(email)) return { ok: false, motif: "Aperçu : seule une adresse @groupe-profero.com est acceptée." };
  if (!collaborateursActifs.map((e) => texte(e).toLowerCase()).includes(email)) return { ok: false, motif: "Aperçu : l'adresse doit être celle d'un collaborateur Profero actif." };
  if (email === texte(adresseClient).toLowerCase()) return { ok: false, motif: "Aperçu : l'adresse est celle du client ; jamais d'aperçu au client." };
  return { ok: true, email };
}

// ─── Fiche client (bureau) : dernier récapitulatif ───────────────────────────
export const TEXTES_RECAP_BUREAU = Object.freeze({
  titre: "Récapitulatif hebdomadaire (e-mail au client)",
  chargement: "Lecture du journal des récapitulatifs…",
  erreur: "Impossible de lire le journal des récapitulatifs pour le moment : on ne sait pas si un e-mail est parti.",
  baseNonAJour: "Le journal des récapitulatifs n'est pas encore installé sur la base (mise en service à venir).",
  sansAcces: "Ce client n'a pas d'accès actif à son espace client : il ne reçoit pas de récapitulatif.",
  jamais: "Aucun récapitulatif calculé pour ce client pour l'instant (le calcul a lieu chaque vendredi à 16 h).",
});
const libelleSemaine = (s) => { const m = /^(\d{4})-W(\d{2})$/.exec(String(s || "")); return m ? `semaine ${Number(m[2])} de ${m[1]}` : "semaine inconnue"; };

/**
 * État du bloc « Récapitulatif hebdomadaire » de la fiche client. États distincts : chargement, erreur,
 * base pas à jour, sans accès, jamais calculé, et un état par statut du dernier récapitulatif.
 * @param lecture  undefined (en cours) | { data, error } de la lecture du journal (le plus récent d'abord)
 * @param accesPortail "actif" | "non_active" | null (inconnu)
 */
export function etatRecapBureau(lecture, accesPortail = null) {
  const T = TEXTES_RECAP_BUREAU;
  const base = { titre: T.titre, lignes: [] };
  if (lecture === undefined) return { ...base, etat: "chargement", ton: "neutre", lignes: [T.chargement] };
  if (!lecture || lecture.error) {
    const e = lecture?.error || {};
    const absent = ["42P01", "PGRST205"].includes(String(e.code || "")) || /invest_portail_recaps/.test(String(e.message || "")) && /does not exist|could not find|schema cache/i.test(String(e.message || ""));
    return absent ? { ...base, etat: "base_pas_a_jour", ton: "attention", lignes: [T.baseNonAJour] } : { ...base, etat: "erreur", ton: "erreur", lignes: [T.erreur] };
  }
  const lignes = Array.isArray(lecture.data) ? lecture.data : [];
  const r = lignes[0];
  if (!r) return accesPortail === "non_active" ? { ...base, etat: "sans_acces", ton: "neutre", lignes: [T.sansAcces] } : { ...base, etat: "jamais", ton: "neutre", lignes: [T.jamais] };
  const sem = libelleSemaine(r.semaine);
  const calcule = dateHeureParis(r.maj_le || r.cree_le);
  const objet = texte(r.sujet) ? `Objet : « ${texte(r.sujet)} »` : "";
  const motif = texte(r.motif);
  const suite = accesPortail === "non_active" ? [T.sansAcces] : [];
  switch (r.statut) {
    case "envoye":
      return { ...base, etat: "envoye", ton: "info", lignes: [`Dernier récapitulatif envoyé le ${dateHeureParis(r.envoye_le) || "?"} (${sem}).`, objet, texte(r.destinataire) ? `À : ${texte(r.destinataire)}` : "", ...suite].filter(Boolean) };
    case "rien_a_dire":
      return { ...base, etat: "rien_a_dire", ton: "neutre", lignes: [`${sem[0].toUpperCase()}${sem.slice(1)} : rien de nouveau pour ce client, aucun e-mail envoyé${calcule ? ` (calculé le ${calcule})` : ""}.`, motif ? `Motif : ${motif}.`.replace(/\.\.$/, ".") : "", ...suite].filter(Boolean) };
    case "bloque":
      return { ...base, etat: "bloque", ton: "attention", lignes: [`${sem[0].toUpperCase()}${sem.slice(1)} : récapitulatif prêt mais NON envoyé — ${motif || MOTIF_BLOQUE}${calcule ? ` (calculé le ${calcule})` : ""}.`, objet, ...suite].filter(Boolean) };
    case "erreur":
      return { ...base, etat: "erreur_envoi", ton: "erreur", lignes: [`${sem[0].toUpperCase()}${sem.slice(1)} : récapitulatif NON envoyé — ${motif || "erreur sans motif"}${calcule ? ` (le ${calcule})` : ""}.`, ...suite] };
    case "en_cours":
      return { ...base, etat: "interrompu", ton: "attention", lignes: [`${sem[0].toUpperCase()}${sem.slice(1)} : envoi commencé le ${calcule || "?"} et non confirmé. On ne sait pas si l'e-mail est parti : il ne sera pas renvoyé automatiquement.`, ...suite] };
    default:
      return { ...base, etat: "inconnu", ton: "attention", lignes: [`${sem[0].toUpperCase()}${sem.slice(1)} : statut inconnu « ${texte(r.statut) || "vide"} ».`, ...suite] };
  }
}
