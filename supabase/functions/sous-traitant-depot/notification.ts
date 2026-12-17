// Edge Function sous-traitant-depot — prévenir Profero qu'une facture est arrivée
// (projet espace-sous-traitant-suite, tâche 3).
//
// Appelée par index.ts APRÈS la confirmation réussie d'une facture (elle est alors dans
// « À attribuer »). Jamais depuis le navigateur du sous-traitant : c'est le serveur qui lit les
// noms et appelle send-push en mode « serveur » avec la clé service_role déjà présente ici
// (même porte que les tâches planifiées : _partage/pushServeur.estAppelServeur).
//
// LECTURE SEULE : le dépôt (fournisseur, chantier, ligne « À attribuer »), le nom du fournisseur
// et le nom du chantier. Aucune écriture : c'est send-push qui écrit la boîte de réception.
// NE LÈVE JAMAIS : un échec est journalisé, le dépôt du sous-traitant reste reçu.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corpsNotificationFacture, resumeReponseSendPush } from "./notificationFacture.mjs";

const DELAI_MS = 10_000;

export async function notifierFactureRecue(
  sbService: SupabaseClient, url: string, cleService: string, depotId: string,
): Promise<void> {
  try {
    const { data: depot, error: eDepot } = await sbService.from("sous_traitant_depots")
      .select("id, fournisseur_id, chantier_id, facture_a_attribuer_id")
      .eq("id", depotId).eq("nature", "facture").eq("statut", "recu").maybeSingle();
    if (eDepot || !depot) {
      console.warn("sous-traitant-depot : notification non envoyée (dépôt illisible)", depotId, eDepot?.message);
      return;
    }
    const [{ data: fourn }, { data: chantier }] = await Promise.all([
      sbService.from("fournisseurs").select("nom").eq("id", depot.fournisseur_id).maybeSingle(),
      depot.chantier_id
        ? sbService.from("chantiers").select("nom").eq("id", depot.chantier_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const c = corpsNotificationFacture({
      sousTraitant: fourn?.nom ?? null,
      chantier: chantier?.nom ?? depot.chantier_id ?? null,
      factureId: depot.facture_a_attribuer_id,
      depotId: depot.id,
    });
    if (!c.ok) {
      console.warn("sous-traitant-depot :", c.motif, depotId);
      return;
    }
    const rep = await fetch(`${url}/functions/v1/send-push`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cleService}`, apikey: cleService },
      body: JSON.stringify(c.corps),
      signal: AbortSignal.timeout(DELAI_MS),
    });
    let donnees: Record<string, unknown> | null = null;
    try { donnees = await rep.json(); } catch { /* corps non JSON */ }
    const r = resumeReponseSendPush(rep.status, donnees);
    if (r.ok) console.log("sous-traitant-depot : facture", depotId, "—", r.texte);
    else console.warn("sous-traitant-depot : facture", depotId, "—", r.texte);
  } catch (err) {
    console.warn("sous-traitant-depot : notification non envoyée", depotId, (err as Error)?.message);
  }
}
