// ─────────────────────────────────────────────────────────────────────────────
// controlesMiseEnServiceDonnees — lecture (seule) des données des contrôles
// bloquants de la fiche de mise en service clim (projet Pôle Énergie, tâche
// B.1) : collaborateurs du planning et habilitations (tâche 3.1), outillage
// fluides du module Matériel (tâche 3.2), coffre administratif (tâche 3.3).
//
// Réutilise les fonctions de lecture existantes ; seule la lecture de
// l'outillage fluides est écrite ici (colonnes utiles, outils fluides
// seulement). Ces quatre tables sont lisibles par le bureau (règle « bureau »
// = tous sauf les ouvriers), comme la fiche de mise en service elle-même.
// Aucune écriture. Une lecture en échec est renvoyée dans `erreurs` : les
// contrôles la traitent comme « lecture impossible », jamais comme « vide ».
// Règles : controlesMiseEnService.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { chargerRessources, chargerHabilitations } from "./habilitationsDonnees.js";
import { chargerDocuments } from "./coffreEntrepriseDonnees.js";

const msg = (e) => e?.message || String(e);

/** Outillage fluides (table materiel) → { liste (null si illisible), erreur }. */
export async function chargerOutillageFluides() {
  try {
    const { data, error } = await supabase.from("materiel")
      .select("id, code, nom, etat, manquant, outillage_fluides, numero_serie, date_dernier_etalonnage, periodicite_etalonnage_mois")
      .not("outillage_fluides", "is", null);
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/**
 * Tout ce qu'il faut aux contrôles bloquants, lu au même moment.
 * → { ressources, habilitations, outillage, documents, erreurs: { ressources, habilitations, outillage, documents } }
 */
export async function chargerDonneesControles() {
  const [r, h, o, d] = await Promise.all([chargerRessources(), chargerHabilitations(), chargerOutillageFluides(), chargerDocuments()]);
  return {
    ressources: r.liste || [], habilitations: h.liste || [], outillage: o.liste || [], documents: d.liste || [],
    erreurs: { ressources: r.erreur, habilitations: h.erreur, outillage: o.erreur, documents: d.erreur },
  };
}
