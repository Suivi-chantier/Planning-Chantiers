// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran du relevé technique (tâche 11b) : règles PURES
// reprises de l'interface de Profero Plan (features/survey/SurveyPanel.tsx,
// spaces/ConstraintsSpace.tsx, features/editor/drawing.ts) et du service
// (persistence/validation.level_status, survey.service.readiness).
// Façade : ecranReleve.js. Aucun accès à la base, aucune horloge.
//
// Le calcul vient des modules déjà en ligne : src/Division/releve/ (fiches,
// bilan, bibliothèque, comparaison), src/Division/generateur/ (rapport de
// préparation 3A). Ce fichier ne fait que les assembler pour l'écran.
// ─────────────────────────────────────────────────────────────────────────────
import { FIELDS } from "../../releve/catalogue.mjs";
import { bilanPreparation } from "../../releve/bilan.mjs";
import { ghostRings, LIBRARY_BY_ID, mursDuPlan } from "../../releve/bibliotheque.mjs";
import { comparer, mesurer } from "../../releve/comparaison.mjs";
import { BY_TYPE } from "../../regles/catalogue.mjs";
import { defaultConfig, gammeDe } from "../../regles/gammes.mjs";
import { rapportPreparation } from "../../generateur/generateur.mjs";
import { decouperPdfImapper } from "../../../Renovation/releveImapper.mjs";

// ── Libellés (SurveyPanel.tsx) ───────────────────────────────────────────────
export const STATUT_LIBELLE = Object.freeze({ KNOWN: "Renseigné", TO_CONFIRM: "À confirmer", UNKNOWN: "Inconnu" });
export const APTITUDE_LIBELLE = Object.freeze({
  READY: "prête", READY_WITH_RESERVES: "possible avec réserves", LIMITED: "limitée", NOT_READY: "ne peut pas aboutir",
  NON_CALCULABLE: "non calculable",
});
export const GENERATION_LIBELLE = Object.freeze({ "3A": "Découpes (regroupement)", "3B": "Redécoupage", USAGES: "Affectations d’usages" });
export const CONFIRMATION_LIBELLE = Object.freeze({ CONFIRMED: "Confirmé (vérifié)", OBSERVED: "Observé (constaté, non vérifié)", PROPOSED: "Supposé" });
export const EXISTENCE_LIBELLE = Object.freeze({ EXISTING: "Existant", PLANNED: "Projeté", UNKNOWN: "Inconnu" });

/** Libellé d'une option de liste (SurveyPanel : « 1948_1974 » → « 1948 1974 », minuscules). */
export const libelleOption = (o) => String(o).replace(/_/g, " ").toLowerCase();

// ── Saisie d'un champ (FieldInput de SurveyPanel.tsx) ────────────────────────
/**
 * Nouvelle saisie { value, status } quand la valeur change : vide = inconnu ;
 * sinon « à confirmer » reste « à confirmer », tout le reste devient « renseigné ».
 */
export function saisirValeur(courant, valeur) {
  const vide = valeur === null || valeur === undefined || valeur === "";
  return { value: vide ? null : valeur, status: vide ? "UNKNOWN" : courant?.status === "TO_CONFIRM" ? "TO_CONFIRM" : "KNOWN" };
}

/** Texte saisi → valeur d'un champ nombre (virgule acceptée ; illisible → NaN, refusé à l'enregistrement). */
export const lireNombre = (texte) => (texte === "" ? null : Number(String(texte).replace(",", ".")));

/** Valeur affichée d'un champ : saisie en cours, sinon fiche enregistrée, sinon inconnue. */
export function valeurChamp(brouillon, enregistre, cle) {
  return brouillon[cle] ?? enregistre[cle] ?? { value: null, status: "UNKNOWN" };
}

/** Brouillon d'une rubrique réparti par fiche (bâtiment / niveau), comme SurveyPanel.save. */
export function repartirBrouillon(brouillon) {
  const out = { BUILDING: {}, LEVEL: {} };
  for (const [k, v] of Object.entries(brouillon || {})) {
    const f = FIELDS[k];
    if (f) out[f.scope][k] = v;
  }
  return out;
}

// ── Statut de validation d'un niveau (validation.level_status) ───────────────
/**
 * `validations` : lignes de division_validations_niveau du niveau, la plus récente d'abord ;
 * `version` : version courante du plan (ligne de division_versions_plan) ou null.
 */
export function statutNiveau(validations, version) {
  if (!version) return null;
  const etat = version.version_etat ?? version.version;
  const derniere = (type) => (validations || []).find((v) => v.type === type) || null;
  const courante = (v) => Boolean(v && v.statut !== "REFUSED" && v.version_etat === etat);
  const statut = (v) => (courante(v) ? v.statut : v && v.statut !== "REFUSED" ? "STALE" : v ? v.statut : "NONE");
  const g = derniere("GEOMETRY");
  const t = derniere("TECHNICAL");
  return {
    plan_version: version.version, state_version: etat,
    geometry: { status: statut(g), validated_version: g ? g.version_plan : null },
    technical: { status: statut(t), validated_version: t ? t.version_plan : null },
    available_for_generator: courante(g), technically_validated: courante(t),
  };
}

// ── Bilan de préparation ─────────────────────────────────────────────────────
export const MSG_MODE_B = "Le redécoupage (mode B) n'est pas encore disponible dans l'application : aptitude non calculable.";
export const MSG_USAGES = "Les affectations d'usages dépendent du redécoupage (mode B), pas encore disponible : aptitude non calculable.";
export const MSG_REGLES = "Règles Profero non évaluables : non calculées (elles s'évaluent sur une découpe du redécoupage, pas encore disponible).";
const BLOCAGE_USAGES = "Une découpe (variante) du niveau";

/** Niveau au format du moteur 3A (BuildingLevel de Profero Plan). */
export function niveauGenerateur(niveau, version) {
  const n = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
  return { level_id: niveau.id, label: niveau.libelle ?? null, elevation_m: n(niveau.altitude_m),
    ceiling_height_m: n(niveau.hsp_m), plan_version: version.version, state_version: version.version_etat ?? version.version };
}

/**
 * Bilan d'un niveau (readiness de Profero Plan) à partir des lectures de l'écran.
 * - rapport de préparation 3A : celui du générateur (paramètres par défaut, gamme Équilibrée des réglages de l'étude) ;
 * - variante et règles PRO : mode B pas encore disponible → non transmis (l'écran l'affiche « non calculable »).
 * `niveau` : ligne division_niveaux ; `version` : version courante du plan (avec `etat`) ou null ;
 * `fiches` : { niveau, batiment } (vues de fiche) ; `configGammes` : config enregistrée ou null (défaut du moteur).
 */
export function calculerBilan({ niveau, nbNiveaux, fiches, version, validations, configGammes = null }) {
  const plan = version ? version.etat : null;
  const statut = statutNiveau(validations, version);
  let preparation = null;
  let erreurPreparation = null;
  if (plan) {
    try {
      preparation = rapportPreparation(plan, niveauGenerateur(niveau, version), statut, {},
        gammeDe(configGammes || defaultConfig(), "EQUILIBREE"));
    } catch (e) {
      erreurPreparation = e?.message || String(e);
    }
  }
  const n = (v) => (v === null || v === undefined ? null : Number(v));
  const bilan = bilanPreparation({
    niveau: { id: niveau.id, label: niveau.libelle, elevation_m: n(niveau.altitude_m), ceiling_height_m: n(niveau.hsp_m),
      floor_thickness_m: n(niveau.epaisseur_plancher_m) },
    nbNiveaux, ficheNiveau: fiches.niveau, ficheBatiment: fiches.batiment, plan, statutGeometrie: statut,
    preparation, reglesNonEvaluables: [], aVariante: false,
  });
  return { bilan, statut, preparation, erreurPreparation };
}

/**
 * Aptitudes telles que l'écran les montre : 3A calculée (rapport de préparation réel), 3B et usages
 * « non calculable » tant que le mode B n'est pas en service. Jamais « prête » sans calcul.
 */
export function aptitudesAffichees(bilan, { erreurPreparation = null } = {}) {
  const a3 = bilan.aptitude["3A"];
  return [
    erreurPreparation
      ? { cle: "3A", statut: "NON_CALCULABLE", explication: `Rapport de préparation impossible : ${erreurPreparation}` }
      : { cle: "3A", statut: a3.status, explication: a3.explanation },
    { cle: "3B", statut: "NON_CALCULABLE", explication: MSG_MODE_B },
    { cle: "USAGES", statut: "NON_CALCULABLE", explication: MSG_USAGES },
  ].map((x) => ({ ...x, libelle: GENERATION_LIBELLE[x.cle], etat: APTITUDE_LIBELLE[x.statut] }));
}

/** Suggestions du bilan sans ce qui dépend du mode B (variante supposée absente) : ordre du bilan conservé. */
export function suggestionsAffichees(bilan) {
  return bilan.suggestions.filter((s) => s.action !== BLOCAGE_USAGES)
    .map((s) => ({ ...s, unlocks: s.unlocks.filter((u) => u !== "3B" && u !== "USAGES") }));
}

// ── Équipements (contraintes du plan) ────────────────────────────────────────
/** Le type du référentiel a-t-il un champ d'existence (existant / projeté) ? */
export const aExistence = (type) => Boolean(BY_TYPE[type]?.has_existence);
export const symboleType = (type) => BY_TYPE[type]?.symbol ?? type;
export const libelleType = (type) => BY_TYPE[type]?.label ?? type;

/**
 * Murs pour l'accrochage des portes, fenêtres et entrées : emprise `footprint_m` (murs reconstruits, comme
 * Profero Plan) ; à défaut, contour du mur quand c'est un quadrilatère (murs d'un relevé iMapper, lus par
 * leur calque : Profero Plan ne les proposait pas à l'accrochage, faute d'emprise). Rien d'autre n'est déduit.
 */
export function mursAccrochage(objets) {
  const murs = mursDuPlan(objets);
  return murs.map((m) => {
    if (m.fp.length >= 4) return m;
    const o = objets[m.id];
    const anneau = o?.kind === "POLYGON" ? o.geometry?.coordinates?.[0] || [] : [];
    const pts = anneau.length && anneau[0][0] === anneau[anneau.length - 1][0] && anneau[0][1] === anneau[anneau.length - 1][1] ? anneau.slice(0, -1) : anneau;
    return pts.length === 4 ? { id: m.id, fp: pts } : m;
  });
}

/** Contraintes localisées du plan, dessinées par-dessus (anneaux d'aperçu + symbole). */
export function equipementsDuPlan(etat) {
  return Object.entries(etat?.constraints || {}).filter(([, c]) => c.geometry)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, c]) => {
      const anneaux = ghostRings(c.geometry, 0.18);
      return { id, type: c.type, symbole: symboleType(c.type), libelle: libelleType(c.type), confirmation: c.confirmation,
        existence: c.existence ?? null, anneaux, ancre: anneaux[0]?.[0] ?? null };
    });
}

/** Aperçu d'un placement (non enregistré) : anneaux et libellé (ConstraintsSpace.tsx). */
export function dessinApercu(apercu) {
  if (!apercu) return null;
  const anneaux = ghostRings(apercu.geometry);
  return { anneaux, ancre: anneaux[0]?.[0] ?? null, libelle: `Aperçu : ${LIBRARY_BY_ID[apercu.itemId]?.label ?? apercu.type}` };
}

/** Coordonnées d'un aperçu, abrégées comme Profero Plan (120 caractères). */
export const coordonneesAbregees = (g) => JSON.stringify(g.coordinates).slice(0, 120);

/**
 * Géométrie tracée (buildGeometry de drawing.ts) : points successifs identiques ignorés ;
 * ligne ≥ 2 points, surface ≥ 3 points (fermée) ; sinon null (aucune géométrie devinée).
 */
export function geometrieTracee(placement, pts) {
  const p = (pts || []).filter((q, i) => i === 0 || q[0] !== pts[i - 1][0] || q[1] !== pts[i - 1][1]);
  if (placement === "line") return p.length >= 2 ? { type: "LineString", coordinates: [...p] } : null;
  if (placement === "polygon") {
    if (p.length < 3) return null;
    const anneau = [...p];
    const [f, l] = [anneau[0], anneau[anneau.length - 1]];
    if (f[0] !== l[0] || f[1] !== l[1]) anneau.push(f);
    return { type: "Polygon", coordinates: [anneau] };
  }
  return null;
}

// ── Comparaison aux métrés (rapport PDF iMapper) ─────────────────────────────
/**
 * Pièces du plan à comparer (t29_compare.py) : pièces fermées, dans l'ordre des identifiants.
 * `ref` = identifiant de l'objet du plan (le calque ne distingue pas les pièces d'un relevé iMapper).
 */
export function piecesMesurees(etat) {
  return Object.keys(etat?.objects || {}).sort()
    .map((id) => [id, etat.objects[id]])
    .filter(([, o]) => o.element_type === "ROOM" && o.kind === "POLYGON" && o.geometry)
    .map(([id, o]) => {
      const [per, cotes] = mesurer(o.geometry.coordinates[0]);
      return { ref: id, group: o.properties?.plan_group ?? null, area_m2: o.area_m2, perimeter_mm: per, edges_mm: cotes };
    });
}

/**
 * Pièces d'un PDF iMapper « pour les devis » (une ou toutes les pièces) à partir des mots de chaque page
 * (pdf.js) : lecture de src/Renovation/releveImapper.mjs (decouperPdfImapper), plus le numéro de plan
 * (« Plan #N — Pièce #M ») quand le pied de page l'écrit. → [{ nom, lecture }].
 */
export function lecturesDepuisPages(nom, pagesMots) {
  const pieces = decouperPdfImapper(pagesMots);
  return pieces.map((p) => {
    const texte = (pagesMots[p.page] || []).map((m) => m.str).join(" ");
    const plan = /Plan\s*#\s*(\d+)/.exec(texte);
    return { nom: pieces.length > 1 ? `${nom} — pièce #${p.lecture.piece_num ?? p.page + 1}` : nom,
      lecture: { ...p.lecture, plan_num: plan ? Number(plan[1]) : null } };
  });
}

/**
 * Pièces d'un fichier de référence JSON (t29_extract_pdf_reference.py de Profero Plan :
 * { rooms: [{ plan, room, area_m2, perimeter_mm, walls_mm }] }) → [{ nom, lecture }].
 */
export function lecturesDepuisJson(nom, json) {
  const rooms = Array.isArray(json?.rooms) ? json.rooms : [];
  return rooms.map((r) => ({ nom: `${nom} — pièce #${r.room}`, lecture: { piece_num: r.room ?? null, plan_num: r.plan ?? null,
    aire_m2: r.area_m2 ?? null, perimetre_mm: r.perimeter_mm ?? null,
    murs: (Array.isArray(r.walls_mm) ? r.walls_mm : []).map((x) => ({ type: "Mur", longueur_mm: x })) } }));
}

/** Plan d'une pièce du rapport : « Plan #N » s'il est écrit, sinon « non indiqué ». */
export const PLAN_NON_INDIQUE = "non indiqué";

/**
 * Pièces de référence lues dans les PDF iMapper (lirePdfImapper / decouperPdfImapper de
 * src/Renovation/releveImapper.mjs) : une ligne par pièce complète (aire, périmètre, murs).
 * `lectures` : [{ nom, lecture: { piece_num, plan_num, aire_m2, perimetre_mm, murs } }].
 * → { reference: [{ plan, room, area_m2, perimeter_mm, walls_mm }], ignores: [nom] }.
 */
export function referenceDepuisPdf(lectures) {
  const reference = [];
  const ignores = [];
  for (const { nom, lecture: l } of lectures || []) {
    const murs = (l?.murs || []).filter((m) => m.type === "Mur" && Number.isFinite(m.longueur_mm)).map((m) => m.longueur_mm);
    if (!l || l.piece_num == null || l.aire_m2 == null || l.perimetre_mm == null || !murs.length) { ignores.push(nom); continue; }
    reference.push({ plan: l.plan_num ?? PLAN_NON_INDIQUE, room: l.piece_num, area_m2: l.aire_m2, perimeter_mm: l.perimetre_mm, walls_mm: murs });
  }
  reference.sort((a, b) => String(a.plan).localeCompare(String(b.plan)) || a.room - b.room);
  return { reference, ignores };
}

/** Comparaison des pièces du plan aux métrés (comparer de src/Division/releve/) → résultat ou { erreur }. */
export function comparerAuxMetres(etat, reference) {
  const mesurees = piecesMesurees(etat);
  if (!mesurees.length) return { erreur: "Aucune pièce fermée sur ce plan : rien à comparer." };
  if (!reference.length) return { erreur: "Aucune pièce lisible dans le rapport de métrés." };
  return { resultat: comparer(mesurees, reference), nbPieces: mesurees.length };
}
