import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { supabase } from "../supabase";
import { envoyerEmailApi } from "../emailApi";
import { fetchPointages } from "../pointages";
import { chargerTousLesMateriaux } from "./chargerMateriaux";
import { chargerAchatsTermines, achatsTerminesParChantier } from "./achatsLotsTermines";
import {
  computeChantierFinance, avancementChantier as cfAvancementChantier,
  couleurMarge, eur, METHODE_CALCUL, SEUIL_RATIO_DERIVE, fmtH as cfFmtH,
  margeReelleSemaine, dateImputationLigne, productionPeriode,
  eurMarge,
} from "../chantierFinance";
import { lireToutParTranches } from "./lectureParTranches";
import { chargerSourcePctFacture, pctFacturePourFinance } from "./pctFactureChantierLecture";
import { KpiCard, KpiDetailModal, cfgFromDonnee, LotsTableau } from "./chantierFinanceUI";
import { correctionRatiosPeriode } from "./reportRatiosBibliotheque.js";
import { getCurrentWeek, getWeekId, getBranchAccent, FONT, RADIUS, LOGO_RENO_H } from "../constants";
import { Icon, InputNombre } from "../ui";
import { profilSemaine, mondayOfWeek } from "../rythmeSemaine";
import { chargerAbsencesOuvriers, cibleOuvrierPourDate } from "./absencesOuvriers";
import { simulerPlanningGlobalV1 } from "./planningEngineDataV1.js";
import { bilanSemaineProchaineV1, fenetreSemaineProchaineV1, lundiSemaineISOv1, ajouterJoursV1 } from "./bilanSemaineProchaineV1.mjs";
import { libelleFinPrevisionnelleV1 } from "./planningFinPrevisionnelleV1.mjs";
import { semaineISOv1 } from "./planningEngineDataHelpersV1.js";
import { libellePointAttentionV1, libelleMotifsV1, etatPointsAttentionV1, ETAT_RELEVE_ABSENT, ETAT_DERIVES } from "./pointsAttentionV1.js";
import { suiviPointsAttentionV1, libelleSuiviV1, libelleDerivesArreteesV1 } from "./suiviPointsAttentionV1.js";
import { preparerSemainesRelevesJournaliersV2, dimancheSemaineISOV2 } from "./pointsAttentionDonneesV1.js";
import { chargerRelevesRetenusV2 } from "./chargerRelevesAlertes";
import { alertesMargesV2 } from "./alertesMargesV2.js";
import { bilanSemaineEmailV1 } from "./bilanSemaineEmailV1.js";
// Explication d'une ligne de compte rendu : la remarque, ou le motif du formulaire bêta + précision.
import { explicationLigne } from "./motifsCompteRendu";
import { chargerReglagesMarges, useReglagesMarges } from "./reglagesMarges";
import { retirerLignesHorsEspace } from "../energieChantiers.js";
import {
  ChartBar, ArrowRight, Check, Clock, FileDown, MessageSquare, RefreshCw, X,
  ChevronLeft, ChevronRight, ChevronDown, Banknote, HardHat, Receipt, Percent,
  TrendingUp, TrendingDown, Target, AlertTriangle, Trash2,
  CalendarRange, Users, Play, ShieldCheck, CircleAlert,
} from "lucide-react";

// « correction des ratios −3 pts, hors progression » : le saut d'avancement dû
// au report d'une correction de la bibliothèque, exclu de la progression.
const texteCorrectionRatios = (pts) =>
  `correction des ratios ${pts > 0 ? "+" : "−"}${Math.abs(pts)} pt${Math.abs(pts) > 1 ? "s" : ""}, hors progression`;

// Date ISO → "lun. 28/09". Le jour de la semaine compte autant que le quantième
// quand on lit une proposition de planning.
const JOURS_COURTS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const fmtJourCourt = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "—";
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? String(iso) : `${JOURS_COURTS[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const fmtDateCourte = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "—";
  const [y, m, j] = String(iso).split("-");
  return `${j}/${m}/${y}`;
};
const fmtHeuresSem = (v) => `${Math.round((Number(v || 0) + Number.EPSILON) * 10) / 10} h`;
// "2026-W32" → "S32" : la hiérarchie parle en numéros de semaine.
const fmtSemaineCourte = (weekId) => {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(String(weekId || ""));
  return m ? `S${m[2]}` : String(weekId || "—");
};

// Un chantier est « en cours » par son ACTIVITÉ, pas par un statut : au moins
// un pointage dans les JOURS_ACTIVITE derniers jours OU avancement strictement
// entre 1 % et 99 %. (Même règle que le cron de snapshot hebdo.)
const JOURS_ACTIVITE = 21;
// Seuils des points d'attention automatiques (étape 5) — constantes nommées.
const SEUIL_STAGNATION_PTS = 3;   // delta d'avancement hebdo en dessous duquel un chantier « stagne »
const JOURS_DEMARRAGE_LOT = 15;   // lot démarrant sous N jours sans commande passée → alerte
// Points d'attention « consommation sans avancement » : on n'en affiche que les
// N plus coûteux, écran et PDF. Au-delà, le document devient illisible et la
// hiérarchie ne voit plus l'essentiel.
const MAX_POINTS_ATTENTION_AFFICHES = 5;
// Semaines de snapshots chargées : 3 suffisent à détecter et à étiqueter, les
// suivantes servent à chiffrer le cumul perdu par une dérive qui dure (cas réel
// observé : 3 semaines consécutives, près de 9 000 €).
const SEMAINES_HISTORIQUE_ATTENTION = 8;

// ─── PAGE BILAN SEMAINE ───────────────────────────────────────────────────────
// Bilan hebdomadaire multi-chantiers, sorti de la modale d'Équipe (étape 3 du
// plan Bilan semaine) : MIGRATION À L'IDENTIQUE — même contenu, même HTML,
// même PDF, mêmes calculs. La page charge elle-même ses données pour la
// semaine sélectionnée (rapports, planning_cells, pointages, bilans_hebdo,
// chantier_releves_journaliers).

// ─── HEURES PAR JOUR ─────────────────────────────────────────────────────────
// Barème de REPLI du bilan : utilisé uniquement quand la semaine n'a aucun
// pointage (rapports non validés, ou semaines antérieures au registre). Dès
// qu'il existe des pointages, le bilan lit les heures validées directement.
// Le barème dépend de la parité de la semaine ISO (rythme 4j/5j depuis le
// 24/08/2026 — src/rythmeSemaine.js) : il est calculé par semaine dans le
// composant (profilSemaine), plus de constante globale.

// Priorité des statuts de tâche pour le bilan : la version "la plus avancée"
// l'emporte si la même tâche est déclarée plusieurs fois dans la semaine.
const STATUT_PRIORITE_BILAN = { "faite": 3, "en_cours": 2, "non_faite": 1 };
const normTexteBilan = (s) => (s || "").toString().toLowerCase().replace(/\s+/g, " ").trim();

// Une même tâche peut être déclarée plusieurs fois (plusieurs ouvriers, ou un
// même ouvrier sur plusieurs jours), parfois avec des statuts différents — par
// ex. "non faite" mardi puis "faite" jeudi. Pour le bilan, on ne garde qu'une
// seule version par texte de tâche : celle au statut le plus avancé
// (faite > en_cours > non_faite). Évite qu'une tâche apparaisse à la fois dans
// "Réalisé" et "Non faites".
const filtrerStatutDominant = (taches) => {
  const meilleur = {};
  taches.forEach(t => {
    const key = normTexteBilan(t.planifie || t.text || "");
    if (!key) return;
    const p = STATUT_PRIORITE_BILAN[t.statut] || 0;
    if (meilleur[key] == null || p > meilleur[key]) meilleur[key] = p;
  });
  return taches.filter(t => {
    const key = normTexteBilan(t.planifie || t.text || "");
    if (!key) return true;
    return (STATUT_PRIORITE_BILAN[t.statut] || 0) === meilleur[key];
  });
};

// Fusionne les doublons restants (même texte de tâche, même statut, mais
// déclarés par plusieurs ouvriers ou sur plusieurs jours). Concatène les
// ouvriers et les remarques en évitant les répétitions.
const fusionnerTachesBilan = (taches) => {
  const groupes = {};
  const sansTexte = [];
  taches.forEach(t => {
    const key = normTexteBilan(t.planifie || t.text || "");
    if (!key) { sansTexte.push(t); return; }
    if (!groupes[key]) groupes[key] = { ...t, _ouvriers: new Set(), _remarques: new Set() };
    if (t.ouvrier) groupes[key]._ouvriers.add(t.ouvrier);
    const explication = explicationLigne(t);
    if (explication) groupes[key]._remarques.add(explication);
  });
  return [
    ...Object.values(groupes).map(g => ({
      ...g,
      ouvrier:  [...g._ouvriers].join(", "),
      remarque: [...g._remarques].join(" · "),
    })),
    ...sansTexte,
  ];
};

// ─── CONTENU DU BILAN ─────────────────────────────────────────────────────────
function BilanSemaineContent({ rapports, chantiers, weekId, onPrevWeek, onNextWeek, T, chantiersHorsEspace = null }) {
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [draftStatus, setDraftStatus]     = useState(null);
  // cells (planning_cells) de la semaine BILAN, chargées ici pour la semaine
  // sélectionnée (le filtre de semaine s'applique à TOUTES les sources).
  const [cells, setCells] = useState({});
  const [cellsLoading, setCellsLoading] = useState(false);
  // Phasages lus UNE fois pour la page (≈ 2,5 Mo) : la progression de la
  // semaine et les finances en partagent la même réponse (06/11/2026).
  const phasagesLecture = useRef(null);
  // Promise.resolve : une requête Supabase relance l'appel à CHAQUE .then ;
  // la promesse, elle, ne l'exécute qu'une fois.
  const lirePhasages = () => (phasagesLecture.current ||= Promise.resolve(supabase.from("phasages").select("*")));
  useEffect(() => {
    if (!weekId) return;
    let cancelled = false;
    setCellsLoading(true);
    supabase.from("planning_cells").select("*").eq("week_id", weekId)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) { console.warn("Bilan : load cells", error.message); setCellsLoading(false); return; }
        const m = {};
        (data || []).forEach(r => {
          m[`${r.chantier_id}_${r.jour}`] = {
            planifie: r.planifie || "", reel: r.reel || "",
            ouvriers: r.ouvriers || [], taches: r.taches || [],
          };
        });
        setCells(m);
        setCellsLoading(false);
      });
    return () => { cancelled = true; };
  }, [weekId]);

  // ── Pointages de la semaine (registre des heures validées) ──────────────────
  // Source prioritaire du bilan : les heures validées en fin de journée
  // (Validation → table pointages). null = chargement en cours ; [] = aucun
  // pointage → repli sur l'estimation planning × barème (semaines antérieures
  // au registre, ou rapports pas encore validés).
  const [pointages, setPointages] = useState(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const m = /^(\d{4})-W(\d{1,2})$/.exec(weekId || "");
      if (!m) { if (!cancelled) setPointages([]); return; }
      const year = parseInt(m[1], 10), week = parseInt(m[2], 10);
      const jan4 = new Date(year, 0, 4);
      const mon = new Date(jan4);
      mon.setDate(jan4.getDate() - ((jan4.getDay() || 7) - 1) + (week - 1) * 7);
      const dim = new Date(mon); dim.setDate(mon.getDate() + 6);
      const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const pts = await fetchPointages({ dateFrom: iso(mon), dateTo: iso(dim) });
      if (!cancelled) setPointages(pts || []);
    })();
    return () => { cancelled = true; };
  }, [weekId]);
  const hasPointages = (pointages || []).length > 0;

  // Barème d'heures/jour de LA semaine affichée : profil 4j ou 5j selon la
  // parité ISO (0 h le vendredi des semaines impaires), ancien barème 48 h
  // pour les semaines antérieures à la rentrée du 24/08/2026.
  const wmatch = /^(\d{4})-W(\d{1,2})$/.exec(weekId || "");
  const HEURES_PAR_JOUR = profilSemaine(
    wmatch ? parseInt(wmatch[1], 10) : 0,
    wmatch ? parseInt(wmatch[2], 10) : 0
  );

  // Absences des ouvriers (Réglages → Ressources) : l'estimation sans pointage
  // retire les heures d'absence, avec le même calcul que la cible du compte
  // rendu (absencesOuvriers → cibleJourneeOuvrier). null = chargement.
  const [absences, setAbsences] = useState(null);
  useEffect(() => {
    let cancelled = false;
    chargerAbsencesOuvriers()
      .then(d => { if (!cancelled) setAbsences(d); })
      .catch(() => { if (!cancelled) setAbsences({ ok: false, ressources: [], evenements: [], exceptions: {} }); });
    return () => { cancelled = true; };
  }, [weekId]);
  const dateDuJour = (jour) => {
    if (!wmatch) return "";
    const idx = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].indexOf(jour);
    const d = mondayOfWeek(parseInt(wmatch[1], 10), parseInt(wmatch[2], 10));
    d.setDate(d.getDate() + Math.max(0, idx));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  // Heures d'un ouvrier un jour donné : barème du jour moins ses absences.
  const heuresOuvrierJour = (ouvrier, jour) => {
    const dISO = absences ? dateDuJour(jour) : "";
    return dISO ? cibleOuvrierPourDate(absences, ouvrier, dISO).cible : HEURES_PAR_JOUR[jour];
  };

  // ── Détection ouvriers sur plusieurs chantiers un même jour ─────────────────
  const conflits = (() => {
    const result = [];
    const JOURS = Object.keys(HEURES_PAR_JOUR);
    JOURS.forEach(jour => {
      const parOuvrier = {};
      Object.entries(cells).forEach(([key, cell]) => {
        const parts = key.split("_");
        if (parts[parts.length-1] !== jour) return;
        const cid = parts.slice(0,-1).join("_");
        (cell.ouvriers||[]).forEach(o => {
          if (!parOuvrier[o]) parOuvrier[o] = [];
          parOuvrier[o].push(cid);
        });
      });
      Object.entries(parOuvrier).forEach(([ouvrier, chantierIds]) => {
        if (chantierIds.length < 2) return;
        const heuresJour = heuresOuvrierJour(ouvrier, jour);
        const heuresInit = {};
        chantierIds.forEach(cid => { heuresInit[cid] = parseFloat((heuresJour / chantierIds.length).toFixed(1)); });
        result.push({ jour, ouvrier, chantierIds, heures: heuresInit, heuresJour });
      });
    });
    return result;
  })();

  // L'étape n'est décidée qu'une fois les pointages chargés : s'il y en a, la
  // saisie manuelle des conflits est inutile (les heures validées font foi).
  const [etape, setEtape] = useState(null);
  useEffect(() => {
    if (pointages === null) return;
    setEtape(prev => prev ?? ((pointages.length === 0 && conflits.length > 0) ? "saisie" : "bilan"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointages]);
  const [heuresSaisies, setHeuresSaisies] = useState(() => {
    const init = {};
    conflits.forEach(c => {
      if (!init[c.jour]) init[c.jour] = {};
      init[c.jour][c.ouvrier] = { ...c.heures };
    });
    return init;
  });

  const setH = (jour, ouvrier, chantierId, val) => {
    setHeuresSaisies(prev => ({
      ...prev,
      [jour]: { ...prev[jour], [ouvrier]: { ...prev[jour]?.[ouvrier], [chantierId]: val } }
    }));
  };

  // Lecture d'une valeur saisie avec fallback sur la valeur par défaut du
  // conflit (split moitié-moitié). Évite que les calculs de totaux soient à
  // zéro quand l'utilisateur n'a pas encore édité un input — l'input affiche
  // la valeur par défaut, le total doit la prendre en compte aussi.
  const getSaisi = (jour, ouvrier, cid) => {
    const v = heuresSaisies[jour]?.[ouvrier]?.[cid];
    if (v !== undefined && v !== "" && v !== null) return parseFloat(v) || 0;
    const conflit = conflits.find(c => c.jour === jour && c.ouvrier === ouvrier);
    return parseFloat(conflit?.heures[cid]) || 0;
  };

  // ── Calcul heures réelles par chantier ───────────────────────────────────────
  const calcHeuresParChantier = () => {
    const res = {};
    const JOURS = Object.keys(HEURES_PAR_JOUR);
    JOURS.forEach(jour => {
      const heuresJour = HEURES_PAR_JOUR[jour];
      const conflitsJour = conflits.filter(c => c.jour === jour);
      const ouvrierEnConflit = new Set(conflitsJour.map(c => c.ouvrier));
      Object.entries(cells).forEach(([key, cell]) => {
        const parts = key.split("_");
        if (parts[parts.length-1] !== jour) return;
        const cid = parts.slice(0,-1).join("_");
        (cell.ouvriers||[]).forEach(o => {
          if (!res[cid]) res[cid] = 0;
          if (ouvrierEnConflit.has(o)) {
            res[cid] += getSaisi(jour, o, cid);
          } else {
            res[cid] += heuresOuvrierJour(o, jour);
          }
        });
      });
    });
    return res;
  };

  // Heures par chantier : somme des pointages validés si la semaine en a,
  // sinon estimation planning × barème (ancien calcul).
  const heuresPointagesParChantier = {};
  (pointages || []).forEach(p => {
    const cid = p.chantier_id || "__divers__";
    heuresPointagesParChantier[cid] = (heuresPointagesParChantier[cid] || 0) + (parseFloat(p.heures) || 0);
  });
  const heuresParChantier = etape === "bilan"
    ? (hasPointages ? heuresPointagesParChantier : calcHeuresParChantier())
    : {};
  const totalHeures = Object.values(heuresParChantier).reduce((a, b) => a + b, 0);

  // ── Présences par chantier ({jour, ouvriers}) ────────────────────────────────
  // Avec pointages : qui a réellement déclaré des heures sur le chantier ce
  // jour-là. Sans pointages : qui était planifié (cells), comme avant.
  const JOURS_SEMAINE_FULL = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
  const presencesDuChantier = (cId) => {
    const parJour = {};
    if (hasPointages) {
      pointages.forEach(p => {
        if (p.chantier_id !== cId || !p.ouvrier) return;
        if ((parseFloat(p.heures) || 0) <= 0) return;
        const d = new Date((p.date || "") + "T12:00:00");
        const jour = isNaN(d.getTime()) ? null : JOURS_SEMAINE_FULL[d.getDay()];
        if (!jour) return;
        (parJour[jour] = parJour[jour] || new Set()).add(p.ouvrier);
      });
    } else {
      Object.keys(HEURES_PAR_JOUR).forEach(jour => {
        const cell = cells[`${cId}_${jour}`];
        (cell?.ouvriers || []).forEach(o => (parJour[jour] = parJour[jour] || new Set()).add(o));
      });
    }
    const ordre = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
    return ordre.filter(j => parJour[j]?.size).map(j => ({ jour: j, ouvriers: [...parJour[j]] }));
  };

  // ── Regroupement rapports par chantier ───────────────────────────────────────
  const parChantier = {};
  rapports.forEach(r => {
    const key = r.chantier_id || "__divers__";
    if (!parChantier[key]) parChantier[key] = { rapports: [], nom: r.chantier_nom || "Divers" };
    parChantier[key].rapports.push(r);
  });

  // Comptage des tâches "faites" en cohérence avec le PDF : on déduplique par
  // chantier (statut dominant + fusion des doublons), sinon le KPI gonflerait
  // chaque fois qu'une tâche est déclarée par plusieurs ouvriers ou plusieurs
  // jours.
  const totalFaites = Object.values(parChantier).reduce((acc, grp) => {
    const tachesRaw = grp.rapports.flatMap(r => (r.taches||[]).map(t => ({...t, ouvrier: r.ouvrier})));
    const taches = filtrerStatutDominant(tachesRaw);
    return acc + fusionnerTachesBilan(taches.filter(t => t.statut === "faite")).length;
  }, 0);

  // ── Progression hebdomadaire par chantier ───────────────────────────────────
  // Pour chaque chantier ayant un plan, on récupère le dernier relevé
  // d'avancement antérieur à lundi (= "avant cette semaine") et l'avancement
  // de FIN de semaine : le relevé pris dans la semaine si elle est terminée,
  // l'avancement actuel du phasage si elle est en cours. Le delta donne la
  // progression gagnée durant la semaine ; les dates des deux relevés bornent
  // la période de la marge réelle (mêmes jours pour production et coûts).
  // Calculée pour TOUS les chantiers : un chantier qui a coûté sans rapport
  // entre au bilan (décision du 13/10/2026) — les totaux, eux, ne portent que
  // sur les chantiers du bilan (chantiersBilan).
  const [progressions, setProgressions] = useState({});
  const chantierIdsKey = JSON.stringify(Object.keys(parChantier));
  useEffect(() => {
    if (etape !== "bilan") return;
    let cancelled = false;
    (async () => {
      // Lundi 00:00 de la semaine DU BILAN (pas de la semaine courante — le
      // filtre de semaine s'applique à toutes les sources). Même convention
      // que le chargement des pointages ci-dessus.
      const m = /^(\d{4})-W(\d{1,2})$/.exec(weekId || "");
      const today = new Date(); today.setHours(0,0,0,0);
      let lundi;
      if (m) {
        const year = parseInt(m[1], 10), week = parseInt(m[2], 10);
        const jan4 = new Date(year, 0, 4);
        lundi = new Date(jan4);
        lundi.setDate(jan4.getDate() - ((jan4.getDay() || 7) - 1) + (week - 1) * 7);
      } else {
        const dow = today.getDay();
        const diff = dow === 0 ? -6 : 1 - dow;
        lundi = new Date(today); lundi.setDate(today.getDate() + diff);
      }
      const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const lundiIso = isoDe(lundi);
      const dimanche = new Date(lundi); dimanche.setDate(lundi.getDate() + 6);
      const dimancheIso = isoDe(dimanche);
      // Semaine terminée : sa fin se lit dans le relevé de la semaine, pas dans
      // l'avancement d'aujourd'hui (qui mélangerait les semaines suivantes).
      const semaineTerminee = isoDe(today) > dimancheIso;

      const [phasagesQ, snapshotsQ, journalQ] = await Promise.all([
        // plan_travaux contient meta.prix_vendu (montant du devis).
        // Sert au calcul "delta % → delta €" affiché à côté de la progression.
        lirePhasages().then(q => ({ ...q, data: (q.data || []).filter(ph => ph.chantier_id != null) })),
        // Relevés JOURNALIERS (option A de Loris, 24/10/2026 : l'historique
        // d'avancement du vendredi n'est plus écrit). Le plus récent d'abord ;
        // un jour à l'avancement inconnu (avant le journal) est ignoré.
        lireToutParTranches((a, b) => supabase.from("chantier_releves_journaliers")
          .select("chantier_id, avancement, date_snapshot:date_releve")
          .lte("date_releve", dimancheIso)
          .not("avancement", "is", null)
          .order("date_releve", { ascending: false }).order("chantier_id")
          .range(a, b)),
        // Journal d'avancement daté (étape 1C) : la production de la semaine
        // en vient (prix × avancement gagné, à la date de réalisation).
        lireToutParTranches((a, b) => supabase.from("avancement_journal")
          .select("chantier_id, tache_id, avancement_avant, avancement_apres, date_realisation, created_at")
          .order("id").range(a, b)),
      ]);
      if (cancelled) return;
      // Journal illisible (table absente…) : null → ancienne méthode (points ×
      // vendu), jamais une production à 0 faute de données.
      const journalBy = journalQ.error ? null : {};
      if (journalBy) (journalQ.data || []).forEach(l => { (journalBy[l.chantier_id] ||= []).push(l); });
      const ouvragesByCh = {};
      (phasagesQ.data || []).forEach(ph => { ouvragesByCh[ph.chantier_id] = Array.isArray(ph.ouvrages) ? ph.ouvrages : []; });

      // Relevé le plus récent par chantier avant lundi, et dans la semaine.
      const snapshotByCh = {};
      const snapshotFinByCh = {};
      (snapshotsQ.data || []).forEach(s => {
        if (s.date_snapshot >= lundiIso) {
          if (!snapshotFinByCh[s.chantier_id]) snapshotFinByCh[s.chantier_id] = s;
        } else if (!snapshotByCh[s.chantier_id]) snapshotByCh[s.chantier_id] = s;
      });

      // Avancement actuel + prix vendu par chantier (mêmes formules que
      // phasageToChantier pour rester cohérent).
      const actuelByCh   = {};
      const prixVenduByCh = {};
      const planByCh     = {};
      (phasagesQ.data || []).forEach(ph => {
        const plan = ph.plan_travaux || {};
        planByCh[ph.chantier_id] = plan;
        const ouvrages = Array.isArray(ph.ouvrages) ? ph.ouvrages : [];
        // Prix vendu : montant du devis (meta.prix_vendu) sinon somme des prix
        // HT des ouvrages — sans ce repli, un chantier chiffré uniquement par
        // ses ouvrages n'aurait jamais de delta € et sortirait du total généré.
        prixVenduByCh[ph.chantier_id] = parseFloat(plan.meta?.prix_vendu)
          || ouvrages.reduce((s, o) => s + (parseFloat(o.prix_ht) || 0), 0)
          || 0;
        // V2 : avancement du module chantierFinance (formule Phasage V2 — la
        // source de vérité, y compris l'arrondi par ouvrage avant pondération).
        if (ouvrages.length > 0) {
          actuelByCh[ph.chantier_id] = cfAvancementChantier(ouvrages);
          return;
        }
        // Repli V1 : plan_travaux
        const allTaches = [];
        for (const k of Object.keys(plan)) {
          if (k === "meta" || k.includes("__")) continue;
          if (Array.isArray(plan[k])) allTaches.push(...plan[k]);
        }
        if (allTaches.length === 0) { actuelByCh[ph.chantier_id] = 0; return; }
        const totalHV = allTaches.reduce((s, t) => s + (parseFloat(t.heures_vendues) || 0), 0);
        const av = totalHV > 0
          ? Math.round(allTaches.reduce((s, t) => s + ((parseFloat(t.avancement) || 0) * (parseFloat(t.heures_vendues) || 0)), 0) / totalHV)
          : Math.round(allTaches.reduce((s, t) => s + (parseFloat(t.avancement) || 0), 0) / allTaches.length);
        actuelByCh[ph.chantier_id] = av;
      });

      const map = {};
      Object.keys(actuelByCh).forEach(cid => {
        const snap = snapshotByCh[cid];
        // Pas de snapshot antérieur au lundi : le cron hebdo snapshote TOUS
        // les chantiers ayant un plan chaque vendredi — un chantier sans
        // historique est donc né (ou a reçu son plan) cette semaine. Son
        // avancement de départ est 0 : toute sa progression compte dans le
        // généré de la semaine au lieu d'être exclue du total.
        const nouveau    = snap == null;
        const avant      = nouveau ? 0 : (snap.avancement ?? 0);
        // Semaine terminée sans relevé dans la semaine : la fin est inconnue
        // (« Avancement non calculé »), jamais remplacée par l'avancement du jour.
        const snapFin    = snapshotFinByCh[cid] || null;
        const maintenant = semaineTerminee ? (snapFin ? (snapFin.avancement ?? 0) : null) : actuelByCh[cid];
        // Correction de ratios de la bibliothèque reportée sur le chantier
        // pendant la période : ce n'est pas du travail fait, elle est sortie
        // de la progression (donc du généré € et de la marge) et affichée à part.
        const correction = correctionRatiosPeriode(planByCh[cid], {
          apres:  snap?.date_snapshot || null,
          jusqua: semaineTerminee ? (snapFin?.date_snapshot || dimancheIso) : null,
        });
        const delta = maintenant == null ? null : maintenant - avant - correction.points;
        const prixVendu = prixVenduByCh[cid] || 0;
        const dateFin = semaineTerminee ? (snapFin?.date_snapshot || dimancheIso) : null;
        // « Généré » = production de la période, MÊME fonction que la marge de
        // la semaine (productionPeriode) quand le journal est lisible.
        const journal = journalBy ? (journalBy[cid] || []) : null;
        const production = journal && (ouvragesByCh[cid] || []).length > 0
          ? productionPeriode({ ouvrages: ouvragesByCh[cid], journal, du: snap?.date_snapshot || null, au: dateFin })
          : null;
        map[cid] = {
          avant,
          maintenant,
          delta,
          correctionRatios: correction.points,
          deltaEuros: production
            ? (production.valeur != null ? Math.round(production.valeur) : null)
            : (delta != null && prixVendu > 0 ? Math.round(prixVendu * delta / 100) : null),
          production, journal: production ? journal : null,
          prixVendu,
          nouveau,
          dateAvant:  snap?.date_snapshot || null,
          // Fin de période : date du relevé de fin ; semaine terminée sans relevé
          // → le dimanche (les coûts restent ceux de la semaine, la marge est
          // « non calculable ») ; semaine en cours → null = jusqu'à aujourd'hui.
          dateFin,
          semaineTerminee,
        };
      });
      setProgressions(map);
    })();
    return () => { cancelled = true; };
  }, [etape, weekId]);

  // ── Finances par chantier (module chantierFinance — mêmes chiffres que
  // Phasage V2, au centime). Lecture À DATE : phasages + tous les pointages +
  // lignes de commande + réglages, indépendamment de la semaine affichée.
  const [finData, setFinData] = useState(null); // { finByCh, actifs:Set, demarrages, entreesByCh }
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [phQ, cfgTaux, cfgTauxMO, cfgLots, sourcePct, matQ, cfgFG] = await Promise.all([
          lirePhasages(),
          supabase.from("planning_config").select("value").eq("key", "taux_horaires").maybeSingle(),
          supabase.from("planning_config").select("value").eq("key", "taux_mo_previsionnel").maybeSingle(),
          supabase.from("planning_config").select("value").eq("key", "lots_travaux").maybeSingle(),
          // % facturé : situations ProGBat par devis rattaché (tâche 6a).
          chargerSourcePctFacture().catch((e) => ({ prep: null, erreur: e?.message || String(e) })),
          chargerTousLesMateriaux("id, prix_unitaire"),
          supabase.from("planning_config").select("value").eq("key", "fg_taux_horaires").maybeSingle(),
        ]);
        const phasages = phQ.data || [];
        // Trois marges (étape 2) : seuils Admin + dérives historiques, communs à toute l'application.
        const { seuilsMarges, derivesHistoriques } = await chargerReglagesMarges();
        // Barème daté des frais généraux (Admin) ; absent = défaut du module.
        const tauxFG = cfgFG.data?.value ?? null;
        const tauxHoraires = cfgTaux.data?.value || {};
        const tauxMOPrev = parseFloat(cfgTauxMO.data?.value) || 0;
        const items = cfgLots.data?.value?.items;
        const lotsCfg = Array.isArray(items) && items.length > 0
          ? items.map((l, i) => ({ id: l.id || `lot_${i}`, label: l.label || `Lot ${i + 1}`, couleur: l.couleur || l.color || "#888888" }))
          : [];
        // Bibliothèque des matériaux → reste à commander (projection).
        // Lecture échouée ⇒ null : « reste à commander indisponible », jamais
        // un reste calculé sur une bibliothèque vide.
        let materiauxById = null;
        if (!matQ.error) {
          materiauxById = {};
          (matQ.data || []).forEach(mt => { materiauxById[String(mt.id)] = mt; });
        }
        // % facturé par IDENTIFIANT de chantier, au jour du Bilan (tâche 6a) :
        // même service que le relevé journalier (pctFactureChantier.mjs). L'ancien
        // bloc etats_financiers (par nom, arrêté au 31/05/26) n'est plus lu ici.
        // Pointages + lignes de commande : PAGINÉS (la limite Supabase de
        // 1 000 lignes par requête tronquerait les chantiers volumineux).
        // Tranches lues en parallèle et triées par id (sans tri, deux tranches
        // peuvent se recouvrir ou sauter des lignes).
        const fetchTout = async (table, select) => {
          const { data, error } = await lireToutParTranches((a, b) =>
            supabase.from(table).select(select).order("id").range(a, b));
          if (error) console.warn(`Bilan finances: ${table}`, error.message);
          return data;
        };
        const [pts, cls, achatsQ] = await Promise.all([
          fetchTout("pointages", "*"),
          // created_at + date_doc : date d'imputation des achats dans la marge
          // réelle de la semaine (dateImputationLigne du module).
          fetchTout("commande_lignes", "id, libelle, reference, quantite, unite, prix_unitaire, prix_total, materiau_id, lot_id, nature, ouvrage_id, chantier_id, created_at, commande:commandes(fournisseur_nom, date_doc, doc_type)"),
          // Lots « achats terminés » : reste à commander à 0 (marge à terminaison).
          chargerAchatsTermines(),
        ]);
        const achatsParCh = achatsTerminesParChantier(achatsQ.data);
        if (cancelled) return;
        const ptsBy = {}, clsBy = {};
        pts.forEach(p => { (ptsBy[p.chantier_id] ||= []).push(p); });
        cls.forEach(l => { (clsBy[l.chantier_id] ||= []).push(l); });

        const seuilActif = (() => {
          const d = new Date(); d.setDate(d.getDate() - JOURS_ACTIVITE);
          return d.toISOString().slice(0, 10);
        })();
        const aujourdhui = new Date().toISOString().slice(0, 10);
        const horizon = (() => {
          const d = new Date(); d.setDate(d.getDate() + JOURS_DEMARRAGE_LOT);
          return d.toISOString().slice(0, 10);
        })();
        const finByCh = {}, actifs = new Set(), demarrages = {};
        // Entrées du module par chantier, gardées pour la marge réelle de la
        // semaine (mêmes données que la marge à l'avancement, filtrées par date).
        const entreesByCh = {};
        phasages.forEach(ph => {
          if (!ph.chantier_id) return;
          // Base recalée (Briollay) : avancement du tableau d'avancement,
          // calculé sur les mêmes entrées (phasage, pointages, barème).
          const entreesPct = { phasage: ph, pointages: ptsBy[ph.chantier_id] || [], commandeLignes: clsBy[ph.chantier_id] || [],
            tauxHoraires, tauxMOPrev, lots: lotsCfg, tauxFG, materiauxById };
          const fin = computeChantierFinance({
            phasage: ph, pointages: ptsBy[ph.chantier_id] || [],
            commandeLignes: clsBy[ph.chantier_id] || [],
            tauxHoraires, tauxMOPrev, lots: lotsCfg, tauxFG,
            ...pctFacturePourFinance(sourcePct, ph.chantier_id, aujourdhui, entreesPct),
            materiauxById, aujourdhui,
            achatsTermines: achatsParCh[ph.chantier_id] || [],
            seuilsMarges, derivesHistoriques,
            // Chantier sous-traité (tâche 5) : marges contre le montant du contrat.
            chantier: chantiers.find(c => c.id === ph.chantier_id) || null,
          });
          finByCh[ph.chantier_id] = fin;
          entreesByCh[ph.chantier_id] = {
            phasage: ph, pointages: ptsBy[ph.chantier_id] || [],
            commandeLignes: clsBy[ph.chantier_id] || [],
            tauxHoraires, tauxMOPrev, lots: lotsCfg, tauxFG,
          };
          const av = fin.brut.avancementChantier;
          const recent = (fin.fraicheur.dernierPointage || "") >= seuilActif;
          if (recent || (av > 0 && av < 100)) actifs.add(ph.chantier_id);
          // Règle « démarrage sous N jours sans commande » : par lot, première
          // date prévue d'une tâche non terminée dans la fenêtre, croisée avec
          // les lignes de commande du chantier rattachées à ce lot.
          const lotsAvecCommande = new Set((clsBy[ph.chantier_id] || []).map(l => l.lot_id).filter(Boolean));
          const premiereDateParLot = {};
          (ph.ouvrages || []).forEach(o => {
            if (!o.lot_id) return;
            (o.taches || []).forEach(t => {
              if ((parseFloat(t.avancement) || 0) >= 100) return;
              const d = (t.date_prevue || "").slice(0, 10);
              if (!d || d < aujourdhui || d > horizon) return;
              if (!premiereDateParLot[o.lot_id] || d < premiereDateParLot[o.lot_id]) premiereDateParLot[o.lot_id] = d;
            });
          });
          const lst = Object.entries(premiereDateParLot)
            .filter(([lid]) => !lotsAvecCommande.has(lid))
            .map(([lid, d]) => ({ lotId: lid, label: lotsCfg.find(l => l.id === lid)?.label || lid, date: d }));
          if (lst.length) demarrages[ph.chantier_id] = lst;
        });
        setFinData({ finByCh, actifs, demarrages, entreesByCh });
      } catch (e) {
        console.warn("Bilan finances:", e?.message || e);
        if (!cancelled) setFinData({ finByCh: {}, actifs: new Set(), entreesByCh: {} });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // ── Accordéon + sélection PDF ──
  const [expandedCh, setExpandedCh] = useState({});
  const [selPdf, setSelPdf] = useState({});
  const [includeFinances, setIncludeFinances] = useState(true); // drapeau : bilan sans marges possible
  const [kpiModal, setKpiModal] = useState(null); // { donnee, chantierNom }
  const nbSelectionnes = Object.values(selPdf).filter(Boolean).length;
  const todayRefISO = new Date().toISOString().slice(0, 10);

  // ── Marge réelle de la semaine par chantier (décision du 13/10/2026) ──────
  // production de la semaine − main-d'œuvre − matériaux − frais généraux, sur
  // la période entre les deux relevés d'avancement. Tout le calcul est dans
  // le module (margeReelleSemaine) : la page passe la progression telle
  // quelle — même prix vendu, mêmes relevés que le « Généré ».
  const margesSemaine = useMemo(() => {
    if (!finData?.entreesByCh) return {};
    const out = {};
    Object.entries(progressions).forEach(([cId, p]) => {
      const entrees = finData.entreesByCh[cId];
      if (!entrees || !p) return;
      out[cId] = margeReelleSemaine({
        ...entrees,
        prixVendu: p.prixVendu,
        // Départ recalé de la correction de ratios : la production de la
        // semaine ne compte que le travail fait, pas le saut de recalcul.
        avancementDebut: p.avant + (p.correctionRatios || 0),
        avancementFin: p.maintenant,
        du: p.dateAvant,
        au: p.dateFin,
        // Journal daté : production exacte (sinon null → ancienne méthode).
        journal: p.journal,
      });
    });
    return out;
  }, [progressions, finData]);

  // Liste des chantiers du bilan : ceux qui ont des rapports cette semaine ∪
  // les chantiers ACTIFS (un chantier silencieux est une information, pas un
  // vide → badge « aucune activité cette semaine ») ∪ ceux qui ont avancé ou
  // coûté sur la période sans compte rendu (un achat, un pointage isolé).
  const chantiersBilan = useMemo(() => {
    const ids = new Set(Object.keys(parChantier));
    (finData ? [...finData.actifs] : []).forEach(id => ids.add(id));
    Object.entries(margesSemaine).forEach(([cId, m]) => {
      if (m.couts > 0.5 || (m.points != null && m.points !== 0)) ids.add(cId);
    });
    // Espace ouvert (Profero Énergie, tâche 3) : un chantier de l'autre
    // espace n'entre pas au bilan (ni dans ses totaux), même s'il a coûté.
    (chantiersHorsEspace || []).forEach(id => ids.delete(String(id)));
    return [...ids].sort((a, b) => {
      const na = parChantier[a]?.nom || chantiers.find(c => c.id === a)?.nom || a;
      const nb = parChantier[b]?.nom || chantiers.find(c => c.id === b)?.nom || b;
      return String(na).localeCompare(String(nb));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chantierIdsKey, finData, margesSemaine, chantiersHorsEspace]);

  // Présentation (icône + couleur) des indicateurs pour la modale de
  // ventilation — le contenu vient des Donnee du module.
  const KPI_PRES = {
    venduHT: { icon: Banknote, color: "#f5c400" },
    heuresReelles: { icon: Clock, color: "#5b9cf6" },
    moPrev: { icon: Target, color: "#818cf8" },
    matPrev: { icon: Receipt, color: "#fb923c" },
    moReel: { icon: HardHat, color: "#60a5fa" },
    matReel: { icon: Receipt, color: "#f97316" },
    fg: { icon: Percent, color: "#a78bfa" },
    budgetRestant: { icon: Banknote, color: "#9ca3af" },
    margeAvancement: { icon: TrendingUp, color: "#22c55e" },
    materiauxEnAvance: { icon: Receipt, color: "#fb923c" },
    margeProbable: { icon: TrendingDown, color: "#8b5cf6" },
    margeSemaine: { icon: TrendingUp, color: "#22c55e" },
    margeCumulee: { icon: TrendingUp, color: "#22c55e" },
    // Projections (étape 6) — teinte violette commune : « où on va »
    resteAFaire: { icon: Clock, color: "#8b5cf6" },
    margeATerminaison: { icon: TrendingDown, color: "#8b5cf6" },
    situationAFacturer: { icon: Receipt, color: "#8b5cf6" },
    resteACommander: { icon: Receipt, color: "#8b5cf6" },
  };
  const ouvrirVentilation = (donnee, chantierNom) => setKpiModal({ donnee, chantierNom });

  // ── Points d'attention automatiques (étape 5) ──────────────────────────────
  // Remonte ce qui cloche, tous chantiers confondus. Les règles financières
  // (marge sous seuil de prime, dérive de lot, données manquantes) viennent
  // DIRECTEMENT des warnings du module — on les consomme, on ne les
  // réimplémente pas. S'y ajoutent : stagnation d'avancement (snapshots),
  // compte rendu hebdo manquant, lot démarrant sans commande.
  const pointsAttention = useMemo(() => {
    if (!finData) return [];
    const pts = [];
    chantiersBilan.forEach(cId => {
      const nom = parChantier[cId]?.nom || chantiers.find(c => c.id === cId)?.nom || cId;
      const fin = finData.finByCh[cId];
      (fin?.warnings || []).forEach(w => pts.push({ cId, nom, code: w.code, finance: true, message: w.message }));
      const p = progressions[cId];
      // Stagnation : seulement pour un chantier qui a eu des rapports (un
      // chantier silencieux reçoit déjà « compte rendu manquant »).
      if (p && parChantier[cId] && p.delta != null && p.delta < SEUIL_STAGNATION_PTS) {
        pts.push({ cId, nom, code: "stagnation", finance: false,
          message: `Avancement stagnant : ${p.delta > 0 ? "+" : ""}${p.delta} pt${Math.abs(p.delta) > 1 ? "s" : ""} cette semaine (seuil ${SEUIL_STAGNATION_PTS}).` });
      }
      if (!parChantier[cId]) {
        pts.push({ cId, nom, code: "cr_manquant", finance: false, message: "Aucun compte rendu hebdo cette semaine." });
      }
      (finData.demarrages?.[cId] || []).forEach(dm => {
        pts.push({ cId, nom, code: "demarrage_sans_commande", finance: false,
          message: `Lot ${dm.label} : travaux prévus le ${dm.date.split("-").reverse().join("/")} sans aucune commande passée.` });
      });
    });
    return pts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finData, chantiersBilan, progressions, chantierIdsKey]);
  const deplierChantier = (cId) => {
    setExpandedCh(prev => ({ ...prev, [cId]: true }));
    setTimeout(() => document.getElementById(`bilan-ch-${cId}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  // Total € généré cette semaine : somme des delta € positifs des chantiers du
  // bilan. Les chantiers en régression (delta < 0) ne sont pas comptés ici (le
  // total représente la valeur AJOUTÉE durant la semaine, pas un solde).
  const totalGenereEuros = chantiersBilan.reduce((s, cId) => {
    const d = progressions[cId]?.deltaEuros;
    return s + (d > 0 ? d : 0);
  }, 0);

  // Marge réelle totale : TOUS les chantiers du bilan dont la marge est
  // calculable, y compris ceux qui ont coûté sans avancer (décision du
  // 13/10/2026). Les coûts d'un chantier dont la marge n'est pas calculable
  // (sans prix de vente, relevé absent) ne sont pas cachés : ils sont
  // totalisés à part et affichés sous le total.
  const totauxMargeSemaine = (ids) => {
    let total = 0, nb = 0, coutsNonComptes = 0, nbNonComptes = 0;
    ids.forEach(cId => {
      const m = margesSemaine[cId];
      if (!m) return;
      if (m.calculable) { total += m.marge; nb += 1; }
      else if (m.couts > 0.5) { coutsNonComptes += m.couts; nbNonComptes += 1; }
    });
    return { total: Math.round(total), has: nb > 0, coutsNonComptes: Math.round(coutsNonComptes), nbNonComptes };
  };
  const margeSemaineTotaux = totauxMargeSemaine(chantiersBilan);
  // Mention des coûts non comptés : même phrase à l'écran et dans le PDF.
  const libelleCoutsNonComptes = (t) => t.nbNonComptes > 0
    ? `hors ${t.coutsNonComptes.toLocaleString("fr-FR")} € de coûts sur ${t.nbNonComptes} chantier${t.nbNonComptes > 1 ? "s" : ""} sans marge calculable`
    : null;

  // ── Compléments de bilan saisis par le conducteur (Supabase bilans_hebdo) ────
  // Deux listes libres, par semaine et par chantier : les blocages/arbitrages
  // et le point "semaine suivante". Stockés dans une ligne par week_id.
  // En base, le champ JSON utilise "semaine_suivante" (snake) ; en state on
  // garde "semaineSuivante" (camel) — on mappe au chargement et à l'upsert.
  const [bilanExtras, setBilanExtras] = useState({ blocages: [], semaineSuivante: [] });

  useEffect(() => {
    if (!weekId) return;
    let cancelled = false;
    supabase.from("bilans_hebdo").select("data").eq("week_id", weekId).maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) { console.warn("Bilan extras : load", error.message); return; }
        const d = data?.data || {};
        setBilanExtras({
          blocages:        Array.isArray(d.blocages)         ? d.blocages         : [],
          semaineSuivante: Array.isArray(d.semaine_suivante) ? d.semaine_suivante : [],
        });
      });
    return () => { cancelled = true; };
  }, [weekId]);

  // Upsert débounçé (~800 ms). On persiste depuis updateExtras uniquement, pas
  // au chargement, pour ne pas réécrire la ligne inutilement à l'ouverture.
  const extrasSaveTimer = useRef(null);
  const persistExtras = useCallback((next) => {
    if (!weekId) return;
    if (extrasSaveTimer.current) clearTimeout(extrasSaveTimer.current);
    extrasSaveTimer.current = setTimeout(async () => {
      const { error } = await supabase.from("bilans_hebdo").upsert({
        week_id:    weekId,
        data:       { blocages: next.blocages, semaine_suivante: next.semaineSuivante },
        updated_at: new Date().toISOString(),
      }, { onConflict: "week_id" });
      if (error) console.warn("Bilan extras : save", error.message);
    }, 800);
  }, [weekId]);

  // Mutateur unique utilisé par l'UI de saisie (étapes 3-4) : met à jour le
  // state ET déclenche la sauvegarde débounçée.
  const updateExtras = useCallback((updater) => {
    setBilanExtras(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      persistExtras(next);
      return next;
    });
  }, [persistExtras]);

  // Un point d'attention déjà repris dans les blocages (même chantier, texte
  // commençant pareil) ne se propose plus — proposition uniquement, jamais
  // d'ajout automatique. (Déclaré ICI, après bilanExtras/updateExtras.)
  const pointsProposables = pointsAttention.filter(pt =>
    !(bilanExtras.blocages || []).some(b => b.chantier_id === pt.cId && normTexteBilan(b.texte).startsWith(normTexteBilan(pt.message).slice(0, 40)))
  );
  const ajouterPointAuxBlocages = (pt) => updateExtras(prev => ({
    ...prev,
    blocages: [...prev.blocages, {
      chantier_id: pt.cId,
      chantier_nom: pt.nom,
      texte: pt.message,
      statut: "info",
    }],
  }));

  // ── Suggestions de blocages : tâches "en cours" depuis 3 semaines ou plus ────
  // On croise l'historique des rapports sur une fenêtre de 5 semaines. Une tâche
  // encore "en cours" cette semaine ET marquée "en cours" sur au moins 3 semaines
  // distinctes est proposée (jamais ajoutée automatiquement) au conducteur.
  const [suggestions, setSuggestions] = useState([]);
  useEffect(() => {
    if (etape !== "bilan" || !weekId) return;
    const chantierIds = JSON.parse(chantierIdsKey).filter(k => k !== "__divers__");
    if (chantierIds.length === 0) { setSuggestions([]); return; }

    // Fenêtre glissante de 5 weekId (semaine du bilan + 4 précédentes).
    const prevWeekId = (wid) => {
      const m = /^(\d{4})-W(\d{2})$/.exec(wid || "");
      if (!m) return null;
      let y = +m[1], w = +m[2] - 1;
      if (w <= 0) { w += 52; y -= 1; }
      return getWeekId(y, w);
    };
    const windowIds = [weekId];
    let cur = weekId;
    for (let i = 0; i < 4; i++) { cur = prevWeekId(cur); if (!cur) break; windowIds.push(cur); }

    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.from("rapports")
        .select("semaine, chantier_id, taches")
        .in("semaine", windowIds).in("chantier_id", chantierIds);
      if (cancelled) return;
      if (error) { console.warn("Suggestions blocages : load", error.message); return; }

      // chantier -> semaine -> tâches cumulées
      const byCW = {};
      (data || []).forEach(r => {
        if (!r.chantier_id) return;
        (byCW[r.chantier_id] ||= {});
        (byCW[r.chantier_id][r.semaine] ||= []).push(...(r.taches || []));
      });

      const sugg = [];
      Object.entries(byCW).forEach(([cid, weeks]) => {
        const enCoursWeeks = {}, labelOf = {};
        Object.entries(weeks).forEach(([wk, taches]) => {
          // Statut dominant par semaine : une tâche déclarée "en cours" puis
          // "faite" la même semaine ne compte pas comme restée bloquée.
          filtrerStatutDominant(taches).filter(t => t.statut === "en_cours").forEach(t => {
            const key = normTexteBilan(t.planifie || t.text || "");
            if (!key) return;
            (enCoursWeeks[key] ||= new Set()).add(wk);
            labelOf[key] = t.planifie || t.text || "";
          });
        });
        Object.entries(enCoursWeeks).forEach(([key, wset]) => {
          if (wset.has(weekId) && wset.size >= 3) {
            sugg.push({ chantier_id: cid, chantier_nom: parChantier[cid]?.nom || "", texte: labelOf[key], normKey: key, semaines: wset.size });
          }
        });
      });
      setSuggestions(sugg);
    })();
    return () => { cancelled = true; };
  }, [etape, weekId, chantierIdsKey]);

  // ── Création brouillon Gmail ─────────────────────────────────────────────────
  const [generatingDoc, setGeneratingDoc] = useState(false);
  const [showNotes, setShowNotes]         = useState(false);
  const [notesLibres, setNotesLibres]     = useState("");

  const genererDocx = async () => {
    setGeneratingDoc(true);
    setDraftStatus(null);
    try {
      const hpc = hasPointages ? heuresPointagesParChantier : calcHeuresParChantier();
      const totalH = Object.values(hpc).reduce((a, b) => a + b, 0);

      // ── Dédoublonnage des tâches : si plusieurs ouvriers ont rendu la même
      //    tâche, on fusionne en une seule entrée avec la liste des ouvriers
      //    et les remarques concaténées (uniques).
      const normTexte = (s) => (s||"").toLowerCase().replace(/\s+/g," ").trim();
      const dedupe = (rawList) => {
        const map = {};
        rawList.forEach(t => {
          const key = normTexte(t.texte);
          if (!key) return;
          if (!map[key]) map[key] = { texte: t.texte, remarques: new Set(), ouvriers: new Set() };
          if (t.remarque && t.remarque.trim()) map[key].remarques.add(t.remarque.trim());
          if (t.ouvrier) map[key].ouvriers.add(t.ouvrier);
        });
        return Object.values(map).map(v => ({
          texte: v.texte,
          remarque: [...v.remarques].join(" · "),
          ouvrier: [...v.ouvriers].join(", "),
        }));
      };
      const dedupeRemarques = (rawList) => {
        const map = {};
        rawList.forEach(r => {
          const key = normTexte(r.texte);
          if (!key) return;
          if (!map[key]) map[key] = { texte: r.texte, ouvriers: new Set() };
          if (r.ouvrier) map[key].ouvriers.add(r.ouvrier);
        });
        return Object.values(map).map(v => ({
          texte: v.texte,
          ouvrier: [...v.ouvriers].join(", "),
        }));
      };

      // Construire les données structurées pour le document
      const chantierData = Object.entries(parChantier).map(([cId, grp]) => {
        const hCh = hpc[cId] || 0;
        const tachesRaw = grp.rapports.flatMap(r => (r.taches||[]).map(t => ({...t, ouvrier: r.ouvrier})));
        // Une tâche déclarée "non faite" puis "faite" plus tard dans la
        // semaine ne doit apparaître que dans "Réalisé". On filtre par statut
        // dominant avant de partitionner.
        const taches = filtrerStatutDominant(tachesRaw);
        const presences = presencesDuChantier(cId).map(({ jour, ouvriers }) => `${jour} : ${ouvriers.join(", ")}`);
        const rawFaites    = taches.filter(t=>t.statut==="faite")    .map(t=>({ texte: t.planifie||t.text||"", remarque: explicationLigne(t), ouvrier: t.ouvrier }));
        const rawEnCours   = taches.filter(t=>t.statut==="en_cours") .map(t=>({ texte: t.planifie||t.text||"", remarque: explicationLigne(t), ouvrier: t.ouvrier }));
        const rawRemarques = grp.rapports.filter(r=>r.remarque?.trim()).map(r=>({ ouvrier: r.ouvrier, texte: r.remarque }));
        const prog = progressions[cId] || null;
        // Blocages / points semaine suivante saisis par le conducteur pour CE chantier.
        const blocages        = (bilanExtras.blocages || []).filter(b => b.chantier_id === cId && (b.texte || "").trim())
          .map(b => ({ texte: b.texte, statut: b.statut }));
        const semaineSuivante = (bilanExtras.semaineSuivante || []).filter(s => s.chantier_id === cId && (s.texte || "").trim())
          .map(s => ({ texte: s.texte }));
        return {
          nom: grp.nom,
          heures: hCh,
          presences,
          faites:    dedupe(rawFaites),
          enCours:   dedupe(rawEnCours),
          remarques: dedupeRemarques(rawRemarques),
          blocages,
          semaineSuivante,
          // Progression hebdo : avancement avant/après, delta et delta € (peut
          // être null si pas de snapshot antérieur à cette semaine)
          progression: prog ? {
            avant:      prog.avant,
            maintenant: prog.maintenant,
            delta:      prog.delta,
            deltaEuros: prog.deltaEuros,
            dateAvant:  prog.dateAvant,
            correctionRatios: prog.correctionRatios || 0,
          } : null,
        };
      });

      // Décisions attendues, tous chantiers confondus (résumé exécutif du .docx).
      const decisions = (bilanExtras.blocages || [])
        .filter(b => b.statut === "decision" && (b.texte || "").trim())
        .map(b => ({ chantier_nom: b.chantier_nom || "", texte: b.texte }));

      const response = await fetch("/api/generate-docx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekId, totalH, chantierData, decisions, notesLibres })
      });

      if (!response.ok) {
        const err = await response.json().catch(()=>({error:"Erreur serveur"}));
        throw new Error(err.error || `HTTP ${response.status}`);
      }

      // Télécharger le fichier
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Compte-rendu-${weekId}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      setDraftStatus("ok");
    } catch(e) {
      console.error("Erreur génération docx:", e);
      setDraftStatus("error");
    }
    setGeneratingDoc(false);
  };

  // ── Points d'attention : consommation sans avancement (chantier 07) ─────────
  // Compare les snapshots financiers hebdomadaires de la semaine du bilan et de
  // la précédente (relevés journaliers, étape 2 des marges). Détection faite par le module pur
  // pointsAttentionV1 : ICI on ne fait que LIRE et transmettre, jamais écrire.
  // Les chiffres affichés sont exactement ceux que le cron a écrits depuis
  // computeChantierFinance — aucun recalcul parallèle.
  // Trois semaines sont nécessaires : N vs N-1 donne les dérives, N-1 vs N-2
  // permet de dire si chacune est NOUVELLE ou déjà là. Sans la troisième,
  // aucune étiquette n'est affichée (cf. suiviPointsAttentionV1).
  // N, N-1, N-2 servent à détecter et à étiqueter ; les semaines plus anciennes
  // servent uniquement à CHIFFRER le cumul perdu par une dérive qui dure.
  const semainesAttention = useMemo(() => {
    const lundi = lundiSemaineISOv1(weekId);
    if (!lundi) return [];
    const ids = [weekId];
    for (let i = 1; i < SEMAINES_HISTORIQUE_ATTENTION; i++) {
      const w = semaineISOv1(ajouterJoursV1(lundi, -7 * i))?.week_id;
      if (!w) break;
      ids.push(w);
    }
    return ids;
  }, [weekId]);
  const weekIdPrecedent = semainesAttention[1] || null;
  const weekIdPrecedent2 = semainesAttention[2] || null;

  // Une entrée par semaine chargée, de la plus récente à la plus ancienne.
  const [snapshotsAttention, setSnapshotsAttention] = useState([]);
  // Avant la réponse de la requête, « aucune ligne » ne veut rien dire : on
  // n'affiche ni « pas de relevé » ni « aucune dérive » tant qu'on ne sait pas.
  const [snapshotsCharges, setSnapshotsCharges] = useState(false);
  useEffect(() => {
    if (etape !== "bilan" || !weekId || !weekIdPrecedent || !weekIdPrecedent2) return;
    let cancelled = false;
    setSnapshotsCharges(false);
    (async () => {
      // Étape 2 des marges (24/10/2026) : les alertes se calculent sur les
      // RELEVÉS JOURNALIERS. Pour chaque semaine, l'état de fin de semaine d'un
      // chantier est son dernier relevé au plus tard le dimanche. On lit de
      // trois semaines avant la plus ancienne semaine comparée (un chantier à
      // l'arrêt garde son dernier relevé) jusqu'au dimanche de la semaine du
      // bilan, par tranches de 1 000 lignes (plafond de l'API).
      const plusAncienne = dimancheSemaineISOV2(semainesAttention[semainesAttention.length - 1]);
      const fin = dimancheSemaineISOV2(weekId);
      const debut = (() => { const d = new Date(`${plusAncienne}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 27); return d.toISOString().slice(0, 10); })();
      // Seuls les relevés retenus (dernier par chantier et par semaine) sont
      // téléchargés en entier : ≈ 300 lignes au lieu de ≈ 2 500 (06/11/2026).
      const { data, error } = await chargerRelevesRetenusV2({ debut, fin, weekIds: semainesAttention });
      if (cancelled) return;
      if (error) { console.warn("Points d'attention : load", error.message); return; }
      setSnapshotsCharges(true);
      setSnapshotsAttention(preparerSemainesRelevesJournaliersV2({ lignes: data, weekIds: semainesAttention }));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etape, weekId, semainesAttention.join(",")]);

  // Le suivi appelle lui-même pointsAttentionV1 deux fois : on lit `actifs`,
  // qui SONT les points d'attention de la semaine, étiquetés quand c'est
  // prouvable. Aucune seconde détection en parallèle ici.
  // Alertes des marges (étape 2) : seuils réglés dans Admin.
  const reglagesMarges = useReglagesMarges();
  const suiviAttention = useMemo(() => suiviPointsAttentionV1({
    snapshotsN:  snapshotsAttention[0] || [],
    snapshotsN1: snapshotsAttention[1] || [],
    snapshotsN2: snapshotsAttention[2] || [],
    historiqueAnterieur: snapshotsAttention.slice(3),
    detecter: alertesMargesV2,
    seuils: reglagesMarges.seuilsMarges,
  }), [snapshotsAttention, reglagesMarges]);
  const pointsAttentionConso = { seuils: suiviAttention.seuils, lignes: suiviAttention.actifs, source: suiviAttention.source,
    releveDisponible: suiviAttention.releveDisponible, relevePrecedentDisponible: suiviAttention.relevePrecedentDisponible };
  // Affichage borné aux 5 dérives les plus coûteuses ; le module les a déjà
  // triées par marge perdue décroissante.
  const pointsAttentionAffiches = suiviAttention.actifs.slice(0, MAX_POINTS_ATTENTION_AFFICHES);
  // Trois états, jamais deux : relevé absent ≠ aucune dérive ≠ dérives détectées.
  // Le cron d'alimentation tourne le vendredi en fin de journée : avant ça, la
  // semaine en cours n'a aucune ligne et l'écran doit le DIRE.
  const etatAttention = etatPointsAttentionV1(pointsAttentionConso);

  // ── Rappel : blocages du DERNIER bilan enregistré (chantier 07) ─────────────
  // Volontairement « le dernier bilan antérieur », pas « la semaine précédente » :
  // bilans_hebdo est rempli de façon irrégulière, avec des trous de plusieurs
  // semaines. Chercher W-1 ne remonterait presque jamais rien.
  // LECTURE SEULE : on n'écrit jamais dans bilans_hebdo depuis cette section.
  const [dernierBilan, setDernierBilan] = useState(null);
  useEffect(() => {
    if (etape !== "bilan" || !weekId) { setDernierBilan(null); return; }
    let cancelled = false;
    (async () => {
      // week_id est au format "2026-W38" (semaine sur 2 chiffres) : l'ordre
      // alphabétique est donc l'ordre chronologique.
      const { data, error } = await supabase
        .from("bilans_hebdo")
        .select("week_id, data")
        .lt("week_id", weekId)
        .order("week_id", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      if (error) { console.warn("Dernier bilan : load", error.message); setDernierBilan(null); return; }
      const blocages = (data?.data?.blocages || []).filter(b => (b?.texte || "").trim());
      // Aucun bilan antérieur, ou un bilan sans blocage : rien à rappeler.
      setDernierBilan(data?.week_id && blocages.length ? { weekId: data.week_id, blocages } : null);
    })();
    return () => { cancelled = true; };
  }, [etape, weekId]);

  // Avancement ACTUEL du chantier concerné, repris tel quel de la progression
  // déjà calculée pour le bilan (ou, à défaut, du snapshot de la semaine).
  // Jamais recalculé, et « — » quand il est inconnu.
  const avancementActuelDe = useCallback((chantierId) => {
    const p = progressions[chantierId];
    if (p && p.maintenant != null) return p.maintenant;
    const snap = (snapshotsAttention[0] || []).find(r => r.chantier_id === chantierId);
    const v = snap?.avancement;
    return v == null || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v));
  }, [progressions, snapshotsAttention]);

  // ── « La semaine qui vient » — proposition du moteur (chantier 07) ───────────
  // Calcul À LA DEMANDE uniquement : la simulation rejoue tout le moteur
  // (phasages, capacités, contraintes) et coûte plusieurs secondes. Le Bilan
  // Semaine doit rester instantané à l'ouverture, donc aucun useEffect ici.
  // Rien n'est enregistré : la proposition est recalculée quand on la redemande,
  // et ne pré-remplit jamais la saisie libre ci-dessus.
  const [semProchaine, setSemProchaine] = useState(null);      // découpage du moteur
  const [semProchaineRef, setSemProchaineRef] = useState(null); // référentiel noms
  const [semProchaineLoading, setSemProchaineLoading] = useState(false);
  const [semProchaineErreur, setSemProchaineErreur] = useState("");

  // On change de semaine → la proposition affichée ne correspond plus : on la
  // retire plutôt que d'afficher une prévision pour la mauvaise semaine.
  useEffect(() => {
    setSemProchaine(null); setSemProchaineRef(null); setSemProchaineErreur("");
  }, [weekId]);

  const fenetreSemProchaine = useMemo(() => fenetreSemaineProchaineV1(weekId), [weekId]);

  const calculerSemaineProchaine = useCallback(async () => {
    if (!fenetreSemProchaine) { setSemProchaineErreur("Semaine illisible : impossible de déterminer la semaine suivante."); return; }
    setSemProchaineLoading(true); setSemProchaineErreur("");
    try {
      // L'horizon part du premier jour de la semaine qui vient. On garde
      // 6 semaines (défaut du panneau de simulation) : assez pour que la fin
      // prévisionnelle ait du sens, sans alourdir inutilement le calcul.
      const out = await simulerPlanningGlobalV1({ startDate: fenetreSemProchaine.debut, horizonDays: 42 });
      const decoupe = bilanSemaineProchaineV1({ resultatMoteur: out, fenetre: fenetreSemProchaine });
      setSemProchaineRef(out?.referentiel || null);
      setSemProchaine(decoupe);
    } catch (e) {
      console.error("Bilan semaine — semaine qui vient :", e);
      // Une erreur reste visible : jamais masquée derrière une section vide.
      setSemProchaine(null); setSemProchaineRef(null);
      setSemProchaineErreur(e?.message || "Impossible de calculer la proposition du moteur.");
    } finally { setSemProchaineLoading(false); }
  }, [fenetreSemProchaine]);

  // Résolution des noms : chantiers depuis la page, ressources depuis le
  // référentiel renvoyé par la simulation.
  const nomChantierSem = useCallback(
    (id) => chantiers.find(c => c.id === id)?.nom
      || (semProchaineRef?.chantiers || []).find(c => c.id === id)?.nom
      || id,
    [chantiers, semProchaineRef]
  );
  const nomRessourceSem = useCallback((id) => {
    const r = (semProchaineRef?.ressources || []).find(x => x.id === id);
    return r?.nom_planning || r?.nom || id;
  }, [semProchaineRef]);

  // ── Résumé e-mail (chantier 07) ─────────────────────────────────────────────
  // On n'envoie rien et on ne configure aucun SMTP : le texte part dans le
  // presse-papier, le conducteur le colle dans son client mail et joint le PDF.
  // Le module bilanSemaineEmailV1 ne fait que mettre en phrases ce qui est
  // DÉJÀ à l'écran — on lui passe les objets tels quels, jamais des recalculs.
  const [copieEmail, setCopieEmail] = useState(null); // null | "ok" | "erreur"

  const copierResumeEmail = useCallback(async () => {
    const lundi = lundiSemaineISOv1(weekId);
    const { corps } = bilanSemaineEmailV1({
      periode: {
        weekId,
        debut: lundi ? fmtDateCourte(lundi) : null,
        fin:   lundi ? fmtDateCourte(ajouterJoursV1(lundi, 6)) : null,
      },
      indicateursPortefeuille: {
        heures: totalHeures,
        tachesFaites: totalFaites,
        genereEuros: totalGenereEuros > 0 ? totalGenereEuros : null,
        margeSemaineEuros: includeFinances && margeSemaineTotaux.has ? margeSemaineTotaux.total : null,
        chantiers: chantiersBilan.length,
      },
      pointsAttention: pointsAttentionConso,
      suivi: suiviAttention,
      blocages: bilanExtras.blocages,
      // Rubrique omise tant que la proposition n'a pas été calculée : on ne met
      // pas dans un mail une prévision qui n'a pas été demandée.
      semaineQuiVient: semProchaine ? {
        debut: fmtDateCourte(semProchaine.fenetre?.debut),
        fin:   fmtDateCourte(semProchaine.fenetre?.fin),
        chantiers: semProchaine.par_chantier.map(c => ({
          nom: nomChantierSem(c.chantier_id),
          jours: c.jours.map(fmtJourCourt),
          heures_mo: c.heures_mo,
          personnes: c.resource_ids.map(nomRessourceSem),
        })),
        auDelaHorizon: semProchaine.chantiers_au_dela_horizon.map(c => ({
          nom: nomChantierSem(c.chantier_id),
          libelle: libelleFinPrevisionnelleV1(c, fmtDateCourte).titre,
        })),
      } : null,
    });
    try {
      await navigator.clipboard.writeText(corps);
      setCopieEmail("ok");
    } catch (e) {
      console.warn("Copie du résumé e-mail :", e?.message || e);
      setCopieEmail("erreur");
    }
    setTimeout(() => setCopieEmail(null), 2500);
  }, [weekId, totalHeures, totalFaites, totalGenereEuros, margeSemaineTotaux.total, margeSemaineTotaux.has,
      includeFinances, chantiersBilan, pointsAttentionConso, suiviAttention, bilanExtras,
      semProchaine, nomChantierSem, nomRessourceSem]);

  // ── HTML stylisé du bilan (utilisé par PDF et envoi mail) ─────────────────
  const buildBilanHTML = () => {
    const esc = (s) => (s || "").toString().replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
    const fmt = (txt) => esc(txt).replace(/\n/g, "<br>");
    const logoUrl = `${window.location.origin}${LOGO_RENO_H}`;

    // ── Palette de marque (sobre, restreinte) ────────────────────────────────
    //   ink   noir profond      jaune Profero    vert avancement
    //   orange alerte sobre     rouge régression gris texte secondaire
    const INK = "#14181c", YELLOW = "#f5c400", GREEN = "#3f9c5f",
          ORANGE = "#d98a2b", RED = "#cf5b5b", GREY = "#8a9099", LINE = "#e6e8ec";

    // Couleur de pastille d'état (partagée entre la synthèse et les blocs) :
    //   vert >= 3 pts · orange 0-3 pts · rouge régression · gris pas de donnée.
    const pastilleDe = (p) => (p && p.delta != null)
      ? (p.delta < 0 ? RED : p.delta < 3 ? ORANGE : GREEN)
      : "#c2c6cc";

    // Chantiers inclus : la SÉLECTION (cases cochées). Un chantier actif sans
    // rapport cette semaine sort quand même (bloc « aucune activité »).
    const idsInclus = chantiersBilan.filter(id => selPdf[id]);

    // Les KPI du bandeau doivent porter sur exactement le même périmètre que
    // les fiches exportées. Les totaux de la page (`totalHeures`,
    // `totalFaites`, etc.) couvrent toute la semaine ; les réutiliser ici
    // mélangeait les chantiers décochés avec ceux visibles dans le PDF.
    const totalHeuresInclus = idsInclus.reduce(
      (s, cId) => s + (heuresParChantier[cId] || 0), 0
    );
    const totalFaitesInclus = idsInclus.reduce((acc, cId) => {
      const grp = parChantier[cId];
      if (!grp) return acc;
      const tachesRaw = grp.rapports.flatMap(r =>
        (r.taches || []).map(t => ({ ...t, ouvrier: r.ouvrier }))
      );
      const taches = filtrerStatutDominant(tachesRaw);
      return acc + fusionnerTachesBilan(taches.filter(t => t.statut === "faite")).length;
    }, 0);
    const totalGenereEurosInclus = idsInclus.reduce((s, cId) => {
      const deltaEuros = progressions[cId]?.deltaEuros;
      return s + (deltaEuros > 0 ? deltaEuros : 0);
    }, 0);
    const margeInclus = totauxMargeSemaine(idsInclus);
    // Marge réelle d'un chantier, telle qu'imprimée dans le PDF (null = rien à
    // afficher : finances masquées, ou ni coût ni production sur la période).
    const margePdfDe = (cId) => {
      const m = includeFinances ? margesSemaine[cId] : null;
      if (!m) return null;
      if (!m.calculable) return m.couts > 0.5 ? { texte: "marge non calculable", color: GREY } : null;
      const v = Math.round(m.marge);
      const cumul = m.cumul ? Math.round(m.cumul.marge) : null;
      return {
        texte: `marge ${v > 0 ? "+" : ""}${v.toLocaleString("fr-FR")} €`,
        color: v >= 0 ? GREEN : RED,
        cumulTexte: cumul != null ? `depuis le début ${cumul > 0 ? "+" : ""}${cumul.toLocaleString("fr-FR")} €` : null,
      };
    };

    // Bloc financier d'un chantier — indicateurs du module, jamais recalculés
    // ici. Tableaux protégés contre la coupure entre deux pages (.fin-table).
    const financesHTML = (fin) => {
      if (!includeFinances || !fin) return "";
      const b = fin.brut;
      // Étape 2 : marge à l'avancement (le constat) ; l'ancienne « marge nette »
      // n'est plus présentée comme une marge (budget restant).
      const margeC = b.margeAvancement < 0 ? RED : b.productionCumulee > 0 && b.margeAvancement / b.productionCumulee * 100 < 15 ? ORANGE : GREEN;
      const cell = (label, val, color = INK) => `
        <td style="padding:7pt 10pt;text-align:center;border-left:1pt solid ${LINE};">
          <div style="font-size:11pt;font-weight:800;color:${color};white-space:nowrap;">${val}</div>
          <div style="font-size:6.5pt;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:${GREY};margin-top:2pt;white-space:nowrap;">${label}</div>
        </td>`;
      const lotsRows = fin.lots.filter(l => !l.vide).map(l => `
        <tr>
          <td style="padding:4pt 8pt;font-size:9pt;color:#2a2f37;border-top:1pt solid #f0f1f3;">${esc(l.label)}</td>
          <td style="padding:4pt 8pt;font-size:9pt;text-align:right;color:#5a616b;border-top:1pt solid #f0f1f3;white-space:nowrap;">${cfFmtH(l.heuresReelles)}h / ${cfFmtH(l.heuresVendues)}h</td>
          <td style="padding:4pt 8pt;font-size:9pt;text-align:right;font-weight:700;color:${INK};border-top:1pt solid #f0f1f3;">${l.avancement}%</td>
          <td style="padding:4pt 8pt;font-size:9pt;text-align:right;font-weight:800;border-top:1pt solid #f0f1f3;color:${l.ratioDerive == null ? GREY : l.ratioDerive > SEUIL_RATIO_DERIVE ? RED : l.ratioDerive > 1 ? ORANGE : GREEN};">
            ${l.ratioDerive == null ? "—" : `×${l.ratioDerive.toFixed(2)}`}
          </td>
        </tr>`).join("");
      return `
        <div class="taches-section">
          ${titreSectionGlobal("Finances", "#6b7280")}
          <table class="fin-table" style="width:100%;border-collapse:collapse;border:1pt solid ${LINE};border-radius:2pt;margin:0 0 7pt;">
            <tr>
              ${cell("Vendu HT", eur(b.prixHTChantier)).replace('border-left:1pt solid ' + LINE + ';', '')}
              ${cell("Coût MO", eur(b.coutMOTotalChantier))}
              ${cell("Matériaux", eur(b.coutMatChantier))}
              ${cell("Frais généraux", eur(b.fgChantier))}
              ${cell("Marge à l'avancement", `${b.margeAvancement >= 0 ? "+" : ""}${eur(b.margeAvancement)}${b.repris ? " · repris" : ""}`, margeC)}
              ${cell("Budget restant", `${b.budgetRestant >= 0 ? "+" : ""}${eur(b.budgetRestant)}`, GREY)}
            </tr>
          </table>
          <table class="fin-table" style="width:100%;border-collapse:collapse;border:1pt dashed #8b5cf6;border-radius:2pt;margin:0 0 7pt;">
            <tr><td colspan="5" style="padding:3pt 10pt;font-size:6.5pt;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#8b5cf6;">Projections — où on va (pas des chiffres constatés)</td></tr>
            <tr>
              ${cell("Reste à faire", `${cfFmtH(b.heuresRestantes)}h · ${eur(b.resteAFaireEuros)}`, "#6d28d9").replace('border-left:1pt solid ' + LINE + ';', '')}
              ${cell("Marge à terminaison", b.margeATerminaison == null ? eurMarge(null) : `${b.margeATerminaison >= 0 ? "+" : ""}${eur(b.margeATerminaison)}`, b.margeATerminaison >= 0 ? "#6d28d9" : RED)}
              ${cell("Marge probable", b.margeProbable == null ? eurMarge(null) : `${b.margeProbable >= 0 ? "+" : ""}${eur(b.margeProbable)}`, b.margeProbable >= 0 ? "#6d28d9" : RED)}
              ${cell("Reste à commander", b.resteACommander != null ? eur(b.resteACommander) : "—", "#6d28d9")}
            </tr>
          </table>
          ${lotsRows ? `
          <table class="fin-table" style="width:100%;border-collapse:collapse;">
            <tr>
              <th style="padding:3pt 8pt;font-size:6.5pt;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:${GREY};text-align:left;">Lot</th>
              <th style="padding:3pt 8pt;font-size:6.5pt;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:${GREY};text-align:right;">Heures réelles / prévues</th>
              <th style="padding:3pt 8pt;font-size:6.5pt;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:${GREY};text-align:right;">Avancement</th>
              <th style="padding:3pt 8pt;font-size:6.5pt;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:${GREY};text-align:right;">Dérive</th>
            </tr>
            ${lotsRows}
          </table>` : ""}
        </div>`;
    };
    const titreSectionGlobal = (label, color) => `<div class="sect-title" style="color:${color};">${label}</div>`;

    const chantierBlocs = idsInclus.map(cId => {
      const grp = parChantier[cId] || { nom: chantiers.find(c => c.id === cId)?.nom || cId, rapports: [] };
      const ch = chantiers.find(c => c.id === cId);
      const couleur = ch?.couleur || "#5b8af5";
      const heures = heuresParChantier[cId] || 0;
      const finCh = finData?.finByCh?.[cId] || null;
      const sansActivite = !parChantier[cId];
      const tachesRaw = grp.rapports.flatMap(r => (r.taches||[]).map(t => ({...t, ouvrier:r.ouvrier})));
      // 1) On ne garde qu'une seule version de chaque tâche, au statut le plus
      //    avancé (faite > en_cours > non_faite) — sinon une tâche "non faite"
      //    mardi puis "faite" jeudi apparaîtrait dans les deux sections.
      // 2) On fusionne ensuite les doublons restants (même texte/même statut
      //    mais déclarés par plusieurs ouvriers ou sur plusieurs jours).
      const taches    = filtrerStatutDominant(tachesRaw);
      const faites    = fusionnerTachesBilan(taches.filter(t => t.statut === "faite"));
      const enCours   = fusionnerTachesBilan(taches.filter(t => t.statut === "en_cours"));
      // Les tâches "non faites" ne sont plus affichées dans le bilan : le
      // document présente uniquement ce qui a avancé cette semaine.
      const remarques = grp.rapports.filter(r => r.remarque?.trim());
      const presences = presencesDuChantier(cId);
      // Blocages et points "semaine suivante" saisis pour CE chantier.
      const blocagesCh = (bilanExtras.blocages || []).filter(b => b.chantier_id === cId && (b.texte || "").trim());
      const suiteCh    = (bilanExtras.semaineSuivante || []).filter(s => s.chantier_id === cId && (s.texte || "").trim());

      const p = progressions[cId];
      const pastille = pastilleDe(p);
      // Progression = élément le plus visible du bloc (affichée en tête à droite).
      let progLigne;
      if (!p || p.maintenant == null) {
        progLigne = `<span style="font-size:9.5pt;color:${GREY};">Avancement non calculé</span>`;
      } else {
        const c = p.delta > 0 ? GREEN : p.delta < 0 ? RED : ORANGE;
        const sign = p.delta > 0 ? "+" : "";
        const euros = p.deltaEuros != null
          ? `<span style="display:inline-block;margin-left:8pt;padding-left:8pt;border-left:1pt solid ${LINE};color:${c};font-weight:700;font-size:11pt;">${p.deltaEuros > 0 ? "+" : ""}${p.deltaEuros.toLocaleString("fr-FR")} €</span>`
          : "";
        const mg = margePdfDe(cId);
        const margeHtml = mg
          ? `<span style="display:inline-block;margin-left:8pt;padding-left:8pt;border-left:1pt solid ${LINE};color:${mg.color};font-weight:700;font-size:10pt;">${mg.texte}</span>${mg.cumulTexte ? `<span style="display:inline-block;margin-left:6pt;color:${GREY};font-size:8.5pt;">(${mg.cumulTexte})</span>` : ""}`
          : "";
        const nouveau = p.nouveau ? ` <span style="color:${GREY};font-style:italic;font-size:8.5pt;">· nouveau</span>` : "";
        const corrHtml = p.correctionRatios ? ` <span style="color:${GREY};font-style:italic;font-size:8.5pt;">· ${texteCorrectionRatios(p.correctionRatios)}</span>` : "";
        progLigne = `<span style="font-size:9pt;color:${GREY};">${p.avant}% →</span> <strong style="font-size:17pt;color:${INK};letter-spacing:-.01em;">${p.maintenant}%</strong> <span style="color:${c};font-weight:700;font-size:10pt;">${sign}${p.delta} pt${Math.abs(p.delta)>1?"s":""}</span>${euros}${margeHtml}${nouveau}${corrHtml}`;
      }

      // Liste de tâches. `compact` = version discrète (utilisée pour "Réalisé",
      // qui n'est plus qu'une synthèse détaillée sous le compteur).
      const listeTaches = (items, color, icon, compact = false) => items.length === 0 ? "" : `
        <ul style="margin:0 0 9pt;padding:0;">
          ${items.map(t => `<li style="font-size:${compact ? "9pt" : "10pt"};color:${compact ? "#5a616b" : "#2a2f37"};margin:0 0 ${compact ? "3pt" : "4pt"};padding-left:15pt;position:relative;list-style:none;line-height:1.45;">
            <span style="position:absolute;left:0;top:0;color:${color};font-weight:700;">${icon}</span>${esc(t.planifie||t.text||"")}${t.remarque ? ` <span style="color:${GREY};">— ${esc(t.remarque)}</span>` : ""}${t.ouvrier ? `<span style="color:#b3b8bf;font-size:8pt;"> · ${esc(t.ouvrier)}</span>` : ""}
          </li>`).join("")}
        </ul>`;
      const titreSection = (label, color) => `<div class="sect-title" style="color:${color};">${label}</div>`;
      return `
        <div class="chantier-card" style="border:1pt solid ${LINE};border-left:3pt solid ${couleur};border-radius:3pt;margin:0 0 13pt;overflow:hidden;">
          <table class="card-header" style="width:100%;border-collapse:collapse;background:#fbfbfc;border-bottom:1pt solid ${LINE};">
            <tr>
              <td style="padding:11pt 14pt;vertical-align:middle;">
                <span style="display:inline-block;width:10pt;height:10pt;border-radius:50%;background:${pastille};vertical-align:middle;margin-right:9pt;"></span><span style="font-size:13pt;font-weight:800;color:${INK};vertical-align:middle;letter-spacing:-.01em;">${esc(grp.nom)}</span>
              </td>
              <td style="padding:11pt 14pt;vertical-align:middle;text-align:right;white-space:nowrap;">${progLigne}</td>
            </tr>
          </table>
          <div style="padding:12pt 14pt;">
            ${sansActivite ? `<div style="font-size:9pt;color:${GREY};font-style:italic;margin:0 0 8pt;">Aucune activité cette semaine.</div>` : ""}
            ${financesHTML(finCh)}
            ${faites.length > 0 ? `<div class="taches-section">${titreSection(`✓ ${faites.length} tâche${faites.length>1?"s":""} terminée${faites.length>1?"s":""}`, GREEN)}${listeTaches(faites, GREEN, "✓", true)}</div>` : ""}
            ${enCours.length > 0 ? `<div class="taches-section">${titreSection("En cours", ORANGE)}${listeTaches(enCours, ORANGE, "↻")}</div>` : ""}
            ${blocagesCh.length > 0 ? `
              <div class="taches-section">
                ${titreSection("Blocages / arbitrages", RED)}
                ${blocagesCh.map(b => {
                  const dec = b.statut === "decision";
                  return `<div class="remarque-row" style="background:${dec ? "#fdf6ea" : "#f6f7f9"};border-left:2.5pt solid ${dec ? ORANGE : "#c2c6cc"};padding:6pt 10pt;margin:0 0 5pt;font-size:10pt;color:#2a2f37;border-radius:2pt;line-height:1.45;">${dec ? `<span style="display:inline-block;background:${ORANGE};color:#fff;font-size:6.5pt;font-weight:800;text-transform:uppercase;letter-spacing:.06em;padding:1.5pt 6pt;border-radius:2pt;margin-right:7pt;vertical-align:middle;">Décision attendue</span>` : ""}${fmt(b.texte)}</div>`;
                }).join("")}
              </div>` : ""}
            ${suiteCh.length > 0 ? `
              <div class="taches-section">
                ${titreSection("Semaine suivante", "#6b7280")}
                ${suiteCh.map(s => `<div class="presence-row" style="font-size:10pt;color:#3a3f47;margin:0 0 4pt;padding-left:15pt;position:relative;line-height:1.45;"><span style="position:absolute;left:0;top:0;color:#9aa0a8;font-weight:700;">→</span>${fmt(s.texte)}</div>`).join("")}
              </div>` : ""}
            ${(presences.length > 0 || heures > 0 || remarques.length > 0) ? `
              <div class="taches-section" style="margin-top:9pt;padding-top:8pt;border-top:1pt solid ${LINE};">
                ${(presences.length > 0 || heures > 0) ? `${titreSection(`Présences${heures > 0 ? ` · ${heures.toFixed(1)} h` : ""}`, "#b3b8bf")}${presences.map(pr => `<div class="presence-row" style="font-size:9pt;color:#7a808a;margin:0 0 2pt;"><strong style="color:#5a616b;">${esc(pr.jour)}</strong> · ${esc(pr.ouvriers.join(", "))}</div>`).join("")}` : ""}
                ${remarques.length > 0 ? `<div style="margin-top:${(presences.length > 0 || heures > 0) ? "6pt" : "0"};">${remarques.map(r => `<div class="remarque-row" style="font-size:9pt;color:#7a808a;margin:0 0 2pt;line-height:1.4;"><strong style="color:#5a616b;">${esc(r.ouvrier)} :</strong> ${fmt(r.remarque)}</div>`).join("")}</div>` : ""}
              </div>` : ""}
          </div>
        </div>`;
    }).join("");

    // Espace insécable français entre les milliers et l'unité € ( )
    const fmtEuros = (n) => `${n.toLocaleString("fr-FR")} €`;

    // ── Encart de synthèse (résumé exécutif, placé sous le bandeau) ──────────
    // Une ligne par chantier (pastille + nom + progression + généré €) puis la
    // liste de TOUTES les décisions attendues, tous chantiers confondus.
    const synthChantiers = idsInclus.map(cId => {
      const grp = parChantier[cId] || { nom: chantiers.find(c => c.id === cId)?.nom || cId };
      const p = progressions[cId];
      const dot = pastilleDe(p);
      let droite;
      if (!p || p.maintenant == null) {
        droite = `<span style="color:${GREY};">n/c</span>`;
      } else {
        const c = p.delta > 0 ? GREEN : p.delta < 0 ? RED : ORANGE;
        const sign = p.delta > 0 ? "+" : "";
        const euros = p.deltaEuros != null
          ? ` · <span style="color:${c};font-weight:700;">${p.deltaEuros > 0 ? "+" : ""}${p.deltaEuros.toLocaleString("fr-FR")} €</span>`
          : "";
        const mg = margePdfDe(cId);
        const margeTxt = mg
          ? ` · <span style="color:${mg.color};font-weight:700;">${mg.texte}</span>`
          : "";
        const nouveau = p.nouveau ? ` <span style="color:${GREY};font-style:italic;">· nouveau</span>` : "";
        const corrTxt = p.correctionRatios ? ` <span style="color:${GREY};font-style:italic;">· ${texteCorrectionRatios(p.correctionRatios)}</span>` : "";
        droite = `<strong style="color:${INK};">${p.maintenant}%</strong> <span style="color:${c};font-weight:700;">${sign}${p.delta} pt${Math.abs(p.delta)>1?"s":""}</span>${euros}${margeTxt}${nouveau}${corrTxt}`;
      }
      return `<tr>
        <td class="presence-row" style="padding:5pt 0;vertical-align:middle;border-bottom:1pt solid #f0f1f3;"><span style="display:inline-block;width:9pt;height:9pt;border-radius:50%;background:${dot};vertical-align:middle;margin-right:9pt;"></span><span style="font-size:10pt;font-weight:700;color:${INK};vertical-align:middle;">${esc(grp.nom)}</span></td>
        <td class="presence-row" style="padding:5pt 0;text-align:right;font-size:10pt;white-space:nowrap;vertical-align:middle;border-bottom:1pt solid #f0f1f3;">${droite}</td>
      </tr>`;
    }).join("");

    const decisions = (bilanExtras.blocages || []).filter(b => b.statut === "decision" && (b.texte || "").trim());
    const decisionsHTML = decisions.length > 0
      ? decisions.map(b => `<div class="remarque-row" style="font-size:10pt;color:#2a2f37;margin:0 0 5pt;padding-left:16pt;position:relative;line-height:1.45;"><span style="position:absolute;left:0;top:0;color:${ORANGE};font-weight:800;">!</span><strong style="color:${INK};">${esc(b.chantier_nom || "—")}</strong> — ${fmt(b.texte)}</div>`).join("")
      : `<div style="font-size:9pt;color:#a0a5ad;font-style:italic;">Aucune décision en attente</div>`;

    const syntheseHTML = idsInclus.length === 0 ? "" : `
      <div class="synthese" style="border:1pt solid ${INK};border-radius:3pt;margin:0 0 16pt;overflow:hidden;">
        <div style="background:${INK};color:${YELLOW};font-size:8pt;font-weight:800;letter-spacing:.12em;text-transform:uppercase;padding:6pt 14pt;">Synthèse de la semaine</div>
        <div style="padding:10pt 14pt;">
          <table style="width:100%;border-collapse:collapse;">${synthChantiers}</table>
          ${includeFinances && libelleCoutsNonComptes(margeInclus) ? `<div style="margin-top:6pt;font-size:8.5pt;color:${GREY};font-style:italic;">Marge de la semaine ${esc(libelleCoutsNonComptes(margeInclus))}.</div>` : ""}
          <div style="margin-top:11pt;padding-top:9pt;border-top:1pt solid ${LINE};">
            <div class="sect-title" style="color:${RED};margin:0 0 6pt;">Décisions attendues</div>
            ${decisionsHTML}
          </div>
        </div>
      </div>`;

    // ── Points d'attention dans le PDF ───────────────────────────────────────
    // Destiné à la hiérarchie : toujours présent, y compris quand rien n'est
    // détecté (l'absence de dérive est une information). Aucune classe
    // .no-print ici — le bloc doit être capturé par html2pdf comme par
    // window.print().
    const pointsAttentionHTML = (() => {
      // Mêmes trois états qu'à l'écran, même source (etatPointsAttentionV1) :
      // le PDF transmis à la hiérarchie ne peut pas dire autre chose que l'écran.
      const releveAbsentPDF = etatAttention.statut === ETAT_RELEVE_ABSENT;
      const lignes = pointsAttentionAffiches.map(l => {
        // Étiquette de suivi : présente seulement si trois semaines de relevés
        // la rendent démontrable.
        const etiquette = libelleSuiviV1(l);
        const badge = etiquette
          ? `<span style="margin-left:5pt;padding:0 4pt;border:0.75pt solid ${l.statut === "nouveau" ? ORANGE : RED};border-radius:2pt;color:${l.statut === "nouveau" ? ORANGE : RED};font-size:7.5pt;font-weight:800;white-space:nowrap;">${esc(etiquette)}</span>`
          : "";
        return `
        <div class="remarque-row" style="font-size:9.5pt;color:#2a2f37;margin:0 0 5pt;padding-left:16pt;position:relative;line-height:1.45;">
          <span style="position:absolute;left:0;top:0;color:${ORANGE};font-weight:800;">!</span>
          <strong style="color:${INK};">${esc(l.nom)}</strong> — ${esc(libellePointAttentionV1(l).replace(`${l.nom} — `, ""))}${badge}${libelleMotifsV1(l) ? `<span style="margin-left:5pt;font-size:7.5pt;color:${GREY};">[${esc(libelleMotifsV1(l))}]</span>` : ""}
          ${l.explication ? `<div style="font-size:8.5pt;color:${GREY};margin-top:1pt;">${esc(l.explication)}</div>` : ""}
        </div>`;
      }).join("");
      const resolusHTML = suiviAttention.resolus.length
        ? `<div style="margin-top:6pt;padding-top:5pt;border-top:1pt solid ${LINE};font-size:9pt;color:#2a2f37;">${esc(libelleDerivesArreteesV1(suiviAttention.resolus))}</div>`
        : "";
      const historiqueHTML = suiviAttention.suiviDisponible
        ? ""
        : `<div style="margin-top:6pt;font-size:8pt;color:${GREY};font-style:italic;">Pas encore assez d'historique pour distinguer les dérives nouvelles des dérives qui durent : trois semaines de relevés consécutifs sont nécessaires.</div>`;
      const reste = pointsAttentionConso.lignes.length - pointsAttentionAffiches.length;
      const suite = reste > 0
        ? `<div style="font-size:8.5pt;color:${GREY};font-style:italic;">+ ${reste} autre${reste > 1 ? "s" : ""} chantier${reste > 1 ? "s" : ""} dans le même cas (seules les ${MAX_POINTS_ATTENTION_AFFICHES} dérives les plus coûteuses sont détaillées).</div>`
        : "";
      return `
      <div style="border:1pt solid ${LINE};border-radius:3pt;margin:0 0 16pt;overflow:hidden;">
        <div style="background:#f5f6f8;padding:6pt 14pt;border-bottom:1pt solid ${LINE};">
          <span style="font-size:8pt;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:${INK};">Points d'attention · dérives financières</span>
          <span style="font-size:8pt;color:${GREY};margin-left:8pt;">${weekIdPrecedent ? `${esc(weekId)} comparé à ${esc(weekIdPrecedent)}` : "semaine précédente indéterminée"}</span>
        </div>
        <div style="padding:10pt 14pt;">
          ${releveAbsentPDF
            ? `<div style="padding:6pt 9pt;border:0.75pt dashed ${LINE};border-radius:2pt;font-size:9pt;color:#2a2f37;line-height:1.45;">${esc(etatAttention.message)}</div>`
            : (lignes || `<div style="font-size:9pt;color:${GREY};font-style:italic;">${esc(etatAttention.message)}</div>`)}
          ${releveAbsentPDF ? "" : `${suite}${resolusHTML}${historiqueHTML}`}
        </div>
      </div>`;
    })();

    // ── Rappel du dernier bilan enregistré, dans le PDF ──────────────────────
    // Absent s'il n'existe aucun bilan antérieur : le document ne porte pas de
    // rubrique vide. Lecture seule, comme à l'écran.
    const dernierBilanHTML = !dernierBilan ? "" : `
      <div style="border:1pt solid ${LINE};border-radius:3pt;margin:0 0 16pt;overflow:hidden;">
        <div style="background:#f5f6f8;padding:6pt 14pt;border-bottom:1pt solid ${LINE};">
          <span style="font-size:8pt;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:${INK};">Signalé au dernier bilan (semaine ${esc(fmtSemaineCourte(dernierBilan.weekId))})</span>
          <span style="font-size:8pt;color:${GREY};margin-left:8pt;">avancement d'aujourd'hui en face</span>
        </div>
        <div style="padding:10pt 14pt;">
          ${dernierBilan.blocages.map(b => {
            const av = avancementActuelDe(b.chantier_id);
            return `<div class="remarque-row" style="font-size:9.5pt;color:#2a2f37;margin:0 0 4pt;line-height:1.45;">
              <strong style="color:${INK};">${esc(b.chantier_nom || b.chantier_id || "—")}</strong>
              <span style="color:${av == null ? GREY : INK};font-weight:700;">— ${av == null ? "avancement inconnu" : `${av} % aujourd'hui`}</span>
              <span style="color:#2a2f37;"> · ${esc(b.texte)}</span>
            </div>`;
          }).join("")}
        </div>
      </div>`;

    // ── « La semaine qui vient » dans le PDF ─────────────────────────────────
    // N'apparaît QUE si le conducteur a lancé le calcul. Sans calcul, le PDF
    // reste exactement celui d'avant — aucune section vide, aucun encart mort.
    const semaineQuiVientHTML = !semProchaine ? "" : (() => {
      const lignesCh = semProchaine.par_chantier.map(c => `
        <tr class="presence-row">
          <td style="padding:4pt 8pt 4pt 0;vertical-align:top;"><strong style="font-size:10pt;color:${INK};">${esc(nomChantierSem(c.chantier_id))}</strong></td>
          <td style="padding:4pt 8pt;vertical-align:top;white-space:nowrap;font-size:9.5pt;font-weight:700;color:${INK};">${esc(fmtHeuresSem(c.heures_mo))}</td>
          <td style="padding:4pt 8pt;vertical-align:top;font-size:9pt;color:${GREY};">${esc(c.jours.map(fmtJourCourt).join(" · "))}</td>
          <td style="padding:4pt 0;vertical-align:top;font-size:9pt;color:#2a2f37;">${esc(c.resource_ids.map(nomRessourceSem).join(", ") || "—")}</td>
        </tr>`).join("");

      const lignesPers = semProchaine.par_personne.map(p => {
        const conflit = p.multi_chantiers_meme_jour.length
          ? `<div style="font-size:8.5pt;color:${ORANGE};margin-top:1pt;">${esc(p.multi_chantiers_meme_jour.map(m => `${fmtJourCourt(m.date)} : ${m.chantier_ids.map(nomChantierSem).join(" + ")}`).join(" · "))}</div>`
          : "";
        return `
        <tr class="presence-row">
          <td style="padding:4pt 8pt 4pt 0;vertical-align:top;"><strong style="font-size:10pt;color:${INK};">${esc(nomRessourceSem(p.resource_id))}</strong></td>
          <td style="padding:4pt 8pt;vertical-align:top;white-space:nowrap;font-size:9.5pt;font-weight:700;color:${INK};">${esc(fmtHeuresSem(p.heures_mo))}</td>
          <td style="padding:4pt 0;vertical-align:top;font-size:9pt;color:#2a2f37;">${esc(p.chantiers.map(c => `${nomChantierSem(c.chantier_id)} (${fmtHeuresSem(c.heures_mo)})`).join(" · "))}${conflit}</td>
        </tr>`;
      }).join("");

      // Un chantier qui déborde ne reçoit JAMAIS de date de fin sèche : on
      // réutilise le libellé du module de fin prévisionnelle.
      const lignesDebord = semProchaine.chantiers_au_dela_horizon.map(c => {
        const lib = libelleFinPrevisionnelleV1(c, fmtDateCourte);
        return `<div class="remarque-row" style="font-size:9.5pt;color:#2a2f37;margin:0 0 4pt;padding-left:16pt;position:relative;line-height:1.45;"><span style="position:absolute;left:0;top:0;color:${ORANGE};font-weight:800;">!</span><strong style="color:${INK};">${esc(nomChantierSem(c.chantier_id))}</strong> — ${esc(lib.titre)}${lib.detail ? ` <span style="color:${GREY};">(${esc(lib.detail)})</span>` : ""}</div>`;
      }).join("");

      const rien = !lignesCh && !lignesDebord;
      const fen = semProchaine.fenetre;
      return `
      <div style="border:1pt solid ${LINE};border-radius:3pt;margin:0 0 16pt;overflow:hidden;">
        <div style="background:#f5f6f8;padding:6pt 14pt;border-bottom:1pt solid ${LINE};">
          <span style="font-size:8pt;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:${INK};">La semaine qui vient</span>
          <span style="font-size:8pt;color:${GREY};margin-left:8pt;">${fen ? `du ${esc(fmtDateCourte(fen.debut))} au ${esc(fmtDateCourte(fen.fin))} · ` : ""}proposition du moteur uniquement — rien n'est appliqué</span>
        </div>
        <div style="padding:10pt 14pt;">
          ${rien ? `<div style="font-size:9pt;color:${GREY};font-style:italic;">Le moteur ne propose aucune intervention sur ces 7 jours.</div>` : ""}
          ${lignesCh ? `${titreSectionGlobal("Par chantier", INK)}<table style="width:100%;border-collapse:collapse;margin:0 0 9pt;">${lignesCh}</table>` : ""}
          ${lignesPers ? `${titreSectionGlobal("Par personne", INK)}<table style="width:100%;border-collapse:collapse;margin:0 0 9pt;">${lignesPers}</table>` : ""}
          ${lignesDebord ? `${titreSectionGlobal("Chantiers qui débordent de l'horizon", ORANGE)}${lignesDebord}` : ""}
        </div>
      </div>`;
    })();

    const kpiCell = (val, label, color) => `
      <td style="padding:15pt 14pt;vertical-align:middle;text-align:center;border-left:1pt solid rgba(255,255,255,.10);">
        <div style="color:${color};font-size:15pt;font-weight:800;line-height:1;white-space:nowrap;">${val}</div>
        <div style="color:rgba(255,255,255,.5);font-size:6.5pt;font-weight:700;letter-spacing:.11em;text-transform:uppercase;margin-top:4pt;white-space:nowrap;">${label}</div>
      </td>`;

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Bilan ${esc(weekId)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:Arial,Helvetica,sans-serif;background:#fff;color:#2a2f37;font-size:10pt;line-height:1.55;padding:0;}
  .page{max-width:720pt;margin:0 auto;padding:0;}
  /* Titre de sous-section : un seul style, partout. La couleur est passée en
     inline par titreSection() ; taille/graisse/espacement viennent d'ici. */
  .sect-title{font-size:7.5pt;font-weight:700;letter-spacing:.11em;text-transform:uppercase;margin:0 0 5pt;}
  /* Coupures de page : on protège UNIQUEMENT les unités atomiques (rangée
     présence, item de liste, rangée remarque, headers). Les .taches-section
     sont autorisées à se scinder entre deux pages — c'est ce qui évite les
     gros trous blancs quand une longue liste "Réalisé" (30+ items) ne tient
     pas sur la fin de page. Chaque <li> reste intact donc on ne coupe
     jamais une ligne de texte en deux. */
  .presence-row, .remarque-row, li, .card-header, .bilan-banner, .sect-title,
  .fin-table, .methode-row {
    break-inside: avoid;
    page-break-inside: avoid;
  }
  /* Évite qu'un titre de section ou un en-tête de carte se retrouve
     orphelin en bas de page sans son contenu : push à la page suivante. */
  .card-header, .sect-title { page-break-after: avoid; }
  /* Footer générique répété sur chaque page (running footer Chrome print). */
  @page {
    @bottom-left   { content: "Profero Rénovation"; font-size: 8pt; color: #a0a5ad; font-family: Arial, sans-serif; }
    @bottom-center { content: "Bilan semaine ${esc(weekId)}"; font-size: 8pt; color: #a0a5ad; font-family: Arial, sans-serif; }
    @bottom-right  { content: "Page " counter(page) " / " counter(pages); font-size: 8pt; color: #a0a5ad; font-family: Arial, sans-serif; }
  }
  @page{margin:16mm 15mm;size:A4;}
  @media print {
    body{-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#fff;}
    .no-print{display:none!important;}
  }
</style></head><body><div class="page">
  <table class="bilan-banner" style="width:100%;border-collapse:collapse;background:${INK};margin:0 0 16pt;border-radius:3pt;overflow:hidden;">
    <tr>
      <td style="padding:15pt 18pt;vertical-align:middle;width:78pt;">
        <img src="${logoUrl}" alt="Profero" style="height:30pt;object-fit:contain;display:block;"/>
      </td>
      <td style="padding:15pt 10pt;vertical-align:middle;white-space:nowrap;border-left:1pt solid rgba(255,255,255,.10);">
        <div style="color:${YELLOW};font-size:7pt;font-weight:700;letter-spacing:1.6pt;text-transform:uppercase;">Bilan semaine</div>
        <div style="color:#fff;font-size:17pt;font-weight:800;line-height:1.1;margin-top:3pt;letter-spacing:-.01em;">${esc(weekId)}</div>
      </td>
      ${kpiCell(`${totalHeuresInclus.toFixed(1)} h`, hasPointages ? "Heures validées" : "Heures estimées", YELLOW)}
      ${totalGenereEurosInclus > 0 ? kpiCell(`+${fmtEuros(totalGenereEurosInclus)}`, "Généré", YELLOW) : ""}
      ${includeFinances && margeInclus.has ? kpiCell(`${margeInclus.total >= 0 ? "+" : ""}${fmtEuros(margeInclus.total)}`, "Marge de la semaine", margeInclus.total >= 0 ? "#5fbf85" : RED) : ""}
    </tr>
  </table>
  ${syntheseHTML}
  ${pointsAttentionHTML}
  ${dernierBilanHTML}
  ${chantierBlocs || `<div style="text-align:center;padding:40pt;color:${GREY};">Aucun chantier sélectionné pour cette semaine.</div>`}
  ${semaineQuiVientHTML}
  ${includeFinances ? `
  <div style="page-break-before:always;">
    <div style="font-size:13pt;font-weight:800;color:${INK};margin:0 0 4pt;">Annexe — Méthode de calcul</div>
    <div style="font-size:8.5pt;color:${GREY};margin:0 0 12pt;">Chaque indicateur du bilan, sa formule et sa source. Générée automatiquement depuis le module de calcul de l'application (les mêmes formules que la page Phasage).</div>
    ${METHODE_CALCUL.map(m => `
    <div class="methode-row" style="border-left:2.5pt solid ${LINE};padding:5pt 10pt;margin:0 0 7pt;">
      <div style="font-size:9.5pt;font-weight:800;color:${INK};">${esc(m.label)}</div>
      <div style="font-size:9pt;color:#2a2f37;line-height:1.45;margin-top:1pt;">${esc(m.formule)}</div>
      <div style="font-size:7.5pt;color:${GREY};margin-top:1pt;">Source : ${esc(m.source)}</div>
    </div>`).join("")}
  </div>` : ""}
  <div style="text-align:center;margin-top:16pt;padding-top:9pt;border-top:1pt solid ${LINE};font-size:8pt;color:#a0a5ad;">Profero Rénovation · Bilan généré le ${new Date().toLocaleDateString("fr-FR",{day:"2-digit",month:"long",year:"numeric"})}</div>
</div></body></html>`;
  };

  // ── Génère le PDF côté client (Blob) à partir du HTML stylisé ─────────────
  // html2pdf utilise html2canvas + jsPDF en interne : rendu fidèle de la mise
  // en page (couleurs, badges, sections) avec pagination automatique A4.
  const generatePDFBlob = async () => {
    const html = buildBilanHTML();
    // On crée un conteneur off-screen plutôt que d'ouvrir une nouvelle fenêtre
    // (html2pdf rend depuis un DOM existant).
    const container = document.createElement("div");
    container.style.position = "absolute";
    container.style.left = "-99999px";
    container.style.top = "0";
    container.style.width = "794px"; // largeur A4 en px (à 96 dpi)
    container.innerHTML = html;
    document.body.appendChild(container);
    // Attendre le chargement du logo
    const img = container.querySelector("img");
    if (img && !img.complete) {
      await new Promise(resolve => {
        img.onload = resolve;
        img.onerror = resolve;
        setTimeout(resolve, 2000); // safety timeout
      });
    }
    const opts = {
      // Marges plus généreuses pour éviter que le dernier bloc d'une page
      // dépasse de quelques pixels et soit visuellement coupé.
      margin:      [14, 12, 16, 12],
      filename:    `Bilan-semaine-${weekId}.pdf`,
      image:       { type: "jpeg", quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff",
                     // windowWidth fige le viewport de rendu : sinon html2canvas
                     // peut prendre une mesure du body parent et tronquer.
                     windowWidth: 794 },
      jsPDF:       { unit: "mm", format: "a4", orientation: "portrait" },
      // mode "css" + "legacy" : respecte page-break-inside:avoid en CSS et
      // détecte les éléments à cheval sur une coupure. avoid étendu à toutes
      // les sous-sections (présences, listes de tâches, remarques) pour qu'un
      // bloc ne soit jamais coupé en plein milieu.
      // avoid SANS .chantier-card NI .taches-section : une longue liste
      // (ex : Réalisé avec 30+ items) doit pouvoir se scinder pour ne pas
      // laisser de gros trous blancs en bas de page. Chaque <li> reste
      // intact donc aucune ligne de texte n'est coupée en deux.
      pagebreak:   {
        mode: ["css", "legacy"],
        avoid: [".bilan-banner", ".card-header",
                ".presence-row", ".remarque-row", "li"],
      },
    };
    try {
      const html2pdf = (await import("html2pdf.js")).default; // chargé à la demande
      const blob = await html2pdf().set(opts).from(container.querySelector(".page") || container).outputPdf("blob");
      return blob;
    } finally {
      document.body.removeChild(container);
    }
  };

  // ── Export PDF : ouvre une nouvelle fenêtre + déclenche le print natif ────
  // Pourquoi window.print() plutôt que html2pdf pour le téléchargement :
  // le navigateur fait du vrai pagination texte (pas de rastérisation) donc
  // les sauts de page sont propres, les blocs ne sont jamais coupés en plein
  // milieu et la qualité est nettement meilleure. L'utilisateur clique
  // "Enregistrer comme PDF" dans la boîte de dialogue.
  // (Pour l'envoi par mail on garde html2pdf via generatePDFBlob — il faut un
  //  Blob binaire pour l'attachement.)
  const [generatingPDF, setGeneratingPDF] = useState(false);
  const genPDFBilan = () => {
    try {
      const html = buildBilanHTML();
      const w = window.open("", "_blank", "width=900,height=700");
      if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
      w.document.title = `Bilan-semaine-${weekId}`;
      w.document.write(html);
      w.document.close();
      // Attend le chargement du logo avant d'ouvrir le print, sinon il manque
      // dans la prévisualisation.
      w.onload = () => setTimeout(() => { w.focus(); w.print(); }, 350);
    } catch (e) {
      alert("Erreur génération PDF : " + (e.message || e));
    }
  };

  // ── Envoi par mail avec PDF en pièce jointe ───────────────────────────────
  const [showEmail, setShowEmail]   = useState(false);
  const [emailTo, setEmailTo]       = useState("suivi.chantier@groupe-profero.com, loris.bessonneau@groupe-profero.com");
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatus, setEmailStatus]   = useState(null);

  // Convertit un Blob en base64 (sans le préfixe "data:...;base64,")
  const blobToBase64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => {
      const result = r.result || "";
      const idx = String(result).indexOf("base64,");
      resolve(idx >= 0 ? String(result).slice(idx + 7) : String(result));
    };
    r.onerror = reject;
    r.readAsDataURL(blob);
  });

  const sendBilanEmail = async () => {
    const destinataires = emailTo.split(",").map(s => s.trim()).filter(Boolean);
    if (destinataires.length === 0) { setEmailStatus({ ok: false, msg: "Renseigne au moins un destinataire." }); return; }
    setEmailSending(true);
    setEmailStatus(null);
    try {
      const blob = await generatePDFBlob();
      const base64 = await blobToBase64(blob);
      const filename = `Bilan-semaine-${weekId}.pdf`;
      // Corps du mail léger qui annonce la pj
      const intro = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;color:#1a1f2e;">
        <h2 style="color:#1a1f2e;margin-bottom:8px;">Bilan de la semaine ${weekId}</h2>
        <p style="color:#555;font-size:14px;line-height:1.5;margin-bottom:14px;">
          Bonjour,<br><br>
          Veuillez trouver ci-joint le bilan détaillé de la semaine au format PDF.
          Le document contient le récap par chantier, les progressions hebdo, et les heures cumulées.
        </p>
        <p style="color:#888;font-size:12px;margin-top:18px;">Profero Rénovation · Envoyé automatiquement depuis Profero App</p>
      </div>`;
      const res = await envoyerEmailApi({
        to: destinataires,
        subject: `Bilan de la semaine ${weekId} — Profero Rénovation`,
        html: intro,
        attachments: [{ filename, content: base64 }],
      }, { source: "bilan-semaine" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setEmailStatus({ ok: true, msg: `Envoyé à ${destinataires.length} destinataire${destinataires.length > 1 ? "s" : ""} avec le PDF en pièce jointe.` });
      setTimeout(() => { setShowEmail(false); setEmailStatus(null); }, 2200);
    } catch (e) {
      setEmailStatus({ ok: false, msg: e.message || "Erreur d'envoi" });
    }
    setEmailSending(false);
  };

  // ── Chargement des pointages : l'étape n'est pas encore décidée ─────────────
  if (etape === null) {
    return (
      <div style={{ display:"flex", alignItems:"center", justifyContent:"center", padding:60 }}>
        <style>{`@keyframes bilanspin{to{transform:rotate(360deg)}}`}</style>
        <div style={{ background:T.surface, borderRadius:14, padding:"20px 28px",
          border:`1px solid ${T.border}`, color:T.textSub, fontSize:14, display:"flex", alignItems:"center", gap:10 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" style={{animation:"bilanspin 1s linear infinite"}}>
            <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="30 70"/>
          </svg>
          Chargement des heures validées…
        </div>
      </div>
    );
  }

  // ── Écran saisie heures (étape 1) ────────────────────────────────────────────
  if (etape === "saisie") {
    return (
      <div style={{ display:"flex", justifyContent:"center" }}>
        <div style={{ background:T.modal, borderRadius:18, width:"100%", maxWidth:580,
          display:"flex", flexDirection:"column", overflow:"hidden",
          border:`1px solid ${T.border}`, minHeight:0 }}>
          <div style={{ background:"linear-gradient(135deg,#1a1f2e,#252b3d)",
            padding:"20px 24px", borderBottom:`2px solid ${T.accent}`, flexShrink:0 }}>
            <div style={{ fontSize:11, fontWeight:700, letterSpacing:3, textTransform:"uppercase", color:T.accent, marginBottom:4 }}>Étape 1 / 2</div>
            <div style={{ fontSize:20, fontWeight:800, color:"#fff", marginBottom:6 }}>Répartition des heures</div>
            <div style={{ fontSize:13, color:"rgba(255,255,255,0.5)", lineHeight:1.5 }}>
              Ces ouvriers étaient planifiés sur plusieurs chantiers le même jour. Indique combien d'heures ils ont passé sur chaque chantier.
            </div>
          </div>
          <div style={{ flex:1, overflowY:"auto", padding:"20px 24px", display:"flex", flexDirection:"column", gap:20, minHeight:0 }}>
            {conflits.map((c, idx) => {
              const total = c.chantierIds.reduce((s, cid) => s + getSaisi(c.jour, c.ouvrier, cid), 0);
              const ecart = parseFloat((c.heuresJour - total).toFixed(2));
              const ok = Math.abs(ecart) < 0.05;
              return (
                <div key={idx} style={{ background:T.surface,
                  border:`1px solid ${ok ? T.border : "rgba(224,92,92,0.4)"}`, borderRadius:12, padding:"16px 18px" }}>
                  <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
                    <div style={{ background:"rgba(255,194,0,0.15)", border:"1px solid rgba(255,194,0,0.3)",
                      borderRadius:6, padding:"3px 10px", fontSize:12, fontWeight:700, color:T.accent }}>{c.jour}</div>
                    <div style={{ fontSize:15, fontWeight:800, color:"#e8eaf0" }}>👷 {c.ouvrier}</div>
                    <div style={{ fontSize:12, color:T.textMuted }}>({c.heuresJour}h dans la journée)</div>
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                    {c.chantierIds.map(cid => {
                      const ch = chantiers.find(x => x.id === cid);
                      const val = heuresSaisies[c.jour]?.[c.ouvrier]?.[cid] ?? c.heures[cid];
                      return (
                        <div key={cid} style={{ display:"flex", alignItems:"center", gap:12 }}>
                          <div style={{ display:"flex", alignItems:"center", gap:8, flex:1, minWidth:0 }}>
                            <div style={{ width:10, height:10, borderRadius:3, background:ch?.couleur||"#5b8af5", flexShrink:0 }}/>
                            <div style={{ fontSize:13, fontWeight:700, color:"#e8eaf0", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                              {ch?.nom || cid}
                            </div>
                          </div>
                          <div style={{ display:"flex", alignItems:"center", gap:6, flexShrink:0 }}>
                            <InputNombre min={0} max={c.heuresJour} valeur={val}
                              onValeur={n => setH(c.jour, c.ouvrier, cid, n || 0)} vide={0}
                              style={{ width:68, background:T.fieldBg||"#1a1d28",
                                border:`1.5px solid ${ok ? T.border : "rgba(224,92,92,0.5)"}`,
                                borderRadius:8, padding:"7px 10px", color:"#e8eaf0",
                                fontFamily:"inherit", fontSize:15, fontWeight:700,
                                textAlign:"center", outline:"none" }}/>
                            <span style={{ fontSize:13, color:T.textMuted }}>h</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ marginTop:12, paddingTop:10, borderTop:`1px solid ${T.border}`,
                    display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                    <span style={{ fontSize:12, color:T.textMuted }}>Total saisi</span>
                    <span style={{ fontSize:14, fontWeight:800,
                      color: ok ? "#50c878" : Math.abs(ecart)<1 ? T.accent : "#e05c5c" }}>
                      {total.toFixed(1)}h / {c.heuresJour}h
                      {ok ? " ✓" : ecart>0 ? ` (${ecart.toFixed(1)}h restantes)` : ` (dépassement de ${Math.abs(ecart).toFixed(1)}h)`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ padding:"16px 24px", borderTop:`1px solid ${T.border}`,
            display:"flex", justifyContent:"flex-end", gap:10, flexShrink:0 }}>
            <button onClick={() => setEtape("bilan")} style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: T.accent, border: "none",
              borderRadius: 10, padding: "10px 22px", color: "#111",
              fontFamily: "inherit", fontSize: 14, fontWeight: 800, cursor: "pointer",
            }}>
              Voir le bilan
              <Icon as={ArrowRight} size={14}/>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Saisie blocages / semaine suivante ───────────────────────────────────────
  // Chantiers présents dans le bilan de la semaine (pour les menus déroulants).
  const chantierOptions = Object.entries(parChantier).map(([cId, grp]) => ({ id: cId, nom: grp.nom }));

  const addBlocage = () => updateExtras(prev => ({
    ...prev,
    blocages: [...prev.blocages, {
      chantier_id:  chantierOptions[0]?.id  || "",
      chantier_nom: chantierOptions[0]?.nom || "",
      texte:  "",
      statut: "info",
    }],
  }));
  const updateBlocage = (idx, patch) => updateExtras(prev => ({
    ...prev,
    blocages: prev.blocages.map((b, i) => i === idx ? { ...b, ...patch } : b),
  }));
  const removeBlocage = (idx) => updateExtras(prev => ({
    ...prev,
    blocages: prev.blocages.filter((_, i) => i !== idx),
  }));

  // Ajoute une suggestion détectée comme blocage pré-rempli (statut "info").
  const ajouterSuggestion = (s) => updateExtras(prev => ({
    ...prev,
    blocages: [...prev.blocages, {
      chantier_id:  s.chantier_id,
      chantier_nom: s.chantier_nom,
      texte:  `${s.texte} — en cours depuis ${s.semaines} semaines`,
      statut: "info",
    }],
  }));
  // Suggestions non encore reprises dans les blocages (dédup par préfixe texte).
  const suggestionsVisibles = suggestions.filter(s =>
    !(bilanExtras.blocages || []).some(b => b.chantier_id === s.chantier_id && normTexteBilan(b.texte).startsWith(s.normKey))
  );

  const addPoint = () => updateExtras(prev => ({
    ...prev,
    semaineSuivante: [...prev.semaineSuivante, {
      chantier_id:  chantierOptions[0]?.id  || "",
      chantier_nom: chantierOptions[0]?.nom || "",
      texte: "",
    }],
  }));
  const updatePoint = (idx, patch) => updateExtras(prev => ({
    ...prev,
    semaineSuivante: prev.semaineSuivante.map((p, i) => i === idx ? { ...p, ...patch } : p),
  }));
  const removePoint = (idx) => updateExtras(prev => ({
    ...prev,
    semaineSuivante: prev.semaineSuivante.filter((_, i) => i !== idx),
  }));


  // ── Bilan (étape 2) ──────────────────────────────────────────────────────────
  return (
    <div className="bilan-wrap" style={{ display:"flex", justifyContent:"center" }}>
      <style>{`
        @media(max-width:767px){
          .bilan-page .bilan-header{flex-direction:column;align-items:stretch!important;padding:14px 16px!important;gap:10px}
          .bilan-page .bilan-header > div:first-child > div:nth-child(2){font-size:18px!important}
          .bilan-page .bilan-header-actions{display:flex!important;gap:8px;flex-wrap:wrap}
          .bilan-page .bilan-header-actions > div{flex:1}
          .bilan-page .bilan-header-actions button{flex:1 1 100%}
          /* Téléphone (projet appli mobile bureau, tâche 8) : cibles au doigt,
             marges réduites, textes lisibles, fenêtres qui tiennent dans l'écran. */
          .bilan-page .bilan-nav-semaine{width:40px!important;height:40px!important}
          .bilan-page .bilan-corps{padding:14px 12px!important}
          .bilan-page .bilan-fiche-corps{padding:12px!important}
          .bilan-page .bilan-tactile{min-height:40px!important}
          .bilan-page .bilan-icone{width:40px!important;height:40px!important}
          .bilan-page .bilan-case{width:22px!important;height:22px!important}
          .bilan-page .bilan-corps input:not([type=checkbox]),
          .bilan-page .bilan-corps select,
          .bilan-page .bilan-corps textarea,
          .bilan-modale input,
          .bilan-modale textarea{font-size:16px!important}
          .bilan-page .bilan-corps [style*="font-size: 10px"],
          .bilan-page .bilan-corps [style*="font-size: 10.5px"],
          .bilan-page .bilan-corps [style*="font-size: 11px"],
          .bilan-page .bilan-corps [style*="font-size: 11.5px"],
          .bilan-page .bilan-header [style*="font-size: 10px"],
          .bilan-page .bilan-header [style*="font-size: 11px"],
          .bilan-modale [style*="font-size: 11px"]{font-size:12px!important}
          .bilan-modale{max-height:calc(100dvh - 24px)!important;overflow-y:auto!important}
          .bilan-modale-fond{padding:12px!important}
          .bilan-modale-pied{flex-wrap:wrap}
          .bilan-modale-pied button{flex:1 1 140px;min-height:44px}
        }
      `}</style>
      <div style={{ background:T.modal, borderRadius:18, width:"100%", maxWidth:900,
        overflow:"hidden", display:"flex", flexDirection:"column",
        border:`1px solid ${T.border}`, minHeight:0
      }}>

        {/* Header */}
        <div className="bilan-header" style={{ background:"linear-gradient(135deg,#1a1f2e,#252b3d)",
          padding:"22px 28px", display:"flex", alignItems:"center",
          justifyContent:"space-between", borderBottom:`2px solid ${T.accent}`, flexShrink:0 }}>
          <div>
            <div style={{ fontSize:11, fontWeight:700, letterSpacing:3, textTransform:"uppercase", color:T.accent, marginBottom:4 }}>Bilan de la semaine</div>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <button onClick={onPrevWeek} title="Semaine précédente" aria-label="Semaine précédente" className="bilan-nav-semaine" style={{
                background:"rgba(255,255,255,0.08)", border:"none", borderRadius:8,
                width:30, height:30, cursor:"pointer", color:"#fff",
                display:"inline-flex", alignItems:"center", justifyContent:"center" }}>
                <Icon as={ChevronLeft} size={16}/>
              </button>
              <div style={{ fontSize:24, fontWeight:800, color:"#fff" }}>{weekId}</div>
              <button onClick={onNextWeek} title="Semaine suivante" aria-label="Semaine suivante" className="bilan-nav-semaine" style={{
                background:"rgba(255,255,255,0.08)", border:"none", borderRadius:8,
                width:30, height:30, cursor:"pointer", color:"#fff",
                display:"inline-flex", alignItems:"center", justifyContent:"center" }}>
                <Icon as={ChevronRight} size={16}/>
              </button>
            </div>
          </div>
          <div className="bilan-header-actions" style={{ display:"flex", gap:20, alignItems:"center" }}>
            <div style={{ textAlign:"center" }}>
              <div style={{ fontSize:28, fontWeight:800, color:T.accent }}>{totalHeures.toFixed(1)}h</div>
              <div style={{ fontSize:11, color:"rgba(255,255,255,0.4)", textTransform:"uppercase", letterSpacing:1 }}
                title={hasPointages ? "Somme des pointages validés en fin de journée" : "Estimation depuis le planning (aucun pointage validé cette semaine), absences des ouvriers déduites"}>
                {hasPointages ? "Heures validées" : "Heures estimées"}
              </div>
              {!hasPointages && absences && !absences.ok && (
                <div style={{ fontSize:10, color:"#f5a623", marginTop:2 }}>absences non vérifiées</div>
              )}
            </div>
            {totalGenereEuros > 0 && (
              <div style={{ textAlign:"center" }} title="Somme des progressions hebdo × prix vendu de chaque chantier">
                <div style={{ fontSize:28, fontWeight:800, color:"#f5c400" }}>+{totalGenereEuros.toLocaleString("fr-FR")} €</div>
                <div style={{ fontSize:11, color:"rgba(255,255,255,0.4)", textTransform:"uppercase", letterSpacing:1 }}>Généré semaine</div>
              </div>
            )}
            {includeFinances && margeSemaineTotaux.has && (
              <div style={{ textAlign:"center" }} title="Marge de la semaine : marge à l'avancement en fin de semaine − marge à l'avancement en début de semaine (production de la semaine − main-d'œuvre pointée − matériaux imputés à l'avancement − frais généraux), tous chantiers du bilan (y compris ceux qui ont coûté sans avancer). Détail par chantier dans chaque fiche.">
                <div style={{ fontSize:28, fontWeight:800, color: margeSemaineTotaux.total >= 0 ? "#50c878" : "#e15a5a" }}>
                  {margeSemaineTotaux.total >= 0 ? "+" : ""}{margeSemaineTotaux.total.toLocaleString("fr-FR")} €
                </div>
                <div style={{ fontSize:11, color:"rgba(255,255,255,0.4)", textTransform:"uppercase", letterSpacing:1 }}>Marge de la semaine</div>
                {libelleCoutsNonComptes(margeSemaineTotaux) && (
                  <div style={{ fontSize:10, color:"#f5a623", marginTop:2 }}>{libelleCoutsNonComptes(margeSemaineTotaux)}</div>
                )}
              </div>
            )}
            <button onClick={()=>setShowNotes(true)} disabled={generatingDoc}
              style={{ background: draftStatus==="ok" ? "rgba(80,200,120,0.85)" : generatingDoc ? "rgba(255,255,255,0.1)" : "rgba(91,138,245,0.85)",
                border:"none", borderRadius:10, padding:"0 16px", height:40,
                cursor: generatingDoc ? "wait" : "pointer", fontSize:13, fontWeight:700,
                color:"#fff", display:"flex", alignItems:"center", gap:7, whiteSpace:"nowrap",
                opacity: generatingDoc ? 0.7 : 1 }}>
              {generatingDoc ? (
                <>
                  <Icon as={RefreshCw} size={13}/> Génération…
                </>
              ) : draftStatus === "ok" ? (
                <>
                  <Icon as={Check} size={13}/> Téléchargé
                </>
              ) : draftStatus === "error" ? (
                <>
                  <Icon as={X} size={13}/> Erreur
                </>
              ) : (
                <>
                  <Icon as={FileDown} size={14}/> Word
                </>
              )}
            </button>
            <button onClick={genPDFBilan} disabled={generatingPDF || nbSelectionnes === 0}
              title={nbSelectionnes === 0 ? "Coche au moins un chantier dans la liste" : "Télécharger le PDF"}
              className="cr-export-btn"
              style={{ background: (generatingPDF || nbSelectionnes === 0) ? "rgba(255,255,255,0.1)" : "rgba(245,196,0,0.92)",
                border:"none", borderRadius:10, padding:"0 16px", height:40,
                cursor: generatingPDF ? "wait" : nbSelectionnes === 0 ? "not-allowed" : "pointer", fontSize:13, fontWeight:700,
                color: (generatingPDF || nbSelectionnes === 0) ? "#fff" : "#1a1a1a",
                opacity: nbSelectionnes === 0 ? 0.6 : 1,
                display:"flex", alignItems:"center", gap:7, whiteSpace:"nowrap" }}>
              {generatingPDF ? <><Icon as={RefreshCw} size={13}/> Génération…</> : <><Icon as={FileDown} size={14}/> PDF{nbSelectionnes > 0 ? ` (${nbSelectionnes})` : ""}</>}
            </button>
            <button onClick={copierResumeEmail}
              title="Copier un résumé en texte à coller dans un e-mail (le PDF se joint séparément)"
              style={{ background: copieEmail === "ok" ? "rgba(80,200,120,0.85)" : copieEmail === "erreur" ? "rgba(239,68,68,0.85)" : "rgba(255,255,255,0.10)",
                border:"none", borderRadius:10, padding:"0 16px", height:40, cursor:"pointer",
                fontSize:13, fontWeight:700, color:"#fff", display:"flex", alignItems:"center", gap:7, whiteSpace:"nowrap" }}>
              {copieEmail === "ok" ? <><Icon as={Check} size={13}/> Copié</>
                : copieEmail === "erreur" ? <><Icon as={X} size={13}/> Copie refusée</>
                : <><Icon as={MessageSquare} size={14}/> Copier le résumé e-mail</>}
            </button>
            <button onClick={() => { setShowEmail(true); setEmailStatus(null); }}
              disabled={nbSelectionnes === 0}
              title={nbSelectionnes === 0 ? "Coche au moins un chantier dans la liste" : "Envoyer le bilan par mail"}
              style={{ background: nbSelectionnes === 0 ? "rgba(255,255,255,0.1)" : "rgba(91,138,245,0.92)",
                border:"none", borderRadius:10, padding:"0 16px", height:40,
                cursor: nbSelectionnes === 0 ? "not-allowed" : "pointer", fontSize:13, fontWeight:700, color:"#fff",
                opacity: nbSelectionnes === 0 ? 0.6 : 1,
                display:"flex", alignItems:"center", gap:7, whiteSpace:"nowrap" }}>
              ✉ Mail
            </button>
          </div>
        </div>

        {/* Modale envoi mail */}
        {showEmail && (
          <div className="bilan-modale-fond" style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.7)", zIndex:700,
            display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={() => setShowEmail(false)}>
            <div className="bilan-modale" style={{ background:"#1e2336", borderRadius:16, width:"100%", maxWidth:520,
              border:"1px solid rgba(255,255,255,0.12)", boxShadow:"0 24px 60px rgba(0,0,0,0.6)",
              display:"flex", flexDirection:"column", overflow:"hidden" }} onClick={e => e.stopPropagation()}>
              <div style={{ padding:"20px 24px", borderBottom:"1px solid rgba(255,255,255,0.08)" }}>
                <div style={{ fontSize:18, fontWeight:800, color:"#e8eaf0", marginBottom:6 }}>✉️ Envoyer le bilan par mail</div>
                <div style={{ fontSize:13, color:"#5b6a8a", lineHeight:1.5 }}>
                  Le bilan stylisé est envoyé directement dans le corps du mail (pas de pièce jointe à ouvrir).
                  Compatible avec tous les clients mail et mobiles.
                </div>
              </div>
              <div style={{ padding:"20px 24px" }}>
                <label style={{ fontSize:11, fontWeight:700, color:"#9aa5c0", textTransform:"uppercase", letterSpacing:1, marginBottom:6, display:"block" }}>Destinataires (séparés par virgule)</label>
                <input value={emailTo} onChange={e => setEmailTo(e.target.value)} disabled={emailSending}
                  placeholder="nom@exemple.com, autre@exemple.com"
                  style={{ width:"100%", background:"rgba(255,255,255,0.05)", border:"1.5px solid rgba(255,255,255,0.12)",
                    borderRadius:10, padding:"11px 14px", color:"#e8eaf0", fontFamily:"inherit",
                    fontSize:13, outline:"none", boxSizing:"border-box" }}/>
                {emailStatus && (
                  <div style={{ marginTop:12, padding:"10px 14px", borderRadius:8,
                    background: emailStatus.ok ? "rgba(80,200,120,0.15)" : "rgba(225,90,90,0.15)",
                    border: `1px solid ${emailStatus.ok ? "rgba(80,200,120,0.4)" : "rgba(225,90,90,0.4)"}`,
                    color: emailStatus.ok ? "#50c878" : "#e15a5a", fontSize:13, fontWeight:600 }}>
                    {emailStatus.ok ? "✓ " : "⚠ "}{emailStatus.msg}
                  </div>
                )}
              </div>
              <div className="bilan-modale-pied" style={{ padding:"16px 24px", borderTop:"1px solid rgba(255,255,255,0.08)",
                display:"flex", gap:10, justifyContent:"flex-end" }}>
                <button onClick={() => setShowEmail(false)} disabled={emailSending} style={{
                  background:"transparent", border:"1px solid rgba(255,255,255,0.15)",
                  borderRadius:10, padding:"10px 20px", color:"#9aa5c0",
                  fontFamily:"inherit", fontSize:14, cursor:"pointer"
                }}>Annuler</button>
                <button onClick={sendBilanEmail} disabled={emailSending} style={{
                  background: emailSending ? "rgba(255,255,255,0.1)" : "rgba(91,138,245,0.9)",
                  border:"none", borderRadius:10, padding:"10px 24px", color:"#fff",
                  fontFamily:"inherit", fontSize:14, fontWeight:800, cursor: emailSending ? "wait" : "pointer"
                }}>{emailSending ? "Envoi…" : "✉ Envoyer"}</button>
              </div>
            </div>
          </div>
        )}

        {/* Modale notes libres */}
        {showNotes&&(
          <div className="bilan-modale-fond" style={{
            position:"fixed", inset:0, background:"rgba(0,0,0,0.7)", zIndex:700,
            display:"flex", alignItems:"center", justifyContent:"center", padding:16
          }} onClick={()=>setShowNotes(false)}>
            <div className="bilan-modale" style={{
              background:"#1e2336", borderRadius:16, width:"100%", maxWidth:560,
              border:"1px solid rgba(255,255,255,0.12)", boxShadow:"0 24px 60px rgba(0,0,0,0.6)",
              display:"flex", flexDirection:"column", overflow:"hidden"
            }} onClick={e=>e.stopPropagation()}>
              {/* Header */}
              <div style={{padding:"20px 24px", borderBottom:"1px solid rgba(255,255,255,0.08)"}}>
                <div style={{fontSize:18, fontWeight:800, color:"#e8eaf0", marginBottom:6}}>
                  📝 Enrichir le compte rendu
                </div>
                <div style={{fontSize:13, color:"#5b6a8a", lineHeight:1.6}}>
                  Ajoute ici toutes les précisions que tu veux inclure dans le document :
                  contexte supplémentaire, corrections, points importants, instructions de mise en forme…
                  Ces notes seront transmises à la génération du .docx.
                </div>
              </div>
              {/* Zone texte */}
              <div style={{padding:"20px 24px"}}>
                <textarea
                  value={notesLibres}
                  onChange={e=>setNotesLibres(e.target.value)}
                  placeholder={`Exemple :
- Le chantier LOU a pris du retard à cause des livraisons
- Mettre en avant la bonne avancée sur ARTHUR
- Le vélux a été posé mais avec difficulté, mentionner que c'est soldé
- Ajouter une mention sur les malfaçons corrigées`}
                  autoFocus
                  style={{
                    width:"100%", minHeight:180, background:"rgba(255,255,255,0.05)",
                    border:"1.5px solid rgba(255,255,255,0.12)", borderRadius:10,
                    padding:"14px 16px", color:"#e8eaf0", fontFamily:"inherit",
                    fontSize:14, lineHeight:1.7, resize:"vertical", outline:"none",
                    boxSizing:"border-box"
                  }}
                />
                <div style={{fontSize:11, color:"#5b6a8a", marginTop:8}}>
                  Laisse vide pour générer le document sans notes supplémentaires.
                </div>
              </div>
              {/* Footer */}
              <div className="bilan-modale-pied" style={{
                padding:"16px 24px", borderTop:"1px solid rgba(255,255,255,0.08)",
                display:"flex", gap:10, justifyContent:"flex-end"
              }}>
                <button onClick={()=>setShowNotes(false)} style={{
                  background:"transparent", border:"1px solid rgba(255,255,255,0.15)",
                  borderRadius:10, padding:"10px 20px", color:"#9aa5c0",
                  fontFamily:"inherit", fontSize:14, cursor:"pointer"
                }}>Annuler</button>
                <button onClick={()=>{ setShowNotes(false); genererDocx(); }} style={{
                  background:"rgba(91,138,245,0.9)", border:"none",
                  borderRadius:10, padding:"10px 24px", color:"#fff",
                  fontFamily:"inherit", fontSize:14, fontWeight:800, cursor:"pointer"
                }}>📄 Générer le .docx</button>
              </div>
            </div>
          </div>
        )}

        {/* Corps */}
        <div className="bilan-corps" style={{ flex:1, overflowY:"auto", padding:"20px 28px", display:"flex", flexDirection:"column", gap:16, minHeight:0 }}>
          {Object.keys(parChantier).length === 0 && (
            <div style={{ textAlign:"center", padding:"40px 0", color:T.textMuted, fontSize:15 }}>
              Aucun compte rendu pour cette semaine.
            </div>
          )}

          {/* ── Points d'attention automatiques (étape 5) — en tête de page ── */}
          {pointsAttention.length > 0 && (
            <div style={{ background:"rgba(245,166,35,0.08)", border:"1px solid rgba(245,166,35,0.35)",
              borderRadius:14, padding:"14px 18px", flexShrink:0 }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:8, marginBottom:10 }}>
                <span style={{ fontSize:15, fontWeight:800, color:T.text, display:"inline-flex", alignItems:"center", gap:8 }}>
                  <Icon as={AlertTriangle} size={15} color="#f5a623"/>
                  Points d'attention
                </span>
                <span style={{ fontSize:12, color:T.textMuted }}>
                  Détectés automatiquement · clique pour ouvrir le chantier · « + » pour pré-remplir un blocage
                </span>
              </div>
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                {pointsAttention.map((pt, i) => (
                  <div key={i} style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
                    <div onClick={() => deplierChantier(pt.cId)}
                      style={{ flex:"1 1 260px", minWidth:0, fontSize:12.5, color:T.textSub, lineHeight:1.45, cursor:"pointer" }}>
                      <strong style={{ color:T.text }}>{pt.nom}</strong> · {pt.message}
                    </div>
                    {pointsProposables.includes(pt) && (
                      <button className="bilan-tactile" onClick={() => ajouterPointAuxBlocages(pt)}
                        title="Pré-remplir un blocage avec ce point (tu peux l'éditer ensuite)"
                        style={{ background:"transparent", border:"1px solid rgba(245,166,35,0.5)", borderRadius:8,
                          padding:"4px 10px", color:"#e0a020", fontFamily:"inherit", fontSize:11.5, fontWeight:700,
                          cursor:"pointer", whiteSpace:"nowrap", flexShrink:0 }}>
                        + Blocage
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Points d'attention : consommation sans avancement (chantier 07) ── */}
          {/* Toujours rendue, même vide : une absence de dérive est une
              information à part entière, on ne masque pas la section. */}
          <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 18px", flexShrink:0 }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:8, marginBottom:10 }}>
              <span style={{ fontSize:15, fontWeight:800, color:T.text, display:"inline-flex", alignItems:"center", gap:8 }}>
                <Icon as={AlertTriangle} size={15} color="#f5a623"/>
                Points d'attention · dérives financières
              </span>
              <span style={{ fontSize:12, color:T.textMuted }}>
                {weekIdPrecedent ? `${weekId} comparé à ${weekIdPrecedent}` : "Semaine précédente indéterminée"}
              </span>
            </div>

            {!snapshotsCharges ? (
              /* Requête en cours : on ne conclut rien. */
              <div style={{ fontSize:12.5, color:T.textMuted, lineHeight:1.5, fontStyle:"italic" }}>
                Lecture des relevés journaliers…
              </div>
            ) : etatAttention.statut === ETAT_RELEVE_ABSENT ? (
              /* Cas c : pas encore de relevé. Ton NEUTRE, surtout pas vert —
                 on ne sait pas, ce n'est pas une bonne nouvelle. */
              <div style={{ display:"flex", gap:9, alignItems:"flex-start", padding:"10px 12px", borderRadius:10,
                background:T.card, border:`1px dashed ${T.border}`, fontSize:12.5, color:T.textSub, lineHeight:1.5 }}>
                <Icon as={Clock} size={15} color={T.textMuted} style={{ flexShrink:0, marginTop:1 }}/>
                <span>{etatAttention.message}</span>
              </div>
            ) : etatAttention.statut !== ETAT_DERIVES ? (
              /* Cas a : relevé présent, rien à signaler. */
              <div style={{ fontSize:12.5, color:T.textSub, lineHeight:1.5 }}>
                {etatAttention.message}
              </div>
            ) : (
              <div style={{ display:"flex", flexDirection:"column", gap:7 }}>
                {pointsAttentionAffiches.map(l => {
                  // Étiquette seulement si le suivi est prouvable (3 semaines).
                  const etiquette = libelleSuiviV1(l);
                  const motifs = libelleMotifsV1(l);
                  const nouveau = l.statut === "nouveau";
                  return (
                    <div key={l.chantier_id}
                      onClick={() => deplierChantier(l.chantier_id)}
                      style={{ background:"rgba(245,166,35,0.08)", border:"1px solid rgba(245,166,35,0.35)", borderRadius:10,
                        padding:"9px 12px", cursor:"pointer" }}>
                      <div style={{ display:"flex", alignItems:"baseline", gap:8, flexWrap:"wrap" }}>
                        <div style={{ flex:"1 1 260px", minWidth:0, fontSize:12.5, color:T.text, lineHeight:1.45, fontWeight:600 }}>
                          {libellePointAttentionV1(l)}
                        </div>
                        {etiquette && (
                          <span style={{ flexShrink:0, padding:"2px 8px", borderRadius:999, fontSize:10.5, fontWeight:800,
                            whiteSpace:"nowrap",
                            color: nouveau ? "#e0a020" : "#ef4444",
                            background: nouveau ? "rgba(245,166,35,0.16)" : "rgba(239,68,68,0.12)",
                            border: `1px solid ${nouveau ? "rgba(245,166,35,0.45)" : "rgba(239,68,68,0.35)"}` }}>
                            {etiquette}
                          </span>
                        )}
                        {motifs && (
                          <span style={{ flexShrink:0, padding:"2px 8px", borderRadius:999, fontSize:10.5, fontWeight:700,
                            whiteSpace:"nowrap", color:T.textMuted, background:T.card, border:`1px solid ${T.border}` }}>
                            {motifs}
                          </span>
                        )}
                      </div>
                      {l.explication && (
                        <div style={{ marginTop:3, fontSize:11.5, color:T.textMuted, lineHeight:1.4 }}>
                          {l.explication}
                        </div>
                      )}
                    </div>
                  );
                })}
                {pointsAttentionConso.lignes.length > pointsAttentionAffiches.length && (
                  <div style={{ fontSize:11.5, color:T.textMuted }}>
                    + {pointsAttentionConso.lignes.length - pointsAttentionAffiches.length} autre
                    {pointsAttentionConso.lignes.length - pointsAttentionAffiches.length > 1 ? "s" : ""} chantier
                    {pointsAttentionConso.lignes.length - pointsAttentionAffiches.length > 1 ? "s" : ""} dans le même cas
                    (seules les {MAX_POINTS_ATTENTION_AFFICHES} dérives les plus coûteuses sont détaillées).
                  </div>
                )}
              </div>
            )}

            {/* Pas de vert ici : une dérive qui s'arrête n'est pas une bonne
                nouvelle, l'argent perdu ne revient pas. Ton neutre. */}
            {suiviAttention.resolus.length > 0 && (
              <div style={{ marginTop:9, padding:"8px 11px", borderRadius:10, background:T.card,
                border:`1px solid ${T.border}`, fontSize:12, color:T.textSub, lineHeight:1.45 }}>
                {libelleDerivesArreteesV1(suiviAttention.resolus)}
              </div>
            )}

            <div style={{ marginTop:9, fontSize:11, color:T.textMuted, lineHeight:1.45 }}>
              {/* Message d'historique inutile quand le relevé de la semaine
                  manque : le message neutre ci-dessus dit déjà l'essentiel. */}
              {snapshotsCharges && etatAttention.statut !== ETAT_RELEVE_ABSENT && !suiviAttention.suiviDisponible && (
                <><strong>Pas encore assez d'historique pour dire ce qui est nouveau</strong> — il faut trois semaines
                de relevés consécutifs. Les dérives sont affichées, sans étiquette.<br/></>
              )}
              Détections automatiques, du dernier relevé de la semaine précédente au dernier relevé de cette semaine :
              <strong> marge probable en baisse</strong> de plus de {pointsAttentionConso.seuils.alerteBaisseMargeProbableEuros} € (avec les lots responsables),
              <strong> lot en dérive</strong> au-delà de ×{String(pointsAttentionConso.seuils.alerteDeriveLotRatio).replace(".", ",")} à partir de {pointsAttentionConso.seuils.alerteDeriveLotAvancementPct} % d'avancement,
              <strong> heures sans lot</strong> au-delà de {pointsAttentionConso.seuils.alerteSansLotPct} %,
              <strong> production par heure aberrante</strong> (plus de {String(pointsAttentionConso.seuils.alerteProductionHeureFacteur).replace(".", ",")} × la production par heure vendue),
              <strong> dépassement d'enveloppe matériaux</strong> et <strong>consommation sans avancement</strong>.
              Seuils réglables dans Réglages ; chantiers repris exclus. Chiffres repris tels quels des relevés journaliers — aucun recalcul.
            </div>
          </div>

          {/* ── Rappel du dernier bilan enregistré (lecture seule, chantier 07) ── */}
          {/* Rien n'est affiché s'il n'existe aucun bilan antérieur : on ne
              montre pas une section vide pour une saisie qui n'a jamais eu lieu. */}
          {dernierBilan && (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 18px", flexShrink:0 }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:8, marginBottom:10 }}>
                <span style={{ fontSize:15, fontWeight:800, color:T.text }}>
                  Signalé au dernier bilan (semaine {fmtSemaineCourte(dernierBilan.weekId)})
                </span>
                <span style={{ fontSize:12, color:T.textMuted }}>Lecture seule · avancement d'aujourd'hui en face</span>
              </div>
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                {dernierBilan.blocages.map((b, i) => {
                  const av = avancementActuelDe(b.chantier_id);
                  return (
                    <div key={`${b.chantier_id}-${i}`} style={{ display:"flex", gap:10, alignItems:"baseline", flexWrap:"wrap",
                      background:T.card, border:`1px solid ${T.border}`, borderRadius:10, padding:"8px 12px" }}>
                      <strong style={{ fontSize:12.5, color:T.text }}>{b.chantier_nom || b.chantier_id || "—"}</strong>
                      <span style={{ fontSize:11.5, fontWeight:800, color:av == null ? T.textMuted : T.accent, whiteSpace:"nowrap" }}>
                        {av == null ? "avancement inconnu" : `${av} % aujourd'hui`}
                      </span>
                      <span style={{ flex:"1 1 240px", minWidth:0, fontSize:12, color:T.textSub, lineHeight:1.4 }}>{b.texte}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Blocages & arbitrages (saisie conducteur) ────────────────────── */}
          {chantierOptions.length > 0 && (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 18px", flexShrink:0 }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:8, marginBottom: bilanExtras.blocages.length ? 12 : 10 }}>
                <div style={{ display:"inline-flex", alignItems:"center", gap:8 }}>
                  <span style={{ fontSize:15, fontWeight:800, color:T.text }}>⚠ Blocages &amp; arbitrages</span>
                </div>
                <div style={{ fontSize:12, color:T.textMuted }}>Points à remonter à la hiérarchie</div>
              </div>

              {suggestionsVisibles.length > 0 && (
                <div style={{ background:"rgba(245,166,35,0.10)", border:"1px solid rgba(245,166,35,0.35)",
                  borderRadius:10, padding:"11px 13px", marginBottom:12 }}>
                  <div style={{ fontSize:12, fontWeight:800, color:"#e0a020", marginBottom:8, display:"flex", alignItems:"center", gap:6 }}>
                    ⚡ Points d'attention détectés
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", gap:7 }}>
                    {suggestionsVisibles.map((s, i) => (
                      <div key={i} style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
                        <div style={{ flex:"1 1 220px", minWidth:0, fontSize:12.5, color:T.textSub, lineHeight:1.4 }}>
                          <strong style={{ color:T.text }}>{s.chantier_nom}</strong> · {s.texte}
                          <span style={{ color:"#e0a020", fontWeight:700 }}> — en cours depuis {s.semaines} sem.</span>
                        </div>
                        <button className="bilan-tactile" onClick={() => ajouterSuggestion(s)}
                          style={{ background:"rgba(245,166,35,0.9)", border:"none", borderRadius:8, padding:"6px 12px",
                            color:"#1a1a1a", fontFamily:"inherit", fontSize:12, fontWeight:700, cursor:"pointer",
                            whiteSpace:"nowrap", flexShrink:0 }}>
                          + Ajouter aux blocages
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                {bilanExtras.blocages.map((b, idx) => {
                  const isDecision = b.statut === "decision";
                  return (
                    <div key={idx} style={{ display:"flex", flexDirection:"column", gap:8,
                      background:T.card, border:`1px solid ${isDecision ? "rgba(245,166,35,0.55)" : T.border}`,
                      borderRadius:10, padding:"10px 12px" }}>
                      <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
                        <select className="bilan-tactile" value={b.chantier_id} onChange={e => {
                            const opt = chantierOptions.find(o => o.id === e.target.value);
                            updateBlocage(idx, { chantier_id: opt?.id || "", chantier_nom: opt?.nom || "" });
                          }}
                          style={{ background:T.fieldBg||"#1a1d28", border:`1px solid ${T.border}`, borderRadius:8,
                            padding:"7px 10px", color:T.text, fontFamily:"inherit", fontSize:13, fontWeight:700,
                            outline:"none", flex:"1 1 160px", minWidth:0, cursor:"pointer" }}>
                          {chantierOptions.map(o => <option key={o.id} value={o.id} style={{ color:"#000" }}>{o.nom}</option>)}
                        </select>
                        <div style={{ display:"inline-flex", borderRadius:8, overflow:"hidden", border:`1px solid ${T.border}` }}>
                          <button className="bilan-tactile" onClick={() => updateBlocage(idx, { statut: "info" })}
                            style={{ border:"none", padding:"7px 12px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit",
                              background: !isDecision ? "rgba(91,138,245,0.9)" : "transparent", color: !isDecision ? "#fff" : T.textMuted }}>
                            Pour info
                          </button>
                          <button className="bilan-tactile" onClick={() => updateBlocage(idx, { statut: "decision" })}
                            style={{ border:"none", padding:"7px 12px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit",
                              background: isDecision ? "#f5a623" : "transparent", color: isDecision ? "#1a1a1a" : T.textMuted }}>
                            Décision attendue
                          </button>
                        </div>
                        <button className="bilan-icone" aria-label="Supprimer ce blocage" onClick={() => removeBlocage(idx)} title="Supprimer ce blocage"
                          style={{ background:"transparent", border:`1px solid ${T.border}`, borderRadius:8, width:34, height:34,
                            cursor:"pointer", color:T.textMuted, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
                          <Icon as={Trash2} size={14}/>
                        </button>
                      </div>
                      <textarea value={b.texte} onChange={e => updateBlocage(idx, { texte: e.target.value })}
                        placeholder="Décris le blocage ou l'arbitrage attendu…" rows={2}
                        style={{ width:"100%", background:T.fieldBg||"#1a1d28", border:`1px solid ${T.border}`, borderRadius:8,
                          padding:"8px 10px", color:T.text, fontFamily:"inherit", fontSize:13, lineHeight:1.5,
                          resize:"vertical", outline:"none", boxSizing:"border-box" }}/>
                    </div>
                  );
                })}
              </div>
              <button className="bilan-tactile" onClick={addBlocage}
                style={{ marginTop: bilanExtras.blocages.length ? 12 : 0, background:"transparent",
                  border:`1.5px dashed ${T.border}`, borderRadius:10, padding:"9px 14px", color:T.textSub,
                  fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer", width:"100%" }}>
                + Ajouter un blocage
              </button>
            </div>
          )}

          {/* ── Semaine suivante (anticipation conducteur) ────────────────────── */}
          {chantierOptions.length > 0 && (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 18px", flexShrink:0 }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:8, marginBottom: bilanExtras.semaineSuivante.length ? 12 : 10 }}>
                <span style={{ fontSize:15, fontWeight:800, color:T.text }}>→ Semaine suivante</span>
                <div style={{ fontSize:12, color:T.textMuted }}>Appro, effectifs, relances à anticiper</div>
              </div>
              <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                {bilanExtras.semaineSuivante.map((p, idx) => (
                  <div key={idx} style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap",
                    background:T.card, border:`1px solid ${T.border}`, borderRadius:10, padding:"8px 12px" }}>
                    <select className="bilan-tactile" value={p.chantier_id} onChange={e => {
                        const opt = chantierOptions.find(o => o.id === e.target.value);
                        updatePoint(idx, { chantier_id: opt?.id || "", chantier_nom: opt?.nom || "" });
                      }}
                      style={{ background:T.fieldBg||"#1a1d28", border:`1px solid ${T.border}`, borderRadius:8,
                        padding:"7px 10px", color:T.text, fontFamily:"inherit", fontSize:13, fontWeight:700,
                        outline:"none", flex:"0 1 150px", minWidth:0, cursor:"pointer" }}>
                      {chantierOptions.map(o => <option key={o.id} value={o.id} style={{ color:"#000" }}>{o.nom}</option>)}
                    </select>
                    <input className="bilan-tactile" value={p.texte} onChange={e => updatePoint(idx, { texte: e.target.value })}
                      placeholder="Ex : commander le carrelage, relancer le client…"
                      style={{ flex:"1 1 200px", minWidth:0, background:T.fieldBg||"#1a1d28", border:`1px solid ${T.border}`,
                        borderRadius:8, padding:"8px 10px", color:T.text, fontFamily:"inherit", fontSize:13, outline:"none" }}/>
                    <button className="bilan-icone" aria-label="Supprimer ce point" onClick={() => removePoint(idx)} title="Supprimer ce point"
                      style={{ background:"transparent", border:`1px solid ${T.border}`, borderRadius:8, width:34, height:34,
                        cursor:"pointer", color:T.textMuted, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
                      <Icon as={Trash2} size={14}/>
                    </button>
                  </div>
                ))}
              </div>
              <button className="bilan-tactile" onClick={addPoint}
                style={{ marginTop: bilanExtras.semaineSuivante.length ? 12 : 0, background:"transparent",
                  border:`1.5px dashed ${T.border}`, borderRadius:10, padding:"9px 14px", color:T.textSub,
                  fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer", width:"100%" }}>
                + Ajouter un point
              </button>
            </div>
          )}

          {/* ── La semaine qui vient — proposition du moteur (chantier 07) ────── */}
          {/* Sous la saisie libre, jamais à la place : le moteur propose, le
              conducteur complète et corrige au-dessus. Calcul à la demande. */}
          <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"16px 18px", flexShrink:0 }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10, marginBottom:10 }}>
              <div style={{ minWidth:0 }}>
                <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                  <span style={{ fontSize:15, fontWeight:800, color:T.text }}>La semaine qui vient</span>
                  <span style={{ display:"inline-flex", alignItems:"center", gap:5, padding:"3px 8px", borderRadius:999, fontSize:10, fontWeight:800,
                    color:"#16a34a", background:"rgba(22,163,74,.10)", border:"1px solid rgba(22,163,74,.24)" }}>
                    <Icon as={ShieldCheck} size={11}/> Proposition uniquement
                  </span>
                </div>
                <div style={{ fontSize:12, color:T.textMuted, marginTop:3 }}>
                  {fenetreSemProchaine
                    ? <>Ce que le moteur placerait du {fmtDateCourte(fenetreSemProchaine.debut)} au {fmtDateCourte(fenetreSemProchaine.fin)} — rien n'est enregistré, rien n'est appliqué.</>
                    : "Semaine illisible : la semaine suivante ne peut pas être déterminée."}
                </div>
              </div>
              <button className="bilan-tactile" onClick={calculerSemaineProchaine} disabled={semProchaineLoading || !fenetreSemProchaine}
                style={{ background:semProchaineLoading ? T.card : T.accent, border:semProchaineLoading ? `1px solid ${T.border}` : "none",
                  borderRadius:10, padding:"9px 14px", color:semProchaineLoading ? T.textSub : "#0d1117", fontFamily:"inherit", fontSize:13,
                  fontWeight:800, cursor:(semProchaineLoading || !fenetreSemProchaine) ? "default" : "pointer",
                  opacity:fenetreSemProchaine ? 1 : .5, display:"inline-flex", alignItems:"center", gap:7, flexShrink:0 }}>
                <Icon as={semProchaineLoading ? RefreshCw : Play} size={14} className={semProchaineLoading ? "spin" : ""}/>
                {semProchaineLoading ? "Calcul en cours…" : semProchaine ? "Recalculer" : "Calculer la proposition"}
              </button>
            </div>

            {semProchaineErreur && (
              <div style={{ padding:"10px 12px", borderRadius:10, background:"rgba(239,68,68,.09)", border:"1px solid rgba(239,68,68,.25)",
                color:"#ef4444", display:"flex", gap:8, alignItems:"flex-start", fontSize:12.5, lineHeight:1.45 }}>
                <Icon as={CircleAlert} size={15} style={{ flexShrink:0, marginTop:1 }}/>
                <span><strong>Le calcul n'a pas abouti.</strong> {semProchaineErreur} Le reste du bilan est intact ; vous pouvez réessayer.</span>
              </div>
            )}

            {!semProchaine && !semProchaineErreur && !semProchaineLoading && (
              <div style={{ padding:"14px 12px", border:`1.5px dashed ${T.border}`, borderRadius:10, fontSize:12.5, lineHeight:1.5, color:T.textMuted }}>
                Le calcul n'est pas lancé automatiquement : il rejoue tout le moteur de planification et prend quelques secondes.
                Cliquez sur « Calculer la proposition » pour voir qui travaillerait où, combien d'heures, et quels chantiers débordent.
              </div>
            )}

            {semProchaine && (
              <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                {semProchaine.par_chantier.length === 0 && semProchaine.chantiers_au_dela_horizon.length === 0 ? (
                  <div style={{ padding:"12px", border:`1px solid ${T.border}`, borderRadius:10, background:T.card, fontSize:12.5, color:T.textSub }}>
                    Le moteur ne propose aucune intervention sur ces 7 jours. Ce n'est pas une erreur : soit il n'y a plus de travail à placer, soit rien n'est éligible sur cette période.
                  </div>
                ) : (
                  <>
                    {/* Par chantier */}
                    {semProchaine.par_chantier.length > 0 && (
                      <div>
                        <div style={{ display:"flex", alignItems:"center", gap:7, marginBottom:7, fontSize:11, fontWeight:800, letterSpacing:.9, textTransform:"uppercase", color:T.textMuted }}>
                          <Icon as={CalendarRange} size={13}/> Par chantier · {semProchaine.resume.chantiers} chantier{semProchaine.resume.chantiers > 1 ? "s" : ""} · {fmtHeuresSem(semProchaine.resume.heures_mo)} de main-d'œuvre
                        </div>
                        <div style={{ border:`1px solid ${T.border}`, borderRadius:10, overflow:"hidden" }}>
                          {semProchaine.par_chantier.map((c, i) => (
                            <div key={c.chantier_id} style={{ padding:"9px 12px", borderTop:i ? `1px solid ${T.border}` : "none", background:T.card }}>
                              <div style={{ display:"flex", alignItems:"baseline", gap:8, flexWrap:"wrap" }}>
                                <strong style={{ fontSize:13, color:T.text }}>{nomChantierSem(c.chantier_id)}</strong>
                                <span style={{ fontSize:12, fontWeight:800, color:T.accent }}>{fmtHeuresSem(c.heures_mo)}</span>
                                <span style={{ fontSize:11.5, color:T.textMuted }}>{c.jours.map(fmtJourCourt).join(" · ")}</span>
                              </div>
                              <div style={{ marginTop:3, fontSize:11.5, color:T.textMuted, lineHeight:1.4 }}>
                                {c.resource_ids.map(nomRessourceSem).join(", ") || "aucune personne affectée"}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Par personne */}
                    {semProchaine.par_personne.length > 0 && (
                      <div>
                        <div style={{ display:"flex", alignItems:"center", gap:7, marginBottom:7, fontSize:11, fontWeight:800, letterSpacing:.9, textTransform:"uppercase", color:T.textMuted }}>
                          <Icon as={Users} size={13}/> Par personne · {semProchaine.resume.personnes}
                        </div>
                        <div style={{ border:`1px solid ${T.border}`, borderRadius:10, overflow:"hidden" }}>
                          {semProchaine.par_personne.map((p, i) => (
                            <div key={p.resource_id} style={{ padding:"9px 12px", borderTop:i ? `1px solid ${T.border}` : "none", background:T.card }}>
                              <div style={{ display:"flex", alignItems:"baseline", gap:8, flexWrap:"wrap" }}>
                                <strong style={{ fontSize:13, color:T.text }}>{nomRessourceSem(p.resource_id)}</strong>
                                <span style={{ fontSize:12, fontWeight:800, color:T.accent }}>{fmtHeuresSem(p.heures_mo)}</span>
                                <span style={{ fontSize:11.5, color:T.textMuted }}>{p.nb_chantiers} chantier{p.nb_chantiers > 1 ? "s" : ""}</span>
                              </div>
                              <div style={{ marginTop:3, fontSize:11.5, color:T.textMuted, lineHeight:1.4 }}>
                                {p.chantiers.map(c => `${nomChantierSem(c.chantier_id)} (${fmtHeuresSem(c.heures_mo)})`).join(" · ")}
                              </div>
                              {p.multi_chantiers_meme_jour.length > 0 && (
                                <div style={{ marginTop:4, fontSize:11.5, color:"#f59e0b", display:"flex", gap:6, alignItems:"flex-start", lineHeight:1.4 }}>
                                  <Icon as={AlertTriangle} size={12} style={{ flexShrink:0, marginTop:2 }}/>
                                  <span>{p.multi_chantiers_meme_jour.map(m => `${fmtJourCourt(m.date)} : ${m.chantier_ids.map(nomChantierSem).join(" + ")}`).join(" · ")}</span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Chantiers qui débordent de l'horizon */}
                    {semProchaine.chantiers_au_dela_horizon.length > 0 && (
                      <div>
                        <div style={{ display:"flex", alignItems:"center", gap:7, marginBottom:7, fontSize:11, fontWeight:800, letterSpacing:.9, textTransform:"uppercase", color:"#f59e0b" }}>
                          <Icon as={AlertTriangle} size={13}/> Chantiers qui débordent de l'horizon · {semProchaine.chantiers_au_dela_horizon.length}
                        </div>
                        <div style={{ border:"1px solid rgba(245,158,11,.35)", borderRadius:10, overflow:"hidden" }}>
                          {semProchaine.chantiers_au_dela_horizon.map((c, i) => {
                            const lib = libelleFinPrevisionnelleV1(c, fmtDateCourte);
                            return (
                              <div key={c.chantier_id} style={{ padding:"9px 12px", borderTop:i ? "1px solid rgba(245,158,11,.25)" : "none", background:"rgba(245,158,11,.06)" }}>
                                <div style={{ display:"flex", alignItems:"baseline", gap:8, flexWrap:"wrap" }}>
                                  <strong style={{ fontSize:13, color:T.text }}>{nomChantierSem(c.chantier_id)}</strong>
                                  <span style={{ fontSize:12, fontWeight:800, color:"#f59e0b" }}>{lib.titre}</span>
                                </div>
                                {lib.detail && <div style={{ marginTop:3, fontSize:11.5, color:T.textMuted, lineHeight:1.4 }}>{lib.detail}</div>}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div style={{ display:"flex", gap:8, alignItems:"flex-start", fontSize:11, lineHeight:1.45, color:T.textMuted,
                  border:`1px dashed ${T.border}`, borderRadius:10, padding:"9px 11px" }}>
                  <Icon as={Clock} size={13} style={{ flexShrink:0, marginTop:1 }}/>
                  <span>
                    Proposition du moteur, recalculée à chaque demande et jamais enregistrée. Elle ne remplace pas vos points saisis ci-dessus.
                    Un chantier « au-delà de l'horizon » n'a pas de date de fin connue — seulement un minimum. Cette section apparaîtra dans le PDF.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* ── Barre de sélection PDF + drapeau finances ── */}
          {chantiersBilan.length > 0 && (
            <div style={{ display:"flex", alignItems:"center", gap:12, flexWrap:"wrap",
              background:T.card, border:`1px solid ${T.border}`, borderRadius:10, padding:"8px 14px" }}>
              <label className="bilan-tactile" style={{ display:"inline-flex", alignItems:"center", gap:7, fontSize:FONT.xs.size + 2, fontWeight:700, color:T.textSub, cursor:"pointer" }}>
                <input type="checkbox" className="bilan-case"
                  checked={nbSelectionnes > 0 && nbSelectionnes === chantiersBilan.length}
                  onChange={e => {
                    const v = e.target.checked;
                    setSelPdf(Object.fromEntries(chantiersBilan.map(id => [id, v])));
                  }}
                  style={{ width:15, height:15, accentColor:T.accent, cursor:"pointer" }}/>
                Tout sélectionner pour le PDF
              </label>
              <span style={{ fontSize:FONT.xs.size + 1, color:T.textMuted }}>
                {nbSelectionnes} chantier{nbSelectionnes > 1 ? "s" : ""} coché{nbSelectionnes > 1 ? "s" : ""}
              </span>
              <label className="bilan-tactile" style={{ marginLeft:"auto", display:"inline-flex", alignItems:"center", gap:7, fontSize:FONT.xs.size + 2, fontWeight:700, color:T.textSub, cursor:"pointer" }}>
                <input type="checkbox" className="bilan-case" checked={includeFinances}
                  onChange={e => setIncludeFinances(e.target.checked)}
                  style={{ width:15, height:15, accentColor:T.accent, cursor:"pointer" }}/>
                Inclure les finances (page + PDF)
              </label>
            </div>
          )}

          {chantiersBilan.map(cId => {
            const grp = parChantier[cId] || null;
            const ch = chantiers.find(c => c.id === cId);
            const nom = grp?.nom || ch?.nom || cId;
            const heures = heuresParChantier[cId] || 0;
            const detailJours = grp ? presencesDuChantier(cId) : [];
            const toutesTouches = (grp?.rapports || []).flatMap(r => (r.taches||[]).map(t => ({...t, ouvrier:r.ouvrier, remarque: explicationLigne(t)})));
            const faites    = toutesTouches.filter(t => t.statut==="faite");
            const enCours   = toutesTouches.filter(t => t.statut==="en_cours");
            const nonFaites = toutesTouches.filter(t => t.statut==="non_faite");
            const remarques = (grp?.rapports || []).filter(r => r.remarque?.trim());
            const fin = finData?.finByCh?.[cId] || null;
            const p = progressions[cId];
            const ms = includeFinances ? margesSemaine[cId] || null : null;
            const open = !!expandedCh[cId];
            const sansActivite = !grp;
            const alertes = fin?.warnings || [];
            const margeColor = fin ? couleurMarge(fin.brut.margeAvancement, fin.brut.productionCumulee > 0 ? fin.brut.margeAvancement / fin.brut.productionCumulee * 100 : 0) : T.textMuted;
            const avHeader = p?.maintenant ?? fin?.brut?.avancementChantier ?? null;
            const blocagesCh = (bilanExtras.blocages || []).filter(b => b.chantier_id === cId && (b.texte || "").trim());
            const suiteCh    = (bilanExtras.semaineSuivante || []).filter(s => s.chantier_id === cId && (s.texte || "").trim());
            const badge = (children, styleExtra = {}) => (
              <span style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700,
                background:T.card, border:`1px solid ${T.border}`, borderRadius:8, padding:"3px 9px",
                color:T.textSub, whiteSpace:"nowrap", ...styleExtra }}>{children}</span>
            );
            return (
              <div key={cId} id={`bilan-ch-${cId}`} style={{ background:T.surface, border:`1px solid ${T.border}`,
                borderRadius:14, overflow:"hidden", borderLeft:`5px solid ${ch?.couleur||"#5b8af5"}`,
                flexShrink: 0 }}>
                {/* ── En-tête replié : pastille · nom · avancement+delta · vendu · marge · alertes ── */}
                <div className="bilan-tactile" onClick={() => setExpandedCh(prev => ({ ...prev, [cId]: !prev[cId] }))}
                  style={{ padding:"12px 16px", display:"flex", alignItems:"center", gap:10,
                    flexWrap:"wrap", cursor:"pointer", background: ch ? ch.couleur+"18" : T.card }}>
                  <input type="checkbox" className="bilan-case" checked={!!selPdf[cId]}
                    onClick={e => e.stopPropagation()}
                    onChange={e => setSelPdf(prev => ({ ...prev, [cId]: e.target.checked }))}
                    title="Inclure ce chantier dans le PDF"
                    style={{ width:16, height:16, accentColor:T.accent, cursor:"pointer", flexShrink:0 }}/>
                  <div style={{ width:12, height:12, borderRadius:4, background:ch?.couleur||"#5b8af5", flexShrink:0 }}/>
                  <div style={{ fontSize:16, fontWeight:800, color:T.text, minWidth:0, overflow:"hidden", textOverflow:"ellipsis" }}>{nom}</div>
                  {sansActivite && badge("aucune activité cette semaine", { color:T.textMuted, fontStyle:"italic" })}
                  {avHeader != null && badge(<>
                    {avHeader}%
                    {p?.delta != null && (
                      <span style={{ color: p.delta > 0 ? "#22c55e" : p.delta < 0 ? "#e15a5a" : T.textMuted, fontWeight:800 }}>
                        {p.delta > 0 ? "+" : ""}{p.delta} pt{Math.abs(p.delta) > 1 ? "s" : ""}
                      </span>
                    )}
                  </>)}
                  {includeFinances && fin && fin.brut.prixHTChantier > 0 && badge(<>{eur(fin.brut.prixHTChantier)}</>)}
                  {includeFinances && fin && badge(
                    <span style={{ color: margeColor, fontWeight:800 }}>
                      {fin.brut.margeAvancement >= 0 ? "+" : ""}{eur(fin.brut.margeAvancement)}{fin.repris ? " · repris" : ""}
                    </span>
                  )}
                  {alertes.length > 0 && badge(<>
                    <Icon as={AlertTriangle} size={11} color="#f5a623"/>
                    <span style={{ color:"#f5a623", fontWeight:800 }}>{alertes.length}</span>
                  </>, { borderColor:"rgba(245,166,35,0.4)" })}
                  <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:10 }}>
                    {heures > 0 && (
                      <span style={{ fontSize:13, fontWeight:800, color:T.accent, whiteSpace:"nowrap" }}>
                        {heures.toFixed(1)}h
                      </span>
                    )}
                    <Icon as={ChevronDown} size={16} color={T.textMuted}
                      style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)", transition: "transform .2s ease", flexShrink:0 }}/>
                  </div>
                </div>
                {open && (
                <div className="bilan-fiche-corps" style={{ padding:"14px 20px", display:"flex", flexDirection:"column", gap:14, borderTop:`1px solid ${T.border}` }}>
                  {/* 1. Progression de la semaine */}
                  {p && p.maintenant != null && (() => {
                    const deltaColor = p.delta > 0 ? "#22c55e" : p.delta < 0 ? "#e15a5a" : T.textMuted;
                    const deltaSign  = p.delta > 0 ? "+" : "";
                    return (
                      <div style={{
                        display:"inline-flex", alignItems:"center", gap:6, alignSelf:"flex-start",
                        background: deltaColor + "18", border:`1px solid ${deltaColor}55`,
                        borderRadius:8, padding:"4px 10px",
                        fontSize:11, fontWeight:600, color:T.text, flexWrap:"wrap",
                      }}>
                        <span style={{ color: T.textMuted }}>{p.avant}%</span>
                        <span style={{ color: T.textMuted, fontSize:10 }}>→</span>
                        <strong style={{ color: T.text }}>{p.maintenant}%</strong>
                        <span style={{ color: deltaColor, fontWeight:800 }}>
                          ({deltaSign}{p.delta} pt{Math.abs(p.delta) > 1 ? "s" : ""})
                        </span>
                        {p.deltaEuros != null && (
                          <span style={{ color: deltaColor, fontWeight:800, paddingLeft:4, borderLeft:`1px solid ${deltaColor}33` }}>
                            {p.deltaEuros > 0 ? "+" : ""}{p.deltaEuros.toLocaleString("fr-FR")} €
                          </span>
                        )}
                        {ms?.calculable && (
                          <span title="Marge de la semaine : production − main-d'œuvre − matériaux imputés à l'avancement − frais généraux (cliquer pour le détail)"
                            onClick={() => ouvrirVentilation(ms.semaine, nom)}
                            style={{ color: ms.marge >= 0 ? "#22c55e" : "#e15a5a", fontWeight:800, paddingLeft:4, borderLeft:`1px solid ${deltaColor}33`, cursor:"pointer" }}>
                            marge {Math.round(ms.marge) > 0 ? "+" : ""}{Math.round(ms.marge).toLocaleString("fr-FR")} €
                          </span>
                        )}
                        {p.nouveau && (
                          <span style={{ color:T.textMuted, fontStyle:"italic" }}>· nouveau cette semaine</span>
                        )}
                        {p.correctionRatios ? (
                          <span title="Les ratios de la bibliothèque ont été corrigés et reportés sur ce chantier pendant la période : ce saut d'avancement n'est pas du travail fait, il est exclu de la progression, du montant généré et de la marge."
                            style={{ color:T.textMuted, fontStyle:"italic" }}>
                            · {texteCorrectionRatios(p.correctionRatios)}
                          </span>
                        ) : null}
                      </div>
                    );
                  })()}

                  {/* 2. Finances (module chantierFinance — mêmes chiffres que Phasage V2) */}
                  {includeFinances && fin && (
                    <div>
                      <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:T.textMuted, marginBottom:8 }}>
                        <Icon as={Banknote} size={11}/>
                        Finances
                      </div>
                      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(140px, 1fr))", gap:8 }}>
                        {["venduHT", "heuresReelles", "moReel", "matReel", "fg", "margeAvancement", "budgetRestant"].map(cle => {
                          const d = fin[cle];
                          const pres = KPI_PRES[cle] || {};
                          const isMarge = cle === "margeAvancement";
                          return (
                            <KpiCard key={cle} T={T} icon={pres.icon} iconColor={isMarge ? margeColor : pres.color}
                              label={d.label} value={d.valeurTexte} sub={d.sousLabel}
                              donnee={d} dateRef={todayRefISO}
                              accent={isMarge ? margeColor : undefined} bold={isMarge}
                              onClick={() => ouvrirVentilation(d, nom)}/>
                          );
                        })}
                      </div>
                      {/* Marge réelle : la semaine (période entre deux relevés)
                          et le cumul depuis le début, calculés par le module. */}
                      {ms && (ms.calculable || ms.couts > 0.5) && (
                        <div style={{ marginTop:8, display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(200px, 1fr))", gap:8 }}>
                          {[ms.semaine, ms.cumulee].filter(Boolean).map(d => {
                            const accent = d.valeur == null ? T.textMuted : d.valeur >= 0 ? "#22c55e" : "#e15a5a";
                            return (
                              <KpiCard key={d.cle} T={T} icon={TrendingUp} iconColor={accent}
                                label={d.label} value={d.valeurTexte} sub={d.sousLabel}
                                donnee={d} accent={accent} bold
                                onClick={() => ouvrirVentilation(d, nom)}/>
                            );
                          })}
                        </div>
                      )}
                      {/* Projections : où on va — visuellement distinctes des
                          chiffres constatés (bord pointillé, teinte violette). */}
                      <div style={{ marginTop:8, border:"1.5px dashed rgba(139,92,246,0.45)", borderRadius:10, padding:"8px 10px" }}>
                        <div style={{ fontSize:10, fontWeight:800, letterSpacing:1.2, textTransform:"uppercase", color:"#8b5cf6", marginBottom:6 }}>
                          Projections — où on va (pas des chiffres constatés)
                        </div>
                        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(150px, 1fr))", gap:8 }}>
                          {["resteAFaire", "margeATerminaison", "margeProbable", "resteACommander"].map(cle => {
                            const d = fin[cle];
                            if (!d) return null;
                            const pres = KPI_PRES[cle] || {};
                            const accent = cle === "margeATerminaison" || cle === "margeProbable"
                              ? (fin.brut[cle] >= 0 ? "#8b5cf6" : "#e15a5a")
                              : undefined;
                            return (
                              <KpiCard key={cle} T={T} icon={pres.icon} iconColor={pres.color}
                                label={d.label} value={d.valeurTexte} sub={d.sousLabel}
                                donnee={d} dateRef={todayRefISO} accent={accent}
                                onClick={d.ventilation?.length ? () => ouvrirVentilation(d, nom) : undefined}/>
                            );
                          })}
                        </div>
                      </div>
                      {alertes.length > 0 && (
                        <div style={{ marginTop:8, display:"flex", flexDirection:"column", gap:4 }}>
                          {alertes.map((w, i) => (
                            <div key={i} style={{ fontSize:FONT.xs.size + 1, color:"#f5a623", display:"flex", gap:6 }}>
                              <Icon as={AlertTriangle} size={12} style={{ flexShrink:0, marginTop:1 }}/>
                              {w.message}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 3. Lots (ratio de dérive par lot) */}
                  {includeFinances && fin && fin.lots.some(l => !l.vide) && (
                    <div>
                      <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:T.textMuted, marginBottom:6 }}>
                        Lots
                      </div>
                      {/* Tableau des lots (composant partagé) : défile dans son propre cadre sur téléphone, jamais la page entière. */}
                      <div className="bilan-cadre-defilant" style={{ overflowX:"auto", WebkitOverflowScrolling:"touch", maxWidth:"100%" }}>
                        <LotsTableau lots={fin.lots} T={T} compact/>
                      </div>
                    </div>
                  )}

                  {/* 4. Tâches faites / en cours (existant) */}
                  {faites.length > 0 && (
                    <div>
                      <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:"#22c55e", marginBottom:8 }}>
                        <Icon as={Check} size={11}/>
                        Réalisé
                      </div>
                      {faites.map((t,i) => (
                        <div key={i} style={{ fontSize:13, color:T.text, marginBottom:4, display:"flex", gap:8 }}>
                          <span style={{ color:"#50c878", flexShrink:0 }}>✓</span>
                          <span>{t.planifie||t.text||""}{t.remarque && <span style={{color:T.textSub}}> — {t.remarque}</span>}</span>
                          <span style={{ color:T.textMuted, fontSize:12 }}>({t.ouvrier})</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {enCours.length > 0 && (
                    <div>
                      <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:"#f5a623", marginBottom:8 }}>
                        <Icon as={RefreshCw} size={11}/>
                        En cours
                      </div>
                      {enCours.map((t,i) => (
                        <div key={i} style={{ fontSize:13, color:T.text, marginBottom:4, display:"flex", gap:8 }}>
                          <span style={{ color:T.accent, flexShrink:0 }}>→</span>
                          <span>{t.planifie||t.text||""}{t.remarque && <span style={{color:T.textSub}}> — {t.remarque}</span>}</span>
                          <span style={{ color:T.textMuted, fontSize:12 }}>({t.ouvrier})</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {nonFaites.length > 0 && (
                    <div>
                      <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:"#e15a5a", marginBottom:8 }}>
                        <Icon as={X} size={11}/>
                        Non réalisé
                      </div>
                      {nonFaites.map((t,i) => (
                        <div key={i} style={{ fontSize:13, color:T.text, marginBottom:4, display:"flex", gap:8 }}>
                          <span style={{ color:"#e05c5c", flexShrink:0 }}>✕</span>
                          <span>{t.planifie||t.text||""}{t.remarque && <span style={{color:T.textSub}}> — {t.remarque}</span>}</span>
                          <span style={{ color:T.textMuted, fontSize:12 }}>({t.ouvrier})</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 5. Blocages / semaine suivante de CE chantier (saisis plus haut) */}
                  {blocagesCh.length > 0 && (
                    <div>
                      <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:"#e15a5a", marginBottom:8 }}>
                        ⚠ Blocages / arbitrages
                      </div>
                      {blocagesCh.map((b, i) => (
                        <div key={i} style={{ fontSize:13, color:T.text, marginBottom:4, display:"flex", gap:8 }}>
                          <span style={{ color:"#f5a623", flexShrink:0 }}>!</span>
                          <span>{b.statut === "decision" && <strong style={{ color:"#f5a623" }}>Décision attendue — </strong>}{b.texte}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {suiteCh.length > 0 && (
                    <div>
                      <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:T.textMuted, marginBottom:8 }}>
                        → Semaine suivante
                      </div>
                      {suiteCh.map((s, i) => (
                        <div key={i} style={{ fontSize:13, color:T.text, marginBottom:4, display:"flex", gap:8 }}>
                          <span style={{ color:T.textMuted, flexShrink:0 }}>→</span>
                          <span>{s.texte}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 6. Présences et remarques (discret) */}
                  {(detailJours.length > 0 || remarques.length > 0) && (
                    <div style={{ paddingTop:10, borderTop:`1px solid ${T.border}`, opacity:.85 }}>
                      {detailJours.length > 0 && (
                        <div style={{ marginBottom: remarques.length > 0 ? 10 : 0 }}>
                          <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:T.textMuted, marginBottom:8 }}>
                            <Icon as={Clock} size={11}/>
                            Présences
                          </div>
                          <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
                            {detailJours.map(({jour, ouvriers}) => (
                              <div key={jour} style={{ background:T.card, border:`1px solid ${T.border}`, borderRadius:8, padding:"7px 12px" }}>
                                <div style={{ fontSize:11, fontWeight:700, color:T.textMuted, marginBottom:4 }}>{jour}</div>
                                <div style={{ display:"flex", flexWrap:"wrap", gap:4 }}>
                                  {ouvriers.map(o => (
                                    <span key={o} style={{ background:ch?.couleur+"44"||T.tagBg, color:T.text,
                                      borderRadius:4, padding:"1px 7px", fontSize:11, fontWeight:700 }}>{o}</span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {remarques.length > 0 && (
                        <div>
                          <div style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:11, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", color:"#a0b8ff", marginBottom:8 }}>
                            <Icon as={MessageSquare} size={11}/>
                            Remarques
                          </div>
                          {remarques.map((r,i) => (
                            <div key={i} style={{ fontSize:13, color:T.textSub, marginBottom:4 }}>
                              <strong style={{color:T.text}}>{r.ouvrier}</strong> : {r.remarque}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                )}
              </div>
            );
          })}

          {/* Modale de ventilation d'un indicateur (3e niveau de lecture) */}
          {kpiModal && (
            <KpiDetailModal
              cfg={cfgFromDonnee(kpiModal.donnee, KPI_PRES[kpiModal.donnee.cle] || { icon: Banknote, color: T.accent })}
              sousTitrePrefixe={kpiModal.chantierNom}
              T={T} onClose={() => setKpiModal(null)}/>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── PAGE (wrapper) : sélecteur de semaine + chargement des rapports ─────────
// La modale recevait rapports/cells en props déjà filtrés par Équipe (avec ses
// filtres ouvrier/chantier !). La page charge TOUS les rapports de la semaine
// sélectionnée — le contenu du bilan couvre donc toujours la semaine entière.
export default function PageBilanSemaine({ chantiers = [], T, branch = "renovation", chantiersHorsEspace = null }) {
  const acc = getBranchAccent(branch);
  const initial = (() => { const { year, week } = getCurrentWeek(); return getWeekId(year, week); })();
  const [weekSel, setWeekSel] = useState(initial);
  const [rapports, setRapports] = useState(null); // null = chargement

  useEffect(() => {
    let cancelled = false;
    setRapports(null);
    supabase.from("rapports").select("*")
      .eq("semaine", weekSel)
      .order("date_rapport", { ascending: false })
      .order("submitted_at", { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) console.warn("BilanSemaine : load rapports", error.message);
        setRapports(data || []);
      });
    return () => { cancelled = true; };
  }, [weekSel]);

  // Espace ouvert (Profero Énergie, tâche 3) : comptes rendus des chantiers
  // de l'autre espace retirés (liste inchangée s'il n'y en a aucun).
  const rapportsEspace = useMemo(() => retirerLignesHorsEspace(rapports, chantiersHorsEspace), [rapports, chantiersHorsEspace]);

  // Semaine précédente / suivante — même convention que le reste de l'app
  // (52 semaines par an, cf. listes de semaines d'Équipe et PhasageV2).
  const shiftWeek = (delta) => {
    const m = /^(\d{4})-W(\d{1,2})$/.exec(weekSel || "");
    if (!m) return;
    let y = parseInt(m[1], 10), w = parseInt(m[2], 10) + delta;
    if (w <= 0) { w += 52; y -= 1; }
    if (w > 52) { w -= 52; y += 1; }
    setWeekSel(getWeekId(y, w));
  };

  return (
    <div className="page-padding bilan-page" style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: "24px 28px", background: T.bg }}>
      {rapports === null ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 60 }}>
          <style>{`@keyframes bilanspin{to{transform:rotate(360deg)}}`}</style>
          <div style={{ background: T.surface, borderRadius: 14, padding: "20px 28px",
            border: `1px solid ${T.border}`, color: T.textSub, fontSize: 14, display: "flex", alignItems: "center", gap: 10 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" style={{ animation: "bilanspin 1s linear infinite" }}>
              <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="30 70"/>
            </svg>
            Chargement des comptes rendus…
          </div>
        </div>
      ) : (
        <BilanSemaineContent key={weekSel} rapports={rapportsEspace} chantiers={chantiers} chantiersHorsEspace={chantiersHorsEspace}
          weekId={weekSel} onPrevWeek={() => shiftWeek(-1)} onNextWeek={() => shiftWeek(1)} T={T}/>
      )}
    </div>
  );
}
