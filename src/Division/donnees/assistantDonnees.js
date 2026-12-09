// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — assistant IA : conversations, actions proposées
// (jamais exécutées sans confirmation), journal des appels et de leur coût,
// plafonds par étude.
//
// La consommation du jour se lit dans le journal division_assistant_appels
// (une seule source) ; un coût inconnu reste inconnu (null), jamais 0.
// ─────────────────────────────────────────────────────────────────────────────
import { executer } from "./commun.js";

const COLS_CONV = "id, etude_id, fournisseur, modele, messages, transcription, cree_par, created_at, updated_at";
const COLS_ACTION = "id, etude_id, conversation_id, type, contenu, apercu, base, statut, resultat, decide_le, decide_par, cree_par, created_at";
const COLS_APPEL = "id, etude_id, conversation_id, fournisseur, modele, version_systeme, jetons_entree, jetons_sortie, cout_estime, devise, nb_outils, duree_ms, statut, created_at";

export async function creerConversation(client, { etudeId, fournisseur, modele }) {
  const { data, erreur } = await executer(client.from("division_assistant_conversations")
    .insert({ etude_id: etudeId, fournisseur, modele }).select(COLS_CONV).single());
  return { conversation: data, erreur };
}

export async function listerConversations(client, etudeId) {
  const { data, erreur } = await executer(client.from("division_assistant_conversations").select(COLS_CONV)
    .eq("etude_id", etudeId).order("updated_at", { ascending: false }));
  return { conversations: data || [], erreur };
}

export async function enregistrerMessages(client, conversationId, { messages, transcription }) {
  const { data, erreur } = await executer(client.from("division_assistant_conversations")
    .update({ messages, transcription }).eq("id", conversationId).select(COLS_CONV).single());
  return { conversation: data, erreur };
}

/** Propose une action (statut PENDING) : elle attend la confirmation explicite. */
export async function proposerAction(client, { etudeId, conversationId, type, contenu, apercu, base = {} }) {
  const { data, erreur } = await executer(client.from("division_assistant_actions")
    .insert({ etude_id: etudeId, conversation_id: conversationId, type, contenu, apercu, base }).select(COLS_ACTION).single());
  return { action: data, erreur };
}

/**
 * Décision sur une action en attente (CONFIRMED, REJECTED, FAILED, STALE).
 * Une action déjà décidée est refusée par la base.
 */
export async function deciderAction(client, actionId, { statut, resultat = null, decidePar = null }) {
  const { data, erreur } = await executer(client.from("division_assistant_actions")
    .update({ statut, resultat, decide_le: new Date().toISOString(), decide_par: decidePar })
    .eq("id", actionId).eq("statut", "PENDING").select(COLS_ACTION));
  if (erreur) return { action: null, erreur };
  if (!data?.length) return { action: null, erreur: "Cette action a déjà été décidée." };
  return { action: data[0], erreur: null };
}

export async function listerActions(client, conversationId) {
  const { data, erreur } = await executer(client.from("division_assistant_actions").select(COLS_ACTION)
    .eq("conversation_id", conversationId).order("created_at"));
  return { actions: data || [], erreur };
}

/** Journalise un appel au service IA (ajout seul). cout_estime null = inconnu. */
export async function journaliserAppel(client, { etudeId, conversationId, fournisseur, modele, versionSysteme,
  jetonsEntree = null, jetonsSortie = null, coutEstime = null, devise = null, nbOutils = 0, dureeMs = 0, statut }) {
  const { data, erreur } = await executer(client.from("division_assistant_appels").insert({
    etude_id: etudeId, conversation_id: conversationId, fournisseur, modele, version_systeme: versionSysteme,
    jetons_entree: jetonsEntree, jetons_sortie: jetonsSortie, cout_estime: coutEstime, devise, nb_outils: nbOutils,
    duree_ms: dureeMs, statut,
  }).select(COLS_APPEL).single());
  return { appel: data, erreur };
}

/**
 * Consommation d'une étude depuis `depuis` (ISO, par défaut minuit local) →
 * { appels, jetons, cout, coutIncomplet, erreur }. coutIncomplet = vrai si au
 * moins un appel a un coût inconnu : le total est alors un minimum.
 */
export async function consommationDepuis(client, etudeId, depuis = null) {
  const debut = depuis || (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); })();
  const { data, erreur } = await executer(client.from("division_assistant_appels")
    .select("jetons_entree, jetons_sortie, cout_estime").eq("etude_id", etudeId).gte("created_at", debut));
  if (erreur) return { appels: null, jetons: null, cout: null, coutIncomplet: true, erreur };
  const lignes = data || [];
  return {
    appels: lignes.length,
    jetons: lignes.reduce((s, l) => s + (l.jetons_entree || 0) + (l.jetons_sortie || 0), 0),
    cout: lignes.reduce((s, l) => s + (l.cout_estime === null ? 0 : Number(l.cout_estime)), 0),
    coutIncomplet: lignes.some((l) => l.cout_estime === null),
    erreur: null,
  };
}

/** Plafonds propres à l'étude → { limites (null = valeurs par défaut), erreur }. */
export async function lireLimites(client, etudeId) {
  const { data, erreur } = await executer(client.from("division_assistant_limites")
    .select("etude_id, appels_par_jour, jetons_par_jour, cout_par_jour, updated_at").eq("etude_id", etudeId).maybeSingle());
  return { limites: data || null, erreur };
}

export async function enregistrerLimites(client, etudeId, { appelsParJour = null, jetonsParJour = null, coutParJour = null }) {
  const { data, erreur } = await executer(client.from("division_assistant_limites").upsert({
    etude_id: etudeId, appels_par_jour: appelsParJour, jetons_par_jour: jetonsParJour, cout_par_jour: coutParJour,
  }, { onConflict: "etude_id" }).select("etude_id, appels_par_jour, jetons_par_jour, cout_par_jour, updated_at").single());
  return { limites: data, erreur };
}
