// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/habilitations.mjs — fiche compétences par collaborateur
// (projet Pôle Énergie, tâche 3.1 ; plan de lancement de François, partie
// « Fiche compétences par collaborateur » et « Dates réglementaires »).
//
// Règles du plan :
//   - nouvelles catégories d'attestation d'aptitude au 1er janvier 2027 :
//     A1, A2, B, C, D, E, V ; Profero vise A1 (gaz fluorés + hydrocarbures,
//     sous-catégorie A1 HC). A2 est limitée aux charges de moins de 3 kg :
//     elle n'est pas acceptée pour les interventions fluides de Profero ;
//   - habilitation électrique BR ou B1V / B2V ;
//   - les attestations délivrées après le 12 mars 2024 finissent au plus tard
//     le 12 mars 2029 ;
//   - relance 6 mois avant l'échéance.
//
// États d'une attestation à une date donnée : valide, échéance dans 6 mois,
// expirée, « date de validité non renseignée » (jamais « valide »), remplacée,
// retirée. Une attestation remplacée ou retirée ne compte plus.
//
// Contrôles (non branchés ici, voir docs/projets/pole-energie.md, tâche 3.1) :
// peutIntervenirFluides et peutValiderMiseEnService.
//
// Module pur : aucun accès Supabase, aucune horloge (la date est TOUJOURS
// passée en paramètre), aucun effet de bord. Seul import : les fonctions de
// dates du module pur du parc. Façade : habilitations.js.
// Contrôlé par scripts/verif-energie-habilitations.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { lireDate, ajouterMois, dateFr } from "./parcEquipements.mjs";

export const TYPE_FLUIDES = "aptitude_fluides";
export const TYPE_ELECTRIQUE = "habilitation_electrique";
export const TYPE_AUTRE = "autre";

export const TYPES_HABILITATION = Object.freeze([
  Object.freeze({ id: TYPE_FLUIDES, label: "Attestation d'aptitude fluides" }),
  Object.freeze({ id: TYPE_ELECTRIQUE, label: "Habilitation électrique" }),
  Object.freeze({ id: TYPE_AUTRE, label: "Autre habilitation" }),
]);

/** Catégories d'aptitude au 1er janvier 2027 (A1 HC = A1 avec la sous-catégorie hydrocarbures). */
export const CATEGORIES_FLUIDES = Object.freeze(["A1", "A1 HC", "A2", "B", "C", "D", "E", "V"]);
/** Catégories qui permettent une intervention fluides chez Profero (plan : viser A1). */
export const CATEGORIES_FLUIDES_ACCEPTEES = Object.freeze(["A1", "A1 HC"]);
/** Habilitations électriques proposées (le plan demande BR ou B1V / B2V). */
export const CATEGORIES_ELECTRIQUES = Object.freeze(["BR", "B1V", "B2V", "B1", "B2", "BC", "BE", "BS", "B0", "H0V"]);
export const CATEGORIES_ELECTRIQUES_PLAN = Object.freeze(["BR", "B1V", "B2V"]);

/** Attestations délivrées à partir du 12/03/2024 : fin au plus tard le 12/03/2029. */
export const DELIVRANCE_PLAFONNEE_DEPUIS = "2024-03-12";
export const FIN_AU_PLUS_TARD = "2029-03-12";
export const MOIS_RELANCE = 6;

export const STATUTS_HABILITATION = Object.freeze([
  Object.freeze({ id: "active", label: "En cours" }),
  Object.freeze({ id: "remplacee", label: "Remplacée" }),
  Object.freeze({ id: "retiree", label: "Retirée" }),
]);

export const DATE_NON_RENSEIGNEE = "date de validité non renseignée";

const texte = (v) => (v === null || v === undefined ? "" : String(v)).trim();
const iso = (v) => (lireDate(v) ? texte(v).slice(0, 10) : null);

export function libelleType(id) {
  return TYPES_HABILITATION.find((t) => t.id === id)?.label || "Type inconnu";
}

/** Libellé court : « Aptitude fluides A1 », « Habilitation électrique BR », « CACES R489 ». */
export function libelleHabilitation(h = {}) {
  const cat = texte(h.categorie);
  if (h.type === TYPE_FLUIDES) return `Aptitude fluides ${cat || "(catégorie non renseignée)"}`;
  if (h.type === TYPE_ELECTRIQUE) return `Habilitation électrique ${cat || "(catégorie non renseignée)"}`;
  return cat || "Autre habilitation";
}

/** Vrai si l'attestation est encore en cours (ni remplacée, ni retirée). */
export function estActive(h) {
  return !!h && (texte(h.statut) || "active") === "active";
}

/**
 * Fin de validité à retenir. Pour une aptitude fluides délivrée à partir du
 * 12/03/2024 (ou sans date de délivrance : toute attestation des nouvelles
 * catégories l'est forcément), la fin est ramenée au 12/03/2029 si la date
 * saisie va au-delà. → { date|null, plafonnee }
 */
export function finValidite(h = {}) {
  const fin = iso(h.date_fin_validite);
  if (!fin) return { date: null, plafonnee: false };
  const deliv = iso(h.date_delivrance);
  const concernee = h.type === TYPE_FLUIDES && (!deliv || deliv >= DELIVRANCE_PLAFONNEE_DEPUIS);
  if (concernee && fin > FIN_AU_PLUS_TARD) return { date: FIN_AU_PLUS_TARD, plafonnee: true };
  return { date: fin, plafonnee: false };
}

/**
 * État d'une attestation à la date `aDate` (« AAAA-MM-JJ », fournie par
 * l'appelant). Valide jusqu'au jour de fin inclus.
 * → { code, texte, fin, relanceLe, plafonnee }
 *   code : "valide" | "echeance" | "expiree" | "date_inconnue" | "remplacee" | "retiree" | "inconnu"
 */
export function etatHabilitation(h = {}, aDate) {
  const statut = texte(h.statut) || "active";
  const { date: fin, plafonnee } = finValidite(h);
  const relanceLe = fin ? ajouterMois(fin, -MOIS_RELANCE) : null;
  const base = { fin, relanceLe, plafonnee };
  const note = plafonnee ? ` (fin ramenée au ${dateFr(FIN_AU_PLUS_TARD)} : attestation délivrée après le ${dateFr(DELIVRANCE_PLAFONNEE_DEPUIS)})` : "";
  if (statut === "remplacee") return { ...base, code: "remplacee", texte: "Remplacée par une attestation plus récente" };
  if (statut === "retiree") return { ...base, code: "retiree", texte: `Retirée${texte(h.statut_motif) ? ` : ${texte(h.statut_motif)}` : ""}` };
  if (!fin) return { ...base, code: "date_inconnue", texte: `${DATE_NON_RENSEIGNEE[0].toUpperCase()}${DATE_NON_RENSEIGNEE.slice(1)}` };
  const jour = iso(aDate);
  if (!jour) return { ...base, code: "inconnu", texte: `Fin de validité le ${dateFr(fin)} (date du jour inconnue : état non calculable)${note}` };
  if (jour > fin) return { ...base, code: "expiree", texte: `Expirée : fin de validité le ${dateFr(fin)}${note}` };
  if (jour >= relanceLe) return { ...base, code: "echeance", texte: `Échéance le ${dateFr(fin)} : moins de ${MOIS_RELANCE} mois, à renouveler${note}` };
  return { ...base, code: "valide", texte: `Valide jusqu'au ${dateFr(fin)}${note}` };
}

const PRIORITE_ETAT = { valide: 0, echeance: 1, inconnu: 2, date_inconnue: 3, expiree: 4, remplacee: 5, retiree: 6 };

function controleFluides(habilitations, aDate, action) {
  const actives = (Array.isArray(habilitations) ? habilitations : []).filter((h) => h && h.type === TYPE_FLUIDES && estActive(h));
  const refus = (raison, habilitation = null) => ({ ok: false, raison: `${action} impossible : ${raison}.`, avertissement: null, habilitation });
  if (!iso(aDate)) return refus("date de l'intervention inconnue");
  if (actives.length === 0) return refus("aucune attestation d'aptitude fluides enregistrée");
  const acceptees = actives.filter((h) => CATEGORIES_FLUIDES_ACCEPTEES.includes(texte(h.categorie)));
  if (acceptees.length === 0) {
    const cats = [...new Set(actives.map((h) => texte(h.categorie) || "non renseignée"))].join(", ");
    return refus(`attestation d'aptitude de catégorie ${cats} ; il faut la catégorie A1 (ou A1 HC)`, actives[0]);
  }
  const notees = acceptees
    .map((h) => ({ h, etat: etatHabilitation(h, aDate) }))
    .sort((a, b) => (PRIORITE_ETAT[a.etat.code] - PRIORITE_ETAT[b.etat.code]) || String(b.etat.fin || "").localeCompare(String(a.etat.fin || "")));
  const { h, etat } = notees[0];
  const num = texte(h.numero_attestation) ? ` n° ${texte(h.numero_attestation)}` : "";
  if (etat.code === "valide") return { ok: true, raison: null, avertissement: null, habilitation: h, etat };
  if (etat.code === "echeance") {
    return { ok: true, raison: null, avertissement: `Attestation d'aptitude${num} : échéance le ${dateFr(etat.fin)}, à renouveler.`, habilitation: h, etat };
  }
  if (etat.code === "date_inconnue") return { ...refus(`attestation d'aptitude ${texte(h.categorie)}${num} : ${DATE_NON_RENSEIGNEE}`, h), etat };
  if (etat.code === "expiree") return { ...refus(`attestation d'aptitude ${texte(h.categorie)}${num} expirée (fin de validité le ${dateFr(etat.fin)})`, h), etat };
  return { ...refus(`état de l'attestation d'aptitude${num} non calculable`, h), etat };
}

/**
 * Le technicien peut-il être affecté à une intervention fluides à la date
 * `aDate` ? Vrai seulement avec une attestation d'aptitude fluides en cours,
 * de catégorie A1 ou A1 HC, valide à cette date (y compris « échéance dans
 * 6 mois », avec un avertissement). Sinon : `raison` en clair.
 * `habilitations` : les attestations DE CE technicien (lignes de la table).
 * → { ok, raison, avertissement, habilitation, etat }
 */
export function peutIntervenirFluides(habilitations, aDate) {
  return controleFluides(habilitations, aDate, "Intervention fluides");
}

/** Même règle pour valider (signer) une fiche de mise en service à la date `aDate`. */
export function peutValiderMiseEnService(habilitations, aDate) {
  return controleFluides(habilitations, aDate, "Validation de la mise en service");
}

/** Meilleure habilitation électrique en cours (état), ou null si aucune. */
export function etatElectrique(habilitations, aDate) {
  const notees = (Array.isArray(habilitations) ? habilitations : [])
    .filter((h) => h && h.type === TYPE_ELECTRIQUE && estActive(h))
    .map((h) => ({ h, etat: etatHabilitation(h, aDate), duPlan: CATEGORIES_ELECTRIQUES_PLAN.includes(texte(h.categorie)) }))
    .sort((a, b) => (Number(b.duPlan) - Number(a.duPlan)) || (PRIORITE_ETAT[a.etat.code] - PRIORITE_ETAT[b.etat.code]));
  return notees[0] || null;
}

/** Attestations d'un collaborateur (resource_id), actives d'abord, puis par fin de validité décroissante. */
export function habilitationsDe(liste, resourceId) {
  const rang = (h) => (estActive(h) ? 0 : 1);
  return (Array.isArray(liste) ? liste : [])
    .filter((h) => h && String(h.resource_id) === String(resourceId))
    .sort((a, b) => (rang(a) - rang(b)) || String(a.type).localeCompare(String(b.type))
      || String(b.date_fin_validite || "").localeCompare(String(a.date_fin_validite || "")));
}

/** Synthèse d'un technicien pour la page. */
export function syntheseTechnicien(habilitations, aDate) {
  const fluides = peutIntervenirFluides(habilitations, aDate);
  const elec = etatElectrique(habilitations, aDate);
  return {
    fluides,
    electrique: elec
      ? { ...elec.etat, categorie: texte(elec.h.categorie), duPlan: elec.duPlan }
      : { code: "absente", texte: "Aucune habilitation électrique enregistrée", categorie: "", duPlan: false },
  };
}

/**
 * Techniciens à proposer : ressources « personne » actives du planning,
 * plus toute ressource (même inactive) qui porte déjà une attestation.
 */
export function techniciensAffiches(ressources, habilitations) {
  const avec = new Set((Array.isArray(habilitations) ? habilitations : []).map((h) => String(h?.resource_id)));
  return (Array.isArray(ressources) ? ressources : [])
    .filter((r) => r && ((r.kind === "personne" && r.actif !== false) || avec.has(String(r.id))))
    .sort((a, b) => String(a.nom_planning || a.nom || "").localeCompare(String(b.nom_planning || b.nom || ""), "fr"));
}

// ─── Saisie ↔ ligne ─────────────────────────────────────────────────────────
export function habilitationVide(resourceId = "", type = TYPE_FLUIDES) {
  return {
    resource_id: resourceId || "", type, categorie: type === TYPE_FLUIDES ? "A1" : type === TYPE_ELECTRIQUE ? "BR" : "",
    numero_attestation: "", organisme: "", date_delivrance: "", date_fin_validite: "",
    justificatif_chemin: "", justificatif_nom: "", statut: "active", statut_le: "", statut_motif: "", remplacee_par: "",
  };
}

export function depuisLigne(l = {}) {
  const s = habilitationVide(l.resource_id || "", l.type || TYPE_FLUIDES);
  for (const k of Object.keys(s)) s[k] = l[k] === null || l[k] === undefined ? "" : String(l[k]);
  s.statut = s.statut || "active";
  return s;
}

/** Saisie → colonnes de la table (vide = null ; jamais de valeur inventée). */
export function versLigne(s = {}) {
  const t = (k) => texte(s[k]) || null;
  const statut = ["active", "remplacee", "retiree"].includes(texte(s.statut)) ? texte(s.statut) : "active";
  return {
    resource_id: t("resource_id"),
    type: t("type"),
    categorie: t("categorie"),
    numero_attestation: t("numero_attestation"),
    organisme: t("organisme"),
    date_delivrance: iso(s.date_delivrance),
    date_fin_validite: iso(s.date_fin_validite),
    justificatif_chemin: t("justificatif_chemin"),
    justificatif_nom: t("justificatif_nom"),
    statut,
    statut_le: statut === "active" ? null : iso(s.statut_le),
    statut_motif: statut === "active" ? null : t("statut_motif"),
    remplacee_par: statut === "remplacee" ? t("remplacee_par") : null,
  };
}

/** Liste des points à corriger avant d'enregistrer (vide = enregistrable). */
export function erreursSaisie(s = {}) {
  const e = [];
  const type = texte(s.type);
  const cat = texte(s.categorie);
  if (!texte(s.resource_id)) e.push("collaborateur");
  if (!TYPES_HABILITATION.some((t) => t.id === type)) e.push("type d'habilitation");
  if (type === TYPE_FLUIDES && !CATEGORIES_FLUIDES.includes(cat)) e.push("catégorie d'aptitude (A1, A1 HC, A2, B, C, D, E ou V)");
  if (type === TYPE_ELECTRIQUE && !CATEGORIES_ELECTRIQUES.includes(cat)) e.push("catégorie d'habilitation électrique");
  if (type === TYPE_AUTRE && !cat) e.push("intitulé de l'habilitation");
  for (const [k, lib] of [["date_delivrance", "date de délivrance"], ["date_fin_validite", "date de fin de validité"]]) {
    if (texte(s[k]) && !iso(s[k])) e.push(`${lib} illisible`);
  }
  const deliv = iso(s.date_delivrance);
  const fin = iso(s.date_fin_validite);
  if (deliv && fin && fin < deliv) e.push("fin de validité antérieure à la délivrance");
  if (type === TYPE_FLUIDES && fin && fin > FIN_AU_PLUS_TARD && (!deliv || deliv >= DELIVRANCE_PLAFONNEE_DEPUIS)) {
    e.push(`fin de validité au plus tard le ${dateFr(FIN_AU_PLUS_TARD)} (attestation délivrée après le ${dateFr(DELIVRANCE_PLAFONNEE_DEPUIS)})`);
  }
  if (texte(s.statut) === "retiree" && !texte(s.statut_motif)) e.push("motif du retrait");
  return e;
}
