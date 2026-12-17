// src/Portail/portailCharte.mjs — couleurs, polices et mots interdits de l'espace client (/espace-client).
//
// Module PUR, seule source des couleurs de l'espace client. Le bleu nuit et l'or viennent de la charte du
// groupe (CHARTE_FICHE, même source que la fiche client et les supports Opportunités) ; les teintes claires de
// l'habillage « Clarté Profero » (16/12/2026) sont définies ici et nulle part ailleurs.
// `charteFiche.mjs` n'a aucun import : l'espace client ne charge aucun autre module du bureau.
import { CHARTE_FICHE } from "../Invest/charteFiche.mjs";

const K = CHARTE_FICHE;

/**
 * Palette de l'espace client — habillage « Clarté Profero » (choix de Matthieu, 16/12/2026) : fond ivoire très
 * pâle, cartes blanches à ombre douce, bandeau bleu nuit à filet or, or pour l'étape en cours et les petits titres.
 * Règles de lisibilité (WCAG AA, vérifiées par `verif-portail-habillage`) :
 *   - `or` (#d6a84c) : en aplat ou en trait seulement, jamais en texte sur fond clair ;
 *   - `orTexte` (or foncé) : tout petit texte or sur fond clair ;
 *   - `texte` et `doux` : lisibles sur le fond de page, les cartes et les encadrés sable.
 */
export const C = Object.freeze({
  // Surfaces
  fond: "#faf7f1", fondHaut: "#f3ead8", carte: "#ffffff", creme: "#f5efe3",
  champ: "#fdfbf7", bordChamp: "#e2dccf", bord: "rgba(7,20,38,.09)",
  secondaire: "#f1ebdf", secondaireSurvol: "#e9e1d1",
  // Bleu nuit Profero (bandeau, titres, bouton principal)
  marine: K.marine900, bleu700: K.bleu700, surMarine: "#ffffff", surMarineDoux: "#c9d2e3",
  // Or Profero
  or: K.or500, orFonce: K.or600, orTexte: "#7f5b1d", orPale: "#f4e9d2", orFond: "#fffaf0", orHachure: "#efdcb2",
  // Texte
  texte: "#161b26", doux: "#5b6170",
  // Frise : étapes à venir
  rail: "#e4dccb",
  // États : contraste AA (4,5:1) sur la carte blanche, le fond ivoire et les encadrés sable. Vert assombri
  // (habillage 4j) : l'ancien vert passait sous 4,5:1 sur le sable (règles du mot de passe).
  vert: "#166534", bleu: K.bleu700, ambre: "#a15c07", rouge: "#b91c1c",
});

/** Polices de l'espace client : Manrope (titres et texte), servie par l'application (polices.js, paquet @fontsource). */
export const POLICE_TEXTE = "Manrope,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
export const POLICE_TITRES = POLICE_TEXTE;

/** Tons des pastilles d'état. */
export const TON = Object.freeze({ fait: C.vert, actif: C.orTexte, attente: C.ambre, neutre: C.doux });

/**
 * Palette bleu nuit d'origine (fond bleu nuit, textes clairs), gardée telle quelle. L'espace sous-traitant ne
 * l'emploie plus depuis le 17/12/2026 (style Rénovation, src/SousTraitant/CadreSousTraitant.jsx).
 */
export const CHARTE_NUIT = Object.freeze({
  fond: K.marine900, fondHaut: K.bleu700, marine: K.marine900, bleu700: K.bleu700,
  or: K.or500, orFonce: K.or600, creme: K.creme, texte: K.encre, doux: K.discret,
  carte: "#ffffff", bord: "rgba(7,20,38,.12)",
  surFond: "#ffffff", surFondDoux: "#c9d2e3", bordSurFond: "rgba(214,168,76,.35)",
  vert: "#15803d", bleu: K.bleu700, ambre: "#a15c07", rouge: "#b91c1c",
});

/**
 * Mots et tournures qui ne doivent JAMAIS apparaître dans un texte lu par le client
 * (skill portail-client : jargon interne, champs confidentiels, tutoiement, clés techniques).
 * Sert au contrôle `verif-portail-ecran` sur l'écran rendu.
 * Limites de mot sensibles aux accents : « \b » seul couperait « vous êtes » en « ê|tes ».
 */
const mot = (corps) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${corps})(?![\\p{L}\\p{N}_])`, "iu");
export const MOTS_INTERDITS_CLIENT = Object.freeze([
  ["« balle » (qui doit agir)", mot("balles?")],
  ["« bloqué(e) »", /bloqu/i],
  ["« non concerné »", /non[\s_-]*concern/i],
  ["honoraires internes", /honoraires?\s+internes?/i],
  ["notes internes", /notes?\s+internes?/i],
  // « Non applicable » reste permis : c'est un choix du formulaire (régime matrimonial), pas un statut interne.
  ["vendeur", mot("vendeurs?|vendeuses?")],
  ["agence", mot("agences?")],
  ["lien d'annonce", /lien\s+d[’']annonce/i],
  ["prix négocié", /prix\s+n[ée]goci/i],
  ["négociation", /n[ée]gociation/i],
  ["tutoiement", mot("tu|toi|ton|ta|tes|te")],
  ["clé technique (snake_case)", /(?<![\p{L}\p{N}])[a-z]+_[a-z_]+(?![\p{L}\p{N}])/u],
]);

/** Liste des mots interdits trouvés dans un texte visible (vide si le texte est conforme). */
export function motsInterditsTrouves(texte) {
  const t = String(texte ?? "");
  return MOTS_INTERDITS_CLIENT.filter(([, re]) => re.test(t)).map(([nom]) => nom);
}
