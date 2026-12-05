// src/Renovation/bilanPeriodeAccueil.mjs — présentation de la page « Bilan de
// semaine » (BilanPeriode.jsx), demande de François du 05/12/2026 : même
// présentation que Banque / Rapprochement factures, chantiers à exporter en
// tête, blocs secondaires repliés par défaut.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// ne calcule AUCUN chiffre : il résume en une courte pastille ce que chaque
// bloc replié contient, à partir des objets déjà calculés par la page
// (calculBilanPeriodeBaseV1, bilanDecisionsV3, bilanArchiveV3…).
//
// Règle (CLAUDE.md, « une impossibilité doit rester visible ») : un état
// inconnu (relevé absent, lecture en échec, calcul en cours) a son propre
// texte et son propre ton (« inconnu » ou « attente ») ; il n'est jamais
// résumé par « aucune » ou « 0 ».

/** Tons possibles d'une pastille de résumé. */
export const TONS_RESUME = Object.freeze({
  ALERTE: "alerte",       // quelque chose à regarder
  ATTENTION: "attention", // à arbitrer, à vérifier
  NEUTRE: "neutre",       // information
  OK: "ok",               // rien à signaler (état connu)
  INCONNU: "inconnu",     // donnée indisponible : jamais confondue avec « aucun »
  ATTENTE: "attente",     // chargement ou calcul en cours
});

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
const liste = v => (Array.isArray(v) ? v : []);

/** Chantiers à exporter : nombre de cases cochées sur la présélection. */
export function resumeExportBilan(preselection) {
  const l = liste(preselection);
  const coches = l.filter(p => p && p.coche).length;
  const total = l.length;
  if (!total) return { coches: 0, total: 0, texte: "aucun chantier en cours sur la période", ton: TONS_RESUME.NEUTRE };
  if (!coches) return { coches, total, texte: `aucun chantier coché sur ${total}`, ton: TONS_RESUME.ATTENTION };
  return { coches, total, texte: `${pluriel(coches, "chantier coché", "chantiers cochés")} sur ${total}`, ton: TONS_RESUME.NEUTRE };
}

/**
 * Choix « tout cocher » / « tout décocher » : valeurs à poser, chantier par
 * chantier, dans les choix manuels de la page (même forme que basculer()).
 */
export function choixTousBilan(preselection, valeur) {
  return Object.fromEntries(liste(preselection).filter(p => p && p.chantierId != null).map(p => [p.chantierId, !!valeur]));
}

/** Alertes : relevé absent ≠ aucune alerte. */
export function resumeAlertesBilan(alertes) {
  if (!alertes || !alertes.releveDisponible) return { nombre: null, texte: "relevé pas encore disponible", ton: TONS_RESUME.INCONNU };
  const lignes = liste(alertes.lignes);
  const nombre = lignes.reduce((s, l) => s + liste(l && l.alertes).length, 0);
  if (!lignes.length) return { nombre: 0, texte: "aucune alerte", ton: TONS_RESUME.OK };
  return { nombre, texte: `${pluriel(nombre, "alerte", "alertes")} · ${pluriel(lignes.length, "chantier", "chantiers")}`, ton: TONS_RESUME.ALERTE };
}

/**
 * Décisions attendues : propositions et tâches hors devis pas encore
 * retenues ni écartées, plus les rappels de blocages.
 * @param {object} p
 * @param {Array} p.rappel        rappelBlocagesV3(...)
 * @param {Array} p.suggestions   suggestionsDecisionsV3(...)
 * @param {{charge:boolean, erreur:string|null, decisions:Array}} p.horsDevis
 * @param {object} p.choix        { [id]: true | false } choix de la période
 */
export function resumeDecisionsBilan({ rappel, suggestions, horsDevis, choix = {} }) {
  const c = choix || {};
  const propositions = [...liste(suggestions), ...(horsDevis && horsDevis.charge && !horsDevis.erreur ? liste(horsDevis.decisions) : [])];
  const aArbitrer = propositions.filter(x => c[x.id] !== true && c[x.id] !== false).length;
  const retenues = propositions.filter(x => c[x.id] === true).length;
  const nbRappels = liste(rappel).length;
  const morceaux = [];
  if (aArbitrer) morceaux.push(`${aArbitrer} à arbitrer`);
  if (retenues) morceaux.push(pluriel(retenues, "retenue", "retenues"));
  if (nbRappels) morceaux.push(pluriel(nbRappels, "rappel", "rappels"));
  if (horsDevis && !horsDevis.charge) morceaux.push("hors devis : chargement…");
  else if (horsDevis && horsDevis.erreur) morceaux.push("hors devis indisponible");
  if (!morceaux.length) return { aArbitrer: 0, texte: "rien à arbitrer", ton: TONS_RESUME.OK };
  const ton = aArbitrer ? TONS_RESUME.ATTENTION
    : horsDevis && horsDevis.erreur ? TONS_RESUME.INCONNU
      : horsDevis && !horsDevis.charge ? TONS_RESUME.ATTENTE : TONS_RESUME.NEUTRE;
  return { aArbitrer, texte: morceaux.join(" · "), ton };
}

/** Tendances par lot : « pas assez de données » n'est pas « aucune dérive ». */
export function resumeTendancesBilan(tendances) {
  const lignes = liste(tendances && tendances.lignes);
  if (!lignes.length) return { texte: "pas assez de données", ton: TONS_RESUME.INCONNU };
  return { texte: pluriel(lignes.length, "type de lot", "types de lot"), ton: TONS_RESUME.NEUTRE };
}

const TITRES_SPECIAUX_SEMAINE = new Set(["Au-delà de l'horizon du planning", "Commandes"]);

/** La semaine qui vient : calcul en cours / indisponible / nombre de chantiers prévus. */
export function resumeSemaineQuiVientBilan(sqv) {
  if (!sqv) return { texte: "calcul en cours", ton: TONS_RESUME.ATTENTE };
  if (sqv.indisponible) {
    const enCours = /calcul en cours/.test(sqv.indisponible);
    return { texte: enCours ? "calcul en cours" : "indisponible", ton: enCours ? TONS_RESUME.ATTENTE : TONS_RESUME.INCONNU };
  }
  const lignes = liste(sqv.lignes);
  const chantiers = lignes.filter(l => !TITRES_SPECIAUX_SEMAINE.has(l.titre)).length;
  const auDela = lignes.some(l => l.titre === "Au-delà de l'horizon du planning");
  const texte = chantiers ? pluriel(chantiers, "chantier prévu", "chantiers prévus") : "aucun chantier prévu";
  return { texte: auDela ? `${texte} · certains au-delà de l'horizon` : texte, ton: auDela ? TONS_RESUME.ATTENTION : TONS_RESUME.NEUTRE };
}

/** Rectifications des bilans déjà exportés : archive indisponible ≠ aucune rectification. */
export function resumeRectificationsBilan({ archiveErreur, rectifications }) {
  if (archiveErreur) return { texte: "archive indisponible", ton: TONS_RESUME.INCONNU };
  const n = liste(rectifications).length;
  if (!n) return { texte: "aucune rectification", ton: TONS_RESUME.OK };
  return { texte: pluriel(n, "rectification", "rectifications"), ton: TONS_RESUME.ATTENTION };
}

/** Bilans de clôture : chantiers à 100 % de la synthèse. */
export function chantiersTerminesBilan(synthese) {
  return liste(synthese).filter(x => x && x.avancement >= 100);
}
