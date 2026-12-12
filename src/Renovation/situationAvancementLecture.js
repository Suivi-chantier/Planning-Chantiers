// ─────────────────────────────────────────────────────────────────────────────
// situationAvancementLecture — LECTURES (navigateur) du tableau d'avancement
// des situations (tâche 1b ; docs/projets/tableau-avancement-situations.md).
//
// LECTURE SEULE. Aucune écriture, aucun calcul : la sélection et le
// rattachement des devis sont dans situationAvancementDonnees.mjs, les
// colonnes A à R dans situationAvancement.mjs.
//
// Aucun chargement parallèle de la finance : phasages et pointages viennent de
// chargerDonneesFinanceOperations (financeOperationsDonnees.js), entrées du
// calcul par entreesFinanceChantier (financeOperations.mjs) — la même forme
// que celle du relevé journalier pour l'avancement et les heures (phasage le
// plus récent du chantier, ses pointages ; ligneReleve arrête tout à la date).
// Le journal d'avancement est lu avec les mêmes colonnes que le relevé
// journalier (api/_partage/relevesJournaliers.js).
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { lireToutParTranches } from "./lectureParTranches";
import { chargerChantiers, chargerOperations, chargerLiensProgbatChantiers } from "./chantiersDonnees";
import { chargerDonneesFinanceOperations } from "./financeOperationsDonnees.js";
import { estChantierActif, estChantierArchive } from "./chantierActif";
import { dateFinChantier } from "./situationAvancementSaisies.js";

/** Colonnes du journal d'avancement : celles du relevé journalier. */
export const COLONNES_JOURNAL_SITUATION = "id, chantier_id, tache_id, avancement_avant, avancement_apres, date_realisation, created_at";

// Tri stable pour la lecture par tranches : la table des devis ProGBat n'a pas
// de colonne « id » (clé : progbat_quote_id) ; trier sur « id » faisait échouer
// sa lecture, et tous les devis manquaient.
const CLE_TRI = { progbat_devis: "progbat_quote_id" };
const tout = (table, select, filtre = (q) => q) =>
  lireToutParTranches((a, b) => filtre(supabase.from(table).select(select)).order(CLE_TRI[table] || "id").range(a, b));

/**
 * Tout ce que le tableau lit, une fois (la date de situation ne change pas
 * les lectures : le calcul arrête chaque donnée à la date).
 * Tâche 3c : aussi les litiges (chantiers_litiges) et le journal des statuts
 * (chantiers_statut_journal, passages en « terminé ») ; finance et journal
 * d'avancement chargés aussi pour les chantiers terminés dont la date de fin
 * est connue (ils restent dans la situation de la période où ils finissent)
 * et pour les chantiers en litige.
 * Tâche 5c : aussi les bases recalées (situations_avancement_bases, base de
 * l'intervenante de Briollay) ; lecture impossible → erreur affichée et
 * aucune base (Briollay reste « base intervenante à reprendre »).
 * → { chantiers, operations, devis, factures, donneesFinance, journalParChantier, litiges, journalStatut, bases, erreurs }
 */
export async function chargerDonneesSituation() {
  const erreurs = [];
  const [chantiersBruts, operations, liens, devisRes, facturesRes, litigesRes, statutRes, basesRes] = await Promise.all([
    chargerChantiers({ inclureArchives: true }),
    chargerOperations(),
    chargerLiensProgbatChantiers().catch((e) => { erreurs.push(e.message); return []; }),
    tout("progbat_devis", "progbat_quote_id, code, objet, progbat_business_id, affaire_libelle, progbat_yard_id, montant_ht, statut, statut_le, date_document, nature, nature_motif, present_dans_progbat", (q) => q.eq("statut", 1)),
    tout("chantier_factures_client", "*", (q) => q.eq("source", "progbat")),
    tout("chantiers_litiges", "id, chantier_id, du, au, motif, auteur, cree_le, modifie_le"),
    tout("chantiers_statut_journal", "id, chantier_id, evenement, ancien_statut, nouveau_statut, auteur, le", (q) => q.eq("nouveau_statut", "termine")),
    tout("situations_avancement_bases", "id, cle_ligne, progbat_quote_id, chantier_id, date_base, avancement, pct_facture, pct_acompte, libelle, source"),
  ]);
  if (basesRes.error) erreurs.push(`Bases recalées (base intervenante) : ${basesRes.error.message}`);
  if (litigesRes.error) erreurs.push(`Chantiers en litige : ${litigesRes.error.message}`);
  if (statutRes.error) erreurs.push(`Journal des statuts (dates de fin) : ${statutRes.error.message}`);
  const litiges = litigesRes.data || [];
  const journalStatut = statutRes.data || [];
  if (devisRes.error) erreurs.push(`Devis ProGBat : ${devisRes.error.message}`);
  if (facturesRes.error) erreurs.push(`Factures ProGBat : ${facturesRes.error.message}`);
  const liensParId = new Map((liens || []).map((l) => [String(l.id), l]));
  const chantiers = (chantiersBruts || []).map((c) => ({ ...c, ...(liensParId.get(String(c.id)) || {}), id: c.id }));

  // Finance et journal : seulement les chantiers qui peuvent figurer au tableau.
  const enLitige = new Set(litiges.map((l) => String(l.chantier_id)));
  const ids = chantiers.filter((c) => estChantierActif(c) || (!estChantierArchive(c) && (enLitige.has(String(c.id)) || dateFinChantier(journalStatut, c.id).date)))
    .map((c) => String(c.id));
  const [donneesFinance, journalRes] = await Promise.all([
    chargerDonneesFinanceOperations({ chantierIds: ids }),
    ids.length ? tout("avancement_journal", COLONNES_JOURNAL_SITUATION, (q) => q.in("chantier_id", ids)) : Promise.resolve({ data: [], error: null }),
  ]);
  (donneesFinance?.erreurs || []).forEach((e) => erreurs.push(e));
  if (journalRes.error) erreurs.push(`Journal d'avancement : ${journalRes.error.message}`);
  const journalParChantier = {};
  (journalRes.data || []).forEach((l) => { (journalParChantier[l.chantier_id] ||= []).push(l); });

  return {
    chantiers, operations: operations || [], devis: devisRes.data || [], factures: facturesRes.data || [],
    donneesFinance, journalParChantier, litiges, journalStatut, bases: basesRes.error ? [] : basesRes.data || [], erreurs,
  };
}
