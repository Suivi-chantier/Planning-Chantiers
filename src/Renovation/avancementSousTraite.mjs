// ─────────────────────────────────────────────────────────────────────────────
// avancementSousTraite — avancement saisi à la main, ouvrage par ouvrage, pour
// un chantier sous-traité (projet « Chantiers sous-traités », tâche 4 ;
// docs/projets/chantiers-sous-traites.md, règle « Avancement saisi à la main,
// par ouvrage, sans recalcul parallèle »).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// ouvrages arrivent en paramètre, une copie modifiée est rendue. Façade front :
// avancementSousTraite.js.
//
// PRINCIPE — aucun deuxième calcul. Le % saisi est écrit dans les TÂCHES de
// l'ouvrage, comme le ferait un conducteur, puis tout le circuit existant le
// lit tel quel : avancementOuvrage / avancementOuvrageExact (chantierFinance),
// sauvegarde du phasage, journal d'avancement daté (déclencheur
// trg_avancement_journal), production, relevés, Bilan.
//
// 1. Ouvrage SANS tâche (cas normal d'un chantier sous-traité) : on lui ajoute
//    UNE tâche gérée par l'application, marquée geree_par: "sous_traitance",
//    libellée « Réalisé par le sous-traitant », dont l'avancement = le % saisi.
//    Heures : 0 prévue (heures_estimees 0), 0 vendue, aucun ratio, aucun
//    ouvrier. Avec un poids nul, avancementOuvrage prend la moyenne simple
//    de ses tâches ; la tâche gérée étant seule, l'ouvrage vaut EXACTEMENT le
//    % saisi. La règle « chantier sous-traité = 0 heure vendue / 0 heure
//    prévue » est donc respectée sans contradiction avec la pondération.
//    Son identifiant est stable (« st_<id de l'ouvrage> ») : le journal
//    d'avancement suit la même tâche d'une saisie à l'autre. À sa création le
//    serveur journalise « 0 → % » : la production passée reste 0, comme pour
//    un ouvrage qui n'avait pas commencé.
//
// 2. Ouvrage qui a DÉJÀ des tâches (créées à la main, ex. PROD'HOMME le 12/12) :
//    on n'ajoute PAS de tâche gérée et on ne supprime rien (la reprise est la
//    tâche 9). Le % saisi est écrit sur toutes les tâches qui portent
//    l'avancement de l'ouvrage (même sélection que chantierFinance : hors
//    devis exclues sauf si toutes le sont, reprises exclues sauf si toutes le
//    sont). Toutes au même %, la moyenne — pondérée ou non — vaut le %.
//    Raison de ne pas ajouter la tâche gérée ici : l'avancement d'un ouvrage
//    à une date passée se lit avec la composition ACTUELLE de ses tâches ; une
//    tâche nouvelle, à 0 % avant la saisie, diluerait les % passés (un
//    ouvrage à 100 % hier apparaîtrait à 50 %) et fausserait la production
//    déjà comptée. Le % affiché reste avancementOuvrage(ouvrage) : rien n'est
//    perdu tant qu'on ne touche pas au curseur.
//
// Seuls les ouvrages dont le % CHANGE sont réécrits ; un % identique ne
// touche rien (ni tâche, ni journal).
// ─────────────────────────────────────────────────────────────────────────────

import { avancementOuvrage, tacheHorsDevis, tacheReprise } from "../chantierFinance.mjs";

export const GEREE_PAR_SOUS_TRAITANCE = "sous_traitance";
export const LIBELLE_TACHE_SOUS_TRAITANT = "Réalisé par le sous-traitant";

/** Tâche créée et tenue par l'application pour un chantier sous-traité ? */
export function estTacheGereeSousTraitance(tache) {
  return !!tache && typeof tache === "object" && tache.geree_par === GEREE_PAR_SOUS_TRAITANCE;
}

/** Identifiant stable de la tâche gérée d'un ouvrage. */
export function idTacheSousTraitance(ouvrage) {
  return `st_${ouvrage?.id ?? ""}`;
}

/** % saisi nettoyé : entier 0-100 (« 50 », « 50,4 », 120 → 100), ou null si illisible. */
export function normaliserPourcentageSaisi(valeur) {
  if (valeur == null || valeur === "") return null;
  const n = typeof valeur === "number" ? valeur : Number(String(valeur).replace(",", ".").replace(/[\s%]/g, ""));
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Nouvelle tâche gérée (aucune heure, aucun ouvrier). */
export function nouvelleTacheSousTraitance(ouvrage, pourcentage) {
  return {
    id: idTacheSousTraitance(ouvrage),
    nom: LIBELLE_TACHE_SOUS_TRAITANT,
    geree_par: GEREE_PAR_SOUS_TRAITANCE,
    avancement: pourcentage,
    ratio: null,
    ouvriers: [],
    heures_estimees: 0,
    heures_vendues: 0,
    heures_reelles: null,
  };
}

// Tâches qui portent l'avancement de l'ouvrage : MÊME sélection que
// tachesPondereesOuvrage (chantierFinance.mjs), sans le poids.
function tachesPorteuses(taches) {
  const list = Array.isArray(taches) ? taches : [];
  const comp = list.filter(t => !tacheHorsDevis(t));
  const base = comp.length > 0 ? comp : list;
  const sansReprise = base.filter(t => !tacheReprise(t));
  return sansReprise.length > 0 ? sansReprise : base;
}

/** % affiché pour l'ouvrage : son avancement actuel, lu par le module de calcul. */
export function avancementAfficheOuvrage(ouvrage) {
  return avancementOuvrage(ouvrage);
}

/**
 * L'ouvrage a-t-il des tâches autres que la tâche gérée (créées à la main) ?
 * Sert à l'écran pour prévenir que le % s'applique à ces tâches.
 */
export function aDesTachesManuelles(ouvrage) {
  return (ouvrage?.taches || []).some(t => !estTacheGereeSousTraitance(t));
}

/**
 * Applique un % saisi à un ouvrage.
 * Rend { ouvrage, modifie, tachesModifiees } : `ouvrage` est une copie (ou
 * l'objet reçu s'il n'y a rien à changer), `tachesModifiees` les ids des
 * tâches dont l'avancement change (pour dater le journal).
 */
export function appliquerAvancementSaisi(ouvrage, valeur) {
  const p = normaliserPourcentageSaisi(valeur);
  const inchange = { ouvrage, modifie: false, tachesModifiees: [] };
  if (!ouvrage || typeof ouvrage !== "object" || p == null) return inchange;
  if (avancementOuvrage(ouvrage) === p && tachesPorteuses(ouvrage.taches).every(t => Number(t.avancement) === p)) {
    return inchange;
  }
  const taches = Array.isArray(ouvrage.taches) ? ouvrage.taches : [];
  if (taches.length === 0) {
    if (p === 0) return inchange; // 0 % sans tâche : l'ouvrage vaut déjà 0
    const t = nouvelleTacheSousTraitance(ouvrage, p);
    return { ouvrage: { ...ouvrage, taches: [t] }, modifie: true, tachesModifiees: [t.id] };
  }
  const porteuses = new Set(tachesPorteuses(taches));
  const tachesModifiees = [];
  const nouvelles = taches.map(t => {
    if (!porteuses.has(t) || Number(t.avancement) === p) return t;
    tachesModifiees.push(t.id);
    return { ...t, avancement: p };
  });
  if (tachesModifiees.length === 0) return inchange;
  return { ouvrage: { ...ouvrage, taches: nouvelles }, modifie: true, tachesModifiees };
}

/**
 * Applique un % saisi à l'ouvrage `ouvrageId` d'une liste.
 * Rend { ouvrages, modifie, tachesModifiees } (liste inchangée si rien ne bouge).
 */
export function appliquerAvancementSaisiDansListe(ouvrages, ouvrageId, valeur) {
  const list = Array.isArray(ouvrages) ? ouvrages : [];
  let resultat = { modifie: false, tachesModifiees: [] };
  const suivants = list.map(o => {
    if (!o || o.id !== ouvrageId) return o;
    const r = appliquerAvancementSaisi(o, valeur);
    resultat = r;
    return r.ouvrage;
  });
  return { ouvrages: resultat.modifie ? suivants : list, modifie: resultat.modifie, tachesModifiees: resultat.tachesModifiees };
}
