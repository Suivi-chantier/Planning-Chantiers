// supabase/functions/_partage/emailClientModele.mjs
//
// MODÈLE UNIQUE des e-mails envoyés à un client Profero Invest (projet
// « Portail client Invest », tâche 14a ; règle de Matthieu : « tous les
// e-mails reçus par les clients ont le même style, quel que soit leur objet »).
//
// Module PUR : aucun import, aucun accès Supabase, aucune horloge, aucun
// réseau, aucun effet de bord. Les données arrivent en paramètre.
//
// Pourquoi ici (supabase/functions/_partage/) : c'est le précédent du dépôt
// pour partager un module pur entre les fonctions Edge (Deno) et le reste
// (voir notificationsPushV1.mjs, passerellesNotificationsV1.mjs). Il est lu
// tel quel par :
//   - Deno : les fonctions Edge (import "../_partage/emailClientModele.mjs"),
//     ex. portail-inviter-client (messagerie Apps Script) ;
//   - Node : les routes et tâches planifiées de api/ (import dynamique), ex.
//     l'envoi Resend ;
//   - le front : façade src/Portail/emailClientModele.js (aperçu, e-mails
//     préparés dans le navigateur comme « pièces à nous transmettre ») ;
//   - le contrôle : scripts/verif-email-client-modele.mjs.
// Il ne peut rien importer de src/ (une fonction Edge ne déploie que son
// dossier et _partage) : les couleurs et les règles de liens du conseiller
// sont donc recopiées ici, et le contrôle vérifie qu'elles restent ÉGALES à
// CHARTE_FICHE (src/Invest/charteFiche.mjs) et à src/Portail/conseillerVue.mjs.
//
// Règles du rendu :
//   - charte bleu nuit et or, ton chaleureux, une colonne lisible sur
//     téléphone, 600 px au plus sur ordinateur ;
//   - compatible avec les messageries courantes : tableaux, styles en ligne,
//     aucune feuille de style, aucune police ni image à télécharger (le rendu
//     est identique quand les images sont bloquées) ;
//   - TOUTE donnée est échappée avant d'entrer dans le HTML ;
//   - un bouton n'accepte qu'un lien https vers un domaine autorisé
//     (DOMAINES_BOUTON) ; sinon l'e-mail n'est PAS construit (erreur
//     ErreurModeleEmail) : un e-mail au bouton retiré en silence serait une
//     impossibilité cachée ;
//   - toujours une version texte, et une mention qui dit pourquoi le client
//     reçoit ce message.

export const VERSION_MODELE_EMAIL = "1";

/** Couleurs : mêmes valeurs que CHARTE_FICHE (src/Invest/charteFiche.mjs), vérifié par le contrôle. */
export const COULEURS_EMAIL = Object.freeze({
  marine900: "#071426", bleu700: "#133477", or500: "#d6a84c", or600: "#b8872c",
  creme: "#f7f1e5", encre: "#111827", discret: "#667085",
});

/**
 * Domaines acceptés pour le lien d'un bouton (https seulement, nom exact) :
 *  - app.groupe-profero.com : adresse de l'application depuis le 16/12/2026
 *    (décision de François) — espace client /espace-client (invitation,
 *    PORTAIL_SITE_URL par défaut de portail-inviter-client) et page publique
 *    d'une opportunité /o/<jeton> (APP_BASE_URL par défaut de
 *    api/_lib/opportuniteEmails.js) ;
 *  - planning-chantiers.vercel.app : ancienne adresse de l'application,
 *    toujours active, gardée pour les liens déjà envoyés et tant qu'un réglage
 *    (PORTAIL_SITE_URL, APP_BASE_URL) la désigne encore ;
 *  - calendar.app.google et calendar.google.com : page de réservation Google
 *    Agenda du conseiller (seuls liens de rendez-vous acceptés par la base et
 *    par src/Portail/conseillerVue.mjs).
 * Ajouter un domaine = une décision explicite, dans ce fichier.
 */
export const DOMAINES_BOUTON = Object.freeze(["app.groupe-profero.com", "planning-chantiers.vercel.app", "calendar.app.google", "calendar.google.com"]);

export const LARGEUR_EMAIL = 600;
/** Gmail coupe un message au-delà de 102 Ko : on reste très en dessous. */
export const TAILLE_MAX_HTML = 60000;

export const LIMITES_EMAIL = Object.freeze({
  sujet: 150, titre: 120, surtitre: 60, apercu: 200, salutation: 120,
  paragraphes: 20, paragraphe: 2000, elementsListe: 30, elementListe: 300,
  libelleBouton: 60, lien: 2000, signature: 4, ligneSignature: 120,
  raison: 400, mentions: 4, mention: 600,
});

export const MARQUE_EMAIL = "Profero Invest";
export const PIED_EMAIL = "Profero Invest · Groupe Profero";
export const ROLE_CONSEILLER = "Votre conseiller Profero Invest";

/** Erreur de construction : l'e-mail ne doit pas partir. `code` et `champ` disent pourquoi. */
export class ErreurModeleEmail extends Error {
  constructor(code, champ, message) {
    super(message);
    this.name = "ErreurModeleEmail";
    this.code = code;
    this.champ = champ;
  }
}

/** Échappement HTML (texte et attributs entre guillemets). */
export const echapperHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
/** Texte propre : caractères de contrôle retirés, espaces en trop retirés ; les retours à la ligne sont gardés si `lignes`. */
function propre(v, { lignes = false } = {}) {
  if (v == null) return "";
  let s = String(v).replace(/\r\n?/g, "\n").replace(CONTROLES, "");
  s = lignes ? s.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim() : s.replace(/\s+/g, " ").trim();
  return s;
}

function exiger(v, champ, max, libelle, opts) {
  const s = propre(v, opts);
  if (!s) throw new ErreurModeleEmail("champ_obligatoire", champ, `${libelle} est obligatoire.`);
  return borner(s, champ, max, libelle);
}
function borner(s, champ, max, libelle) {
  if (s.length > max) throw new ErreurModeleEmail("trop_long", champ, `${libelle} dépasse ${max} caractères.`);
  return s;
}

/**
 * Lien de bouton accepté : https, sans identifiant ni port, domaine exactement
 * dans DOMAINES_BOUTON. Renvoie le lien normalisé, ou null.
 */
export function lienBoutonAutorise(url) {
  if (typeof url !== "string") return null;
  const brut = url.trim();
  if (!brut || brut.length > LIMITES_EMAIL.lien || /[\s<>"'`\\\u0000-\u001F\u007F]/.test(brut)) return null;
  if (!/^https:\/\//i.test(brut)) return null;
  let u;
  try { u = new URL(brut); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  if (!DOMAINES_BOUTON.includes(u.hostname.toLowerCase())) return null;
  return u.href;
}

// ─── Coordonnées du conseiller : mêmes règles que src/Portail/conseillerVue.mjs ───
const RE_LIEN_GOOGLE = /^https:\/\/(calendar\.app\.google|calendar\.google\.com)\/[^\s<>"']+$/;
const RE_EMAIL = /^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[^\s@<>"'(),;:]{2,}$/;

/** Lien « tel: » international, ou null (même règle que lienTelephone de conseillerVue). */
export function lienTelephoneEmail(tel) {
  const brut = propre(tel);
  if (!brut) return null;
  const chiffres = brut.replace(/[\s.()-]/g, "");
  if (/^0[1-9]\d{8}$/.test(chiffres)) return `tel:+33${chiffres.slice(1)}`;
  if (/^\+[1-9]\d{7,14}$/.test(chiffres)) return `tel:${chiffres}`;
  return null;
}
/**
 * Numéro affiché, lisible (même règle que telephoneLisible de conseillerVue) :
 * « 0687634856 » → « 06 87 63 48 56 », « +33687634856 » → « +33 6 87 63 48 56 » ;
 * tout autre format est gardé tel que saisi (espaces superflus retirés).
 */
export function telephoneLisibleEmail(tel) {
  const brut = propre(tel);
  const chiffres = brut.replace(/[\s.()-]/g, "");
  const paires = (x) => x.match(/\d{2}/g).join(" ");
  if (/^0[1-9]\d{8}$/.test(chiffres)) return paires(chiffres);
  if (/^\+33[1-9]\d{8}$/.test(chiffres)) return `+33 ${chiffres.charAt(3)} ${paires(chiffres.slice(4))}`;
  return brut;
}
/** Lien WhatsApp https://wa.me/<chiffres>, ou null (même règle que lienWhatsApp de conseillerVue). */
export function lienWhatsAppEmail(numero) {
  const chiffres = propre(numero).replace(/[\s.()+-]/g, "");
  return /^[1-9]\d{7,14}$/.test(chiffres) ? `https://wa.me/${chiffres}` : null;
}
/** Page de réservation Google Agenda, ou null (même règle que lienRendezVous de conseillerVue). */
export const lienRendezVousEmail = (url) => (RE_LIEN_GOOGLE.test(propre(url)) ? propre(url) : null);
/** Adresse e-mail simple en minuscules, ou null. */
export function adresseEmail(v) {
  const e = propre(v).toLowerCase();
  return e.length <= 200 && RE_EMAIL.test(e) ? e : null;
}

/** Coordonnées utilisables du conseiller ; null si rien à montrer. Une valeur illisible n'est jamais montrée (pas de lien mort). */
export function coordonneesConseiller(c) {
  if (!c || typeof c !== "object") return null;
  const nom = propre(c.nom).slice(0, 120);
  const role = propre(c.role).slice(0, 120) || ROLE_CONSEILLER;
  const telHref = lienTelephoneEmail(c.telephone);
  const telephone = telHref ? telephoneLisibleEmail(c.telephone).slice(0, 30) : "";
  const email = adresseEmail(c.email);
  const whatsapp = lienWhatsAppEmail(c.whatsapp);
  const rdv = lienRendezVousEmail(c.lienRdv);
  if (!nom && !telHref && !email && !whatsapp && !rdv) return null;
  return { nom, role, telephone, telHref, email, whatsapp, rdv };
}

// ─── Rendu ───────────────────────────────────────────────────────────────────
const C = COULEURS_EMAIL;
const POLICE = "Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const POLICE_TITRE = "'Barlow Condensed','Arial Narrow',Arial,Helvetica,sans-serif";
const br = (s) => echapperHtml(s).replace(/\n/g, "<br>");
const lienHtml = (href, texte) => `<a href="${echapperHtml(href)}" style="color:${C.bleu700};text-decoration:underline;">${echapperHtml(texte)}</a>`;

function normaliserBlocs(paragraphes) {
  if (!Array.isArray(paragraphes) || paragraphes.length === 0) throw new ErreurModeleEmail("champ_obligatoire", "paragraphes", "Au moins un paragraphe est obligatoire.");
  if (paragraphes.length > LIMITES_EMAIL.paragraphes) throw new ErreurModeleEmail("trop_long", "paragraphes", `Plus de ${LIMITES_EMAIL.paragraphes} paragraphes.`);
  return paragraphes.map((p, i) => {
    const champ = `paragraphes[${i}]`;
    if (typeof p === "string") return { type: "texte", texte: exiger(p, champ, LIMITES_EMAIL.paragraphe, "Un paragraphe", { lignes: true }) };
    if (p && typeof p === "object" && Array.isArray(p.liste)) {
      const elements = p.liste.map((e) => propre(e)).filter(Boolean);
      if (!elements.length) throw new ErreurModeleEmail("champ_obligatoire", champ, "Une liste vide ne peut pas être envoyée.");
      if (elements.length > LIMITES_EMAIL.elementsListe) throw new ErreurModeleEmail("trop_long", champ, `Plus de ${LIMITES_EMAIL.elementsListe} éléments dans la liste.`);
      elements.forEach((e, j) => borner(e, `${champ}.liste[${j}]`, LIMITES_EMAIL.elementListe, "Un élément de liste"));
      return { type: "liste", elements };
    }
    if (p && typeof p === "object" && typeof p.note === "string") return { type: "note", texte: exiger(p.note, champ, LIMITES_EMAIL.paragraphe, "Une note", { lignes: true }) };
    throw new ErreurModeleEmail("format", champ, "Paragraphe illisible : texte, { liste: [...] } ou { note: \"...\" } attendu.");
  });
}

function blocHtml(b) {
  if (b.type === "liste") {
    const lignes = b.elements.map((e) => `<tr><td valign="top" width="18" style="padding:4px 0;color:${C.or600};font-weight:700;font-size:16px;line-height:24px;">&#8226;</td><td style="padding:4px 0;font-family:${POLICE};font-size:16px;line-height:24px;color:${C.encre};">${echapperHtml(e)}</td></tr>`).join("");
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;">${lignes}</table>`;
  }
  if (b.type === "note") return `<p style="margin:0 0 16px;font-family:${POLICE};font-size:14px;line-height:21px;color:${C.discret};">${br(b.texte)}</p>`;
  return `<p style="margin:0 0 16px;font-family:${POLICE};font-size:16px;line-height:25px;color:${C.encre};">${br(b.texte)}</p>`;
}
function blocTexte(b) {
  if (b.type === "liste") return b.elements.map((e) => `  - ${e}`).join("\n");
  return b.texte;
}

function boutonHtml(b) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;"><tr><td align="center" bgcolor="${C.or500}" style="background-color:${C.or500};border-radius:10px;">`
    + `<a href="${echapperHtml(b.lien)}" target="_blank" style="display:inline-block;padding:15px 28px;font-family:${POLICE};font-size:16px;line-height:20px;font-weight:700;color:${C.marine900};text-decoration:none;border-radius:10px;">${echapperHtml(b.libelle)}</a>`
    + `</td></tr></table>`;
}

function conseillerHtml(c) {
  const lignes = [];
  lignes.push(`<div style="font-family:${POLICE};font-size:12px;line-height:16px;letter-spacing:1.5px;text-transform:uppercase;color:${C.or600};font-weight:700;margin:0 0 6px;">Votre conseiller</div>`);
  if (c.nom) lignes.push(`<div style="font-family:${POLICE};font-size:17px;line-height:24px;font-weight:700;color:${C.marine900};">${echapperHtml(c.nom)}</div>`);
  lignes.push(`<div style="font-family:${POLICE};font-size:14px;line-height:20px;color:${C.discret};margin:0 0 8px;">${echapperHtml(c.role)}</div>`);
  const ligne = (etiquette, contenu) => `<div style="font-family:${POLICE};font-size:15px;line-height:24px;color:${C.encre};">${etiquette} ${contenu}</div>`;
  if (c.telHref) lignes.push(ligne("Téléphone :", lienHtml(c.telHref, c.telephone)));
  if (c.email) lignes.push(ligne("E-mail :", lienHtml(`mailto:${c.email}`, c.email)));
  if (c.whatsapp) lignes.push(ligne("WhatsApp :", lienHtml(c.whatsapp, "lui écrire sur WhatsApp")));
  if (c.rdv) lignes.push(ligne("Rendez-vous :", lienHtml(c.rdv, "réserver un appel téléphonique")));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0;"><tr><td bgcolor="${C.creme}" style="background-color:${C.creme};border-left:4px solid ${C.or500};border-radius:10px;padding:16px 18px;">${lignes.join("")}</td></tr></table>`;
}
function conseillerTexte(c) {
  return ["Votre conseiller", c.nom, c.role, c.telHref ? `Téléphone : ${c.telephone}` : "", c.email ? `E-mail : ${c.email}` : "", c.whatsapp ? `WhatsApp : ${c.whatsapp}` : "", c.rdv ? `Réserver un appel : ${c.rdv}` : ""].filter(Boolean).join("\n");
}

/**
 * Construit un e-mail client au modèle unique.
 * @param {object} p
 * @param {string} p.sujet            objet du message (une ligne)
 * @param {string} p.titre            grand titre dans l'en-tête bleu nuit
 * @param {string} [p.surtitre]       petite ligne dorée au-dessus du titre (ex. « Votre espace client »)
 * @param {string} [p.apercu]         texte d'aperçu affiché par la messagerie à côté de l'objet
 * @param {string} p.salutation       « Bonjour Alice, »
 * @param {Array<string|{liste:string[]}|{note:string}>} p.paragraphes
 * @param {{libelle:string, lien:string, lienEnClair?:boolean}} [p.bouton]  lien https vers DOMAINES_BOUTON
 * @param {Array<string|{liste:string[]}|{note:string}>} [p.apresBouton]  blocs affichés juste sous le bouton
 *                                    (ex. validité du lien), mêmes formats que paragraphes
 * @param {string[]} [p.signature]    lignes de signature (défaut : « L'équipe Profero Invest »)
 * @param {{nom?,role?,telephone?,email?,whatsapp?,lienRdv?}} [p.conseiller]  bloc conseiller (valeurs illisibles écartées)
 * @param {string} p.raisonEnvoi      pourquoi le client reçoit cet e-mail (pied de page, obligatoire)
 * @param {string[]} [p.mentions]     mentions de pied supplémentaires (estimation non garantie, données personnelles…)
 * @returns {{ sujet:string, html:string, texte:string, version:string }}
 */
export function construireEmailClient(p = {}) {
  const L = LIMITES_EMAIL;
  const sujet = exiger(p.sujet, "sujet", L.sujet, "L'objet");
  const titre = exiger(p.titre, "titre", L.titre, "Le titre");
  const surtitre = borner(propre(p.surtitre), "surtitre", L.surtitre, "Le surtitre");
  const apercu = borner(propre(p.apercu), "apercu", L.apercu, "Le texte d'aperçu");
  const salutation = exiger(p.salutation, "salutation", L.salutation, "La salutation");
  const blocs = normaliserBlocs(p.paragraphes);
  const blocsApres = p.apresBouton == null || (Array.isArray(p.apresBouton) && p.apresBouton.length === 0) ? [] : normaliserBlocs(p.apresBouton);
  const raison = exiger(p.raisonEnvoi, "raisonEnvoi", L.raison, "La raison de l'envoi");

  let bouton = null;
  if (p.bouton != null) {
    const libelle = exiger(p.bouton.libelle, "bouton.libelle", L.libelleBouton, "Le libellé du bouton");
    const lien = lienBoutonAutorise(p.bouton.lien);
    if (!lien) throw new ErreurModeleEmail("lien_refuse", "bouton.lien", `Lien de bouton refusé : seul un lien https vers ${DOMAINES_BOUTON.join(", ")} est accepté.`);
    bouton = { libelle, lien, lienEnClair: p.bouton.lienEnClair === true };
  }

  const signatureBrute = p.signature == null ? ["L'équipe Profero Invest"] : (Array.isArray(p.signature) ? p.signature : [p.signature]);
  const signature = signatureBrute.map((l) => propre(l)).filter(Boolean);
  if (signature.length > L.signature) throw new ErreurModeleEmail("trop_long", "signature", `Plus de ${L.signature} lignes de signature.`);
  signature.forEach((l, i) => borner(l, `signature[${i}]`, L.ligneSignature, "Une ligne de signature"));

  const mentions = (Array.isArray(p.mentions) ? p.mentions : []).map((m) => propre(m)).filter(Boolean);
  if (mentions.length > L.mentions) throw new ErreurModeleEmail("trop_long", "mentions", `Plus de ${L.mentions} mentions.`);
  mentions.forEach((m, i) => borner(m, `mentions[${i}]`, L.mention, "Une mention"));

  const conseiller = coordonneesConseiller(p.conseiller);

  // ── HTML ──
  const corps = [
    `<p style="margin:0 0 16px;font-family:${POLICE};font-size:16px;line-height:25px;color:${C.encre};">${echapperHtml(salutation)}</p>`,
    ...blocs.map(blocHtml),
    bouton ? boutonHtml(bouton) : "",
    ...blocsApres.map(blocHtml),
    bouton && bouton.lienEnClair ? `<p style="margin:0 0 16px;font-family:${POLICE};font-size:13px;line-height:19px;color:${C.discret};word-break:break-all;">Si le bouton ne s'ouvre pas, copiez ce lien dans votre navigateur : ${lienHtml(bouton.lien, bouton.lien)}</p>` : "",
    signature.length ? `<p style="margin:8px 0 16px;font-family:${POLICE};font-size:16px;line-height:24px;color:${C.encre};">${signature.map(echapperHtml).join("<br>")}</p>` : "",
    conseiller ? conseillerHtml(conseiller) : "",
  ].join("");

  const pied = [
    `<p style="margin:0 0 8px;font-family:${POLICE};font-size:13px;line-height:19px;color:${C.or500};font-weight:700;">${echapperHtml(PIED_EMAIL)}</p>`,
    `<p style="margin:0 0 8px;font-family:${POLICE};font-size:12px;line-height:18px;color:#b9c2d0;">${echapperHtml(raison)}</p>`,
    ...mentions.map((m) => `<p style="margin:0 0 8px;font-family:${POLICE};font-size:12px;line-height:18px;color:#b9c2d0;">${echapperHtml(m)}</p>`),
  ].join("");

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${echapperHtml(sujet)}</title></head>
<body style="margin:0;padding:0;background-color:${C.marine900};">
${apercu ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${echapperHtml(apercu)}</div>\n` : ""}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.marine900}" style="background-color:${C.marine900};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="${LARGEUR_EMAIL}" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${LARGEUR_EMAIL}px;">
<tr><td style="padding:0 6px 14px;font-family:${POLICE};font-size:13px;line-height:18px;letter-spacing:3px;text-transform:uppercase;font-weight:700;color:${C.or500};">Profero <span style="color:#ffffff;">Invest</span></td></tr>
<tr><td bgcolor="${C.bleu700}" style="background-color:${C.bleu700};border-top:4px solid ${C.or500};border-radius:14px 14px 0 0;padding:22px 24px 20px;">${surtitre ? `<div style="font-family:${POLICE};font-size:12px;line-height:16px;letter-spacing:1.5px;text-transform:uppercase;color:${C.or500};font-weight:700;margin:0 0 6px;">${echapperHtml(surtitre)}</div>` : ""}<h1 style="margin:0;font-family:${POLICE_TITRE};font-size:28px;line-height:32px;font-weight:700;color:#ffffff;">${echapperHtml(titre)}</h1></td></tr>
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border-radius:0 0 14px 14px;padding:26px 24px 24px;">${corps}</td></tr>
<tr><td style="padding:20px 6px 8px;">${pied}</td></tr>
</table>
</td></tr></table>
</body></html>`;

  if (html.length > TAILLE_MAX_HTML) throw new ErreurModeleEmail("trop_long", "html", `E-mail trop lourd (${html.length} caractères, ${TAILLE_MAX_HTML} au plus).`);

  // ── Texte ──
  const texte = [
    MARQUE_EMAIL.toUpperCase(),
    surtitre ? `${surtitre} — ${titre}` : titre,
    "",
    salutation,
    "",
    ...blocs.flatMap((b) => [blocTexte(b), ""]),
    bouton ? `${bouton.libelle} : ${bouton.lien}` : "",
    bouton ? "" : null,
    ...blocsApres.flatMap((b) => [blocTexte(b), ""]),
    signature.join("\n"),
    conseiller ? `\n${conseillerTexte(conseiller)}` : "",
    "",
    "--",
    PIED_EMAIL,
    raison,
    ...mentions,
  ].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";

  return { sujet, html, texte, version: VERSION_MODELE_EMAIL };
}
