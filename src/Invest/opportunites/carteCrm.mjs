// src/Invest/opportunites/carteCrm.mjs — carte « Opportunités » des fiches
// prospect et client (tâche 15) et rattachement des intérêts d'un prospect à son
// client à la conversion. Module pur : aucune base, aucune horloge (la date est
// passée en paramètre), aucun effet de bord. Les règles d'un intérêt (statuts,
// historique) restent dans interets.mjs : rien n'est recalculé ici.
import { libelleStrategie, libelleStatut } from "./listeOpportunites.mjs";
import { LIBELLES_STATUTS_COMMERCIAUX } from "./interets.mjs";

/** Seules les opportunités en commercialisation peuvent être proposées à une personne. */
export const STATUT_PROPOSABLE = "en_commercialisation";

/** Saisie minimale d'une proposition : canal « autre », rien d'autre n'est deviné. */
export const SAISIE_PROPOSITION = Object.freeze({ canal: "autre", diffusion_id: null, budget: null, financement: null, commentaire: "" });

const plein = (s) => typeof s === "string" && s.trim() !== "";

/**
 * Ligne affichable d'un intérêt de la carte. La ville seule est donnée (jamais
 * l'adresse). Une opportunité illisible reste visible (« Opportunité introuvable »).
 */
export function ligneCarte(interet, opportunite, bien) {
  return {
    interet,
    opportuniteId: interet.opportunite_id,
    reference: opportunite?.reference || "Opportunité introuvable",
    ville: plein(bien?.ville) ? bien.ville.trim() : null,
    strategie: opportunite ? libelleStrategie(opportunite.strategie) : null,
    statutOpportunite: opportunite ? libelleStatut(opportunite.statut) : null,
    statutCommercial: LIBELLES_STATUTS_COMMERCIAUX[interet.statut_commercial] || interet.statut_commercial,
  };
}

/** Opportunités en commercialisation que la personne n'a pas encore, triées par référence. */
export function opportunitesProposables(opportunites, interets = []) {
  const deja = new Set((interets || []).map((i) => i.opportunite_id));
  return (opportunites || [])
    .filter((o) => o?.statut === STATUT_PROPOSABLE && !deja.has(o.id))
    .sort((a, b) => String(a.reference || "").localeCompare(String(b.reference || ""), "fr"));
}

/**
 * Plan de rattachement à la conversion d'un prospect en client.
 *  - `aDeplacer` : intérêts du prospect sur une opportunité que le client n'a pas
 *    encore (UPDATE prospect_id → client_id) ;
 *  - `doublons` : intérêts du prospect sur une opportunité que le client a déjà.
 *    L'unicité (une personne = un intérêt par opportunité) interdit de les
 *    déplacer : on GARDE celui du client, le doublon du prospect est retiré
 *    après avoir été consigné dans l'historique du client (jamais en silence).
 * Un intérêt du prospect qui porte déjà un client_id n'est jamais touché.
 */
export function planRattachement({ interetsProspect = [], interetsClient = [] }) {
  const cote = new Map((interetsClient || []).map((i) => [i.opportunite_id, i]));
  const aDeplacer = [], doublons = [];
  for (const i of interetsProspect || []) {
    if (!i || i.client_id) continue;
    const garde = cote.get(i.opportunite_id);
    if (garde) doublons.push({ retire: i, garde: garde });
    else { aDeplacer.push(i); cote.set(i.opportunite_id, i); }
  }
  return { aDeplacer, doublons };
}

const listeRef = (ids, refs) => ids.map((id) => refs.get(id) || "opportunité").join(", ");

/** Texte d'historique (note du client) pour les intérêts rattachés. */
export function texteRattachement(deplaces, refs) {
  const n = deplaces.length;
  return `${n === 1 ? "Intérêt" : "Intérêts"} pour ${n === 1 ? "l'opportunité" : "les opportunités"} ${listeRef(deplaces.map((i) => i.opportunite_id), refs)} rattaché${n === 1 ? "" : "s"} à ce client depuis sa fiche prospect.`;
}

/** Texte d'historique (note du client) pour un doublon écarté : on garde l'intérêt du client. */
export function texteDoublon({ retire, garde }, refs) {
  const ref = refs.get(retire.opportunite_id) || "opportunité";
  const a = LIBELLES_STATUTS_COMMERCIAUX[retire.statut_commercial] || retire.statut_commercial;
  const g = LIBELLES_STATUTS_COMMERCIAUX[garde.statut_commercial] || garde.statut_commercial;
  const action = plein(retire.prochaine_action) ? `, prochaine action « ${retire.prochaine_action.trim()} »` : "";
  return `Opportunité ${ref} : un intérêt existait déjà côté client (statut « ${g} »), conservé. L'intérêt du prospect (statut « ${a} »${action}) a été retiré pour éviter un doublon.`;
}

/** Message affiché à la conversion ; null s'il n'y a rien à dire. */
export function messageRattachement({ deplaces = 0, doublons = 0, avertissements = [] } = {}) {
  const m = [];
  if (deplaces) m.push(`${deplaces} intérêt${deplaces > 1 ? "s" : ""} pour des opportunités rattaché${deplaces > 1 ? "s" : ""} au client.`);
  if (doublons) m.push(`${doublons} doublon${doublons > 1 ? "s" : ""} d'intérêt : celui du client est conservé, celui du prospect retiré (noté dans l'historique du client).`);
  for (const a of avertissements) m.push(a);
  return m.length ? m.join(" ") : null;
}
