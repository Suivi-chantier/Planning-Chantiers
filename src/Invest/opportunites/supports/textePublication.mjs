// src/Invest/opportunites/supports/textePublication.mjs — texte de publication
// (tâche 12) : message prêt à coller dans WhatsApp, LinkedIn ou un e-mail.
//
// Module PUR : aucun accès Supabase, aucune horloge, pas d'IA. Il ne reçoit que
// l'objet de `construireDonneesPubliques` (la référence est passée en option) : donnée publique seulement, donc ni adresse,
// ni vendeur, ni agence, ni lien d'annonce, ni prix négocié.
// Façade front : `textePublication.js`.
//
// Contenu : accroche, localisation (ville ou secteur), stratégie, chiffres clés
// (indicateurs choisis, déjà formatés ; une valeur « à confirmer » n'est jamais
// présentée comme un chiffre), trois avantages, appel à la prise de contact
// (coordonnées des réglages), référence, mention prévisionnelle courte.
// Deux formats : « whatsapp » (gras *…*, trois emojis sobres 📍 📈 📞 et rien
// d'autre) et « neutre » (LinkedIn, e-mail : texte brut, sans emoji).
// Tâche 3h réseaux : avec la carte du conseiller du bien, le contact donne aussi
// son lien WhatsApp (https://wa.me/…) et sa page de prise de rendez-vous
// (Google Agenda) quand ils existent ; sans carte, texte inchangé.
import { coordonneesPropres, lienWhatsappPublic, telephoneLisible } from "./carteConseiller.mjs";
import { lieuPublic } from "./lieuPublic.mjs";

export const FORMATS_TEXTE = Object.freeze([
  { id: "whatsapp", libelle: "WhatsApp" },
  { id: "neutre", libelle: "LinkedIn / e-mail" },
]);
/** Emojis autorisés dans le texte WhatsApp. */
export const EMOJIS_AUTORISES = Object.freeze(["📍", "📈", "📞"]);
export const MENTION_COURTE = "Chiffres : estimations prévisionnelles, non garanties.";
export const LONGUEUR_WHATSAPP_MAX = 1500;
const ACCROCHE_MAX = 200;
const AVANTAGE_MAX = 120;
const AVANTAGES = 3;

const txt = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const coupe = (t, max) => {
  if (t.length <= max) return t;
  const c = t.slice(0, max - 1);
  const i = c.lastIndexOf(" ");
  return `${(i > max * 0.6 ? c.slice(0, i) : c).replace(/[ ,;:.]+$/, "")}…`;
};
/** Texte saisi : retire les caractères de mise en forme WhatsApp et tout emoji. */
const propre = (t, max) => coupe(txt(t).replace(/[*_~`]/g, "").replace(/\p{Extended_Pictographic}️?/gu, ""), max);

/** Un indicateur n'est repris que s'il a une vraie valeur (jamais « à confirmer »). */
const chiffreOk = (i) => i && txt(i.texte) && !/à confirmer/i.test(i.texte) && !/à confirmer/i.test(i.nature || "") && /\d/.test(i.texte);

/**
 * @param {object} pub  données publiques (+ `reference` si issues du mémorandum)
 * @param {object} [o]
 * @param {"whatsapp"|"neutre"} [o.format]
 * @param {string} [o.reference] référence de l'opportunité (sinon `pub.reference`)
 * @param {string} [o.filigrane] texte posé en tête si le support n'est pas diffusable
 * @returns {string}
 */
export function construireTextePublication(pub, { format = "whatsapp", filigrane = null, reference: refOpt = "" } = {}) {
  const wa = format !== "neutre";
  const gras = (t) => (wa ? `*${t}*` : t);
  const em = (e) => (wa ? `${e} ` : "");
  const p = pub || {};

  const titre = propre(p.titre, 100) || "Opportunité d'investissement";
  const accroche = propre(p.accroche, ACCROCHE_MAX);
  const lieu = p.localisation === null ? "" : lieuPublic(txt(p.ville), txt(p.secteur)); // secteur = ville : une seule fois
  const strategie = txt(p.strategie);
  const chiffres = (p.indicateurs || []).filter(chiffreOk).map((i) => `${propre(i.libelle, 60)} : ${txt(i.texte)}${i.nature ? ` (${txt(i.nature)})` : ""}`);
  const avantages = (p.points_forts || []).map((a) => propre(a, AVANTAGE_MAX)).filter(Boolean).slice(0, AVANTAGES);
  const c = p.coordonnees || {};
  const contact = [txt(c.nom), telephoneLisible(txt(c.telephone)), txt(c.email)].filter(Boolean).join(" · ");
  const reference = txt(refOpt) || txt(p.reference);

  const blocs = [];
  if (filigrane) blocs.push(`[${filigrane}]`);
  blocs.push(gras(titre) + (accroche ? `\n${accroche}` : ""));
  const situe = [lieu ? `${em("📍")}${lieu}` : "", strategie ? `Stratégie : ${strategie}` : ""].filter(Boolean);
  if (situe.length) blocs.push(situe.join("\n"));
  if (chiffres.length) blocs.push(`${em("📈")}${gras("Chiffres clés")}\n${chiffres.map((x) => `- ${x}`).join("\n")}`);
  if (avantages.length) blocs.push(`${gras("Pourquoi cette opportunité")}\n${avantages.map((x) => `- ${x}`).join("\n")}`);
  const carte = c.source === "conseiller" ? coordonneesPropres(c) : null;
  const liensCarte = carte ? [lienWhatsappPublic(carte.whatsapp) ? `WhatsApp : ${lienWhatsappPublic(carte.whatsapp)}` : "", carte.lien_rdv ? `Prendre rendez-vous : ${carte.lien_rdv}` : ""].filter(Boolean) : [];
  const contactTexte = contact ? `${carte ? "Votre conseiller" : "Contact"} : ${contact}.` : "Contactez Profero Invest.";
  blocs.push(`${em("📞")}${gras("Recevoir le dossier complet")}\n${contactTexte}${liensCarte.length ? `\n${liensCarte.join("\n")}` : ""}\nL'adresse est communiquée aux investisseurs qualifiés, après engagement de confidentialité.`);
  blocs.push(`${reference ? `Réf. ${reference}\n` : ""}${MENTION_COURTE}`);
  return blocs.join("\n\n");
}

/** Les deux formats d'un coup, avec leur longueur. */
export function construireTextes(pub, opts = {}) {
  return FORMATS_TEXTE.map(({ id, libelle }) => {
    const texte = construireTextePublication(pub, { ...opts, format: id });
    return { id, libelle, texte, longueur: texte.length, trop_long: id === "whatsapp" && texte.length >= LONGUEUR_WHATSAPP_MAX };
  });
}


