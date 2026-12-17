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
import { statutNiveau } from "../../niveaux/validationNiveau.mjs";
import { contexteNiveau } from "../../releve/rattachement.mjs";
import { construireEnvironnement } from "../../redecoupage/contexte.mjs";
import { entreesBilanModeB } from "../../redecoupage/bilanModeB.mjs";
import { etatDepuisBase } from "../../redecoupage/etatBase.mjs";
import { libelleBibliotheque, libelleDebloque, libelleEquipement, symboleEquipement, traduireTexte } from "../vocabulaire.mjs";

// ── Libellés (SurveyPanel.tsx) ───────────────────────────────────────────────
// États des fiches, options des listes : table des libellés d'affichage (../vocabulaire.mjs, tâche 6),
// reprise ici telle quelle (mêmes objets) pour la visite terrain Invest.
export { STATUT_LIBELLE, LIBELLES_OPTIONS, libelleOption } from "../vocabulaire.mjs";
export const APTITUDE_LIBELLE = Object.freeze({
  READY: "prête", READY_WITH_RESERVES: "possible avec réserves", LIMITED: "limitée", NOT_READY: "ne peut pas aboutir",
  NON_CALCULABLE: "non calculable",
});
export const GENERATION_LIBELLE = Object.freeze({ "3A": "Découpes (regroupement)", "3B": "Redécoupage", USAGES: "Affectations d’usages" });
export const CONFIRMATION_LIBELLE = Object.freeze({ CONFIRMED: "Confirmé (vérifié)", OBSERVED: "Observé (constaté, non vérifié)", PROPOSED: "Supposé" });
export const EXISTENCE_LIBELLE = Object.freeze({ EXISTING: "Existant", PLANNED: "Projeté", UNKNOWN: "Inconnu" });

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

// ── Statut de validation d'un niveau ─────────────────────────────────────────
// Le statut (Géométrie / Technique) est celui de la tâche 7 (niveaux/validationNiveau.mjs,
// level_status de Profero Plan) : même chiffre = même service, aucun doublon ici.

// ── Bilan de préparation ─────────────────────────────────────────────────────
export const MSG_MODE_B = "Aucun redécoupage pour ce niveau : aptitude non calculable tant qu'aucune variante n'existe (onglet « Découpe » : « Modifier la distribution » ou « Lancer le redécoupage »).";
export const MSG_USAGES = "Variantes du niveau illisibles : aptitude des usages des pièces non calculable.";
export const AIDE_USAGES = "Créez une copie de travail d'un scénario retenu dans l'onglet « Usages ».";
export const MSG_REGLES = "Règles Profero : calcul impossible";
const BLOCAGE_USAGES = "Une découpe (variante) du niveau";

/**
 * Étage d'un niveau pour les moteurs : { floor_index } s'il est connu (entier), sinon {} (clé absente).
 * Préparation des données à l'ENTRÉE des moteurs : l'étage ne sert qu'à ordonner les niveaux quand
 * l'altitude est inconnue (règle « Mutualisation verticale ») ; il n'est jamais converti en mètres.
 * Clé absente quand l'étage est inconnu : les entrées restent alors identiques à celles d'avant.
 */
export function etageMoteur(niveau) {
  const e = niveau?.etage;
  return e !== null && e !== undefined && e !== "" && Number.isInteger(Number(e)) ? { floor_index: Number(e) } : {};
}

/** Niveau au format du moteur 3A (BuildingLevel de Profero Plan). */
export function niveauGenerateur(niveau, version) {
  const n = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
  return { level_id: niveau.id, label: niveau.libelle ?? null, elevation_m: n(niveau.altitude_m),
    ceiling_height_m: n(niveau.hsp_m), plan_version: version.version, state_version: version.version_etat ?? version.version,
    ...etageMoteur(niveau) };
}

/**
 * Entrées « mode B » du bilan (_latest_variant, _rules_not_evaluable de Profero Plan), via redecoupage/bilanModeB.mjs :
 * - sans variante du niveau : règles PRO évaluées sur le plan sans affectation (paramètres de redécoupage par défaut,
 *   gamme Équilibrée, poids de score des réglages) ;
 * - avec variante : sur sa révision courante, environnement de la variante (version du plan et paramètres enregistrés).
 * `modeB` : lecture de lireEntreesModeB ; `niveaux` / `fichesNiveaux` : niveaux de l'étude et fiches en vigueur
 * (rattachements du level_context).
 */
export function entreesModeB({ niveau, version, statut, fiches, configGammes, modeB, niveaux = [], fichesNiveaux = {} }) {
  if (!version || !modeB) return { aVariante: false, reglesNonEvaluables: [] };
  const cfg = configGammes || defaultConfig();
  const survey = contexteNiveau({ levelId: niveau.id, ficheNiveau: fiches.niveau, ficheBatiment: fiches.batiment,
    niveaux: niveaux.map((n) => ({ id: n.id, elevation_m: n.altitude_m, alignment: fichesNiveaux[n.id]?.alignment ?? null })) });
  const { variante, revision, planVariante } = modeB;
  const generation = (variante && variante.parametres && variante.parametres.generation) || {};
  const pv = variante ? planVariante : version;
  const env = construireEnvironnement(pv.etat, niveauGenerateur(niveau, pv), statut, generation,
    gammeDe(cfg, generation.tier || "EQUILIBREE"), survey);
  const altitude = (id) => { const n = niveaux.find((x) => x.id === id); return n && n.altitude_m != null ? Number(n.altitude_m) : null; };
  const etage = (id) => etageMoteur(niveaux.find((x) => x.id === id));
  return entreesBilanModeB({
    aPlan: true,
    variantes: variante ? [{ id: variante.id, created_at: variante.created_at, rank: variante.rang, label: variante.libelle }] : [],
    revisionCourante: revision ? { state: etatDepuisBase(revision.etat), evaluation: revision.evaluation } : null,
    env, poids: generation.weights || cfg.score_weights || {}, reglagesPro: modeB.reglagesPro || {},
    autres: (modeB.autres || []).map((a) => ({ elevation_m: altitude(a.niveauId), state: etatDepuisBase(a.revision.etat), level_id: a.niveauId, ...etage(a.niveauId) })),
  });
}

/**
 * Bilan d'un niveau (readiness de Profero Plan) à partir des lectures de l'écran.
 * - rapport de préparation 3A : celui du générateur (paramètres par défaut, gamme Équilibrée des réglages de l'étude) ;
 * - variante et règles PRO non évaluables : entreesModeB (redecoupage/bilanModeB.mjs), comme l'original.
 * `niveau` : ligne division_niveaux ; `version` : version courante du plan (avec `etat`) ou null ;
 * `fiches` : { niveau, batiment } (vues de fiche) ; `configGammes` : config enregistrée ou null (défaut du moteur).
 */
export function calculerBilan({ niveau, nbNiveaux, fiches, version, validations, configGammes = null, modeB = null, niveaux = [], fichesNiveaux = {} }) {
  const plan = version ? version.etat : null;
  const statut = statutNiveau(version, validations);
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
  let entrees = { aVariante: false, reglesNonEvaluables: [] };
  let erreurRegles = null;
  try {
    entrees = entreesModeB({ niveau, version, statut, fiches, configGammes, modeB, niveaux, fichesNiveaux });
  } catch (e) {
    erreurRegles = e?.message || String(e);
    // règles non évaluables en échec : l'existence d'une variante reste connue (lecture faite)
    entrees = { aVariante: Boolean(plan && modeB && modeB.variante), reglesNonEvaluables: [] };
  }
  // variantes non lues (modeB absent alors qu'un plan existe) : existence inconnue, jamais « aucune »
  const aVariante = plan && !modeB ? null : entrees.aVariante;
  const n = (v) => (v === null || v === undefined ? null : Number(v));
  const bilan = bilanPreparation({
    niveau: { id: niveau.id, label: niveau.libelle, elevation_m: n(niveau.altitude_m), ceiling_height_m: n(niveau.hsp_m),
      floor_thickness_m: n(niveau.epaisseur_plancher_m), ...etageMoteur(niveau) },
    nbNiveaux, ficheNiveau: fiches.niveau, ficheBatiment: fiches.batiment, plan, statutGeometrie: statut,
    preparation, reglesNonEvaluables: entrees.reglesNonEvaluables, aVariante: Boolean(aVariante),
  });
  return { bilan, statut, preparation, erreurPreparation, erreurRegles, aVariante };
}

/**
 * Aptitudes telles que l'écran les montre : 3A calculée (rapport de préparation réel). 3B : calculée par le bilan
 * quand une variante de redécoupage existe pour le niveau ; sinon « non calculable ». Affectations d'usages (écran
 * « Usages », tâche 16) : toujours calculées par le bilan (sans variante : « ne peut pas aboutir », avec l'aide
 * pour en créer une) ; « non calculable » seulement si l'existence d'une variante est inconnue (aVariante null).
 * Jamais « prête » sans calcul.
 */
export function aptitudesAffichees(bilan, { erreurPreparation = null, aVariante = false } = {}) {
  const a = bilan.aptitude;
  const calculee = (cle) => ({ cle, statut: a[cle].status, explication: a[cle].explanation });
  return [
    erreurPreparation
      ? { cle: "3A", statut: "NON_CALCULABLE", explication: `Rapport de préparation impossible : ${erreurPreparation}` }
      : calculee("3A"),
    aVariante ? calculee("3B") : { cle: "3B", statut: "NON_CALCULABLE", explication: MSG_MODE_B },
    aVariante === null || aVariante === undefined ? { cle: "USAGES", statut: "NON_CALCULABLE", explication: MSG_USAGES }
      : aVariante ? calculee("USAGES") : { ...calculee("USAGES"), aide: AIDE_USAGES },
  ].map((x) => ({ ...x, libelle: GENERATION_LIBELLE[x.cle], etat: APTITUDE_LIBELLE[x.statut] }));
}

/**
 * Largeur CSS d'une barre de complétude (0 à 1 → « 0% » à « 100% »). Sans espace : « 0 % » est une largeur
 * invalide, ignorée par le navigateur, et la barre s'affichait pleine (vide présenté comme plein).
 */
export function largeurBarre(x) {
  const n = Number.isFinite(x) ? Math.min(100, Math.max(0, Math.round(x * 100))) : 0;
  return `${n}%`;
}

/**
 * Libellé affiché d'un complément prioritaire. Le bilan (comme Profero Plan, réponses de référence comprises)
 * remplace « Aucun » à l'intérieur de « Aucune » et produit « Renseigner :e chute EU/EV confirmée » : la sortie
 * du module reste identique aux références, le texte est corrigé ici, à l'affichage seulement.
 */
export const libelleSuggestion = (action) => String(action).replace(/^Renseigner :e /, "Renseigner : ");

/**
 * Compléments prioritaires tels que l'écran les liste : texte corrigé (libelleSuggestion) puis mis en langage
 * métier (traduireTexte), une seule ligne par texte (le bilan peut produire « Renseigner : chute EU/EV confirmée »
 * et « Renseigner : Chute EU/EV confirmée », deux compléments distincts pour lui : ils sont regroupés à
 * l'affichage, ce qu'ils débloquent est réuni). Ordre du bilan conservé ; la sortie du bilan ne change pas.
 * → [{ texte, unlocks, debloque }].
 */
export function suggestionsRegroupees(suggestions) {
  const out = new Map();
  for (const s of suggestions || []) {
    const texte = traduireTexte(libelleSuggestion(s.action));
    const cle = texte.toLowerCase();
    const cur = out.get(cle);
    if (cur) cur.unlocks = [...new Set([...cur.unlocks, ...s.unlocks])];
    else out.set(cle, { texte, unlocks: [...s.unlocks] });
  }
  return [...out.values()].map((x) => ({ ...x, debloque: libelleDebloque(x.unlocks) }));
}

/**
 * Texte d'une valeur vide dans une fiche A–F (une seule commande par question, tâche 6 : la valeur, plus la case
 * « à confirmer »). Vide = « Inconnu ». Si la fiche enregistrée dit « Connu » alors que la valeur est vide (ancienne
 * saisie), le texte le dit : un vide n'est jamais présenté comme une donnée.
 */
export const libelleValeurVide = (statut) => (statut === "KNOWN" ? "Inconnu (marqué « connu » sans valeur)" : "Inconnu");

/**
 * Case « à confirmer » d'une question des fiches A–F → nouvelle saisie { value, status }. Cochée : « À confirmer »
 * (avec ou sans valeur, comme l'ancien choix d'état) ; décochée : « Connu » si une valeur est saisie, sinon « Inconnu ».
 * Les trois états restent atteignables et visibles.
 */
export function basculerAConfirmer(courant, coche) {
  const value = courant?.value ?? null;
  const vide = value === null || value === "" || (Array.isArray(value) && !value.length);
  return { value, status: coche ? "TO_CONFIRM" : vide ? "UNKNOWN" : "KNOWN" };
}

/**
 * Suggestions du bilan. Avec variante : telles quelles. Sans variante : sans les mentions 3B (aptitude non
 * calculable) ; « Une découpe (variante) du niveau » et les mentions des usages restent (aptitude calculée). Variantes
 * illisibles (aVariante null) : sans les mentions 3B ni usages. Ordre du bilan conservé.
 */
export function suggestionsAffichees(bilan, { aVariante = false } = {}) {
  if (aVariante) return bilan.suggestions;
  const inconnu = aVariante === null || aVariante === undefined;
  return bilan.suggestions.filter((s) => !inconnu || s.action !== BLOCAGE_USAGES)
    .map((s) => ({ ...s, unlocks: s.unlocks.filter((u) => u !== "3B" && (!inconnu || u !== "USAGES")) }));
}

// ── Équipements (contraintes du plan) ────────────────────────────────────────
/** Le type du référentiel a-t-il un champ d'existence (existant / projeté) ? */
export const aExistence = (type) => Boolean(BY_TYPE[type]?.has_existence);
export const symboleType = (type) => symboleEquipement(type) ?? type;
export const libelleType = (type) => libelleEquipement(type) ?? type;

/**
 * Murs pour l'accrochage des portes, fenêtres et entrées : emprise `footprint_m` (murs reconstruits, comme
 * Profero Plan) ; à défaut, contour du mur quand c'est un quadrilatère (murs d'un relevé iMapper, lus par
 * leur calque : Profero Plan ne les proposait pas à l'accrochage, faute d'emprise). Rien d'autre n'est déduit.
 * Décision de François (09/12/2026) : « Garder » cet accrochage sur les contours de murs à 4 côtés d'un
 * relevé iMapper (sans lui, aucune entrée ne peut être posée sur un relevé iMapper).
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
  return { anneaux, ancre: anneaux[0]?.[0] ?? null, libelle: `Aperçu : ${LIBRARY_BY_ID[apercu.itemId] ? libelleBibliotheque(LIBRARY_BY_ID[apercu.itemId]) : apercu.type}` };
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
