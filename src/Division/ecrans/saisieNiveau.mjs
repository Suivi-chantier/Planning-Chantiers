// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — page « Plan v2 » : règles PURES de saisie et
// d'affichage des niveaux (aucun accès Supabase, aucune horloge).
// Façade navigateur : saisieNiveau.js. Vérifié par scripts/verif-division-page.mjs.
//
// Invariant : une hauteur inconnue reste VIDE (null) et s'affiche « inconnue »,
// jamais 0. Un 0 saisi pour l'épaisseur de plancher est une vraie valeur ;
// une hauteur sous plafond doit être strictement positive (règle de la base).
// ─────────────────────────────────────────────────────────────────────────────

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

/**
 * Formulaire de niveau { libelle, altitude, epaisseur, hsp } (textes saisis)
 * → { ok, erreurs: [texte], valeurs: { libelle, altitudeM, epaisseurPlancherM, hspM } }.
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
  return {
    ok: erreurs.length === 0,
    erreurs,
    valeurs: { libelle, altitudeM: alt.valeur, epaisseurPlancherM: ep.valeur, hspM: hsp.valeur },
  };
}

/** Niveaux d'un bâtiment, triés par ordre puis altitude connue puis création. */
export function niveauxDuBatiment(niveaux, batimentId) {
  return (niveaux || [])
    .filter((n) => n.batiment_id === batimentId)
    .slice()
    .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0)
      || (a.altitude_m ?? Infinity) - (b.altitude_m ?? Infinity)
      || String(a.created_at || "").localeCompare(String(b.created_at || "")));
}

/**
 * Étapes suivantes du projet : affichées « à venir », sans bouton actif.
 * L'import du relevé iMapper (DXF) est disponible (tâche 6) : il se lance
 * depuis la colonne « Plan » des niveaux (ecrans/plan/).
 */
export const ETAPES_A_VENIR = Object.freeze([
  { cle: "contraintes", titre: "Contraintes", detail: "Murs porteurs, gaines, chutes, fenêtres, zones interdites, hauteurs." },
  { cle: "releve", titre: "Relevé technique", detail: "Fiches A à F, équipements, bilan de préparation." },
  { cle: "decoupes", titre: "Découpes par redécoupage (mode B)", detail: "Nouvelles cloisons et circulations, édition des variantes et versions. Le regroupement de pièces (mode A) est déjà disponible : onglet « Découpes (mode A) » du plan de chaque niveau." },
  { cle: "assistant", titre: "Exports de données", detail: "Exports des données de l'étude. L'assistant IA est déjà disponible : carte « Assistant IA » de l'étude (propositions toujours à confirmer)." },
]);
