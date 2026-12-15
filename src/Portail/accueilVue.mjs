// src/Portail/accueilVue.mjs — première connexion guidée de l'espace client Profero Invest
// (/espace-client). Lancement du portail, tâche 4f (U2 de l'audit).
//
// À la toute première ouverture de son espace, le client voit un accueil court (3 écrans au plus),
// qu'il peut passer à tout moment :
//   1. son conseiller (mêmes données et mêmes règles que la carte « Votre conseiller » :
//      carteConseiller(), jamais un bouton mort) ;
//   2. les 3 choses à savoir sur l'espace ;
//   3. « Ajouter à l'écran d'accueil » selon le téléphone — retiré quand l'espace est déjà
//      ouvert depuis l'icône (mode plein écran).
//
// Mémorisé sur le téléphone seulement (stockage local du navigateur, clé versionnée par compte) :
// rien en base, aucun e-mail.
//
// Module PUR : aucun accès réseau, aucune horloge, aucun stockage, aucun effet de bord. La lecture
// du stockage local et de l'agent du navigateur se fait dans l'écran (PortailClient.jsx) et arrive
// ici en paramètre. Façade front : accueilVue.js.
import { carteConseiller } from "./conseillerVue.mjs";
import { nomAffiche } from "./portailVue.mjs";
import { ENGAGEMENT, TEXTES_MESSAGES } from "./messagesVue.mjs";
import { NOM_COURT_ESPACE_CLIENT } from "./raccourciEspaceClient.mjs";

/**
 * Version de l'accueil. L'augmenter fait revoir l'accueil une fois à tous les clients
 * (à réserver à un changement important de son contenu).
 */
export const VERSION_ACCUEIL = 1;

/** Valeur écrite dans le stockage local quand l'accueil a été montré. */
export const VALEUR_VU = "vu";

/**
 * Clé du stockage local : versionnée et propre au compte du client (deux personnes qui partagent
 * un téléphone ont chacune leur accueil). null si le compte est inconnu : rien ne peut être mémorisé.
 * @param {string} idCompte  identifiant du compte de connexion (jamais un identifiant de dossier).
 */
export function cleAccueil(idCompte, version = VERSION_ACCUEIL) {
  const id = typeof idCompte === "string" ? idCompte.trim() : "";
  if (!id || !/^[A-Za-z0-9-]{1,64}$/.test(id)) return null;
  return `profero-invest.accueil.v${version}.${id}`;
}

/**
 * État de la mémoire du téléphone, d'après la lecture faite par l'écran.
 * @param lecture  { ok: true, valeur } quand la lecture a réussi (valeur null si rien d'écrit),
 *                 { ok: false } quand le stockage est indisponible (navigation privée stricte,
 *                 stockage bloqué) ou que la clé n'a pas pu être construite.
 * @returns "vu" | "absent" | "indisponible"
 */
export function etatMemoire(lecture) {
  if (!lecture || lecture.ok !== true) return "indisponible";
  return lecture.valeur === VALEUR_VU ? "vu" : "absent";
}

/**
 * Faut-il ouvrir l'accueil tout seul ?
 *   - jamais dans l'aperçu « Voir comme le client » (lecture seule) ;
 *   - jamais une deuxième fois sur ce téléphone (mémoire « vu ») ;
 *   - mémoire lisible et vide : oui (première ouverture sur ce téléphone) ;
 *   - mémoire indisponible : seulement juste après la création du mot de passe (vraie première
 *     connexion, connue sans le stockage). Sinon non : sans mémoire, l'accueil reviendrait à
 *     chaque visite. Le lien « Revoir la présentation » reste toujours là.
 * Ne bloque jamais l'accès : l'espace est affiché dessous, l'accueil se ferme d'un geste.
 */
export function doitAfficherAccueil({ lectureSeule = false, memoire, premiereConnexion = false } = {}) {
  if (lectureSeule) return false;
  if (memoire === "vu") return false;
  if (memoire === "absent") return true;
  return premiereConnexion === true;
}

// ── Téléphone ───────────────────────────────────────────────────────────────

const RE_IOS = /\b(iPhone|iPod|iPad)\b/;
const RE_IOS_AUTRE_NAVIGATEUR = /\b(CriOS|FxiOS|EdgiOS|OPiOS|OPT|YaBrowser|GSA|FBAN|FBAV|Instagram|LinkedInApp|Line)\b/;

/**
 * Type d'appareil, d'après ce que le navigateur annonce (lu par l'écran).
 * @param agent          navigator.userAgent
 * @param pointsTactiles navigator.maxTouchPoints (un iPad récent s'annonce « Macintosh » mais est tactile)
 * @returns { appareil: "iphone" | "android" | "autre", safari: bool } — safari : navigateur d'Apple
 *          sur iPhone / iPad (l'ajout à l'écran d'accueil y est le plus simple).
 */
export function appareilDuNavigateur({ agent = "", pointsTactiles = 0 } = {}) {
  const ua = typeof agent === "string" ? agent : "";
  const ios = RE_IOS.test(ua) || (/\bMacintosh\b/.test(ua) && Number(pointsTactiles) > 1);
  if (ios) return { appareil: "iphone", safari: !RE_IOS_AUTRE_NAVIGATEUR.test(ua) };
  if (/\bAndroid\b/i.test(ua)) return { appareil: "android", safari: false };
  return { appareil: "autre", safari: false };
}

/**
 * L'espace est-il déjà ouvert depuis l'icône de l'écran d'accueil (plein écran) ?
 * @param modeAutonome  matchMedia("(display-mode: standalone)") ou « fullscreen » vérifié
 * @param standaloneIos navigator.standalone (iPhone, ancienne manière)
 */
export const estPleinEcran = ({ modeAutonome = false, standaloneIos = false } = {}) => modeAutonome === true || standaloneIos === true;

// ── Textes et écrans ────────────────────────────────────────────────────────

/** Espaces insécables dans les guillemets français : « Ajouter » ne se coupe jamais en fin de ligne. */
export const insecables = (t) => String(t).replace(/« /g, "«\u00a0").replace(/ »/g, "\u00a0»");

export const TEXTES_ACCUEIL = Object.freeze({
  etiquette: "Présentation",
  passer: "Passer",
  precedent: "Précédent",
  suivant: "Suivant",
  commencer: "Commencer",
  revoir: "Revoir la présentation",
  apercu: "Voir l'accueil de la première connexion",
  page: (n, total) => `${n} sur ${total}`,
  pageLue: (n, total) => `Page ${n} sur ${total}`,
  conseillerIntro: "Voici votre conseiller : il vous accompagne à chaque étape de votre projet.",
  conseillerPied: insecables("Ses coordonnées restent toujours dans la rubrique « Votre conseiller »."),
  pointsTitre: "Votre espace en 3 points",
  ecranTitre: "Gardez votre espace à portée de main",
  ecranIntro: "Ajoutez-le à l'écran d'accueil de votre téléphone : il s'ouvrira d'un geste, comme une application.",
  ecranOrdinateur: "Sur votre téléphone, connectez-vous à votre espace avec la même adresse e-mail, puis ajoutez-le à l'écran d'accueil :",
  ecranPied: insecables(`L'icône « ${NOM_COURT_ESPACE_CLIENT} » apparaîtra sur votre écran d'accueil.`),
  iosAutre: "Vous ne trouvez pas ce bouton ? Ouvrez cette page dans Safari et recommencez.",
});

/** Gestes pour ajouter l'espace à l'écran d'accueil, par appareil (phrases courtes, aucun jargon). */
export const GESTES_ECRAN_ACCUEIL = Object.freeze({
  iphone: Object.freeze({
    titre: "Sur iPhone",
    etapes: Object.freeze([
      "Touchez le bouton Partager (le carré avec une flèche vers le haut). S'il n'est pas visible, touchez d'abord « ⋯ ».",
      "Choisissez « Sur l'écran d'accueil ». Faites défiler la liste si besoin.",
      "Touchez « Ajouter ».",
    ].map(insecables)),
  }),
  android: Object.freeze({
    titre: "Sur Android",
    etapes: Object.freeze([
      "Touchez le menu ⋮ (trois points), en haut à droite.",
      "Choisissez « Installer l'application » ou « Ajouter à l'écran d'accueil ».",
      "Confirmez.",
    ].map(insecables)),
  }),
});

/** Les 3 choses à savoir (écran 2). Le troisième point suit l'état de la messagerie. */
export function troisPoints(messages) {
  const messagerieAbsente = messages?.etat === "indisponible";
  return [
    { cle: "projet", titre: "Où en est votre projet", texte: "L'étape en cours et ce qui vient ensuite, en haut de la page." },
    { cle: "attendu", titre: "Ce que nous attendons de vous", texte: "Les documents ou informations à nous envoyer, quand nous en avons besoin." },
    messagerieAbsente
      ? { cle: "messages", titre: "Vos échanges avec votre conseiller", texte: TEXTES_MESSAGES.indisponible }
      : { cle: "messages", titre: "Vos messages", texte: "Une question ? Écrivez à votre conseiller depuis votre espace.", engagement: ENGAGEMENT },
  ];
}

/**
 * Écrans de l'accueil, dans l'ordre.
 * @param client      { prenom, nom } (portail_client) ; absent = « Bienvenue » sans prénom
 * @param conseiller  etatSection() de la vue portail_conseiller (même donnée que la carte)
 * @param messages    sectionMessages() ; undefined pendant le chargement
 * @param appareil    appareilDuNavigateur()
 * @param pleinEcran  estPleinEcran() : l'écran « écran d'accueil » est alors retiré
 * @returns [{ cle: "conseiller", titre, intro, carte, pied }
 *          | { cle: "points", titre, points }
 *          | { cle: "ecran", titre, intro, gestes: [{ titre, etapes }], note, pied }]
 */
export function ecransAccueil({ client = null, conseiller, messages, appareil = { appareil: "autre", safari: false }, pleinEcran = false } = {}) {
  const prenom = nomAffiche(client?.prenom) || nomAffiche(client?.nom);
  const carte = carteConseiller(conseiller);
  const ecrans = [{
    cle: "conseiller",
    titre: prenom ? `Bienvenue ${prenom}` : "Bienvenue",
    // Conseiller pas encore attribué, illisible ou en chargement : le texte de la carte, tel quel
    // (une erreur reste une erreur, jamais « aucun conseiller »).
    intro: carte.etat === "pret" ? TEXTES_ACCUEIL.conseillerIntro : "Votre espace client Profero Invest est ouvert.",
    carte,
    pied: carte.etat === "pret" ? TEXTES_ACCUEIL.conseillerPied : null,
  }, {
    cle: "points",
    titre: TEXTES_ACCUEIL.pointsTitre,
    points: troisPoints(messages),
  }];
  if (!pleinEcran) {
    const a = appareil?.appareil;
    const gestes = a === "iphone" ? [GESTES_ECRAN_ACCUEIL.iphone]
      : a === "android" ? [GESTES_ECRAN_ACCUEIL.android]
      : [GESTES_ECRAN_ACCUEIL.iphone, GESTES_ECRAN_ACCUEIL.android];
    ecrans.push({
      cle: "ecran",
      titre: TEXTES_ACCUEIL.ecranTitre,
      intro: a === "iphone" || a === "android" ? TEXTES_ACCUEIL.ecranIntro : TEXTES_ACCUEIL.ecranOrdinateur,
      gestes,
      note: a === "iphone" && appareil?.safari === false ? TEXTES_ACCUEIL.iosAutre : null,
      pied: TEXTES_ACCUEIL.ecranPied,
    });
  }
  return ecrans;
}
