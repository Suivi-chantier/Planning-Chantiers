// Factures « à l'unité » d'un fournisseur récapitulatif (cahier §6 cas 2,
// tâche 14). Exemple : Rexel facture d'habitude une fois par mois (facture
// récapitulative) mais émet aussi, le lendemain d'un achat payé comptant, une
// facture pour CE seul achat (série 4900681xx, « Paiement au comptant. Tient
// lieu de bon de livraison »). Une telle facture se rapproche comme chez un
// fournisseur « par livraison » : 1 facture = 1 BL, et les autres achats du
// mois NE sont PAS « absents de la facture » (ils attendent la mensuelle).
//
// Module pur : aucun accès Supabase, aucune horloge. La règle vient du
// fournisseur, en paramètre : fournisseurs.regles_numero.factures_unitaires =
//   { numero: "<expression régulière du n° de facture>",
//     comptant: true  // « Paiement au comptant » + un seul BL suffit aussi }
// Sans cette règle, rien ne change : type de facturation du fournisseur.

// Règle lue dans regles_numero ; null si absente ou illisible (jamais d'erreur).
export function regleFacturesUnitaires(regles = {}) {
  const r = regles?.factures_unitaires;
  if (!r || typeof r !== "object") return null;
  let motif = null;
  if (typeof r.numero === "string" && r.numero.trim()) {
    try { motif = new RegExp(r.numero.trim()); } catch { motif = null; }
  }
  const comptant = r.comptant === true;
  if (!motif && !comptant) return null;
  return { motif, comptant };
}

const numeroPropre = v => String(v ?? "").replace(/\s+/g, "").trim();

/**
 * La facture est-elle une facture à l'unité (1 facture = 1 BL) ?
 * @param facture { numero, mode_reglement, tient_lieu_de_bl, bls, facture_unitaire }
 *   - facture_unitaire : marque enregistrée avec la facture (factures.extraction) ;
 *   - mode_reglement / tient_lieu_de_bl / bls : lecture de la facture.
 * @param regles fournisseurs.regles_numero
 * @returns { unitaire: boolean, raison: "numero" | "comptant" | "marque" | null }
 */
export function estFactureUnitaire(facture = {}, regles = {}) {
  const regle = regleFacturesUnitaires(regles);
  if (!regle) return { unitaire: false, raison: null };
  if (facture?.facture_unitaire === true) return { unitaire: true, raison: "marque" };
  const numero = numeroPropre(facture?.numero);
  if (regle.motif && numero && regle.motif.test(numero)) return { unitaire: true, raison: "numero" };
  const nbBls = Array.isArray(facture?.bls) ? facture.bls.length : null;
  const comptant = facture?.tient_lieu_de_bl === true || String(facture?.mode_reglement || "").toLowerCase() === "comptant";
  if (regle.comptant && comptant && nbBls === 1) return { unitaire: true, raison: "comptant" };
  return { unitaire: false, raison: null };
}

// Type de facturation à appliquer à CETTE facture : celui du fournisseur, sauf
// facture à l'unité d'un fournisseur récapitulatif → « par_livraison ».
export function typeFacturationFacture(fournisseur, facture = {}) {
  const type = fournisseur?.type_facturation || null;
  if (type !== "recapitulative") return type;
  return estFactureUnitaire(facture, fournisseur?.regles_numero || {}).unitaire ? "par_livraison" : type;
}

// Libellé affiché sur l'écran de rapprochement (null si facture ordinaire).
export function libelleFactureUnitaire(raison) {
  if (!raison) return null;
  const pourquoi = raison === "numero" ? "reconnue à son n° de facture"
    : raison === "comptant" ? "« Paiement au comptant », un seul BL"
    : "marquée comme telle à l'enregistrement";
  return `Facture comptant à l'unité (${pourquoi}) : 1 facture = 1 BL. Les autres achats du mois attendent la facture mensuelle.`;
}
