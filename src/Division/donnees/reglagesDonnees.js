// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — réglages versionnés (gammes, règles PRO) et fiches
// du relevé technique (A–F, équipements, rattachement des niveaux).
// Tout est en ajout seul : enregistrer = ajouter la version suivante ; la
// version lue est la plus haute. Verrou optimiste par numéro de version.
// Fiches : l'ordre de saisie des champs (perdu par jsonb) est enregistré dans
// `donnees` sous `_ordre_cles` (donnees/ordreCles.mjs) et rétabli à la lecture.
// ─────────────────────────────────────────────────────────────────────────────
import { executer, estConflit } from "./commun.js";
import { avecOrdreCles, sansOrdreCles } from "./ordreCles.mjs";

const MSG = "Les réglages ont changé entre-temps : rechargez, rien n'a été écrasé.";

async function dernier(client, table, cols, filtres) {
  let q = client.from(table).select(cols);
  for (const [k, v] of Object.entries(filtres)) q = q.eq(k, v);
  const { data, erreur } = await executer(q.order("version", { ascending: false }).limit(1).maybeSingle());
  return { ligne: data || null, erreur };
}

async function ajouter(client, table, cols, ligne) {
  const { data, erreur, code } = await executer(client.from(table).insert(ligne).select(cols).single());
  if (erreur && estConflit(code, erreur)) return { ligne: null, conflit: true, erreur: MSG };
  return { ligne: data, conflit: false, erreur };
}

// ── Gammes ───────────────────────────────────────────────────────────────────
const COLS_GAMMES = "id, etude_id, version, config, cree_par, created_at";
/** Réglages des gammes en vigueur → { ligne (null = réglages par défaut du moteur), erreur }. */
export const lireReglagesGammes = (client, etudeId) => dernier(client, "division_reglages_gammes", COLS_GAMMES, { etude_id: etudeId });
export const enregistrerReglagesGammes = (client, { etudeId, versionBase, config }) =>
  ajouter(client, "division_reglages_gammes", COLS_GAMMES, { etude_id: etudeId, version: Number(versionBase || 0) + 1, config });

// ── Règles PRO ───────────────────────────────────────────────────────────────
const COLS_PRO = "id, etude_id, version, version_regles, reglages, cree_par, created_at";
export const lireReglagesReglesPro = (client, etudeId) => dernier(client, "division_reglages_regles_pro", COLS_PRO, { etude_id: etudeId });
export const enregistrerReglagesReglesPro = (client, { etudeId, versionBase, versionRegles, reglages }) =>
  ajouter(client, "division_reglages_regles_pro", COLS_PRO,
    { etude_id: etudeId, version: Number(versionBase || 0) + 1, version_regles: versionRegles, reglages });

// ── Fiches du relevé technique ───────────────────────────────────────────────
const COLS_FICHE = "id, etude_id, portee, batiment_id, niveau_id, version, version_parent, pile_retablir, origine, donnees, rattachement, cree_par, created_at";
/** Ligne de fiche lue en base → `donnees` dans l'ordre de saisie, sans `_ordre_cles` (lignes anciennes : ordre lu). */
export const ficheLue = (l) => (l && l.donnees ? { ...l, donnees: sansOrdreCles(l.donnees) } : l || null);
const cible = (portee, cibleId) => (portee === "BUILDING" ? { batiment_id: cibleId } : { niveau_id: cibleId });

/** Fiche en vigueur d'un bâtiment (BUILDING) ou d'un niveau (LEVEL) → { ligne (null = fiche vide), erreur }. */
export async function lireFicheReleve(client, { etudeId, portee, cibleId }) {
  const r = await dernier(client, "division_fiches_releve", COLS_FICHE, { etude_id: etudeId, portee, ...cible(portee, cibleId) });
  return { ...r, ligne: ficheLue(r.ligne) };
}

/** Historique d'une fiche (sans données) → { versions, erreur }. */
export async function listerVersionsFiche(client, { etudeId, portee, cibleId }) {
  let q = client.from("division_fiches_releve").select("id, version, version_parent, origine, created_at, cree_par")
    .eq("etude_id", etudeId).eq("portee", portee);
  for (const [k, v] of Object.entries(cible(portee, cibleId))) q = q.eq(k, v);
  const { data, erreur } = await executer(q.order("version", { ascending: false }));
  return { versions: data || [], erreur };
}

/** Nouvelle version d'une fiche (SAVE, UNDO ou REDO) → { ligne, conflit, erreur }. */
export async function enregistrerFicheReleve(client, { etudeId, portee, cibleId, versionBase, origine = "SAVE", donnees,
  rattachement = null, pileRetablir = [], versionParent = undefined }) {
  const r = await ajouter(client, "division_fiches_releve", COLS_FICHE, {
    etude_id: etudeId, portee, ...cible(portee, cibleId), version: Number(versionBase || 0) + 1,
    version_parent: versionParent === undefined ? Number(versionBase || 0) : versionParent,
    pile_retablir: pileRetablir || [], origine, donnees: avecOrdreCles(donnees || {}),
    rattachement: portee === "LEVEL" ? rattachement : null,
  });
  return { ...r, ligne: ficheLue(r.ligne) };
}
