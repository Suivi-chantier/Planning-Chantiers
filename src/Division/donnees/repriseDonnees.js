// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — « Reprendre la visite terrain » d'un bien dans une
// étude (tâche 5 du projet visite-terrain-plan-decoupe).
//
// Aucun accès direct à la base ici : tout passe par les chemins d'écriture
// existants de Profero Plan (etudesDonnees : bâtiment, niveaux ;
// releveDonnees : fiches du relevé en ajout seul — enregistrer = ajouter la
// version suivante, verrou optimiste). Le calcul de ce qui est repris est dans
// le module pur ../visite/repriseVisite.mjs : on ne remplit que ce qui est
// vide dans l'étude, jamais on n'écrase une saisie.
// Le bien (et sa visite) est lu par l'écran (../visite/lectureVisiteBien.js)
// et arrive ici en paramètre.
// ─────────────────────────────────────────────────────────────────────────────
import { listerBatiments, creerBatiment, listerNiveaux, creerNiveau, modifierNiveau } from "./etudesDonnees.js";
import { lireFiche, enregistrerFiche } from "./releveDonnees.js";
import { versionsCourantesEtude } from "./importDonnees.js";
import { apercuReprise, completerFiche, valeursNiveau, visiteDuBien, rapprocherNiveaux, LIBELLE_BATIMENT_REPRISE } from "../visite/repriseVisite.js";
import { fichesProferoPlan, NIVEAU_TOUS } from "../../Invest/releveTechniqueVisite.js";

/** État de l'étude utile à la reprise → { batiments, niveaux, ficheBatiment ({ version, data }), plansParNiveau, erreur }. */
async function lireEtatEtude(client, etudeId) {
  const [b, n, p] = await Promise.all([listerBatiments(client, etudeId), listerNiveaux(client, etudeId), versionsCourantesEtude(client, etudeId)]);
  const erreur = b.erreur || n.erreur || p.erreur || null;
  if (erreur) return { erreur };
  const bat = b.batiments[0] || null;
  let ficheBatiment = { version: 0, data: {} };
  if (bat) {
    const f = await lireFiche(client, { etudeId, portee: "BUILDING", cibleId: bat.id });
    if (f.erreur) return { erreur: f.erreur };
    ficheBatiment = { version: f.fiche.version, data: f.fiche.data || {} };
  }
  return { batiments: b.batiments, niveaux: n.niveaux, ficheBatiment, plansParNiveau: p.parNiveau, erreur: null };
}

/** Aperçu de la reprise, sans rien écrire → { apercu, plansParNiveau, erreur }. */
export async function lireApercuReprise(client, { etude, bien }) {
  const e = await lireEtatEtude(client, etude.id);
  if (e.erreur) return { apercu: null, plansParNiveau: {}, erreur: e.erreur };
  return {
    apercu: apercuReprise({ bien, batiments: e.batiments, niveaux: e.niveaux, ficheBatimentEtude: e.ficheBatiment.data, plansParNiveau: e.plansParNiveau }),
    plansParNiveau: e.plansParNiveau, erreur: null,
  };
}

/**
 * Reprend la visite terrain du bien dans l'étude → { bilan, niveaux (rapprochés, avec niveauId), erreur }.
 * Ordre : bâtiment (créé seulement s'il n'y en a aucun), fiche du bâtiment
 * (champs vides seulement), niveaux (créés s'ils n'existent pas ; hauteur
 * mesurée ajoutée seulement si celle de l'étude est vide), fiches des niveaux
 * (réponses « tous niveaux », champs vides seulement). Chaque écriture est
 * indépendante : une erreur est notée dans le bilan, le reste continue.
 */
export async function reprendreVisite(client, { etude, bien }) {
  const bilan = { batimentCree: null, ficheBatiment: { repris: [], conserves: [] }, niveauxCrees: [], niveauxExistants: [],
    hspCompletees: [], niveauxSansHsp: [], fichesNiveaux: { repris: 0, conserves: 0 }, dxfProposes: 0, erreurs: [] };
  const e = await lireEtatEtude(client, etude.id);
  if (e.erreur) return { bilan, niveaux: [], erreur: e.erreur };

  // 1. Bâtiment
  let bat = e.batiments[0] || null;
  if (!bat) {
    const r = await creerBatiment(client, { etudeId: etude.id, libelle: LIBELLE_BATIMENT_REPRISE });
    if (r.erreur || !r.batiment) return { bilan, niveaux: [], erreur: `Bâtiment non créé : ${r.erreur || "réponse vide"}` };
    bat = r.batiment;
    bilan.batimentCree = bat.libelle;
  }

  // 2. Fiche du bâtiment
  const { releveTechnique, releveLaser } = visiteDuBien(bien);
  const fiches = fichesProferoPlan(releveTechnique, NIVEAU_TOUS);
  const fb = completerFiche(e.ficheBatiment.data, fiches.batiment, "BUILDING");
  bilan.ficheBatiment = { repris: [], conserves: fb.conserves };
  if (fb.repris.length) {
    const r = await enregistrerFiche(client, { etudeId: etude.id, portee: "BUILDING", cibleId: bat.id, versionBase: e.ficheBatiment.version, data: fb.data });
    if (r.erreur) bilan.erreurs.push(`fiche du bâtiment (${r.erreur})`);
    else bilan.ficheBatiment.repris = fb.repris;
  }

  // 3. Niveaux
  const niveauxBat = e.niveaux.filter((n) => n.batiment_id === bat.id);
  const rapproches = rapprocherNiveaux(releveLaser, niveauxBat, e.plansParNiveau, bien.id);
  for (const n of rapproches) {
    if (n.action === "existant") {
      bilan.niveauxExistants.push(n.libelle);
      if (n.completerHsp) {
        const r = await modifierNiveau(client, n.niveauId, { hspM: n.hspM });
        if (r.erreur) bilan.erreurs.push(`hauteur du niveau « ${n.libelle} » (${r.erreur})`);
        else bilan.hspCompletees.push(n.libelle);
      }
    } else {
      const v = valeursNiveau(n.formulaire);
      if (!v.ok) { bilan.erreurs.push(`niveau « ${n.libelle} » (${v.erreurs.join(" ")})`); continue; }
      const r = await creerNiveau(client, { etudeId: etude.id, batimentId: bat.id, ...v.valeurs, ordre: n.ordre });
      if (r.erreur || !r.niveau) { bilan.erreurs.push(`niveau « ${n.libelle} » (${r.erreur || "réponse vide"})`); continue; }
      n.niveauId = r.niveau.id;
      bilan.niveauxCrees.push(n.libelle);
      if (n.hspM !== null) bilan.hspCompletees.push(n.libelle);
    }
    if (n.hspM === null) bilan.niveauxSansHsp.push(n.libelle);
    if (n.importPropose && n.niveauId) bilan.dxfProposes++;
  }

  // 4. Fiches des niveaux : réponses « tous niveaux » de la visite
  if (Object.keys(fiches.niveau).length) {
    for (const n of rapproches) {
      if (!n.niveauId) continue;
      const f = await lireFiche(client, { etudeId: etude.id, portee: "LEVEL", cibleId: n.niveauId });
      if (f.erreur) { bilan.erreurs.push(`fiche du niveau « ${n.libelle} » (${f.erreur})`); continue; }
      const c = completerFiche(f.fiche.data, fiches.niveau, "LEVEL");
      bilan.fichesNiveaux.conserves += c.conserves.length;
      if (!c.repris.length) continue;
      const r = await enregistrerFiche(client, { etudeId: etude.id, portee: "LEVEL", cibleId: n.niveauId, versionBase: f.fiche.version, data: c.data });
      if (r.erreur) bilan.erreurs.push(`fiche du niveau « ${n.libelle} » (${r.erreur})`);
      else bilan.fichesNiveaux.repris += c.repris.length;
    }
  }
  return { bilan, niveaux: rapproches, erreur: null };
}
