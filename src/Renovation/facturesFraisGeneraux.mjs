// facturesFraisGeneraux — factures HORS CHANTIER (frais généraux : loyer,
// assurance, téléphone, carburant, logiciels…). Projet « Banque connectée et
// toutes les factures », tâche 6.
//
// Une facture de frais généraux :
//   - porte `nature = 'frais_generaux'` et une catégorie de la liste FERMÉE
//     ci-dessous (même liste que la contrainte SQL de la migration
//     *_factures_frais_generaux.sql — contrôlé par
//     scripts/verif-factures-frais-generaux.mjs) ;
//   - n'a ni BL, ni frais de facture, ni coût chantier (déclencheurs SQL) :
//     elle n'entre JAMAIS dans un coût chantier ;
//   - a un statut simple : enregistrée → validée. Ces deux états réutilisent
//     les valeurs existantes de `factures.statut` (a_rapprocher / rapprochee),
//     comme pour une facture de chantier : « validée » = « rapprochee ».
//
// Les frais de facture déjà classés « frais généraux » (facture_frais, P.F.A.,
// frais de facturation…) restent à part (fraisGenerauxFactures.mjs).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : facturesFraisGeneraux.js.

export const NATURE_CHANTIER = "chantier";
export const NATURE_FRAIS_GENERAUX = "frais_generaux";

/** Catégories de frais généraux (liste fermée, ordre d'affichage). */
export const CATEGORIES_FG = Object.freeze([
  { id: "loyer", libelle: "Loyer" },
  { id: "assurance", libelle: "Assurance" },
  { id: "telephone_internet", libelle: "Téléphone / internet" },
  { id: "carburant", libelle: "Carburant" },
  { id: "logiciel_abonnement", libelle: "Logiciel / abonnement" },
  { id: "banque", libelle: "Banque" },
  { id: "honoraires", libelle: "Honoraires (comptable, avocat…)" },
  { id: "vehicule", libelle: "Véhicule (entretien, location, leasing)" },
  { id: "energie", libelle: "Énergie (électricité, gaz, eau)" },
  { id: "fournitures_bureau", libelle: "Fournitures de bureau" },
  { id: "formation", libelle: "Formation" },
  { id: "publicite", libelle: "Publicité" },
  { id: "outillage", libelle: "Outillage et petit matériel" },
  { id: "autre", libelle: "Autre" },
].map(Object.freeze));

export const IDS_CATEGORIES_FG = Object.freeze(CATEGORIES_FG.map((c) => c.id));

/** Statuts d'une facture de frais généraux → valeur de `factures.statut`. */
export const STATUT_FG = Object.freeze({ enregistree: "a_rapprocher", validee: "rapprochee" });

export const estCategorieFg = (id) => IDS_CATEGORIES_FG.includes(id);

/** Libellé d'une catégorie ; une valeur inconnue reste VISIBLE, jamais masquée. */
export function libelleCategorieFg(id) {
  if (id == null || id === "") return "Sans catégorie";
  const c = CATEGORIES_FG.find((x) => x.id === id);
  return c ? c.libelle : `Catégorie inconnue (${id})`;
}

export const estFactureFraisGeneraux = (f) => f?.nature === NATURE_FRAIS_GENERAUX;

/** Libellé du statut d'une facture de frais généraux. */
export function libelleStatutFg(statut) {
  if (statut === STATUT_FG.validee) return "Validée";
  if (statut === STATUT_FG.enregistree) return "Enregistrée";
  if (statut === "archivee") return "Archivée";
  return `Statut inconnu (${statut ?? "vide"})`;
}

const centimes = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const dateIso = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * Catégorie proposée pour un fournisseur : celle de SA dernière facture de
 * frais généraux (la plus récente par date de facture, puis date de saisie).
 * Rien de mémorisé ailleurs : la dernière facture fait foi.
 * @returns {{ categorie: string, numero: string|null, date: string|null } | null}
 */
export function categorieProposee({ fournisseurId, factures = [] } = {}) {
  if (!fournisseurId) return null;
  const candidates = (factures || []).filter((f) =>
    estFactureFraisGeneraux(f) && f.fournisseur_id === fournisseurId && estCategorieFg(f.categorie_fg));
  if (!candidates.length) return null;
  const cle = (f) => `${f.date_facture || "0000-00-00"}|${f.created_at || ""}`;
  const derniere = candidates.reduce((a, b) => (cle(b) > cle(a) ? b : a));
  return { categorie: derniere.categorie_fg, numero: derniere.numero || null, date: derniere.date_facture || null };
}

/**
 * Valeurs du formulaire d'une facture de frais généraux depuis la lecture
 * (`analyse-facture` ou couche texte) — commune à « Rapprochement factures »
 * et « Scanner un document » (projet scanner-un-document, tâche 3). Une
 * valeur non lue reste vide (jamais 0) ; catégorie et note à choisir.
 */
export function valeursFactureFgDepuisLecture(p = {}) {
  const txt = (v) => (v != null && v !== "" ? String(v) : "");
  const q = p || {};
  return {
    numero: q.numero || "", date_facture: q.date_facture || "", date_echeance: q.date_echeance || "",
    montant_ht: txt(q.montant_ht), montant_tva: txt(q.montant_tva), montant_ttc: txt(q.montant_ttc),
    categorie_fg: "", notes: "",
  };
}

/**
 * Contrôle d'une facture de frais généraux avant enregistrement.
 * Bloquant : fournisseur, n°, date, catégorie de la liste, montant HT.
 * Avertissement (non bloquant) : HT + TVA ≠ TTC (au-delà de 0,05 €),
 * échéance avant la date de facture, montant HT négatif (avoir ?).
 * @returns {{ ok: boolean, erreurs: string[], avertissements: string[] }}
 */
export function controlerFactureFg(f = {}) {
  const erreurs = [];
  const avertissements = [];
  if (!f.fournisseur_id) erreurs.push("Choisis le fournisseur (ou crée-le avec le bouton prévu).");
  if (!String(f.numero || "").trim()) erreurs.push("Numéro de facture obligatoire.");
  if (!dateIso(f.date_facture)) erreurs.push("Date de facture obligatoire.");
  if (!f.categorie_fg) erreurs.push("Choisis la catégorie de frais généraux.");
  else if (!estCategorieFg(f.categorie_fg)) erreurs.push(`Catégorie inconnue : ${f.categorie_fg}.`);
  const ht = centimes(f.montant_ht);
  if (ht == null) erreurs.push("Montant HT obligatoire.");
  const tva = centimes(f.montant_tva);
  const ttc = centimes(f.montant_ttc);
  if (ht != null && tva != null && ttc != null && Math.abs(ht + tva - ttc) > 5) {
    avertissements.push(`HT + TVA (${((ht + tva) / 100).toFixed(2)} €) ne fait pas le TTC (${(ttc / 100).toFixed(2)} €) : vérifie les montants.`);
  }
  if (ht != null && ht < 0) avertissements.push("Montant HT négatif : s'agit-il d'un avoir ?");
  if (dateIso(f.date_echeance) && dateIso(f.date_facture) && f.date_echeance < f.date_facture) {
    avertissements.push("L'échéance est avant la date de la facture.");
  }
  return { ok: erreurs.length === 0, erreurs, avertissements };
}

/**
 * Ligne `factures` à insérer pour une facture de frais généraux. Jamais de
 * frais de facture (frais_ht vide) : rien n'est ventilé, rien ne va sur un
 * chantier. Lève une erreur si le contrôle bloque.
 */
export function ligneFactureFg(f = {}, { saisiPar = null, valider = false } = {}) {
  const c = controlerFactureFg(f);
  if (!c.ok) throw new Error(c.erreurs.join(" "));
  const montant = (v) => { const x = centimes(v); return x == null ? null : x / 100; };
  const statut = valider ? STATUT_FG.validee : STATUT_FG.enregistree;
  return {
    nature: NATURE_FRAIS_GENERAUX,
    categorie_fg: f.categorie_fg,
    fournisseur_id: f.fournisseur_id,
    fournisseur_nom: f.fournisseur_nom || null,
    numero: String(f.numero).trim(),
    date_facture: f.date_facture,
    date_echeance: dateIso(f.date_echeance),
    periode: null,
    montant_ht: montant(f.montant_ht),
    montant_tva: montant(f.montant_tva),
    montant_ttc: montant(f.montant_ttc),
    frais_ht: null,
    fichiers: Array.isArray(f.fichiers) ? f.fichiers : [],
    extraction: f.extraction ?? null,
    notes: String(f.notes || "").trim() || null,
    photo_url: null,
    type_document: "facture",
    statut,
    statut_rapprochement: statut,
    saisi_par: saisiPar,
  };
}

/** Mois "AAAA-MM" d'une facture, ou null (sans date : affiché à part). */
export const moisFacture = (f) => (dateIso(f?.date_facture) ? f.date_facture.slice(0, 7) : null);

/**
 * Filtre la liste : seulement les factures de frais généraux, puis mois
 * ("AAAA-MM", ou "sans_date"), catégorie et fournisseur (vide = tous).
 */
export function filtrerFacturesFg(factures = [], { mois = "", categorie = "", fournisseurId = "" } = {}) {
  return (factures || []).filter((f) => {
    if (!estFactureFraisGeneraux(f)) return false;
    if (mois) {
      const m = moisFacture(f);
      if (mois === "sans_date" ? m != null : m !== mois) return false;
    }
    if (categorie && f.categorie_fg !== categorie) return false;
    if (fournisseurId && f.fournisseur_id !== fournisseurId) return false;
    return true;
  });
}

/** Mois présents (plus récent d'abord), "sans_date" en dernier s'il y en a. */
export function moisDisponiblesFg(factures = []) {
  const fg = (factures || []).filter(estFactureFraisGeneraux);
  const mois = [...new Set(fg.map(moisFacture).filter(Boolean))].sort().reverse();
  return fg.some((f) => moisFacture(f) == null) ? [...mois, "sans_date"] : mois;
}

/**
 * Regroupe par mois (plus récent d'abord) avec totaux HT / TTC et totaux par
 * catégorie. Une facture sans montant HT est COMPTÉE à part (sansMontant),
 * jamais comme 0 €.
 * @returns {{ groupes: Array<{ mois, factures, totalHt, totalTtc, sansMontant, parCategorie }>,
 *             totalHt, sansMontant, nombre }}
 */
export function regrouperFacturesFg(factures = []) {
  const map = new Map();
  for (const f of (factures || []).filter(estFactureFraisGeneraux)) {
    const mois = moisFacture(f) || "sans_date";
    if (!map.has(mois)) map.set(mois, { mois, factures: [], ht: 0, ttc: 0, sansMontant: 0, cat: new Map() });
    const g = map.get(mois);
    g.factures.push(f);
    const ht = centimes(f.montant_ht);
    if (ht == null) { g.sansMontant += 1; } else {
      g.ht += ht;
      g.cat.set(f.categorie_fg, (g.cat.get(f.categorie_fg) || 0) + ht);
    }
    const ttc = centimes(f.montant_ttc);
    if (ttc != null) g.ttc += ttc;
  }
  const ordre = (m) => (m === "sans_date" ? "" : m);
  const groupes = [...map.values()]
    .sort((a, b) => ordre(b.mois).localeCompare(ordre(a.mois)))
    .map((g) => ({
      mois: g.mois,
      factures: g.factures.sort((a, b) => String(b.date_facture || "").localeCompare(String(a.date_facture || "")) || String(a.numero || "").localeCompare(String(b.numero || ""))),
      totalHt: g.ht / 100,
      totalTtc: g.ttc / 100,
      sansMontant: g.sansMontant,
      parCategorie: [...g.cat.entries()]
        .map(([categorie, c]) => ({ categorie, libelle: libelleCategorieFg(categorie), totalHt: c / 100 }))
        .sort((a, b) => b.totalHt - a.totalHt || a.libelle.localeCompare(b.libelle)),
    }));
  return {
    groupes,
    totalHt: groupes.reduce((n, g) => n + Math.round(g.totalHt * 100), 0) / 100,
    sansMontant: groupes.reduce((n, g) => n + g.sansMontant, 0),
    nombre: groupes.reduce((n, g) => n + g.factures.length, 0),
  };
}
