// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/controlesMiseEnService.mjs — contrôles bloquants avant la
// signature d'une fiche de mise en service clim (projet Pôle Énergie,
// tâche B.1 ; plan de lancement de François, « Contrôles bloquants »).
//
// Trois contrôles, chacun repris TEL QUEL du module qui fait foi (aucun
// recalcul parallèle) :
//   1. habilitation du technicien de la fiche : peutValiderMiseEnService
//      (habilitations.mjs, tâche 3.1) — attestation d'aptitude fluides A1 /
//      A1 HC valide ;
//   2. outillage fluides : peutMettreEnService (outillageFluides.mjs, tâche
//      3.2) — au moins un détecteur de fuites étalonné à jour, ni hors
//      service, ni manquant ;
//   3. attestation de capacité de l'entreprise : peutMettreEnService
//      (coffreEntreprise.mjs, tâche 3.3) — attestation du coffre en vigueur.
//
// Chaque contrôle a un état :
//   - "conforme"       : la signature est permise sur ce point ;
//   - "bloquant"       : une donnée existe mais ne convient pas (expirée,
//                        mauvaise catégorie, hors service…) ;
//   - "non_renseigne"  : la donnée manque (aucune habilitation saisie, aucun
//                        détecteur déclaré, aucune attestation au coffre, date
//                        non renseignée…) → bloque aussi, nommé comme tel ;
//   - "illisible"      : la lecture a échoué → bloque, jamais « conforme ».
// Une impossibilité reste visible : seul « conforme » laisse signer.
//
// Le technicien de la fiche est un NOM (liste des ouvriers du planning) ; ses
// habilitations sont rangées par collaborateur du planning (planning_resources)
// : le rapprochement se fait sur le nom du planning (ou le nom), sans tenir
// compte des majuscules ni des espaces autour. Aucun collaborateur ou
// plusieurs collaborateurs de ce nom : bloqué, avec la raison.
//
// Module pur : aucun accès Supabase, aucune horloge (la date du jour est
// passée en paramètre), aucun effet de bord. Imports : les trois modules purs
// ci-dessus. Façade : controlesMiseEnService.js.
// Contrôlé par scripts/verif-energie-controles-bloquants.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { peutValiderMiseEnService, habilitationsDe, TYPE_FLUIDES, estActive } from "./habilitations.mjs";
import { peutMettreEnService as outillagePermet, estDetecteur, etatEtalonnage } from "./outillageFluides.mjs";
import { peutMettreEnService as coffrePermet, ETATS as ETATS_COFFRE } from "./coffreEntreprise.mjs";

export const ETATS_CONTROLE = Object.freeze({
  conforme: Object.freeze({ label: "Conforme", color: "#22c55e" }),
  bloquant: Object.freeze({ label: "Bloquant", color: "#e05c5c" }),
  non_renseigne: Object.freeze({ label: "Non renseigné", color: "#e05c5c" }),
  illisible: Object.freeze({ label: "Lecture impossible", color: "#e05c5c" }),
});

export const CONTROLE_HABILITATION = "habilitation";
export const CONTROLE_OUTILLAGE = "outillage";
export const CONTROLE_ATTESTATION = "attestation_capacite";

export const TITRES_CONTROLE = Object.freeze({
  [CONTROLE_HABILITATION]: "Habilitation fluides du technicien",
  [CONTROLE_OUTILLAGE]: "Outillage fluides (détecteur de fuites étalonné)",
  [CONTROLE_ATTESTATION]: "Attestation de capacité de l'entreprise",
});

export const VERIFICATION_EN_COURS = "vérification de l'habilitation, de l'outillage et de l'attestation de capacité en cours";

const texte = (v) => (v === null || v === undefined ? "" : String(v)).trim();
const cle = (v) => texte(v).toLocaleLowerCase("fr");
const sansPrefixe = (raison) => texte(raison)
  .replace(/^Validation de la mise en service impossible : /, "")
  .replace(/^Mise en service bloquée : /, "")
  .replace(/\.$/, "");
const majuscule = (s) => (s ? s[0].toLocaleUpperCase("fr") + s.slice(1) : s);

function controle(id, etat, motif, avertissement = null) {
  return { id, titre: TITRES_CONTROLE[id], etat, motif, avertissement, bloque: etat !== "conforme" };
}

/**
 * Collaborateur du planning correspondant au nom du technicien de la fiche.
 * → { ressource, raison } (raison "" si trouvé une seule fois)
 */
export function ressourceDuTechnicien(nom, ressources) {
  const n = cle(nom);
  if (!n) return { ressource: null, raison: "technicien non renseigné sur la fiche" };
  const trouves = (Array.isArray(ressources) ? ressources : [])
    .filter((r) => r && (!r.kind || r.kind === "personne") && (cle(r.nom_planning) === n || cle(r.nom) === n));
  if (trouves.length === 1) return { ressource: trouves[0], raison: "" };
  if (trouves.length === 0) return { ressource: null, raison: `« ${texte(nom)} » ne figure pas parmi les collaborateurs du planning` };
  return { ressource: null, raison: `plusieurs collaborateurs du planning s'appellent « ${texte(nom)} » : impossible de savoir lequel est le technicien` };
}

/** Contrôle 1 : habilitation fluides du technicien. */
export function controleHabilitation({ technicienNom, ressources, habilitations, aujourdhui, erreurRessources = null, erreurHabilitations = null }) {
  const id = CONTROLE_HABILITATION;
  const lecture = erreurRessources || erreurHabilitations;
  if (lecture) return controle(id, "illisible", `Habilitation du technicien non vérifiable : lecture impossible (${texte(lecture)})`);
  const { ressource, raison } = ressourceDuTechnicien(technicienNom, ressources);
  if (!ressource) {
    return controle(id, "non_renseigne", `Habilitation du technicien non renseignée : ${raison}`);
  }
  const nom = texte(ressource.nom_planning) || texte(ressource.nom) || texte(technicienNom);
  const siennes = habilitationsDe(habilitations, ressource.id);
  const r = peutValiderMiseEnService(siennes, aujourdhui);
  if (r.ok) {
    return controle(id, "conforme", `${nom} : ${r.etat?.texte || "attestation d'aptitude fluides valide"}`, r.avertissement || null);
  }
  const aucune = !siennes.some((h) => h.type === TYPE_FLUIDES && estActive(h));
  if (aucune) {
    return controle(id, "non_renseigne", `Habilitation fluides de ${nom} non renseignée : aucune attestation d'aptitude fluides enregistrée (page Habilitations)`);
  }
  const etat = r.etat?.code === "date_inconnue" ? "non_renseigne" : "bloquant";
  return controle(id, etat, `Habilitation de ${nom} : ${sansPrefixe(r.raison)}`);
}

/** Contrôle 2 : outillage fluides (au moins un détecteur de fuites étalonné à jour). */
export function controleOutillage({ outillage, aujourdhui, erreurOutillage = null }) {
  const id = CONTROLE_OUTILLAGE;
  if (erreurOutillage) return controle(id, "illisible", `Outillage fluides non vérifiable : lecture impossible (${texte(erreurOutillage)})`);
  const detecteurs = (Array.isArray(outillage) ? outillage : []).filter(estDetecteur);
  const r = outillagePermet(outillage, aujourdhui);
  if (r.possible) {
    const etats = r.detecteursValables.map((o) => ({ o, e: etatEtalonnage(o, aujourdhui) }));
    const aJour = etats.find((x) => x.e.etat === "a_jour") || etats[0];
    const nom = [texte(aJour.o.code), texte(aJour.o.nom)].filter(Boolean).join(" ") || "détecteur sans code";
    const avert = etats.every((x) => x.e.etat === "bientot") ? `Détecteur ${nom} : ${aJour.e.libelle}` : null;
    return controle(id, "conforme", `Détecteur de fuites ${nom} : ${aJour.e.libelle}`, avert);
  }
  if (detecteurs.length === 0) {
    return controle(id, "non_renseigne", "Outillage fluides non renseigné : aucun détecteur de fuites enregistré dans le module Matériel");
  }
  const toutesDatesManquent = detecteurs.every((o) => etatEtalonnage(o, aujourdhui).etat === "date_inconnue");
  return controle(id, toutesDatesManquent ? "non_renseigne" : "bloquant", `Outillage fluides : ${sansPrefixe(r.raison)}`);
}

/** Contrôle 3 : attestation de capacité de l'entreprise (coffre administratif). */
export function controleAttestation({ documents, aujourdhui, erreurDocuments = null }) {
  const id = CONTROLE_ATTESTATION;
  if (erreurDocuments) return controle(id, "illisible", `Attestation de capacité non vérifiable : lecture impossible (${texte(erreurDocuments)})`);
  const r = coffrePermet(documents, aujourdhui);
  const a = r.attestation;
  if (r.autorise) {
    const avert = a.etat === ETATS_COFFRE.echeance_proche ? `Attestation de capacité n° ${a.numero} : à renouveler, fin de validité proche` : null;
    return controle(id, "conforme", a.texte, avert);
  }
  if (a.aucuneDansLeCoffre) {
    return controle(id, "non_renseigne", "Attestation de capacité non renseignée : aucune attestation enregistrée dans le coffre administratif");
  }
  const manque = /non renseign|pas de numéro/.test(a.raison);
  return controle(id, manque ? "non_renseigne" : "bloquant", `Attestation de capacité : ${a.raison}`);
}

/**
 * Les trois contrôles réunis.
 * @param {object} p
 * @param {string} p.technicienNom   nom du technicien de la fiche ENREGISTRÉE
 * @param {Array}  p.ressources      collaborateurs du planning (planning_resources)
 * @param {Array}  p.habilitations   lignes de energie_habilitations
 * @param {Array}  p.outillage       lignes de materiel (outillage fluides)
 * @param {Array}  p.documents       lignes de energie_documents_entreprise
 * @param {string} p.aujourdhui      « AAAA-MM-JJ », fournie par l'appelant
 * @param {object} p.erreurs         { ressources, habilitations, outillage, documents } : lecture en échec
 * @returns {{ possible, controles, blocages: string[], avertissements: string[] }}
 */
export function controlesMiseEnService({ technicienNom = "", ressources = [], habilitations = [], outillage = [], documents = [], aujourdhui = null, erreurs = {} } = {}) {
  const e = erreurs || {};
  const controles = [
    controleHabilitation({ technicienNom, ressources, habilitations, aujourdhui, erreurRessources: e.ressources, erreurHabilitations: e.habilitations }),
    controleOutillage({ outillage, aujourdhui, erreurOutillage: e.outillage }),
    controleAttestation({ documents, aujourdhui, erreurDocuments: e.documents }),
  ];
  return {
    possible: controles.every((c) => !c.bloque),
    controles,
    blocages: controles.filter((c) => c.bloque).map((c) => majuscule(c.motif)),
    avertissements: controles.map((c) => c.avertissement).filter(Boolean),
  };
}

/**
 * Ajoute les contrôles bloquants à l'état de signature de la fiche
 * (etatSignature de miseEnServiceClim.mjs). `controles` null = pas encore
 * vérifié → signature impossible, jamais « permise par défaut ».
 * → { possible, raisons, manquants }
 */
export function etatSignatureAvecControles(etatSig, controles) {
  if (!etatSig) return etatSig;
  const raisons = [...(etatSig.raisons || [])];
  if (!controles) raisons.push(VERIFICATION_EN_COURS);
  else raisons.push(...controles.blocages);
  return { ...etatSig, possible: !!etatSig.possible && !!controles && controles.possible, raisons };
}
