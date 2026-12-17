// src/Invest/crm/jalonsCoches.mjs — Cocher un jalon à la main (projet crm-frise-4-phases, tâche 2).
//
// Module PUR : aucune dépendance Supabase, aucune horloge, aucun effet de bord. « aujourd'hui » et l'instant de
// l'action arrivent en paramètre. Façade front : ./jalonsCoches.js. Stockage : public.invest_dossier_jalons
// (migration 20261217123355), une ligne au plus par mission et par jalon.
//
// Règles :
// - seuls les jalons qu'AUCUNE donnée ne prouve se cochent à la main : un jalon déjà « fait » (ou « sans objet »)
//   d'après les données garde sa source et sa date, sans case ;
// - « fait » exige une date, jamais dans le futur ; « sans objet » peut se passer de date ;
// - un dossier clos ou abandonné est en consultation seule ;
// - décocher NE SUPPRIME PAS la ligne : elle passe à l'état « annule » avec qui et quand (rien n'est supprimé :
//   la base n'accorde d'ailleurs aucun droit de suppression). Recocher réutilise la même ligne ;
// - la phase n'est jamais écrite : cocher le dernier jalon d'une phase fait passer à la phase suivante parce que
//   phaseDuDossier le calcule (le jalon de sortie est le dernier de la phase).

import { JALONS_CRM, PHASES_CRM, ETATS_JALON, jaugePhase } from "./phasesCrm.mjs";

export const ETATS_COCHE = Object.freeze({ fait: "Fait", sans_objet: "Sans objet", annule: "Décoché" });
export const COMMENTAIRE_MAX = 1000;
const ATTEINT = new Set(["fait", "sans_objet"]);
const CLOS = new Set(["clos", "abandonne"]);
function estDate(v) {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  if (!m) return false;
  const [a, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const jours = [31, (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return mo >= 1 && mo <= 12 && j >= 1 && j <= jours[mo - 1];
}

/**
 * Prépare l'enregistrement d'un cochage / décochage.
 * @param dossier   { id, statut, jalons (résultat de jalonsDuDossier), lignes (lignes de invest_dossier_jalons) }
 * @param jalon     clé de JALONS_CRM
 * @param etat      "fait" | "sans_objet" | "annule" (décocher)
 * @param date      AAAA-MM-JJ (obligatoire pour « fait »)
 * @param aujourdhui AAAA-MM-JJ
 * @param options   { commentaire, parId (fiche utilisateurs), maintenant (horodatage ISO de l'action) }
 * @returns {{ ligne: object|null, existante: object|null, operation: "insert"|"update"|null, erreurs: string[] }}
 */
export function preparerJalon(dossier, jalon, etat, date, aujourdhui, options = {}) {
  const erreurs = [];
  const def = JALONS_CRM.find((j) => j.cle === jalon);
  if (!dossier?.id) erreurs.push("Dossier inconnu.");
  if (!def) erreurs.push(`Jalon inconnu : « ${jalon ?? ""} ».`);
  if (!ETATS_COCHE[etat]) erreurs.push(`État inconnu : « ${etat ?? ""} ».`);
  if (CLOS.has(dossier?.statut)) erreurs.push("Dossier clos ou abandonné : consultation seule.");
  if (erreurs.length) return { ligne: null, existante: null, operation: null, erreurs };

  const existante = (dossier.lignes ?? []).find((l) => l.jalon === jalon) ?? null;
  const lu = dossier.jalons?.[jalon] ?? null;
  const auto = lu?.automatique ?? null;
  if (!lu) erreurs.push(`État du jalon « ${def.libelle} » illisible : impossible de savoir s'il est déjà prouvé.`);
  else if (ATTEINT.has(auto?.etat)) {
    erreurs.push(`« ${def.libelle} » est déjà ${ETATS_JALON[auto.etat].toLowerCase()} d'après les données (${auto.source}) : il ne se coche pas à la main.`);
  }

  const commentaire = String(options.commentaire ?? "").trim() || null;
  if (commentaire && commentaire.length > COMMENTAIRE_MAX) erreurs.push(`Commentaire trop long (${COMMENTAIRE_MAX} caractères au plus).`);
  const maintenant = options.maintenant || aujourdhui;

  if (etat === "annule") {
    if (!existante || existante.etat === "annule") erreurs.push(`« ${def.libelle} » n'est pas coché à la main : rien à décocher.`);
    if (erreurs.length) return { ligne: null, existante, operation: null, erreurs };
    return { ligne: { etat: "annule", annule_le: maintenant, annule_par_id: options.parId || null, updated_at: maintenant }, existante, operation: "update", erreurs };
  }

  if (!estDate(aujourdhui)) erreurs.push("Date du jour inconnue.");
  if (etat === "fait" && !date) erreurs.push("Indiquez la date à laquelle le jalon a été atteint.");
  if (date && !estDate(date)) erreurs.push("Date invalide.");
  else if (date && estDate(aujourdhui) && date > aujourdhui) erreurs.push("La date ne peut pas être dans le futur.");
  if (erreurs.length) return { ligne: null, existante, operation: null, erreurs };

  const champs = { etat, date_jalon: date || null, commentaire, coche_par_id: options.parId || null, annule_le: null, annule_par_id: null };
  if (existante) return { ligne: { ...champs, updated_at: maintenant }, existante, operation: "update", erreurs };
  return { ligne: { dossier_id: dossier.id, jalon, ...champs }, existante: null, operation: "insert", erreurs };
}

/** Un jalon peut-il être coché à la main ? (pas déjà prouvé par les données, dossier ouvert) */
export function jalonCochable(jalonLu, statutDossier) {
  if (!jalonLu || CLOS.has(statutDossier)) return false;
  return !ATTEINT.has(jalonLu.automatique?.etat);
}

/** Mini-jauge en points : ●●○○ (atteints puis restants). */
export function pointsJauge(atteints, total) {
  const a = Math.max(0, Math.min(total, atteints | 0));
  return "●".repeat(a) + "○".repeat(Math.max(0, total - a));
}

/**
 * Vue du bloc « Jalons » de la fiche dossier : phase courante, mini-jauge, et les 4 phases avec l'état de chaque jalon.
 * @returns {{ phase, horsFrise, indeterminee, raison, remarques, jauge, points, enCours, phases: [...] }}
 */
export function vueJalons(donnees = {}, lignes = []) {
  const statut = donnees.dossier?.statut ?? null;
  const j = jaugePhase(donnees, lignes);
  const phases = PHASES_CRM.map((p) => ({
    cle: p.cle, numero: p.numero, libelle: p.libelle, sortie: p.sortie.libelle,
    courante: j.phase?.cle === p.cle,
    jalons: p.jalons.map((def) => {
      const lu = j.jalons[def.cle];
      const ligne = lignes.find((l) => l.jalon === def.cle) ?? null;
      return {
        cle: def.cle, libelle: def.libelle, etat: lu.etat, etatLibelle: lu.etatLibelle, source: lu.source, date: lu.date,
        manuel: lu.manuel, automatique: lu.automatique, ligne, cochable: jalonCochable(lu, statut),
        decochable: !!lu.manuel && !CLOS.has(statut),
      };
    }),
  }));
  return {
    phase: j.phase ? { cle: j.phase.cle, numero: j.phase.numero, libelle: j.phase.libelle } : null,
    horsFrise: j.horsFrise, indeterminee: j.indeterminee, raison: j.raison, remarques: j.remarques ?? [],
    jauge: j.jauge, points: j.jauge ? pointsJauge(j.jauge.atteints, j.jauge.total) : null,
    enCours: j.jauge?.jalonEnCours ?? null, phases,
  };
}
