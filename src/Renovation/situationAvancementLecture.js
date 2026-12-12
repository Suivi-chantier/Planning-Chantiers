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
import { estChantierActif } from "./chantierActif";

/** Colonnes du journal d'avancement : celles du relevé journalier. */
export const COLONNES_JOURNAL_SITUATION = "id, chantier_id, tache_id, avancement_avant, avancement_apres, date_realisation, created_at";

const tout = (table, select, filtre = (q) => q) =>
  lireToutParTranches((a, b) => filtre(supabase.from(table).select(select)).order("id").range(a, b));

/**
 * Tout ce que le tableau lit, une fois (la date de situation ne change pas
 * les lectures : le calcul arrête chaque donnée à la date).
 * → { chantiers, operations, devis, factures, donneesFinance, journalParChantier, erreurs }
 */
export async function chargerDonneesSituation() {
  const erreurs = [];
  const [chantiersBruts, operations, liens, devisRes, facturesRes] = await Promise.all([
    chargerChantiers({ inclureArchives: true }),
    chargerOperations(),
    chargerLiensProgbatChantiers().catch((e) => { erreurs.push(e.message); return []; }),
    tout("progbat_devis", "progbat_quote_id, code, objet, progbat_business_id, affaire_libelle, progbat_yard_id, montant_ht, statut, statut_le, date_document, nature, nature_motif, present_dans_progbat", (q) => q.eq("statut", 1)),
    tout("chantier_factures_client", "*", (q) => q.eq("source", "progbat")),
  ]);
  if (devisRes.error) erreurs.push(`Devis ProGBat : ${devisRes.error.message}`);
  if (facturesRes.error) erreurs.push(`Factures ProGBat : ${facturesRes.error.message}`);
  const liensParId = new Map((liens || []).map((l) => [String(l.id), l]));
  const chantiers = (chantiersBruts || []).map((c) => ({ ...c, ...(liensParId.get(String(c.id)) || {}), id: c.id }));

  // Finance et journal : seulement les chantiers qui peuvent figurer au tableau.
  const ids = chantiers.filter((c) => estChantierActif(c)).map((c) => String(c.id));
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
    donneesFinance, journalParChantier, erreurs,
  };
}
