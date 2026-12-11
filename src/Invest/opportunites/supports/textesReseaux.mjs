// src/Invest/opportunites/supports/textesReseaux.mjs — textes de publication
// déclinés par réseau (projet « Opportunités — réseaux sociaux », tâche 5) :
// LinkedIn, Facebook, Instagram, story, WhatsApp, e-mail.
//
// Module PUR : aucun accès Supabase, aucune horloge, pas d'IA. Il ne reçoit
// que l'objet de `construireDonneesPubliques` (données publiques figées de la
// version, blocs décochés déjà retirés : liste blanche, tâche 3l) et le réglage
// de hashtags (`hashtagsReseaux.mjs`). Donc jamais d'adresse, de vendeur,
// d'agence, de lien d'annonce ni de prix négocié. Façade : `textesReseaux.js`.
//
// Règles communes :
//  - mention prévisionnelle sur chaque texte, JAMAIS raccourcie : forme courte
//    (`MENTION_COURTE`, déjà utilisée par le texte WhatsApp) sur les réseaux,
//    forme complète (`MENTION_PREVISIONNELLE`) dans l'e-mail ;
//  - photo principale = visuel de projection → « Visuel de projection non
//    contractuel. » écrit dans le texte (même formulation que l'aperçu de lien,
//    tâche P2c), jamais raccourcie ;
//  - ville mise en forme par `majusculesCommune` (via `lieuPublic`) ;
//  - une valeur « à confirmer » n'est jamais présentée comme un chiffre ;
//  - hashtags : uniquement la liste réglée par l'administrateur (+ la ville si
//    l'option est active), jamais fabriqués à partir du titre ;
//  - Instagram et story : AUCUN lien (Instagram ne rend pas les liens d'une
//    légende cliquables) : « lien en bio » / « écrivez-nous en message privé » ;
//    les adresses web saisies dans un texte libre sont retirées ;
//  - longueur contrôlée : si le texte dépasse la cible du réseau, on retire ou
//    raccourcit les parties FACULTATIVES (avantages, accroche, chiffres,
//    stratégie, liens, hashtags, titre), jamais les mentions.
//
// WhatsApp : texte de la tâche 12 inchangé (`construireTextePublication`),
// seule la mention de projection y est ajoutée quand la photo principale est
// un rendu. LinkedIn reçoit désormais son propre texte (accroche dans les deux
// premières lignes, hashtags) ; le format « neutre » d'origine reste disponible
// pour les supports déjà enregistrés au registre.
//
// Tâche 7 réseaux : lien de la page publique par réseau. Quand la page publique
// est active, l'éditeur passe son lien simple (`lienPage`) ; LinkedIn, Facebook,
// WhatsApp et e-mail reçoivent alors « Voir l'opportunité : <lien>?c=<réseau> »
// (canalLien.mjs), pour savoir de quel réseau vient chaque demande. Ce lien
// n'est jamais retiré par le raccourcissement. Instagram et story : aucun lien,
// inchangés. Sans page active : textes identiques à ceux de la tâche 5.

import { coordonneesPropres, lienWhatsappPublic, telephoneLisible } from "./carteConseiller.mjs";
import { lieuPublic } from "./lieuPublic.mjs";
import { MENTION_COURTE, LONGUEUR_WHATSAPP_MAX, construireTextePublication } from "./textePublication.mjs";
import { MENTION_PROJECTION } from "../natureVisuel.mjs";
import { MENTION_PREVISIONNELLE } from "../../ficheClientInvestisseur.mjs";
import { hashtagsPour } from "./hashtagsReseaux.mjs";
import { lienParCanal, canalDuTexte } from "../canalLien.mjs";

/** Date du relevé des limites de longueur ci-dessous (pages d'aide des réseaux). */
export const RELEVE_LIMITES = "10/12/2026";

/**
 * Limites par réseau (relevé du 10/12/2026) :
 *  - `limite` : maximum accepté par le réseau (ou plafond raisonnable fixé ici) ;
 *  - `cible`  : longueur visée ; au-delà, les parties facultatives sont raccourcies.
 * LinkedIn : 3 000 caractères par publication ; seules ~210 premières
 *   caractères (2 à 3 lignes) s'affichent avant « … voir plus ».
 * Facebook : 63 206 caractères, mais un texte long est replié et peu lu
 *   (page et groupes) : cible 500 à la tâche 5, portée à 600 à la tâche 7
 *   (11/12/2026) pour faire place à la ligne « Voir l'opportunité : <lien> »
 *   sans perdre l'accroche ni les hashtags (vérifié sur la version 4 réelle de
 *   OPP-2026-0003). La limite réelle du réseau est inchangée.
 * Instagram : légende de 2 200 caractères, 30 hashtags au plus.
 * Story : texte court posé sur le visuel : 250 caractères au plus (choix Profero).
 * WhatsApp : pas de limite utile ; 1 500 caractères (limite conseillée de la tâche 12).
 * E-mail : pas de limite ; 4 000 caractères (raisonnable pour un premier contact).
 */
export const RESEAUX_TEXTE = Object.freeze([
  Object.freeze({ id: "linkedin", libelle: "LinkedIn", limite: 3000, cible: 1300, hashtags: true }),
  Object.freeze({ id: "facebook", libelle: "Facebook", limite: 63206, cible: 600, hashtags: true }),
  Object.freeze({ id: "instagram", libelle: "Instagram", limite: 2200, cible: 2200, hashtags: true }),
  Object.freeze({ id: "story", libelle: "Story", limite: 250, cible: 250, hashtags: false }),
  Object.freeze({ id: "whatsapp", libelle: "WhatsApp", limite: LONGUEUR_WHATSAPP_MAX, cible: LONGUEUR_WHATSAPP_MAX, hashtags: false }),
  Object.freeze({ id: "email", libelle: "E-mail", limite: 4000, cible: 2500, hashtags: false }),
]);
export const reseauTexte = (id) => RESEAUX_TEXTE.find((r) => r.id === id) || RESEAUX_TEXTE[0];
/** Caractères visibles avant « … voir plus » sur LinkedIn (deux premières lignes). */
export const LINKEDIN_ACCROCHE_MAX = 210;
export const INSTAGRAM_HASHTAGS_MAX = 30;
/** Mention de projection écrite (même formulation que l'aperçu de lien, tâche P2c). */
export const MENTION_PROJECTION_TEXTE = `${MENTION_PROJECTION.replace(/,/g, "")}.`;
export const PHRASE_ADRESSE = "L'adresse est communiquée aux investisseurs qualifiés, après engagement de confidentialité.";
export const APPEL_INSTAGRAM = "Lien en bio, ou écrivez-nous en message privé pour recevoir le dossier complet.";
export const APPEL_STORY = "Dossier complet en message privé.";
/** Ligne du lien de la page publique (tâche 7 réseaux). */
export const ligneLienPage = (lien) => (lien ? `Voir l'opportunité : ${lien}` : "");

const txt = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const coupe = (t, max) => {
  if (max <= 0) return "";
  if (t.length <= max) return t;
  const c = t.slice(0, Math.max(1, max - 1));
  const i = c.lastIndexOf(" ");
  return `${(i > max * 0.6 ? c.slice(0, i) : c).replace(/[ ,;:.·—-]+$/, "")}…`;
};
const RE_LIEN = /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:fr|com|net|org|io|eu|me|app|link|ly)\b(?:\/\S*)?/gi;
/** Texte saisi : sans mise en forme WhatsApp, sans emoji, sans hashtag saisi à la main, sans lien si `sansLien`. */
const propre = (t, max, { sansLien = false } = {}) => {
  let s = txt(t).replace(/[*_~`]/g, "").replace(/\p{Extended_Pictographic}️?/gu, "").replace(/#(?=[\p{L}\p{N}])/gu, "");
  if (sansLien) s = s.replace(RE_LIEN, "").replace(/\s+/g, " ").trim();
  return coupe(s, max);
};
const chiffreOk = (i) => i && txt(i.texte) && !/à confirmer/i.test(i.texte) && !/à confirmer/i.test(i.nature || "") && /\d/.test(i.texte);

/** La photo principale publiée est-elle un visuel de projection ? */
export const principaleEstProjection = (pub) => {
  const photos = Array.isArray(pub?.photos) ? pub.photos : [];
  const p = photos.find((x) => x && x.principale === true) || photos[0] || null;
  return !!p && p.projection === true;
};

/** Éléments publics communs, déjà nettoyés (aucun texte n'est inventé). */
function elements(pub, { sansLien = false } = {}) {
  const p = pub || {};
  const c = p.coordonnees || {};
  const carte = c.source === "conseiller" ? coordonneesPropres(c) : null;
  const wa = carte ? lienWhatsappPublic(carte.whatsapp) : "";
  return {
    titre: propre(p.titre, 100, { sansLien }) || "Opportunité d'investissement",
    accroche: propre(p.accroche, 200, { sansLien }),
    lieu: p.localisation === null ? "" : coupe(lieuPublic(txt(p.ville), txt(p.secteur)), 80),
    strategie: coupe(txt(p.strategie), 60),
    chiffres: (p.indicateurs || []).filter(chiffreOk).map((i) => `${propre(i.libelle, 60)} : ${coupe(txt(i.texte), 40)}${i.nature ? ` (${coupe(txt(i.nature), 30)})` : ""}`),
    avantages: (p.points_forts || []).map((a) => propre(a, 120, { sansLien })).filter(Boolean),
    conseiller: !!carte,
    nom: coupe(txt(c.nom), 60),
    telephone: coupe(telephoneLisible(txt(c.telephone)), 25),
    email: coupe(txt(c.email), 80),
    liens: carte ? [wa ? `WhatsApp : ${wa}` : "", carte.lien_rdv ? `Prendre rendez-vous : ${coupe(txt(carte.lien_rdv), 200)}` : ""].filter(Boolean) : [],
    reference: coupe(txt(p.reference), 40),
    projection: principaleEstProjection(p),
  };
}

/** Niveaux de raccourcissement, du plus complet au plus court (parties facultatives seulement). */
const NIVEAUX = [
  {},
  { avantages: 2 }, { avantages: 1 }, { accroche: 120 }, { chiffres: 4 }, { avantages: 0 }, { chiffres: 3 },
  { strategie: false }, { accroche: 60 }, { chiffres: 2 }, { liens: false }, { email: false }, { chiffres: 1 },
  { accroche: 0 }, { chiffres: 0 }, { hashtags: 3 }, { hashtags: 1 }, { hashtags: 0 }, { titre: 60 }, { titre: 40 },
  { lieu: false }, { titre: 25 },
];
/**
 * Facebook (cible 600) — ordre de retrait demandé le 10/12/2026 : l'accroche
 * (sous-titre saisi par le conseiller) est l'argument principal et part en
 * DERNIER, juste avant le titre : points forts, chiffres un par un (jusqu'à 0),
 * stratégie, liens, hashtags, puis l'accroche, puis le titre.
 */
const NIVEAUX_FACEBOOK = [
  {},
  { avantages: 1 }, { avantages: 0 }, { chiffres: 2 }, { chiffres: 1 }, { chiffres: 0 }, { strategie: false }, { liens: false },
  { hashtags: 2 }, { hashtags: 1 }, { hashtags: 0 }, { accroche: 120 }, { accroche: 60 }, { accroche: 0 },
  { titre: 60 }, { titre: 40 }, { lieu: false }, { titre: 25 },
];

const contactLigne = (e, o, { email = true } = {}) => {
  const parties = [e.nom, e.telephone, email && o.email !== false ? e.email : ""].filter(Boolean).join(" · ");
  return parties ? `${e.conseiller ? "Votre conseiller" : "Contact"} : ${parties}.` : "Contactez Profero Invest.";
};
const liste = (titre, items) => (items.length ? `${titre}\n${items.map((x) => `- ${x}`).join("\n")}` : "");
const joindre = (blocs) => blocs.filter(Boolean).join("\n\n");

// ─── Composition par réseau (o = options de raccourcissement) ────────────────
const COMPOSER = {
  linkedin(e, o, tags) {
    // Deux premières lignes (avant « voir plus ») : titre · lieu, puis l'accroche, ≤ 210 caractères.
    const l1 = [coupe(e.titre, o.titre ?? 100), o.lieu === false ? "" : e.lieu].filter(Boolean).join(" · ");
    const place = Math.max(0, LINKEDIN_ACCROCHE_MAX - l1.length - 1);
    const accroche = coupe(e.accroche, Math.min(o.accroche ?? 200, place));
    return joindre([
      o.filigrane ? `[${o.filigrane}]` : "",
      l1 + (accroche ? `\n${accroche}` : ""),
      e.projection ? MENTION_PROJECTION_TEXTE : "",
      o.strategie === false || !e.strategie ? "" : `Stratégie : ${e.strategie}`,
      liste("Chiffres clés", e.chiffres.slice(0, o.chiffres ?? 6)),
      liste("Pourquoi cette opportunité", e.avantages.slice(0, o.avantages ?? 3)),
      ["Recevoir le dossier complet", ligneLienPage(e.lienPage), contactLigne(e, o), ...(o.liens === false ? [] : e.liens), PHRASE_ADRESSE].filter(Boolean).join("\n"),
      `${e.reference ? `Réf. ${e.reference}\n` : ""}${MENTION_COURTE}`,
      tags.slice(0, o.hashtags ?? tags.length).join(" "),
    ]);
  },
  facebook(e, o, tags) {
    const chiffres = e.chiffres.slice(0, Math.min(3, o.chiffres ?? 3));
    return joindre([
      o.filigrane ? `[${o.filigrane}]` : "",
      [coupe(e.titre, o.titre ?? 100), o.lieu === false ? "" : e.lieu].filter(Boolean).join(" — ") + (e.accroche && (o.accroche ?? 200) > 0 ? `\n${coupe(e.accroche, o.accroche ?? 200)}` : ""),
      e.projection ? MENTION_PROJECTION_TEXTE : "",
      chiffres.length ? chiffres.join("\n") : "",
      e.avantages.length && (o.avantages ?? 2) > 0 ? e.avantages.slice(0, Math.min(2, o.avantages ?? 2)).map((a) => `✓ ${a}`).join("\n") : "",
      ["Dossier complet sur demande, en message privé.", ligneLienPage(e.lienPage), contactLigne(e, o, { email: false }), ...(o.liens === false ? [] : e.liens), PHRASE_ADRESSE].filter(Boolean).join("\n"),
      `${e.reference ? `Réf. ${e.reference} · ` : ""}${MENTION_COURTE}`,
      tags.slice(0, o.hashtags ?? tags.length).join(" "),
    ]);
  },
  instagram(e, o, tags) {
    return joindre([
      o.filigrane ? `[${o.filigrane}]` : "",
      coupe(e.titre, o.titre ?? 100) + (o.lieu === false || !e.lieu ? "" : `\n📍 ${e.lieu}`) + (e.accroche && (o.accroche ?? 200) > 0 ? `\n${coupe(e.accroche, o.accroche ?? 200)}` : ""),
      e.projection ? MENTION_PROJECTION_TEXTE : "",
      o.strategie === false || !e.strategie ? "" : `Stratégie : ${e.strategie}`,
      liste("📈 Chiffres clés", e.chiffres.slice(0, o.chiffres ?? 6)),
      liste("Pourquoi cette opportunité", e.avantages.slice(0, o.avantages ?? 3)),
      // Aucun lien : ni WhatsApp, ni rendez-vous, ni e-mail (rien n'est cliquable dans une légende).
      [`📞 ${APPEL_INSTAGRAM}`, contactLigne(e, o, { email: false }), PHRASE_ADRESSE].join("\n"),
      `${e.reference ? `Réf. ${e.reference}\n` : ""}${MENTION_COURTE}`,
      tags.slice(0, o.hashtags ?? tags.length).join(" "),
    ]);
  },
  story(e, o) {
    // Une phrase courte + un appel ; les mentions sont comptées d'abord, la phrase prend la place restante.
    const avant = o.filigrane ? [`[${o.filigrane}]`] : [];
    const apres = [APPEL_STORY, e.projection ? MENTION_PROJECTION_TEXTE : "", MENTION_COURTE].filter(Boolean);
    const lieu = o.lieu === false ? "" : e.lieu;
    const place = reseauTexte("story").limite - [...avant, ...apres].join("\n").length - 2; // saut de ligne + point final
    const phrase = coupe(`${coupe(e.titre, o.titre ?? 100)}${lieu ? ` · ${lieu}` : ""}`, place);
    return [...avant, phrase ? (phrase.endsWith("…") ? phrase : `${phrase}.`) : "", ...apres].filter(Boolean).join("\n");
  },
  email(e, o) {
    const objet = [coupe(e.titre, o.titre ?? 100), o.lieu === false ? "" : e.lieu].filter(Boolean).join(" — ");
    return joindre([
      `Objet : Opportunité d'investissement — ${objet}`,
      o.filigrane ? `[${o.filigrane}]` : "",
      `Bonjour,\n\nNous vous présentons une opportunité d'investissement : ${coupe(e.titre, o.titre ?? 100)}${o.lieu === false || !e.lieu ? "" : `, à ${e.lieu}`}.${e.accroche && (o.accroche ?? 200) > 0 ? `\n${coupe(e.accroche, o.accroche ?? 200)}` : ""}`,
      e.projection ? MENTION_PROJECTION_TEXTE : "",
      o.strategie === false || !e.strategie ? "" : `Stratégie : ${e.strategie}`,
      liste("Chiffres clés", e.chiffres.slice(0, o.chiffres ?? 6)),
      liste("Pourquoi cette opportunité", e.avantages.slice(0, o.avantages ?? 3)),
      ["Pour recevoir le dossier complet, répondez simplement à ce message.", ligneLienPage(e.lienPage), contactLigne(e, o), ...(o.liens === false ? [] : e.liens), PHRASE_ADRESSE].filter(Boolean).join("\n"),
      `Bien cordialement,\n${e.nom || "Profero Invest"}`,
      `${e.reference ? `Réf. ${e.reference}\n` : ""}${MENTION_PREVISIONNELLE}`,
    ]);
  },
};

/**
 * Texte WhatsApp : celui de la tâche 12 (`construireTextePublication`), plus la
 * mention de projection si la photo principale est un rendu. Hashtags saisis à
 * la main dans un texte libre retirés (« #Titre » → « Titre »). Au-delà de la
 * limite (données très longues seulement), les parties facultatives des données
 * passées au texte d'origine sont raccourcies, jamais les mentions.
 */
const sansDiese = (t) => (typeof t === "string" ? t.replace(/#(?=[\p{L}\p{N}])/gu, "") : t);
const NIVEAUX_WHATSAPP = [
  {}, { avantages: 2 }, { avantages: 1 }, { accroche: 120 }, { chiffres: 4 }, { avantages: 0 }, { chiffres: 2 },
  { liens: false }, { accroche: 60 }, { chiffres: 0 }, { accroche: 0 }, { strategie: false }, { titre: 60 },
];
function texteWhatsapp(pub, { filigrane, reference, lien = "" }) {
  const p = pub || {};
  const base = { ...p, titre: sansDiese(p.titre), accroche: sansDiese(p.accroche), points_forts: Array.isArray(p.points_forts) ? p.points_forts.map(sansDiese) : p.points_forts };
  const limite = LONGUEUR_WHATSAPP_MAX - 1;
  const rendre = (o) => {
    const c = base.coordonnees && typeof base.coordonnees === "object" ? base.coordonnees : {};
    const donnees = o.reduit ? {
      ...base,
      titre: coupe(txt(base.titre), o.titre ?? 100),
      accroche: coupe(txt(base.accroche), o.accroche ?? 200),
      strategie: o.strategie === false ? "" : coupe(txt(base.strategie), 60),
      secteur: coupe(txt(base.secteur), 60),
      indicateurs: (base.indicateurs || []).slice(0, o.chiffres ?? 6).map((i) => (i ? { ...i, libelle: coupe(txt(i.libelle), 60), texte: coupe(txt(i.texte), 40), nature: i.nature ? coupe(txt(i.nature), 30) : i.nature } : i)),
      points_forts: (base.points_forts || []).slice(0, o.avantages ?? 3),
      coordonnees: { ...c, nom: coupe(txt(c.nom), 60), email: coupe(txt(c.email), 80), ...(o.liens === false ? { whatsapp: "", lien_rdv: "" } : { lien_rdv: txt(c.lien_rdv).length > 200 ? "" : c.lien_rdv }) },
    } : base;
    const t = construireTextePublication(donnees, { format: "whatsapp", filigrane, reference });
    if (!principaleEstProjection(base) && !lien) return t;
    const blocs = t.split("\n\n");
    // Lien de la page (tâche 7 réseaux) : juste avant le dernier bloc (référence et mention).
    if (lien) blocs.splice(blocs.length - 1, 0, ligneLienPage(lien));
    // Juste après le bloc titre / accroche (premier bloc, ou deuxième si filigrane).
    if (principaleEstProjection(base)) blocs.splice(filigrane ? 2 : 1, 0, `_${MENTION_PROJECTION_TEXTE}_`);
    return blocs.join("\n\n");
  };
  let o = {};
  let texte = rendre(o);
  for (const niveau of NIVEAUX_WHATSAPP) {
    if (texte.length <= limite) break;
    o = { ...o, ...niveau, reduit: true };
    texte = rendre(o);
  }
  return { texte, raccourci: !!o.reduit };
}

/**
 * Texte d'un réseau. Renvoie { id, libelle, texte, longueur, limite, cible,
 * trop_long, au_dela_cible, raccourci, hashtags }.
 * @param {object} pub     données publiques de la version
 * @param {string} reseau  linkedin | facebook | instagram | story | whatsapp | email
 * @param {object} [o]
 * @param {string} [o.reference]  référence de l'opportunité
 * @param {string} [o.filigrane]  texte posé en tête si le support n'est pas diffusable
 * @param {object} [o.hashtags]   réglage de hashtags (défaut si absent)
 * @param {string} [o.lienPage]   lien simple de la page publique active (tâche 7) ; vide = aucun lien
 */
export function construireTexteReseau(pub, reseau, { reference = "", filigrane = null, hashtags = null, lienPage = "" } = {}) {
  const r = reseauTexte(reseau);
  const canal = canalDuTexte(r.id);
  const lien = canal ? lienParCanal(lienPage, canal) : ""; // Instagram, story : jamais de lien
  const ref = txt(reference) || txt(pub?.reference);
  let texte;
  let raccourci = false;
  let tags = [];
  if (r.id === "whatsapp") {
    ({ texte, raccourci } = texteWhatsapp(pub, { filigrane, reference: ref, lien }));
  } else {
    const e = { ...elements({ ...(pub || {}), reference: ref }, { sansLien: r.id === "instagram" || r.id === "story" }), lienPage: lien };
    tags = r.hashtags ? hashtagsPour(hashtags, r.id, pub).slice(0, r.id === "instagram" ? INSTAGRAM_HASHTAGS_MAX : undefined) : [];
    let o = { filigrane };
    texte = COMPOSER[r.id](e, o, tags);
    for (const niveau of (r.id === "facebook" ? NIVEAUX_FACEBOOK : NIVEAUX).slice(1)) {
      if (texte.length <= Math.min(r.cible, r.limite)) break;
      o = { ...o, ...niveau };
      texte = COMPOSER[r.id](e, o, tags);
      raccourci = true;
    }
    if (o.hashtags !== undefined) tags = tags.slice(0, o.hashtags);
  }
  return {
    id: r.id, libelle: r.libelle, texte, longueur: texte.length, limite: r.limite, cible: r.cible,
    trop_long: texte.length > r.limite || (r.id === "whatsapp" && texte.length >= LONGUEUR_WHATSAPP_MAX),
    au_dela_cible: texte.length > r.cible, raccourci, hashtags: tags,
  };
}

/** Tous les réseaux d'un coup, dans l'ordre de `RESEAUX_TEXTE`. */
export function construireTextesReseaux(pub, opts = {}) {
  return RESEAUX_TEXTE.map((r) => construireTexteReseau(pub, r.id, opts));
}
