// api/_partage/donneesFinanceChantiers.js — LE chargement des données qui
// alimentent src/chantierFinance.mjs côté serveur.
//
// Extrait tel quel de api/cron-snapshot-hebdo.js (24/09/2026) pour que
// l'assistant IA Rénovation calcule l'état d'un chantier avec EXACTEMENT les
// mêmes données que le relevé hebdomadaire : mêmes tables, mêmes colonnes,
// même choix du phasage en cas de doublon, même % facturé (situations ProGBat
// par devis rattaché, tâche 6a — plus le bloc etats_financiers).
// Deux chargements parallèles finiraient par diverger, et l'assistant
// annoncerait un chiffre que le relevé contredit.
//
// Aucune formule ici : les calculs vivent dans src/chantierFinance.mjs.
// Aucune écriture : l'upsert du relevé reste dans le cron.
//
// `supabase` est passé en paramètre (client service_role du cron, ou
// adaptateur en lecture seule de l'assistant). Le module ne crée aucun client.
//
// Dossier préfixé « _ » : non déployé comme fonction Vercel (plan Hobby,
// 12 fonctions maximum).

// Supabase limite chaque requête à ~1000 lignes : on pagine pour ne jamais
// calculer sur des données tronquées.
async function fetchAll(supabase, table, select, filters = (q) => q) {
  const out = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await filters(
      supabase.from(table).select(select).range(from, from + PAGE - 1)
    );
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

const normNom = (s) => (s || "").toString().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/**
 * Charge tout ce dont computeChantierFinance a besoin.
 *
 * @param {object} supabase            client (ou adaptateur) exposant from().select()
 * @param {object} [options]
 * @param {string} [options.chantierId] restreint phasages, pointages et lignes de
 *                                      commande à UN chantier. Les réglages
 *                                      (taux, lots, états financiers, matériaux)
 *                                      sont chargés à l'identique. Sans option :
 *                                      tous les chantiers (usage du cron).
 */
// Tâche 6a (tableau d'avancement) : le % facturé vient des situations ProGBat
// émises, par devis rattaché au chantier (src/Renovation/pctFactureChantier.mjs,
// colonne O du tableau d'avancement). Lectures : tous les devis signés, tous
// les chantiers et toutes les factures ProGBat (le rattachement d'un devis
// dépend des autres chantiers), bases recalées (Briollay). Un lecteur qui n'a
// pas accès à l'une de ces tables (assistant IA : liste blanche) reçoit
// « % facturé inconnu », jamais un chiffre deviné.
async function chargerSourcePctFacture(supabase) {
  const horsPerimetre = (e) => /hors périmètre/.test(String(e?.message));
  try {
    const [devis, chantiers, factures, bases] = await Promise.all([
      fetchAll(supabase, "progbat_devis", "progbat_quote_id, code, objet, progbat_business_id, progbat_yard_id, montant_ht, statut, statut_le, date_document, nature, present_dans_progbat", (q) => q.eq("statut", 1)),
      fetchAll(supabase, "chantiers", "id, nom, operation_id, statut, archive_le, progbat_yard_id, progbat_business_id"),
      fetchAll(supabase, "chantier_factures_client", "*", (q) => q.eq("source", "progbat")),
      fetchAll(supabase, "situations_avancement_bases", "cle_ligne, progbat_quote_id, chantier_id, date_base, avancement, pct_facture, pct_acompte, libelle"),
    ]);
    const m = await import("../../src/Renovation/pctFactureChantier.mjs");
    const prep = m.preparerSourcePctFacture({ devis, chantiers, factures, bases });
    // Chantiers à base recalée (Briollay) : leur situation à facturer prend
    // l'avancement du tableau (base + points gagnés), qui lit le journal
    // d'avancement (mêmes colonnes que le relevé journalier).
    const ids = m.chantiersABase(prep);
    const journal = ids.length
      ? await fetchAll(supabase, "avancement_journal", "id, chantier_id, tache_id, avancement_avant, avancement_apres, date_realisation, created_at", (q) => q.in("chantier_id", ids).order("id"))
      : [];
    const journalPar = {};
    journal.forEach((l) => { (journalPar[l.chantier_id] ||= []).push(l); });
    return { module: m, prep, journalPar, erreur: null };
  } catch (e) {
    if (horsPerimetre(e)) return { module: null, prep: null, erreur: "source du % facturé (devis et situations ProGBat) non lisible par ce lecteur" };
    throw e;
  }
}

// Date du jour à Paris (AAAA-MM-JJ) : date du % facturé quand l'appelant n'en donne pas.
function jourParis(maintenant = new Date()) {
  const p = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(maintenant).reduce((acc, x) => { acc[x.type] = x.value; return acc; }, {});
  return `${p.year}-${p.month}-${p.day}`;
}

async function chargerDonneesFinance(supabase, { chantierId = null } = {}) {
  const parChantierId = (q) => (chantierId ? q.eq("chantier_id", chantierId) : q);

  const [phasages, pointages, commandeLignes, factureCouts, avoirs, cfgTaux, cfgTauxMO, cfgLots, materiaux, cfgFG, achats,
    cfgSeuilsMarges, cfgDerivesHist, cfgChantiers, chantiersSousTraitance, sourcePct] = await Promise.all([
    fetchAll(supabase, "phasages", "*", parChantierId),
    fetchAll(supabase, "pointages", "*", parChantierId),
    fetchAll(supabase, "commande_lignes",
      // commande.date_doc : date d'imputation des achats (relevés à une date passée).
      "id, libelle, reference, quantite, unite, prix_unitaire, prix_total, materiau_id, lot_id, nature, ouvrage_id, chantier_id, created_at, commande:commandes(date_doc, doc_type)",
      parChantierId),
    fetchAll(supabase, "facture_couts_chantiers", "id,chantier_id,montant_ht,nature,date_imputation", parChantierId),
    fetchAll(supabase, "avoirs_fournisseurs_imputations", "id,chantier_id,montant_ht,date_imputation,factures!inner(statut)", (q) => parChantierId(q).eq("factures.statut", "rapprochee")),
    supabase.from("planning_config").select("value").eq("key", "taux_horaires").maybeSingle(),
    supabase.from("planning_config").select("value").eq("key", "taux_mo_previsionnel").maybeSingle(),
    supabase.from("planning_config").select("value").eq("key", "lots_travaux").maybeSingle(),
    fetchAll(supabase, "materiaux_bibliotheque", "id, prix_unitaire"),
    supabase.from("planning_config").select("value").eq("key", "fg_taux_horaires").maybeSingle(),
    // Lots « achats terminés » : reste à commander à 0 (étape 1B).
    fetchAll(supabase, "achats_lots_termines", "id, chantier_id, lot_id, termine_le, termine_par", parChantierId),
    // Trois marges (étape 2) : seuils Admin, dérives historiques par type de
    // lot (calculées la nuit), liste des chantiers (statut « terminé »).
    supabase.from("planning_config").select("value").eq("key", "seuils_marges").maybeSingle(),
    supabase.from("planning_config").select("value").eq("key", "derives_historiques_lots").maybeSingle(),
    supabase.from("planning_config").select("value").eq("key", "chantiers").maybeSingle(),
    // Chantiers sous-traités (tâche 5) : mode d'exécution et montant du
    // contrat, lus par computeChantierFinance (marges, 0 heure).
    // L'assistant IA (liste blanche de tables, api/_ia/renovation/donnees.js)
    // ne lit pas la table chantiers : ses chantiers restent lus « Interne ».
    // Toute autre erreur remonte (jamais de sous-traité lu interne en silence).
    fetchAll(supabase, "chantiers", "id, mode_execution, montant_sous_traite_ht", (q) => (chantierId ? q.eq("id", chantierId) : q))
      .catch((e) => { if (/hors périmètre/.test(String(e?.message))) return []; throw e; }),
    chargerSourcePctFacture(supabase),
  ]);
  const chantierParId = {};
  (chantiersSousTraitance || []).forEach(c => { chantierParId[c.id] = c; });
  const seuilsMarges = cfgSeuilsMarges?.data?.value ?? null;
  const derivesHistoriques = cfgDerivesHist?.data?.value?.lots ?? null;
  const chantiersConfig = Array.isArray(cfgChantiers?.data?.value) ? cfgChantiers.data.value : [];
  const achatsParChantier = {};
  achats.forEach(a => { (achatsParChantier[a.chantier_id] ||= []).push(a); });
  const tauxHoraires = cfgTaux.data?.value || {};
  // Barème daté des frais généraux (Admin) ; absent = défaut du module.
  const tauxFG = cfgFG.data?.value ?? null;
  const tauxMOPrev = parseFloat(cfgTauxMO.data?.value) || 0;
  const itemsLots = cfgLots.data?.value?.items;
  const lots = Array.isArray(itemsLots) && itemsLots.length > 0
    ? itemsLots.map((l, i) => ({
        id: l.id || `lot_${i}`, label: l.label || `Lot ${i + 1}`,
        couleur: l.couleur || l.color || "#888888",
      }))
    : []; // pas de config → le module regroupera tout en "Sans lot"

  const ptsByChantier = {};
  pointages.forEach(p => { (ptsByChantier[p.chantier_id] ||= []).push(p); });
  const clByChantier = {};
  commandeLignes.forEach(l => { (clByChantier[l.chantier_id] ||= []).push(l); });
  // Écritures distinctes : jamais de réécriture des commandes ni de double ajout.
  avoirs.forEach(c => {
    (clByChantier[c.chantier_id] ||= []).push({ id: `avoir-${c.id}`, chantier_id: c.chantier_id,
      libelle: "Avoir fournisseur", prix_total: Number(c.montant_ht), created_at: `${c.date_imputation}T12:00:00Z`,
      // Ajustement de facture, pas une commande : coût réel, hors enveloppe matériaux.
      nature: "autre" });
  });
  factureCouts.forEach(c => {
    if (!c.chantier_id) return;
    (clByChantier[c.chantier_id] ||= []).push({ id: `facture-cout-${c.id}`, chantier_id: c.chantier_id,
      libelle: c.nature === 'frais' ? 'Frais de facture fournisseur' : 'Écart de facture fournisseur',
      prix_total: Number(c.montant_ht), created_at: `${c.date_imputation}T12:00:00Z`, nature: "autre" });
  });

  // UN SEUL phasage par chantier : la table peut contenir des doublons de
  // chantier_id (l'app n'en lit qu'un via .maybeSingle()). Sans ce filtre,
  // l'upsert reçoit deux lignes pour le même (chantier_id, date_snapshot) et
  // Postgres refuse : « ON CONFLICT DO UPDATE cannot affect row a second time ».
  // On garde le plus récemment modifié.
  const parChantier = {};
  phasages.forEach(ph => {
    if (!ph.chantier_id) return;
    const cur = parChantier[ph.chantier_id];
    if (!cur || String(ph.updated_at || "") > String(cur.updated_at || "")) parChantier[ph.chantier_id] = ph;
  });
  const phasagesUniques = Object.values(parChantier);

  // Projections : bibliothèque de matériaux (reste à commander) + % facturé
  // par IDENTIFIANT de chantier, à la date du calcul (tâche 6a). L'ancien bloc
  // `planning_config.etats_financiers` (% facturé saisi à la main, par nom,
  // arrêté au 31/05/26) reste en base en historique et n'est plus lu ici.
  const materiauxById = {};
  (materiaux || []).forEach(mt => { materiauxById[String(mt.id)] = mt; });
  // `inputs` : entrées du chantier, pour l'avancement d'un chantier à base
  // recalée (avancementSituation, colonne E du tableau d'avancement).
  const pctFactureEntrees = (chId, date, inputs = null) => {
    if (!sourcePct.prep) {
      return { pctFacture: null, pctFactureSource: `% facturé inconnu : ${sourcePct.erreur}.` };
    }
    const r = sourcePct.module.entreesPctFacture(sourcePct.prep, chId, date,
      inputs ? { inputs, journal: sourcePct.journalPar[chId] || [] } : {});
    return { pctFacture: r.pctFacture, pctFactureSource: r.pctFactureSource,
      ...(r.avancementSituation ? { avancementSituation: r.avancementSituation } : {}) };
  };
  // % facturé d'un phasage à une date (jour du calcul à Paris par défaut).
  const pctFactureDe = (ph, date = null) => pctFactureEntrees(ph.chantier_id, date || jourParis()).pctFacture;

  // Les entrées de computeChantierFinance pour un phasage. `surcharge` permet
  // au backfill de substituer l'état des ouvrages, pointages et lignes à une
  // date passée ; le % facturé est pris à la date `surcharge.aujourdhui`.
  // `surcharge.aujourdhui` : date du taux de frais généraux des projections
  // (jour du relevé) — absente, le module prend le taux le plus récent.
  const inputsPour = (ph, surcharge = {}) => {
    const base = {
    phasage: surcharge.phasage || ph,
    pointages: surcharge.pointages || ptsByChantier[ph.chantier_id] || [],
    commandeLignes: surcharge.commandeLignes || clByChantier[ph.chantier_id] || [],
    tauxHoraires, tauxMOPrev, lots,
    materiauxById,
    tauxFG, aujourdhui: surcharge.aujourdhui || null,
    achatsTermines: achatsParChantier[ph.chantier_id] || [],
    seuilsMarges, derivesHistoriques,
    chantier: chantierParId[ph.chantier_id] || null,
    };
    return {
      ...base,
      // % facturé (et, base recalée, avancement de la situation) à la date du
      // calcul ; le relevé journalier les recalcule à chaque jour relevé
      // (pctFactureALaDate, lu par entreesALaDate).
      ...pctFactureEntrees(ph.chantier_id, surcharge.aujourdhui || jourParis(), base),
      pctFactureALaDate: (date) => pctFactureEntrees(ph.chantier_id, date, base),
    };
  };

  return {
    phasagesUniques, ptsByChantier, clByChantier,
    tauxHoraires, tauxMOPrev, lots, materiauxById, pctFactureDe, tauxFG, sourcePctFacture: sourcePct,
    seuilsMarges, derivesHistoriques, chantiersConfig,
    inputsPour,
  };
}

module.exports = { fetchAll, chargerDonneesFinance, normNom };
