// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — générations, scénarios, lots, sélections (mode A),
// variantes et révisions (mode B, usages).
//
// Les écritures sur plusieurs tables passent par des fonctions de la base
// (security invoker : droits de l'appelant), pour être tout ou rien :
//   division_enregistrer_generation(génération, scénarios avec leurs lots)
//   division_creer_variante(variante, première révision)
//   division_ajouter_revision(variante, version attendue, révision)
// Un scénario ne modifie jamais le plan source : rien ici n'écrit dans
// division_versions_plan.
// ─────────────────────────────────────────────────────────────────────────────
import { executer, estConflit } from "./commun.js";

const COLS_GENERATION = "id, etude_id, niveau_id, version_plan, version_etat, version_generateur, parametres, statut, exhaustive, preparation, diagnostics, duree_ms, cree_par, created_at";
const COLS_SCENARIO = "id, etude_id, generation_id, niveau_id, rang, libelle, empreinte, statut, provisoire, nb_logements, surfaces, score, circulations, non_affectes, modifications, problemes, bloquants, reserves, created_at";
const COLS_LOT = "id, scenario_id, stable_id, libelle, typologie, geometrie, surface_m2, pieces, acces, refs_contraintes, modifications, problemes, etat_validation";
const COLS_VARIANTE = "id, etude_id, niveau_id, scenario_source_id, version_plan, version_etat, libelle, origine, lot_generation_id, rang, parametres, gabarit, version, revision_courante, pile_retablir, revision_enregistree, cree_par, created_at, updated_at";
const COLS_REVISION = "id, variante_id, revision, revision_parent, operation, etat, evaluation, problemes, base, cree_par, created_at";
const MSG_VARIANTE = "La variante a changé entre-temps : rechargez, rien n'a été écrasé.";

// ── Mode A ───────────────────────────────────────────────────────────────────

/**
 * Enregistre une génération et ses scénarios (chacun avec `lots: [...]`), tout
 * ou rien → { generationId, erreur }. `generation.exhaustive = false` signale
 * une recherche coupée par la limite de temps (à afficher comme telle).
 */
export async function enregistrerGeneration(client, generation, scenarios) {
  const { data, erreur } = await executer(client.rpc("division_enregistrer_generation",
    { p_generation: generation, p_scenarios: scenarios || [] }));
  return { generationId: data || null, erreur };
}

/** Générations d'un niveau (récentes d'abord) → { generations, erreur }. */
export async function listerGenerations(client, niveauId) {
  const { data, erreur } = await executer(client.from("division_generations").select(COLS_GENERATION)
    .eq("niveau_id", niveauId).order("created_at", { ascending: false }));
  return { generations: data || [], erreur };
}

/** Scénarios d'une génération, avec leurs lots → { scenarios, erreur }. */
export async function lireScenarios(client, generationId) {
  const { data, erreur } = await executer(client.from("division_scenarios")
    .select(`${COLS_SCENARIO}, lots:division_lots(${COLS_LOT})`).eq("generation_id", generationId).order("rang"));
  return { scenarios: data || [], erreur };
}

/** Sélectionne un scénario pour l'édition (ajout seul : la dernière sélection fait foi). */
export async function selectionnerScenario(client, { etudeId, niveauId, scenarioId, note = null }) {
  const { data, erreur } = await executer(client.from("division_selections_scenario")
    .insert({ etude_id: etudeId, niveau_id: niveauId, scenario_id: scenarioId, note }).select("id, scenario_id, note, created_at").single());
  return { selection: data, erreur };
}

/** Dernière sélection d'un niveau → { selection (null = aucune), erreur }. */
export async function lireSelection(client, niveauId) {
  const { data, erreur } = await executer(client.from("division_selections_scenario").select("id, scenario_id, note, created_at, cree_par")
    .eq("niveau_id", niveauId).order("created_at", { ascending: false }).limit(1).maybeSingle());
  return { selection: data || null, erreur };
}

// ── Mode B : variantes et révisions ──────────────────────────────────────────

/** Variantes d'un niveau → { variantes, erreur }. */
export async function listerVariantes(client, niveauId) {
  const { data, erreur } = await executer(client.from("division_variantes").select(COLS_VARIANTE)
    .eq("niveau_id", niveauId).order("created_at", { ascending: false }).order("rang"));
  return { variantes: data || [], erreur };
}

/** Crée une variante et sa révision 1, tout ou rien → { varianteId, erreur }. */
export async function creerVariante(client, variante, revision) {
  const { data, erreur } = await executer(client.rpc("division_creer_variante", { p_variante: variante, p_revision: revision }));
  return { varianteId: data || null, erreur };
}

/** Révision courante (ou numéro donné) d'une variante → { revision, erreur }. */
export async function lireRevision(client, varianteId, numero) {
  const { data, erreur } = await executer(client.from("division_revisions").select(COLS_REVISION)
    .eq("variante_id", varianteId).eq("revision", numero).maybeSingle());
  return { revision: data || null, erreur };
}

/** Ajoute une révision (verrou optimiste) → { numero, conflit, erreur }. */
export async function ajouterRevision(client, { varianteId, versionAttendue, revision }) {
  const { data, erreur, code } = await executer(client.rpc("division_ajouter_revision",
    { p_variante_id: varianteId, p_version_attendue: versionAttendue, p_revision: revision }));
  if (erreur && estConflit(code, erreur)) return { numero: null, conflit: true, erreur: MSG_VARIANTE };
  return { numero: data ?? null, conflit: false, erreur };
}

/**
 * Déplace le pointeur d'une variante (annuler, rétablir, enregistrer) sans
 * rien effacer : les révisions restent. Verrou optimiste sur `version`
 * → { variante, conflit, erreur }.
 */
export async function deplacerRevisionCourante(client, { varianteId, versionAttendue, revisionCourante, pileRetablir, revisionEnregistree }) {
  const maj = { version: versionAttendue + 1 };
  if (revisionCourante !== undefined) maj.revision_courante = revisionCourante;
  if (pileRetablir !== undefined) maj.pile_retablir = pileRetablir;
  if (revisionEnregistree !== undefined) maj.revision_enregistree = revisionEnregistree;
  const { data, erreur } = await executer(client.from("division_variantes").update(maj)
    .eq("id", varianteId).eq("version", versionAttendue).select(COLS_VARIANTE));
  if (erreur) return { variante: null, conflit: false, erreur };
  if (!data?.length) return { variante: null, conflit: true, erreur: MSG_VARIANTE };
  return { variante: data[0], conflit: false, erreur: null };
}
