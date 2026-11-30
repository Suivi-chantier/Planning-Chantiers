// src/Invest/opportunites/empreinte.mjs — empreinte des données source d'une
// opportunité et détection des écarts (tâche 8).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `empreinte.js`.
//
// Principe : une opportunité repose sur un bien et une simulation. Les champs
// qui comptent (prix, travaux, loyers et lots, financement, statut du bien)
// sont relevés dans `champsSource(bien, simulation)`. À la création d'une
// version, ce relevé est gardé dans `donnees.source_champs` ; à la validation,
// son empreinte est figée dans `empreinte_source`. À l'ouverture d'une
// opportunité validée ou en commercialisation, on relève de nouveau la source :
// toute différence (`ecartsSource`) bloque la diffusion jusqu'à une nouvelle
// version validée.
//
// Les postes saisis par le consultant (honoraires, raccordements, frais…) ne
// font pas partie du relevé : ils écrasent la simulation dans la version.
//
// Versions créées avant la tâche 8 : elles n'ont pas `source_champs`. On relit
// alors les entrées du moteur (`donnees.entrees`) ; seuls les champs de la
// simulation sont comparés (le relevé du bien n'existait pas).
//
// Contrôle nocturne (ouverture automatique sans passer par l'écran) : hors de
// cette tâche. Aujourd'hui, l'écart n'est détecté qu'à l'ouverture de la fiche.

import { entreesDepuisSimulation } from "../calcul/calculOpportunite.mjs";

export const VERSION_EMPREINTE = "e1";

export const LIBELLES_CHAMPS = {
  bien_prix_vente: "Prix de vente du bien (fiche bien)",
  bien_prix_travaux: "Travaux du bien (fiche bien)",
  bien_statut: "Statut / disponibilité du bien",
  prix_affiche: "Prix affiché (simulation)",
  prix_negocie: "Prix d'acquisition (simulation)",
  travaux: "Travaux (simulation)",
  lots: "Lots et loyers (simulation)",
  apport: "Apport (simulation)",
  taux_emprunt: "Taux d'emprunt (simulation)",
  duree_emprunt: "Durée d'emprunt (simulation)",
  simulation: "Simulation source",
};

const estNombre = (v) => typeof v === "number" && Number.isFinite(v);
const nombreOuNull = (v) => {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const texteOuNull = (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** Champs de la simulation relus depuis les entrées du moteur. */
export function champsDepuisEntrees(entrees = {}) {
  const val = (k) => (entrees[k] && estNombre(entrees[k].valeur) ? entrees[k].valeur : null);
  const lotsBruts = Array.isArray(entrees.lots?.valeur) ? entrees.lots.valeur : null;
  const lots = lotsBruts
    ? lotsBruts.filter((l) => (l?.type ?? "") !== "Sélectionner").map((l) => `${l?.type ?? ""}:${estNombre(l?.loyer) ? l.loyer : ""}`).join("|")
    : null;
  return {
    prix_affiche: val("prixAffiche"), prix_negocie: val("prixAcquisition"), travaux: val("travaux"),
    lots, apport: val("apport"), taux_emprunt: val("tauxEmprunt"), duree_emprunt: val("dureeAnnees"),
  };
}

/** Relevé complet des champs qui comptent, depuis le bien et la simulation source. */
export function champsSource(bien, simulation) {
  const champs = {
    bien_prix_vente: nombreOuNull(bien?.prix_vente),
    bien_prix_travaux: nombreOuNull(bien?.prix_travaux),
    bien_statut: texteOuNull(bien?.statut),
    ...champsDepuisEntrees(entreesDepuisSimulation(simulation?.donnees || {})),
  };
  return champs;
}

/** Champs « avant » d'une version : relevé gardé, sinon relu depuis les entrées. */
export function champsDepuisVersion(donnees) {
  if (donnees && typeof donnees.source_champs === "object" && donnees.source_champs) return donnees.source_champs;
  return champsDepuisEntrees(donnees?.entrees || {});
}

// ─── Empreinte stable ────────────────────────────────────────────────────────
// Chaîne canonique (clés triées, nombres normalisés) puis condensat cyrb53
// (deux fois 32 bits). Pas de dépendance à la plateforme : même résultat
// partout. Ce n'est pas un chiffrement : c'est un témoin de changement.
function canonique(champs) {
  return Object.keys(champs).sort().map((k) => {
    const v = champs[k];
    const s = v === null || v === undefined ? "∅" : estNombre(v) ? String(Math.round(v * 100) / 100) : String(v).trim();
    return `${k}=${s}`;
  }).join(";");
}

function cyrb53(chaine, graine = 0) {
  let h1 = 0xdeadbeef ^ graine, h2 = 0x41c6ce57 ^ graine;
  for (let i = 0; i < chaine.length; i++) {
    const c = chaine.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

/** Empreinte d'un relevé de champs : identique si les champs sont identiques. */
export function empreinteChamps(champs) {
  return `${VERSION_EMPREINTE}-${cyrb53(canonique(champs || {}))}`;
}

/** Empreinte de la source actuelle (bien + simulation). */
export function empreinteSource(bien, simulation) {
  return empreinteChamps(champsSource(bien, simulation));
}

// ─── Écarts ──────────────────────────────────────────────────────────────────
const memeValeur = (a, b) => {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (estNombre(a) && estNombre(b)) return Math.abs(a - b) < 0.005;
  return String(a).trim() === String(b).trim();
};

/**
 * Compare la source actuelle à ce que la version a retenu.
 * Renvoie [{ champ, libelle, avant, apres }] (vide : aucun écart).
 * Simulation disparue : un écart « simulation » (impossible de recalculer).
 * Un champ absent du relevé « avant » (version ancienne) n'est pas comparé.
 */
export function ecartsSource(versionDonnees, bienActuel, simulationActuelle) {
  const avant = champsDepuisVersion(versionDonnees);
  const ecarts = [];
  if (!simulationActuelle) {
    ecarts.push({ champ: "simulation", libelle: LIBELLES_CHAMPS.simulation, avant: "présente", apres: "introuvable" });
  }
  const apres = champsSource(bienActuel, simulationActuelle);
  for (const champ of Object.keys(apres)) {
    if (!simulationActuelle && !champ.startsWith("bien_")) continue;
    if (!(champ in avant)) continue;
    if (!memeValeur(avant[champ], apres[champ])) {
      ecarts.push({ champ, libelle: LIBELLES_CHAMPS[champ] || champ, avant: avant[champ] ?? null, apres: apres[champ] ?? null });
    }
  }
  return ecarts;
}

/**
 * Tâche 8d : la simulation (ou le bien) a-t-elle changé depuis ce brouillon ?
 * Brouillon récent : on compare l'empreinte enregistrée (`donnees.source_empreinte`)
 * à celle de la source actuelle. Ancien brouillon sans empreinte : on compare les
 * champs relevés, sinon les entrées reprises. Source introuvable : pas de
 * comparaison possible (la reprise non plus), on ne signale rien.
 * Renvoie { change, ecarts }.
 */
export function sourceChangeDepuisBrouillon(donnees, bienActuel, simulationActuelle) {
  if (!donnees || !simulationActuelle) return { change: false, ecarts: [] };
  const ecarts = ecartsSource(donnees, bienActuel, simulationActuelle);
  if (typeof donnees.source_empreinte === "string" && donnees.source_empreinte) {
    return { change: donnees.source_empreinte !== empreinteSource(bienActuel, simulationActuelle), ecarts };
  }
  return { change: ecarts.length > 0, ecarts };
}

/** Décide s'il faut écrire l'écart en base : seulement si l'état change. */
export function majEcartsNecessaire(opportunite, ecarts) {
  const nouveau = JSON.stringify(ecarts || []);
  const ancien = JSON.stringify(opportunite?.ecarts || []);
  if ((ecarts || []).length > 0) return opportunite?.a_actualiser !== true || nouveau !== ancien;
  return false; // sans écart : on n'efface jamais un « à actualiser » ; seule une nouvelle version validée le fait.
}

/** Texte d'une valeur d'écart pour le bandeau. */
export function texteValeurEcart(v) {
  if (v === null || v === undefined) return "non renseigné";
  if (estNombre(v)) return String(v).replace(".", ",");
  return String(v);
}
