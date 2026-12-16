// src/Invest/accueilJournee.mjs — Accueil « ma journée » sur téléphone
// (projet invest-mobile, tâche 3).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// ne calcule RIEN de nouveau — il réunit deux listes déjà calculées ailleurs :
//   • prospects : journeeConseiller (prospectionSuivi.mjs), la règle de la vue
//     « Ma journée » de Prospection et du rappel du matin (rendez-vous du jour,
//     relances dues ou en retard) ; le rang de la relance vient de
//     prospectionRelances.mjs ;
//   • clients : planningActions (crm/crmV2Vue.mjs), la règle de « Actions &
//     planning » du CRM (actions ouvertes en retard ou dues aujourd'hui).
// Même chiffre = même module : une ligne affichée ici est la même ligne que
// dans Prospection ou dans le CRM, avec la même date.
//
// Une impossibilité reste visible : une source non chargée n'est jamais
// présentée comme « rien à faire ».

import { journeeConseiller } from "./prospectionSuivi.mjs";
import { libelleCompteur } from "./prospectionRelances.mjs";
import { planningActions } from "./crm/crmV2Vue.mjs";
import { liensContact } from "./prospectionTelephone.mjs";

/** États possibles de l'accueil (attribut data-etat de l'écran). */
export const ETATS_ACCUEIL = Object.freeze(["en_attente", "impossible", "incomplet", "vide", "ok"]);

export const TEXTE_RIEN_A_FAIRE = "Rien à faire aujourd'hui : aucun rendez-vous, aucune relance ni action en retard ou prévue aujourd'hui.";
export const TEXTE_CHARGEMENT = "Chargement de ta journée…";

const BLOCS = ["retard", "aujourdhui"];

const nomProspect = (p) => [p?.prenom, p?.nom].filter(Boolean).join(" ").trim() || p?.societe || "Prospect sans nom";

/** Texte d'échéance d'une ligne : rendez-vous du jour, retard en jours, ou aujourd'hui. */
export function texteEcheance(ligne) {
  if (!ligne) return "";
  if (ligne.rdvDuJour) return "Rendez-vous aujourd'hui";
  if (ligne.bloc === "aujourdhui") return "Aujourd'hui";
  if (ligne.retardJours === null || ligne.retardJours === undefined) return "En retard : aucune date prévue";
  if (ligne.retardJours <= 0) return "En retard";
  return `${ligne.retardJours} j de retard`;
}

function ligneProspect(l) {
  const p = l.prospect;
  return {
    cle: `prospect-${p.id}`, genre: "prospect", id: p.id, actionId: null,
    nom: nomProspect(p),
    action: String(p.prochaine_action || "").trim() || "Prochaine action à définir",
    etiquette: libelleCompteur(p.statut) || null,
    echeance: p.date_prochaine_action ? String(p.date_prochaine_action).slice(0, 10) : null,
    retardJours: l.bloc === "retard" ? l.retard : 0,
    rdvDuJour: Boolean(l.rdvDuJour),
    bloc: l.bloc,
    contact: liensContact({ telephone: p.telephone, email: p.email }),
  };
}

function joursEntre(debut, fin) {
  return Math.round((Date.parse(fin) - Date.parse(debut)) / 86400000);
}

function ligneClient(a, bloc, jour, clientParId) {
  const c = clientParId.get(a.clientId);
  return {
    cle: `action-${a.id}`, genre: "client", id: a.clientId, actionId: a.id,
    nom: a.client,
    action: a.titre,
    etiquette: a.mission && a.mission !== "Hors mission" ? a.mission : null,
    echeance: a.echeance,
    retardJours: bloc === "retard" ? joursEntre(a.echeance, jour) : 0,
    rdvDuJour: false,
    bloc,
    contact: liensContact({ telephone: c?.telephone, email: c?.email }),
  };
}

/**
 * La journée de l'utilisateur, prospects ET clients.
 *   etats   : { prospects, clients, actions } — "en_cours" | "erreur" | "ok"
 *   estMoi  : fonction (nom) => vrai si ce nom désigne l'utilisateur
 *   dossiers: tableau, ou null si les missions n'ont pas pu être lues (les
 *             actions restent listées ; seule la référence de mission manque).
 * Renvoie { etat, blocs: { retard, aujourdhui }, total, sources, crmAMonNom } :
 *   "en_attente" — chargement en cours : on ne conclut rien ;
 *   "impossible" — aucune des deux listes n'a pu être établie ;
 *   "incomplet"  — une liste manque et l'autre est vide : jamais « rien à faire » ;
 *   "vide"       — tout est chargé et rien n'est dû : « rien à faire aujourd'hui » ;
 *   "ok"         — au moins une ligne (une source manquante reste signalée).
 * sources : [{ cle, libelle, disponible, raison }].
 */
export function journeeAccueil({ prospects = [], clients = [], actions = [], dossiers = [], utilisateurs = [], jour, nom, estMoi, etats = {} } = {}) {
  const vide = () => ({ retard: [], aujourdhui: [] });
  const e = { prospects: etats.prospects || "en_cours", clients: etats.clients || "en_cours", actions: etats.actions || "en_cours" };
  if (Object.values(e).includes("en_cours")) return { etat: "en_attente", blocs: vide(), total: 0, sources: [], crmAMonNom: 0 };

  const blocs = vide();
  const sources = [];

  // Prospects : la règle de « Ma journée » de Prospection, telle quelle.
  const j = journeeConseiller({ prospects, jour, nom, chargement: e.prospects, score: () => 0 });
  const prospectsDisponibles = j.etat !== "impossible" && j.etat !== "en_attente";
  sources.push({ cle: "prospects", libelle: "Relances et rendez-vous prospects", disponible: prospectsDisponibles, raison: prospectsDisponibles ? null : (j.raison || "liste non chargée") });
  if (prospectsDisponibles) {
    for (const b of j.blocs) if (BLOCS.includes(b.id)) blocs[b.id].push(...b.lignes.map(ligneProspect));
  }

  // Clients : la règle de « Actions & planning » du CRM, telle quelle.
  const clientsDisponibles = e.actions === "ok" && e.clients === "ok";
  sources.push({ cle: "clients", libelle: "Actions clients", disponible: clientsDisponibles,
    raison: clientsDisponibles ? null : e.actions !== "ok" ? "la liste des actions n'a pas pu être chargée" : "la liste des clients n'a pas pu être chargée" });
  if (clientsDisponibles) {
    const p = planningActions({ taches: actions, dossiers: Array.isArray(dossiers) ? dossiers : [], clients, utilisateurs, aujourdhui: jour, filtres: {} });
    const clientParId = new Map(clients.map((c) => [c.id, c]));
    const moi = typeof estMoi === "function" ? estMoi : () => false;
    // À moi : je suis le responsable de l'action ; sans responsable, je suis le conseiller du client.
    const aMoi = (a) => (a.responsable ? moi(a.responsable) : moi(a.conseiller));
    blocs.retard.push(...p.enRetard.filter(aMoi).map((a) => ligneClient(a, "retard", jour, clientParId)));
    blocs.aujourdhui.push(...p.aujourdhui.filter(aMoi).map((a) => ligneClient(a, "aujourdhui", jour, clientParId)));
  }

  const total = blocs.retard.length + blocs.aujourdhui.length;
  const manquantes = sources.filter((s) => !s.disponible).length;
  const etat = manquantes === sources.length ? "impossible" : total > 0 ? "ok" : manquantes > 0 ? "incomplet" : "vide";
  return { etat, blocs, total, sources, crmAMonNom: prospectsDisponibles ? j.crmAMonNom || 0 : 0 };
}
