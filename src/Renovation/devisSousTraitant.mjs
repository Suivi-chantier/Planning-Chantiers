// ─────────────────────────────────────────────────────────────────────────────
// devisSousTraitant — devis du sous-traitant déposé dans le bloc « Exécution »
// de la fiche chantier (décision de François : « Montant global »).
//
// Le devis (PDF ou photo) est rangé dans le bucket privé existant
// « chantier-documents » ; sa fiche (chemin, nom, date, total HT lu) est
// gardée dans le chantier lui-même, clé `devis_sous_traitant` (elle part dans
// la colonne jsonb `donnees` par chantiersTables.mjs : aucune migration).
//
// Le total HT lu par la lecture automatique (service analyse-facture) n'est
// qu'une PROPOSITION : rien n'est écrit dans montant_sous_traite_ht sans un
// clic « Confirmer ce montant ». Total absent, illisible, négatif, nul ou
// absurde → aucune proposition, et le message le dit (« total HT non lu,
// saisissez-le ») au lieu d'inventer un chiffre.
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du dépôt arrive
// en paramètre), aucun effet de bord. Façade front : devisSousTraitant.js.
// ─────────────────────────────────────────────────────────────────────────────

import { normaliserMontantSousTraite } from "./sousTraitance.mjs";

const txt = (v) => (v == null ? "" : String(v));
const texteOuNull = (v) => { const s = txt(v).trim(); return s || null; };

/** Clé du chantier qui porte la fiche du devis (rangée dans `donnees`). */
export const CLE_DEVIS_SOUS_TRAITANT = "devis_sous_traitant";

/** Plafond au-delà duquel un total lu est jugé absurde (10 millions € HT). */
export const MONTANT_DEVIS_MAX = 10_000_000;

/** Types de fichier acceptés au dépôt : PDF et photos. */
export const ACCEPT_DEVIS = "application/pdf,.pdf,image/*";

/** Types que la lecture automatique sait lire (mêmes que analyse-facture). */
export const TYPES_LISIBLES = Object.freeze(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"]);

export const MESSAGE_TOTAL_NON_LU = "Total HT non lu sur le devis : saisissez-le.";
export const MESSAGE_MONTANT_NEGATIF = "Le total lu est négatif : ce n'est pas un montant de contrat.";
export const MESSAGE_MONTANT_NUL = "Le total lu vaut 0 € : ce n'est pas un montant de contrat.";
export const MESSAGE_MONTANT_ABSURDE = "Le total lu dépasse 10 millions d'euros : lecture jugée invraisemblable.";
export const MESSAGE_TYPE_NON_LISIBLE = "Ce type de fichier ne peut pas être lu automatiquement (PDF ou photo JPEG/PNG attendus).";
export const MESSAGE_SAISIE_INVALIDE = "Montant illisible : saisissez un nombre positif (ex. 13 500 ou 655,20).";
export const MESSAGE_FICHIER_REFUSE = "Fichier refusé : déposez un PDF ou une photo du devis.";

/** Dossier du bucket chantier-documents où ranger le devis d'un chantier. */
export function dossierDevisSousTraitant(chantierId) {
  const id = txt(chantierId).trim().replace(/[^A-Za-z0-9_-]+/g, "_");
  return id ? `sous-traitance-devis/${id}` : null;
}

const estPdf = (f) => txt(f?.type).toLowerCase() === "application/pdf" || /\.pdf$/i.test(txt(f?.name));
const estImage = (f) => /^image\//i.test(txt(f?.type)) || /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(txt(f?.name));

/** Un fichier peut-il être déposé comme devis ? (PDF ou photo) */
export function fichierDevisAccepte(fichier) {
  return !!fichier && (estPdf(fichier) || estImage(fichier));
}

/** La lecture automatique sait-elle lire ce fichier ? (HEIC : non) */
export function fichierDevisLisible(fichier) {
  if (!fichier) return false;
  if (estPdf(fichier)) return true;
  return TYPES_LISIBLES.includes(txt(fichier.type).toLowerCase());
}

const arrondi2 = (n) => Math.round(n * 100) / 100;

/** Montant au format de saisie du bloc (virgule décimale, sans séparateur). */
export function montantVersSaisie(n) {
  return n == null || !Number.isFinite(Number(n)) ? "" : String(arrondi2(Number(n))).replace(".", ",");
}

/** Montant affiché (« 13 500,00 € »). */
export function montantAffiche(n) {
  if (n == null || !Number.isFinite(Number(n))) return "non renseigné";
  return `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/** Valeur numérique d'un total lu, signe compris (null si illisible). */
function nombreLu(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = txt(v).replace(/[\s  €]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Contrôle de bornes commun à la proposition et à la saisie confirmée. */
function refusBornes(n) {
  if (n < 0) return MESSAGE_MONTANT_NEGATIF;
  if (n === 0) return MESSAGE_MONTANT_NUL;
  if (n > MONTANT_DEVIS_MAX) return MESSAGE_MONTANT_ABSURDE;
  return null;
}

/**
 * Proposition de montant à partir de la lecture du devis (réponse du service
 * analyse-facture : champ `montant_ht`, `incertitudes` éventuelles).
 * Jamais de calcul de repli (somme de lignes, TTC ÷ 1,2…) : seul le total HT
 * imprimé et lu compte.
 * @returns {{ ok: true, montant: number, saisie: string, incertitudes: string[] }
 *         | { ok: false, message: string, motif: string|null, incertitudes: string[] }}
 */
export function propositionMontantDevis(lecture) {
  const l = lecture && typeof lecture === "object" ? lecture : {};
  const incertitudes = (Array.isArray(l.incertitudes) ? l.incertitudes : [])
    .map((x) => txt(x).trim()).filter(Boolean).slice(0, 5);
  const n = nombreLu(l.montant_ht);
  if (n == null) return { ok: false, message: MESSAGE_TOTAL_NON_LU, motif: null, incertitudes };
  const refus = refusBornes(n);
  if (refus) return { ok: false, message: `${refus} ${MESSAGE_TOTAL_NON_LU}`, motif: refus, incertitudes };
  const montant = arrondi2(n);
  return { ok: true, montant, saisie: montantVersSaisie(montant), incertitudes };
}

/** Message affiché quand la lecture elle-même a échoué (réseau, droits, IA). */
export function messageEchecLecture(raison) {
  const r = texteOuNull(raison);
  return r ? `${MESSAGE_TOTAL_NON_LU} (${r.replace(/[.\s]+$/, "")})` : MESSAGE_TOTAL_NON_LU;
}

/**
 * Montant saisi ou corrigé par l'utilisateur, à confirmer : mêmes règles de
 * forme que le bloc (normaliserMontantSousTraite) et mêmes bornes que la
 * proposition (ni nul, ni négatif, ni absurde).
 * @returns {{ ok: true, champs: { montant_sous_traite_ht: number } } | { ok: false, erreur: string }}
 */
export function confirmationMontant(saisie) {
  const s = txt(saisie).trim();
  if (!s) return { ok: false, erreur: MESSAGE_SAISIE_INVALIDE };
  if (/^-/.test(s.replace(/\s/g, ""))) return { ok: false, erreur: MESSAGE_MONTANT_NEGATIF.replace("Le total lu est", "Le montant est") };
  const n = normaliserMontantSousTraite(s);
  if (n == null) return { ok: false, erreur: MESSAGE_SAISIE_INVALIDE };
  const refus = refusBornes(n);
  if (refus) return { ok: false, erreur: refus.replace("Le total lu", "Le montant") };
  return { ok: true, champs: { montant_sous_traite_ht: arrondi2(n) } };
}

/**
 * Fiche du devis enregistrée sur le chantier, ou null s'il n'y en a pas.
 * @returns {{ chemin, nom, taille, type, deposeLe, deposePar, montantLu } | null}
 */
export function devisDuChantier(chantier) {
  const d = chantier && typeof chantier === "object" ? chantier[CLE_DEVIS_SOUS_TRAITANT] : null;
  if (!d || typeof d !== "object" || !texteOuNull(d.chemin)) return null;
  const montantLu = nombreLu(d.montant_lu);
  return {
    chemin: txt(d.chemin).trim(),
    nom: texteOuNull(d.nom) || "devis",
    taille: Number.isFinite(Number(d.taille)) ? Number(d.taille) : null,
    type: texteOuNull(d.type),
    deposeLe: texteOuNull(d.depose_le),
    deposePar: texteOuNull(d.depose_par),
    montantLu: montantLu != null && !refusBornes(montantLu) ? arrondi2(montantLu) : null,
  };
}

/**
 * Champs à écrire sur le chantier après le dépôt d'un devis (remplace la fiche
 * précédente). `deposeLe` : horodatage fourni par l'appelant (module sans
 * horloge). `montantLu` : total lu et jugé plausible, sinon null. N'écrit
 * JAMAIS montant_sous_traite_ht.
 */
export function champsDepotDevis({ depot, deposeLe = null, deposePar = null, montantLu = null } = {}) {
  if (!depot || !texteOuNull(depot.path)) return null;
  const lu = nombreLu(montantLu);
  return {
    [CLE_DEVIS_SOUS_TRAITANT]: {
      chemin: txt(depot.path).trim(),
      nom: texteOuNull(depot.nom) || "devis",
      taille: Number.isFinite(Number(depot.taille)) ? Number(depot.taille) : null,
      type: texteOuNull(depot.type),
      depose_le: texteOuNull(deposeLe),
      depose_par: texteOuNull(deposePar),
      montant_lu: lu != null && !refusBornes(lu) ? arrondi2(lu) : null,
    },
  };
}

/** Date de dépôt lisible (« déposé le 16/12/2026 »), ou chaîne vide. */
export function libelleDepot(devis) {
  const d = txt(devis?.deposeLe).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "";
  const [a, m, j] = d.split("-");
  const par = devis?.deposePar ? ` par ${devis.deposePar}` : "";
  return `déposé le ${j}/${m}/${a}${par}`;
}
