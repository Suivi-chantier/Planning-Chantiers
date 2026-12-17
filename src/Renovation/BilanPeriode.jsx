// src/Renovation/BilanPeriode.jsx — page Équipe → Bilan (refonte, étape 3).
//
// Le Bilan d'une PÉRIODE (semaine par défaut, mois, ou dates libres), calculé
// sur les relevés journaliers : du dernier jour travaillé avant la période au
// dernier jour travaillé de la période. Toute la logique est dans des modules
// purs (bilanPeriodeV3.mjs, bilanPdfV3.mjs) ; cette page charge les données,
// garde les choix du conducteur et lance l'export.
//
// L'ancien Bilan semaine (détail des comptes rendus, brouillon d'e-mail) reste
// accessible dans l'onglet « Détail des comptes rendus ».
import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabase";
import { lireToutParTranches } from "./lectureParTranches";
import { getCurrentWeek, getWeekId, LOGO_RENO_H, SEMANTIC, getBranchAccent } from "../constants";
import { Icon } from "../ui";
import { MobileHero, MobileTabs, MobileSection, MobileCard, Pill, HeroTuile, HERO } from "../mobileUI";
import { useIsMobile } from "../hooks";
import {
  AlertTriangle, BarChart3, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, FileDown, History, ListChecks, Loader2, TrendingUp,
} from "lucide-react";
import {
  TONS_RESUME, resumeExportBilan, choixTousBilan, resumeAlertesBilan, resumeDecisionsBilan, resumeTendancesBilan,
  resumeSemaineQuiVientBilan, resumeRectificationsBilan, chantiersTerminesBilan,
} from "./bilanPeriodeAccueil.js";
import { useReglagesMarges } from "./reglagesMarges";
import {
  periodeSemaineV3, periodeMoisV3, periodeLibreV3, ajouterJoursV3, semaineIsoV3,
  indexerRelevesV3, releveAuPlusTardV3, ligneSansActiviteV3, LEGENDE_PASTILLES_V3,
  COULEURS_PASTILLES_V3, fmtJourV3, resumeSansActiviteV3, texteProgressionAvancementV3,
} from "./bilanPeriodeV3.js";
// Chargement et assemblage des chiffres de base, partagés avec le bloc du
// tableau de bord « Bilan de la semaine passée » (même chiffre = même service).
import {
  CHANTIERS_EXCLUS_BILAN_PERIODE as CHANTIERS_EXCLUS, chantiersEnCoursBilanV1, calculBilanPeriodeBaseV1, tuilesBandeauBilanV1,
  fmtEurBilan as fmtEur, fmtEurSigneBilan as fmtEurSigne, fmtHBilan as fmtH, fmtPctSurBilan as fmtPctSur, fmtEurHBilan as fmtEurH, flecheBilan as fleche,
} from "./bilanSemaineChiffresV1.js";
import { chargerDonneesBilanPeriode, semainesCouvrant } from "./bilanSemaineDonnees.js";
// Production sous-traitée à part (projet production-sous-traitee-a-part, tâche 3a) : le module unique.
import { separerProductionBilanV1, MENTION_SOUS_TRAITE } from "./productionSousTraiteeV1.js";
import { documentBilanV3 } from "./bilanPdfV3.js";
import { ficheChantierV3, matiereComptesRendusV3, methodeBilanV3, tachesParLotV3 } from "./bilanFicheV3.js";
import PageBilanSemaine from "./BilanSemaine";
import { rappelBlocagesV3, suggestionsDecisionsV3, tendancesParLotV3, semaineQuiVientV3, commandesSemaineQuiVientV3 } from "./bilanDecisionsV3.js";
import { chargerTousLesMateriaux } from "./chargerMateriaux";
// La semaine qui vient : moteur + assemblage partagés avec le bloc du tableau
// de bord « Planning de la semaine suivante » (même chiffre = même service).
import { chargerSemaineQuiVient } from "./semaineQuiVientDonnees.js";
import { fenetreSemaineSuivanteV1, nomsSemaineQuiVientV1 } from "./planningSemaineSuivanteV1.js";
import { bilanClotureV3 } from "./bilanClotureV3.js";
import { ligneArchiveV3, rectificationsV3, prevuRealiseV3, derniersExportsParPeriodeV3, finsPrevuesV3 } from "./bilanArchiveV3.js";
import { syntheseHorsDevisChantierV2, decisionsHorsDevisV2, gestesCommerciauxPeriodeV2, texteHorsDevisV2, texteGestesPeriodeV2, estTacheHorsDevisV2 } from "./horsDevisV2.js";
import { tauxFGALaDate } from "../chantierFinance";

// Colonnes des relevés, chargement de base, formats (fmtEur, fmtEurSigne,
// fmtH, fmtPctSur, fmtEurH, fleche) : bilanSemaineDonnees.js et
// bilanSemaineChiffresV1.mjs, partagés avec le tableau de bord.
const fmtPct = v => (v == null ? "—" : `${(Math.round(v * 10) / 10).toLocaleString("fr-FR")} %`);
const couleurSigne = (v, T) => (v == null ? T.textMuted : v < -0.5 ? "#e15a5a" : v > 0.5 ? "#22c55e" : T.text);
const moisCourant = () => new Date().toISOString().slice(0, 7);

function decalerSemaine(weekId, delta) {
  const p = periodeSemaineV3(weekId);
  return p ? semaineIsoV3(ajouterJoursV3(p.debut, 7 * delta)) : weekId;
}
function decalerMois(mois, delta) {
  const [a, m] = mois.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

// ── Chargement des données d'une période ────────────────────────────────────
function useDonneesPeriode(periode) {
  const [etat, setEtat] = useState({ charge: false });
  useEffect(() => {
    if (!periode) return undefined;
    let annule = false;
    setEtat({ charge: false });
    (async () => {
      const semainesDecisions = semainesCouvrant(ajouterJoursV3(periode.fin, -34), periode.fin);
      // Données de base (relevés, pointages, comptes rendus, journal,
      // commandes) : même chargement que le bloc du tableau de bord.
      const [base, bh, rapDec] = await Promise.all([
        chargerDonneesBilanPeriode(periode, { estAnnule: () => annule }),
        supabase.from("bilans_hebdo").select("week_id, data").gte("week_id", semaineIsoV3(ajouterJoursV3(periode.debut, -35))).lt("week_id", semaineIsoV3(periode.debut)),
        lireToutParTranches((a, b) => supabase.from("rapports").select("id, ouvrier, chantier_id, date_rapport, semaine, taches, remarque")
          .in("semaine", semainesDecisions).order("id").range(a, b)),
      ]);
      // Bilans déjà exportés (8 semaines) et saisies faites après leur export.
      const arch = await supabase.from("bilans_exports")
        .select("periode_cle, periode_libelle, periode_debut, periode_fin, date_depart, date_fin, chiffres, exporte_le")
        .gte("periode_fin", ajouterJoursV3(periode.debut, -60)).lt("periode_fin", periode.debut);
      const archives = arch.error ? [] : (arch.data || []);
      let tardifs = { pointages: [], journal: [], commandes: [] };
      if (archives.length) {
        const dmin = archives.map(a => a.date_depart).sort()[0], dmax = archives.map(a => a.date_fin).sort().pop();
        const emin = archives.map(a => a.exporte_le).sort()[0];
        const [tp, tj, tc] = await Promise.all([
          lireToutParTranches((a, b) => supabase.from("pointages").select("chantier_id, date, created_at")
            .gt("date", dmin).lte("date", dmax).gt("created_at", emin).order("id").range(a, b)),
          lireToutParTranches((a, b) => supabase.from("avancement_journal").select("chantier_id, date_realisation, created_at, source")
            .gt("date_realisation", dmin).lte("date_realisation", dmax).gt("created_at", emin).order("id").range(a, b)),
          lireToutParTranches((a, b) => supabase.from("commande_lignes").select("chantier_id, created_at, commandes!inner(date_doc)")
            .gt("commandes.date_doc", dmin).lte("commandes.date_doc", dmax).gt("created_at", emin).order("id").range(a, b)),
        ]);
        tardifs = { pointages: tp.data || [], journal: tj.data || [],
          commandes: (tc.data || []).map(l => ({ chantier_id: l.chantier_id, created_at: l.created_at, date: l.commandes?.date_doc })) };
      }
      if (annule || !base) return;
      setEtat({
        charge: true, ...base,
        bilansHebdo: bh.data || [], rapportsDecisions: rapDec.data || [],
        archives, archiveErreur: arch.error ? "L'archive des bilans exportés n'est pas disponible : rectifications et prévu / réalisé non calculés." : null, tardifs,
      });
    })();
    return () => { annule = true; };
  }, [periode?.cle]); // eslint-disable-line react-hooks/exhaustive-deps
  return etat;
}

// ── Données de la version détaillée (chargées seulement si elle est demandée)
function useDonneesDetaillees(periode, actif, ids) {
  const [etat, setEtat] = useState({ charge: false });
  const cleIds = ids.join(",");
  useEffect(() => {
    if (!actif || !periode || !ids.length) { setEtat({ charge: false }); return undefined; }
    let annule = false;
    setEtat({ charge: false });
    (async () => {
      // Matériaux par lot des fiches (26/10/2026) : journal d'avancement
      // complet, lignes de commande (même sélection que les relevés),
      // lots « achats terminés » et lots configurés des chantiers retenus.
      const [ph, rap, jr, cl, ach, cfgLots] = await Promise.all([
        supabase.from("phasages").select("chantier_id, ouvrages").in("chantier_id", ids),
        lireToutParTranches((a, b) => supabase.from("rapports").select("id, ouvrier, chantier_id, date_rapport, statut, taches, remarque, photos_chantier")
          .in("semaine", semainesCouvrant(periode.debut, periode.fin)).in("chantier_id", ids).order("id").range(a, b)),
        lireToutParTranches((a, b) => supabase.from("avancement_journal").select("chantier_id, tache_id, avancement_avant, avancement_apres, date_realisation, created_at")
          .in("chantier_id", ids).order("id").range(a, b)),
        lireToutParTranches((a, b) => supabase.from("commande_lignes").select("id, quantite, prix_unitaire, prix_total, lot_id, nature, chantier_id, created_at, commande:commandes(date_doc, doc_type)")
          .in("chantier_id", ids).order("id").range(a, b)),
        supabase.from("achats_lots_termines").select("chantier_id, lot_id, termine_le, termine_par").in("chantier_id", ids),
        supabase.from("planning_config").select("value").eq("key", "lots_travaux").maybeSingle(),
      ]);
      if (annule) return;
      const err = ph.error || rap.error || jr.error || cl.error || ach.error || cfgLots.error;
      if (err) console.warn("Bilan détaillé :", err.message);
      const ouvragesPar = {};
      (ph.data || []).forEach(r => { ouvragesPar[r.chantier_id] = [...(ouvragesPar[r.chantier_id] || []), ...(r.ouvrages || [])]; });
      const grouper = (rows) => { const m = {}; (rows || []).forEach(r => { (m[r.chantier_id] ||= []).push(r); }); return m; };
      const items = cfgLots.data?.value?.items;
      const lotsConfig = Array.isArray(items) ? items.map((l, i) => ({ id: l.id || `lot_${i}`, label: l.label || `Lot ${i + 1}` })) : [];
      setEtat({ charge: true, erreur: !!(ph.error || rap.error), ouvragesPar, rapports: rap.data || [],
        // null = non chargé : la fiche dit « détail par lot non chargé », jamais un détail faux.
        journalPar: jr.error ? null : grouper(jr.data), commandesPar: cl.error ? null : grouper(cl.data),
        achatsPar: grouper(ach.data), lotsConfig });
    })();
    return () => { annule = true; };
  }, [actif, periode?.cle, cleIds]); // eslint-disable-line react-hooks/exhaustive-deps
  return etat;
}

async function proposerSynthese({ nom, periode, synthese, taches, commentaires }) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Session expirée");
  const entree = {
    chantier: String(nom).slice(0, 120), periode: String(periode.libelle).slice(0, 120),
    faits: { avancement_debut: synthese.avancementDepart, avancement_fin: synthese.avancement, production_eur: synthese.production,
      heures: synthese.heuresPeriode, taches: taches.map(t => `${t.lot} : ${t.resume}`) },
    comptes_rendus: commentaires.slice(0, 80).map(c => ({ texte: String(c.texte).slice(0, 600) })),
  };
  const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ tache: "bilan_synthese", entree, contexte: { branche: "renovation", entite_type: "bilan_periode", entite_id: `${periode.cle}:${synthese.chantierId}` } }) });
  const data = await r.json();
  if (!r.ok || !data.ok) throw new Error(data.erreur?.message || "Proposition indisponible");
  return data.resultat.phrase;
}

// ── La semaine qui vient : moteur de planning lancé par défaut ──────────────
function useSemaineQuiVient(periode) {
  const [etat, setEtat] = useState({ decoupe: null, referentiel: null, erreur: null, fins: null });
  useEffect(() => {
    if (!periode) return undefined;
    let annule = false;
    setEtat({ decoupe: null, referentiel: null, erreur: null, fins: null });
    // Moteur lancé sur la semaine qui suit la période ; découpe, référentiel et
    // fins prévisionnelles assemblés par planningSemaineSuivanteV1.mjs.
    const fenetre = fenetreSemaineSuivanteV1(periode.fin);
    chargerSemaineQuiVient(fenetre)
      .then(r => { if (!annule) setEtat({ decoupe: r.decoupe, referentiel: r.referentiel, erreur: null, fins: r.fins }); })
      .catch(e => { if (!annule) setEtat({ decoupe: null, referentiel: null, erreur: e?.message || "erreur du moteur de planning", fins: null }); });
    return () => { annule = true; };
  }, [periode?.cle]); // eslint-disable-line react-hooks/exhaustive-deps
  return etat;
}

// ── Tâches hors devis des chantiers retenus (étape 4) : phasages, pointages
// des seules tâches hors devis (avec taux horaire, pour le coût) et barème
// des frais généraux.
function useHorsDevisChantiers(ids) {
  const [etat, setEtat] = useState({ charge: false, ouvragesPar: {}, pointages: [], bareme: null, erreur: null });
  const cle = (ids || []).slice().sort().join(",");
  useEffect(() => {
    if (!cle) { setEtat({ charge: true, ouvragesPar: {}, pointages: [], bareme: null, erreur: null }); return undefined; }
    let annule = false;
    (async () => {
      const liste = cle.split(",");
      const [ph, fg] = await Promise.all([
        supabase.from("phasages").select("chantier_id, ouvrages").in("chantier_id", liste),
        supabase.from("planning_config").select("value").eq("key", "fg_taux_horaires").maybeSingle(),
      ]);
      if (annule) return;
      if (ph.error) { setEtat({ charge: true, ouvragesPar: {}, pointages: [], bareme: null, erreur: ph.error.message }); return; }
      const ouvragesPar = {};
      (ph.data || []).forEach(r => { ouvragesPar[r.chantier_id] = [...(ouvragesPar[r.chantier_id] || []), ...(r.ouvrages || [])]; });
      const tacheIds = [];
      Object.values(ouvragesPar).forEach(os => os.forEach(o => (o.taches || []).forEach(t => { if (t?.id && estTacheHorsDevisV2(t, o)) tacheIds.push(String(t.id)); })));
      const pointages = [];
      for (let i = 0; i < tacheIds.length; i += 150) {
        const { data, error } = await supabase.from("pointages").select("chantier_id, tache_id, date, heures, taux_horaire")
          .in("tache_id", tacheIds.slice(i, i + 150));
        if (annule) return;
        if (error) { setEtat({ charge: true, ouvragesPar, pointages: [], bareme: null, erreur: error.message }); return; }
        pointages.push(...(data || []));
      }
      setEtat({ charge: true, ouvragesPar, pointages, bareme: Array.isArray(fg.data?.value) ? fg.data.value : null, erreur: null });
    })();
    return () => { annule = true; };
  }, [cle]);
  return etat;
}

// ── Commandes de la semaine qui vient : mêmes données que « Commandes à
// passer » (phasages, lignes de commande, matériaux de la bibliothèque).
function useCommandesSemaineQuiVient(fenetre) {
  const [etat, setEtat] = useState({ commandes: null, erreur: null });
  useEffect(() => {
    if (!fenetre?.fin) return undefined;
    let annule = false;
    setEtat({ commandes: null, erreur: null });
    (async () => {
      const [ph, lignes, mats] = await Promise.all([
        supabase.from("phasages").select("chantier_id, ouvrages"),
        lireToutParTranches((a, b) => supabase.from("commande_lignes").select("chantier_id, ouvrage_id, materiau_id").order("id").range(a, b)),
        chargerTousLesMateriaux("id"),
      ]);
      if (annule) return;
      const e0 = [ph.error, lignes.error, mats.error].find(Boolean);
      const erreur = e0 ? (typeof e0 === "string" ? e0 : e0.message || "lecture impossible") : null;
      if (erreur) { setEtat({ commandes: null, erreur }); return; }
      const connus = new Set((mats.data || []).map(m => String(m.id)));
      setEtat({ commandes: commandesSemaineQuiVientV3({ phasages: ph.data || [], lignesCmd: lignes.data || [], fenetre,
        estConnu: id => connus.has(String(id)) }), erreur: null });
    })();
    return () => { annule = true; };
  }, [fenetre?.debut, fenetre?.fin]); // eslint-disable-line react-hooks/exhaustive-deps
  return etat;
}

// ── Bilan de clôture d'un chantier (chargé à la demande) ────────────────────
function PanneauCloture({ chantierId, releveFin, T, isMobile = false }) {
  const [etat, setEtat] = useState({ charge: false });
  useEffect(() => {
    let annule = false;
    (async () => {
      const [ph, pts] = await Promise.all([
        supabase.from("phasages").select("ouvrages").eq("chantier_id", chantierId),
        lireToutParTranches((a, b) => supabase.from("pointages").select("tache_id, heures").eq("chantier_id", chantierId).order("id").range(a, b)),
      ]);
      if (annule) return;
      const ouvrages = (ph.data || []).flatMap(r => r.ouvrages || []);
      setEtat({ charge: true, erreur: ph.error || pts.error, bilan: bilanClotureV3({ releveFin, ouvrages, pointages: pts.data || [] }) });
    })();
    return () => { annule = true; };
  }, [chantierId, releveFin]);
  if (!etat.charge) return <div style={{ color: T.textMuted, fontSize: 13 }}>Chargement du bilan de clôture…</div>;
  if (etat.erreur) return <div style={{ color: "#e15a5a", fontSize: 13 }}>Le phasage ou les pointages n'ont pas pu être chargés.</div>;
  const b = etat.bilan;
  if (!b.applicable) return <div style={{ color: T.textMuted, fontSize: 13 }}>{b.raison}</div>;
  const cell = { padding: "3px 6px", borderTop: `1px solid ${T.border}` };
  // Téléphone : le tableau à 5 colonnes devient une carte par lot (mêmes
  // valeurs, mêmes textes), pour ne rien couper ni faire défiler de côté.
  const tableauCloture = isMobile ? (
    <div data-bilan-cloture-cartes style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {b.lots.map(l => (
        <div key={l.id} style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: "8px 10px" }}>
          <div style={{ fontWeight: 700 }}>{l.label}</div>
          <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 2 }}>
            Prévu {fmtH(l.heuresPrevues)} · réel {fmtH(l.heuresReelles)} · écart {l.ecartHeures == null ? "—" : `${fmtH(l.ecartHeures)} · ${fmtEurSigne(l.ecartEuros)}`}
          </div>
          {b.ouvrages.filter(o => o.lot === l.label).map(o => (
            <div key={o.id} style={{ borderTop: `1px solid ${T.border}`, marginTop: 6, paddingTop: 6, fontSize: 12.5, color: T.textSub }}>
              <div style={{ color: T.text }}>{o.libelle}</div>
              <div>Prévu {fmtH(o.heuresPrevues)} · réel {fmtH(o.heuresReelles)} · écart {o.ecartHeures == null ? "—" : fmtH(o.ecartHeures)}</div>
              <div>Cadence prévue → constatée : {o.cadencePrevue == null ? "—" : `${o.cadencePrevue} → ${o.cadenceConstatee ?? "—"} h/${o.unite || "u"}`}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  ) : null;
  return (
    <div style={{ fontSize: 13 }}>
      <div style={{ marginBottom: 6 }}>
        Vendu {fmtEur(b.totaux.vendu)} · main-d'œuvre {fmtEur(b.totaux.mainOeuvre)} · matériaux {fmtEur(b.totaux.materiaux)} (prévu {fmtEur(b.totaux.materiauxPrevus)})
        · frais généraux {fmtEur(b.totaux.fraisGeneraux)} · <strong>marge finale {fmtEurSigne(b.totaux.margeFinale)}{b.totaux.margeFinalePct != null ? ` (${fmtPct(b.totaux.margeFinalePct)})` : ""}</strong>
        · heures {fmtH(b.totaux.heuresReelles)} réelles / {fmtH(b.totaux.heuresPrevues)} prévues
      </div>
      {isMobile ? tableauCloture : <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr style={{ color: T.textMuted, fontSize: 11, textAlign: "right" }}><th style={{ textAlign: "left" }}>Lot / ouvrage</th><th>Prévu</th><th>Réel</th><th>Écart</th><th>Cadence prévue → constatée</th></tr></thead>
        <tbody>
          {b.lots.map(l => (
            <React.Fragment key={l.id}>
              <tr style={{ textAlign: "right", fontWeight: 700 }}>
                <td style={{ ...cell, textAlign: "left" }}>{l.label}</td><td style={cell}>{fmtH(l.heuresPrevues)}</td><td style={cell}>{fmtH(l.heuresReelles)}</td>
                <td style={cell}>{l.ecartHeures == null ? "—" : `${fmtH(l.ecartHeures)} · ${fmtEurSigne(l.ecartEuros)}`}</td><td style={cell}/>
              </tr>
              {b.ouvrages.filter(o => o.lot === l.label).map(o => (
                <tr key={o.id} style={{ textAlign: "right", color: T.textSub }}>
                  <td style={{ ...cell, textAlign: "left", paddingLeft: 18 }}>{o.libelle}</td><td style={cell}>{fmtH(o.heuresPrevues)}</td><td style={cell}>{fmtH(o.heuresReelles)}</td>
                  <td style={cell}>{o.ecartHeures == null ? "—" : fmtH(o.ecartHeures)}</td>
                  <td style={cell}>{o.cadencePrevue == null ? "—" : `${o.cadencePrevue} → ${o.cadenceConstatee ?? "—"} h/${o.unite || "u"}`}</td>
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table>}
      <div style={{ marginTop: 8, fontWeight: 700 }}>Proposition de mise à jour des cadences de la bibliothèque</div>
      {b.propositions.length === 0 ? <div style={{ color: T.textMuted }}>Aucune cadence ne s'écarte de plus de 15 % de la bibliothèque.</div>
        : b.propositions.map(x => (
          <div key={x.bibliothequeId + x.libelle}>{x.libelle} : {x.cadencePrevue} → <strong>{x.cadenceProposee} h/{x.unite || "u"}</strong> ({x.ecartPct > 0 ? "+" : ""}{fmtPct(x.ecartPct)})</div>
        ))}
      <div style={{ fontSize: isMobile ? 12 : 11, color: T.textMuted, marginTop: 4 }}>Rien n'est modifié automatiquement : les cadences se corrigent dans la Bibliothèque, puis « Appliquer à tous les chantiers ».</div>
    </div>
  );
}

// ── Génération du PDF (html2pdf, chargé à la demande) ───────────────────────
async function telechargerPdf(html, nomFichier) {
  const conteneur = document.createElement("div");
  Object.assign(conteneur.style, { position: "absolute", left: "-99999px", top: "0", width: "794px", background: "#fff" });
  conteneur.innerHTML = html;
  document.body.appendChild(conteneur);
  try {
    // html2canvas ne rend que les polices déjà chargées : Barlow (texte) et
    // Barlow Condensed (titres, chiffres), liées dans index.html, sont
    // attendues avant la capture ; en cas d'échec, repli Arial.
    try {
      await Promise.all(["400 11px Barlow", "600 11px Barlow", "700 11px Barlow", "800 20px 'Barlow Condensed'"].map(f => document.fonts.load(f)));
    } catch { /* repli Arial */ }
    const html2pdf = (await import("html2pdf.js")).default;
    const opts = {
      margin: [12, 10, 14, 10], filename: nomFichier, image: { type: "jpeg", quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff", windowWidth: 794 },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      pagebreak: { mode: ["css", "legacy"], avoid: ["tr", "li", ".kpi", ".fiche h2"] },
    };
    const worker = html2pdf().set(opts).from(conteneur.querySelector(".page") || conteneur);
    const blob = await worker.outputPdf("blob");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nomFichier; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return blob;
  } finally {
    document.body.removeChild(conteneur);
  }
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function PageBilanPeriode({ chantiers = [], T, branch = "renovation", chantiersHorsEspace = null }) {
  const acc = getBranchAccent(branch);
  const isMobile = useIsMobile();
  const [onglet, setOnglet] = useState("bilan");
  const [typePeriode, setTypePeriode] = useState("semaine");
  const [semaine, setSemaine] = useState(() => { const { year, week } = getCurrentWeek(); return getWeekId(year, week); });
  const [mois, setMois] = useState(moisCourant);
  const [libre, setLibre] = useState({ debut: "", fin: "" });
  const periode = useMemo(() => (
    typePeriode === "semaine" ? periodeSemaineV3(semaine)
      : typePeriode === "mois" ? periodeMoisV3(mois)
        : periodeLibreV3(libre.debut, libre.fin)
  ), [typePeriode, semaine, mois, libre.debut, libre.fin]);

  const reglages = useReglagesMarges();
  const donnees = useDonneesPeriode(periode);
  const semProchaine = useSemaineQuiVient(periode);
  const cmdProchaine = useCommandesSemaineQuiVient(semProchaine.decoupe?.fenetre || null);
  const [clotureOuverte, setClotureOuverte] = useState(null);
  const [detailMarges, setDetailMarges] = useState(false);
  const [decisionsChoix, setDecisionsChoix] = useState({ cle: null, valeurs: {} });
  const decisionsPeriode = decisionsChoix.cle === periode?.cle ? decisionsChoix.valeurs : {};
  const choisirDecision = (id, valeur) => setDecisionsChoix(c => ({ cle: periode.cle, valeurs: { ...(c.cle === periode.cle ? c.valeurs : {}), [id]: valeur } }));

  // Choix manuels de la case « exporter », conservés tant qu'on reste sur la
  // même période ; oubliés quand on en change (la présélection se refait).
  const [choix, setChoix] = useState({ cle: null, valeurs: {} });
  const choixPeriode = useMemo(() => (choix.cle === periode?.cle ? choix.valeurs : {}), [choix, periode?.cle]);
  const basculer = (id, valeur) => setChoix(c => ({ cle: periode.cle, valeurs: { ...(c.cle === periode.cle ? c.valeurs : {}), [id]: valeur } }));

  const enCours = useMemo(() => chantiersEnCoursBilanV1(chantiers), [chantiers]);

  const calcul = useMemo(() => {
    if (!donnees.charge || !periode) return null;
    const { bornes } = donnees;
    // Activité, présélection, alertes, synthèse, avertissements, bandeau :
    // même fonction que le bloc du tableau de bord.
    const { activite, preselection, retenus, idx, alertes, synthese, avertissements, bandeau } =
      calculBilanPeriodeBaseV1({ periode, donnees, enCours, choix: choixPeriode, reglages });
    const tousNoms = Object.fromEntries((chantiers || []).map(c => [c.id, c.nom]));
    const rappel = rappelBlocagesV3({ bilansHebdo: donnees.bilansHebdo, periode, noms: tousNoms });
    const suggestions = suggestionsDecisionsV3({ rapports: donnees.rapportsDecisions.filter(r => retenus.some(c => c.id === r.chantier_id)), periode, noms: tousNoms });
    const statuts = Object.fromEntries((chantiers || []).map(c => [c.id, c.statut]));
    const relevesFinTous = [...idx.values()].map(l => releveAuPlusTardV3(l, bornes.dateFin)).filter(Boolean)
      .filter(r => !CHANTIERS_EXCLUS.includes(r.chantier_nom));
    const tendances = tendancesParLotV3({ releves: relevesFinTous, statuts, exclus: reglages.derivesDetail?.exclusReprise || [] });
    const rectifications = rectificationsV3({ archives: donnees.archives, releves: idx, periode, ...donnees.tardifs })
      .filter(r => retenus.some(c => c.id === r.chantierId));
    const prevuRealise = prevuRealiseV3({ archives: donnees.archives, periode, synthese });
    // « dont nos équipes / dont sous-traitance » et € / h de nos équipes :
    // mêmes montants que la synthèse, relevé de fin lu avec `warnings`.
    const separation = separerProductionBilanV1({ synthese, releves: donnees.releves, dateFin: bornes.dateFin });
    return { activite, preselection, synthese, alertes, avertissements, bandeau, separation, ligneSansActivite: ligneSansActiviteV3(preselection),
      resumeSansActivite: resumeSansActiviteV3(preselection),
      rappel, suggestions, tendances, rectifications, prevuRealise };
  }, [donnees, periode, enCours, choixPeriode, reglages.seuilsMarges, reglages.derivesDetail, reglages.baremeFG, chantiers]);
  const semaineQuiVient = useMemo(() => {
    const { nomChantier, nomRessource } = nomsSemaineQuiVientV1({ chantiers, referentiel: semProchaine.referentiel });
    return semaineQuiVientV3({ decoupe: semProchaine.decoupe, erreur: semProchaine.erreur, nomChantier, nomRessource,
      commandes: cmdProchaine.commandes, erreurCommandes: cmdProchaine.erreur });
  }, [semProchaine, cmdProchaine, chantiers]);
  const finsPrevues = useMemo(() => (calcul
    ? (semProchaine.erreur ? { disponible: false, raison: `fin prévisionnelle indisponible : ${semProchaine.erreur}`, lignes: [] }
      : finsPrevuesV3({ archives: donnees.archives, periode, synthese: calcul.synthese, fins: semProchaine.fins }))
    : null), [calcul, semProchaine, donnees, periode]);
  // Tâches hors devis à arbitrer (étape 4) : décisions proposées par chantier,
  // gestes commerciaux de la période, textes des fiches.
  const idsRetenusHD = useMemo(() => (calcul ? calcul.synthese.map(s => s.chantierId) : []), [calcul]);
  const hd = useHorsDevisChantiers(idsRetenusHD);
  const horsDevis = useMemo(() => {
    if (!calcul || !hd.charge || hd.erreur) return { decisions: [], parChantier: {}, gestes: null, erreur: hd.erreur };
    const tauxFG = d => tauxFGALaDate(hd.bareme, d);
    const aujourdHui = new Date().toISOString().slice(0, 10);
    const semainesRappel = reglages.seuilsMarges?.horsDevisRappelSemaines ?? 3;
    const parChantier = {};
    const liste = calcul.synthese.map(s => {
      const synthese = syntheseHorsDevisChantierV2({ ouvrages: hd.ouvragesPar[s.chantierId] || [],
        pointages: hd.pointages.filter(p => p.chantier_id === s.chantierId), tauxFG, aujourdHui, semainesRappel });
      parChantier[s.chantierId] = synthese;
      return { chantierId: s.chantierId, nom: s.nom, synthese };
    });
    const gestes = gestesCommerciauxPeriodeV2({ ouvragesParChantier: Object.entries(hd.ouvragesPar).map(([chantierId, ouvrages]) => ({ chantierId, ouvrages })),
      pointages: hd.pointages, periode, tauxFG });
    return { decisions: decisionsHorsDevisV2({ chantiers: liste, semainesRappel }), parChantier, gestes, erreur: null };
  }, [calcul, hd, periode, reglages.seuilsMarges]);
  const decisionsRetenues = calcul ? [
    ...calcul.rappel.map(b => ({ titre: `${b.nom} (rappel ${b.semaine.replace(/^\d{4}-W/, "S")})`, detail: b.texte })),
    ...calcul.suggestions.filter(x => decisionsPeriode[x.id] === true).map(x => ({ titre: x.titre, detail: x.detail })),
    ...horsDevis.decisions.filter(x => decisionsPeriode[x.id] === true).map(x => ({ titre: x.titre, detail: x.detail })),
  ] : [];

  // ── Version détaillée : préparation par le conducteur (par période) ──
  const [detaillee, setDetaillee] = useState(false);
  // Méthode de calcul : plus jointe par défaut (projet « Bilan détaillé », étape 7).
  const [joindreMethode, setJoindreMethode] = useState(false);
  const [prep, setPrep] = useState({ cle: null, syntheses: {}, photos: {}, commentaires: {}, ia: {} });
  const prepPeriode = prep.cle === periode?.cle ? prep : { cle: periode?.cle, syntheses: {}, photos: {}, commentaires: {}, ia: {} };
  const majPrep = (champ, id, valeur) => setPrep(pr => {
    const base = pr.cle === periode.cle ? pr : { cle: periode.cle, syntheses: {}, photos: {}, commentaires: {}, ia: {} };
    return { ...base, [champ]: { ...base[champ], [id]: valeur } };
  });
  const idsRetenus = useMemo(() => (calcul ? calcul.synthese.map(s => s.chantierId) : []), [calcul]);
  const det = useDonneesDetaillees(periode, detaillee, idsRetenus);
  const preparation = useMemo(() => {
    if (!detaillee || !det.charge || !calcul) return null;
    const out = {};
    for (const s of calcul.synthese) {
      const matiere = matiereComptesRendusV3({ rapports: det.rapports, chantierId: s.chantierId, debut: periode.debut, fin: periode.fin });
      const lotsLabels = Object.fromEntries((s.lots || []).map(l => [l.id, l.label]));
      const taches = tachesParLotV3({ ouvrages: det.ouvragesPar[s.chantierId] || [],
        journal: donnees.journal.filter(j => j.chantier_id === s.chantierId), dateDepart: donnees.bornes.dateDepart, dateFin: donnees.bornes.dateFin, lotsLabels });
      out[s.chantierId] = { ...matiere, taches };
    }
    return out;
  }, [detaillee, det, calcul, periode, donnees]);
  const proposer = async (s) => {
    majPrep("ia", s.chantierId, { enCours: true });
    try {
      const phrase = await proposerSynthese({ nom: s.nom, periode, synthese: s, taches: preparation[s.chantierId].taches, commentaires: preparation[s.chantierId].commentaires });
      majPrep("syntheses", s.chantierId, phrase);
      majPrep("ia", s.chantierId, { enCours: false, message: "Proposition de l'IA : relisez-la et corrigez-la si besoin, c'est votre texte qui part dans le PDF." });
    } catch (e) {
      majPrep("ia", s.chantierId, { enCours: false, message: `Proposition indisponible (${e.message}). Vous pouvez écrire la synthèse vous-même.` });
    }
  };

  const [export_, setExport] = useState({ enCours: false, message: null });
  const donneesExport = () => ({
    periode, bornes: donnees.bornes, bandeau: calcul.bandeau, synthese: calcul.synthese,
    // Production sous-traitée à part (tâche 3b) : la même séparation que l'écran.
    separation: calcul.separation,
    ligneSansActivite: calcul.ligneSansActivite, resumeSansActivite: calcul.resumeSansActivite, avertissements: calcul.avertissements,
    alertes: calcul.alertes.releveDisponible ? calcul.alertes.lignes : null, seuilsMarges: reglages.seuilsMarges,
    decisions: decisionsRetenues,
    tendances: calcul.tendances,
    semaineQuiVient,
    rectifications: calcul.rectifications,
    prevuRealise: calcul.prevuRealise,
    finsPrevues: finsPrevues || undefined,
    genereLe: new Date().toLocaleDateString("fr-FR"),
    // Logo du héros (charte des documents Profero) : URL absolue, comme les autres documents.
    logoUrl: `${window.location.origin}${LOGO_RENO_H}`,
    ...(detaillee && preparation ? {
      fiches: calcul.synthese.map(s => {
        const idx = indexerRelevesV3(donnees.releves);
        const coches = prepPeriode.commentaires[s.chantierId] || [];
        const fiche = ficheChantierV3({ synthese: s, releveFin: releveAuPlusTardV3(idx.get(s.chantierId), donnees.bornes.dateFin),
          ouvrages: det.ouvragesPar[s.chantierId] || [], journal: donnees.journal.filter(j => j.chantier_id === s.chantierId),
          pointages: donnees.pointages, periode, bornes: donnees.bornes,
          photosChoisies: prepPeriode.photos[s.chantierId] || [],
          commentairesCoches: preparation[s.chantierId].commentaires.filter(c => coches.includes(c.id)),
          syntheseRelue: prepPeriode.syntheses[s.chantierId] || "",
          seuilSansLotPct: reglages.seuilsMarges?.alerteSansLotPct ?? 10, baremeFG: reglages.baremeFG,
          journalComplet: det.journalPar ? (det.journalPar[s.chantierId] || []) : undefined,
          commandeLignes: det.commandesPar ? (det.commandesPar[s.chantierId] || []) : undefined,
          achatsTermines: det.achatsPar?.[s.chantierId] || [], lotsConfig: det.lotsConfig || [],
          seuilBaisse: reglages.seuilsMarges?.alerteBaisseMargeProbableEuros ?? 500 });
        return { ...fiche, horsDevis: texteHorsDevisV2(horsDevis.parChantier[s.chantierId]) };
      }),
      gestesCommerciaux: texteGestesPeriodeV2(horsDevis.gestes) || undefined,
      // Annexe seulement si la case est cochée : le même HTML part au PDF et à l'archive.
      ...(joindreMethode ? { methode: methodeBilanV3() } : {}),
    } : {}),
  });
  const exporter = async () => {
    if (!calcul) return;
    setExport({ enCours: true, message: null });
    try {
      if (detaillee && !preparation) { setExport({ enCours: false, message: "Les données de la version détaillée sont encore en chargement." }); return; }
      const html = documentBilanV3(donneesExport(), { detaillee });
      await telechargerPdf(html, `Bilan-${detaillee ? "detaille-" : ""}${periode.cle.replace(/[^A-Za-z0-9-]/g, "_")}.pdf`);
      // Archive : le bilan exporté est figé (chiffres + document).
      const { data: u } = await supabase.auth.getUser();
      const prevu = Object.fromEntries((semProchaine.decoupe?.par_chantier || []).map(c => [c.chantier_id, c.heures_mo]));
      const { error: errArch } = await supabase.from("bilans_exports").insert(ligneArchiveV3({ periode, bornes: donnees.bornes,
        synthese: calcul.synthese, version: detaillee ? "detaillee" : "direction", documentHtml: html, exportePar: u?.user?.email || null,
        prevuSemaineSuivante: prevu, finsPrevues: semProchaine.fins }));
      if (errArch) console.warn("Archive du bilan :", errArch.message);
      setExport({ enCours: false, message: errArch
        ? "PDF téléchargé, mais le bilan n'a pas pu être archivé : il ne servira pas de référence aux rectifications."
        : "PDF téléchargé et bilan archivé (figé)." });
    } catch (e) {
      console.error("Export du bilan :", e);
      setExport({ enCours: false, message: "Le PDF n'a pas pu être généré. Réessayez." });
    }
  };

  // ── Présentation (demande de François du 05/12/2026) ─────────────────────
  // Même langage que Banque / Rapprochement factures : bandeau MobileHero
  // (période + chiffres de la période), pastilles d'onglets, « Chantiers à
  // exporter » en tête (l'export PDF est l'usage principal de la page), blocs
  // secondaires repliés par défaut avec un résumé en pastille
  // (bilanPeriodeAccueil.mjs). Mêmes données, mêmes calculs, même PDF.
  const tonCouleur = (ton) => ({
    [TONS_RESUME.ALERTE]: SEMANTIC.danger.color, [TONS_RESUME.ATTENTION]: SEMANTIC.warning.color,
    [TONS_RESUME.OK]: SEMANTIC.success.color, [TONS_RESUME.INCONNU]: "#8a8f98", [TONS_RESUME.ATTENTE]: SEMANTIC.info.color,
  }[ton] || undefined);
  const btn = (actif) => ({ padding: "6px 12px", borderRadius: 999, border: `1px solid ${actif ? acc.accent : T.border}`,
    background: actif ? acc.bg10 : T.surface, color: actif ? acc.accent : T.textSub, fontWeight: 700, fontSize: 12.5, cursor: "pointer",
    fontFamily: "inherit", minHeight: isMobile ? 40 : 34, whiteSpace: "nowrap" });
  const sousTitre = { fontSize: 12, fontWeight: 700, color: T.textMuted, letterSpacing: 0.3, textTransform: "uppercase", margin: "12px 0 6px" };
  const ligneListe = { padding: "8px 0", borderTop: `1px solid ${T.border}`, fontSize: 13, lineHeight: 1.45 };
  const vide = { fontSize: 13, color: T.textMuted, padding: "4px 0" };
  // Défilement propre à la page (la zone de contenu de l'application ne
  // défile pas) : minHeight 0 pour que le cadre flex ne déborde pas, défilement
  // inertiel au doigt sur téléphone.
  const page = { flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: isMobile ? "14px 12px 28px" : "22px 28px 32px", background: T.bg, color: T.text };

  const onglets = (
    <div style={{ marginBottom: 14 }}>
      <MobileTabs T={T} accent={acc.accent} onAccent={acc.onAccent} value={onglet} onChange={setOnglet}
        tabs={[{ id: "bilan", label: "Bilan de la période", icon: BarChart3 }, { id: "detail", label: "Détail des comptes rendus", icon: ClipboardList }]}/>
    </div>
  );

  if (onglet === "detail") {
    return (
      <div data-bilan-detail-onglet style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
        <div style={{ flexShrink: 0, padding: isMobile ? "12px 12px 0" : "14px 28px 0", background: T.bg }}>{onglets}</div>
        <PageBilanSemaine chantiers={chantiers} chantiersHorsEspace={chantiersHorsEspace} T={T} branch={branch}/>
      </div>
    );
  }

  // ── Bandeau : période et chiffres de la période ──
  const boutonHero = (actif) => ({ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: isMobile ? 40 : 36, padding: "0 12px",
    borderRadius: 11, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
    background: actif ? acc.accent : "rgba(255,255,255,0.08)", color: actif ? acc.onAccent : "#fff",
    border: `1px solid ${actif ? acc.accent : "rgba(255,255,255,0.18)"}` });
  const champDate = { height: isMobile ? 40 : 36, borderRadius: 10, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.08)", color: "#fff",
    padding: "0 8px", fontFamily: "inherit", fontSize: isMobile ? 16 : 13, colorScheme: "dark", minWidth: 0, boxSizing: "border-box" };
  const naviguer = (delta) => (typePeriode === "semaine" ? setSemaine(w => decalerSemaine(w, delta)) : setMois(m => decalerMois(m, delta)));
  const selecteurPeriode = (
    <div data-bilan-periode style={{ marginTop: 14, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <div style={{ display: "flex", gap: 6, width: isMobile ? "100%" : undefined }}>
        {[["semaine", "Semaine"], ["mois", "Mois"], ["libre", "Dates libres"]].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={typePeriode === k} style={{ ...boutonHero(typePeriode === k), ...(isMobile ? { flex: 1, padding: "0 6px" } : null) }} onClick={() => setTypePeriode(k)}>{l}</button>
        ))}
      </div>
      {typePeriode !== "libre" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: isMobile ? 0 : 6, width: isMobile ? "100%" : undefined }}>
          <button type="button" aria-label="Période précédente" style={{ ...boutonHero(false), padding: 0, width: isMobile ? 44 : 36, flexShrink: 0 }} onClick={() => naviguer(-1)}><Icon as={ChevronLeft} size={17}/></button>
          <span style={{ color: "#fff", fontWeight: 800, fontSize: 14.5, minWidth: isMobile ? 0 : 150, flex: isMobile ? 1 : undefined, textAlign: "center" }}>{periode?.libelle}</span>
          <button type="button" aria-label="Période suivante" style={{ ...boutonHero(false), padding: 0, width: isMobile ? 44 : 36, flexShrink: 0 }} onClick={() => naviguer(1)}><Icon as={ChevronRight} size={17}/></button>
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 6, color: HERO.sous, fontSize: 13, flexWrap: "wrap", width: isMobile ? "100%" : undefined }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, flex: isMobile ? "1 1 140px" : undefined }}>Du <input type="date" style={{ ...champDate, flex: isMobile ? 1 : undefined }} value={libre.debut} onChange={e => setLibre(l => ({ ...l, debut: e.target.value }))}/></label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, flex: isMobile ? "1 1 140px" : undefined }}>au <input type="date" style={{ ...champDate, flex: isMobile ? 1 : undefined }} value={libre.fin} onChange={e => setLibre(l => ({ ...l, fin: e.target.value }))}/></label>
        </div>
      )}
    </div>
  );
  const couleurTuile = (t) => (t.ton === "alerte" ? "#f87171"
    : t.ton === "signe" ? (t.signe == null ? HERO.libelle : t.signe < -0.5 ? "#f87171" : t.signe > 0.5 ? "#4ade80" : "#fff") : "#fff");
  const tuilesHero = calcul ? (
    <div data-bilan-chiffres style={{ marginTop: 14, display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
      {tuilesBandeauBilanV1(calcul.bandeau, calcul.separation).map(t => (
        <HeroTuile key={t.cle} data-bilan-tuile={t.cle} title={t.explication || t.libelle} libelle={t.libelle} valeur={t.valeur}
          couleurValeur={couleurTuile(t)} valeurStyle={isMobile ? { whiteSpace: "normal", overflowWrap: "anywhere" } : { whiteSpace: "nowrap" }} sous={t.sous} style={{ gap: 4, cursor: "default" }}/>
      ))}
    </div>
  ) : null;
  const hero = (
    <div style={{ marginBottom: 14 }}>
      <MobileHero accent={acc.accent} eyebrow={<span style={{ textTransform: "none" }}>Bilan des chantiers · relevés journaliers · montants HT</span>} title="Bilan de semaine">
        {selecteurPeriode}
        {calcul && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: HERO.sous, lineHeight: 1.4 }}>
            Comparaison du <strong style={{ color: "#fff" }}>{fmtJourV3(donnees.bornes.dateDepart)}</strong> ({donnees.bornes.libelleDepart || "dernier jour travaillé avant la période"})
            {" "}au <strong style={{ color: "#fff" }}>{fmtJourV3(donnees.bornes.dateFin)}</strong> ({donnees.bornes.libelleFin || "dernier jour travaillé de la période"})
            {donnees.bornes.sansJourTravaille ? " — aucun jour travaillé sur la période" : ""}.
          </div>
        )}
        {tuilesHero}
      </MobileHero>
    </div>
  );

  // ── Chantiers à exporter (en tête : c'est l'usage principal de la page) ──
  const resumeExport = calcul ? resumeExportBilan(calcul.preselection) : null;
  const toutCocher = (valeur) => setChoix(c => ({ cle: periode.cle, valeurs: { ...(c.cle === periode.cle ? c.valeurs : {}), ...choixTousBilan(calcul.preselection, valeur) } }));
  const caseOption = (checked, onChange, libelle) => (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, color: T.text, cursor: "pointer", minHeight: isMobile ? 40 : 36 }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ width: 17, height: 17, accentColor: acc.accent }}/> {libelle}
    </label>
  );
  const blocExport = calcul && (
    <MobileCard T={T} accent={acc.accent} style={{ padding: isMobile ? 14 : 18, marginBottom: 14 }}>
      <div data-bilan-export style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, background: acc.bg20, color: acc.accentDark,
          display: "flex", alignItems: "center", justifyContent: "center" }}><Icon as={FileDown} size={17}/></div>
        <div style={{ fontWeight: 800, fontSize: 16, letterSpacing: -0.2 }}>Chantiers à exporter</div>
        <Pill color={tonCouleur(resumeExport.ton) || "#8a8f98"}>{resumeExport.texte}</Pill>
        <span style={{ flex: 1 }}/>
        {resumeExport.total > 0 && (
          <div style={{ display: "flex", gap: 6, width: isMobile ? "100%" : undefined }}>
            <button type="button" style={{ ...btn(false), ...(isMobile ? { flex: 1 } : null) }} onClick={() => toutCocher(true)}>Tout cocher</button>
            <button type="button" style={{ ...btn(false), ...(isMobile ? { flex: 1 } : null) }} onClick={() => toutCocher(false)}>Tout décocher</button>
          </div>
        )}
      </div>
      {calcul.preselection.length === 0 ? <div style={vide}>Aucun chantier en cours sur la période.</div> : (
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(240px, 1fr))", gap: 6 }}>
          {calcul.preselection.map(p => (
            <label key={p.chantierId} data-bilan-export-chantier style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer",
              padding: "8px 10px", borderRadius: 10, minHeight: 40, boxSizing: "border-box",
              border: `1px solid ${p.coche ? acc.border : T.border}`, background: p.coche ? acc.bg10 : "transparent",
              color: p.actif ? T.text : T.textMuted }}>
              <input type="checkbox" checked={p.coche} onChange={e => basculer(p.chantierId, e.target.checked)} style={{ width: 16, height: 16, accentColor: acc.accent, flexShrink: 0 }}/>
              <span style={{ minWidth: 0 }}>
                <span style={{ fontWeight: 700 }}>{p.nom}</span>
                {p.mention ? <span style={{ display: "block", fontSize: isMobile ? 12 : 11, fontStyle: "italic", color: T.textMuted }}>{p.mention}</span> : null}
              </span>
            </label>
          ))}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
        {caseOption(detaillee, setDetaillee, "Version détaillée")}
        {detaillee && caseOption(joindreMethode, setJoindreMethode, "Joindre la méthode de calcul")}
        <span style={{ flex: 1 }}/>
        <button type="button" data-bilan-telecharger disabled={export_.enCours} onClick={exporter} style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, padding: "0 20px", borderRadius: 12,
          border: "none", background: `linear-gradient(135deg, ${acc.accent}, ${acc.accentDark})`, color: acc.onAccent, fontFamily: "inherit",
          fontSize: 14.5, fontWeight: 800, cursor: export_.enCours ? "wait" : "pointer", boxShadow: `0 5px 14px ${acc.accent}55`,
          width: isMobile ? "100%" : undefined, opacity: export_.enCours ? 0.7 : 1 }}>
          <Icon as={export_.enCours ? Loader2 : FileDown} size={17} className={export_.enCours ? "spin" : undefined}/>
          {export_.enCours ? "Génération…" : "Télécharger le PDF"}
        </button>
      </div>
      {export_.message && <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 8, textAlign: isMobile ? "left" : "right" }}>{export_.message}</div>}
    </MobileCard>
  );

  // ── Préparer la version détaillée (juste sous l'export, quand elle est demandée) ──
  const blocPreparation = calcul && detaillee && (
    <MobileCard T={T} accent={SEMANTIC.info.color} style={{ padding: isMobile ? 14 : 18, marginBottom: 14 }}>
      <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Préparer la version détaillée</div>
      <div style={{ fontSize: 12.5, color: T.textSub, marginBottom: 10, lineHeight: 1.45 }}>
        Pour chaque chantier : la synthèse (proposée par l'IA, à relire — c'est votre texte qui part), une ou deux photos, et les commentaires d'ouvriers à reprendre.
        Rien n'est coché par défaut ; aucun commentaire n'apparaît jamais dans la version direction.
      </div>
      {!det.charge ? <div style={vide}>Chargement des comptes rendus et des phasages…</div>
        : calcul.synthese.map(s => {
          const pr = preparation?.[s.chantierId] || { photos: [], commentaires: [], taches: [] };
          const photosChoisies = prepPeriode.photos[s.chantierId] || [];
          const coches = prepPeriode.commentaires[s.chantierId] || [];
          const ia = prepPeriode.ia[s.chantierId] || {};
          return (
            <div key={s.chantierId} style={{ borderTop: `1px solid ${T.border}`, padding: "12px 0" }}>
              <div style={{ fontWeight: 700 }}>{s.nom}</div>
              <div style={{ fontSize: 12, color: T.textSub, margin: "4px 0 6px" }}>{pr.taches.map(t => `${t.lot} : ${t.resume}`).join(" · ") || "Aucune tâche modifiée sur la période."}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexDirection: isMobile ? "column" : "row" }}>
                <textarea value={prepPeriode.syntheses[s.chantierId] || ""} onChange={e => majPrep("syntheses", s.chantierId, e.target.value)}
                  placeholder="Synthèse de la période (une phrase)" rows={2}
                  style={{ flex: 1, width: isMobile ? "100%" : undefined, boxSizing: "border-box", background: T.bg, color: T.text, border: `1px solid ${T.border}`, borderRadius: 10, padding: 8, fontSize: isMobile ? 16 : 13, fontFamily: "inherit" }}/>
                <button type="button" style={{ ...btn(false), ...(isMobile ? { width: "100%" } : null) }} disabled={ia.enCours} onClick={() => proposer(s)}>{ia.enCours ? "…" : "Proposer avec l'IA"}</button>
              </div>
              {ia.message && <div style={{ fontSize: isMobile ? 12 : 11, color: T.textMuted, marginTop: 2 }}>{ia.message}</div>}
              {pr.photos.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {pr.photos.slice(0, 24).map(ph => {
                    const choisie = photosChoisies.includes(ph.url);
                    return (
                      <img key={ph.url} src={ph.url} alt="" title={`${ph.ouvrier} · ${fmtJourV3(ph.date)}`}
                        onClick={() => majPrep("photos", s.chantierId, choisie ? photosChoisies.filter(u => u !== ph.url) : [...photosChoisies, ph.url].slice(-2))}
                        style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 8, cursor: "pointer", border: choisie ? `3px solid ${acc.accent}` : `1px solid ${T.border}` }}/>
                    );
                  })}
                </div>
              )}
              {pr.commentaires.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  {pr.commentaires.map(c => (
                    <label key={c.id} style={{ display: "flex", gap: isMobile ? 10 : 6, fontSize: isMobile ? 13 : 12, color: T.textSub, padding: isMobile ? "8px 0" : "2px 0", alignItems: isMobile ? "flex-start" : undefined, minHeight: isMobile ? 40 : undefined, boxSizing: "border-box" }}>
                      <input type="checkbox" checked={coches.includes(c.id)} style={{ accentColor: acc.accent, ...(isMobile ? { width: 20, height: 20, flexShrink: 0, margin: "1px 0 0" } : null) }}
                        onChange={e => majPrep("commentaires", s.chantierId, e.target.checked ? [...coches, c.id] : coches.filter(x => x !== c.id))}/>
                      <span><strong>{c.ouvrier}</strong> ({fmtJourV3(c.date)}) : {c.texte}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
    </MobileCard>
  );

  // ── Synthèse par chantier (dépliée par défaut : c'est le contenu du PDF) ──
  const pastille = (s) => <span title={s.pastille.raison} style={{ display: "inline-block", width: 10, height: 10, borderRadius: 5, marginRight: 6, flexShrink: 0, background: COULEURS_PASTILLES_V3[s.pastille.couleur] }}/>;
  const styleMention = { marginLeft: 6, fontSize: isMobile ? 12 : 10.5, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: acc.bg10, color: acc.accentDark, whiteSpace: "nowrap" };
  // Mention « sous-traité » (tâche 3a) : écran seulement, d'après le module
  // unique (relevé de fin marqué) ; les chiffres de la ligne ne changent pas.
  const sousTraites = new Set(calcul?.separation?.idsSousTraites || []);
  const mentions = (s) => (<>
    {s.mentions.map(m => (
      <span key={m.code} style={styleMention}>
        {m.texte}{m.heuresApresReception > 0 ? ` · ${fmtH(m.heuresApresReception)} après réception` : ""}
      </span>
    ))}
    {sousTraites.has(String(s.chantierId)) && (
      <span data-mention-sous-traite title={calcul.separation.explication} style={styleMention}>{MENTION_SOUS_TRAITE}</span>
    )}
  </>);
  const legende = (
    <div style={{ fontSize: isMobile ? 12 : 11, color: T.textMuted, marginTop: 10, display: "flex", flexWrap: "wrap", gap: "4px 12px" }}>
      {LEGENDE_PASTILLES_V3.map(l => (
        <span key={l.couleur}><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, marginRight: 4, background: COULEURS_PASTILLES_V3[l.couleur] }}/>{l.critere}</span>
      ))}
    </div>
  );
  const th = { padding: "8px 6px", fontWeight: 700, whiteSpace: "nowrap" };
  const syntheseOrdinateur = calcul && (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr style={{ color: T.textMuted, fontSize: 11, textAlign: "right", textTransform: "uppercase", letterSpacing: 0.3 }}>
          <th style={{ ...th, textAlign: "left" }}>Chantier</th><th style={th}>Avancement</th><th style={th}>Vendu HT</th><th style={th}>Marge devis</th>
          <th style={th}>Marge probable</th><th style={th}>Écart / devis</th><th style={th}>Sur la période</th><th style={th}>€ produits / h</th>
          {detailMarges && (<><th style={th}>Production</th><th style={th}>Marge période</th><th style={th}>Marge à l'avancement</th><th style={th}>Marge à terminaison</th></>)}
        </tr></thead>
        <tbody>
          {calcul.synthese.map(s => (
            <tr key={s.chantierId} style={{ borderTop: `1px solid ${T.border}`, textAlign: "right", verticalAlign: "top" }}>
              <td style={{ textAlign: "left", padding: "8px 6px", fontWeight: 700 }}>{pastille(s)}{s.nom}{mentions(s)}</td>
              {s.disponible ? (<>
                <td style={{ padding: "8px 6px" }}>{fmtPct(s.avancement)}<div style={{ fontSize: 10.5, color: T.textMuted }}>{texteProgressionAvancementV3(s.avancement, s.avancementDepart)}</div></td>
                <td style={{ padding: "8px 6px" }}>{fmtEur(s.vendu)}</td>
                <td style={{ padding: "8px 6px", color: couleurSigne(s.margeDevis, T) }}>{s.raisonMargeDevis ? "—" : fmtEurSigne(s.margeDevis)}<div style={{ fontSize: 10.5, color: T.textMuted }}>{s.raisonMargeDevis || (s.margeDevisSansMateriaux ? "sans matériaux prévus" : fmtPctSur(s.margeDevisPct))}</div></td>
                <td style={{ padding: "8px 6px", color: couleurSigne(s.margeProbable, T), fontWeight: 700 }}>{fmtEurSigne(s.margeProbable)}<div style={{ fontSize: 10.5, color: T.textMuted, fontWeight: 400 }}>{fmtPctSur(s.margeProbablePct)}</div></td>
                <td style={{ padding: "8px 6px", color: couleurSigne(s.ecartDevis, T) }}>{fmtEurSigne(s.ecartDevis)}</td>
                <td style={{ padding: "8px 6px", color: couleurSigne(s.evolutionMargeProbable, T) }}>{s.evolutionMargeProbable == null ? "—" : `${fleche(s.evolutionMargeProbable)} ${fmtEurSigne(s.evolutionMargeProbable)}`}</td>
                <td style={{ padding: "8px 6px" }}>{fmtEurH(s.eurParHeure)}<div style={{ fontSize: 10.5, color: T.textMuted }}>devis {fmtEurH(s.eurParHeureDevis)}</div></td>
                {detailMarges && (<>
                  <td style={{ padding: "8px 6px" }}>{fmtEur(s.production)}</td>
                  <td style={{ padding: "8px 6px", color: couleurSigne(s.margePeriode, T) }}>{fmtEurSigne(s.margePeriode)}</td>
                  <td style={{ padding: "8px 6px", color: couleurSigne(s.margeAvancement, T) }}>{fmtEurSigne(s.margeAvancement)}</td>
                  <td style={{ padding: "8px 6px", color: couleurSigne(s.margeTerminaison, T) }}>{fmtEurSigne(s.margeTerminaison)}</td>
                </>)}
              </>) : <td colSpan={detailMarges ? 11 : 7} style={{ color: T.textMuted, textAlign: "left", padding: "8px 6px" }}>relevé pas encore disponible</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  // Téléphone : une carte par chantier, avec TOUTES les colonnes du tableau
  // ordinateur (mêmes valeurs, mêmes formats, mêmes raisons quand une marge
  // devis n'est pas calculable), et les quatre colonnes du « Détail des
  // marges » quand la case est cochée. Aucun calcul propre à cette vue.
  const valeurMobile = (libelle, valeur, couleur, sous) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.3 }}>{libelle}</div>
      <div style={{ fontSize: 14, fontWeight: 800, color: couleur || T.text, overflowWrap: "anywhere" }}>{valeur}</div>
      {sous && <div style={{ fontSize: 12, color: T.textMuted }}>{sous}</div>}
    </div>
  );
  const syntheseTelephone = calcul && (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {calcul.synthese.map(s => (
        <div key={s.chantierId} data-bilan-carte-chantier style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4, fontWeight: 800, fontSize: 14 }}>{pastille(s)}{s.nom}{mentions(s)}</div>
          {s.disponible ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
              {valeurMobile("Avancement", fmtPct(s.avancement), null, texteProgressionAvancementV3(s.avancement, s.avancementDepart))}
              {valeurMobile("Vendu HT", fmtEur(s.vendu))}
              {valeurMobile("Marge devis", s.raisonMargeDevis ? "—" : fmtEurSigne(s.margeDevis), couleurSigne(s.margeDevis, T),
                s.raisonMargeDevis || (s.margeDevisSansMateriaux ? "sans matériaux prévus" : fmtPctSur(s.margeDevisPct)))}
              {valeurMobile("Marge probable", fmtEurSigne(s.margeProbable), couleurSigne(s.margeProbable, T), fmtPctSur(s.margeProbablePct))}
              {valeurMobile("Écart / devis", fmtEurSigne(s.ecartDevis), couleurSigne(s.ecartDevis, T))}
              {valeurMobile("Sur la période", s.evolutionMargeProbable == null ? "—" : `${fleche(s.evolutionMargeProbable)} ${fmtEurSigne(s.evolutionMargeProbable)}`, couleurSigne(s.evolutionMargeProbable, T))}
              {valeurMobile("€ produits / h", fmtEurH(s.eurParHeure), null, `devis ${fmtEurH(s.eurParHeureDevis)}`)}
              {detailMarges && (<>
                {valeurMobile("Production", fmtEur(s.production))}
                {valeurMobile("Marge période", fmtEurSigne(s.margePeriode), couleurSigne(s.margePeriode, T))}
                {valeurMobile("Marge à l'avancement", fmtEurSigne(s.margeAvancement), couleurSigne(s.margeAvancement, T))}
                {valeurMobile("Marge à terminaison", fmtEurSigne(s.margeTerminaison), couleurSigne(s.margeTerminaison, T))}
              </>)}
            </div>
          ) : <div style={{ ...vide, marginTop: 4 }}>relevé pas encore disponible</div>}
        </div>
      ))}
    </div>
  );

  // ── Blocs repliés par défaut ──
  const section = (cle, props, contenu) => (
    <div key={cle} data-bilan-section={cle} style={{ marginBottom: 12 }}>
      <MobileSection T={T} {...props} summaryTone={tonCouleur(props.ton)}>{contenu}</MobileSection>
    </div>
  );
  const boutonsDecision = (x) => (
    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
      <button type="button" aria-pressed={decisionsPeriode[x.id] === true} style={{ ...btn(decisionsPeriode[x.id] === true), ...(isMobile ? { flex: 1 } : null) }} onClick={() => choisirDecision(x.id, true)}>Retenir</button>
      <button type="button" aria-pressed={decisionsPeriode[x.id] === false} style={{ ...btn(decisionsPeriode[x.id] === false), ...(isMobile ? { flex: 1 } : null) }} onClick={() => choisirDecision(x.id, false)}>Écarter</button>
    </div>
  );
  const ligneDecision = (x, rouge) => (
    <div key={x.id} style={{ ...ligneListe, display: "flex", gap: 10, alignItems: isMobile ? "stretch" : "center", flexDirection: isMobile ? "column" : "row" }}>
      <div style={{ flex: 1 }}><strong style={{ color: rouge ? SEMANTIC.danger.color : undefined }}>{x.titre}</strong><div style={{ fontSize: 12, color: T.textSub }}>{x.detail}</div></div>
      {boutonsDecision(x)}
    </div>
  );
  const resumes = calcul ? {
    alertes: resumeAlertesBilan(calcul.alertes),
    decisions: resumeDecisionsBilan({ rappel: calcul.rappel, suggestions: calcul.suggestions, horsDevis: { charge: hd.charge, erreur: horsDevis.erreur, decisions: horsDevis.decisions }, choix: decisionsPeriode }),
    tendances: resumeTendancesBilan(calcul.tendances),
    semaine: resumeSemaineQuiVientBilan(semaineQuiVient),
    rectifications: resumeRectificationsBilan({ archiveErreur: donnees.archiveErreur, rectifications: calcul.rectifications }),
  } : null;
  const finis = calcul ? chantiersTerminesBilan(calcul.synthese) : [];

  return (
    <div className="page-padding" style={page}>
      {onglets}
      {hero}

      {!periode && <MobileCard T={T} style={{ padding: 16, marginBottom: 14, fontSize: 13.5 }}>Choisissez une date de début et une date de fin.</MobileCard>}
      {periode && !donnees.charge && (
        <MobileCard T={T} style={{ padding: 16, marginBottom: 14, fontSize: 13.5, color: T.textSub, display: "flex", alignItems: "center", gap: 8 }}>
          <Icon as={Loader2} size={16} className="spin"/> Chargement des relevés de la période…
        </MobileCard>
      )}
      {periode && donnees.charge && donnees.erreur && (
        <MobileCard T={T} accent={SEMANTIC.danger.color} style={{ padding: 16, marginBottom: 14, fontSize: 13.5, color: SEMANTIC.danger.color, display: "flex", gap: 8 }}>
          <Icon as={AlertTriangle} size={16} style={{ flexShrink: 0, marginTop: 1 }}/> Une partie des données n'a pas pu être chargée : les chiffres peuvent être incomplets. Rechargez la page.
        </MobileCard>
      )}

      {calcul && (<>
        {calcul.avertissements.textes.length > 0 && (
          <MobileCard T={T} accent={SEMANTIC.danger.color} style={{ padding: "12px 16px", marginBottom: 14, background: SEMANTIC.danger.bg }}>
            {calcul.avertissements.textes.map((t, i) => (
              <div key={i} style={{ color: SEMANTIC.danger.color, fontSize: 13, display: "flex", gap: 8, padding: "2px 0" }}>
                <Icon as={AlertTriangle} size={15} style={{ flexShrink: 0, marginTop: 2 }}/>{t}
              </div>
            ))}
          </MobileCard>
        )}

        {blocExport}
        {blocPreparation}

        {section("synthese", { title: "Synthèse par chantier", icon: BarChart3, accent: acc.accent, defaultOpen: true,
          summary: `${calcul.synthese.length} chantier${calcul.synthese.length > 1 ? "s" : ""}`, ton: TONS_RESUME.NEUTRE }, (<>
          <label data-bilan-detail-marges style={{ fontSize: isMobile ? 13 : 12.5, color: T.textSub, display: "inline-flex", alignItems: "center", gap: isMobile ? 8 : 6, marginBottom: 6, cursor: "pointer", minHeight: isMobile ? 40 : undefined }}>
            <input type="checkbox" checked={detailMarges} onChange={e => setDetailMarges(e.target.checked)} style={{ accentColor: acc.accent, ...(isMobile ? { width: 18, height: 18 } : null) }}/> Détail des marges (version détaillée)
          </label>
          {calcul.synthese.length === 0 ? <div style={vide}>Aucun chantier coché pour l'export.</div> : isMobile ? syntheseTelephone : syntheseOrdinateur}
          {legende}
        </>))}

        {section("alertes", { title: "Alertes", icon: AlertTriangle, accent: SEMANTIC.danger.color, summary: resumes.alertes.texte, ton: resumes.alertes.ton },
          !calcul.alertes.releveDisponible ? <div style={vide}>Relevé pas encore disponible.</div>
            : calcul.alertes.lignes.length === 0 ? <div style={vide}>Aucune alerte sur la période.</div>
              : calcul.alertes.lignes.map(l => (
                <div key={l.chantier_id} style={ligneListe}>
                  <strong>{l.nom}</strong>
                  <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>{l.alertes.map((a, i) => <li key={i} style={{ padding: "1px 0" }}>{a.texte}</li>)}</ul>
                </div>
              )))}

        {section("decisions", { title: "Décisions attendues", icon: ListChecks, accent: SEMANTIC.warning.color, summary: resumes.decisions.texte, ton: resumes.decisions.ton }, (<>
          {calcul.rappel.length > 0 && (<>
            <div style={{ ...sousTitre, marginTop: 0 }}>Rappel des blocages des 4 dernières semaines</div>
            {calcul.rappel.map((b, i) => <div key={i} style={ligneListe}><strong>{b.nom}</strong> ({b.semaine}) : {b.texte}</div>)}
          </>)}
          <div style={calcul.rappel.length > 0 ? sousTitre : { ...sousTitre, marginTop: 0 }}>Propositions — retenez celles qui doivent figurer dans le bilan</div>
          {calcul.suggestions.length === 0 ? <div style={vide}>Aucune proposition sur la période.</div> : calcul.suggestions.map(x => ligneDecision(x, false))}
          <div style={sousTitre}>Tâches hors devis à arbitrer (avenant ou offert ?)</div>
          {!hd.charge ? <div style={vide}>Chargement…</div>
            : horsDevis.erreur ? <div style={{ fontSize: 13, color: SEMANTIC.danger.color }}>Tâches hors devis indisponibles : {horsDevis.erreur}</div>
              : horsDevis.decisions.length === 0 ? <div style={vide}>Aucune tâche hors devis à arbitrer sur les chantiers retenus.</div>
                : horsDevis.decisions.map(x => ligneDecision(x, x.rappel))}
          {horsDevis.gestes && horsDevis.gestes.heures > 0 && (
            <div style={{ fontSize: 12, color: T.textSub, marginTop: 8 }}>Gestes commerciaux de la période : {texteGestesPeriodeV2(horsDevis.gestes)}.</div>
          )}
        </>))}

        {section("tendances", { title: "Tendances par lot", icon: TrendingUp, accent: SEMANTIC.info.color, summary: resumes.tendances.texte, ton: resumes.tendances.ton }, (<>
          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 6 }}>Tous chantiers confondus.</div>
          {calcul.tendances.phrase && <div style={{ fontSize: 13, marginBottom: 8 }}>{calcul.tendances.phrase}</div>}
          {calcul.tendances.lignes.length === 0 ? <div style={vide}>Pas assez de données.</div> : isMobile ? (
            <div data-bilan-tendances-cartes>
              {calcul.tendances.lignes.map(l => (
                <div key={l.id} style={ligneListe}>
                  <strong>{l.label}</strong>
                  <div style={{ fontSize: 12.5, color: T.textSub }}>
                    {l.nbChantiers} chantier{l.nbChantiers > 1 ? "s" : ""} · dérive moyenne ×{String(l.derive).replace(".", ",")} · écart {fmtH(l.ecartHeures)} · <span style={{ color: couleurSigne(-l.ecartEuros, T) }}>{fmtEurSigne(l.ecartEuros)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead><tr style={{ color: T.textMuted, fontSize: 11, textAlign: "right", textTransform: "uppercase", letterSpacing: 0.3 }}>
                  <th style={{ ...th, textAlign: "left" }}>Type de lot</th><th style={th}>Chantiers</th><th style={th}>Dérive moyenne</th><th style={th}>Écart (h)</th><th style={th}>Écart (€)</th>
                </tr></thead>
                <tbody>{calcul.tendances.lignes.map(l => (
                  <tr key={l.id} style={{ borderTop: `1px solid ${T.border}`, textAlign: "right" }}>
                    <td style={{ textAlign: "left", padding: "7px 6px" }}>{l.label}</td><td style={{ padding: "7px 6px" }}>{l.nbChantiers}</td><td style={{ padding: "7px 6px" }}>×{String(l.derive).replace(".", ",")}</td>
                    <td style={{ padding: "7px 6px" }}>{fmtH(l.ecartHeures)}</td><td style={{ padding: "7px 6px", color: couleurSigne(-l.ecartEuros, T) }}>{fmtEurSigne(l.ecartEuros)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
          {calcul.tendances.reprisExclus.length > 0 && <div style={{ fontSize: isMobile ? 12 : 11, color: T.textMuted, marginTop: 6 }}>Chantiers repris exclus : {calcul.tendances.reprisExclus.join(", ")}</div>}
        </>))}

        {section("semaine", { title: "La semaine qui vient", icon: CalendarDays, accent: "#8b5cf6", summary: resumes.semaine.texte, ton: resumes.semaine.ton }, (<>
          {semaineQuiVient.fenetre && <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 6 }}>Du {fmtJourV3(semaineQuiVient.fenetre.debut)} au {fmtJourV3(semaineQuiVient.fenetre.fin)}.</div>}
          {semaineQuiVient.indisponible ? <div style={vide}>{semaineQuiVient.indisponible}</div>
            : semaineQuiVient.lignes.map((l, i) => <div key={i} style={ligneListe}><strong>{l.titre}</strong> : {l.detail}</div>)}
        </>))}

        {section("rectifications", { title: "Rectifications des bilans déjà exportés", icon: History, accent: "#8a8f98", summary: resumes.rectifications.texte, ton: resumes.rectifications.ton }, (<>
          {donnees.archiveErreur ? <div style={{ fontSize: 13, color: SEMANTIC.danger.color }}>{donnees.archiveErreur}</div>
            : calcul.rectifications.length === 0 ? <div style={vide}>Aucune rectification.</div>
              : calcul.rectifications.map((r, i) => (
                <div key={i} style={ligneListe}><strong>{r.nom}</strong> — {r.periode} : {fmtEurSigne(r.montant)} ({r.cause})</div>
              ))}
          <div style={sousTitre}>Prévu / réalisé</div>
          {!calcul.prevuRealise.disponible ? <div style={vide}>{calcul.prevuRealise.raison}</div>
            : calcul.prevuRealise.lignes.map(l => (
              <div key={l.chantierId} style={ligneListe}><strong>{l.nom}</strong> : prévu {fmtH(l.heuresPrevues)} · réalisé {fmtH(l.heuresRealisees)}</div>
            ))}
          <div style={sousTitre}>Fin prévisionnelle</div>
          {!finsPrevues || !finsPrevues.disponible ? <div style={vide}>{finsPrevues?.raison || "fin prévisionnelle : calcul en cours"}</div>
            : finsPrevues.lignes.map(l => (
              <div key={l.chantierId} style={ligneListe}><strong>{l.nom}</strong> : {l.texteFin} · {l.texteGlissement}</div>
            ))}
        </>))}

        {finis.length > 0 && (() => {
          const idxC = indexerRelevesV3(donnees.releves);
          return section("clotures", { title: "Bilans de clôture", icon: CheckCircle2, accent: SEMANTIC.success.color,
            summary: `${finis.length} chantier${finis.length > 1 ? "s" : ""} à 100 %`, ton: TONS_RESUME.NEUTRE }, finis.map(x => (
            <div key={x.chantierId} style={ligneListe}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong>{x.nom}</strong>
                {x.repris ? <span style={{ fontSize: 12, color: T.textMuted }}>chantier repris : pas de bilan de clôture</span>
                  : <button type="button" style={btn(clotureOuverte === x.chantierId)} onClick={() => setClotureOuverte(o => (o === x.chantierId ? null : x.chantierId))}>
                    {clotureOuverte === x.chantierId ? "Masquer" : "Voir le bilan de clôture"}</button>}
              </div>
              {clotureOuverte === x.chantierId && <PanneauCloture chantierId={x.chantierId} releveFin={releveAuPlusTardV3(idxC.get(x.chantierId), donnees.bornes.dateFin)} T={T} isMobile={isMobile}/>}
            </div>
          )));
        })()}
      </>)}
      <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
    </div>
  );
}
