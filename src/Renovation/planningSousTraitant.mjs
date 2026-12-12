// ─────────────────────────────────────────────────────────────────────────────
// planningSousTraitant — ce que le planning (semaine et mois) montre d'un
// chantier sous-traité (projet « Chantiers sous-traités », tâche 7 ;
// docs/projets/chantiers-sous-traites.md, étape 4).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. La
// façade planningSousTraitant.js le rend au front. Les données arrivent en
// paramètre (chantiers, noms des sous-traitants, cases de la semaine, dates).
//
// Règles :
//   1. Un chantier sous-traité n'est plus une ligne où affecter nos ouvriers :
//      les lignes du planning semaine passent par filtrerChantiersNosEquipes
//      (chantierNosEquipes.mjs, tâche 6).
//   2. Historique : si la semaine affichée porte DÉJÀ des cases remplies sur
//      un chantier devenu sous-traité, sa ligne reste affichée (rien ne
//      disparaît en silence ; heures et argent de la semaine inchangés), mais
//      marquée « historique » : une case vide n'y est plus ouvrable (plus de
//      nouvelle affectation), une case remplie reste ouvrable pour être
//      consultée ou vidée.
//   3. À la place des lignes : une barre en lecture seule
//      « Sous-traitant <nom> — <chantier> » sur les jours compris entre
//      intervention_debut et intervention_fin (bornes incluses).
//      - sans sous-traitant choisi : « Sous-traitant non renseigné » ;
//      - dates absentes, incomplètes ou à l'envers : AUCUNE barre (on
//        n'invente pas de dates), et le chantier est listé à part avec la
//        raison (« dates d'intervention non renseignées »…) — invariant
//        « une impossibilité reste visible ».
//   4. Chantier interne : rien ne change (aucune barre, lignes identiques à
//      filtrerChantiersActifs tant qu'aucun chantier n'est sous-traité).
// ─────────────────────────────────────────────────────────────────────────────

import { estChantierActif } from "./chantierActif.mjs";
import { estSousTraite } from "./sousTraitance.mjs";
import { estChantierNosEquipes } from "./chantierNosEquipes.mjs";

export const ETAT_BARRE_DATEE = "datee";
export const ETAT_DATES_NON_RENSEIGNEES = "dates_non_renseignees";
export const ETAT_DEBUT_NON_RENSEIGNE = "debut_non_renseigne";
export const ETAT_FIN_NON_RENSEIGNEE = "fin_non_renseignee";
export const ETAT_DATES_INCOHERENTES = "dates_incoherentes";

export const LIBELLES_ETAT_DATES = Object.freeze({
  [ETAT_DATES_NON_RENSEIGNEES]: "dates d'intervention non renseignées",
  [ETAT_DEBUT_NON_RENSEIGNE]: "date de début d'intervention non renseignée",
  [ETAT_FIN_NON_RENSEIGNEE]: "date de fin d'intervention non renseignée",
  [ETAT_DATES_INCOHERENTES]: "dates d'intervention incohérentes (fin avant début)",
});

export const SOUS_TRAITANT_NON_RENSEIGNE = "Sous-traitant non renseigné";
export const SOUS_TRAITANT_INTROUVABLE = "Sous-traitant introuvable";
export const SOUS_TRAITANT_EN_LECTURE = "Sous-traitant (nom en cours de lecture)";

export const EXPLICATION_HISTORIQUE =
  "Chantier passé en sous-traitance : les affectations déjà saisies cette semaine sont conservées. "
  + "Les cases remplies restent consultables ; aucune nouvelle affectation n'est possible.";

const RE_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** "AAAA-MM-JJ" (début d'une date ou d'un horodatage) ou null si illisible. */
export function dateISO(valeur) {
  if (typeof valeur !== "string") return null;
  const m = RE_DATE.exec(valeur.trim());
  if (!m) return null;
  const mois = Number(m[2]), jour = Number(m[3]);
  if (mois < 1 || mois > 12 || jour < 1 || jour > 31) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Case du planning remplie ? Même définition que la grille (hasWeekActivity). */
export function celluleRemplie(cell) {
  return !!cell && !!(cell.planifie || cell.reel || cell.ouvriers?.length > 0 || cell.vehicules?.length > 0);
}

/**
 * Nom affiché du sous-traitant d'un chantier.
 * `nomsParId` : objet { id: nom }, ou null tant que la liste n'est pas lue.
 */
export function nomSousTraitant(chantier, nomsParId) {
  const id = chantier?.sous_traitant_id;
  if (id == null || String(id).trim() === "") return SOUS_TRAITANT_NON_RENSEIGNE;
  if (!nomsParId || typeof nomsParId !== "object") return SOUS_TRAITANT_EN_LECTURE;
  const nom = nomsParId[String(id)];
  if (typeof nom !== "string" || !nom.trim()) return SOUS_TRAITANT_INTROUVABLE;
  return `Sous-traitant ${nom.trim()}`;
}

/** Libellé de la barre : « Sous-traitant <nom> — <chantier> ». */
export function libelleBarre(chantier, nomsParId) {
  const nomCh = typeof chantier?.nom === "string" && chantier.nom.trim() ? chantier.nom.trim() : "chantier sans nom";
  return `${nomSousTraitant(chantier, nomsParId)} — ${nomCh}`;
}

/** Index { id: nom } depuis une liste de fournisseurs ({ id, nom }). */
export function indexNomsSousTraitants(fournisseurs) {
  const out = {};
  for (const f of Array.isArray(fournisseurs) ? fournisseurs : []) {
    if (f && f.id != null) out[String(f.id)] = typeof f.nom === "string" ? f.nom : "";
  }
  return out;
}

/**
 * Barres « Sous-traitant » : une par chantier sous-traité ACTIF (terminés
 * compris, comme le planning de l'application). Ordre de la liste conservé.
 * @returns {{ barres: Array<{chantierId,chantierNom,couleur,libelle,debut,fin}>,
 *             sansDates: Array<{chantierId,chantierNom,couleur,libelle,etat,raison}> }}
 */
export function barresSousTraitants({ chantiers, nomsParId = null } = {}) {
  const barres = [];
  const sansDates = [];
  for (const c of Array.isArray(chantiers) ? chantiers : []) {
    if (!estSousTraite(c) || !estChantierActif(c, { inclureTermines: true })) continue;
    const base = {
      chantierId: c.id, chantierNom: typeof c.nom === "string" ? c.nom : "",
      couleur: c.couleur || null, libelle: libelleBarre(c, nomsParId),
    };
    const debut = dateISO(c.intervention_debut);
    const fin = dateISO(c.intervention_fin);
    let etat = ETAT_BARRE_DATEE;
    if (!debut && !fin) etat = ETAT_DATES_NON_RENSEIGNEES;
    else if (!debut) etat = ETAT_DEBUT_NON_RENSEIGNE;
    else if (!fin) etat = ETAT_FIN_NON_RENSEIGNEE;
    else if (fin < debut) etat = ETAT_DATES_INCOHERENTES;
    if (etat === ETAT_BARRE_DATEE) barres.push({ ...base, debut, fin });
    else sansDates.push({ ...base, etat, raison: LIBELLES_ETAT_DATES[etat] });
  }
  return { barres, sansDates };
}

/** La barre couvre-t-elle ce jour ("AAAA-MM-JJ") ? Bornes incluses. */
export function barreCouvre(barre, jourISO) {
  const d = dateISO(jourISO);
  return !!barre && !!d && barre.debut <= d && d <= barre.fin;
}

/** Barres présentes un jour donné. */
export function barresDuJour(barres, jourISO) {
  return (Array.isArray(barres) ? barres : []).filter((b) => barreCouvre(b, jourISO));
}

/**
 * Barres qui touchent au moins un des jours donnés, avec le détail jour par
 * jour. `jours` : [{ jour: "Lundi", date: "AAAA-MM-JJ" }, …].
 */
export function barresDeLaPeriode(barres, jours) {
  const js = Array.isArray(jours) ? jours : [];
  const out = [];
  for (const b of Array.isArray(barres) ? barres : []) {
    const parJour = {};
    let au = false;
    for (const j of js) { const v = barreCouvre(b, j?.date); parJour[j?.jour] = v; if (v) au = true; }
    if (au) out.push({ ...b, parJour });
  }
  return out;
}

/**
 * Lignes du planning semaine.
 *   - chantiers « nos équipes » (actifs, terminés exclus, non sous-traités) ;
 *   - plus, à leur place dans la liste, les chantiers sous-traités actifs qui
 *     ont DÉJÀ une case remplie cette semaine (historique, voir l'en-tête).
 * `cells` : carte { "<chantierId>_<Jour>": case } de la semaine affichée.
 * @returns {{ lignes: object[], historique: Set<string> }}
 */
export function lignesPlanningSemaine({ chantiers, cells, jours } = {}) {
  const carte = cells && typeof cells === "object" ? cells : {};
  const js = Array.isArray(jours) ? jours : [];
  const lignes = [];
  const historique = new Set();
  for (const c of Array.isArray(chantiers) ? chantiers : []) {
    if (estChantierNosEquipes(c)) { lignes.push(c); continue; }
    if (!estChantierActif(c) || !estSousTraite(c)) continue;
    if (js.some((j) => celluleRemplie(carte[`${c.id}_${j}`]))) {
      lignes.push(c);
      historique.add(String(c.id));
    }
  }
  return { lignes, historique };
}

/**
 * Chantiers proposés dans les listes de CHOIX du planning mensuel (lier un
 * événement, filtrer) : chantiers de nos équipes, plus ceux déjà référencés
 * par un événement existant (un événement passé garde son chantier).
 */
export function chantiersChoixMensuel({ chantiers, idsDejaUtilises = [] } = {}) {
  const deja = new Set((Array.isArray(idsDejaUtilises) ? idsDejaUtilises : [...(idsDejaUtilises || [])])
    .filter((x) => x != null).map(String));
  return (Array.isArray(chantiers) ? chantiers : [])
    .filter((c) => estChantierNosEquipes(c, { inclureTermines: true }) || (c && deja.has(String(c.id))));
}
