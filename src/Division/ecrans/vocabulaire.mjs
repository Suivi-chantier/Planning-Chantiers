// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — table des libellés d'affichage (projet design, tâche 6) :
// UN seul endroit où les codes des moteurs (3A, 3B, 3D, USAGES, PRO-001…,
// BEDROOM, SOIL_STACK, ROOM:PROPOSED, PASS, UNKNOWN…) deviennent des mots
// métier. Les modules de calcul (src/Division/releve, generateur, regles,
// redecoupage, usages) et leurs sorties comparées aux réponses de référence
// (tests/division/) ne changent pas : la traduction se fait ici, à
// l'affichage seulement. Les codes restent visibles dans les blocs repliés
// « Détails techniques » (DetailsTechniques.jsx).
// Module pur : aucun accès à la base, aucune horloge. Façade : vocabulaire.js.
// ─────────────────────────────────────────────────────────────────────────────
import { RULES } from "../regles/proReferentiel.mjs";
import { BY_TYPE, TYPES } from "../regles/catalogue.mjs";

/** Titre du bloc repliable qui garde les codes et numéros de version. */
export const DETAILS_TECHNIQUES = "Détails techniques";

/** Ce qu'une donnée débloque (bilan de préparation : `essential_for`, `unlocks`). */
export const LIBELLES_GENERATION = Object.freeze({
  "3A": "la découpe (regroupement des pièces)",
  "3B": "le redécoupage",
  "3D": "la préparation 3D",
  USAGES: "les usages des pièces",
});

/** Les deux façons de découper (anciennement « modes A et B »). */
export const MODES_DECOUPE = Object.freeze({
  A: Object.freeze({ libelle: "Regrouper les pièces", aide: "Garder les pièces existantes et les regrouper en logements" }),
  B: Object.freeze({ libelle: "Redécouper avec de nouvelles cloisons", aide: "Créer de nouvelles cloisons et circulations" }),
});

/** Règles d'aménagement Profero : code → titre (référentiel regles/proReferentiel.mjs, jamais recopié). */
export const TITRES_REGLES = Object.freeze(Object.fromEntries(RULES.map((r) => [r.id, r.title])));

/** Usages des pièces (catalogue des usages). « Inconnu » = aucun usage. */
export const USAGES_PIECES = Object.freeze({
  ENTRY: "Entrée", LIVING: "Séjour", KITCHEN: "Cuisine", LIVING_KITCHEN: "Séjour-cuisine", BEDROOM: "Chambre",
  SHOWER_ROOM: "Salle d’eau", BATHROOM: "Salle de bains", WC: "WC", LAUNDRY: "Buanderie", STORAGE: "Rangement",
  PRIVATE_CIRCULATION: "Dégagement", CIRCULATION: "Circulation commune",
});

/** Éléments du plan importé (relevé iMapper). */
export const TYPES_PLAN = Object.freeze({
  WALL: "Mur", ROOM: "Pièce", OPENING: "Ouverture", DOOR: "Porte", WINDOW: "Fenêtre",
});

/** Classement d'un élément du plan à l'import. */
export const CLASSEMENTS = Object.freeze({ IDENTIFIED: "identifié", PROPOSED: "proposé", UNKNOWN: "inconnu" });

/** Nature d'un mur. */
export const NATURES_MUR = Object.freeze({ BEARING: "Porteur", NON_BEARING: "Non porteur", UNKNOWN: "Inconnu" });

/** États et verdicts lus dans les sorties des moteurs (règles, réserves, éléments). */
export const ETATS = Object.freeze({
  PASS: "satisfaite", NOT_SATISFIED: "non satisfaite", NOT_EVALUABLE: "non évaluable", DISABLED: "désactivée",
  FAIL: "impossible", CONDITIONAL: "sous conditions", UNKNOWN: "inconnu", BLOCKING: "bloquant",
});

/** Étage d'un niveau (division_niveaux.etage) : entier, null = inconnu. */
export const ETAGE_INCONNU = "étage inconnu";

/** Valeur en base → entier, ou null (inconnu). Jamais 0 par défaut. */
export function etageOuNull(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}

/** Étage → « Sous-sol −1 », « Rez-de-chaussée », « 1er étage », « 2e étage » ; inconnu → « étage inconnu ». */
export function libelleEtage(v) {
  const e = etageOuNull(v);
  if (e === null) return ETAGE_INCONNU;
  if (e < 0) return `Sous-sol −${-e}`;
  if (e === 0) return "Rez-de-chaussée";
  return e === 1 ? "1er étage" : `${e}e étage`;
}

/** États d'une donnée des fiches A–F (partagés avec la visite terrain Invest). */
export const STATUT_LIBELLE = Object.freeze({ KNOWN: "Connu", TO_CONFIRM: "À confirmer", UNKNOWN: "Inconnu" });

/**
 * Libellés lisibles des options de la fiche de relevé (catalogue.mjs) —
 * partagés par Profero Plan et la visite terrain Invest. Une option absente
 * de cette table garde l'ancien affichage (« 1948_1974 » → « 1948 1974 »).
 */
export const LIBELLES_OPTIONS = Object.freeze({
  IMMEUBLE_COLLECTIF: "Immeuble collectif", MAISON: "Maison", LOCAL_COMMERCIAL: "Local commercial",
  BUREAUX: "Bureaux", MIXTE: "Mixte", AUTRE: "Autre",
  AVANT_1948: "Avant 1948", "1948_1974": "De 1948 à 1974", "1975_2000": "De 1975 à 2000", APRES_2000: "Après 2000",
  MONOPROPRIETE: "Monopropriété", COPROPRIETE: "Copropriété",
  NGF: "Altitudes NGF", RELATIF_RDC: "Relatif au rez-de-chaussée",
  BOIS: "Bois", BETON: "Béton", METAL: "Métal", VOUTAINS: "Voûtains",
  OUI: "Oui", NON: "Non", A_ETUDIER: "À étudier",
  SEPARATIF: "Séparatif (eaux usées et pluviales séparées)", UNITAIRE: "Unitaire (un seul réseau)",
  COLLECTIF: "Collectif", INDIVIDUEL_GAZ: "Individuel gaz", INDIVIDUEL_ELEC: "Individuel électrique",
  PAC: "Pompe à chaleur", AUCUN: "Aucun",
  VMC_SIMPLE_FLUX: "VMC simple flux", VMC_DOUBLE_FLUX: "VMC double flux", NATURELLE: "Naturelle", AUCUNE: "Aucune",
  MONOPHASE: "Monophasé", TRIPHASE: "Triphasé",
});

/** Libellé d'une option de liste (table ci-dessus ; à défaut « 1948_1974 » → « 1948 1974 »). */
export const libelleOption = (o) => LIBELLES_OPTIONS[String(o)] ?? String(o).replace(/_/g, " ").toLowerCase();

/** Équipements et contraintes du relevé (référentiel regles/catalogue.mjs). */
export const libelleEquipement = (type) => BY_TYPE[type]?.label ?? null;

/** Règle Profero en clair : « règle « Lumière naturelle » ». Code inconnu : rendu tel quel. */
export const libelleRegle = (id) => (TITRES_REGLES[id] ? `règle « ${TITRES_REGLES[id]} »` : String(id));

/**
 * Un code des moteurs en clair (génération, règle, usage, équipement, élément du plan, classement « ROOM:PROPOSED »,
 * état). Code inconnu de la table : rendu tel quel (jamais masqué : une donnée inconnue reste visible).
 */
export function libelleCode(code) {
  const c = String(code ?? "");
  if (LIBELLES_GENERATION[c]) return LIBELLES_GENERATION[c];
  if (TITRES_REGLES[c]) return `la ${libelleRegle(c)}`;
  if (USAGES_PIECES[c]) return USAGES_PIECES[c];
  if (TYPES_PLAN[c]) return TYPES_PLAN[c];
  if (libelleEquipement(c)) return libelleEquipement(c);
  if (ETATS[c]) return ETATS[c];
  const deux = /^([A-Z_]+):([A-Z_]+)$/.exec(c);
  if (deux && (TYPES_PLAN[deux[1]] || libelleEquipement(deux[1])) && (CLASSEMENTS[deux[2]] || ETATS[deux[2]])) {
    return `${TYPES_PLAN[deux[1]] || libelleEquipement(deux[1])} (${CLASSEMENTS[deux[2]] || ETATS[deux[2]]})`;
  }
  return c;
}

/** « débloque : la découpe (regroupement des pièces), la règle « Lumière naturelle » ». */
export const libelleDebloque = (codes) => (codes || []).map(libelleCode).join(", ");

// Codes en majuscules reconnus dans un texte libre (usages, équipements, éléments du plan, états).
const MOTS = Object.freeze({ ...ETATS, ...TYPES_PLAN, ...USAGES_PIECES, ...Object.fromEntries(Object.keys(BY_TYPE).map((t) => [t, BY_TYPE[t].label])) });

/**
 * Texte produit par un module (explication du bilan, réserve, message de résultat) mis en langage métier :
 * règles PRO-00x → « règle « titre » », 3A / 3B → découpe / redécoupage, USAGES → usages des pièces,
 * BEDROOM / SOIL_STACK… → Chambre / Colonne d'évacuation EU/EV…, « mode A / B » et anciens noms d'onglets.
 * Le sens n'est jamais changé ; un code inconnu de la table reste tel quel.
 */
export function traduireTexte(texte) {
  if (texte === null || texte === undefined) return texte;
  return String(texte)
    .replace(/onglet « Découpes \(modes? A(?: et B)?\) »|onglet « Découpes », mode B|onglet « Découpes \(mode B\) »|onglet « Découpes »|onglet Découpes/g, "onglet « Découpe »")
    .replace(/ \((?:mode [AB]|modes A et B)\)/g, "")
    .replace(/\bscénario 3A\b/g, "scénario de regroupement")
    .replace(/\bPRO-(\d{3})\b/g, (m) => libelleRegle(m))
    .replace(/\b3A\b/g, "découpe").replace(/\b3B\b/g, "redécoupage")
    .replace(/\bUSAGES\b/g, "usages des pièces")
    .replace(/\b[A-Z][A-Z_]{2,}\b/g, (m) => MOTS[m] ?? m);
}

/**
 * « Que voulez-vous placer ? » (tâche 8) : choix directs de l'écran Contraintes, en mots de chantier.
 * `cle` : type de contrainte du référentiel (regles/catalogue.mjs) ; MUR_PORTEUR : nature d'un mur
 * existant (contrainte « Nature structurelle du mur », sans dessin). Les autres types restent dans « Autre… ».
 */
export const CHOIX_PLACER = Object.freeze([
  Object.freeze({ cle: "SOIL_STACK", libelle: "Chute EU/EV" }),
  Object.freeze({ cle: "WATER_SUPPLY", libelle: "Arrivée d'eau" }),
  Object.freeze({ cle: "WATER_METER", libelle: "Compteur d'eau" }),
  Object.freeze({ cle: "ENTRANCE", libelle: "Entrée" }),
  Object.freeze({ cle: "INTERIOR_DOOR", libelle: "Porte intérieure" }),
  Object.freeze({ cle: "MUR_PORTEUR", libelle: "Mur porteur" }),
  Object.freeze({ cle: "WINDOW", libelle: "Fenêtre" }),
  Object.freeze({ cle: "CORRIDOR", libelle: "Couloir" }),
  Object.freeze({ cle: "FORBIDDEN_ZONE", libelle: "Zone interdite" }),
]);

/**
 * Légende des abréviations dessinées sur le plan des contraintes (« EU », « PI », « COUL »…, constat B5) :
 * [{ symbole, libelle, nombre }] pour les seuls types présents, dans l'ordre du référentiel.
 * Un type inconnu du référentiel garde son code (jamais masqué).
 */
export function legendeSymboles(contraintes) {
  const n = new Map();
  for (const c of contraintes || []) if (c?.geometry) n.set(c.type, (n.get(c.type) || 0) + 1);
  const rang = (t) => { const i = TYPES.findIndex((x) => x.type === t); return i < 0 ? TYPES.length : i; };
  return [...n.keys()].sort((a, b) => rang(a) - rang(b) || String(a).localeCompare(String(b)))
    .map((t) => ({ type: t, symbole: BY_TYPE[t]?.symbol ?? String(t), libelle: BY_TYPE[t]?.label ?? String(t), nombre: n.get(t) }));
}

/** Codes que l'écran ne doit plus montrer hors « Détails techniques » (scripts/verif-plan-design-vocabulaire.mjs). */
export const CODES_INTERDITS = Object.freeze([
  "UNKNOWN", "PASS", "BEDROOM", "LIVING", "SOIL_STACK", "PRO-0", "3A", "3B", "USAGES", "jetons", "générateur v", "classifieur v",
  "schéma 0", "mode A", "mode B", "modes A et B",
]);
