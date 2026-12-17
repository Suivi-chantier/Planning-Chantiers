// src/Invest/crm/decalageDossier.mjs — « Décaler le dossier » / « Reprendre le dossier »
// (projet crm-frise-4-phases, tâche 3b).
//
// Besoin (Matthieu, 17/12/2026) : le financement ne passe pas, les clients retravaillent leur dossier pendant
// des semaines ou des mois ; on décale le dossier à une date de reprise.
//
// Module PUR : aucun accès Supabase, aucune horloge (date du jour et instant passés en paramètre).
// Façade front : ./decalageDossier.js.
//
// Données (migration 20261217150458_invest_dossiers_decalage, colonnes de invest_dossiers) :
//   statut = « suspendu » (statut existant)  → le dossier est décalé ;
//   date_reprise_prevue, motif_decalage, decale_le, decale_par_id, statut_avant_decalage ;
//   repris_le, repris_par_id                 → écrits par « Reprendre le dossier ».
// Historique : la reprise NE VIDE PAS la date ni le motif (dernier décalage gardé sur la ligne) ; le changement
// de statut est tracé par le journal du dossier (déclencheur existant). Une date n'est lue comme « reprise
// prévue » que si elle appartient au décalage EN COURS (decale_le postérieur à repris_le), jamais une date
// d'un décalage précédent.
//
// Règles (décisions de Matthieu) :
//   - décaler : motif obligatoire (« Financement à retravailler », « Client indisponible », « Autre » +
//     précision) et date de reprise obligatoire et FUTURE ;
//   - la carte reste dans sa phase, grisée, en fin de colonne, hors « à traiter » tant que la date n'est pas
//     atteinte ;
//   - à la date : rappel rouge, le dossier compte dans « à traiter » (sinon personne ne le voit) mais RESTE
//     décalé tant que le conseiller n'a pas cliqué « Reprendre le dossier » ;
//   - dossier suspendu sans date (dossiers repris avant cette tâche) : « date de reprise non renseignée »,
//     jamais une date inventée.

export const MOTIFS_DECALAGE = Object.freeze([
  Object.freeze({ cle: "financement", libelle: "Financement à retravailler" }),
  Object.freeze({ cle: "client_indisponible", libelle: "Client indisponible" }),
  Object.freeze({ cle: "autre", libelle: "Autre" }),
]);
/** Longueur maximale du motif (contrainte invest_dossiers_motif_decalage_longueur). */
export const LONGUEUR_MAX_MOTIF_DECALAGE = 500;
/** Statuts d'où l'on peut décaler ; « suspendu » = déjà décalé (on peut alors changer la date ou le motif). */
export const STATUTS_DECALABLES = Object.freeze(["ouvert", "actif", "suspendu"]);
export const STATUT_DECALE = "suspendu";
export const LIBELLE_GESTE_DECALER = "Décaler le dossier";
export const LIBELLE_GESTE_REPRENDRE = "Reprendre le dossier";

const texte = (v) => String(v ?? "").trim();
const estDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(texte(v)) && !Number.isNaN(Date.parse(`${texte(v)}T12:00:00Z`));
const jourIso = (v) => (texte(v) ? texte(v).slice(0, 10) : "");
export const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const joursEntre = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

/**
 * Motif complet à enregistrer. `motif` = clé de MOTIFS_DECALAGE, ou { cle|motif, precision }.
 * « Autre » exige une précision ; sinon la précision est ajoutée après un tiret.
 */
export function texteMotifDecalage(motif) {
  const cle = texte(typeof motif === "object" && motif ? (motif.cle ?? motif.motif) : motif);
  const precision = texte(typeof motif === "object" && motif ? motif.precision : "");
  const m = MOTIFS_DECALAGE.find((x) => x.cle === cle);
  if (!m) return { texte: "", erreurs: ["Choisissez le motif du décalage."] };
  if (m.cle === "autre" && !precision) return { texte: "", erreurs: ["Précisez le motif (obligatoire pour « Autre »)."] };
  const t = m.cle === "autre" ? precision : (precision ? `${m.libelle} — ${precision}` : m.libelle);
  if (t.length > LONGUEUR_MAX_MOTIF_DECALAGE) return { texte: "", erreurs: [`Motif trop long (${LONGUEUR_MAX_MOTIF_DECALAGE} caractères au plus).`] };
  return { texte: t, erreurs: [] };
}

/**
 * Prépare le décalage d'un dossier.
 * @param {object} dossier      ligne invest_dossiers (id, statut, et colonnes de décalage si déjà décalé)
 * @param {string|object} motif clé de MOTIFS_DECALAGE ou { cle, precision }
 * @param {string} dateReprise  AAAA-MM-JJ, strictement après `aujourdhui`
 * @param {string} aujourdhui   AAAA-MM-JJ
 * @param {object} options      { monId, maintenantIso } — auteur et instant de l'écriture (pas d'horloge ici)
 * @returns {{ erreurs: string[], patch: object|null, recap: object|null }}
 */
export function preparerDecalage(dossier, motif, dateReprise, aujourdhui, { monId = "", maintenantIso = "" } = {}) {
  const erreurs = [];
  if (!estDate(aujourdhui)) return { erreurs: ["Date du jour manquante."], patch: null, recap: null };
  if (!dossier?.id) erreurs.push("Dossier introuvable.");
  else if (!STATUTS_DECALABLES.includes(dossier.statut)) erreurs.push("Un dossier clos ou abandonné ne se décale pas.");
  const m = texteMotifDecalage(motif);
  erreurs.push(...m.erreurs);
  const date = texte(dateReprise);
  if (!date) erreurs.push("Indiquez la date de reprise prévue.");
  else if (!estDate(date)) erreurs.push("Date de reprise illisible.");
  else if (date <= aujourdhui) erreurs.push("La date de reprise doit être dans le futur.");
  if (!texte(maintenantIso) || Number.isNaN(Date.parse(maintenantIso))) erreurs.push("Heure de l'enregistrement manquante.");
  if (erreurs.length) return { erreurs, patch: null, recap: null };

  const dejaDecale = dossier.statut === STATUT_DECALE;
  // Déjà décalé : on garde le statut d'avant déjà noté (sinon « actif », comme la reprise d'un dossier sans trace).
  const avant = dejaDecale ? (["ouvert", "actif"].includes(dossier.statut_avant_decalage) ? dossier.statut_avant_decalage : null) : dossier.statut;
  const patch = {
    statut: STATUT_DECALE,
    date_reprise_prevue: date,
    motif_decalage: m.texte,
    decale_le: maintenantIso,
    decale_par_id: texte(monId) || null,
    statut_avant_decalage: avant,
  };
  return {
    erreurs: [],
    patch,
    recap: {
      operation: dejaDecale ? "modification" : "decalage",
      motif: m.texte,
      dateReprise: date,
      phrase: dejaDecale
        ? `Décalage modifié : reprise prévue le ${dateFr(date)} (${m.texte})`
        : `Dossier décalé jusqu'au ${dateFr(date)} (${m.texte})`,
    },
  };
}

/**
 * Prépare la reprise d'un dossier décalé. Le statut d'avant le décalage est rendu (« actif » s'il n'est pas noté).
 * La date et le motif du décalage RESTENT sur la ligne (historique) ; repris_le / repris_par_id sont posés.
 */
export function preparerReprise(dossier, aujourdhui, { monId = "", maintenantIso = "" } = {}) {
  const erreurs = [];
  if (!estDate(aujourdhui)) erreurs.push("Date du jour manquante.");
  if (!dossier?.id) erreurs.push("Dossier introuvable.");
  else if (dossier.statut !== STATUT_DECALE) erreurs.push("Ce dossier n'est pas décalé.");
  if (!texte(maintenantIso) || Number.isNaN(Date.parse(maintenantIso))) erreurs.push("Heure de l'enregistrement manquante.");
  if (erreurs.length) return { erreurs, patch: null, recap: null };
  const vers = ["ouvert", "actif"].includes(dossier.statut_avant_decalage) ? dossier.statut_avant_decalage : "actif";
  const e = etatDecalage(dossier, aujourdhui);
  return {
    erreurs: [],
    patch: { statut: vers, repris_le: maintenantIso, repris_par_id: texte(monId) || null },
    recap: {
      statut: vers,
      dateReprise: e.dateReprise,
      phrase: `Dossier repris${e.dateReprise ? ` (reprise prévue le ${dateFr(e.dateReprise)})` : ""} : il reprend sa place normale dans la frise`,
    },
  };
}

/**
 * État de décalage d'un dossier, SEULE source pour la frise, la fiche et le panneau.
 * @returns {{ decale: boolean, dateReprise: string|null, depasseDeJours: number|null, rappel: boolean,
 *             motif: string|null, libelle: string, rappelLibelle: string|null, ton: string|null }}
 *   depasseDeJours : 0 le jour de la reprise, > 0 après ; null avant la date ou sans date.
 */
export function etatDecalage(dossier, aujourdhui) {
  const rien = { decale: false, dateReprise: null, depasseDeJours: null, rappel: false, motif: null, libelle: "", rappelLibelle: null, ton: null };
  if (!dossier || dossier.statut !== STATUT_DECALE) return rien;
  // La date et le motif ne valent que pour le décalage en cours (pas un décalage déjà repris).
  const decaleLe = texte(dossier.decale_le);
  const reprisLe = texte(dossier.repris_le);
  const courant = !!decaleLe && (!reprisLe || Date.parse(decaleLe) > Date.parse(reprisLe));
  const date = courant && estDate(jourIso(dossier.date_reprise_prevue)) ? jourIso(dossier.date_reprise_prevue) : null;
  const motif = courant ? texte(dossier.motif_decalage) || null : null;
  if (!date) {
    return { ...rien, decale: true, motif, libelle: "Décalé · date de reprise non renseignée", ton: "orange" };
  }
  const libelle = `Décalé · reprise le ${dateFr(date)}`;
  if (!estDate(aujourdhui) || date > aujourdhui) return { ...rien, decale: true, dateReprise: date, motif, libelle, ton: "gris" };
  const j = joursEntre(date, aujourdhui);
  return {
    ...rien, decale: true, dateReprise: date, motif, libelle, depasseDeJours: j, rappel: true, ton: "rouge",
    rappelLibelle: j === 0 ? "Reprise prévue aujourd'hui" : `Reprise prévue dépassée depuis ${j} j`,
  };
}

/** Message d'échec d'une écriture de décalage ou de reprise (rien d'autre n'est écrit). */
export function messageEchecDecalage(geste, raison) {
  const r = texte(raison).replace(/[.\s]+$/, "") || "raison inconnue";
  return `${geste === "reprise" ? LIBELLE_GESTE_REPRENDRE : LIBELLE_GESTE_DECALER} : impossible (${r}). Rien n'a été modifié.`;
}
