// ─────────────────────────────────────────────────────────────────────────────
// attestationEntretienDonnees — registre des envois de l'attestation
// d'entretien (projet Pôle Énergie, tâche 4.2), table
// public.energie_attestations_entretien, et lecture des adresses e-mail des
// clients (fiches public.clients existantes, rien n'est écrit dans clients).
//
// L'e-mail part par le relais existant /api/send-email (src/emailApi.js), le
// même que les autres envois de l'application : aucune clé, aucun service et
// aucune fonction serveur nouveaux. Le PDF est refait à la demande à partir de
// l'intervention validée, qui ne peut plus changer ; il n'est pas stocké.
//
// Registre : une ligne par envoi, jamais modifiée ni supprimée (la base le
// garantit). Chaque fonction renvoie { …, erreur } : une lecture en échec
// n'est jamais confondue avec « aucun envoi ».
// Règles (délai de 15 jours, mentions) : attestationEntretien.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { envoyerEmailApi } from "../emailApi";
import { modeleAttestation, courrielAttestation, nomFichierAttestation, attestationDisponible } from "./attestationEntretien.js";
import { pdfAttestationBase64 } from "./attestationEntretienRendu.js";

export const TABLE_ATTESTATIONS = "energie_attestations_entretien";
const COLS = "id, intervention_id, canal, envoyee_le, destinataire, reference_envoi, observations, created_at, created_by";
const msg = (e) => e?.message || String(e);

/** Tous les envois enregistrés → { liste (null si illisible), erreur }. */
export async function chargerEnvoisAttestations() {
  try {
    const { data, error } = await supabase.from(TABLE_ATTESTATIONS).select(COLS).order("created_at", { ascending: true });
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/**
 * Fiches client utiles aux équipements (client de l'équipement, sinon client
 * du chantier). → { clients, chantiers, erreur } (erreur : lecture en échec,
 * l'adresse est alors « non lue », jamais « non renseignée »).
 */
export async function chargerContactsClients(equipements) {
  const eqs = Array.isArray(equipements) ? equipements : [];
  const idsChantiers = [...new Set(eqs.map((e) => e?.chantier_id).filter(Boolean))];
  try {
    let chantiers = [];
    if (idsChantiers.length) {
      const r = await supabase.from("chantiers").select("id, client_id").in("id", idsChantiers);
      if (r.error) return { clients: null, chantiers: null, erreur: r.error.message };
      chantiers = r.data || [];
    }
    const idsClients = [...new Set([...eqs.map((e) => e?.client_id), ...chantiers.map((c) => c.client_id)].filter(Boolean))];
    if (!idsClients.length) return { clients: [], chantiers, erreur: null };
    const { data, error } = await supabase.from("clients").select("id, type, nom, prenom, raison_sociale, contact_nom, email").in("id", idsClients);
    if (error) return { clients: null, chantiers: null, erreur: error.message };
    return { clients: data || [], chantiers, erreur: null };
  } catch (e) {
    return { clients: null, chantiers: null, erreur: msg(e) };
  }
}

/** Enregistre un envoi (la date d'un e-mail est posée par la base). → { ligne, erreur } */
export async function enregistrerEnvoi({ interventionId, canal, envoyeeLe, destinataire = null, referenceEnvoi = null, observations = null }, auteur) {
  if (!interventionId) return { ligne: null, erreur: "intervention inconnue" };
  try {
    const { data, error } = await supabase.from(TABLE_ATTESTATIONS).insert({
      intervention_id: interventionId, canal, envoyee_le: envoyeeLe,
      destinataire: String(destinataire || "").trim() || null,
      reference_envoi: referenceEnvoi || null,
      observations: String(observations || "").trim() || null,
      created_by: auteur || null,
    }).select(COLS).single();
    if (error) return { ligne: null, erreur: error.message };
    return { ligne: data, erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/**
 * Envoie l'attestation au client par e-mail (PDF joint), puis l'inscrit au
 * registre. → { ligne, erreur, envoye }
 *   envoye vrai + erreur : l'e-mail est parti mais l'envoi n'a pas pu être
 *   enregistré (l'écran demande de le saisir à la main).
 */
export async function envoyerAttestationParEmail({ intervention, equipement, client, documentsCoffre, email, aujourdhui, auteur }) {
  if (!attestationDisponible(intervention)) return { ligne: null, envoye: false, erreur: "l'attestation s'envoie pour un entretien validé par le bureau" };
  if (!String(email || "").trim()) return { ligne: null, envoye: false, erreur: "adresse e-mail non renseignée" };
  const m = modeleAttestation({ intervention, equipement, client, documentsCoffre });
  if (!m.ok) return { ligne: null, envoye: false, erreur: m.erreur };
  let reference = null;
  try {
    const base64 = await pdfAttestationBase64(m.modele);
    const c = courrielAttestation(m.modele);
    const res = await envoyerEmailApi({
      to: [String(email).trim()], subject: c.sujet, html: c.html,
      attachments: [{ filename: nomFichierAttestation({ clientNom: m.modele.clientNom, dateIntervention: intervention.date_intervention }), content: base64 }],
    }, { source: "energie-attestation-entretien" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ligne: null, envoye: false, erreur: data?.error || `envoi refusé (${res.status})` };
    reference = data?.id || null;
  } catch (e) {
    return { ligne: null, envoye: false, erreur: msg(e) };
  }
  const r = await enregistrerEnvoi({ interventionId: intervention.id, canal: "email", envoyeeLe: aujourdhui, destinataire: email, referenceEnvoi: reference }, auteur);
  return { ligne: r.ligne, envoye: true, erreur: r.erreur };
}
