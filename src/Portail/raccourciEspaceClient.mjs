// src/Portail/raccourciEspaceClient.mjs — raccourci « Ajouter à l'écran d'accueil » de
// l'espace client Profero Invest (/espace-client). Lancement du portail, tâche 4d (I4).
//
// Constat de l'audit : un client qui ajoutait son espace à l'écran d'accueil obtenait
// l'icône du bureau, nommée « Profero Planning », qui ouvrait la connexion du bureau (/).
//
// Principe : /espace-client est servi par SA PROPRE page d'entrée (espace-client.html),
// fabriquée à la construction à partir de la page du bureau (index.html) dont seules les
// balises du raccourci changent. iPhone (Safari) lit ces balises au moment de l'ajout :
// elles sont donc justes dès le chargement, sans attendre le JavaScript.
// Le manifeste et l'icône du bureau ne changent pas.
//
// Module PUR : aucun accès réseau, aucune horloge, aucun effet de bord. Utilisé par
// vite.config.js (construction) et par scripts/verif-portail-raccourci.mjs.
import { CHARTE_FICHE } from "../Invest/charteFiche.mjs";

/** Fichiers produits à la construction, servis par vercel.json. */
export const PAGE_ENTREE_ESPACE_CLIENT = "espace-client.html";
export const FICHIER_MANIFESTE_ESPACE_CLIENT = "manifest-espace-client.webmanifest";

/** Icônes : symbole or du Groupe Profero sur fond bleu nuit (comme l'en-tête de l'espace client). */
export const ICONES_ESPACE_CLIENT = Object.freeze({
  appleTouch: "/icones-espace-client/apple-touch-icon.png",
  favicon: "/icones-espace-client/favicon-32.png",
  i192: "/icones-espace-client/icone-192.png",
  i512: "/icones-espace-client/icone-512.png",
  masquable512: "/icones-espace-client/icone-masquable-512.png",
});

/** Nom affiché sous l'icône (court : iPhone coupe au-delà d'une douzaine de lettres). */
export const NOM_COURT_ESPACE_CLIENT = "Profero Invest";

export const MANIFESTE_ESPACE_CLIENT = Object.freeze({
  // id distinct de celui du bureau (par défaut « / ») : Android considère l'espace client
  // comme une application à part, installable même si le bureau l'est déjà.
  id: "/espace-client",
  name: "Profero Invest · Espace client",
  short_name: NOM_COURT_ESPACE_CLIENT,
  description: "Votre espace client Profero Invest : l'avancement de votre projet, vos pièces, vos échanges avec votre conseiller.",
  lang: "fr",
  start_url: "/espace-client",
  scope: "/espace-client",
  display: "standalone",
  orientation: "portrait",
  background_color: CHARTE_FICHE.marine900,
  theme_color: CHARTE_FICHE.marine900,
  icons: [
    { src: ICONES_ESPACE_CLIENT.i192, sizes: "192x192", type: "image/png", purpose: "any" },
    { src: ICONES_ESPACE_CLIENT.i512, sizes: "512x512", type: "image/png", purpose: "any" },
    { src: ICONES_ESPACE_CLIENT.masquable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});

// Balises du <head> remplacées. Chacune DOIT exister dans la page du bureau : si l'une
// manque (balise renommée, ordre changé), la construction échoue plutôt que de servir
// en silence au client les balises du bureau.
const REMPLACEMENTS = [
  { nom: "manifeste", motif: /<link\s+rel="manifest"[^>]*>/,
    par: `<link rel="manifest" href="/${FICHIER_MANIFESTE_ESPACE_CLIENT}">` },
  { nom: "theme-color", motif: /<meta\s+name="theme-color"[^>]*>/,
    par: `<meta name="theme-color" content="${CHARTE_FICHE.marine900}" />` },
  { nom: "apple-mobile-web-app-title", motif: /<meta\s+name="apple-mobile-web-app-title"[^>]*>/,
    par: `<meta name="apple-mobile-web-app-title" content="${NOM_COURT_ESPACE_CLIENT}" />` },
  // iPhone, icône ouverte depuis l'écran d'accueil : le bureau laisse la page passer SOUS
  // l'heure et la batterie (« black-translucent ») ; l'espace client ne gère pas cette marge,
  // son logo serait caché. Barre opaque : la page commence sous l'heure.
  { nom: "apple-mobile-web-app-status-bar-style", motif: /<meta\s+name="apple-mobile-web-app-status-bar-style"[^>]*>/,
    par: `<meta name="apple-mobile-web-app-status-bar-style" content="black" />` },
  { nom: "apple-touch-icon", motif: /<link\s+rel="apple-touch-icon"[^>]*>/,
    par: `<link rel="apple-touch-icon" sizes="180x180" href="${ICONES_ESPACE_CLIENT.appleTouch}" />` },
  { nom: "favicon png", motif: /<link\s+rel="icon"\s+type="image\/png"[^>]*>/,
    par: `<link rel="icon" type="image/png" sizes="32x32" href="${ICONES_ESPACE_CLIENT.favicon}" />` },
  // Le symbole SVG du bureau (jaune) n'est pas repris : le favicon PNG ci-dessus suffit.
  { nom: "favicon svg", motif: /\s*<link\s+rel="icon"\s+type="image\/svg\+xml"[^>]*>/, par: "" },
  { nom: "titre", motif: /<title>[^<]*<\/title>/,
    par: "<title>Profero Invest · Espace client</title>" },
];

/**
 * Page d'entrée de l'espace client, à partir de la page construite du bureau.
 * @param {string} htmlBureau contenu de dist/index.html (balise manifeste comprise)
 * @returns {string}
 * @throws Error si une balise attendue est absente ou en double
 */
export function pageEntreeEspaceClient(htmlBureau) {
  if (typeof htmlBureau !== "string" || !htmlBureau.includes("</head>")) {
    throw new Error("Page du bureau illisible : pas de <head>.");
  }
  let html = htmlBureau;
  for (const r of REMPLACEMENTS) {
    const global = new RegExp(r.motif.source, "g");
    const n = (html.match(global) || []).length;
    if (n !== 1) {
      throw new Error(`Page de l'espace client : balise « ${r.nom} » trouvée ${n} fois dans la page du bureau (attendu : 1).`);
    }
    html = html.replace(r.motif, r.par);
  }
  return html;
}
