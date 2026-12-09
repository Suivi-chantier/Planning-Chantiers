// detectionAvoir — un document fournisseur lu est-il un AVOIR (crédit) ?
//
// Une seule règle pour tous les circuits qui enregistrent une facture :
//  - import groupé (liste « À attribuer », tâche 2 du projet
//    docs/projets/import-factures-groupe.md) ;
//  - saisie unitaire « Nouvelle facture » (chantier et frais généraux) et
//    « Scanner un document » (tâche 4).
// La lecture (service analyse-facture) recopie souvent les montants d'un
// avoir en POSITIF et ne le dit que dans ses remarques (`incertitudes`) :
// enregistré comme facture, il AJOUTERAIT un coût au lieu de le retirer.
// Un avoir se saisit par « Créer un avoir fournisseur » (montant HT négatif).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : detectionAvoir.js.

import { toNum } from "./factureScannee.mjs";

/** Phrases de la lecture qui désignent un avoir / un crédit. */
const SIGNES_AVOIR = [
  /\b(?:est|s'agit d'|s’agit d’)\s*(?:un|une)\s+(?:avoir|note de cr[ée]dit)\b/i,
  /\bnote de cr[ée]dit\b|\bcredit note\b/i,
  /\btrait(?:er|[ée]e?s?)\s+(?:comme\s+(?:un\s+)?cr[ée]dit|en\s+n[ée]gatif)/i,
];

/** N° de la facture d'origine cité par la lecture (« annule ou crédite la facture 490068127 »). */
const ORIGINE_AVOIR = [
  /(?:annule|cr[ée]dite|rectifie|corrige|se rapporte [àa])[^.]*?\bfacture\s+(?:d'origine\s+)?(?:n[°o]\s*)?([A-Z0-9][A-Z0-9/_-]{3,})/i,
  /\bfacture d'origine\s+(?:n[°o]\s*)?([A-Z0-9][A-Z0-9/_-]{3,})/i,
];

/** Montant négatif imprimé dans le nom du fichier (« … - -978.26€.pdf »). */
const NOM_FICHIER_NEGATIF = /(?:^|[\s_])-\d+(?:[.,]\d{1,2})?\s*€/;

/**
 * Le document lu est-il un avoir ? Signes, du plus sûr au plus faible :
 * montant HT ou TTC lu négatif ; phrase de la lecture (`incertitudes`) qui le
 * dit ; montant négatif dans le nom du fichier.
 * `debloquable` : vrai seulement quand le SEUL signe est une remarque de la
 * lecture (aucun montant négatif, aucun nom de fichier négatif) — c'est le
 * seul cas où « Ce n'est pas un avoir » peut être proposé (faux positif).
 * @param {object} ligne valeurs lues ou saisies (montant_ht, montant_ttc, incertitudes, nom_fichier)
 * @param {object|null} extraction lecture brute (avec `incertitudes`), si chargée
 * @returns {{ avoir: boolean, motif: string|null, numeroOrigine: string|null, debloquable: boolean }}
 */
export function detecterAvoir(ligne = {}, extraction = null) {
  const l = ligne || {};
  const ext = extraction && typeof extraction === "object" && !Array.isArray(extraction) ? extraction : null;
  const incertitudes = [
    ...(Array.isArray(l.incertitudes) ? l.incertitudes : []),
    ...(Array.isArray(ext?.incertitudes) ? ext.incertitudes : []),
  ].map((x) => String(x ?? ""));
  let numeroOrigine = null;
  for (const t of incertitudes) {
    for (const re of ORIGINE_AVOIR) {
      const m = t.match(re);
      if (m && !numeroOrigine) numeroOrigine = m[1].replace(/[.,;:]+$/, "");
    }
  }
  const montants = [l.montant_ht, l.montant_ttc, ext?.montant_ht, ext?.montant_ttc].map(toNum).filter((n) => n != null);
  const montantNegatif = montants.some((n) => n < 0);
  const remarque = incertitudes.some((t) => SIGNES_AVOIR.some((re) => re.test(t)));
  const nomNegatif = NOM_FICHIER_NEGATIF.test(String(l.nom_fichier || ""));
  let motif = null;
  if (montantNegatif) motif = "montant lu négatif";
  else if (remarque) motif = "la lecture indique un avoir (crédit)";
  else if (nomNegatif) motif = "montant négatif dans le nom du fichier";
  return {
    avoir: !!motif, motif, numeroOrigine: motif ? numeroOrigine : null,
    debloquable: remarque && !montantNegatif && !nomNegatif,
  };
}

/**
 * Même détection pour un écran de saisie unitaire : montants affichés
 * (y compris corrigés à la main), lecture brute, noms des fichiers déposés.
 * @param {{ valeurs?: object, extraction?: object|null, nomsFichiers?: string[] }} p
 */
export function detecterAvoirSaisie({ valeurs = {}, extraction = null, nomsFichiers = [] } = {}) {
  const v = valeurs || {};
  const noms = (Array.isArray(nomsFichiers) ? nomsFichiers : []).map((n) => String(n || "")).filter(Boolean);
  return detecterAvoir({ montant_ht: v.montant_ht, montant_ttc: v.montant_ttc, nom_fichier: noms.join(" ") }, extraction);
}

/** Montant d'un avoir présenté comme un crédit : « −815,22 € HT (avoir) » (jamais positif). */
export function montantAvoirAffiche(v) {
  const n = toNum(v);
  if (n == null) return "illisible HT (avoir)";
  return `−${Math.abs(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € HT (avoir)`;
}

/** Renvoi commun : où et comment saisir l'avoir. */
function renvoiAvoir(numeroOrigine) {
  const origine = numeroOrigine ? `de la facture d'origine n° ${numeroOrigine}` : "de sa facture d'origine (n° non lu)";
  return `Avoir : à saisir comme avoir ${origine} depuis l'onglet « Factures de chantier », bouton « Créer un avoir fournisseur » (montant HT en négatif) ; il ne peut pas être enregistré comme facture.`;
}

/**
 * Message d'un avoir bloqué.
 *  - contexte "liste" (défaut, import groupé) : renvoi + conduite à tenir dans la liste « À attribuer » ;
 *  - contexte "saisie" (« Nouvelle facture », « Scanner un document ») : renvoi seul.
 */
export function texteBlocageAvoir({ numeroOrigine = null } = {}, { contexte = "liste" } = {}) {
  const r = renvoiAvoir(numeroOrigine);
  if (contexte === "saisie") return r;
  return `${r} Si la facture d'origine est encore dans cette liste, attribuez-la d'abord pour pouvoir la choisir. Une fois l'avoir saisi, retirez-le de cette liste avec « Supprimer ».`;
}

/** Titre de l'encadré rouge de l'écran de vérification. */
export const TITRE_ENCADRE_AVOIR = "Ce document est un avoir (un crédit du fournisseur), pas une facture.";

/** Pourquoi l'encadré s'affiche, en clair. */
export function texteMotifAvoir({ motif = null } = {}) {
  if (motif === "montant lu négatif") return "Un montant lu sur le document est négatif.";
  if (motif === "montant négatif dans le nom du fichier") return "Le nom du fichier porte un montant négatif.";
  if (motif) return "La lecture du document indique qu'il s'agit d'un avoir : ses montants ont été recopiés en positif, mais ils sont à traiter comme un crédit.";
  return "";
}

/**
 * Garde d'ENREGISTREMENT (couche données) : message de refus si le document
 * est un avoir, sinon null. `pasUnAvoir` (« Ce n'est pas un avoir ») n'est
 * pris en compte que si la détection vient UNIQUEMENT d'une remarque de la
 * lecture ; jamais si un montant est négatif.
 */
export function refusEnregistrementAvoir({ valeurs = {}, extraction = null, nomsFichiers = [], pasUnAvoir = false } = {}) {
  const av = detecterAvoirSaisie({ valeurs, extraction, nomsFichiers });
  if (!av.avoir) return null;
  if (pasUnAvoir && av.debloquable) return null;
  return texteBlocageAvoir(av, { contexte: "saisie" });
}
