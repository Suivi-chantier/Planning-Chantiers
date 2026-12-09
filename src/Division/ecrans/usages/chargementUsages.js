// Écran « Usages » — lectures et écritures, toutes par la couche donnees/ (tables division_* existantes,
// aucune modification de base). Chaque fonction renvoie { …, erreur } : une lecture impossible est
// affichée comme telle, jamais remplacée par une valeur par défaut.
import { supabase } from "../../../supabase";
import { listerValidations, lireVersion } from "../../donnees/planDonnees.js";
import { lireFicheReleve, lireReglagesGammes, lireReglagesReglesPro } from "../../donnees/reglagesDonnees.js";
import {
  ajouterRevision, creerVariante, deplacerRevisionCourante, listerGenerations, listerVariantes, lireRevision, lireScenarios, lireSelection,
} from "../../donnees/scenariosDonnees.js";
import { ligneRevision, lignesNouvelleVariante, varianteDepuisLignes } from "./usagesEcran.js";

/** Ce que le calcul lit pour un niveau (validations, réglages, fiches du relevé) et ses variantes. */
export async function chargerNiveau(etude, niveau) {
  const [va, vl, g, p, fn, fb, sel] = await Promise.all([
    listerVariantes(supabase, niveau.id), listerValidations(supabase, niveau.id), lireReglagesGammes(supabase, etude.id),
    lireReglagesReglesPro(supabase, etude.id), lireFicheReleve(supabase, { etudeId: etude.id, portee: "LEVEL", cibleId: niveau.id }),
    niveau.batiment_id ? lireFicheReleve(supabase, { etudeId: etude.id, portee: "BUILDING", cibleId: niveau.batiment_id }) : { ligne: null, erreur: null },
    lireSelection(supabase, niveau.id)]);
  const lu = [[va, "variantes"], [vl, "validations du niveau"], [g, "réglages des gammes"], [p, "réglages des règles PRO"],
    [fn, "fiche du niveau"], [fb, "fiche du bâtiment"], [sel, "scénario retenu"]].find(([r]) => r.erreur);
  return { variantes: va.variantes, validations: vl.validations, reglagesGammes: g.ligne, reglagesPro: p.ligne, ficheNiveau: fn.ligne,
    ficheBatiment: fb.ligne, selection: sel.selection, erreur: lu ? `${lu[1]} illisibles (${lu[0].erreur})` : null };
}

/** Variante (révision courante) et plan de sa version → { variante, versionPlan, erreur }. */
export async function chargerVariante(ligne) {
  const [r, pv] = await Promise.all([lireRevision(supabase, ligne.id, ligne.revision_courante), lireVersion(supabase, ligne.niveau_id, ligne.version_plan)]);
  const erreur = r.erreur || (!r.revision && "révision courante introuvable") || pv.erreur || (!pv.version && `version ${ligne.version_plan} du plan introuvable`);
  return { variante: erreur ? null : varianteDepuisLignes(ligne, [r.revision]), versionPlan: pv.version, erreur: erreur || null };
}

/** Version donnée du plan (état compris) → { version, erreur } ; absente = erreur affichée. */
export async function lirePlan(niveauId, numero) {
  const r = await lireVersion(supabase, niveauId, numero);
  return { version: r.version, erreur: r.erreur || (!r.version && `version ${numero} du plan introuvable`) || null };
}

/** Scénario retenu (avec ses lots) et sa génération → { scenario, generation, erreur }. */
export async function trouverScenario(niveauId, scenarioId) {
  const g = await listerGenerations(supabase, niveauId);
  if (g.erreur) return { scenario: null, generation: null, erreur: g.erreur };
  for (const gen of g.generations) {
    const l = await lireScenarios(supabase, gen.id);
    if (l.erreur) return { scenario: null, generation: null, erreur: l.erreur };
    const sc = l.scenarios.find((x) => x.id === scenarioId);
    if (sc) return { scenario: sc, generation: gen, erreur: null };
  }
  return { scenario: null, generation: null, erreur: "scénario retenu introuvable" };
}

/** Enregistre une variante neuve (révision 1) → { varianteId, erreur }. */
export const enregistrerVariante = (v, etudeId) => {
  const { variante, revision } = lignesNouvelleVariante(v, etudeId);
  return creerVariante(supabase, variante, revision);
};

/** Ajoute la dernière révision d'une variante calculée (verrou optimiste) → { numero, conflit, erreur }. */
export const enregistrerRevision = (avant, apres) =>
  ajouterRevision(supabase, { varianteId: avant.id, versionAttendue: avant.version, revision: ligneRevision(apres.revisions[apres.revisions.length - 1]) });

/** « Enregistrer cette variante » : la révision courante devient la révision enregistrée → { variante, conflit, erreur }. */
export const marquerEnregistree = (v) =>
  deplacerRevisionCourante(supabase, { varianteId: v.id, versionAttendue: v.version, revisionEnregistree: v.current_revision });

export const relireVariantes = (niveauId) => listerVariantes(supabase, niveauId);
