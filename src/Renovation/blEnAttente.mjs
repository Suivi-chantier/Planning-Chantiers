// blEnAttente — « BL en attente de facture » (cahier du 28/11/2026, §4 P3,
// projet docs/projets/rapprochement-factures.md, tâche 15).
//
// Liste, par fournisseur, les documents d'achat (BL, tickets) encore « en
// attente de facture », avec leur ancienneté (date du document → aujourd'hui),
// leur montant et leur(s) chantier(s). Au-delà de 45 jours : à réclamer au
// fournisseur ou à annuler.
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour arrive en
// paramètre), aucun effet de bord. Façade front : blEnAttente.js. Lectures :
// blEnAttenteDonnees.js. Vérifié par scripts/verif-bl-en-attente.mjs.
//
// Règles (aucune n'est réécrite ici, MÊME CHIFFRE = MÊME SERVICE) :
//  - document retenu = celui que le rapprochement des factures peut encore
//    rattacher : statut_facturation « en_attente_facture », pas de facture_id,
//    pas remplacé (remplace_par_id), pas déjà lié à un BL d'une facture
//    (facture_bl.commande_id, même règle que « Rattacher un BL saisi après la
//    facture ») ;
//  - un bon de commande / accusé de réception est un ENGAGEMENT, pas un BL en
//    attente : critère unique estEngagement (rapprochementFactures.mjs) ;
//  - montant = montant HT saisi de l'en-tête, sinon somme des lignes : même
//    règle que « Achats par mois » (achatsParMois.mjs, colonne « saisi ») et
//    l'Encours fournisseurs. Ni l'un ni l'autre → « montant inconnu », jamais 0 ;
//  - ancienneté = jours entre date_doc et aujourd'hui. Date absente ou
//    illisible → « date inconnue » (jamais « 0 jour ») ; ces documents ne sont
//    ni « récents » ni « à réclamer » : ils sont comptés à part ;
//  - chantier(s) = chantiers des lignes (commande_lignes.chantier_id) ; aucune
//    ligne avec chantier → « chantier non renseigné ».
// Les anciennes saisies reprises de l'ancien outil (source « migration »,
// souvent sans n° ni date) sont gardées : elles attendent aussi une facture,
// et le cahier les cite. Elles sont signalées comme telles.

import { estEngagement } from "./rapprochementFactures.mjs";
import { LIBELLES_TYPE_DOCUMENT } from "./documentAchatScanne.mjs";

/** Au-delà de ce nombre de jours, un BL est à réclamer au fournisseur ou à annuler (cahier §4 P3). */
export const SEUIL_RECLAMATION_JOURS = 45;

export const FOURNISSEUR_NON_RENSEIGNE = "Fournisseur non renseigné";
export const CHANTIER_NON_RENSEIGNE = "Chantier non renseigné";
export const CHANTIER_INCONNU = "Chantier introuvable";

/** États d'ancienneté d'un document. */
export const ETATS = Object.freeze({
  RECENT: "recent",             // ≤ seuil
  A_RECLAMER: "a_reclamer",     // > seuil
  DATE_INCONNUE: "date_inconnue",
  DATE_FUTURE: "date_future",   // date du document après aujourd'hui (saisie à vérifier)
});

const cts = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100));
const normNom = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

// « AAAA-MM-JJ » → jour (UTC) en ms, sinon null.
function jourMs(iso) {
  const s = String(iso ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(s + "T00:00:00Z");
  return Number.isFinite(t) ? t : null;
}

/**
 * Ancienneté en jours entiers entre la date du document et aujourd'hui.
 * @returns {number|null} null si l'une des deux dates manque ou est illisible.
 */
export function ancienneteJours(dateDoc, aujourdhui) {
  const d = jourMs(dateDoc), a = jourMs(aujourdhui);
  if (d == null || a == null) return null;
  return Math.round((a - d) / 86400000);
}

/** État d'ancienneté (voir ETATS). */
export function etatAnciennete(jours, seuil = SEUIL_RECLAMATION_JOURS) {
  if (jours == null) return ETATS.DATE_INCONNUE;
  if (jours < 0) return ETATS.DATE_FUTURE;
  return jours > seuil ? ETATS.A_RECLAMER : ETATS.RECENT;
}

/** Texte de l'ancienneté : « 52 jours », « aujourd'hui », « date inconnue »… */
export function texteAnciennete(jours) {
  if (jours == null) return "date inconnue";
  if (jours < 0) return "date postérieure à aujourd'hui";
  if (jours === 0) return "aujourd'hui";
  return `${jours} jour${jours > 1 ? "s" : ""}`;
}

/**
 * Le document attend-il encore sa facture (et le rapprochement peut-il encore
 * le rattacher) ?
 * @param {object} doc ligne de commandes
 * @param {Set<string>} [idsLies] commandes déjà liées à un BL d'une facture (facture_bl.commande_id)
 */
export function estBlEnAttente(doc, idsLies = new Set()) {
  if (!doc || estEngagement(doc)) return false;
  return (doc.statut_facturation ?? "") === "en_attente_facture"
    && !doc.facture_id && !doc.remplace_par_id && !idsLies.has(doc.id);
}

/**
 * Montant retenu (centimes) : montant HT de l'en-tête, sinon somme des lignes
 * (même règle que « Achats par mois » / Encours). null = montant inconnu.
 */
export function montantDocumentCts(doc, lignes = doc?.lignes || []) {
  const entete = cts(doc?.montant_ht);
  if (entete != null) return entete;
  const valeurs = (lignes || []).map((l) => cts(l.prix_total)).filter((v) => v != null);
  return valeurs.length ? valeurs.reduce((s, v) => s + v, 0) : null;
}

/**
 * Liste « BL en attente de facture », regroupée par fournisseur.
 * @param {{
 *   commandes?: object[],   // lignes de commandes, avec `lignes` (commande_lignes : chantier_id, prix_total) ou passées dans `lignes`
 *   lignes?: object[],      // commande_lignes à plat (commande_id, chantier_id, prix_total), facultatif
 *   facturesBl?: object[],  // facture_bl (commande_id)
 *   fournisseurs?: object[],// { id, nom }
 *   chantiers?: object[],   // { id, nom }
 *   aujourdhui: string,     // « AAAA-MM-JJ » (obligatoire : pas d'horloge ici)
 *   seuilJours?: number,
 * }} p
 * @returns {{ fournisseurs: Array, total: object }}
 */
export function blEnAttenteParFournisseur({
  commandes = [], lignes = null, facturesBl = [], fournisseurs = [], chantiers = [], aujourdhui, seuilJours = SEUIL_RECLAMATION_JOURS,
} = {}) {
  const idsLies = new Set((facturesBl || []).map((b) => b?.commande_id).filter(Boolean));
  const fournById = new Map((fournisseurs || []).map((f) => [f.id, f]));
  const chantierById = new Map((chantiers || []).map((c) => [c.id, c]));
  const lignesParCmd = new Map();
  for (const l of lignes || []) {
    if (!lignesParCmd.has(l.commande_id)) lignesParCmd.set(l.commande_id, []);
    lignesParCmd.get(l.commande_id).push(l);
  }

  const groupes = new Map();
  for (const c of commandes || []) {
    if (!estBlEnAttente(c, idsLies)) continue;
    const ls = lignesParCmd.get(c.id) || c.lignes || [];
    const montant = montantDocumentCts(c, ls);
    const jours = ancienneteJours(c.date_doc, aujourdhui);
    const etat = etatAnciennete(jours, seuilJours);

    const idsCh = [...new Set(ls.map((l) => l.chantier_id).filter(Boolean))];
    const nomsCh = idsCh.map((id) => chantierById.get(id)?.nom || CHANTIER_INCONNU);
    const chantiersDoc = nomsCh.length ? [...new Set(nomsCh)].sort((a, b) => a.localeCompare(b, "fr")) : [CHANTIER_NON_RENSEIGNE];

    const fourn = fournById.get(c.fournisseur_id);
    const nomF = fourn?.nom || String(c.fournisseur_nom || "").trim() || FOURNISSEUR_NON_RENSEIGNE;
    const cle = fourn ? `id:${fourn.id}` : `nom:${normNom(nomF)}`;
    if (!groupes.has(cle)) groupes.set(cle, { cle, fournisseurId: fourn?.id || c.fournisseur_id || null, nom: nomF, docs: [] });
    groupes.get(cle).docs.push({
      id: c.id,
      type: c.doc_type || "bl",
      libelleType: LIBELLES_TYPE_DOCUMENT[c.doc_type] || LIBELLES_TYPE_DOCUMENT.bl,
      numero: String(c.doc_numero || "").trim() || null,
      date: jourMs(c.date_doc) != null ? String(c.date_doc).slice(0, 10) : null,
      jours, etat, texteAnciennete: texteAnciennete(jours),
      montantCts: montant, montant: montant == null ? null : montant / 100,
      chantiers: chantiersDoc,
      ancienneSaisie: c.source === "migration",
    });
  }

  const resume = (docs) => {
    const avecMontant = docs.filter((d) => d.montantCts != null);
    const aReclamer = docs.filter((d) => d.etat === ETATS.A_RECLAMER);
    const somme = (l) => l.reduce((s, d) => s + (d.montantCts || 0), 0) / 100;
    return {
      nb: docs.length,
      total: somme(avecMontant),
      nbMontantInconnu: docs.length - avecMontant.length,
      nbAReclamer: aReclamer.length,
      totalAReclamer: somme(aReclamer),
      nbDateInconnue: docs.filter((d) => d.etat === ETATS.DATE_INCONNUE).length,
      nbDateFuture: docs.filter((d) => d.etat === ETATS.DATE_FUTURE).length,
      nbAnciennesSaisies: docs.filter((d) => d.ancienneSaisie).length,
      plusAncienJours: docs.reduce((m, d) => (d.jours != null && d.jours >= 0 && (m == null || d.jours > m) ? d.jours : m), null),
    };
  };

  // Documents : plus anciens d'abord ; date inconnue à la fin (jamais mêlés aux récents).
  const ordreDoc = (a, b) => {
    if ((a.jours == null) !== (b.jours == null)) return a.jours == null ? 1 : -1;
    if (a.jours != null && b.jours !== a.jours) return b.jours - a.jours;
    return String(a.numero || "").localeCompare(String(b.numero || ""), "fr");
  };
  const liste = [...groupes.values()].map((g) => {
    const docs = g.docs.sort(ordreDoc);
    return { ...g, docs, ...resume(docs) };
  });
  // Fournisseurs : le plus de documents à réclamer d'abord, puis le plus gros montant.
  liste.sort((a, b) => b.nbAReclamer - a.nbAReclamer || b.total - a.total || a.nom.localeCompare(b.nom, "fr"));

  const tous = liste.flatMap((g) => g.docs);
  return { fournisseurs: liste, total: resume(tous), seuilJours };
}
