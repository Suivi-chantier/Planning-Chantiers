// ─────────────────────────────────────────────────────────────────────────────
// encoursFournisseursAccueil — présentation de la page « Encours fournisseurs »
// (PageEncoursFournisseurs.jsx : nouvelle présentation, demande de François du
// 05/12/2026, sur le modèle de Banque, Scanner un document et Rapprochement
// factures).
//
// Rôle : chiffres du bandeau, vue « Par fournisseur » (un fournisseur = une
// ligne, tous mois d'échéance confondus), filtres rapides, recherche, tri et
// affichage par tranches.
//
// AUCUN calcul de montant nouveau : tout part des mois déjà calculés par
// regrouperEncoursParMois (encoursFournisseursPageV1.mjs, le même service que
// la page, le bloc du jour, le PDF et le mail du vendredi). Un fournisseur
// d'un mois vaut aPayerOf / payeBanqueOf / pf.paye (mêmes fonctions) ; ce
// module ne fait que les ranger par fournisseur et les additionner :
//  - encours total = somme des « À payer » des lignes de mois de la page ;
//  - « à payer en <mois en cours> » = l'« À payer » de la ligne du mois en
//    cours (la carte de la page et le chiffre du mail) ;
//  - « échéance passée » / « à venir » = somme des « À payer » des lignes de
//    mois antérieures / postérieures au mois en cours ;
//  - « sans date d'échéance » = la ligne « Sans date » (jamais rangée dans
//    une autre case : une date inconnue reste visible comme telle) ;
//  - (décision de François du 05/12/2026) « avant le <début du suivi
//    bancaire> — paiement non vérifié » = les « À payer » antérieurs au suivi
//    bancaire (estAnterieurAuSuivi, la règle partagée avec le PDF, le bloc du
//    jour et le mail) : NON comptés dans l'encours total ni dans les autres
//    parts, montrés à part. « Échéance passée » ne garde que les retards
//    depuis le début du suivi.
//
// Module PUR : aucun accès Supabase, aucune horloge (le mois en cours arrive
// en paramètre), aucun effet de bord. Façade front : encoursFournisseursAccueil.js.
// Vérifié par scripts/verif-encours-accueil.mjs (données fictives).
// ─────────────────────────────────────────────────────────────────────────────
import { aPayerOf, payeBanqueOf, moisLabel, estAnterieurAuSuivi, repartirEncoursSuivi } from "./encoursFournisseursPageV1.mjs";

/** Clé de la ligne « Sans date » de regrouperEncoursParMois. */
export const MOIS_SANS_DATE = "____";

/** Position d'un mois d'échéance par rapport au mois en cours. */
export const POSITIONS_MOIS = Object.freeze({
  PASSEE: "passee",
  COURANT: "courant",
  A_VENIR: "a_venir",
  SANS_DATE: "sans_date",
  ANTERIEUR_SUIVI: "anterieur_suivi",
});

/**
 * « 2026-11 » face au mois en cours « 2026-12 » → « passee ». Clé absente,
 * « ____ » ou mal formée → « sans_date » (jamais rangée dans une autre case).
 * Mois en cours inconnu → « sans_date » aussi : on ne devine pas.
 */
export function positionMois(mois, moisCourant) {
  if (!/^\d{4}-\d{2}$/.test(String(mois || "")) || !/^\d{4}-\d{2}$/.test(String(moisCourant || ""))) return POSITIONS_MOIS.SANS_DATE;
  if (mois < moisCourant) return POSITIONS_MOIS.PASSEE;
  if (mois > moisCourant) return POSITIONS_MOIS.A_VENIR;
  return POSITIONS_MOIS.COURANT;
}

const CHAMP_POSITION = {
  [POSITIONS_MOIS.PASSEE]: "echeancePassee",
  [POSITIONS_MOIS.COURANT]: "echeanceMois",
  [POSITIONS_MOIS.A_VENIR]: "aVenir",
  [POSITIONS_MOIS.SANS_DATE]: "sansDate",
  [POSITIONS_MOIS.ANTERIEUR_SUIVI]: "anterieurSuivi",
};

/** Position du « à payer » d'un fournisseur pour un mois (antérieur au suivi d'abord). */
const positionFournisseurMois = (mois, pf, moisCourant, suivi) => (estAnterieurAuSuivi(mois, pf, suivi)
  ? POSITIONS_MOIS.ANTERIEUR_SUIVI : positionMois(mois, moisCourant));

/** Facture entièrement réglée par la banque (plus rien dans l'encours). */
const factureSoldee = (d) => !!(d?.paiementBanque && d.paiementBanque.regleHt > 0 && d.paiementBanque.resteHt === 0);

/**
 * Fournisseurs de l'encours, tous mois d'échéance confondus.
 * @param {Array} moisList lignes de mois de regrouperEncoursParMois (déjà calculées)
 * @param {string} moisCourant « AAAA-MM »
 * @param {object|null} suivi suiviBancaireEncours (absent : rien n'est séparé)
 *   aPayer = hors montants antérieurs au suivi (anterieurSuivi, non comptés).
 * @returns {Array<{ nom, aPayer, anterieurSuivi, echeancePassee, echeanceMois, aVenir, sansDate, paye, payeBanque,
 *   saisi, facture, nbFactures, nbFacturesAPayer, nbBonsAPayer, nbPayesComptant, nbDocuments,
 *   prochaineEcheance: string|null, plusAncienneEcheance: string|null,
 *   mois: Array<{ mois, libelle, position, aPayer, paye, payeBanque, saisi, facture, docs }> }>}
 *   `mois` : du plus récent au plus ancien (ordre de la page).
 */
export function fournisseursEncours(moisList = [], moisCourant = "", suivi = null) {
  const parNom = new Map();
  for (const g of moisList || []) {
    for (const pf of g?.parFourn?.values?.() || []) {
      const position = positionFournisseurMois(g?.mois, pf, moisCourant, suivi);
      const anterieur = position === POSITIONS_MOIS.ANTERIEUR_SUIVI;
      if (!parNom.has(pf.nom)) {
        parNom.set(pf.nom, {
          nom: pf.nom, aPayer: 0, anterieurSuivi: 0, echeancePassee: 0, echeanceMois: 0, aVenir: 0, sansDate: 0,
          paye: 0, payeBanque: 0, saisi: 0, facture: 0,
          nbFactures: 0, nbFacturesAPayer: 0, nbBonsAPayer: 0, nbPayesComptant: 0, nbDocuments: 0, nbDocumentsAnterieurs: 0,
          prochaineEcheance: null, plusAncienneEcheance: null, mois: [],
        });
      }
      const f = parNom.get(pf.nom);
      const aP = aPayerOf(pf);
      const pb = payeBanqueOf(pf);
      if (!anterieur) f.aPayer += aP;
      f[CHAMP_POSITION[position]] += aP;
      f.paye += pf.paye;
      f.payeBanque += pb;
      f.saisi += pf.saisi;
      f.facture += pf.facture;
      const docs = pf.docs || [];
      f.nbDocuments += docs.length;
      for (const d of docs) {
        if (anterieur) {
          // Non compté dans l'encours : ni « facture à payer » ni « BL à payer ».
          if (d.kind === "fact" || !d.paye) f.nbDocumentsAnterieurs += 1;
          else f.nbPayesComptant += 1;
        } else if (d.kind === "fact") {
          f.nbFactures += 1;
          if (!factureSoldee(d)) f.nbFacturesAPayer += 1;
        } else if (d.paye) {
          f.nbPayesComptant += 1;
        } else if (!(pf.facture > 0)) {
          // Saisi compté « à payer » seulement quand le mois n'a pas de facture (aPayerOf).
          f.nbBonsAPayer += 1;
        }
      }
      if (aP > 0 && position === POSITIONS_MOIS.PASSEE && (!f.plusAncienneEcheance || g.mois < f.plusAncienneEcheance)) f.plusAncienneEcheance = g.mois;
      if (aP > 0 && (position === POSITIONS_MOIS.COURANT || position === POSITIONS_MOIS.A_VENIR)
        && (!f.prochaineEcheance || g.mois < f.prochaineEcheance)) f.prochaineEcheance = g.mois;
      f.mois.push({
        mois: g.mois, libelle: moisLabel(g.mois), position, aPayer: aP, paye: pf.paye, payeBanque: pb,
        saisi: pf.saisi, facture: pf.facture, docs,
      });
    }
  }
  const liste = [...parNom.values()];
  for (const f of liste) f.mois.sort((a, b) => b.mois.localeCompare(a.mois));
  return liste;
}

/**
 * Chiffres du bandeau, calculés sur TOUTE la liste (jamais sur une tranche ni
 * un filtre). Les montants sont des sommes des « À payer » des lignes de mois.
 * aPayer = encours affiché, HORS montants antérieurs au suivi bancaire
 * (anterieurSuivi, montré à part, jamais additionné aux autres parts).
 * @returns {{ aPayer, echeanceMois, echeancePassee, aVenir, sansDate, anterieurSuivi, payeBanque,
 *   nbFournisseurs, nbFournisseursAPayer, nbFacturesAPayer, nbBonsAPayer, nbMois }}
 */
export function syntheseEncours({ moisList = [], moisCourant = "", suivi = null } = {}) {
  const t = { aPayer: 0, echeanceMois: 0, echeancePassee: 0, aVenir: 0, sansDate: 0, anterieurSuivi: 0, payeBanque: 0 };
  for (const g of moisList || []) {
    for (const pf of g?.parFourn?.values?.() || []) {
      const position = positionFournisseurMois(g?.mois, pf, moisCourant, suivi);
      const a = aPayerOf(pf);
      if (position !== POSITIONS_MOIS.ANTERIEUR_SUIVI) t.aPayer += a;
      t[CHAMP_POSITION[position]] += a;
    }
    t.payeBanque += Number(g?.payeBanque) || 0;
  }
  // Même répartition que le PDF et le mail (repartirEncoursSuivi) : nombre de
  // mois entièrement antérieurs, libellé et explication communs.
  const rep = repartirEncoursSuivi(moisList, suivi);
  const fournisseurs = fournisseursEncours(moisList, moisCourant, suivi);
  const aPayer = fournisseurs.filter((f) => f.aPayer > 0);
  return {
    ...t,
    nbFournisseurs: fournisseurs.length,
    nbFournisseursAPayer: aPayer.length,
    nbFacturesAPayer: aPayer.reduce((n, f) => n + f.nbFacturesAPayer, 0),
    nbBonsAPayer: aPayer.reduce((n, f) => n + f.nbBonsAPayer, 0),
    nbMois: (moisList || []).length,
    nbMoisAnterieurs: rep.nbMoisAnterieurs,
    nbFournisseursAnterieurs: fournisseurs.filter((f) => f.anterieurSuivi > 0).length,
    libelleAnterieur: rep.libelle,
    explicationAnterieur: rep.explication,
    noteSuivi: rep.note,
  };
}

/** Filtres rapides de la vue « Par fournisseur ». */
export const FILTRES_ENCOURS = Object.freeze({
  A_PAYER: "a_payer",
  ECHEANCE_PASSEE: "echeance_passee",
  CE_MOIS: "ce_mois",
  A_VENIR: "a_venir",
  SANS_DATE: "sans_date",
  ANTERIEUR_SUIVI: "anterieur_suivi",
  TOUS: "tous",
});

/** Libellés des pastilles (« ce mois » reçoit le nom du mois à l'affichage). */
export const LIBELLES_FILTRES_ENCOURS = Object.freeze({
  [FILTRES_ENCOURS.A_PAYER]: "À payer",
  [FILTRES_ENCOURS.ECHEANCE_PASSEE]: "Échéance passée",
  [FILTRES_ENCOURS.CE_MOIS]: "À payer ce mois",
  [FILTRES_ENCOURS.A_VENIR]: "À venir",
  [FILTRES_ENCOURS.SANS_DATE]: "Sans date d'échéance",
  // Reçoit la date de début à l'affichage (libelleAnterieurSuivi).
  [FILTRES_ENCOURS.ANTERIEUR_SUIVI]: "Avant le suivi bancaire — paiement non vérifié",
  [FILTRES_ENCOURS.TOUS]: "Tous les fournisseurs",
});

/** Le fournisseur appartient-il au filtre ? Filtre inconnu : tous. */
export function correspondFiltreEncours(f, filtre) {
  switch (filtre) {
    case FILTRES_ENCOURS.A_PAYER: return (f?.aPayer || 0) > 0;
    case FILTRES_ENCOURS.ECHEANCE_PASSEE: return (f?.echeancePassee || 0) > 0;
    case FILTRES_ENCOURS.CE_MOIS: return (f?.echeanceMois || 0) > 0;
    case FILTRES_ENCOURS.A_VENIR: return (f?.aVenir || 0) > 0;
    case FILTRES_ENCOURS.SANS_DATE: return (f?.sansDate || 0) > 0;
    case FILTRES_ENCOURS.ANTERIEUR_SUIVI: return (f?.anterieurSuivi || 0) > 0;
    default: return true;
  }
}

const sansAccents = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Recherche sur le nom du fournisseur (casse et accents ignorés). */
export function correspondRechercheEncours(nom, texte = "") {
  const q = sansAccents(texte).trim();
  return !q || sansAccents(nom).includes(q);
}

/** Fournisseurs du filtre et de la recherche, ordre d'origine conservé. */
export function filtrerFournisseursEncours(liste = [], { filtre = FILTRES_ENCOURS.TOUS, texte = "" } = {}) {
  return (liste || []).filter((f) => correspondFiltreEncours(f, filtre) && correspondRechercheEncours(f.nom, texte));
}

/** Nombre de fournisseurs par filtre rapide (pastilles). */
export function compterFiltresEncours(liste = [], texte = "") {
  const base = (liste || []).filter((f) => correspondRechercheEncours(f.nom, texte));
  const out = {};
  for (const v of Object.values(FILTRES_ENCOURS)) out[v] = base.filter((f) => correspondFiltreEncours(f, v)).length;
  return out;
}

/** Tris proposés. */
export const TRIS_ENCOURS = Object.freeze({ MONTANT: "montant", ECHEANCE: "echeance", NOM: "nom" });
export const LIBELLES_TRIS_ENCOURS = Object.freeze({
  [TRIS_ENCOURS.MONTANT]: "Montant à payer",
  [TRIS_ENCOURS.ECHEANCE]: "Échéance la plus ancienne",
  [TRIS_ENCOURS.NOM]: "Nom du fournisseur",
});

const premiereEcheance = (f) => f.plusAncienneEcheance || f.prochaineEcheance || (f.sansDate > 0 ? "9999-98" : "9999-99");

/**
 * Tri (copie). Montant : plus gros « à payer » d'abord (ordre de la page),
 * puis le nom. Échéance : la plus ancienne échéance à payer d'abord (« sans
 * date » après les dates connues, rien à payer en dernier). Nom : alphabétique.
 */
export function trierFournisseursEncours(liste = [], tri = TRIS_ENCOURS.MONTANT) {
  const parNom = (a, b) => a.nom.localeCompare(b.nom, "fr");
  const copie = [...(liste || [])];
  if (tri === TRIS_ENCOURS.NOM) return copie.sort(parNom);
  if (tri === TRIS_ENCOURS.ECHEANCE) return copie.sort((a, b) => premiereEcheance(a).localeCompare(premiereEcheance(b)) || b.aPayer - a.aPayer || parNom(a, b));
  return copie.sort((a, b) => b.aPayer - a.aPayer || (b.paye + b.payeBanque) - (a.paye + a.payeBanque) || parNom(a, b));
}

/**
 * Total « à payer » d'une sélection de fournisseurs (ligne « Sélection »),
 * hors antérieurs au suivi ; `anterieur` = leur montant, donné à part.
 */
export function totalSelectionEncours(liste = []) {
  return {
    aPayer: (liste || []).reduce((s, f) => s + (f.aPayer || 0), 0),
    anterieur: (liste || []).reduce((s, f) => s + (f.anterieurSuivi || 0), 0),
    nb: (liste || []).length,
  };
}

/** Taille d'une tranche (« Afficher les suivants »). */
export const TAILLE_TRANCHE_ENCOURS = 30;

/** Les `nb` premières lignes ; `restants` = lignes non affichées. */
export function trancherListe(liste = [], nb = TAILLE_TRANCHE_ENCOURS) {
  const n = Math.max(0, Math.floor(Number(nb) || 0));
  const l = liste || [];
  return { visibles: l.slice(0, n), restants: Math.max(0, l.length - n), total: l.length };
}

/**
 * Libellé du filtre écrit sur le PDF (« Fournisseur : … ») : rien si toute la
 * liste est exportée, le nom s'il n'y en a qu'un, sinon les noms (3 au plus).
 */
export function libelleSelectionPDF(noms = [], nbTotal = 0) {
  const l = noms || [];
  if (!l.length || l.length === nbTotal) return "";
  if (l.length === 1) return l[0];
  if (l.length <= 3) return l.join(", ");
  return `${l.slice(0, 3).join(", ")} et ${l.length - 3} autre${l.length - 3 > 1 ? "s" : ""}`;
}
