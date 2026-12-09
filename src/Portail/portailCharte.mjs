// src/Portail/portailCharte.mjs — couleurs et mots interdits de l'espace client (/espace-client).
//
// Module PUR. Les couleurs viennent de la charte bleu nuit et or du groupe (CHARTE_FICHE,
// même source que la fiche client et les supports Opportunités) : aucun code couleur recopié.
// `charteFiche.mjs` n'a aucun import : l'espace client ne charge aucun autre module du bureau.
import { CHARTE_FICHE } from "../Invest/charteFiche.mjs";

const K = CHARTE_FICHE;

/** Palette de l'espace client : fond bleu nuit, accents or, cartes blanches lisibles en plein soleil. */
export const C = Object.freeze({
  fond: K.marine900, fondHaut: K.bleu700, marine: K.marine900, bleu700: K.bleu700,
  or: K.or500, orFonce: K.or600, creme: K.creme, texte: K.encre, doux: K.discret,
  carte: "#ffffff", bord: "rgba(7,20,38,.12)",
  surFond: "#ffffff", surFondDoux: "#c9d2e3", bordSurFond: "rgba(214,168,76,.35)",
  // États (sur carte blanche) : contrastes suffisants pour un texte de 14 px.
  vert: "#15803d", bleu: K.bleu700, ambre: "#a15c07", rouge: "#b91c1c",
});

/** Tons des pastilles d'état. */
export const TON = Object.freeze({ fait: C.vert, actif: C.bleu, attente: C.ambre, neutre: C.doux });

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
