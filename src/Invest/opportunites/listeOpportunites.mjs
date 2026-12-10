// src/Invest/opportunites/listeOpportunites.mjs — logique pure de la liste des
// opportunités investisseurs (tâche 6) : libellés, chiffres de la version
// courante, filtres, tri.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre. Façade front : `listeOpportunites.js`.
//
// Règle d'or : aucun chiffre inventé. Un chiffre n'est affiché que s'il vient
// d'une version VALIDÉE (validee_le renseignée) de l'opportunité ; sinon, ou si
// la donnée manque dans la version, la valeur est « à confirmer ».
//
// Forme lue dans `invest_opportunite_versions.donnees` :
//  - FORMAT 1 (écrit par la création, tâche 7, voir sourceOpportunite.mjs) :
//    les chiffres se lisent dans `donnees.resultat` (résultat de
//    `calculerOperation`) ; un indicateur dont des postes restent « à
//    confirmer » n'est pas affiché comme un chiffre ;
//  - autres formes (tolérance) : soit le résultat de
// `calculerOperation` (`donnees.resultat.investissement.investissementGlobal`…),
// soit des indicateurs à plat (`donnees.indicateurs.investissementGlobal`, ou
// directement `donnees.investissementGlobal`). Chaque indicateur est un nombre
// ou `{ valeur, nature }`. Un indicateur dont la valeur est null ou dont la
// nature est « a_confirmer » est « à confirmer ».

import { FORMAT_DONNEES } from "./sourceOpportunite.mjs";
import { photoPrincipaleAffichee } from "./photosOpportunite.mjs";
import { estProjection } from "./natureVisuel.mjs";

export const A_CONFIRMER = "à confirmer";
export const NON_DISPONIBLE = "—";

export const STRATEGIES = {
  locatif: "Locatif",
  achat_revente: "Achat-revente",
  division: "Division",
  patrimonial: "Patrimonial",
};

export const STATUTS = {
  a_preparer: { libelle: "À préparer", ton: "gris" },
  en_preparation: { libelle: "En préparation", ton: "bleu" },
  en_attente_validation: { libelle: "En attente de validation", ton: "orange" },
  validee: { libelle: "Validée", ton: "vert" },
  en_commercialisation: { libelle: "En commercialisation", ton: "or" },
  reservee: { libelle: "Réservée", ton: "violet" },
  convertie: { libelle: "Convertie", ton: "vert" },
  suspendue: { libelle: "Suspendue", ton: "rouge" },
  archivee: { libelle: "Archivée", ton: "gris" },
};

export const STATUT_ARCHIVE = "archivee";
export const libelleStatut = (s) => STATUTS[s]?.libelle || String(s || NON_DISPONIBLE);
export const libelleStrategie = (s) => STRATEGIES[s] || String(s || NON_DISPONIBLE);

/** Statuts cochés par défaut : tous sauf archivée. */
export const statutsParDefaut = () => Object.keys(STATUTS).filter((s) => s !== STATUT_ARCHIVE);

// ─── Lecture d'un indicateur ─────────────────────────────────────────────────
const CHEMINS = {
  investissementGlobal: [["investissement", "investissementGlobal"]],
  rentabiliteNette: [["exploitation", "rentabiliteNette"]],
  margePct: [["achatRevente", "margePct"]],
  margePrevisionnelle: [["achatRevente", "margePrevisionnelle"]],
  cashflowMensuel: [["financement", "cashflowMensuel"]],
};

function lireChemin(obj, chemin) {
  let c = obj;
  for (const k of chemin) { if (c == null || typeof c !== "object") return undefined; c = c[k]; }
  return c;
}

/** Valeur numérique d'un indicateur, ou null si absente / à confirmer. */
function valeurIndicateur(brut) {
  if (brut == null) return null;
  if (typeof brut === "object") {
    if (brut.nature === "a_confirmer") return null;
    return valeurIndicateur(brut.valeur);
  }
  if (typeof brut === "string" && brut.trim() === "") return null;
  const n = Number(brut);
  return Number.isFinite(n) ? n : null;
}

export function chiffreVersion(donnees, cle) {
  if (!donnees || typeof donnees !== "object") return null;
  if (donnees.format === FORMAT_DONNEES) {
    // Format 1 : lecture stricte dans `resultat`. Un poste encore « à
    // confirmer » rend le chiffre incomplet : on n'en affiche pas.
    for (const ch of CHEMINS[cle] || []) {
      const i = lireChemin(donnees.resultat, ch);
      if (i && typeof i === "object" && Array.isArray(i.aConfirmer) && i.aConfirmer.length) return null;
      const v = valeurIndicateur(i);
      // `calculerOperation` renvoie les rentabilités et marges en ratio
      // (0,072) ; la liste les affiche en pourcentage (7,2).
      if (v !== null) return cle === "rentabiliteNette" || cle === "margePct" ? v * 100 : v;
    }
    return null;
  }
  const essais = [
    ...(CHEMINS[cle] || []).map((ch) => lireChemin(donnees.resultat, ch)),
    lireChemin(donnees, ["indicateurs", cle]),
    donnees[cle],
  ];
  for (const e of essais) { const v = valeurIndicateur(e); if (v !== null) return v; }
  return null;
}

/**
 * Honoraires Profero Invest d'une version (tâche 19), lus dans les données de la
 * version : ligne « honoraires » de l'investissement (format 1), sinon indicateur
 * à plat. null = absent ou « à confirmer » (jamais un faux zéro).
 */
export function honorairesVersion(donnees) {
  if (!donnees || typeof donnees !== "object") return null;
  const lignes = donnees.resultat?.investissement?.lignes;
  if (Array.isArray(lignes)) {
    const l = lignes.find((x) => x && x.cle === "honoraires");
    if (l) return valeurIndicateur(l);
  }
  if (donnees.format === FORMAT_DONNEES) return null;
  for (const e of [lireChemin(donnees, ["indicateurs", "honoraires"]), donnees.honoraires]) { const v = valeurIndicateur(e); if (v !== null) return v; }
  return null;
}

/** Une version est « validée » quand sa date de validation est renseignée. */
export const versionValidee = (version) => !!(version && version.validee_le);

/**
 * Chiffres affichés d'une opportunité. `version` = la version courante (ou
 * null). Sans version validée : tout est « à confirmer ».
 * La mesure de rentabilité dépend de la stratégie : marge (achat-revente),
 * rentabilité nette sinon.
 */
export function chiffresOpportunite(opp, version) {
  const validee = versionValidee(version);
  const d = validee ? version.donnees : null;
  const mesureMarge = opp?.strategie === "achat_revente";
  const rentabilite = d ? chiffreVersion(d, mesureMarge ? "margePct" : "rentabiliteNette") : null;
  return {
    versionValidee: validee,
    investissement: d ? chiffreVersion(d, "investissementGlobal") : null,
    rentabilite,
    rentabiliteLibelle: mesureMarge ? "Marge" : "Rentabilité nette",
    cashflow: d ? chiffreVersion(d, "cashflowMensuel") : null,
    honoraires: d ? honorairesVersion(d) : null,
    valideJusquau: validee ? version.valide_jusquau || null : null,
  };
}

// ─── Formats d'affichage (nombres → texte), jamais de faux zéro ──────────────
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const texteEuros = (v) => (v == null ? A_CONFIRMER : `${nf0.format(v).replace(/[  ]/g, " ")} €`);
export const textePourcentage = (v) => (v == null ? A_CONFIRMER : `${nf1.format(v)} %`);
export const texteCashflow = (v) => (v == null ? A_CONFIRMER : `${v > 0 ? "+" : ""}${nf0.format(v).replace(/[  ]/g, " ")} €/mois`);
/** Nombre d'intéressés : « — » quand il n'a pas pu être lu (null), jamais un faux zéro (tâche 14). */
export const texteInteresses = (n) => (n == null ? NON_DISPONIBLE : String(n));
/** Demandes de la page publique à traiter (tâche 18) : « — » quand la lecture a échoué. */
export const texteDemandes = texteInteresses;

// ─── Construction des lignes de la liste ─────────────────────────────────────
/**
 * Assemble une ligne à partir des données lues : opportunité, bien lié,
 * versions, consultants, nombre d'intérêts (null = pas disponible).
 */
export function ligneOpportunite(opp, { bien = null, version = null, consultant = null, nbInteresses = null, nbDemandes = null, urlsSelection = {} } = {}) {
  const c = chiffresOpportunite(opp, version);
  // Photos figées de la version validée en priorité (tâche 10), sinon la sélection courante.
  const principaleAffichee = photoPrincipaleAffichee(opp?.selection, version);
  const cheminPhoto = principaleAffichee?.chemin || null;
  return {
    id: opp.id,
    reference: opp.reference,
    strategie: opp.strategie,
    statut: opp.statut,
    ville: bien?.ville || null,
    codePostal: bien?.code_postal || null,
    // Photo principale de la sélection (copie du bucket, lien signé) en priorité ; sinon celle du bien.
    photo: (cheminPhoto && urlsSelection?.[cheminPhoto]) || bien?.photo || null,
    photoChemin: cheminPhoto,
    // Tâche P2b réseaux : la vignette peut être un visuel de projection ; l'écran affiche alors la mention.
    photoProjection: !!(cheminPhoto && urlsSelection?.[cheminPhoto] && estProjection(principaleAffichee)),
    consultantId: opp.consultant_id || null,
    consultant: consultant ? (consultant.nom || consultant.email || null) : null,
    majLe: opp.updated_at || opp.created_at || null,
    creeLe: opp.created_at || null,
    aActualiser: !!opp.a_actualiser,
    nbInteresses: nbInteresses == null ? null : nbInteresses,
    nbDemandes: nbDemandes == null ? null : nbDemandes,
    ...c,
  };
}

// ─── Filtres ─────────────────────────────────────────────────────────────────
export const filtresVides = () => ({
  ville: "", budgetMin: "", budgetMax: "", strategie: "", rentabiliteMin: "",
  statuts: statutsParDefaut(), consultant: "",
});

const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const nombreOuNull = (v) => { if (v === "" || v == null) return null; const n = Number(String(v).replace(",", ".").replace(/\s/g, "")); return Number.isFinite(n) ? n : null; };

/**
 * Applique les filtres. Un filtre de budget ou de rentabilité EXCLUT les
 * opportunités dont le chiffre est « à confirmer » : on ne peut pas dire
 * qu'elles respectent la fourchette.
 */
export function filtrerOpportunites(lignes, filtres = filtresVides()) {
  const f = { ...filtresVides(), ...filtres };
  const ville = sansAccent(f.ville);
  const bMin = nombreOuNull(f.budgetMin), bMax = nombreOuNull(f.budgetMax), rMin = nombreOuNull(f.rentabiliteMin);
  const statuts = Array.isArray(f.statuts) ? f.statuts : statutsParDefaut();
  return lignes.filter((l) => {
    if (statuts.length && !statuts.includes(l.statut)) return false;
    if (ville && !sansAccent(`${l.ville || ""} ${l.codePostal || ""}`).includes(ville)) return false;
    if (f.strategie && l.strategie !== f.strategie) return false;
    if (f.consultant) {
      if (f.consultant === "_aucun") { if (l.consultantId) return false; }
      else if (l.consultantId !== f.consultant) return false;
    }
    if (bMin !== null && !(l.investissement != null && l.investissement >= bMin)) return false;
    if (bMax !== null && !(l.investissement != null && l.investissement <= bMax)) return false;
    if (rMin !== null && !(l.rentabilite != null && l.rentabilite >= rMin)) return false;
    return true;
  });
}

export const filtresActifs = (filtres) => {
  const f = { ...filtresVides(), ...filtres };
  const defaut = statutsParDefaut();
  const statutsModifies = f.statuts.length !== defaut.length || f.statuts.some((s) => !defaut.includes(s));
  return [f.ville, f.budgetMin, f.budgetMax, f.strategie, f.rentabiliteMin, f.consultant].filter((v) => v !== "" && v != null).length + (statutsModifies ? 1 : 0);
};

// ─── Tri ─────────────────────────────────────────────────────────────────────
export const COLONNES_TRI = ["reference", "ville", "strategie", "investissement", "rentabilite", "cashflow", "statut", "consultant", "majLe", "nbInteresses", "nbDemandes"];

/** Tri stable ; les valeurs absentes (« à confirmer », « — ») vont toujours en fin. */
export function trierOpportunites(lignes, colonne = "majLe", sens = "desc") {
  const dir = sens === "asc" ? 1 : -1;
  const cle = (l) => {
    const v = l[colonne];
    if (v == null || v === "") return null;
    return typeof v === "string" ? sansAccent(v) : v;
  };
  return lignes
    .map((l, i) => ({ l, i }))
    .sort((a, b) => {
      const x = cle(a.l), y = cle(b.l);
      if (x === null && y === null) return a.i - b.i;
      if (x === null) return 1;
      if (y === null) return -1;
      if (x < y) return -1 * dir;
      if (x > y) return 1 * dir;
      return a.i - b.i;
    })
    .map((o) => o.l);
}

/** Villes présentes, pour proposer les filtres. */
export const villesDisponibles = (lignes) => [...new Set(lignes.map((l) => l.ville).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
