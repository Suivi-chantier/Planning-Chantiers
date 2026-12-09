// Frais de factures fournisseurs imputés en « frais généraux » (rapprochement),
// regroupés par mois de facture pour l'onglet Frais généraux des États
// financiers. Module pur : les lignes arrivent en paramètre.
//
// Seules les factures VALIDÉES (statut « rapprochee ») comptent : une facture
// encore à rapprocher peut changer. Le résultat est une INFORMATION affichée à
// côté du total mensuel saisi à la main : il n'y est pas ajouté (ce total peut
// déjà venir de la comptabilité, l'ajouter compterait deux fois ces frais).
//
// Tâche 12 (banque-et-factures) : ce module porte aussi le tableau complet
// « Frais généraux réels enregistrés » (fraisGenerauxReelsParMois, plus bas),
// qui reprend ces frais de factures avec les mêmes règles.

import { libelleCategorieFg, NATURE_FRAIS_GENERAUX } from "./facturesFraisGeneraux.mjs";

const centimes = (v) => (v == null || v === "" ? 0 : Math.round(Number(v) * 100));

/**
 * @param lignes [{ montant_ht, libelle, facture: { numero, date_facture, statut, fournisseur_nom } }]
 * @param annee  ex. 2026
 * @returns { parMois: { "01": 4.2, … }, total, detail: [{ mois, numero, fournisseur, libelle, montant }] }
 */
export function fraisGenerauxParMois(lignes = [], annee) {
  const parMoisC = {};
  const detail = [];
  for (const l of lignes) {
    const f = l?.facture;
    if (!f || f.statut !== "rapprochee" || !f.date_facture) continue;
    const [a, m] = String(f.date_facture).split("-");
    if (Number(a) !== Number(annee) || !m) continue;
    parMoisC[m] = (parMoisC[m] || 0) + centimes(l.montant_ht);
    detail.push({ mois: m, numero: f.numero || "", fournisseur: f.fournisseur_nom || "", libelle: l.libelle || "", montant: centimes(l.montant_ht) / 100 });
  }
  const parMois = Object.fromEntries(Object.entries(parMoisC).map(([k, v]) => [k, v / 100]));
  const total = Object.values(parMoisC).reduce((n, v) => n + v, 0) / 100;
  detail.sort((x, y) => x.mois.localeCompare(y.mois) || x.numero.localeCompare(y.numero));
  return { parMois, total, detail };
}

// ─── Frais généraux RÉELS enregistrés, par mois et par catégorie ─────────────
// Projet « Banque connectée et toutes les factures », tâche 12. SEULE source de
// l'affichage « Frais généraux réels enregistrés » des États financiers : il
// reprend les frais de factures ci-dessus (mêmes règles, mêmes chiffres) et y
// ajoute les factures et tickets de frais généraux (factures.nature =
// frais_generaux, tâches 6 et 7).
//
// Règles :
//   - montants HORS TAXES (montant_ht) ;
//   - seules les pièces VALIDÉES (statut « rapprochee ») comptent, comme pour le
//     bloc des frais de factures ; une pièce encore « à valider » n'est pas
//     comptée mais SIGNALÉE (nombre par mois) ; une pièce archivée est ignorée ;
//   - une pièce validée sans montant HT n'est jamais comptée 0 : elle est
//     signalée (« montant HT inconnu, n pièces ») ;
//   - une pièce sans date est signalée à part (aucun mois possible) ;
//   - un mois sans aucune pièce n'est PAS « 0 € » : `aucunePiece = true`, et
//     son total vaut null (inconnu, pas zéro).
// Le résultat est une INFORMATION affichée à côté du total mensuel saisi à la
// main : il ne le remplace pas et n'y est jamais ajouté.


/** Catégorie propre aux frais de factures fournisseurs (facture_frais). */
export const CATEGORIE_FRAIS_FACTURE = "frais_facture";
export const LIBELLE_FRAIS_FACTURE = "Frais de factures fournisseurs (P.F.A., frais de facturation…)";

export const libelleCategorieReelle = (id) =>
  (id === CATEGORIE_FRAIS_FACTURE ? LIBELLE_FRAIS_FACTURE : libelleCategorieFg(id));

const MOIS_IDS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
const STATUT_VALIDE = "rapprochee";
const STATUT_A_VALIDER = "a_rapprocher";

const centimesOuNull = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const dateIsoOuNull = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/**
 * @param factures      lignes `factures` de frais généraux :
 *                      [{ id, nature, type_document, categorie_fg, numero, fournisseur_nom, date_facture, montant_ht, statut }]
 * @param fraisFactures lignes `facture_frais` imputées frais généraux (même forme que fraisGenerauxParMois)
 * @param annee         ex. 2026
 * @returns {{
 *   annee, mois: Array<{ mois, aucunePiece, totalHt: number|null, nombre, sansHt, nonValidees,
 *                        parCategorie: Array<{ categorie, libelle, totalHt: number|null, nombre, sansHt }>,
 *                        pieces: Array<{ source, categorie, numero, fournisseur, libelle, date, montantHt: number|null }> }>,
 *   categories: Array<{ categorie, libelle, totalHt, nombre, sansHt }>,
 *   totalHt, nombre, sansHt, nonValidees, sansDate
 * }}
 */
export function fraisGenerauxReelsParMois({ factures = [], fraisFactures = [], annee } = {}) {
  const an = Number(annee);
  const parMois = new Map(MOIS_IDS.map((m) => [m, { pieces: [], nonValidees: 0 }]));
  let sansDate = 0;

  const ranger = ({ statut, date, piece }) => {
    if (statut !== STATUT_VALIDE && statut !== STATUT_A_VALIDER) return; // archivée / inconnue : ignorée
    const d = dateIsoOuNull(date);
    if (!d) { sansDate += 1; return; }
    const [a, m] = d.split("-");
    if (Number(a) !== an || !parMois.has(m)) return;
    const g = parMois.get(m);
    if (statut === STATUT_A_VALIDER) { g.nonValidees += 1; return; }
    g.pieces.push({ ...piece, date: d });
  };

  for (const f of factures || []) {
    if (!f || f.nature !== NATURE_FRAIS_GENERAUX) continue;
    ranger({
      statut: f.statut,
      date: f.date_facture,
      piece: {
        source: f.type_document === "ticket" ? "ticket" : "facture",
        categorie: f.categorie_fg || null,
        numero: f.numero || "",
        fournisseur: f.fournisseur_nom || "",
        libelle: "",
        c: centimesOuNull(f.montant_ht),
      },
    });
  }
  for (const l of fraisFactures || []) {
    const f = l?.facture;
    if (!f) continue;
    ranger({
      statut: f.statut,
      date: f.date_facture,
      piece: {
        source: "frais_facture",
        categorie: CATEGORIE_FRAIS_FACTURE,
        numero: f.numero || "",
        fournisseur: f.fournisseur_nom || "",
        libelle: l.libelle || "",
        c: centimesOuNull(l.montant_ht),
      },
    });
  }

  const cumulCat = new Map();
  const mois = MOIS_IDS.map((m) => {
    const g = parMois.get(m);
    const cat = new Map();
    let total = 0;
    let avecHt = 0;
    let sansHt = 0;
    for (const p of g.pieces) {
      const k = p.categorie ?? "";
      if (!cat.has(k)) cat.set(k, { c: 0, avecHt: 0, nombre: 0, sansHt: 0 });
      const x = cat.get(k);
      x.nombre += 1;
      if (p.c == null) { x.sansHt += 1; sansHt += 1; } else { x.c += p.c; x.avecHt += 1; total += p.c; avecHt += 1; }
      if (!cumulCat.has(k)) cumulCat.set(k, { c: 0, avecHt: 0, nombre: 0, sansHt: 0 });
      const y = cumulCat.get(k);
      y.nombre += 1;
      if (p.c == null) y.sansHt += 1; else { y.c += p.c; y.avecHt += 1; }
    }
    const pieces = g.pieces
      .map(({ c, ...p }) => ({ ...p, montantHt: c == null ? null : c / 100 }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.numero.localeCompare(b.numero));
    return {
      mois: m,
      aucunePiece: g.pieces.length === 0,
      totalHt: avecHt > 0 ? total / 100 : null,
      nombre: g.pieces.length,
      sansHt,
      nonValidees: g.nonValidees,
      parCategorie: [...cat.entries()]
        .map(([k, x]) => ({ categorie: k || null, libelle: libelleCategorieReelle(k || null), totalHt: x.avecHt > 0 ? x.c / 100 : null, nombre: x.nombre, sansHt: x.sansHt }))
        .sort((a, b) => (b.totalHt ?? -Infinity) - (a.totalHt ?? -Infinity) || a.libelle.localeCompare(b.libelle)),
      pieces,
    };
  });

  const categories = [...cumulCat.entries()]
    .map(([k, x]) => ({ categorie: k || null, libelle: libelleCategorieReelle(k || null), totalHt: x.avecHt > 0 ? x.c / 100 : null, nombre: x.nombre, sansHt: x.sansHt }))
    .sort((a, b) => (b.totalHt ?? -Infinity) - (a.totalHt ?? -Infinity) || a.libelle.localeCompare(b.libelle));
  const totalC = mois.reduce((n, g) => n + (g.totalHt == null ? 0 : Math.round(g.totalHt * 100)), 0);
  const avecHt = mois.some((g) => g.totalHt != null);
  return {
    annee: an,
    mois,
    categories,
    totalHt: avecHt ? totalC / 100 : null,
    nombre: mois.reduce((n, g) => n + g.nombre, 0),
    sansHt: mois.reduce((n, g) => n + g.sansHt, 0),
    nonValidees: mois.reduce((n, g) => n + g.nonValidees, 0),
    sansDate,
  };
}

/**
 * Message d'erreur d'une lecture : un refus de droits devient « données
 * indisponibles pour votre profil » (jamais un tableau vide présenté comme
 * « aucune pièce »).
 */
export function messageLectureFg(error) {
  if (!error) return null;
  const code = String(error.code || "");
  const msg = String(error.message || error);
  if (code === "42501" || /permission denied|row-level security/i.test(msg)) return "Données indisponibles pour votre profil.";
  return `Lecture impossible : ${msg}`;
}
