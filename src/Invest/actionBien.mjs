// src/Invest/actionBien.mjs — « Quelle est la prochaine action sur ce bien ? »
// (projet refonte-invest-audit, tâche 3).
//
// Module pur : aucun accès base, aucune horloge (le jour arrive en paramètre).
// À partir du statut du bien (un des 4 avis du conseiller, ou un ancien statut
// d'étape d'un bien pas encore repris, ou une valeur écrite par le tableau de
// bord), de son avancement quand il est connu, et de son échéance, il donne UNE phrase d'action précise.
// Quand il n'y a pas d'action pertinente (bien abandonné, vendu, statut que
// l'on ne connaît pas), il le dit honnêtement au lieu d'inventer une action :
// `pertinente` vaut alors false et le libellé le précise.

import { avisDuBien, estAvis, AVANCEMENTS_BIEN } from "./statutBien.mjs";

const norm = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'").trim();

// Chaque ligne : statuts (normalisés) → action normale, et action si l'échéance est dépassée.
const REGLES = [
  { statuts: ["a analyser", "nouveau", "analyse"], action: "Lancer l'analyse du bien" },
  { statuts: ["a trier"], action: "Trier le bien : le garder ou l'écarter" },
  { statuts: ["agent contacte"], action: "Obtenir la réponse de l'agent", enRetard: "Relancer l'agent : toujours pas de réponse" },
  { statuts: ["a visiter"], action: "Programmer la visite du bien" },
  { statuts: ["visite programmee"], action: "Faire la visite du bien", enRetard: "Refixer la visite : la date est dépassée" },
  { statuts: ["visite"], action: "Décider après la visite : faire une offre ou abandonner" },
  { statuts: ["a relancer"], action: "Relancer l'agent ou le vendeur" },
  { statuts: ["offre a faire"], action: "Envoyer l'offre au vendeur" },
  { statuts: ["offre envoyee"], action: "Obtenir la réponse du vendeur sur l'offre", enRetard: "Relancer le vendeur : pas de réponse sur l'offre" },
  { statuts: ["offre refusee"], action: "Décider : nouvelle offre ou abandon du bien" },
  { statuts: ["offre acceptee"], action: "Lancer l'acquisition : compromis et financement" },
  { statuts: ["en cours d'acquisition"], action: "Suivre l'avancement de l'acquisition (notaire, banque)" },
  { statuts: ["propose a un client", "propose a client"], action: "Obtenir la réponse du client sur la proposition", enRetard: "Relancer le client : pas de réponse sur la proposition" },
  { statuts: ["a matcher"], action: "Chercher un client compatible avec ce bien" },
];
const SANS_ACTION = {
  "abandonne": "Aucune action : bien abandonné",
  "archive": "Aucune action : bien archivé",
  "refuse": "Aucune action : bien refusé",
  "termine": "Aucune action : dossier du bien terminé",
  "vendu": "Aucune action : bien vendu",
  "perdu": "Aucune action : bien perdu",
};

const jourValide = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));

// ─── Statut = avis du conseiller (projet statuts-biens-avis) ────────────────
// L'action dépend de l'avis et, quand il est fourni, de l'avancement du bien
// (libellé ou { cle, libelle } de avancementBien). Sans avancement (tableau de
// bord), une action générale propre à l'avis.
const ACTIONS_OFFRE = {
  "Offre en préparation": { action: "Envoyer l'offre au vendeur" },
  "Offre envoyée": { action: "Obtenir la réponse du vendeur sur l'offre", enRetard: "Relancer le vendeur : pas de réponse sur l'offre" },
  "Offre acceptée": { action: "Lancer l'acquisition : compromis et financement" },
  "Offre refusée": { action: "Décider : nouvelle offre ou bien pas intéressant" },
  "Offre abandonnée": { action: "Décider : nouvelle offre ou bien pas intéressant" },
};
const ACTIONS_INTERESSANT = {
  "Pas encore visité": { action: "Programmer la visite du bien" },
  "Visite prévue": { action: "Faire la visite du bien", enRetard: "Refixer la visite : la date est dépassée" },
  "Visité": { action: "Préparer l'offre d'achat" },
  "Proposé à un client": { action: "Obtenir la réponse du client sur la proposition", enRetard: "Relancer le client : pas de réponse sur la proposition" },
  ...ACTIONS_OFFRE,
};
const SANS_AVANCEMENT = {
  "À qualifier": { action: "Donner un avis sur le bien : intéressant, à négocier ou pas intéressant" },
  "Intéressant": { action: "Faire avancer le bien : visite, proposition au client, puis offre" },
  "À négocier": { action: "Préparer une offre sous le prix affiché" },
};

function regleAvis(avis, avancement) {
  const a = typeof avancement === "string" ? avancement : avancement?.libelle;
  const etape = AVANCEMENTS_BIEN.includes(a) ? a : null;
  if (avis === "À qualifier") {
    if (etape === "Offre refusée" || etape === "Offre abandonnée") return ACTIONS_OFFRE[etape];
    return SANS_AVANCEMENT[avis];
  }
  if (avis === "Intéressant") return (etape && ACTIONS_INTERESSANT[etape]) || SANS_AVANCEMENT[avis];
  if (avis === "À négocier") return (etape && ACTIONS_OFFRE[etape]) || SANS_AVANCEMENT[avis];
  return null;
}

// → { texte, pertinente }
// `avancement` (facultatif) : libellé de l'avancement, ou { cle, libelle }.
export function actionPourBien({ statut, echeance, jour, avancement = null } = {}) {
  const s = norm(statut);
  if (!s || s.includes("non renseign")) return { texte: "Renseigner le statut du bien", pertinente: true };
  if (estAvis(statut)) {
    const avis = avisDuBien(statut);
    if (avis === "Pas intéressant") return { texte: "Aucune action : bien jugé pas intéressant", pertinente: false };
    const r = regleAvis(avis, avancement);
    const retard = jourValide(echeance) && jourValide(jour) && String(echeance).slice(0, 10) < String(jour).slice(0, 10);
    return { texte: retard && r.enRetard ? r.enRetard : r.action, pertinente: true };
  }
  if (SANS_ACTION[s]) return { texte: SANS_ACTION[s], pertinente: false };
  const regle = REGLES.find((r) => r.statuts.includes(s));
  if (!regle) return { texte: `Aucune action proposée pour le statut « ${String(statut).trim()} » : à vérifier sur la fiche`, pertinente: false };
  const depassee = jourValide(echeance) && jourValide(jour) && String(echeance).slice(0, 10) < String(jour).slice(0, 10);
  return { texte: depassee && regle.enRetard ? regle.enRetard : regle.action, pertinente: true };
}

// ─── Passerelles Invest ↔ Rénovation, lot 2 ─────────────────────────────────
// Règles de transmission et d'abandon : écrites UNE fois dans statutBien.mjs
// (projet statuts-biens-avis), ré-exportées ici pour les appelants existants.
export { STATUTS_TRANSMISSIBLES, bienTransmissible, abandonBien } from "./statutBien.mjs";
