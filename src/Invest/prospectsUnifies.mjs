// src/Invest/prospectsUnifies.mjs — un prospect peut vivre dans Prospection
// (table des prospects) OU dans le CRM Clients (fiche client « Prospect »),
// jamais deux fois. Règles pures : aucune base, aucune horloge, les lignes
// arrivent en paramètre.
//
// Choix (refonte Invest, tâche 7) : AUCUNE donnée n'est copiée ni fusionnée.
// Chaque personne reste là où elle a été saisie ; chaque écran affiche l'autre
// côté en lecture et renvoie vers la bonne fiche. Les doublons sont évités à
// la saisie (e-mail, téléphone, nom + prénom) et écartés du décompte du
// tableau de bord.
import { chercherCandidats, memeContact, memeNomPrenom } from "./crm/rapprochement.mjs";

const minuscules = (v) => String(v ?? "").trim().toLowerCase();

/** Fiche client dont le statut est « Prospect » (casse indifférente). */
export function clientEstProspect(client) {
  return minuscules(client?.statut) === "prospect";
}

/** Même personne : même e-mail, même téléphone, ou même nom + prénom. */
export function memePersonne(a, b) {
  return memeContact(a, b) || memeNomPrenom(a, b);
}

// Un prospect de la table déjà rattaché à ce client (conversion ou lien).
function prospectLieAuClient(prospect, client) {
  if (prospect?.converted_client_id && String(prospect.converted_client_id) === String(client.id)) return true;
  const lie = client?.strategie_data?.prospect_id;
  return Boolean(lie && prospect?.id && String(lie) === String(prospect.id));
}

/**
 * Fiches « Prospect » du CRM Clients à afficher dans Prospection : celles qui
 * n'ont pas déjà une ligne dans la table des prospects (même personne ou lien
 * de conversion). Chaque fiche est présentée comme une ligne de prospect,
 * marquée `_depuisCrm` : en lecture seule côté Prospection, la fiche s'ouvre
 * dans le CRM.
 */
export function fichesCrmEnProspects({ prospects = [], clients = [] } = {}) {
  const lignes = (prospects || []).filter((p) => p?.is_deleted !== true);
  const sortie = [];
  for (const c of clients || []) {
    if (!c?.id || !clientEstProspect(c)) continue;
    if (lignes.some((p) => prospectLieAuClient(p, c) || memePersonne(p, c))) continue;
    sortie.push({
      id: `crm-${c.id}`,
      _depuisCrm: true,
      _clientId: c.id,
      nom: c.nom || "",
      prenom: c.prenom || "",
      societe: "",
      email: c.email || "",
      telephone: c.telephone || "",
      source: c.source || "CRM Clients",
      responsable: c.conseiller || "",
      statut: "nouveau",
      objectif: "",
      budget_global: c.budget || "",
      prochaine_action: c.prochaine_action || "",
      date_prochaine_action: c.date_prochaine_action || null,
      commentaire: "",
      created_at: c.created_at || null,
      updated_at: c.created_at || null,
    });
  }
  return sortie;
}

/**
 * Prospects de la table à montrer dans le CRM Clients : ceux qui ne sont ni
 * convertis, ni perdus, ni supprimés, et qui n'ont pas déjà de fiche client
 * (même personne ou lien de conversion).
 */
export function prospectsPourCrm({ prospects = [], clients = [] } = {}) {
  return (prospects || []).filter((p) => {
    if (!p?.id || p.is_deleted === true || p.converted_client_id) return false;
    if (["converti", "perdu", "signe"].includes(minuscules(p.statut))) return false;
    return !(clients || []).some((c) => prospectLieAuClient(p, c) || memePersonne(p, c));
  });
}

/**
 * Doublon à la saisie. `saisie` = { nom, prenom, email, telephone }.
 * Renvoie le meilleur candidat déjà connu (fiche client ou prospect), ou null.
 * `fort` = même e-mail ou même téléphone (on bloque la création) ; sinon c'est
 * seulement le même nom + prénom (peut être un homonyme : on propose).
 * Un prospect déjà converti en client est écarté quand sa fiche client est là.
 */
export function chercherDoublon(saisie, { prospects = [], clients = [], ignorerClientId = null } = {}) {
  const clientsConnus = (clients || []).filter((c) => !ignorerClientId || String(c.id) !== String(ignorerClientId));
  const idsClients = new Set(clientsConnus.map((c) => String(c.id)));
  const prospectsConnus = (prospects || []).filter((p) => !(p?.converted_client_id && idsClients.has(String(p.converted_client_id))));
  const [premier] = chercherCandidats(saisie, { prospects: prospectsConnus, clients: clientsConnus });
  if (!premier) return null;
  return { ...premier, fort: premier.raisons.includes("email") || premier.raisons.includes("telephone") };
}

const LIBELLE_RAISON = { email: "le même e-mail", telephone: "le même téléphone", nom: "le même nom et prénom" };

/** Phrase claire pour la personne qui saisit. */
export function messageDoublon(doublon) {
  if (!doublon) return "";
  const nom = `${doublon.prenom || ""} ${doublon.nom || ""}`.trim() || doublon.email || doublon.telephone || "cette personne";
  const ou = doublon.type === "client" ? "dans le CRM Clients" : "dans Prospection";
  const raisons = doublon.raisons.map((r) => LIBELLE_RAISON[r]).filter(Boolean).join(", ");
  return `${nom} existe déjà ${ou} (${raisons}).`;
}

/**
 * Tableau de bord : on retire des prospects de la table ceux qui désignent une
 * personne déjà comptée (une fiche prospect du CRM Clients, un client en cours,
 * ou un prospect déjà gardé). Ordre conservé, première occurrence gardée.
 */
export function retirerPersonnesDejaComptees(prospects = [], dejaComptes = []) {
  const gardes = [];
  for (const p of prospects || []) {
    if ((dejaComptes || []).some((c) => c && String(c.id) !== String(p.id) && memePersonne(p, c))) continue;
    if (gardes.some((g) => memePersonne(p, g))) continue;
    gardes.push(p);
  }
  return gardes;
}
