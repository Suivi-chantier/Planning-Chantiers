// ─────────────────────────────────────────────────────────────────────────────
// Chiffrages types (T1, T2, T3…) — module pur.
//
// Un chiffrage type est une ligne de profero_projets dont `modele_nom` est
// renseigné (« T1 », « T2 »…). Il porte des ouvrages comme un chiffrage
// normal, mais n'a ni client, ni chantier, ni devis ProGBat : il sert de point
// de départ. « Créer un chiffrage à partir de ce type » RECOPIE ses ouvrages
// (zones, quantités, ajustements, multi-ouvrages) dans un nouveau chiffrage :
// le type n'est jamais modifié ni vidé par l'extraction.
//
// Aucun accès Supabase, aucune horloge : les identifiants des copies sont
// fournis par l'appelant (`nouvelId`).
// ─────────────────────────────────────────────────────────────────────────────

/** Vrai si la ligne de profero_projets est un chiffrage type. */
export function estChiffrageType(projet) {
  return typeof projet?.modele_nom === "string" && projet.modele_nom.trim() !== "";
}

/** Tri « naturel » des noms : T2 avant T10. */
export function comparerNomsTypes(a, b) {
  return String(a || "").localeCompare(String(b || ""), "fr", { numeric: true, sensitivity: "base" });
}

/** Sépare les chiffrages normaux des chiffrages types (types triés par nom). */
export function separerChiffrages(projets = []) {
  const chiffrages = [], types = [];
  for (const p of projets || []) (estChiffrageType(p) ? types : chiffrages).push(p);
  types.sort((a, b) => comparerNomsTypes(a.modele_nom, b.modele_nom));
  return { chiffrages, types };
}

/** Premier nom « Tn » libre (T1, puis T2…), insensible à la casse. */
export function proposerNomType(types = []) {
  const pris = new Set((types || []).map((t) => String(t?.modele_nom || "").trim().toLowerCase()));
  for (let n = 1; ; n++) if (!pris.has(`t${n}`)) return `T${n}`;
}

/**
 * Contrôle d'un nom de chiffrage type. Renvoie un message d'erreur, ou null.
 * `idCourant` : le type en cours de renommage (il peut garder son nom).
 */
export function erreurNomType(nom, types = [], idCourant = null) {
  const n = String(nom || "").trim();
  if (!n) return "Donne un nom au chiffrage type (ex. T1).";
  if (n.length > 60) return "Nom trop long (60 caractères au plus).";
  const doublon = (types || []).some((t) => t?.id !== idCourant && String(t?.modele_nom || "").trim().toLowerCase() === n.toLowerCase());
  return doublon ? `Le chiffrage type « ${n} » existe déjà.` : null;
}

// Colonnes d'une ligne qui ne sont JAMAIS recopiées : identité, rattachement,
// horodatage, lien ProGBat. Le multi-ouvrage est re-pointé vers sa copie.
const COLONNES_NON_COPIEES = ["id", "projet_id", "created_at", "updated_at", "progbat_ligne_id", "multi_ouvrage_id"];

// Conditions de vente du chiffrage (coefficient / taux horaire global) : elles
// suivent le type dans le nouveau chiffrage, pour que les prix recalculés
// soient ceux que le type affiche.
export const COLONNES_CONDITIONS = [
  "mode_coefficient", "coefficient_global_id", "coefficient_global_valeur", "coefficient_global_libelle",
  "mode_taux_horaire", "taux_horaire_global_id", "taux_horaire_global_valeur", "taux_horaire_global_libelle",
];

/** Conditions de vente du type, à poser sur le nouveau chiffrage (clés présentes seulement). */
export function conditionsDuType(type) {
  const r = {};
  for (const c of COLONNES_CONDITIONS) if (type && c in type && type[c] !== undefined) r[c] = type[c];
  return r;
}

/**
 * Copie des ouvrages d'un type vers un nouveau chiffrage.
 *   lignes : lignes du type (profero_ouvrages_selectionnes)
 *   multis : multi-ouvrages du type (profero_multi_ouvrages), ou null
 *   projetId : id du nouveau chiffrage
 *   nouvelId : () => uuid
 * Renvoie { multis, lignes, principaux } :
 *   multis    → à insérer d'abord (principal_ligne_id à null) ;
 *   lignes    → à insérer ensuite ;
 *   principaux → [{ multiId, ligneId }] à poser après l'insertion des lignes.
 * Les objets d'entrée ne sont jamais modifiés.
 */
export function copierOuvragesType({ lignes = [], multis = [], projetId, nouvelId }) {
  if (!projetId) throw new Error("copierOuvragesType : projetId manquant");
  if (typeof nouvelId !== "function") throw new Error("copierOuvragesType : nouvelId manquant");
  const idsMultis = new Map((multis || []).map((m) => [m.id, nouvelId()]));
  const idsLignes = new Map((lignes || []).map((l) => [l.id, nouvelId()]));
  const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

  const multisCopies = (multis || []).map((m) => ({
    id: idsMultis.get(m.id), projet_id: projetId,
    libelle_commercial: m.libelle_commercial, lot_affichage: m.lot_affichage, zone: m.zone,
    ajustement_ht: num(m.ajustement_ht) ?? 0, ordre: m.ordre ?? null, principal_ligne_id: null,
  }));

  const lignesCopiees = (lignes || []).map((l) => {
    const copie = {};
    for (const [k, v] of Object.entries(l)) if (!COLONNES_NON_COPIEES.includes(k)) copie[k] = v;
    copie.id = idsLignes.get(l.id);
    copie.projet_id = projetId;
    const mid = l.multi_ouvrage_id ? idsMultis.get(l.multi_ouvrage_id) : null;
    if (mid) copie.multi_ouvrage_id = mid;
    return copie;
  });

  const principaux = (multis || [])
    .map((m) => ({ multiId: idsMultis.get(m.id), ligneId: m.principal_ligne_id ? idsLignes.get(m.principal_ligne_id) : null }))
    .filter((x) => x.multiId && x.ligneId);

  return { multis: multisCopies, lignes: lignesCopiees, principaux };
}

/**
 * Phrase du compte rendu affiché après l'extraction. Une ligne dont l'ouvrage
 * a disparu de la bibliothèque garde le prix du type : c'est dit, pas caché.
 */
export function resumeExtraction({ nomType, nbLignes = 0, nbRecalculees = 0, nbSansSource = 0, erreur = null }) {
  if (erreur) return `Chiffrage créé à partir de « ${nomType} », mais ${erreur}`;
  if (nbLignes === 0) return `Chiffrage créé à partir de « ${nomType} » : ce type ne contient aucun ouvrage.`;
  const s = (n) => (n > 1 ? "s" : "");
  let t = `${nbLignes} ligne${s(nbLignes)} recopiée${s(nbLignes)} depuis le chiffrage type « ${nomType} » (le type reste inchangé).`;
  if (nbRecalculees > 0) t += ` ${nbRecalculees} recalculée${s(nbRecalculees)} aux prix actuels de la bibliothèque.`;
  if (nbSansSource > 0) t += ` ${nbSansSource} ligne${s(nbSansSource)} sans ouvrage dans la bibliothèque : prix du type conservé${s(nbSansSource)}.`;
  return t;
}
