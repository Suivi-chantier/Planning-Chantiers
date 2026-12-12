// creationFournisseur — règles de CRÉATION D'UN FOURNISSEUR depuis un document
// lu (facture ou ticket), communes aux deux pages qui le permettent :
//   - « Rapprochement factures » (ordinateur, bouton « Créer le fournisseur ») ;
//   - « Scanner un document » (téléphone, administrateurs : facture de
//     chantier, facture ou ticket de frais généraux).
// Un seul circuit : même table `fournisseurs`, mêmes champs (nom obligatoire,
// n° de TVA intracommunautaire facultatif), même refus du n° de TVA de
// Profero, même anti-doublon. Écriture : creationFournisseurDonnees.js.
//
// Ce qui est enregistré est exactement ce que Rapprochement factures créait
// déjà : { nom, tva_intracom }. La table n'a pas de colonne SIRET ni adresse.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : creationFournisseur.js.

import { normFournisseur, normTva, nomsFournisseur, matchFournisseur } from "../fournisseursNoms.mjs";
import { TVA_PROFERO } from "./factureScannee.mjs";

export const MESSAGE_NOM_OBLIGATOIRE = "Le nom du fournisseur est obligatoire.";
export const MESSAGE_TVA_PROFERO = "Ce n° de TVA est celui de Profero, pas celui du fournisseur : efface-le ou corrige-le.";

/** N° de TVA utilisable pour un fournisseur : normalisé, jamais celui de Profero ("" sinon). */
export function tvaFournisseurValide(tva) {
  const t = normTva(tva);
  return t && t !== TVA_PROFERO ? t : "";
}

/**
 * Formulaire pré-rempli depuis la lecture du document. Ce que la lecture n'a
 * pas donné reste vide et est listé dans `illisibles` (jamais inventé). Le
 * n° de TVA de Profero lu par erreur est écarté (et signalé illisible).
 * @param {{ nom?: string, tva?: string }} lecture
 * @returns {{ nom: string, tva: string, illisibles: Array<"nom"|"tva"> }}
 */
export function brouillonFournisseurDepuisLecture({ nom = "", tva = "" } = {}) {
  const n = String(nom || "").trim();
  const t = tvaFournisseurValide(tva);
  const illisibles = [];
  if (!n) illisibles.push("nom");
  if (!t) illisibles.push("tva");
  return { nom: n, tva: t, illisibles };
}

/**
 * Fournisseur déjà présent pour ce nom / ce n° de TVA (anti-doublon), avant
 * toute création :
 *   1. même n° de TVA (après normalisation)       → par « tva », bloquant ;
 *   2. même nom normalisé (nom ou autres noms)    → par « nom », bloquant ;
 *   3. nom proche (règle matchFournisseur)        → par « proche », proposé.
 * @returns {{ fournisseur: object|null, par: "tva"|"nom"|"proche"|null }}
 */
export function chercherFournisseurExistant({ nom = "", tva = "" } = {}, fournisseurs = []) {
  const liste = Array.isArray(fournisseurs) ? fournisseurs : [];
  const t = tvaFournisseurValide(tva);
  if (t) {
    const parTva = liste.find((f) => normTva(f?.tva_intracom) === t);
    if (parTva) return { fournisseur: parTva, par: "tva" };
  }
  const n = normFournisseur(nom);
  if (n) {
    const parNom = liste.find((f) => nomsFournisseur(f).some((x) => normFournisseur(x) === n));
    if (parNom) return { fournisseur: parNom, par: "nom" };
    const proche = matchFournisseur(nom, liste).fournisseur;
    if (proche) return { fournisseur: proche, par: "proche" };
  }
  return { fournisseur: null, par: null };
}

/** Message affiché quand un fournisseur existe déjà. */
export function messageFournisseurExistant({ fournisseur, par } = {}) {
  if (!fournisseur) return "";
  if (par === "tva") return `Ce fournisseur existe déjà (même n° de TVA) : ${fournisseur.nom}.`;
  if (par === "nom") return `Ce fournisseur existe déjà : ${fournisseur.nom}.`;
  if (par === "proche") return `Un fournisseur au nom proche existe déjà : ${fournisseur.nom}. Est-ce lui ?`;
  return "";
}

/**
 * Contrôle avant création. `confirmeProche` : l'utilisateur a dit « ce n'est
 * pas lui » pour un nom seulement proche. Un même n° de TVA ou un même nom
 * normalisé bloque toujours (jamais deux fournisseurs pour le même n° de TVA).
 * @returns {{ ok: boolean, erreur: string|null, existant: { fournisseur, par } }}
 */
export function controlerNouveauFournisseur({ nom = "", tva = "" } = {}, fournisseurs = [], { confirmeProche = false } = {}) {
  const vide = { fournisseur: null, par: null };
  if (!String(nom || "").trim()) return { ok: false, erreur: MESSAGE_NOM_OBLIGATOIRE, existant: vide };
  if (normTva(tva) && normTva(tva) === TVA_PROFERO) return { ok: false, erreur: MESSAGE_TVA_PROFERO, existant: vide };
  const existant = chercherFournisseurExistant({ nom, tva }, fournisseurs);
  if (existant.fournisseur && !(existant.par === "proche" && confirmeProche)) {
    return { ok: false, erreur: messageFournisseurExistant(existant), existant };
  }
  return { ok: true, erreur: null, existant: vide };
}

/**
 * Ligne insérée dans `fournisseurs` (mêmes champs que Rapprochement factures).
 * `sousTraitant` (création rapide depuis le bloc « Exécution » de la fiche
 * chantier, projet Chantiers sous-traités) ajoute la seule marque
 * est_sous_traitant = true ; sans lui, la ligne est inchangée.
 */
export function ligneFournisseurACreer({ nom = "", tva = "", sousTraitant = false } = {}) {
  const ligne = { nom: String(nom || "").trim(), tva_intracom: tvaFournisseurValide(tva) || null };
  if (sousTraitant === true) ligne.est_sous_traitant = true;
  return ligne;
}
