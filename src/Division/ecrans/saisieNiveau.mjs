// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — page « Plan v2 » : règles PURES de saisie et
// d'affichage des niveaux (aucun accès Supabase, aucune horloge).
// Façade navigateur : saisieNiveau.js. Vérifié par scripts/verif-division-page.mjs.
//
// Invariant : une hauteur inconnue reste VIDE (null) et s'affiche « inconnue »,
// jamais 0. Un 0 saisi pour l'épaisseur de plancher est une vraie valeur ;
// une hauteur sous plafond doit être strictement positive (règle de la base).
//
// Étage (décision de François du 17/12/2026) : choisi dans une liste, entier
// (−1 = sous-sol −1, 0 = rez-de-chaussée, 1 = 1er étage…), null = inconnu.
// Il sert seulement à ORDONNER les niveaux ; il n'est jamais converti en
// altitude. Les combles n'ont pas de valeur à part : c'est un raccourci de la
// liste qui choisit l'étage au-dessus du plus haut étage connu du bâtiment
// (le nom du niveau, « Combles », dit le reste).
// ─────────────────────────────────────────────────────────────────────────────

import { ETAGE_INCONNU, libelleEtage, etageOuNull } from "./vocabulaire.mjs";

/** Texte saisi → { valeur (nombre ou null = inconnu), erreur }. Virgule acceptée. */
export function lireMetres(texte) {
  const brut = String(texte ?? "").trim().replace(/\s+/g, "").replace(",", ".");
  if (brut === "") return { valeur: null, erreur: null };
  if (!/^-?\d+(\.\d+)?$/.test(brut)) return { valeur: null, erreur: "nombre illisible" };
  const n = Number(brut);
  if (!Number.isFinite(n)) return { valeur: null, erreur: "nombre illisible" };
  return { valeur: n, erreur: null };
}

/** Valeur en base → texte du champ de saisie (null → champ vide). */
export function metresVersSaisie(v) {
  return v === null || v === undefined ? "" : String(v).replace(".", ",");
}

/** Valeur en base → texte affiché ; null → null (l'écran écrit « inconnue »). */
export function afficherMetres(v) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
  return `${Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 3 })} m`;
}

// ── Étage ────────────────────────────────────────────────────────────────────
export const ETAGE_MIN = -3;
export const ETAGE_MAX = 15;
/** Champ « Étage » quand la colonne n'existe pas encore en base. */
export const MSG_ETAGE_EN_ATTENTE = "en attente de mise à jour de la base";
export { ETAGE_INCONNU, libelleEtage, etageOuNull };

/**
 * Choix de la liste « Étage » → [{ valeur (texte du champ), libelle }].
 * `autresEtages` : étages des autres niveaux du bâtiment (pour le raccourci « Combles »,
 * proposé seulement quand un étage est connu : jamais un étage deviné).
 */
export function optionsEtage(autresEtages = []) {
  const opts = [{ valeur: "", libelle: "Étage inconnu" }];
  for (let e = ETAGE_MIN; e <= ETAGE_MAX; e += 1) opts.push({ valeur: String(e), libelle: libelleEtage(e) });
  const connus = (autresEtages || []).map(etageOuNull).filter((e) => e !== null);
  if (connus.length) {
    const c = Math.max(...connus) + 1;
    if (c >= 0 && c <= ETAGE_MAX) opts.push({ valeur: `combles:${c}`, libelle: `Combles (${libelleEtage(c)})` });
  }
  return opts;
}

/** Texte du champ « Étage » → { valeur (entier ou null = inconnu), erreur }. « combles:N » → N. */
export function lireEtage(texte) {
  const brut = String(texte ?? "").trim().replace(/^combles:/, "");
  if (brut === "") return { valeur: null, erreur: null };
  const n = Number(brut);
  if (!/^-?\d+$/.test(brut) || n < ETAGE_MIN || n > ETAGE_MAX) return { valeur: null, erreur: "étage illisible" };
  return { valeur: n, erreur: null };
}

/** Valeur en base → texte du champ « Étage » (null → « Étage inconnu »). */
export const etageVersSaisie = (v) => (etageOuNull(v) === null ? "" : String(etageOuNull(v)));

// ── Hauteur sous plafond mesurée à la visite ─────────────────────────────────
const cleLibelle = (l) => String(l ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "");

/**
 * Hauteur sous plafond MESURÉE à la visite terrain pour un niveau du même nom
 * → { hspM, saisie, texte: « Reprendre 2,62 m mesurés à la visite » } ou null.
 * `niveauxVisite` : [{ libelle, hspM }] (aperçu de la reprise : hspM null si non mesurée).
 * Proposée seulement : rien n'est écrit tant que l'utilisateur ne clique pas.
 */
export function hspVisitePourNiveau(niveauxVisite, libelle) {
  const cle = cleLibelle(libelle);
  if (!cle) return null;
  const n = (niveauxVisite || []).find((x) => x && cleLibelle(x.libelle) === cle && Number(x.hspM) > 0);
  if (!n) return null;
  return { hspM: Number(n.hspM), saisie: metresVersSaisie(Number(n.hspM)), texte: `Reprendre ${afficherMetres(Number(n.hspM))} mesurés à la visite` };
}

/**
 * Formulaire de niveau { libelle, etage, hsp, altitude, epaisseur } (textes saisis)
 * → { ok, erreurs: [texte], valeurs: { libelle, altitudeM, epaisseurPlancherM, hspM, etage? } }.
 * `etage` n'est renvoyé que si le formulaire a un champ « Étage » (la fiche du
 * niveau de l'onglet Plan et la reprise de la visite n'en ont pas : l'étage
 * enregistré n'est alors jamais effacé).
 */
export function validerNiveau(form) {
  const erreurs = [];
  const libelle = String(form?.libelle ?? "").trim();
  if (!libelle) erreurs.push("Le nom du niveau est obligatoire (ex. « RDC », « R+1 »).");
  const alt = lireMetres(form?.altitude);
  if (alt.erreur) erreurs.push("Altitude Z : nombre illisible (ex. 3,05). Laissez vide si elle est inconnue.");
  const ep = lireMetres(form?.epaisseur);
  if (ep.erreur) erreurs.push("Épaisseur de plancher : nombre illisible (ex. 0,20). Laissez vide si elle est inconnue.");
  else if (ep.valeur !== null && ep.valeur < 0) erreurs.push("Épaisseur de plancher : elle ne peut pas être négative.");
  const hsp = lireMetres(form?.hsp);
  if (hsp.erreur) erreurs.push("Hauteur sous plafond : nombre illisible (ex. 2,50). Laissez vide si elle est inconnue.");
  else if (hsp.valeur !== null && hsp.valeur <= 0) erreurs.push("Hauteur sous plafond : elle doit être supérieure à 0. Laissez vide si elle est inconnue.");
  const valeurs = { libelle, altitudeM: alt.valeur, epaisseurPlancherM: ep.valeur, hspM: hsp.valeur };
  if (form && Object.prototype.hasOwnProperty.call(form, "etage")) {
    const et = lireEtage(form.etage);
    if (et.erreur) erreurs.push("Étage : choix illisible. Choisissez « Étage inconnu » s'il n'est pas connu.");
    valeurs.etage = et.valeur;
  }
  return { ok: erreurs.length === 0, erreurs, valeurs };
}

/**
 * Niveaux d'un bâtiment, triés par ordre puis altitude connue puis création.
 * Quand TOUS les niveaux du bâtiment ont un étage connu, l'étage passe en premier
 * (sous-sol, rez-de-chaussée, 1er…) ; sinon l'ordre de saisie reste celui d'avant.
 */
export function niveauxDuBatiment(niveaux, batimentId) {
  const liste = (niveaux || []).filter((n) => n.batiment_id === batimentId);
  const parEtage = liste.length > 0 && liste.every((n) => etageOuNull(n.etage) !== null);
  return liste
    .slice()
    .sort((a, b) => (parEtage ? etageOuNull(a.etage) - etageOuNull(b.etage) : 0)
      || (a.ordre ?? 0) - (b.ordre ?? 0)
      || (a.altitude_m ?? Infinity) - (b.altitude_m ?? Infinity)
      || String(a.created_at || "").localeCompare(String(b.created_at || "")));
}

/**
 * Étapes suivantes du projet : affichées « à venir », sans bouton actif.
 * L'import du relevé iMapper (DXF) est disponible (tâche 6) : il se lance
 * depuis la colonne « Plan » des niveaux (ecrans/plan/). Les contraintes
 * (tâche 10) se saisissent dans l'onglet « Contraintes » du même panneau ; le relevé
 * technique (tâche 11b) s'affiche sous le plan du niveau ouvert (ecrans/releve/).
 * Les découpes (mode A regroupement, mode B redécoupage, tâches 13 et 15) se
 * font dans l'onglet « Découpes » du même panneau.
 */
// Toutes les étapes sont disponibles (exports : tâche 18, assistant : tâche 17) : la carte n'est plus affichée.
export const ETAPES_A_VENIR = Object.freeze([]);
