// ─────────────────────────────────────────────────────────────────────────────
// travauxRenovationDonnees — lectures du lot 3 des Passerelles Invest ↔
// Rénovation (« l'Invest suit les travaux »). Les règles sont dans
// travauxRenovation.mjs (pur) ; ce fichier ne fait que LIRE, en appelant les
// lecteurs Rénovation existants.
//
// Garde-fous :
//   - Rénovation en LECTURE SEULE, et seulement l'opération du bien et ses
//     chantiers : opération + chantiers par chantiersDonnees.js
//     (chargerOperationEtChantiersDuBien), cycle de vie par cycleVieDonnees.js
//     (chargerCycleVie), phasages de CES chantiers ; la facturation est lue
//     par le hook de l'onglet Facturation de l'opération
//     (useFacturationOperation), appelé par le bloc ;
//   - jamais de pointages, commandes, achats ni coûts ;
//   - Invest : lecture du bien, de l'acquéreur (son conseiller) et des
//     notifications déjà écrites par la tâche planifiée. Aucune écriture.
//   - interrupteur coupé : le bloc n'est pas monté, rien n'est lu.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { chargerOperationEtChantiersDuBien } from "../Renovation/chantiersDonnees.js";
import { chargerCycleVie } from "../Renovation/cycleVieDonnees.js";
import { grouperParChantier } from "../Renovation/facturationOperation.js";
import { SOURCE_NOTIFICATIONS_TRAVAUX } from "./travauxRenovation.js";

// Colonnes du phasage lues par les fonctions de facturation et d'avancement
// (ouvrages, plan_travaux.meta, prix_vendu, nom pour le rapprochement).
const COLS_PHASAGE = "id, chantier_id, chantier_nom, ouvrages, plan_travaux, prix_vendu";

/**
 * Tout ce que lit le bloc « Travaux Profero Rénovation » d'un bien.
 * → { operation|null, chantiers, phasages, lignesCycleVie, bien, acquereur, notifications, erreur, code }
 * Une lecture échouée n'est jamais présentée comme « rien » : `erreur` est rempli.
 */
export async function chargerTravauxDuBien(bienId) {
  const vide = { operation: null, chantiers: [], phasages: [], lignesCycleVie: {}, bien: null, acquereur: null, notifications: [], erreur: null, code: null };
  const r = await chargerOperationEtChantiersDuBien(bienId);
  if (r.erreur) return { ...vide, erreur: r.erreur, code: r.code };
  if (!r.operation) return vide;
  const ids = r.chantiers.map((c) => c.id);
  const [rp, cv, rb, ra, rn] = await Promise.all([
    ids.length ? supabase.from("phasages").select(COLS_PHASAGE).in("chantier_id", ids) : Promise.resolve({ data: [] }),
    chargerCycleVie(ids),
    supabase.from("invest_biens").select("id, adresse, ville, conseiller_profero").eq("id", bienId).maybeSingle(),
    r.operation.invest_client_id ? supabase.from("invest_clients").select("id, nom, prenom, conseiller").eq("id", r.operation.invest_client_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("invest_action_notifications").select("title, recipient, created_at, source_module")
      .eq("source_module", SOURCE_NOTIFICATIONS_TRAVAUX).eq("linked_entity_id", String(bienId)).order("created_at", { ascending: false }).limit(20),
  ]);
  const erreurs = [];
  if (rp.error) erreurs.push(`phasages : ${rp.error.message}`);
  if (cv.erreur) erreurs.push(`cycle de vie : ${cv.erreur}`);
  return {
    operation: r.operation,
    chantiers: r.chantiers,
    phasages: rp.data || [],
    lignesCycleVie: grouperParChantier(cv.lignes || []),
    bien: rb.error ? null : rb.data || null,
    acquereur: ra?.error ? null : ra?.data || null,
    notifications: rn.error ? null : rn.data || [],
    erreur: erreurs.length ? erreurs.join(" ; ") : null,
    code: null,
  };
}

/**
 * Hook : données du bloc pour ce bien. `actif` faux → AUCUNE requête
 * (interrupteur coupé ou fermé pour cet utilisateur).
 * → { charge, donnees }  (donnees = sortie de chargerTravauxDuBien)
 */
export function useTravauxDuBien(bienId, actif) {
  const [etat, setEtat] = useState({ cle: "", donnees: null });
  const cle = actif && bienId ? String(bienId) : "";
  useEffect(() => {
    if (!cle) { setEtat({ cle: "", donnees: null }); return undefined; }
    let vivant = true;
    chargerTravauxDuBien(cle).then((d) => { if (vivant) setEtat({ cle, donnees: d }); },
      (e) => { if (vivant) setEtat({ cle, donnees: { operation: null, chantiers: [], phasages: [], lignesCycleVie: {}, erreur: e?.message || String(e) } }); });
    return () => { vivant = false; };
  }, [cle]);
  return { charge: !!cle && etat.cle === cle, donnees: etat.cle === cle ? etat.donnees : null };
}
