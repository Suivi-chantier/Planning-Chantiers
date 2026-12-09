// Relevé technique : catalogue des rubriques A à F — réécriture de app/survey/catalog.py de Profero Plan.
//
// Ce catalogue ne remplace PAS le référentiel des contraintes : les éléments localisés (équipements,
// ouvertures, structure, hauteurs) restent des CONTRAINTES du plan (versionnées, annulables). Il ne
// contient que les informations non localisées du bâtiment ou du niveau, chacune avec un statut
// explicite : KNOWN (renseignée), TO_CONFIRM (à confirmer), UNKNOWN (inconnue). Une valeur absente est
// inconnue ; elle n'est jamais une autorisation.
//
// `essential_for` : générations ou règles pour lesquelles la donnée est indispensable (bilan de préparation).
// Module pur : aucune base, aucune horloge.

export const SURVEY_VERSION = "1.0.0";
export const STATUSES = Object.freeze(["KNOWN", "TO_CONFIRM", "UNKNOWN"]);
export const SCOPES = Object.freeze(["BUILDING", "LEVEL"]);

const champ = (key, label, scope, kind, { unit = null, options = [], essential_for = [], help = "" } = {}) =>
  Object.freeze({ key, label, scope, kind, unit, options: Object.freeze([...options]),
    essential_for: Object.freeze([...essential_for]), help });

const rubrique = (key, title, fields) => Object.freeze({ key, title, fields: Object.freeze(fields) });

export const SECTIONS = Object.freeze([
  rubrique("A", "Bâtiment et caractéristiques générales", [
    champ("building_type", "Type de bâtiment", "BUILDING", "enum",
      { options: ["IMMEUBLE_COLLECTIF", "MAISON", "LOCAL_COMMERCIAL", "BUREAUX", "MIXTE", "AUTRE"], essential_for: ["3A"] }),
    champ("construction_period", "Époque de construction", "BUILDING", "enum",
      { options: ["AVANT_1948", "1948_1974", "1975_2000", "APRES_2000"] }),
    champ("ownership", "Régime de propriété", "BUILDING", "enum", { options: ["MONOPROPRIETE", "COPROPRIETE", "AUTRE"],
      help: "Copropriété : parties communes et règlement à vérifier." }),
    champ("levels_count", "Nombre de niveaux", "BUILDING", "number"),
    champ("heritage_protection", "Protection patrimoniale (ABF, PLU)", "BUILDING", "bool"),
    champ("altimetric_reference", "Référentiel altimétrique", "BUILDING", "enum", { options: ["NGF", "RELATIF_RDC"],
      essential_for: ["3D"], help: "Altitudes des niveaux et des réseaux exprimées dans ce référentiel." }),
  ]),
  rubrique("B", "Géométrie, hauteurs et altimétries", [
    champ("variable_heights", "Hauteurs variables (rampants, soupentes)", "LEVEL", "bool"),
    champ("floor_level_differences", "Différences de niveau de plancher", "LEVEL", "bool"),
    champ("survey_tolerance_m", "Précision du relevé", "LEVEL", "number", { unit: "m" }),
  ]),
  rubrique("C", "Structure, ouvertures et accès", [
    champ("floor_structure", "Nature du plancher", "LEVEL", "enum", { options: ["BOIS", "BETON", "METAL", "VOUTAINS", "AUTRE"] }),
    champ("bearing_walls_identified", "Murs porteurs identifiés (relevé complet)", "LEVEL", "bool", { essential_for: ["3B"] }),
    champ("windows_survey_complete", "Relevé des fenêtres exhaustif", "LEVEL", "bool", { essential_for: ["PRO-003"],
      help: "Oui = toute pièce sans fenêtre relevée en est réellement dépourvue (utilisé par PRO-003)." }),
    champ("facade_changes_possible", "Modifications de façade envisageables", "BUILDING", "enum", { options: ["OUI", "NON", "A_ETUDIER"] }),
  ]),
  rubrique("D", "Plomberie, alimentation et évacuations", [
    champ("drainage_system", "Réseau d'évacuation", "BUILDING", "enum", { options: ["SEPARATIF", "UNITAIRE"] }),
    champ("stacks_survey_complete", "Chutes EU/EV toutes relevées", "LEVEL", "bool", { essential_for: ["PRO-002"] }),
    champ("connection_altitudes_known", "Altitudes de raccordement connues", "LEVEL", "bool", { essential_for: ["PRO-002"] }),
    champ("water_pressure_ok", "Pression d'eau suffisante", "BUILDING", "bool"),
  ]),
  rubrique("E", "Électricité, ventilation, chauffage, gaz et réseaux", [
    champ("heating", "Chauffage", "BUILDING", "enum", { options: ["COLLECTIF", "INDIVIDUEL_GAZ", "INDIVIDUEL_ELEC", "PAC", "AUTRE", "AUCUN"] }),
    champ("ventilation", "Ventilation", "BUILDING", "enum", { options: ["VMC_SIMPLE_FLUX", "VMC_DOUBLE_FLUX", "NATURELLE", "AUCUNE"] }),
    champ("gas_present", "Présence de gaz", "BUILDING", "bool"),
    champ("electrical_supply", "Alimentation électrique", "BUILDING", "enum", { options: ["MONOPHASE", "TRIPHASE"] }),
    champ("individual_meters_possible", "Comptages individuels possibles", "BUILDING", "bool"),
  ]),
  rubrique("F", "Objectifs de division et contraintes du projet", [
    champ("target_typologies", "Typologies visées", "LEVEL", "multi", { options: ["T1", "T2", "T3", "T4+"], essential_for: ["USAGES"] }),
    champ("target_units", "Nombre de logements visé", "LEVEL", "number", { essential_for: ["3A"] }),
    champ("preserve_notes", "Éléments à conserver", "LEVEL", "text"),
    champ("copro_constraints", "Contraintes de copropriété / urbanisme", "BUILDING", "text"),
  ]),
]);

/** Champs par clé (ordre des rubriques). */
export const FIELDS = Object.freeze(Object.fromEntries(SECTIONS.flatMap((s) => s.fields.map((f) => [f.key, f]))));
export const estChamp = (key) => Object.prototype.hasOwnProperty.call(FIELDS, key);

/** Catalogue tel que l'API de Profero Plan le renvoie (GET /api/catalog/survey). */
export function catalogDict() {
  return {
    version: SURVEY_VERSION, statuses: [...STATUSES], sections: SECTIONS.map((s) => ({
      key: s.key, title: s.title, fields: s.fields.map((f) => ({
        key: f.key, label: f.label, scope: f.scope, kind: f.kind, unit: f.unit, options: [...f.options],
        essential_for: [...f.essential_for], help: f.help,
      })),
    })),
  };
}

/** Champs d'une portée (BUILDING ou LEVEL), regroupés par rubrique — pour l'écran de saisie. */
export function champsDeLaPortee(portee) {
  return SECTIONS.map((s) => ({ key: s.key, title: s.title, fields: s.fields.filter((f) => f.scope === portee) }))
    .filter((s) => s.fields.length);
}
