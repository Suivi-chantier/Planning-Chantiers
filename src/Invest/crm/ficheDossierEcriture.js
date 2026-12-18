// src/Invest/crm/ficheDossierEcriture.js — écritures de l'onglet « Dossier » de la fiche client (projet
// fiche-client-salesforce, tâche 3). AUCUNE règle ici : chaque écriture applique une préparation pure déjà utilisée
// ailleurs dans l'application (ficheClientVue.mjs → patchLettre, preparerGeste, preparerGesteTache, ligneBanqueAEcrire)
// et l'écrit dans la même table, de la même façon. Jamais de suppression (pas de .delete()).
// Trace : invest_dossiers et invest_dossier_etapes sont tracés par les déclencheurs de journal existants ;
// invest_dossier_financements porte updated_by / updated_at (comme l'onglet Financement) ; invest_mission_actions porte
// updated_at / completed_at (comme le panneau d'étape). Aucun nouveau traçage.
import { supabase } from "../../supabase";
import { preparerChampMission, preparerBanque, preparerFinancement } from "./ficheClientVue";
import { preparerGesteTache } from "./tacheEtat";

const refus = "Modification refusée (droits insuffisants ou ligne introuvable).";
const resultat = ({ data, error }) => (error ? `Enregistrement impossible : ${error.message}` : data?.length ? null : refus);

/** Informations de la mission : projet, lettre de mission signée le, prochaine action, échéance. @returns erreur ou null */
export async function enregistrerChampMission({ dossier, etapes, champ, saisie, aujourdhui }) {
  const p = preparerChampMission({ dossier, etapes, champ, saisie }, aujourdhui);
  if (p.erreurs.length) return p.erreurs.join(" ");
  return resultat(await supabase.from(p.table).update(p.patch).eq("id", p.id).select("id"));
}

/** Tâche de l'étape cochée (« faite ») ou décochée (« rouvrir ») : même geste que le panneau d'étape. */
export async function enregistrerTache({ tache, geste }) {
  const { patch, erreur } = preparerGesteTache(tache, geste, new Date().toISOString());
  if (erreur) return erreur;
  return resultat(await supabase.from("invest_mission_actions").update(patch).eq("id", tache.id).select("id"));
}

/** Banque ajoutée ou modifiée (une ligne). */
export async function enregistrerBanque({ dossier, existante = null, patch }) {
  const nouvelId = existante ? null : (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : null);
  const p = preparerBanque({ dossier, existante, patch, nouvelId, maintenant: new Date().toISOString() });
  if (p.erreurs.length) return p.erreurs.join(" ");
  return resultat(await supabase.from("invest_dossier_banques").upsert(p.ligne, { onConflict: "id" }).select("id"));
}

/** Avancement du dossier bancaire ou courtier (ligne unique de la mission). */
export async function enregistrerFinancement({ dossier, saisie, auteur, aujourdhui }) {
  const p = preparerFinancement({ dossier, saisie, auteur, maintenant: new Date().toISOString() }, aujourdhui);
  if (p.erreurs.length) return p.erreurs.join(" ");
  return resultat(await supabase.from("invest_dossier_financements").upsert(p.ligne, { onConflict: "dossier_id" }).select("dossier_id"));
}

/**
 * Prochaine action + date saisies avec un échange (colonne Activité, tâche 4) : la préparation vient de preparerEchange,
 * qui applique preparerChampMission → preparerGeste (gestes « prochaine_action » et « echeance » de l'étape), exactement
 * comme les Informations de la mission ci-dessus. Même table, même ligne, même journal d'étape.
 */
export async function enregistrerEtapeEchange(etape) {
  if (!etape?.id || etape.table !== "invest_dossier_etapes") return "Étape introuvable : rechargez la fiche.";
  return resultat(await supabase.from(etape.table).update(etape.patch).eq("id", etape.id).select("id"));
}
