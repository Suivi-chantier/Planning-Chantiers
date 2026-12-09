// Référentiel des règles architecturales Profero (PRO-001 à PRO-010), versionné, configurable par
// projet — réécriture de app/prorules/registry.py de Profero Plan.
//
// Ces règles sont des PRÉFÉRENCES de conception, distinctes du moteur de contraintes techniques
// (moteurRegles.mjs) : elles ne peuvent qu'ajouter des constats ; aucune ne lève une interdiction
// technique (voir combine). Tous les seuils sont des paramètres internes de conception, jamais des
// minima réglementaires. Module pur : les réglages du projet arrivent en paramètre.

import { pyFloatRepr } from "./pyCompat.mjs";

export const PRO_RULESET_VERSION = "pro-2026.11-2";
export const CATEGORIES_PRO = ["BLOCKING", "CONDITIONAL", "STRONG_PREFERENCE", "PREFERENCE"];

// Usages reconnus (codes saisis sur un espace ; insensibles à la casse). Aucun usage n'est déduit.
export const KITCHEN = new Set(["KITCHEN", "LIVING_KITCHEN"]); // un séjour-cuisine est pièce principale et cuisine
export const BATH = new Set(["BATHROOM", "SHOWER_ROOM"]);
export const WET_ROOMS = new Set([...BATH, "WC", "LAUNDRY"]);
export const WET_USES = new Set([...KITCHEN, ...WET_ROOMS]);
export const LIVING = "LIVING";
export const BEDROOM = "BEDROOM";
export const LIVING_KITCHEN = "LIVING_KITCHEN";
export const LIVING_LIKE = new Set([LIVING, LIVING_KITCHEN]);
export const PRINCIPAL = new Set([...LIVING_LIKE, BEDROOM]);
export const PRIVATE_CIRCULATION = new Set(["ENTRY", "PRIVATE_CIRCULATION"]);
export const KNOWN_USES = new Set([...WET_USES, ...PRINCIPAL, ...PRIVATE_CIRCULATION, "STORAGE", "CIRCULATION"]);
// Vocabulaire de saisie : code -> libellé. « Inconnu » = aucun usage (non enregistré).
export const USE_LABELS = {
  ENTRY: "Entrée", LIVING: "Séjour", KITCHEN: "Cuisine", LIVING_KITCHEN: "Séjour-cuisine", BEDROOM: "Chambre",
  SHOWER_ROOM: "Salle d'eau", BATHROOM: "Salle de bains", WC: "WC", LAUNDRY: "Buanderie", STORAGE: "Rangement",
  PRIVATE_CIRCULATION: "Dégagement", CIRCULATION: "Circulation commune",
};
export const USE_STATUSES = ["EXISTING_CONFIRMED", "PROPOSED", "PROJECTED_CONFIRMED"];

const p = (name, unit, def, min, max, description) => ({ name, unit, default: def, min, max, description });
const PASS_SCORE = p("pass_score", "/100", 70, 0, 100, "Note minimale pour « satisfaite »");

const regle = (id, title, description, default_category, default_priority, params, required_data, method) => ({
  id, title, description, default_category, default_priority, params, required_data, implementation: "OPERATIONAL", method,
});

export const RULES = [
  regle("PRO-001", "Mutualisation des pièces humides",
    "Privilégier les cuisines et salles d'eau dos à dos ou regroupées. Une paroi commune est une "
    + "opportunité technique, pas une preuve de raccordement.", "STRONG_PREFERENCE", 2,
    [p("min_shared_m", "m", 1.0, 0.1, 10, "Longueur de paroi commune cible"),
      p("max_wall_m", "m", 0.35, 0.0, 1.0, "Épaisseur maximale de la séparation candidate"),
      p("kitchen_bath_weight", null, 1.0, 0, 2, "Poids d'une paire cuisine / salle d'eau ou de bains"),
      p("other_pair_weight", null, 0.75, 0, 2, "Poids d'une autre paire de pièces humides"),
      p("pass_score", "/100", 50, 0, 100, "Note minimale pour « satisfaite »")],
    ["usages des espaces (KITCHEN, BATHROOM, SHOWER_ROOM, WC, LAUNDRY)", "géométrie des espaces", "lots (affectations)"],
    "Paires de pièces humides comptées une fois, envisageables si elles sont dans le même lot ou se touchent. "
    + "Paire réalisée : paroi commune ≥ min_shared_m (contact par un point exclu) à travers une séparation ≤ "
    + "max_wall_m. Note = 100 × poids des paires réalisées (appariement, chaque pièce une fois) / nombre "
    + "maximal de paires envisageables. Équipements : position inconnue -> potentiel seulement (réserve)."),
  regle("PRO-002", "Proximité des évacuations EU/EV",
    "Rapprocher cuisines et sanitaires des chutes EU/EV confirmées. Une distance à vol d'oiseau ne "
    + "valide pas un raccordement (réserve technique indépendante).", "STRONG_PREFERENCE", 1,
    [p("max_distance_m", "m", 3.0, 0.0, 30, "Distance cible pièce humide – chute (bord de la pièce)"), PASS_SCORE],
    ["usages des pièces humides", "chutes EU/EV existantes confirmées (SOIL_STACK)",
      "facultatif : altitude (z_m) et diamètre des chutes, murs porteurs confirmés (obstacles)"],
    "Distance euclidienne pièce humide – chute confirmée la plus proche ; obstacle connu = mur porteur "
    + "confirmé traversé par le segment le plus court. Note = 100 × part des pièces à ≤ max_distance_m sans "
    + "obstacle connu. Réserves : cheminement, pente et diamètre non vérifiés."),
  regle("PRO-003", "Lumière naturelle",
    "Privilégier une ouverture extérieure confirmée pour les séjours et chambres. La présence d'une "
    + "fenêtre ne certifie ni la luminosité réelle ni une conformité réglementaire.", "STRONG_PREFERENCE", 3,
    [p("attach_distance_m", "m", 0.35, 0.0, 1.0, "Distance maximale fenêtre – pièce pour le rattachement"),
      p("windows_survey_complete", "0/1", 0, 0, 1, "1 = relevé des fenêtres confirmé exhaustif "
        + "(sinon, une pièce sans fenêtre relevée reste « inconnue »)"), PASS_SCORE],
    ["usages LIVING / BEDROOM", "fenêtres existantes confirmées (WINDOW)", "dimensions des fenêtres"],
    "Pièce principale rattachée à ≥ 1 fenêtre confirmée à ≤ attach_distance_m. Sans relevé exhaustif "
    + "confirmé, l'absence de fenêtre est une donnée inconnue (couverture), pas un échec. Réserves : "
    + "dimensions inconnues, masques extérieurs non renseignés."),
  regle("PRO-004", "Optimisation des circulations",
    "Limiter les surfaces de couloirs et dégagements. Une circulation indispensable n'est jamais "
    + "considérée comme supprimable ; ne contourne pas les règles d'accès ou de sécurité.", "STRONG_PREFERENCE", 4,
    [p("target_ratio", null, 0.10, 0, 1, "Part de circulation visée (note 100 en deçà)"),
      p("max_ratio", null, 0.25, 0.01, 1, "Part de circulation donnant la note 0"), PASS_SCORE],
    ["surfaces de l'évaluation (moteur)", "facultatif : usages ENTRY / PRIVATE_CIRCULATION"],
    "Ratio = (circulations communes + circulations privatives identifiées) / surface de référence (espaces "
    + "+ circulations de la variante). Note linéaire entre target_ratio (100) et max_ratio (0). Mesure une "
    + "SURFACE ; la distribution des pièces relève de PRO-009 (pas de double pénalité)."),
  regle("PRO-005", "Chambres aménageables",
    "Privilégier des chambres où un lit et une armoire tiennent sans chevaucher murs, obstacles "
    + "confirmés ni zones d'ouverture des portes connues.", "STRONG_PREFERENCE", 4,
    [p("double_bed_w_m", "m", 1.40, 0.5, 3, "Lit double : largeur"),
      p("double_bed_l_m", "m", 1.90, 1, 3, "Lit double : longueur"),
      p("single_bed_w_m", "m", 0.90, 0.5, 2, "Lit simple : largeur"),
      p("single_bed_l_m", "m", 1.90, 1, 3, "Lit simple : longueur"),
      p("wardrobe_depth_m", "m", 0.60, 0.3, 1.2, "Armoire : profondeur"),
      p("wardrobe_length_m", "m", 1.00, 0.4, 3, "Armoire : longueur"),
      p("clearance_m", "m", 0.60, 0.3, 1.2, "Dégagement devant le lit (un grand côté) et l'armoire"),
      p("single_score", "/100", 50, 0, 100, "Note d'une chambre n'accueillant qu'un lit simple"),
      PASS_SCORE],
    ["usages BEDROOM", "portes de la chambre (connues ou projetées)", "obstacles confirmés (poteaux)"],
    "Recherche déterministe (pas 10 cm, deux orientations, lit et armoire contre une paroi) de rectangles "
    + "d'encombrement dans la pièce privée des débattements de portes (disque de rayon = largeur) et des "
    + "poteaux confirmés. 100 = lit double + armoire, single_score = lit simple + armoire, 0 sinon. Sans porte "
    + "connue, une réussite n'est pas certifiée (inconnue) ; un échec reste un échec."),
  regle("PRO-006", "Formes fonctionnelles",
    "Favoriser des espaces compacts, réguliers et exploitables ; une forme irrégulière n'est pas "
    + "nécessairement mauvaise (préférence simple).", "PREFERENCE", 6,
    [p("min_useful_width_m", "m", 0.90, 0.3, 3, "Largeur utile minimale (zones plus étroites = résiduelles)"),
      p("target_compactness", null, 0.70, 0.1, 1, "Compacité donnant la pleine note"), PASS_SCORE],
    ["géométrie des espaces privatifs"],
    "Par espace (indépendant de l'orientation) : compacité = 16·A/P² (carré = 1), convexité = A / A(enveloppe "
    + "convexe), part résiduelle étroite = surface hors ouverture morphologique de rayon min_useful_width_m/2 ; "
    + "note = 100 × (0,4·min(1, compacité/cible) + 0,3·convexité + 0,3·(1 − part étroite)), pondérée par la "
    + "surface. Angles rentrants comptés (information)."),
  regle("PRO-007", "Conservation structurelle",
    "Limiter les interventions sur les éléments porteurs. Mur de nature inconnue : incertitude, jamais "
    + "autorisation ; les interdictions restent gérées par le moteur de contraintes.", "STRONG_PREFERENCE", 2,
    [p("penalty_bearing_opening", "/100", 30, 0, 100, "Pénalité par ouverture dans un porteur confirmé"),
      p("penalty_bearing_removal", "/100", 60, 0, 100, "Pénalité par suppression d'un porteur confirmé"),
      p("penalty_non_bearing", "/100", 5, 0, 100, "Pénalité par intervention sur un mur non porteur"),
      PASS_SCORE],
    ["interventions de la variante (murs supprimés, ouvertures, passages projetés)",
      "nature structurelle confirmée des murs concernés"],
    "Note = 100 − Σ pénalités des interventions sur murs de nature connue ; une intervention sur un mur de "
    + "nature inconnue réduit la couverture (jamais comptée comme sans impact). Longueur supprimée / largeur "
    + "d'ouverture rapportées."),
  regle("PRO-008", "Mutualisation verticale",
    "Favoriser la superposition des pièces humides entre niveaux ; la superposition ne prouve pas le "
    + "raccordement. Aucune génération multi-niveaux.", "STRONG_PREFERENCE", 5,
    [p("alignment_confirmed", "0/1", 0, 0, 1, "1 = niveaux du projet confirmés dans un repère commun"),
      p("target_overlap", null, 0.5, 0, 1, "Part de surface humide superposée donnant la pleine note"),
      PASS_SCORE],
    ["variante(s) d'autres niveaux avec usages humides", "altitudes des niveaux",
      "confirmation de l'alignement des plans (paramètre alignment_confirmed)"],
    "Avec le niveau le plus proche fourni : surface humide superposée / surface humide du niveau. "
    + "Note = 100 × min(1, ratio / target_overlap). Non évaluable sans alignement confirmé, altitudes "
    + "distinctes connues et usages humides sur les deux niveaux."),
  regle("PRO-009", "Organisation fonctionnelle",
    "Favoriser une distribution logique : pièces accessibles depuis l'entrée du lot sans traverser "
    + "une chambre ou une pièce humide. Adjacence ≠ passage.", "STRONG_PREFERENCE", 3,
    [p("penalty_bedroom", "/100", 100, 0, 100, "Pénalité d'un trajet traversant une chambre"),
      p("penalty_wet", "/100", 100, 0, 100, "Pénalité d'un trajet traversant une pièce humide"),
      p("penalty_living", "/100", 25, 0, 100, "Pénalité d'un trajet traversant le séjour"), PASS_SCORE],
    ["passages confirmés et projetés", "usages des espaces du lot", "accès du lot (entrée)"],
    "Graphe des passages EXPLICITES du lot ; espace d'entrée = espace desservi par l'entrée ou la circulation. "
    + "Trajet de moindre pénalité vers chaque pièce ; note du lot = 100 − moyenne des pénalités des pièces "
    + "traversées (bornée). Lots d'un seul espace : sans objet. Pièce inaccessible ou usage inconnu : "
    + "évaluation incomplète."),
  regle("PRO-010", "Équilibre des surfaces",
    "Cohérence des surfaces avec les typologies, selon les seuils de CONFORT du projet (jamais les "
    + "seuils réglementaires) ; une typologie n'est pas validée par sa seule surface.", "STRONG_PREFERENCE", 4,
    [p("tolerance_pct", "%", 15, 0, 100, "Écart sous la cible donnant la note 0"),
      p("bedroom_min_m2", "m²", 9, 0, 50, "Surface de conception minimale d'une chambre"),
      p("living_min_m2", "m²", 16, 0, 80, "Surface de conception minimale d'un séjour"), PASS_SCORE],
    ["surfaces des lots (moteur)", "seuils de confort du projet", "usages LIVING / BEDROOM"],
    "Typologie déduite des USAGES (T1 = séjour seul ; Tn = séjour + n−1 chambres). Note du lot = 70 % écart "
    + "à la cible de confort (100 si ≥ cible, 0 à −tolerance_pct) + 30 % part des pièces aux surfaces de "
    + "conception. Répartition entre lots : coefficient de variation surface/cible (information). Sans usages : "
    + "non évaluable (pas de typologie par la surface seule)."),
];
export const BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r]));

export class ReglagesError extends Error {
  /** type : « ValueError » (paramètre inconnu ou hors bornes) ou « ValidationError » (réglage mal formé). */
  constructor(type, messages) {
    super(messages.join(" ; "));
    this.name = type;
    this.type = type;
    this.messages = messages;
  }
}

const estObjet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const estNombre = (v) => typeof v === "number" && Number.isFinite(v);

/** Validation d'un réglage de règle (RuleSetting : enabled, category, priority, params). */
function validerReglage(s) {
  if (!estObjet(s)) throw new ReglagesError("ValidationError", ["Input should be a valid dictionary or instance of RuleSetting"]);
  const m = [];
  const out = { enabled: true, category: null, priority: null, params: {} };
  for (const [k, v] of Object.entries(s)) {
    if (k === "enabled") {
      if (typeof v !== "boolean") m.push("Input should be a valid boolean");
      else out.enabled = v;
    } else if (k === "category") {
      if (v !== null && !CATEGORIES_PRO.includes(v)) {
        m.push("Input should be 'BLOCKING', 'CONDITIONAL', 'STRONG_PREFERENCE' or 'PREFERENCE'");
      } else out.category = v;
    } else if (k === "priority") {
      if (v === null) out.priority = null;
      else if (!estNombre(v) || typeof v === "boolean" || !Number.isInteger(v)) m.push("Input should be a valid integer");
      else if (v < 1) m.push("Input should be greater than or equal to 1");
      else if (v > 10) m.push("Input should be less than or equal to 10");
      else out.priority = v;
    } else if (k === "params") {
      if (!estObjet(v)) m.push("Input should be a valid dictionary");
      else {
        for (const [pk, pv] of Object.entries(v)) {
          if (!estNombre(pv) || typeof pv === "boolean") m.push("Input should be a valid number");
          else out.params[pk] = pv;
        }
      }
    } else m.push("Extra inputs are not permitted");
  }
  if (m.length) throw new ReglagesError("ValidationError", m);
  return out;
}

const copie = (x) => JSON.parse(JSON.stringify(x));

/**
 * Règles + réglages du projet (valeurs par défaut sinon). Les paramètres sont validés (bornes) :
 * un paramètre inconnu ou hors bornes lève ReglagesError (« ValueError », même message que l'original).
 */
export function effective(settings = {}) {
  const out = [];
  for (const r of RULES) {
    const s = validerReglage(settings[r.id] ?? {});
    const values = Object.fromEntries(r.params.map((x) => [x.name, x.default]));
    for (const [k, v] of Object.entries(s.params)) {
      const pd = r.params.find((x) => x.name === k);
      if (!pd) throw new ReglagesError("ValueError", [`${r.id} : paramètre inconnu « ${k} »`]);
      if (!(pd.min <= v && v <= pd.max)) {
        throw new ReglagesError("ValueError",
          [`${r.id} : ${k} = ${pyFloatRepr(v)} hors bornes [${pyFloatRepr(pd.min)}, ${pyFloatRepr(pd.max)}]`]);
      }
      values[k] = v;
    }
    out.push({ ...copie(r), enabled: s.enabled, category: s.category || r.default_category,
      priority: s.priority || r.default_priority, values });
  }
  return out;
}
