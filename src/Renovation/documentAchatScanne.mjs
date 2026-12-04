// documentAchatScanne — quel document vient-on de scanner dans « Saisie commande » ?
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. La
// lecture de l'IA (analyse-commande) et les noms des fichiers arrivent en
// paramètre.
//
// Deux pièges vus au test du 28/11/2026 (cahier §6 cas 1, §4 P3) :
//  1. Un ACCUSÉ DE RÉCEPTION de commande (Rexel : « ACCUSE DE RECEPTION
//     N° 000925398 », PDF « EMP_000925398_4900.PDF ») était saisi comme un BL,
//     son n° de commande rangé dans le n° de BL. Ce n'est pas une livraison :
//     c'est un engagement. Il est rangé comme commande « BL à venir », son n°
//     va dans numero_commande_fournisseur, le n° de BL reste vide.
//     Décision de François (28/11/2026) : un accusé n'entre JAMAIS dans le coût
//     chantier ; seuls ses BL et la facture y entrent.
//  2. Une FACTURE scannée ici à la place du BL (ex. Partedis « 9302110 /
//     571678 ») → alerte, sans bloquer.

import { estNumeroCommande } from "./rapprochementFactures.mjs";

export const ACCUSE_RECEPTION = "accuse_reception";
export const TYPES_DOCUMENT_ACHAT = Object.freeze(["bl", "ticket", "bon_commande", ACCUSE_RECEPTION]);
export const LIBELLES_TYPE_DOCUMENT = Object.freeze({
  bl: "Bon de livraison",
  ticket: "Ticket",
  bon_commande: "Bon de commande",
  [ACCUSE_RECEPTION]: "Accusé de réception",
});

/** Statut affiché d'un accusé de réception : la livraison n'est pas encore là. */
export const LIBELLE_BL_A_VENIR = "BL à venir";

export const estAccuseReception = (c) => c?.doc_type === ACCUSE_RECEPTION;

/**
 * Un document compte-t-il comme un achat (achats par mois, encours fournisseurs,
 * candidats au rapprochement) ? Un accusé de réception, non : ce n'est ni une
 * livraison ni une dette, seulement l'annonce d'une commande.
 */
export const compteCommeAchat = (c) => !estAccuseReception(c);

const RE_TEXTE_ACCUSE = /accus[ée]\s*(?:de\s*)?r[ée]ception|accusons\s+r[ée]ception/i;
// « EMP_000925398_4900.PDF » : n° de commande + agence. « EMPORTE_… » (bon
// d'emporte Partedis = un vrai BL) ne correspond pas : il faut « EMP_ ».
const RE_FICHIER_ACCUSE = /(?:^|[\\/])EMP_(\d{6,})(?:_(\d{4}))?(?=[._]|$)/i;
// Partedis : « Facture 9302110 / 571678 » (571678 = notre n° client).
const RE_FACTURE_PARTEDIS = /^9[23]\d{5}\s*\/\s*571678$/;

/** N° de commande et agence lus dans le nom d'un fichier d'accusé Rexel. */
export function lireFichierAccuse(nomsFichiers = []) {
  for (const nom of nomsFichiers || []) {
    const m = RE_FICHIER_ACCUSE.exec(String(nom || ""));
    if (m) return { numero: m[1], agence: m[2] || null };
  }
  return null;
}

const propre = (v) => (v == null ? "" : String(v).trim());

/**
 * N° de commande de l'accusé : celui lu par l'IA (commande_numero, sinon le n°
 * du document), sinon celui du nom de fichier. L'agence du fichier est ajoutée
 * à un n° Rexel nu de 9 chiffres (« 000925398 » + 4900 → « 4900-000925398 »),
 * forme que le rapprochement sait comparer à « Notre Réf » de la facture.
 */
export function numeroCommandeAccuse(lecture = {}, fichier = null) {
  const candidats = [lecture.commande_numero, lecture.doc_numero, fichier?.numero].map(propre);
  const brut = candidats.find((v) => v && estNumeroCommande(v));
  if (!brut) return null;
  const compact = brut.replace(/\s+/g, "");
  if (fichier?.agence && /^\d{9}$/.test(compact)) return `${fichier.agence}-${compact}`;
  return brut;
}

/**
 * Le document ressemble-t-il à une facture ?
 * @returns {{ oui: boolean, indice: string|null }}
 */
export function ressembleFacture(lecture = {}) {
  const type = propre(lecture.doc_type).toLowerCase();
  if (lecture.ressemble_facture === true || type === "facture") {
    return { oui: true, indice: propre(lecture.indice_type) || "l'en-tête lu est celui d'une facture" };
  }
  if (RE_FACTURE_PARTEDIS.test(propre(lecture.doc_numero))) {
    return { oui: true, indice: `n° ${propre(lecture.doc_numero)} : forme d'un n° de facture Partedis (93xxxxx / 571678)` };
  }
  return { oui: false, indice: null };
}

/**
 * Message de l'alerte « ressemble à une facture » pour un ADMINISTRATEUR : il
 * peut l'enregistrer comme facture depuis « Scanner un document » (projet
 * « Scanner un document », tâche 2). Les autres rôles gardent le message de
 * classerDocumentScanne (« une facture se traite dans Rapprochement factures »).
 */
export function messageFactureAdmin(alerte = {}) {
  return `Indice : ${propre(alerte.indice) || "l'en-tête lu est celui d'une facture"}. `
    + "Si c'est bien une facture, enregistre-la comme facture : elle arrivera « à rapprocher » dans "
    + "« Rapprochement factures ». Sinon, vérifie que tu as bien scanné le bon de livraison ou le ticket.";
}

/**
 * Classe un document scanné à partir de la lecture IA.
 * @param {{ lecture?: object, nomsFichiers?: string[] }} p
 * @returns {{
 *   doc_type: string, doc_numero: string, numero_en_attente: boolean,
 *   numero_commande_fournisseur: string, type_evenement: string|null,
 *   accuse: boolean, alertes: Array<{ code: string, titre: string, message: string }>
 * }}
 */
export function classerDocumentScanne({ lecture = {}, nomsFichiers = [] } = {}) {
  const l = lecture || {};
  const fichier = lireFichierAccuse(nomsFichiers);
  const typeLu = propre(l.doc_type).toLowerCase();
  const accuse = typeLu === ACCUSE_RECEPTION
    || RE_TEXTE_ACCUSE.test(propre(l.indice_type))
    || !!fichier;
  const alertes = [];

  if (accuse) {
    const numero = numeroCommandeAccuse(l, fichier);
    alertes.push({
      code: "accuse_reception",
      titre: "Accusé de réception de commande",
      message: "Ce n'est pas un bon de livraison : il est rangé comme commande « BL à venir »"
        + (numero ? `, n° de commande ${numero}` : "")
        + ". Il n'ajoute aucun coût au chantier : le coût arrivera avec le BL ou la facture.",
    });
    return {
      doc_type: ACCUSE_RECEPTION,
      doc_numero: "",
      numero_en_attente: true,
      numero_commande_fournisseur: numero || "",
      type_evenement: "commande",
      accuse: true,
      alertes,
    };
  }

  const facture = ressembleFacture(l);
  if (facture.oui) {
    alertes.push({
      code: "ressemble_facture",
      titre: "Ce document ressemble à une facture",
      indice: facture.indice,
      message: `Indice : ${facture.indice}. Une facture se traite dans « Rapprochement factures », pas ici. `
        + "Vérifie que tu as bien scanné le bon de livraison ou le ticket.",
    });
  }
  const commande = propre(l.commande_numero);
  return {
    doc_type: TYPES_DOCUMENT_ACHAT.includes(typeLu) ? typeLu : "bl",
    doc_numero: propre(l.doc_numero),
    numero_en_attente: false,
    numero_commande_fournisseur: commande && estNumeroCommande(commande) ? commande : "",
    type_evenement: null,
    accuse: false,
    alertes,
  };
}

// Clé simple d'un n° de commande pour repérer un doublon à la saisie :
// chiffres seuls, agence Rexel mise à part, zéros de tête ignorés.
// « 4900-000925398 », « 000925398 / 4900 », « 4900000925398 » → { n: "925398", agence: "4900" }.
function cleSimple(v) {
  const s = propre(v).replace(/\s+/g, "");
  let m = s.match(/^(\d{4})-?(\d{9})$/);
  if (m) return { n: m[2].replace(/^0+(?=\d)/, ""), agence: m[1] };
  m = s.match(/^(\d{1,9})\/(\d{4})$/);
  if (m) return { n: m[1].replace(/^0+(?=\d)/, ""), agence: m[2] };
  const chiffres = s.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return chiffres ? { n: chiffres, agence: null } : null;
}

/** Deux n° de commande désignent-ils la même commande ? (agence absente d'un côté = tolérée) */
export function memeNumeroCommande(a, b) {
  const x = cleSimple(a), y = cleSimple(b);
  if (!x || !y || x.n !== y.n) return false;
  return !x.agence || !y.agence || x.agence === y.agence;
}

/** Note enregistrée sur l'accusé : le chantier prévu, sans créer de coût. */
export function noteAccuse(nomChantier) {
  const ch = propre(nomChantier);
  return "Accusé de réception de commande"
    + (ch ? ` — chantier prévu : ${ch}` : "")
    + ". Aucun coût chantier : le coût arrivera avec le BL ou la facture.";
}
