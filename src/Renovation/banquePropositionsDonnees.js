// src/Renovation/banquePropositionsDonnees.js — lectures et écritures Supabase
// des PROPOSITIONS de liaison de la page Banque (projet « Banque connectée et
// toutes les factures », tâche 9).
//
// Écrit SEULEMENT dans banque_propositions_ignorees (« Ignorer » une
// proposition : elle ne revient plus pour ce débit). Confirmer une proposition
// (« Lier ») passe par ajouterLien de banqueLiaisonDonnees.js : même circuit,
// mêmes contrôles que la liaison manuelle (tâche 8). Jamais d'écriture dans
// les mouvements, les comptes, les factures, les commandes ni les fournisseurs.
// Droits : administrateurs actifs (migration *_banque_propositions_ecriture_admin.sql) ;
// chacun signe en son nom (ignore_par = utilisateur connecté).
// Calculs : banquePropositions.mjs (module pur).
import { supabase } from "../supabase";
import { chargerBanque, chargerJustificatifs, chargerDebutSuivi } from "./banqueDonnees";
import { chargerLiens } from "./banqueLiaisonDonnees";

const message = (error) => error?.message || String(error);
const TRANCHE = 1000;
const TRANCHES_MAX = 50;

/**
 * Propositions déjà ignorées. Rend { refus, erreur }. Lecture ratée (droits
 * non encore ouverts, réseau) : `erreur` renseignée — la page le dit et
 * n'offre pas « Ignorer » (un refus qu'on ne peut ni lire ni écrire
 * reviendrait au prochain chargement).
 */
export async function chargerRefus() {
  const out = [];
  for (let i = 0; i < TRANCHES_MAX; i++) {
    const { data, error } = await supabase.from("banque_propositions_ignorees")
      .select("qonto_transaction_id, facture_id, commande_id").order("id").range(i * TRANCHE, (i + 1) * TRANCHE - 1);
    if (error) return { refus: [], erreur: message(error) };
    out.push(...(data || []));
    if (!data || data.length < TRANCHE) return { refus: out, erreur: null };
  }
  return { refus: [], erreur: `plus de ${TRANCHE * TRANCHES_MAX} refus : lecture arrêtée` };
}

/**
 * Fournisseurs (nom et autres noms regles_numero.alias) pour reconnaître le
 * fournisseur d'une pièce dans un libellé bancaire. Rend { fournisseurs, erreur } ;
 * lecture ratée : les propositions n'utilisent que le nom porté par la pièce.
 */
export async function chargerFournisseursNoms() {
  const { data, error } = await supabase.from("fournisseurs").select("id, nom, regles_numero").order("id");
  if (error) return { fournisseurs: [], erreur: message(error) };
  return { fournisseurs: data || [], erreur: null };
}

async function utilisateurId() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id) throw new Error("session expirée : reconnectez-vous");
  return data.user.id;
}

/** Ignore une proposition (lignes préparées par refusPourProposition). */
export async function ignorerProposition(lignes) {
  if (!lignes?.length) throw new Error("rien à ignorer");
  const ignore_par = await utilisateurId();
  const ignore_le = new Date().toISOString();
  const { error } = await supabase.from("banque_propositions_ignorees").insert(lignes.map((l) => ({ ...l, ignore_par, ignore_le })));
  if (error) throw new Error(message(error));
}

/**
 * Scanner un document (05/12/2026) : tout ce que la page Banque lit pour
 * proposer une liaison — comptes et mouvements, règles et décisions du
 * justificatif, début du suivi, liens, propositions ignorées, fournisseurs —
 * par les MÊMES fonctions de lecture. Rend { erreur, comptes, mouvements,
 * regles, decisions, debutSuivi, liens, refus, fournisseurs }.
 * Une lecture ratée (hors fournisseurs, facultatifs comme sur la page Banque)
 * rend `erreur` : l'écran dit « recherche impossible », jamais « aucun paiement ».
 */
export async function chargerDonneesPaiementScan() {
  const lire = async (f, defaut) => { try { return await f(); } catch (e) { return { ...defaut, erreur: message(e) }; } };
  const [b, j, s, l, r, f] = await Promise.all([
    lire(chargerBanque, { comptes: [], mouvements: [] }),
    lire(chargerJustificatifs, { regles: [], decisions: [] }),
    lire(chargerDebutSuivi, { valeur: null }),
    lire(chargerLiens, { liens: [] }),
    lire(chargerRefus, { refus: [] }),
    lire(chargerFournisseursNoms, { fournisseurs: [] }),
  ]);
  const echec = [[b, "mouvements bancaires"], [j, "règles du justificatif"], [s, "début du suivi"], [l, "liens bancaires"], [r, "propositions ignorées"]]
    .find(([x]) => x?.erreur);
  return {
    erreur: echec ? `${echec[1]} illisibles : ${echec[0].erreur}` : null,
    comptes: b.comptes || [], mouvements: b.mouvements || [], regles: j.regles || [], decisions: j.decisions || [],
    debutSuivi: s.valeur ?? null, liens: l.liens || [], refus: r.refus || [], fournisseurs: f.fournisseurs || [],
  };
}
