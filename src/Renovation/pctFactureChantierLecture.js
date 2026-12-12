// ─────────────────────────────────────────────────────────────────────────────
// pctFactureChantierLecture — LECTURES (navigateur) de la source du % facturé
// d'un chantier (tâche 6a du projet « Tableau d'avancement des situations »).
//
// LECTURE SEULE, aucun calcul : le % facturé vient de pctFactureChantier.mjs
// (colonne O du tableau d'avancement, agrégée par chantier). Mêmes tables et
// mêmes colonnes que le chargeur serveur (api/_partage/donneesFinanceChantiers.js).
// Une lecture en échec rend une source nulle avec le message : les écrans
// affichent alors « % facturé inconnu » et la raison, jamais 0.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { lireToutParTranches } from "./lectureParTranches";
import { preparerSourcePctFacture, entreesPctFacture, serieRecettesChantier, chantiersABase, MOTIF_PCT_FACTURE_INCONNU } from "./pctFactureChantier.js";

// Tri stable pour la lecture par tranches : la table des devis ProGBat n'a pas
// de colonne « id » (clé : progbat_quote_id) ; trier sur « id » faisait échouer
// sa lecture, et tous les devis manquaient.
const CLE_TRI = { progbat_devis: "progbat_quote_id" };
const tout = (table, select, filtre = (q) => q) =>
  lireToutParTranches((a, b) => filtre(supabase.from(table).select(select)).order(CLE_TRI[table] || "id").range(a, b));

/** → { prep (source préparée) | null, erreur (texte) | null } */
export async function chargerSourcePctFacture() {
  const [devis, chantiers, factures, bases] = await Promise.all([
    tout("progbat_devis", "progbat_quote_id, code, objet, progbat_business_id, progbat_yard_id, montant_ht, statut, statut_le, date_document, nature, present_dans_progbat", (q) => q.eq("statut", 1)),
    tout("chantiers", "id, nom, operation_id, statut, archive_le, progbat_yard_id, progbat_business_id"),
    tout("chantier_factures_client", "*", (q) => q.eq("source", "progbat")),
    tout("situations_avancement_bases", "cle_ligne, progbat_quote_id, chantier_id, date_base, avancement, pct_facture, pct_acompte, libelle"),
  ]);
  const erreurs = [["devis ProGBat", devis], ["chantiers", chantiers], ["factures ProGBat", factures], ["bases intervenante", bases]]
    .filter(([, r]) => r.error).map(([nom, r]) => `${nom} : ${r.error.message}`);
  if (erreurs.length) return { prep: null, erreur: `lecture impossible (${erreurs.join(" ; ")})` };
  const prep = preparerSourcePctFacture({ devis: devis.data || [], chantiers: chantiers.data || [], factures: factures.data || [], bases: bases.data || [] });
  // Chantiers à base recalée : journal d'avancement (mêmes colonnes que le
  // relevé journalier) pour l'avancement du tableau (base + points gagnés).
  const ids = chantiersABase(prep);
  const journalPar = {};
  if (ids.length) {
    const j = await tout("avancement_journal", "id, chantier_id, tache_id, avancement_avant, avancement_apres, date_realisation, created_at", (q) => q.in("chantier_id", ids));
    if (j.error) return { prep: null, erreur: `lecture impossible (journal d'avancement : ${j.error.message})` };
    (j.data || []).forEach((l) => { (journalPar[l.chantier_id] ||= []).push(l); });
  }
  return { prep, journalPar, erreur: null };
}

/**
 * Entrées de computeChantierFinance (pctFacture, pctFactureSource, et pour un
 * chantier à base recalée avancementSituation) pour une source chargée.
 * `inputs` : entrées du chantier (phasage, pointages…), pour l'avancement de base.
 */
export function pctFacturePourFinance(source, chantierId, date, inputs = null) {
  if (!source?.prep) return { pctFacture: null, pctFactureSource: `${MOTIF_PCT_FACTURE_INCONNU} : ${source?.erreur || "source non chargée"}.` };
  const r = entreesPctFacture(source.prep, chantierId, date, inputs ? { inputs, journal: source.journalPar?.[chantierId] || [] } : {});
  return { pctFacture: r.pctFacture, pctFactureSource: r.pctFactureSource,
    ...(r.avancementSituation ? { avancementSituation: r.avancementSituation } : {}) };
}

/** Courbe des recettes (facturé cumulé) d'un chantier jusqu'à `jusquau`. */
export function recettesPourDiagramme(source, chantierId, jusquau) {
  if (!source?.prep) return { renseigne: false, points: [], raison: `${MOTIF_PCT_FACTURE_INCONNU} : ${source?.erreur || "source non chargée"}.` };
  return serieRecettesChantier(source.prep, chantierId, { jusquau });
}
