// Page « Validation de fin de journée »
//
// Le conducteur valide les comptes rendus soumis par les ouvriers. La validation
// crée les écritures de la table `pointages` (registre de pointage : ouvrier +
// tâche + date + heures + taux figé). Tant qu'un rapport n'est pas validé,
// aucun pointage n'existe pour ses lignes — le coût MO du chantier n'inclut
// donc PAS ces heures (cf. badge "non validé" prévu au P8).
//
// État après P3 + P4 + P5 :
//   - P3 : liste rapports par ouvrier, statut, alertes, zone indirectes,
//          validation crée les pointages.
//   - P4 : édition AVANT validation. Le conducteur peut réaffecter une ligne
//          à une autre tâche du plan, modifier les heures, splitter, créer une
//          nouvelle tâche du plan. Non destructif : rapports.taches[] reste
//          intact — on travaille sur une copie locale `lignes`.
//          + correction du CHANTIER du rapport (erreur de saisie de l'ouvrier) :
//          sélecteur dans l'en-tête de la modale, tant que le rapport n'est pas
//          validé (sinon passer par « Corriger » d'abord).
//          + BASCULE d'une ligne (ou d'une partie de ses heures) vers un AUTRE
//          chantier : l'ouvrier a tout déclaré sur un chantier alors qu'il a
//          passé une partie de la journée ailleurs. Les heures rejoignent le
//          rapport du même ouvrier / même jour sur le chantier cible (créé au
//          besoin), à valider ensuite comme les autres.
//   - P5 : avancement arbitré. Champ "validé" pré-rempli avec la valeur
//          déclarée par l'ouvrier. Garde-fou anti-régression si baisse vs plan.
//          Affichage des propositions des autres ouvriers ayant pointé la même
//          tâche le même jour. À la validation, écriture du validé dans le
//          plan_travaux, conservation du déclaré dans pointages.avancement_declare.

import React, { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "../supabase";
// Écriture versionnée : Validation réécrit ouvrages / plan_travaux depuis son
// état React, qui peut être périmé. Le verrou optimiste l'empêche d'écraser
// une modification arrivée entre-temps.
import { sauvegarderPhasage, MESSAGE_ERREUR_ECRITURE } from "./phasageEcriture.mjs";
import { Icon, InputNombre } from "../ui";
import { useIsMobile } from "../hooks";
import {
  CheckCircle2, AlertTriangle, Clock, X,
  Plus, Trash2, Split, PlusCircle, Lock, LockOpen, ArrowRightLeft,
} from "lucide-react";
import { getBranchAccent, RADIUS, PHASES_DEFAUT, loadPhases } from "../constants";
import { buildPointagesRapport, rangRapportDuJour, repartTrajetCents, heuresDeclareesRapport } from "../pointages";
import { getISOWeek, profilSemaine } from "../rythmeSemaine";
import { chargerAbsencesOuvriers, cibleOuvrierPourDate } from "./absencesOuvriers";
// Lignes d'un rapport (module pur, testé par scripts/verif-compte-rendu-v2.mjs)
// et motifs du formulaire bêta « cr_v2 » (liste unique partagée avec l'ouvrier).
import {
  lignesDepuisRapport, taskLinesPourPointages, depassementAffichable, decouperLigne, ligneBasculee,
  enregistrerCreationsProposees, propositionACreer, tacheCreeeEnValidation, ajouterTacheDansOuvrage,
  idTacheProposee, trouverTache, creationParDefaut,
  suiviPourValidation, quantiteEffective, apresValidation, majTachesQuantite, majTachesApresDevalidation,
  appliquerPatchTache, appliquerPatches,
} from "./lignesValidation";
// Quantités posées : règle unique (mode de suivi, cumul, avancement).
import { sommesParTache, libelleQuantite, fmtQuantite, quantiteValide, ecartTerminee } from "./suiviQuantite";
import {
  explicationLigne, libelleMotifDepassement, NATURES_TACHE, horsDevisParDefaut, libelleNature,
} from "./motifsCompteRendu";
import { DIVERS_HORS_DEVIS, estOuvrageDivers } from "./compteRenduV2";
import { demanderRecalculReleve } from "./relevesJournaliersApi";
import ChoixCasHorsDevis from "./ChoixCasHorsDevis";
import { libelleOuvrage, nomTache, nomTacheDevis } from "./libellesPhasageV1";
// CR-4 : remarque reformulée par l'IA, avec le texte dicté d'origine à côté.
import { remarqueAffichee } from "./dicteeCrV1";
import { materielDuRapport } from "./contenuCompteRenduV1";
// CR-5 : page de la journée (écarts en clair, résumé, arbitrage groupé).
import ValidationJournee from "./ValidationJournee";
import { filtrerChantiersNosEquipes } from "./chantierNosEquipes";
import { productionJourneeV1, decalerJourProductionV1, productionSemaineV1, bornesSemaineProductionV1, joursWeekEndSemaineV1 } from "./productionJourneeV1";
import { separerProductionSemaineV1, sousTraitanceJourneeV1 } from "./productionSousTraiteeV1";
import {
  classerRapport, peutValiderDirect, resumeJournee, joursEnRetard, poserArbitrage, appliquerArbitrages,
  heuresJourOuvrier, CLE_STOCKAGE_ARBITRAGES, arbitragesDuJour, stockerArbitragesDuJour, fusionnerArbitrages,
  arbitragesEncoreUtiles,
} from "./validationJourneeV1";
// CR-6 : écart « avancement incohérent avec les heures » (module pur partagé
// avec la page « Qualité des comptes rendus »).
import {
  CLE_CONFIG_AVANCEMENT_INCOHERENT, normaliserSeuilsAvancementIncoherent, donneesTachesIncoherence,
  avancementsQuantiteRapport, heuresJourParTache,
} from "./avancementIncoherentV1";
import { lireToutParTranches } from "./lectureParTranches";
import { comptesRendusAttendus } from "./releveJournalier.mjs";
import { avancementChantier, tacheHeuresVendues, tauxFGALaDate, TAUX_FG_DEFAUT } from "../chantierFinance";
import { EnteteDetail, EnteteCarteTache, ColonneLaterale } from "./ValidationDetail";
import { budgetTache, coutHoraireMoyen, grouperRapports, lignesDepuisRepartition, rangTacheRegroupee } from "./validationJourneeV1";
import RepartirTache from "./RepartirTache";
import { faitsComptesRendus, decoupesParOuvrierEtMois } from "./qualiteComptesRendusV1";
import { tacheEtOuvrage } from "./lignesValidation";
import { loadLots } from "../constants";

// Rapport envoyé par le formulaire bêta (colonne rapports.formulaire_version).
const estRapportBeta = (r) => r?.formulaire_version === "v2";
function BadgeBeta() {
  return (
    <span title="Rapport envoyé avec le nouveau formulaire de compte rendu (bêta)" style={{
      display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 7px", borderRadius: 999,
      background: "rgba(139,92,246,0.14)", color: "#7c3aed", fontSize: 10.5, fontWeight: 700,
      textTransform: "uppercase", letterSpacing: .3, whiteSpace: "nowrap",
    }}>Formulaire bêta</span>
  );
}

// ─── Helpers date ────────────────────────────────────────────────────────────

function dateKey(d = new Date()) {
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// CR-6 : avancement retenu (tâche faite à plusieurs) gardé dans le stockage
// du navigateur, pour survivre à un rechargement de la page avant validation.
// Stockage illisible (navigation privée, données effacées) : undefined, la
// page garde alors seulement ce qu'elle a en mémoire, comme avant.
function lireStockageArbitrages() {
  try { return window.localStorage.getItem(CLE_STOCKAGE_ARBITRAGES); } catch { return undefined; }
}
function ecrireStockageArbitrages(date, arbitrages) {
  try {
    // Les jours de plus de 60 jours sont oubliés (sauf celui qu'on regarde).
    const d = new Date(); d.setDate(d.getDate() - 60);
    const limite = dateKey(d) < date ? dateKey(d) : date;
    const texte = stockerArbitragesDuJour(lireStockageArbitrages(), date, arbitrages, { garderDepuis: limite });
    window.localStorage.setItem(CLE_STOCKAGE_ARBITRAGES, texte);
  } catch (e) { console.warn("Validation — avancement retenu non mémorisé dans ce navigateur :", e); }
}

// Les rapports stockent date_rapport au format français "DD/MM/YYYY"
// (cf. RapportMobile.jsx : new Date().toLocaleDateString("fr-FR")).
// L'input <date> nous donne du ISO "YYYY-MM-DD" — on convertit pour le filtre.
function isoToFR(iso) {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

// Inverse : convertit "16/06/2026" → "2026-06-16" (pour les colonnes Postgres
// de type date, comme pointages.date qui n'accepte que l'ISO).
function frToISO(fr) {
  if (!fr) return "";
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fr);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  // Déjà ISO ?
  if (/^\d{4}-\d{2}-\d{2}$/.test(fr)) return fr;
  return fr;
}

function dateLabel(dateStr) {
  if (!dateStr) return "";
  // Accepte l'ISO (input date) comme le FR (rapports.date_rapport stockée "JJ/MM/AAAA").
  const d = new Date(frToISO(dateStr) + "T00:00:00");
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

// Tronque les libellés injectés dans les <option> : la liste déroulante native
// s'élargit à la taille de l'option la plus longue, et certaines tâches du plan
// portent un descriptif complet de plusieurs centaines de caractères.
function libelleCourt(s, max = 90) {
  const str = String(s || "");
  return str.length > max ? str.slice(0, max - 1).trimEnd() + "…" : str;
}

function weekIdAndJourFromDate(dateStr) {
  if (!dateStr) return { weekId: "", jour: "" };
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return { weekId: "", jour: "" };
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const dayNr = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const week = 1 + Math.round(((target - firstThursday) / 86400000 - 3 + (firstThursday.getDay() + 6) % 7) / 7);
  const year = target.getFullYear();
  const JOURS_FULL = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
  return { weekId: `${year}-W${String(week).padStart(2, "0")}`, jour: JOURS_FULL[dayNr] };
}

function fmtH(h) {
  const v = parseFloat(h) || 0;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function genId() { return Math.random().toString(36).slice(2); }

// Heures normalement attendues pour une date, d'après la source unique du rythme
// 4j/5j. Les exceptions de date de planning_config sont appliquées au moment
// exact de la validation (requête Supabase dans validerRapport).
function heuresAttenduesPourDate(dateStr) {
  const isoDate = frToISO(dateStr);
  const d = new Date(`${isoDate}T12:00:00`);
  if (isNaN(d.getTime())) return null;
  const { year, week } = getISOWeek(d);
  const jours = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
  const h = parseFloat(profilSemaine(year, week)?.[jours[d.getDay()]]);
  return Number.isFinite(h) ? h : null;
}

// ─── Fuzzy match : nom écrit par l'ouvrier → tâche du plan ──────────────────
// Score sur 1. Le seuil d'auto-affectation est défini plus bas (0.55).

function normalizeNom(s) {
  return (s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // enlève les accents
    .replace(/[^a-z0-9 ]/g, " ")                       // ponctuation → espace
    .replace(/\s+/g, " ").trim();
}

function scoreSimilariteNom(a, b) {
  const na = normalizeNom(a), nb = normalizeNom(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.85;
  const wa = new Set(na.split(" ").filter(w => w.length > 2));
  const wb = new Set(nb.split(" ").filter(w => w.length > 2));
  if (wa.size === 0 || wb.size === 0) return 0;
  let common = 0;
  wa.forEach(w => { if (wb.has(w)) common++; });
  // Dice coefficient : 2 × communs / (size A + size B)
  return (2 * common) / (wa.size + wb.size);
}

function meilleureTachePlan(nomOuvrier, tachesPlan) {
  let best = null;
  for (const t of (tachesPlan || [])) {
    const s = Math.max(scoreSimilariteNom(nomOuvrier, t.nom), t.nom_devis ? scoreSimilariteNom(nomOuvrier, t.nom_devis) : 0);
    if (!best || s > best.score) best = { tache: t, score: s };
  }
  return best;
}

const SEUIL_AUTOMATCH = 0.55;

// ─── Composants UI ───────────────────────────────────────────────────────────

function StatutBadge({ statut }) {
  const valide = statut === "valide";
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      padding: "3px 8px", borderRadius: 999,
      background: valide ? "rgba(80,200,120,0.15)" : "rgba(245,166,35,0.15)",
      color: valide ? "#22a060" : "#d18a16",
      fontSize: 11, fontWeight: 600, letterSpacing: .3, textTransform: "uppercase",
    }}>
      <Icon as={valide ? CheckCircle2 : Clock} size={12}/>
      {valide ? "Validé" : "En attente"}
    </span>
  );
}

function StatutTacheLabel({ statut, bloque = false }) {
  if (bloque) {
    // Formulaire bêta : statut stocké en_cours (heures > 0) ou non_faite (0 h),
    // drapeau « bloque » — on affiche le choix de l'ouvrier.
    return (
      <span title={`Choisi par l'ouvrier : Bloqué (enregistré « ${statut === "en_cours" ? "en cours" : "pas faite"} »)`}
        style={{ fontSize: 11, fontWeight: 700, color: "#c0392b", letterSpacing: .3 }}>
        ⛔ Bloqué ({statut === "en_cours" ? "en cours" : "pas fait"})
      </span>
    );
  }
  const label = statut === "faite" ? "Faite"
              : statut === "en_cours" ? "En cours"
              : statut === "non_faite" ? "Pas faite"
              : "—";
  const color = statut === "faite" ? "#50c878"
              : statut === "en_cours" ? "#4db8ff"
              : statut === "non_faite" ? "#e05c5c"
              : "#888";
  return <span style={{ fontSize: 11, fontWeight: 600, color, letterSpacing: .3 }}>{label}</span>;
}

function AlerteBox({ icon, text, T }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 8,
      padding: "8px 12px", borderRadius: RADIUS.md,
      background: "rgba(245,166,35,0.10)",
      border: "1px solid rgba(245,166,35,0.35)",
      color: "#b27416",
      fontSize: 13,
    }}>
      <Icon as={icon || AlertTriangle} size={16}/>
      <span style={{ flex: 1 }}>{text}</span>
    </div>
  );
}

// ─── Page principale ─────────────────────────────────────────────────────────

function PageValidation({ chantiers = [], ouvriers = [], tauxHoraires = {}, T, branch = "renovation", profil, initialDate = null, onInitialDateConsumed }) {
  const acc = getBranchAccent(branch);
  // Téléphone (< 768 px, même seuil que le Planning) : la page défile d'un
  // bloc, boutons d'au moins 40 px, fenêtres qui tiennent dans l'écran.
  const isMobile = useIsMobile();
  const doigt = isMobile ? { minHeight: 44 } : null;
  // Chantiers proposés au conducteur quand il corrige ou bascule un compte
  // rendu (listes de choix de la modale) : ceux de nos équipes seulement
  // (règle chantierNosEquipes.mjs ; un chantier sous-traité n'a pas d'heures
  // d'ouvriers à recevoir). Les recherches de nom, la production de la
  // semaine et les comptes rendus DÉJÀ saisis gardent la liste complète : un
  // compte rendu existant sur un chantier sous-traité reste affiché, et son
  // chantier reste visible dans la liste (option « chantier actuel »).
  const chantiersChoix = useMemo(() => filtrerChantiersNosEquipes(chantiers, { inclureTermines: true }), [chantiers]);
  // initialDate (ISO ou FR) : raccourci depuis « Heures des salariés » pour
  // ouvrir directement le jour d'un CR en attente. Normalisé en ISO.
  const [dateFilter, setDateFilter] = useState(() => frToISO(initialDate) || dateKey());
  const [rapports, setRapports] = useState([]);
  // Matériel demandé par les ouvriers autour du jour affiché (table besoins),
  // montré avec chaque compte rendu. null = lecture impossible (dit à l'écran).
  const [besoinsJour, setBesoinsJour] = useState([]);
  const [cellsJour, setCellsJour] = useState([]);
  const [phasages, setPhasages] = useState([]);
  // Étape 4 : modèles de bibliothèque des ouvrages des phasages chargés
  // (cadence + étapes), pour proposer les heures normales d'une tâche B.
  const [bibliotheque, setBibliotheque] = useState([]);
  // Écriture refusée : le phasage a bougé ailleurs. On n'écrase rien et on
  // ne réessaie jamais tout seul — l'utilisateur recharge puis recommence.
  const [conflitPhasage, setConflitPhasage] = useState(false);
  const [phases, setPhases] = useState(PHASES_DEFAUT);
  const [loading, setLoading] = useState(true);
  const [openedId, setOpenedId] = useState(null);
  const [validating, setValidating] = useState(false);
  const [statutColManquante, setStatutColManquante] = useState(false);
  // P6 : clôture de journée — null si pas encore chargé, false si aucune entrée,
  // sinon l'objet { statut, historique, ... } pour la date filtrée.
  const [cloture, setCloture] = useState(null);
  const [reopenMotif, setReopenMotif] = useState(""); // saisie quand on rouvre
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [showHistorique, setShowHistorique] = useState(false);
  const [clotureBusy, setClotureBusy] = useState(false);
  const [clotureTableManquante, setClotureTableManquante] = useState(false);
  // CR-5 : absences (heures attendues, comptes rendus attendus), comptes
  // rendus encore à valider des jours précédents, avancement retenu pour une
  // tâche déclarée différemment par plusieurs ouvriers ({ chantier: { tâche: % } }).
  const [absences, setAbsences] = useState(null);
  const [enAttenteRecents, setEnAttenteRecents] = useState([]);
  // CR-6 : l'avancement retenu est aussi rangé dans le stockage du navigateur
  // (par jour, chantier et tâche) : relu au chargement, oublié quand tous les
  // comptes rendus qui portent la tâche sont validés.
  const arbitragesRef = useRef({ date: null, valeurs: {} });
  const [arbitragesEtat, setArbitragesEtat] = useState(arbitragesRef.current);
  const arbitrages = arbitragesEtat.date === dateFilter ? arbitragesEtat.valeurs : {};
  const fixerArbitrages = (date, valeurs) => {
    const v = { date, valeurs };
    arbitragesRef.current = v;
    setArbitragesEtat(v);
    ecrireStockageArbitrages(date, valeurs);
  };
  // Relit le stockage du jour (+ ce que la page a en mémoire) et ne garde que
  // les tâches encore portées par un compte rendu à valider.
  const rechargerArbitrages = (date, rapportsDuJour) => {
    const stock = lireStockageArbitrages();
    const lus = stock === undefined ? {} : arbitragesDuJour(stock, date);
    const memoire = arbitragesRef.current.date === date ? arbitragesRef.current.valeurs : {};
    fixerArbitrages(date, arbitragesEncoreUtiles(fusionnerArbitrages(lus, memoire), rapportsDuJour));
  };
  const appliquerArbitrage = (chId, tacheId, v) => {
    const stock = lireStockageArbitrages();
    const base = fusionnerArbitrages(stock === undefined ? {} : arbitragesDuJour(stock, dateFilter), arbitrages);
    fixerArbitrages(dateFilter, poserArbitrage(base, chId, tacheId, v));
  };
  // CR-6 : données de l'écart « avancement incohérent » — heures pointées
  // avant le jour (registre), journal d'avancement (avancement de la veille),
  // seuils réglés dans Admin. null = illisible : les cas concernés se taisent.
  const [incoherence, setIncoherence] = useState(null);
  const [seuilsAvancement, setSeuilsAvancement] = useState(null);

  const valideur = profil?.nom || profil?.email || "Conducteur";

  useEffect(() => { loadPhases().then(setPhases); }, []);
  // CR-5 : lots (chemin lot › ouvrage) et barème des frais généraux (coût
  // d'un dépassement). Barème illisible : coût du dépassement « inconnu ».
  const [lots, setLots] = useState([]);
  const [baremeFG, setBaremeFG] = useState(undefined);
  useEffect(() => {
    loadLots().then(setLots);
    supabase.from("planning_config").select("value").eq("key", "fg_taux_horaires").maybeSingle()
      .then(({ data, error }) => {
        if (error) { console.warn("Validation — barème des frais généraux :", error.message); setBaremeFG(null); return; }
        setBaremeFG(Array.isArray(data?.value) && data.value.length ? data.value : TAUX_FG_DEFAUT);
      });
    // Seuils de l'écart « avancement incohérent » (Admin) : jamais enregistrés
    // ou illisibles → valeurs par défaut.
    supabase.from("planning_config").select("value").eq("key", CLE_CONFIG_AVANCEMENT_INCOHERENT).maybeSingle()
      .then(({ data, error }) => {
        if (error) console.warn("Validation — seuils de l'avancement incohérent :", error.message);
        setSeuilsAvancement(normaliserSeuilsAvancementIncoherent(error ? null : data?.value));
      });
  }, []);

  // Argent produit dans la journée (comptes rendus validés) : relevés
  // journaliers du jour et dernier relevé avant, lus tels quels (même chiffre
  // que la production du Bilan). Lecture impossible : « inconnu », jamais 0.
  const [relevesProduction, setRelevesProduction] = useState({ date: null, lignes: null });
  const chargerRelevesProduction = async (date, rs) => {
    const ids = [...new Set((rs || []).filter(r => r.statut === "valide").map(r => r.chantier_id).filter(Boolean).map(String))];
    if (ids.length === 0) { if (date === dateFilterRef.current) setRelevesProduction({ date, lignes: [] }); return; }
    const res = await lireToutParTranches((a, b) => supabase.from("chantier_releves_journaliers")
      .select("chantier_id, date_releve, production_cumulee, calcule_le")
      .in("chantier_id", ids).lte("date_releve", date).gte("date_releve", decalerJourProductionV1(date, -365))
      .order("date_releve").order("id").range(a, b));
    if (res.error) console.warn("Validation — relevés (argent produit) :", res.error.message || res.error);
    if (date !== dateFilterRef.current) return; // on a changé de jour entre-temps
    setRelevesProduction({ date, lignes: res.error ? null : res.data });
  };
  // Total de la semaine (même chiffre que le Bilan semaine) : relevés de tous
  // les chantiers de la semaine, dernier relevé avant, pointages du week-end.
  const [donneesSemaine, setDonneesSemaine] = useState({ date: null, releves: null, joursTravailles: [] });
  const chargerProductionSemaine = async (date) => {
    const b = bornesSemaineProductionV1(date);
    if (!b) return;
    // warnings : marque « chantier sous-traité » du relevé, lue par le module
    // productionSousTraiteeV1 pour la ligne « dont sous-traitance » (tâche 2a).
    const col = "chantier_id, date_releve, avancement, production_cumulee, warnings";
    const debutFenetre = decalerJourProductionV1(b.periode.debut, -3);
    const [semaine, weekEnd] = await Promise.all([
      lireToutParTranches((a, z) => supabase.from("chantier_releves_journaliers").select(col)
        .gte("date_releve", debutFenetre).lte("date_releve", b.periode.fin).order("date_releve").order("id").range(a, z)),
      lireToutParTranches((a, z) => supabase.from("pointages").select("date")
        .in("date", joursWeekEndSemaineV1(date)).gt("heures", 0).order("id").range(a, z)),
    ]);
    let releves = semaine.error ? null : semaine.data;
    const ids = [...new Set((releves || []).map(r => String(r.chantier_id)))];
    if (releves && ids.length > 0) {
      const avant = await lireToutParTranches((a, z) => supabase.from("chantier_releves_journaliers").select(col)
        .in("chantier_id", ids).lt("date_releve", debutFenetre).gte("date_releve", decalerJourProductionV1(date, -365))
        .order("date_releve").order("id").range(a, z));
      releves = avant.error ? null : [...avant.data, ...releves];
      if (avant.error) console.warn("Validation — relevés avant la semaine :", avant.error.message || avant.error);
    }
    if (semaine.error) console.warn("Validation — relevés de la semaine :", semaine.error.message || semaine.error);
    if (weekEnd.error) console.warn("Validation — pointages du week-end :", weekEnd.error.message || weekEnd.error);
    if (date !== dateFilterRef.current) return;
    setDonneesSemaine({ date, releves: weekEnd.error ? null : releves, joursTravailles: (weekEnd.data || []).map(p => p.date) });
  };
  const dateFilterRef = useRef(dateFilter);
  useEffect(() => { dateFilterRef.current = dateFilter; }, [dateFilter]);

  const load = async () => {
    setLoading(true);
    setStatutColManquante(false);
    // Les rapports peuvent être stockés au format FR (DD/MM/YYYY, ancien) ou
    // ISO (YYYY-MM-DD, plus récent). On match les deux pour ne rien rater.
    const dateFR = isoToFR(dateFilter);
    let { data: rs, error } = await supabase
      .from("rapports").select("*")
      .in("date_rapport", [dateFilter, dateFR]).order("ouvrier");
    if (error && /statut/.test(error.message || "")) {
      // Base sans la colonne « statut » : signalé aux journaux, jamais à l'écran.
      console.warn("Validation : colonne rapports.statut absente — verrouillage anti-double-comptage inactif.");
      setStatutColManquante(true);
      const r2 = await supabase.from("rapports").select("*")
        .in("date_rapport", [dateFilter, dateFR]).order("ouvrier");
      rs = r2.data || [];
    } else if (error) {
      console.error("Validation.load rapports:", error);
      rs = [];
    }
    setRapports(rs || []);

    // Matériel demandé : on lit large (veille → lendemain, en UTC) ; le tri au
    // jour de Paris, par chantier et ouvrier, se fait dans contenuCompteRenduV1.
    {
      const veille = new Date(`${dateFilter}T00:00:00Z`); veille.setUTCDate(veille.getUTCDate() - 1);
      const lendemain = new Date(`${dateFilter}T00:00:00Z`); lendemain.setUTCDate(lendemain.getUTCDate() + 2);
      const { data: bs, error: bErr } = await supabase.from("besoins")
        .select("chantier_id, article, quantite, unite, ouvrier_demandeur, statut, photo_url, created_at")
        .gte("created_at", veille.toISOString()).lt("created_at", lendemain.toISOString());
      if (bErr) console.warn("Validation — matériel demandé :", bErr.message);
      setBesoinsJour(bErr ? null : (bs || []));
    }

    const { weekId, jour } = weekIdAndJourFromDate(dateFilter);
    if (weekId && jour) {
      const { data: cells } = await supabase
        .from("planning_cells").select("week_id,jour,chantier_id,ouvriers,taches")
        .eq("week_id", weekId).eq("jour", jour);
      setCellsJour(cells || []);
    } else {
      setCellsJour([]);
    }

    // CR-5 : absences (comptes rendus et heures attendus) et comptes rendus
    // encore à valider des jours précédents. Lecture impossible : la page
    // dit « inconnu », jamais zéro.
    try { setAbsences(await chargerAbsencesOuvriers()); } catch (e) { console.warn("Validation — absences :", e); setAbsences(null); }
    {
      const { data: att, error: attErr } = await supabase.from("rapports").select("date_rapport")
        .or("statut.is.null,statut.neq.valide").order("created_at", { ascending: false }).limit(500);
      if (attErr) console.warn("Validation — comptes rendus en attente :", attErr.message);
      setEnAttenteRecents(att || []);
    }

    // P6 : charge la clôture (globale) pour cette date
    {
      const { data: clot, error: clotErr } = await supabase
        .from("clotures_journee").select("*")
        .eq("date", dateFilter).is("chantier_id", null)
        .maybeSingle();
      if (clotErr?.code === "42P01") {
        console.warn("Validation : table clotures_journee absente — clôture de journée inactive.");
        setClotureTableManquante(true);
        setCloture(false);
      } else if (clotErr) {
        console.warn("Chargement clôture:", clotErr.message);
        setCloture(false);
      } else {
        setClotureTableManquante(false);
        setCloture(clot || false);
      }
    }

    const chIds = [...new Set((rs || []).map(r => r.chantier_id).filter(Boolean))];
    if (chIds.length > 0) {
      const { data: phs } = await supabase.from("phasages")
        .select("id,chantier_id,revision,plan_travaux,ouvrages")
        .in("chantier_id", chIds);
      setPhasages(phs || []);
      const bIds = [...new Set((phs || []).flatMap(p => (Array.isArray(p.ouvrages) ? p.ouvrages : []).map(o => o?.bibliotheque_id)).filter(Boolean))];
      const lus = [];
      for (let i = 0; i < bIds.length; i += 100) {
        const { data: b, error: eb } = await supabase.from("bibliotheque_ratios")
          .select("id,unite,cadence,sous_taches").in("id", bIds.slice(i, i + 100));
        if (eb) { console.warn("Bibliothèque (heures normales) :", eb.message); break; }
        lus.push(...(b || []));
      }
      setBibliotheque(lus);
    } else {
      setPhasages([]);
    }

    // CR-6 : heures pointées avant le jour et journal d'avancement des tâches
    // des comptes rendus du jour (lus par tranches : jamais tronqués).
    {
      const tIds = [...new Set((rs || []).flatMap(r => (r.taches || []).map(t => t.tache_id)).filter(Boolean).map(String))];
      let pointagesAvant = [], journal = [];
      if (chIds.length > 0 && tIds.length > 0) {
        for (let i = 0; i < tIds.length && (pointagesAvant || journal); i += 100) {
          const ids = tIds.slice(i, i + 100);
          const [p, j] = await Promise.all([
            lireToutParTranches((a, b) => supabase.from("pointages")
              .select("id, tache_id, heures, type_pointage, quantite_validee, date")
              .in("chantier_id", chIds).in("tache_id", ids).lt("date", dateFilter).order("id").range(a, b)),
            lireToutParTranches((a, b) => supabase.from("avancement_journal")
              .select("id, tache_id, avancement_avant, avancement_apres, date_realisation, created_at")
              .in("chantier_id", chIds).in("tache_id", ids).order("id").range(a, b)),
          ]);
          if (p.error) console.warn("Validation — heures avant le jour (avancement incohérent) :", p.error);
          if (j.error) console.warn("Validation — journal d'avancement (avancement incohérent) :", j.error);
          pointagesAvant = p.error || !pointagesAvant ? null : [...pointagesAvant, ...p.data];
          journal = j.error || !journal ? null : [...journal, ...j.data];
        }
      }
      setIncoherence({ date: dateFilter, pointagesAvant, journal });
    }
    // CR-6 : avancement retenu relu depuis le navigateur (et nettoyé).
    rechargerArbitrages(dateFilter, rs || []);
    chargerRelevesProduction(dateFilter, rs || []);
    chargerProductionSemaine(dateFilter);

    setLoading(false);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [dateFilter]);

  // Si l'app fournit une date cible (navigation depuis « Heures des salariés »),
  // on s'y positionne puis on signale la consommation pour ne pas la ré-appliquer.
  useEffect(() => {
    if (!initialDate) return;
    const iso = frToISO(initialDate);
    if (iso) setDateFilter(iso);
    onInitialDateConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDate]);

  const ouvriersPlanifies = useMemo(() => {
    const s = new Set();
    cellsJour.forEach(c => (c.ouvriers || []).forEach(o => s.add(o)));
    return s;
  }, [cellsJour]);

  // Map: chantier_id → { tache_id → avancement_actuel (0-100) }
  const avancementParTache = useMemo(() => {
    const m = {};
    phasages.forEach(ph => {
      const par = {};
      const ouvrages = Array.isArray(ph.ouvrages) ? ph.ouvrages : [];
      if (ouvrages.length > 0) {
        // V2 : tâches d'ouvrages
        ouvrages.forEach(o => (o.taches || []).forEach(t => {
          if (t.id != null) par[String(t.id)] = parseFloat(t.avancement) || 0;
        }));
      } else {
        // Repli V1 : plan_travaux
        const plan = ph.plan_travaux || {};
        Object.keys(plan).forEach(phaseId => {
          if (phaseId === "meta") return;
          const arr = plan[phaseId];
          if (!Array.isArray(arr)) return;
          arr.forEach(t => { if (t.id != null) par[String(t.id)] = parseFloat(t.avancement) || 0; });
        });
      }
      m[ph.chantier_id] = par;
    });
    return m;
  }, [phasages]);

  // Map: chantier_id → ouvrages du phasage V2 (choix de l'ouvrage d'une
  // nouvelle tâche). « Divers / hors devis » en dernier ; s'il n'existe pas,
  // une entrée sans id le représente (créé avec la tâche).
  const ouvragesPlanParChantier = useMemo(() => {
    const m = {};
    phasages.forEach(ph => {
      const ouvrages = Array.isArray(ph.ouvrages) ? ph.ouvrages : [];
      if (ouvrages.length === 0) return;
      const liste = ouvrages.map(o => ({
        id: o.id, libelle: libelleOuvrage(o) || "(sans libellé)",
        code: String(o.code_ouvrage || "").trim() || null, divers: estOuvrageDivers(o.libelle),
      }));
      const divers = liste.filter(o => o.divers);
      m[ph.chantier_id] = [
        ...liste.filter(o => !o.divers),
        ...(divers.length ? divers : [{ id: null, libelle: DIVERS_HORS_DEVIS, code: null, divers: true }]),
      ];
    });
    return m;
  }, [phasages]);

  // Map: chantier_id → liste des tâches du plan (pour le dropdown de réaffectation)
  const tachesPlanParChantier = useMemo(() => {
    const m = {};
    phasages.forEach(ph => {
      const taches = [];
      const ouvrages = Array.isArray(ph.ouvrages) ? ph.ouvrages : [];
      if (ouvrages.length > 0) {
        // V2 : tâches d'ouvrages, groupées par libellé d'ouvrage (`groupe`).
        ouvrages.forEach(o => (o.taches || []).forEach(t =>
          taches.push({ id: t.id, nom: nomTache(t), nom_devis: nomTacheDevis(t), ouvrage_id: o.id, phase_id: null, groupe: libelleOuvrage(o) || "(sans libellé)", ouvriers: t.ouvriers })
        ));
      } else {
        // Repli V1 : tâches de plan_travaux, groupées par phase.
        const plan = ph.plan_travaux || {};
        Object.keys(plan).forEach(phaseId => {
          if (phaseId === "meta") return;
          const arr = plan[phaseId];
          if (!Array.isArray(arr)) return;
          arr.forEach(t => taches.push({ id: t.id, nom: t.nom, ouvrage_id: null, phase_id: phaseId, groupe: phaseId, ouvriers: t.ouvriers }));
        });
      }
      m[ph.chantier_id] = taches;
    });
    return m;
  }, [phasages]);

  // Map: chantier_id → uuid du phasage (pour update et lien pointages)
  const phasageIdParChantier = useMemo(() => {
    const m = {};
    phasages.forEach(ph => { m[ph.chantier_id] = ph.id; });
    return m;
  }, [phasages]);

  // Propositions d'avancement des AUTRES ouvriers ayant pointé la même tâche le même jour
  // (P5 — affichage côte à côte). Indexé par tache_id.
  function autresPropositionsPourRapport(r) {
    if (!r) return {};
    const m = {};
    rapports.forEach(rOther => {
      if (rOther.id === r.id) return;
      (rOther.taches || []).forEach(t => {
        if (t.tache_id != null && t.avancement != null) {
          const key = String(t.tache_id);
          if (!m[key]) m[key] = [];
          m[key].push({
            ouvrier: rOther.ouvrier, avancement: parseInt(t.avancement) || 0,
            ...(t.quantite_jour != null && t.quantite_jour !== "" ? { quantite: t.quantite_jour, unite: t.unite || "" } : {}),
            valide: rOther.statut === "valide",
          });
        }
      });
    });
    return m;
  }

  const opened = openedId ? rapports.find(r => r.id === openedId) : null;

  // ── CR-5 : page de la journée ──────────────────────────────────────────────
  // Heures attendues de chaque ouvrier (même calcul que le garde-fou) ; null
  // si les absences n'ont pas pu être lues.
  const heuresAttenduesParOuvrier = useMemo(() => {
    if (!absences) return {};
    const noms = new Set([...rapports.map(r => r.ouvrier), ...cellsJour.flatMap(c => c.ouvriers || [])].filter(Boolean));
    const m = {};
    noms.forEach(o => { m[o] = cibleOuvrierPourDate(absences, o, dateFilter).cible; });
    return m;
  }, [absences, rapports, cellsJour, dateFilter]);
  // Comptes rendus attendus par chantier : la règle des relevés journaliers
  // (étape 1D), pour que « non envoyé » ici = « journée incomplète » au Bilan.
  const attendus = useMemo(() => {
    const ids = [...new Set(cellsJour.map(c => c.chantier_id).filter(Boolean))];
    return ids.flatMap(chId => comptesRendusAttendus({ chantierId: chId, dateISO: dateFilter, cellules: cellsJour, rapports, absences })
      .attendus.map(a => ({ ...a, chantier_id: chId,
        chantier_nom: chantiers.find(c => String(c.id) === String(chId))?.nom || rapports.find(r => String(r.chantier_id) === String(chId))?.chantier_nom || null })));
  }, [cellsJour, rapports, absences, dateFilter, chantiers]);
  // CR-6 : contexte de l'écart « avancement incohérent » par chantier — mêmes
  // sources que la barre de budget du détail (heures avant = registre des
  // pointages, heures du jour = tous les comptes rendus du jour, heures
  // prévues de la tâche) et avancement de la veille d'après le journal.
  const incoherenceParChantier = useMemo(() => {
    if (!incoherence || incoherence.date !== dateFilter || !seuilsAvancement) return {};
    const m = {};
    phasages.forEach(ph => {
      const ouvrages = Array.isArray(ph.ouvrages) ? ph.ouvrages : [];
      if (ouvrages.length === 0) return;
      const ch = String(ph.chantier_id);
      m[ch] = {
        ouvrages,
        donneesParTache: donneesTachesIncoherence({
          ouvrages, date: dateFilter, journal: incoherence.journal, pointagesAvant: incoherence.pointagesAvant,
        }),
        heuresJourParTache: heuresJourParTache(rapports.filter(r => String(r.chantier_id) === ch)),
      };
    });
    return m;
  }, [incoherence, seuilsAvancement, phasages, rapports, dateFilter]);
  const classements = useMemo(() => {
    const m = {};
    rapports.forEach(r => {
      const inc = incoherenceParChantier[String(r.chantier_id)];
      m[r.id] = classerRapport(r, {
        avancementParTache: avancementParTache[r.chantier_id] || {},
        ouvriersPlanifies: [...ouvriersPlanifies],
        heuresAttendues: heuresAttenduesParOuvrier[r.ouvrier] ?? null,
        heuresJourOuvrier: heuresJourOuvrier(rapports, r.ouvrier),
        ...(inc ? { avancementIncoherent: {
          seuils: seuilsAvancement, donneesParTache: inc.donneesParTache, heuresJourParTache: inc.heuresJourParTache,
          avancementDeclareParTache: avancementsQuantiteRapport({
            rapport: r, ouvrages: inc.ouvrages, pointagesAvant: incoherence?.pointagesAvant ?? null, date: dateFilter,
          }),
        } } : {}),
      });
    });
    return m;
  }, [rapports, avancementParTache, ouvriersPlanifies, heuresAttenduesParOuvrier, incoherenceParChantier, seuilsAvancement, incoherence, dateFilter]);
  const resume = useMemo(() => resumeJournee({ rapports, classements, attendus, heuresAttenduesParOuvrier }),
    [rapports, classements, attendus, heuresAttenduesParOuvrier]);
  const joursRetard = useMemo(() => joursEnRetard(enAttenteRecents, dateFilter), [enAttenteRecents, dateFilter]);
  const rapportsRef = useRef(rapports);
  useEffect(() => { rapportsRef.current = rapports; }, [rapports]);
  const productionJour = useMemo(() => {
    if (relevesProduction.date !== dateFilter || relevesProduction.lignes == null) {
      return relevesProduction.date === dateFilter && relevesProduction.lignes == null ? { erreur: true } : null;
    }
    return productionJourneeV1({ date: dateFilter, releves: relevesProduction.lignes, rapportsValides: rapports.filter(r => r.statut === "valide") });
  }, [relevesProduction, rapports, dateFilter]);
  const productionSemaine = useMemo(() => {
    if (donneesSemaine.date !== dateFilter || !(chantiers || []).length) return null; // chantiers pas encore chargés : jamais « 0 € »
    if (donneesSemaine.releves == null) return { erreur: true };
    const semaine = productionSemaineV1({ date: dateFilter, releves: donneesSemaine.releves, chantiers, joursTravailles: donneesSemaine.joursTravailles });
    // Total inchangé ; la part sous-traitée est rangée par le module, sur les mêmes montants.
    return semaine && { ...semaine, separation: separerProductionSemaineV1({ productionSemaine: semaine, releves: donneesSemaine.releves }) };
  }, [donneesSemaine, chantiers, dateFilter]);
  // Sous-traitance du jour (projet « production sous-traitée à part », tâche
  // 2b) : chantiers sous-traités qui ont avancé ce jour-là, lus dans les
  // relevés déjà chargés pour la semaine (ils contiennent le jour affiché et
  // le dernier relevé avant, avec warnings). L'argent produit du jour de nos
  // équipes (productionJour) n'est pas touché.
  const sousTraitanceJour = useMemo(() => {
    if (donneesSemaine.date !== dateFilter || !(chantiers || []).length) return null; // chargement : jamais « 0 € »
    return sousTraitanceJourneeV1({ date: dateFilter, releves: donneesSemaine.releves, chantiers });
  }, [donneesSemaine, chantiers, dateFilter]);
  const avancementParChantier = useMemo(() => {
    const m = {};
    phasages.forEach(ph => { if (Array.isArray(ph.ouvrages) && ph.ouvrages.length) m[String(ph.chantier_id)] = avancementChantier(ph.ouvrages); });
    return m;
  }, [phasages]);
  const peutDirect = (r) => {
    // CR-6 : tant que les données du contrôle « avancement incohérent » ne
    // sont pas arrivées, pas de « Valider » direct (on ne sait pas encore).
    if (!seuilsAvancement || !incoherence || incoherence.date !== dateFilter) return false;
    const ph = phasages.find(p => p.chantier_id === r.chantier_id);
    return peutValiderDirect(r, classements[r.id], {
      journeeCloturee: !!journeeCloturee,
      suiviEnQuantite: (id) => !!(ph && Array.isArray(ph.ouvrages) && suiviPourValidation(ph.ouvrages, id, 0)),
    });
  };
  // Ordre de passage du détail (« Compte rendu 2 sur 5 », « suivant ») : les
  // comptes rendus à valider dans l'ordre de la page (par chantier).
  const ordreAValider = useMemo(() => grouperRapports(rapports.filter(r => r.statut !== "valide"), "chantier")
    .flatMap(g => g.rapports.map(r => r.id)), [rapports]);
  const suivantDe = (id) => {
    const i = ordreAValider.indexOf(id);
    const autres = [...ordreAValider.slice(i + 1), ...ordreAValider.slice(0, Math.max(0, i))].filter(x => x !== id);
    return autres.length ? rapports.find(r => r.id === autres[0]) || null : null;
  };
  // « Valider » direct : exactement la validation de la fenêtre ouverte puis
  // validée sans retouche (mêmes lignes, même garde-fou, mêmes écritures).
  async function validerDirect(r) {
    const lignes = appliquerArbitrages(lignesDepuisRapport(r), arbitrages[String(r.chantier_id)]);
    const indirectes = Array.isArray(r.heures_indirectes)
      ? r.heures_indirectes.map(h => ({ motif: h.motif || "", heures: h.heures != null ? h.heures : "" })) : [];
    await validerRapport({ rapport: r, lignes, indirectes });
  }

  // ── P6 : Clôture / Réouverture ────────────────────────────────────────────
  // Une journée est "clôturée" si une ligne existe pour la date avec statut='cloture'.
  // "reouverte" = ligne présente mais explicitement rouverte.
  const journeeCloturee = cloture && cloture.statut === "cloture";

  async function cloturerJournee() {
    if (clotureBusy) return;
    const enAttente = rapports.filter(r => r.statut !== "valide");
    if (enAttente.length > 0) {
      const ok = window.confirm(
        `${enAttente.length} rapport${enAttente.length > 1 ? "s ne sont" : " n'est"} pas encore validé${enAttente.length > 1 ? "s" : ""}.\n\n`
        + `Clôturer la journée du ${dateLabel(dateFilter)} malgré tout ?\n\n`
        + `(Tu pourras toujours rouvrir la journée plus tard, avec motif.)`
      );
      if (!ok) return;
    }
    setClotureBusy(true);
    const now = new Date().toISOString();
    const entry = { action: "cloture", par: valideur, le: now };
    try {
      if (cloture && cloture.id) {
        const newHist = [...(cloture.historique || []), entry];
        const { error } = await supabase.from("clotures_journee")
          .update({ statut: "cloture", historique: newHist, cloture_par: valideur, cloture_le: now, updated_at: now })
          .eq("id", cloture.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("clotures_journee")
          .insert({ date: dateFilter, chantier_id: null, statut: "cloture", historique: [entry], cloture_par: valideur });
        if (error) throw error;
      }
    } catch (e) {
      console.error("Clôture:", e);
      alert("La journée n'a pas pu être clôturée. Réessaie dans un instant.");
    }
    setClotureBusy(false);
    await load();
  }

  async function rouvrirJournee() {
    if (clotureBusy || !cloture?.id) return;
    if (!reopenMotif.trim()) { alert("Indique un motif de réouverture."); return; }
    setClotureBusy(true);
    const now = new Date().toISOString();
    const entry = { action: "reouverture", par: valideur, le: now, motif: reopenMotif.trim() };
    const newHist = [...(cloture.historique || []), entry];
    try {
      const { error } = await supabase.from("clotures_journee")
        .update({ statut: "reouverte", historique: newHist, updated_at: now })
        .eq("id", cloture.id);
      if (error) throw error;
    } catch (e) {
      console.error("Réouverture:", e);
      alert("La journée n'a pas pu être rouverte. Réessaie dans un instant.");
    }
    setClotureBusy(false);
    setReopenMotif("");
    setShowReopenModal(false);
    await load();
  }

  // ── Création d'une nouvelle tâche ─────────────────────────────────────────
  // Fenêtre « + Créer nouvelle tâche » (ligne libre) : création immédiate.
  // V2 : dans l'ouvrage choisi (ouvrage_id), ou « Divers / hors devis » (null,
  // créé si absent), avec nature et « Hors devis ». Pas d'heures vendues.
  // V1 (repli, chantier sans ouvrages) : crée dans plan_travaux[phase_id].
  // Retourne { tache_id, ouvrage_id?, phase_id? }.
  async function creerTacheDansPlan({ chantier_id, phase_id, nom, heures_vendues, ouvriers: ouvriersList,
    ouvrage_id = null, nature = null, hors_devis = null, cree_par = null, rapport_id = null,
    cas = null, heures_normales = null, date = null }) {
    const ph = phasages.find(p => p.chantier_id === chantier_id);
    if (!ph) {
      alert(`Aucun phasage existant pour le chantier ${chantier_id}. Crée-le d'abord depuis la page Phasage.`);
      return null;
    }
    const ouvrages = Array.isArray(ph.ouvrages) ? ph.ouvrages : [];

    // ── V2 : tâche dans un ouvrage du chantier
    if (ouvrages.length > 0) {
      const newTache = {
        ...tacheCreeeEnValidation({ id: genId(), nom, nature, hors_devis, ouvrier: cree_par, rapportId: rapport_id,
          cas, heuresNormales: heures_normales, date, auteur: valideur }),
        ouvriers: Array.isArray(ouvriersList) ? ouvriersList : [],
      };
      // Cas C (non vendu) : toujours dans « Divers / hors devis ».
      const ajout = ajouterTacheDansOuvrage(ouvrages, cas === "C" ? null : ouvrage_id, newTache, genId);
      if (ajout.erreur) {
        alert("L'ouvrage choisi n'existe plus dans le phasage de ce chantier. Recharge la page et choisis-en un autre.");
        return null;
      }
      const next = ajout.ouvrages;
      const res = await sauvegarderPhasage({
        phasageId: ph.id, revision: ph.revision ?? 0, ouvrages: next,
      });
      if (!res.ok) {
        if (res.code === "conflit") { setConflitPhasage(true); return null; }
        console.error("creerTacheDansOuvrage:", res.code);
        alert(MESSAGE_ERREUR_ECRITURE);
        return null;
      }
      setPhasages(prev => prev.map(p => p.id === ph.id ? { ...p, ouvrages: next, revision: res.revision } : p));
      return { tache_id: newTache.id, ouvrage_id: ajout.ouvrage.id, phase_id: null };
    }

    // ── V1 (repli) : plan_travaux
    const plan = { ...(ph.plan_travaux || {}) };
    const existing = Array.isArray(plan[phase_id]) ? [...plan[phase_id]] : [];
    const newTache = {
      id: genId(), nom: nom.trim(),
      heures_vendues: parseFloat(heures_vendues) || 0,
      heures_estimees: 0, heures_reelles: 0, cout_materiel: 0,
      ouvriers: Array.isArray(ouvriersList) ? ouvriersList : [],
      avancement: 0, date_prevue: null, _cree_depuis_validation: true,
    };
    plan[phase_id] = [...existing, newTache];
    const resPlan = await sauvegarderPhasage({
      phasageId: ph.id, revision: ph.revision ?? 0, plan_travaux: plan,
    });
    if (!resPlan.ok) {
      if (resPlan.code === "conflit") { setConflitPhasage(true); return null; }
      console.error("creerTacheDansPlan:", resPlan.code);
      alert(MESSAGE_ERREUR_ECRITURE);
      return null;
    }
    // La révision suit l'écriture : sans elle, l'enregistrement suivant de ce
    // phasage (avancement à la validation) partait d'une révision périmée et
    // tombait en conflit.
    setPhasages(prev => prev.map(p => p.id === ph.id ? { ...p, plan_travaux: plan, revision: resPlan.revision } : p));
    return { tache_id: newTache.id, phase_id };
  }

  // ── Validation (P3 + P4 corrections + P5 avancement arbitré) ──────────────
  // Reçoit l'état corrigé de la modale : `lignes` (liste éditée) + `indirectes`.
  async function validerRapport({ rapport, lignes: lignesSaisies, indirectes }) {
    if (!rapport || rapport.statut === "valide") return;
    let lignes = lignesSaisies;

    // Garde-fou anti-régression P5 : repérer toute ligne avec tache_id dont
    // l'avancement arbitré est INFÉRIEUR à l'avancement actuel du plan.
    const avancementsChantier = avancementParTache[rapport.chantier_id] || {};
    const regressions = [];
    lignes.forEach(li => {
      if (!li.tache_id) return;
      const arb = li.avancement_arbitre;
      if (arb == null || arb === "") return;
      const av = parseInt(arb) || 0;
      const ancien = avancementsChantier[String(li.tache_id)];
      if (ancien != null && av < ancien) {
        regressions.push({ planifie: li.planifie, ancien, nouveau: av });
      }
    });
    if (regressions.length > 0) {
      const msg = "Attention, baisse d'avancement détectée :\n\n"
                + regressions.map(r => `• « ${r.planifie} » : ${r.ancien}% → ${r.nouveau}%`).join("\n")
                + "\n\nConfirmer la validation ?";
      if (!window.confirm(msg)) return;
    }

    // ── GARDE-FOU HEURES JOURNÉE ───────────────────────────────────────────
    // Le CR mobile impose déjà la cible du jour. On refait le contrôle ici,
    // après les éventuelles corrections du conducteur, AVANT toute écriture
    // dans pointages. Le contrôle porte sur la journée entière de l'ouvrier :
    // tous ses rapports/chantiers + un seul trajet journalier.
    const rapportsMemeJourGuard = rapports.filter(r =>
      r.ouvrier === rapport.ouvrier && r.date_rapport === rapport.date_rapport
    );
    const heuresEditeesRapportGuard = lignes.reduce((sum, l) => sum + (parseFloat(l.heures) || 0), 0)
      + indirectes.reduce((sum, x) => sum + (parseFloat(x.heures) || 0), 0);
    const heuresHorsTrajetJour = rapportsMemeJourGuard.reduce((sum, r) =>
      sum + (r.id === rapport.id ? heuresEditeesRapportGuard : heuresDeclareesRapport(r)), 0
    );
    const trajetJourH = ((parseInt(rapport.trajet_matin_min) || 0) + (parseInt(rapport.trajet_soir_min) || 0)) / 60;
    const totalJourValide = heuresHorsTrajetJour + trajetJourH;
    const totalJourDeclare = rapportsMemeJourGuard.reduce((sum, r) => sum + heuresDeclareesRapport(r), 0) + trajetJourH;

    // Même calcul que la cible du compte rendu ouvrier : exception de date
    // Admin > rythme 4j/5j, moins les absences de l'ouvrier (Réglages → Ressources).
    let heuresAttendues = heuresAttenduesPourDate(rapport.date_rapport);
    let explicationAttendu = null;
    if (heuresAttendues != null) {
      try {
        const donnees = await chargerAbsencesOuvriers();
        const c = cibleOuvrierPourDate(donnees, rapport.ouvrier, frToISO(rapport.date_rapport));
        heuresAttendues = c.cible;
        explicationAttendu = !donnees.ok ? "absences non vérifiées : lecture impossible"
          : !c.ficheTrouvee ? "absences non vérifiées : fiche ressource introuvable pour ce prénom"
          : c.explication;
      } catch (e) {
        console.warn("Garde-fou heures — lecture des absences :", e);
        explicationAttendu = "absences non vérifiées : lecture impossible";
      }
    }

    let exceptionHeures = null;
    const ecartHeures = heuresAttendues == null ? 0 : totalJourValide - heuresAttendues;
    if (heuresAttendues != null && Math.abs(ecartHeures) > 0.01) {
      const sens = ecartHeures > 0 ? `+${fmtH(ecartHeures)}h` : `-${fmtH(Math.abs(ecartHeures))}h`;
      const deverrouiller = window.confirm(
        `⚠️ Garde-fou heures — ${rapport.ouvrier}\n\n`
        + `Déclaré par l'ouvrier : ${fmtH(totalJourDeclare)}h\n`
        + `Après validation : ${fmtH(totalJourValide)}h\n`
        + `Attendu : ${fmtH(heuresAttendues)}h${explicationAttendu ? ` (${explicationAttendu})` : ""}\n`
        + `Écart : ${sens}\n\n`
        + `La validation est bloquée.\n\n`
        + `S'agit-il réellement d'une journée exceptionnelle ?`
      );
      if (!deverrouiller) return;

      const motif = window.prompt(
        `Journée exceptionnelle — motif obligatoire\n\n`
        + `Explique pourquoi ${rapport.ouvrier} doit être validé à ${fmtH(totalJourValide)}h au lieu de ${fmtH(heuresAttendues)}h :`
      );
      if (!motif?.trim()) {
        alert("Validation annulée : un motif est obligatoire pour déverrouiller le garde-fou.");
        return;
      }
      exceptionHeures = {
        actif: true,
        motif: motif.trim(),
        heures_attendues: heuresAttendues,
        heures_declarees: Math.round(totalJourDeclare * 100) / 100,
        heures_validees: Math.round(totalJourValide * 100) / 100,
        ecart: Math.round(ecartHeures * 100) / 100,
        par: valideur,
      };
    }

    setValidating(true);

    // Phasage du chantier, tenu à jour au fil des écritures de CETTE
    // validation : chaque enregistrement repart de la dernière révision
    // (sinon le second tombait en conflit avec le premier).
    let phCourant = phasages.find(p => p.chantier_id === rapport.chantier_id) || null;
    // Journal d'avancement daté : chaque changement d'avancement écrit par
    // cette validation est daté du JOUR DU RAPPORT (pas du jour de validation).
    const journalCR = { source: "validation_cr", date: frToISO(rapport.date_rapport), rapport_id: rapport.id, auteur: valideur };
    const sauvegarderCR = (args) => sauvegarderPhasage({ ...args, journal: journalCR });
    const majPhCourant = (patch) => {
      phCourant = { ...phCourant, ...patch };
      const id = phCourant.id;
      setPhasages(prev => prev.map(p => p.id === id ? { ...p, ...patch } : p));
    };

    // 0) NOUVELLES TÂCHES PROPOSÉES par l'ouvrier : créées AVANT les pointages,
    //    dans l'ouvrage retenu, avec un identifiant dérivé du rapport et de la
    //    ligne (une validation relancée retrouve la tâche, jamais de doublon).
    //    Échec ou conflit : rien n'est écrit, le rapport reste à valider.
    if (lignes.some(propositionACreer)) {
      const res = await enregistrerCreationsProposees({
        phasage: phCourant, lignes, rapport, genId, sauvegarder: sauvegarderCR, auteur: valideur,
      });
      if (!res.ok) {
        if (res.code === "sans_ouvrages") {
          alert("Ce chantier n'a pas de phasage par ouvrages : impossible de créer les nouvelles tâches proposées.\n\n"
            + "Rattache ces lignes à une tâche existante ou laisse-les en tâche libre, puis revalide.");
        } else if (res.code === "erreurs") {
          alert("Le rapport N'A PAS été validé :\n\n"
            + res.erreurs.map(e => `• « ${e.planifie || "(sans nom)"} » : ${e.code === "nom_vide"
              ? "donne un nom à la nouvelle tâche"
              : e.code === "heures_normales"
                ? "cas B : indique les heures normales de ce travail"
                : "l'ouvrage proposé n'existe plus sur ce chantier, choisis-en un autre"}`).join("\n"));
        } else if (res.code === "conflit") {
          setConflitPhasage(true);
          alert("Le phasage de ce chantier a été modifié ailleurs pendant ta validation.\n\n"
            + "Le rapport N'A PAS été validé et aucune tâche n'a été créée. "
            + "Ferme cette fenêtre, clique sur « Recharger la version récente », puis revalide.");
        } else {
          console.error("Création des nouvelles tâches proposées:", res.code);
          alert(`${MESSAGE_ERREUR_ECRITURE}\n\nLe rapport N'A PAS été validé.`);
        }
        setValidating(false);
        return;
      }
      if (res.ecrit) majPhCourant({ ouvrages: res.phasage.ouvrages, revision: res.phasage.revision });
      lignes = res.lignes;
    }

    const taux = parseFloat(tauxHoraires?.[rapport.ouvrier]) || 0;
    const phasage_id = phasageIdParChantier[rapport.chantier_id] || null;
    // pointages.date est de type Postgres date → on convertit le format FR si besoin
    const dateISO = frToISO(rapport.date_rapport);

    // 1) Construit les écritures de pointages du rapport : tâches (heures > 0,
    //    doublons fusionnés), heures indirectes, et trajet réparti en centimes
    //    exacts entre les N chantiers du jour. Logique PARTAGÉE avec l'outil de
    //    ré-génération (Admin → Pointages) via buildPointagesRapport().
    const rapportsMemeJour = rapports.filter(r =>
      r.ouvrier === rapport.ouvrier && r.date_rapport === rapport.date_rapport
    );
    // Trajet pondéré par le temps passé sur chaque chantier : on constitue les
    // heures de chaque rapport du jour dans l'ordre stable (par id). Pour CE
    // rapport, on prend les heures ÉDITÉES (ce qui sera réellement écrit), pas
    // le déclaré brut ; pour les autres, leur déclaré.
    const rapportsMemeJourTri = [...rapportsMemeJour]
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const heuresEditeesRapport = lignes.reduce((s, l) => s + (parseFloat(l.heures) || 0), 0)
      + indirectes.reduce((s, x) => s + (parseFloat(x.heures) || 0), 0);
    const heuresParRapportDuJour = rapportsMemeJourTri.map(r =>
      r.id === rapport.id ? heuresEditeesRapport : heuresDeclareesRapport(r)
    );
    const lignesPointages = buildPointagesRapport({
      chantier_id: rapport.chantier_id,
      ouvrier: rapport.ouvrier,
      dateISO,
      taux,
      phasage_id,
      rapport_id: rapport.id,
      valide_par: valideur,
      taskLines: taskLinesPourPointages(lignes),
      indirectLines: indirectes,
      trajetMinTotal: (parseInt(rapport.trajet_matin_min) || 0) + (parseInt(rapport.trajet_soir_min) || 0),
      nbChantiersDuJour: Math.max(1, rapportsMemeJour.length),
      rangRapport: rangRapportDuJour(rapport, rapportsMemeJour),
      heuresParRapportDuJour,
    });

    // ── INTÉGRITÉ : le registre AVANT le marquage « validé » ────────────────
    // On enregistre les pointages en premier. Si l'écriture échoue, on ARRÊTE
    // tout : le rapport n'est PAS marqué validé. Sans ça, une erreur d'insert
    // (ex. collision sur l'index unique) laissait un CR « validé » sans aucune
    // heure au registre — perte silencieuse (bug corrigé).
    //
    // Nettoyage préalable : on supprime d'éventuels pointages déjà liés à ce
    // rapport (re-validation, reprise après échec) pour repartir propre et ne
    // pas déclencher de faux doublon sur l'index unique.
    {
      const { error: delErr } = await supabase.from("pointages").delete().eq("rapport_id", rapport.id);
      if (delErr) {
        console.error("Nettoyage pointages avant validation:", delErr);
        alert("⚠️ Impossible de préparer l'enregistrement des heures (nettoyage).\n\n"
          + "Le rapport N'A PAS été validé. Réessaie ; si l'erreur persiste, préviens un administrateur.");
        setValidating(false);
        return;
      }
    }
    if (lignesPointages.length > 0) {
      const { error: insErr } = await supabase.from("pointages").insert(lignesPointages);
      if (insErr) {
        console.error("Insert pointages:", insErr);
        const doublon = insErr.code === "23505";
        alert(
          "⚠️ Les heures de ce rapport n'ont pas pu être enregistrées.\n\n"
          + "Le rapport N'A PAS été validé — aucune heure n'a été écrite au registre.\n\n"
          + (doublon
              ? "Cause probable : deux lignes pointent vers la même tâche du plan. "
                + "Regroupe-les sur une seule ligne (en additionnant les heures) puis revalide."
              : "Réessaie dans un instant ; si cela se reproduit, préviens un administrateur.")
          + "\n\nCorrige puis réessaie — il n'y a pas de risque de double comptage."
        );
        setValidating(false);
        return;
      }
    }

    // 1-bis) QUANTITÉS POSÉES : l'avancement d'une tâche suivie en quantité
    //   résulte du cumul (point de départ + quantités validées) RELU EN BASE
    //   après l'écriture des pointages — une validation simultanée d'un autre
    //   rapport sur la même tâche est donc comptée. Point de départ posé à la
    //   première quantité, marqueur « terminée » si la case est cochée.
    let patchesQuantite = {};
    const tachesQte = [...new Set(lignes.filter(li => li.qte && li.tache_id).map(li => String(li.tache_id)))];
    if (tachesQte.length > 0 && Array.isArray(phCourant?.ouvrages)) {
      const { data: pq, error: pqErr } = await supabase.from("pointages")
        .select("tache_id, quantite_validee").eq("chantier_id", rapport.chantier_id).in("tache_id", tachesQte);
      if (pqErr) {
        console.error("Relecture des quantités validées:", pqErr);
        alert("Les heures et les quantités sont enregistrées, mais l'avancement des tâches suivies en quantité "
          + "n'a pas pu être recalculé.\n\nRouvre ce rapport (« Corriger ») puis revalide-le.");
      } else {
        patchesQuantite = majTachesQuantite({
          ouvrages: phCourant.ouvrages, lignes, sommes: sommesParTache(pq), rapportId: rapport.id, le: new Date().toISOString(),
        });
      }
    }

    // 2) Avancement arbitré → update plan_travaux. On regroupe par tache_id
    //    (si plusieurs lignes pointent la même tâche, on prend la valeur la
    //    plus haute parmi les arbitrés saisis — cohérent avec le garde-fou
    //    anti-régression : on ne baisse jamais sans confirmation explicite).
    const arbitresParTache = {};
    lignes.forEach(li => {
      if (!li.tache_id || !li.phase_id) return;
      const arb = li.avancement_arbitre;
      if (arb == null || arb === "") return;
      const av = parseInt(arb) || 0;
      const key = `${li.phase_id}::${li.tache_id}`;
      if (arbitresParTache[key] == null || av > arbitresParTache[key]) {
        arbitresParTache[key] = av;
      }
    });
    if (Object.keys(arbitresParTache).length > 0) {
      const ph = phCourant;
      if (ph) {
        const plan = { ...(ph.plan_travaux || {}) };
        let touched = false;
        Object.entries(arbitresParTache).forEach(([key, av]) => {
          const [phaseId, tacheId] = key.split("::");
          const arr = Array.isArray(plan[phaseId]) ? [...plan[phaseId]] : [];
          const i = arr.findIndex(t => String(t.id) === String(tacheId));
          if (i >= 0) {
            arr[i] = { ...arr[i], avancement: av };
            plan[phaseId] = arr;
            touched = true;
          }
        });
        if (touched) {
          const resAv = await sauvegarderPhasage({
            phasageId: ph.id, revision: ph.revision ?? 0, plan_travaux: plan,
          });
          if (!resAv.ok) {
            if (resAv.code === "conflit") setConflitPhasage(true);
            else console.error("Update plan_travaux avancement:", resAv.code);
          } else {
            majPhCourant({ plan_travaux: plan, revision: resAv.revision });
          }
        }
      }
    }

    // 2-bis) DOUBLE ÉCRITURE V2 : on reporte l'avancement arbitré sur les tâches
    //   d'ouvrage (phasages.ouvrages[].taches[]). Match par tache_id en priorité
    //   (l'auto-match a rattaché une vraie tâche du plan, même si le nom écrit
    //   par l'ouvrier diffère), puis fallback par nom si aucun tache_id.
    //   Additif : ne touche pas plan_travaux ci-dessus.
    const arbitresParId = {};
    const arbitresParNom = {};
    lignes.forEach(li => {
      const arb = li.avancement_arbitre;
      if (arb == null || arb === "") return;
      const av = parseInt(arb) || 0;
      if (li.tache_id) {
        const k = String(li.tache_id);
        if (arbitresParId[k] == null || av > arbitresParId[k]) arbitresParId[k] = av;
      } else {
        const nom = (li.planifie || "").trim().toLowerCase();
        if (!nom) return;
        if (arbitresParNom[nom] == null || av > arbitresParNom[nom]) arbitresParNom[nom] = av;
      }
    });
    if (Object.keys(arbitresParId).length > 0 || Object.keys(arbitresParNom).length > 0
        || Object.keys(patchesQuantite).length > 0) {
      const phV2 = phCourant;
      if (phV2 && Array.isArray(phV2.ouvrages)) {
        let touchedO = false;
        const ouvragesNext = phV2.ouvrages.map(o => ({
          ...o,
          taches: (o.taches || []).map(t => {
            const tid = String(t.id || "");
            // Tâche suivie en quantité : l'avancement vient du cumul (1-bis).
            if (tid && patchesQuantite[tid]) {
              touchedO = true;
              return appliquerPatchTache(t, patchesQuantite[tid]);
            }
            if (tid && arbitresParId[tid] != null) {
              touchedO = true;
              return { ...t, avancement: arbitresParId[tid] };
            }
            const nomA = [nomTache(t), nomTacheDevis(t)].map(n => n.toLowerCase()).find(n => n && arbitresParNom[n] != null);
            if (nomA) {
              touchedO = true;
              return { ...t, avancement: arbitresParNom[nomA] };
            }
            return t;
          }),
        }));
        if (touchedO) {
          const resO = await sauvegarderCR({
            phasageId: phV2.id, revision: phV2.revision ?? 0, ouvrages: ouvragesNext,
          });
          if (!resO.ok) {
            if (resO.code === "conflit") setConflitPhasage(true);
            else console.error("Update ouvrages avancement (double écriture):", resO.code);
          } else {
            majPhCourant({ ouvrages: ouvragesNext, revision: resO.revision });
          }
        }
      }
    }

    // 3) Marque le rapport comme validé + trace l'éventuel déverrouillage
    // exceptionnel du garde-fou. Le déclaratif d'origine reste inchangé.
    const valideLe = new Date().toISOString();
    const exceptionHeuresTrace = exceptionHeures ? { ...exceptionHeures, le: valideLe } : null;
    let { error: upErr } = await supabase.from("rapports")
      .update({
        statut: "valide", valide_par: valideur, valide_le: valideLe,
        exception_heures: exceptionHeuresTrace,
      })
      .eq("id", rapport.id);
    if (upErr && /statut|valide_par|valide_le/.test(upErr.message || "")) {
      console.warn("Colonne statut/valide_* absente, repli sans marquage de statut.");
      upErr = null;
    }
    if (upErr) console.error("Update rapport statut:", upErr);

    // Relevé journalier du jour du rapport (et des jours suivants) : recalcul
    // en arrière-plan, jamais bloquant.
    // Une fois le relevé recalculé, l'argent produit du jour est relu.
    // Un compte rendu dispense l'ouvrier des autres chantiers où il était
    // planifié ce jour-là : leur relevé (complétude) est recalculé aussi.
    if (dateISO === dateFilter) cellsJour.filter(c => String(c.chantier_id) !== String(rapport.chantier_id)
      && (c.ouvriers || []).some(o => normalizeNom(o) === normalizeNom(rapport.ouvrier)))
      .forEach(c => demanderRecalculReleve({ chantierId: c.chantier_id, date: dateISO }));
    demanderRecalculReleve({ chantierId: rapport.chantier_id, date: dateISO })
      .then(() => { if (dateISO === dateFilterRef.current) { chargerRelevesProduction(dateISO, rapportsRef.current); chargerProductionSemaine(dateISO); } });

    setValidating(false);
    setOpenedId(null);
    await load();
    return true; // « Valider et passer au suivant » n'avance qu'après une validation réussie
  }

  // ── Correction du chantier d'un rapport ────────────────────────────────────
  // L'ouvrier s'est trompé de chantier dans son compte rendu : on réaffecte le
  // rapport (non validé) à un autre chantier. Les tache_id/phase_id des lignes
  // pointaient vers le plan de l'ANCIEN chantier — on les détache pour que
  // l'auto-match se relance sur le plan du nouveau chantier à la réouverture.
  async function changerChantierRapport(rapport, newChantierId) {
    if (!rapport || !newChantierId || String(newChantierId) === String(rapport.chantier_id)) return;
    if (rapport.statut === "valide") {
      alert("Ce rapport est déjà validé — clique d'abord sur « Corriger » pour le rouvrir.");
      return;
    }
    const ch = chantiers.find(c => String(c.id) === String(newChantierId));
    const nomNew = ch?.nom || newChantierId;
    if (!window.confirm(
      `Réaffecter ce rapport au chantier « ${nomNew} » ?\n\n`
      + "Les lignes seront détachées du plan de l'ancien chantier et "
      + "l'auto-détection se relancera sur le plan du nouveau chantier."
    )) return;
    setValidating(true);
    const tachesNext = (rapport.taches || []).map(t => ({ ...t, tache_id: null, phase_id: null, ouvrage_id: null }));
    const { error } = await supabase.from("rapports")
      .update({ chantier_id: newChantierId, chantier_nom: nomNew, taches: tachesNext })
      .eq("id", rapport.id);
    if (error) {
      console.error("Changement de chantier:", error);
      alert("Le chantier de ce compte rendu n'a pas pu être changé. Réessaie dans un instant.");
      setValidating(false);
      return;
    }
    setValidating(false);
    await load(); // recharge rapports + phasages (dont celui du nouveau chantier)
  }

  // ── Bascule d'une ligne vers un AUTRE chantier ─────────────────────────────
  // Cas : l'ouvrier a déclaré toutes ses heures sur un chantier alors qu'il en
  // a passé une partie ailleurs. Une ligne (ou une partie de ses heures) est
  // déplacée dans le rapport du même ouvrier / même jour pour le chantier cible
  // — créé s'il n'existe pas, complété sinon. Le rapport cible reste « en
  // attente » : c'est en le validant que ses pointages seront écrits sur le bon
  // chantier ; le trajet du jour se re-pondère de lui-même (même trajet porté
  // par chaque rapport du jour, quote-part au temps passé).
  // Trace : la tâche déplacée porte `bascule_depuis` ; la tâche d'origine garde
  // ses heures déclarées (`heures_declarees_origine`) + la liste `bascules`, et
  // reste dans le rapport à 0h si tout a été déplacé (sans avancement pour ne
  // rien écrire au plan du mauvais chantier).
  async function basculerLigneVersChantier({ rapport, ligne, chantierId, heures }) {
    if (!rapport || !ligne || !chantierId) return false;
    if (String(chantierId) === String(rapport.chantier_id)) return false;
    if (rapport.statut === "valide") {
      alert("Ce rapport est déjà validé — clique d'abord sur « Corriger » pour le rouvrir.");
      return false;
    }
    if (journeeCloturee) {
      alert("La journée est clôturée — rouvre-la d'abord pour basculer des heures.");
      return false;
    }
    const h = Math.round((parseFloat(heures) || 0) * 100) / 100;
    if (h <= 0) { alert("Indique un nombre d'heures supérieur à 0."); return false; }
    const ch = chantiers.find(c => String(c.id) === String(chantierId));
    const nomNew = ch?.nom || String(chantierId);
    const cible = rapports.find(r =>
      r.ouvrier === rapport.ouvrier
      && r.date_rapport === rapport.date_rapport
      && String(r.chantier_id) === String(chantierId)
    );
    if (cible?.statut === "valide") {
      alert(`Le rapport de ${rapport.ouvrier} sur « ${nomNew} » est déjà validé — ouvre-le et clique sur « Corriger » avant d'y basculer des heures.`);
      return false;
    }
    const le = new Date().toISOString();
    const tacheDeplacee = ligneBasculee(ligne, { heures: h, rapport, valideur, le });
    // Source : retire les heures de la tâche d'origine (les index des lignes de
    // la modale pointent sur rapport.taches[] — on ne supprime jamais l'entrée).
    const tachesSrc = [...(rapport.taches || [])];
    const idx = ligne.origineIdx;
    if (idx != null && tachesSrc[idx]) {
      const t = tachesSrc[idx];
      const avant = parseFloat(t.heures_reelles) || 0;
      const reste = Math.max(0, Math.round((avant - h) * 100) / 100);
      tachesSrc[idx] = {
        ...t,
        heures_reelles: reste,
        heures_declarees_origine: t.heures_declarees_origine ?? avant,
        avancement: reste > 0 ? t.avancement : null,
        bascules: [...(t.bascules || []), { vers_chantier_id: chantierId, vers_chantier_nom: nomNew, heures: h, par: valideur, le }],
      };
    }

    setValidating(true);
    let err = null;
    if (cible) {
      ({ error: err } = await supabase.from("rapports")
        .update({ taches: [...(cible.taches || []), tacheDeplacee] })
        .eq("id", cible.id));
    } else {
      // Même gabarit que l'envoi mobile (RapportMobile) : le trajet du jour est
      // recopié tel quel, chaque rapport n'en écrit que sa quote-part.
      let payload = {
        ouvrier: rapport.ouvrier,
        chantier_id: chantierId,
        chantier_nom: nomNew,
        date_rapport: rapport.date_rapport,
        semaine: rapport.semaine || null,
        taches: [tacheDeplacee],
        heures_indirectes: [],
        remarque: `Heures basculées depuis « ${rapport.chantier_nom || rapport.chantier_id} » par ${valideur} (validation de fin de journée).`,
        photos_chantier: [],
        trajet_matin_min: parseInt(rapport.trajet_matin_min) || 0,
        trajet_soir_min: parseInt(rapport.trajet_soir_min) || 0,
      };
      const optionalCols = ["trajet_matin_min", "trajet_soir_min", "photos_chantier", "heures_indirectes", "semaine"];
      ({ error: err } = await supabase.from("rapports").insert(payload));
      while (err && err.code === "42703") {
        const dropped = optionalCols.find(c => new RegExp(c).test(err.message || ""));
        if (!dropped) break;
        delete payload[dropped];
        ({ error: err } = await supabase.from("rapports").insert(payload));
      }
    }
    if (err) {
      console.error("Bascule vers un autre chantier:", err);
      alert(`Impossible de basculer ces heures vers « ${nomNew} ». Rien n'a été modifié : réessaie dans un instant.`);
      setValidating(false);
      return false;
    }
    const { error: srcErr } = await supabase.from("rapports").update({ taches: tachesSrc }).eq("id", rapport.id);
    if (srcErr) {
      console.error("Bascule — mise à jour du rapport d'origine:", srcErr);
      alert(`Les ${fmtH(h)}h ont bien été ajoutées sur « ${nomNew} », mais le rapport d'origine n'a pas pu être mis à jour.\n\nRetire ces heures à la main sur la ligne avant de valider.`);
    }
    setValidating(false);
    await load(); // recharge rapports (dont le nouveau) + phasage du chantier cible
    return true;
  }

  // ── Correction d'un rapport déjà validé (dé-validation) ───────────────────
  // Permet de rouvrir un rapport validé pour corriger une erreur de saisie.
  // On supprime les pointages issus de ce rapport (ils seront recréés à la
  // re-validation) et on repasse le rapport en "en_attente". La modale reste
  // ouverte et redevient éditable. Note : on revient au déclaratif d'origine
  // de l'ouvrier (les corrections précédentes vivaient dans les pointages) ;
  // le conducteur ressaisit la correction puis revalide.
  async function devaliderRapport(rapport) {
    if (!rapport || rapport.statut !== "valide") return;
    if (journeeCloturee) {
      alert("La journée est clôturée — rouvre-la d'abord (bouton « Rouvrir la journée ») pour corriger un rapport.");
      return;
    }
    if (!window.confirm(
      "Rouvrir ce rapport pour correction ?\n\n"
      + "Les pointages enregistrés pour ce rapport seront supprimés et recréés "
      + "lors de la prochaine validation. Le rapport repart de la déclaration "
      + "d'origine de l'ouvrier."
    )) return;
    setValidating(true);
    // 0) Tâches suivies en quantité touchées par ce rapport (lecture avant
    //    suppression ; en échec — colonnes absentes — il n'y en a pas).
    const { data: ptsQte } = await supabase.from("pointages")
      .select("tache_id, quantite_validee").eq("rapport_id", rapport.id);
    const tachesQte = [...new Set((ptsQte || [])
      .filter(p => p.tache_id && p.quantite_validee !== null && p.quantite_validee !== undefined)
      .map(p => String(p.tache_id)))];
    // 1) Supprime les pointages issus de ce rapport.
    const { error: delErr } = await supabase.from("pointages").delete().eq("rapport_id", rapport.id);
    if (delErr) {
      console.error("Delete pointages (dévalidation):", delErr);
      alert("Erreur lors de la suppression des pointages — correction annulée.");
      setValidating(false);
      return;
    }
    // 2) Repasse le rapport en attente (repli si colonnes de statut absentes).
    let { error: upErr } = await supabase.from("rapports")
      .update({ statut: "en_attente", valide_par: null, valide_le: null })
      .eq("id", rapport.id);
    if (upErr && /statut|valide_par|valide_le/.test(upErr.message || "")) upErr = null;
    if (upErr) console.error("Update rapport statut (dévalidation):", upErr);
    // 2-bis) Quantités posées : le cumul a baissé avec les pointages supprimés.
    //   L'avancement des tâches touchées est recalculé, et le marqueur
    //   « terminée » posé par CE rapport retiré. En cas d'échec, la prochaine
    //   validation d'une ligne de la tâche le recalcule.
    if (tachesQte.length > 0) {
      const ph = phasages.find(p => p.chantier_id === rapport.chantier_id);
      if (ph && Array.isArray(ph.ouvrages)) {
        const { data: pq, error: pqErr } = await supabase.from("pointages")
          .select("tache_id, quantite_validee").eq("chantier_id", rapport.chantier_id).in("tache_id", tachesQte);
        const patches = pqErr ? {} : majTachesApresDevalidation({
          ouvrages: ph.ouvrages, tacheIds: tachesQte, sommes: sommesParTache(pq), rapportId: rapport.id,
        });
        if (Object.keys(patches).length > 0) {
          const next = appliquerPatches(ph.ouvrages, patches);
          // Journal : correction de l'avancement des tâches suivies en quantité,
          // datée du jour du rapport rouvert.
          const resQ = await sauvegarderPhasage({ phasageId: ph.id, revision: ph.revision ?? 0, ouvrages: next,
            journal: { source: "correction", date: frToISO(rapport.date_rapport), rapport_id: rapport.id, auteur: valideur } });
          if (resQ.ok) {
            setPhasages(prev => prev.map(p => p.id === ph.id ? { ...p, ouvrages: next, revision: resQ.revision } : p));
          } else {
            if (resQ.code === "conflit") setConflitPhasage(true);
            alert("Rapport rouvert. L'avancement des tâches suivies en quantité n'a pas pu être recalculé tout de suite "
              + "(le phasage a été modifié ailleurs) : il le sera à la prochaine validation de ces tâches.");
          }
        } else if (pqErr) {
          console.error("Relecture des quantités (dévalidation):", pqErr);
        }
      }
    }
    // Le rapport n'est plus validé : relevé de son jour à recalculer.
    demanderRecalculReleve({ chantierId: rapport.chantier_id, date: frToISO(rapport.date_rapport) });
    // 3) Met à jour l'état local : la modale (opened dérivé de rapports)
    //    redevient éditable sans se fermer.
    setRapports(prev => prev.map(r => r.id === rapport.id
      ? { ...r, statut: "en_attente", valide_par: null, valide_le: null }
      : r));
    setValidating(false);
  }

  return (
    <div className="page-padding" data-validation-defilement style={{ flex: 1, overflowY: "auto", padding: "24px 28px", background: T.bg, minHeight: 0,
      WebkitOverflowScrolling: "touch", ...(isMobile ? { overflowX: "hidden" } : null) }}>
      {/* Conflit d'écriture sur le phasage. Aucun bouton de forçage : on
          recharge la version récente, puis on refait la validation. */}
      {conflitPhasage && (
        <div style={{
          display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
          padding: "11px 14px", marginBottom: 14, borderRadius: RADIUS.md || 8,
          background: "#e15a5a18", border: "1px solid #e15a5a55", color: "#e15a5a",
          fontSize: 13, fontWeight: 700,
        }}>
          Ce phasage a été modifié ailleurs. La validation n'a pas été enregistrée
          afin de protéger les données récentes.
          <button onClick={async () => { await load(); setConflitPhasage(false); }} style={{
            marginLeft: "auto", padding: "7px 14px", borderRadius: RADIUS.sm || 6, border: "none",
            background: "#e15a5a", color: "#fff", fontFamily: "inherit",
            fontSize: 12, fontWeight: 800, cursor: "pointer", ...doigt,
          }}>Recharger la version récente</button>
        </div>
      )}
      {/* P6 : Bandeau d'information si journée clôturée */}
      {journeeCloturee && (
        <div style={{
          padding: "10px 14px", borderRadius: RADIUS.md, marginBottom: 12,
          background: "rgba(245,166,35,0.08)", border: "1px solid rgba(245,166,35,0.30)",
          display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
        }}>
          <Icon as={Lock} size={16} color="#b27416"/>
          <div style={{ flex: 1, minWidth: 0, color: "#b27416", fontSize: 13 }}>
            <strong>Journée clôturée</strong>{cloture?.cloture_par ? ` par ${cloture.cloture_par}` : ""}
            {cloture?.cloture_le ? ` le ${new Date(cloture.cloture_le).toLocaleString("fr-FR", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}
            {" · "}validation des rapports verrouillée.
          </div>
          {(cloture?.historique || []).length > 0 && (
            <button onClick={() => setShowHistorique(true)} style={{
              padding: "4px 10px", borderRadius: RADIUS.md,
              border: "1px solid rgba(178,116,22,0.4)", background: "transparent", color: "#b27416",
              fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", ...doigt,
            }}>Historique ({cloture.historique.length})</button>
          )}
        </div>
      )}

      {loading ? (
        <div style={{ padding: 40, textAlign: "center", color: T.textSub }}>Chargement…</div>
      ) : (
        <ValidationJournee
          T={T} acc={acc}
          dateFilter={dateFilter} setDateFilter={setDateFilter} titreDate={dateLabel(dateFilter)}
          actionsEntete={!clotureTableManquante && (
            journeeCloturee ? (
              <button onClick={() => setShowReopenModal(true)} disabled={clotureBusy} style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                padding: "6px 12px", borderRadius: RADIUS.md,
                border: "1px solid rgba(245,166,35,0.4)",
                background: "rgba(245,166,35,0.10)", color: "#b27416",
                fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                ...(isMobile ? { minHeight: 44, flex: 1, justifyContent: "center" } : null),
              }}>
                <Icon as={LockOpen} size={14}/> Rouvrir
              </button>
            ) : (
              <button onClick={cloturerJournee} disabled={clotureBusy} style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                padding: "6px 12px", borderRadius: RADIUS.md,
                border: `1px solid ${acc.border}`,
                background: acc.bg10, color: acc.accent,
                fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                ...(isMobile ? { minHeight: 44, flex: 1, justifyContent: "center" } : null),
              }}>
                <Icon as={Lock} size={14}/> Clôturer la journée
              </button>
            )
          )}
          rapports={rapports} besoins={besoinsJour} classements={classements} attendus={attendus} resume={resume} joursRetard={joursRetard}
          avancementParChantier={avancementParChantier}
          productionJour={productionJour}
          productionSemaine={productionSemaine}
          sousTraitanceJour={sousTraitanceJour}
          arbitrages={arbitrages}
          onAppliquerArbitrage={appliquerArbitrage}
          peutDirect={peutDirect} onValiderDirect={validerDirect} onOuvrir={setOpenedId}
          validating={validating} journeeCloturee={!!journeeCloturee}
        />
      )}

      {opened && (
        <ModaleRapport
          // La clé inclut le chantier : un changement de chantier remonte la
          // modale à neuf (lignes ré-initialisées depuis les tâches détachées,
          // auto-match relancé sur le plan du nouveau chantier).
          key={`${opened.id}:${opened.chantier_id}`}
          rapport={opened}
          chantiers={chantiersChoix}
          onChangerChantier={(chId) => changerChantierRapport(opened, chId)}
          onBasculerLigne={(args) => basculerLigneVersChantier({ rapport: opened, ...args })}
          T={T} acc={acc}
          taux={parseFloat(tauxHoraires?.[opened.ouvrier]) || 0}
          alertes={(classements[opened.id]?.ecarts || []).map(e => ({ text: e.texte }))}
          arbitrages={arbitrages[String(opened.chantier_id)] || null}
          avancementParTache={avancementParTache[opened.chantier_id] || {}}
          autresPropositions={autresPropositionsPourRapport(opened)}
          tachesPlan={tachesPlanParChantier[opened.chantier_id] || []}
          ouvragesPlan={ouvragesPlanParChantier[opened.chantier_id] || []}
          phasageOuvrages={(phasages.find(p => p.chantier_id === opened.chantier_id)?.ouvrages) || []}
          bibliotheque={bibliotheque}
          tacheExistante={(id) => {
            const ph = phasages.find(p => p.chantier_id === opened.chantier_id);
            return ph && Array.isArray(ph.ouvrages) ? trouverTache(ph.ouvrages, id) : null;
          }}
          phases={phases}
          ouvriersDispo={ouvriers}
          journeeCloturee={!!journeeCloturee}
          nbChantiersDuJour={rapports.filter(r => r.ouvrier === opened.ouvrier && r.date_rapport === opened.date_rapport).length || 1}
          autresRapportsDuJour={rapports
            .filter(r => r.ouvrier === opened.ouvrier && r.date_rapport === opened.date_rapport && r.id !== opened.id)
            .map(r => ({ id: r.id, heures: heuresDeclareesRapport(r) }))}
          onCreerTache={(args) => creerTacheDansPlan({ ...args, chantier_id: opened.chantier_id })}
          onClose={() => setOpenedId(null)}
          materiel={besoinsJour === null ? null : materielDuRapport(besoinsJour, opened, dateFilter)}
          onValider={({ lignes, indirectes }) => validerRapport({ rapport: opened, lignes, indirectes })}
          classement={classements[opened.id] || null} classements={classements}
          position={ordreAValider.includes(opened.id) ? { index: ordreAValider.indexOf(opened.id) + 1, total: ordreAValider.length } : null}
          suivant={suivantDe(opened.id)}
          onValiderEtSuivant={async ({ lignes, indirectes }) => {
            const suivant = suivantDe(opened.id);
            const ok = await validerRapport({ rapport: opened, lignes, indirectes });
            if (ok && suivant) setOpenedId(suivant.id);
          }}
          onOuvrir={setOpenedId}
          rapportsOuvrierJour={rapports.filter(r => r.ouvrier === opened.ouvrier && r.date_rapport === opened.date_rapport)}
          rapportsChantierJour={rapports.filter(r => r.chantier_id === opened.chantier_id && r.id !== opened.id)}
          heuresAttendues={heuresAttenduesParOuvrier[opened.ouvrier] ?? null}
          lots={lots}
          tauxFGJour={baremeFG ? tauxFGALaDate(baremeFG, frToISO(opened.date_rapport)) : null}
          onDevalider={() => devaliderRapport(opened)}
          validating={validating}
        />
      )}

      {/* P6 : Modale de réouverture */}
      {showReopenModal && (
        <div onClick={() => setShowReopenModal(false)} style={{
          position: "fixed", inset: 0, zIndex: 250, background: "rgba(0,0,0,0.55)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        }}>
          <div onClick={e => e.stopPropagation()} style={{
            background: T.surface, color: T.text,
            borderRadius: RADIUS.lg || 12, width: "100%", maxWidth: 480,
            border: `1px solid ${T.border}`,
            ...(isMobile ? { maxHeight: "calc(100dvh - 20px)", overflowY: "auto" } : null),
          }}>
            <div style={{ padding: "14px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 8 }}>
              <Icon as={LockOpen} size={16} color="#b27416"/>
              <span style={{ fontWeight: 700, fontSize: 15 }}>Rouvrir la journée du {dateLabel(dateFilter)}</span>
            </div>
            <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 13, color: T.textSub, lineHeight: 1.5 }}>
                La réouverture sera tracée dans l'historique. Précise un motif (sera visible aux autres conducteurs).
              </div>
              <input
                type="text" autoFocus placeholder="Ex: ouvrier en retard, rapport oublié, correction d'erreur…"
                value={reopenMotif}
                onChange={e => setReopenMotif(e.target.value)}
                style={{
                  width: "100%", padding: "8px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${T.border}`, background: T.inputBg || T.surface, color: T.text,
                  fontSize: 14, fontFamily: "inherit", outline: "none",
                  ...(isMobile ? { minHeight: 44, fontSize: 16 } : null),
                }}
              />
            </div>
            <div style={{ padding: "12px 20px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button onClick={() => { setShowReopenModal(false); setReopenMotif(""); }} style={{
                ...(isMobile ? { minHeight: 44, flex: 1 } : null),
                padding: "8px 16px", borderRadius: RADIUS.md,
                border: `1px solid ${T.border}`, background: "transparent", color: T.text,
                cursor: "pointer", fontFamily: "inherit", fontSize: 13,
              }}>Annuler</button>
              <button onClick={rouvrirJournee} disabled={clotureBusy || !reopenMotif.trim()} style={{
                ...(isMobile ? { minHeight: 44, flex: 1 } : null),
                padding: "8px 16px", borderRadius: RADIUS.md,
                border: "none", background: "#b27416", color: "#fff",
                cursor: clotureBusy ? "wait" : "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700,
                opacity: (clotureBusy || !reopenMotif.trim()) ? 0.6 : 1,
              }}>{clotureBusy ? "Réouverture…" : "Rouvrir la journée"}</button>
            </div>
          </div>
        </div>
      )}

      {/* P6 : Modale historique des clôtures/réouvertures */}
      {showHistorique && cloture && (
        <div onClick={() => setShowHistorique(false)} style={{
          position: "fixed", inset: 0, zIndex: 250, background: "rgba(0,0,0,0.55)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        }}>
          <div onClick={e => e.stopPropagation()} style={{
            background: T.surface, color: T.text,
            borderRadius: RADIUS.lg || 12, width: "100%", maxWidth: 560, maxHeight: isMobile ? "calc(100dvh - 20px)" : "80vh", overflowY: "auto",
            border: `1px solid ${T.border}`,
          }}>
            <div style={{ padding: "14px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>Historique — {dateLabel(dateFilter)}</span>
              <button onClick={() => setShowHistorique(false)} aria-label="Fermer" style={{
                background: "transparent", border: "none", cursor: "pointer", padding: 4,
                color: T.textSub, display: "flex", alignItems: "center",
                ...(isMobile ? { width: 40, height: 40, justifyContent: "center", flexShrink: 0 } : null),
              }}><Icon as={X} size={18}/></button>
            </div>
            <div style={{ padding: 16 }}>
              {(cloture.historique || []).length === 0 ? (
                <div style={{ color: T.textSub, fontSize: 13 }}>Aucun événement.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {[...cloture.historique].reverse().map((h, i) => (
                    <div key={i} style={{
                      padding: "10px 12px", borderRadius: RADIUS.md,
                      background: T.widgetBg || T.bg, border: `1px solid ${T.border}`,
                    }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                        <Icon as={h.action === "cloture" ? Lock : LockOpen} size={13} color={h.action === "cloture" ? acc.accent : "#b27416"}/>
                        <strong style={{ fontSize: 13, color: T.text }}>
                          {h.action === "cloture" ? "Clôture" : "Réouverture"}
                        </strong>
                        <span style={{ fontSize: 12, color: T.textSub }}>
                          {h.par || "?"} · {h.le ? new Date(h.le).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "?"}
                        </span>
                      </div>
                      {h.motif && (
                        <div style={{ fontSize: 12, color: T.text, marginLeft: 21, fontStyle: "italic" }}>
                          « {h.motif} »
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Modale détail rapport (éditable — P4 + P5) ──────────────────────────────

function ModaleRapport({
  rapport, T, acc, taux, alertes, avancementParTache, autresPropositions, arbitrages = null,
  tachesPlan, phases, ouvriersDispo, journeeCloturee = false,
  ouvragesPlan = [], tacheExistante = () => null, phasageOuvrages = [], bibliotheque = [],
  chantiers = [], onChangerChantier, onBasculerLigne,
  nbChantiersDuJour = 1,
  autresRapportsDuJour = [],   // [{ id, heures }] des AUTRES rapports du jour (poids trajet)
  onCreerTache, onClose, onValider, onDevalider, validating,
  // CR-5 : détail d'un compte rendu (position, suivant, colonne latérale, budget)
  classement = null, classements = {}, position = null, suivant = null, onValiderEtSuivant = null, onOuvrir = () => {},
  rapportsOuvrierJour = [], rapportsChantierJour = [], heuresAttendues = null, lots = [], tauxFGJour = null,
  materiel = [],               // matériel demandé ce jour par l'ouvrier sur ce chantier ; null = lecture impossible
}) {
  // Téléphone (< 768 px) : une colonne, cibles d'au moins 40 px, texte d'au moins 12 px.
  const isMobile = useIsMobile();
  // État local éditable : copie indépendante de rapport.taches[] pour ne pas
  // toucher au déclaratif d'origine de l'ouvrier (trace préservée).
  const [lignes, setLignes] = useState([]);
  const [indirectes, setIndirectes] = useState([]);
  const [creerTacheState, setCreerTacheState] = useState(null); // { ligneRowId, nom?, phase_id? }
  const [basculeState, setBasculeState] = useState(null);       // { rowId, chantierId, heures }
  const [basculeBusy, setBasculeBusy] = useState(false);

  // P6 : verrouille toute action si la journée est clôturée (sauf consultation).
  const valide = rapport.statut === "valide";
  const verrouille = valide || journeeCloturee;
  // Étape 4 : tâches prévues ce jour-là (date prévue dans le phasage, ou déjà
  // portées par une ligne du rapport) — premières propositions du cas A.
  const tachesPrevuesJour = useMemo(() => {
    const iso = frToISO(rapport.date_rapport);
    const ids = new Set((rapport.taches || []).map(t => t.tache_id).filter(Boolean).map(String));
    (phasageOuvrages || []).forEach(o => (o.taches || []).forEach(t => {
      if (t?.id && String(t.date_prevue || "").slice(0, 10) === iso) ids.add(String(t.id));
    }));
    return [...ids];
  }, [rapport, phasageOuvrages]);

  // Quantités posées : somme des quantités validées par tâche, HORS ce
  // rapport (cumul « avant »). Indisponible (colonnes absentes, réseau) :
  // les lignes restent en pourcentage, comme avant.
  const [sommesAvant, setSommesAvant] = useState({});
  const [quantitesEtat, setQuantitesEtat] = useState("chargement");
  useEffect(() => {
    let annule = false;
    setQuantitesEtat("chargement");
    (async () => {
      const { data, error } = await supabase.from("pointages")
        .select("tache_id, rapport_id, quantite_validee").eq("chantier_id", rapport.chantier_id).not("quantite_validee", "is", null);
      if (annule) return;
      if (error) { setSommesAvant({}); setQuantitesEtat("indisponible"); return; }
      setSommesAvant(sommesParTache((data || []).filter(p => String(p.rapport_id) !== String(rapport.id))));
      setQuantitesEtat("ok");
    })();
    return () => { annule = true; };
  }, [rapport.id, rapport.chantier_id, rapport.statut]);
  const suiviDe = (li) => (quantitesEtat === "ok" && li?.tache_id
    ? suiviPourValidation(phasageOuvrages, li.tache_id, sommesAvant[String(li.tache_id)] || 0) : null);
  // Lignes avec leur décision de quantité (null = ligne en pourcentage).
  const lignesQte = lignes.map(li => ({ ...li, qte: quantiteEffective(li, suiviDe(li)) }));
  // Quantité validée de CE rapport par tâche (toutes ses lignes).
  const qteRapportParTache = {};
  lignesQte.forEach(li => {
    if (!li.qte) return;
    const k = String(li.tache_id);
    qteRapportParTache[k] = (qteRapportParTache[k] || 0) + quantiteValide(li.qte.validee);
  });
  // Ce qui part à la validation : la décision, et l'avancement estimé en guise
  // d'« arbitré » (garde-fou anti-régression) ; l'avancement écrit est
  // recalculé depuis la base après les pointages.
  const lignesPourValidation = () => lignesQte.map(li => {
    if (!li.qte) return li;
    const s = suiviDe(li);
    const termineeTache = lignesQte.some(x => x.qte && String(x.tache_id) === String(li.tache_id) && x.qte.terminee);
    const apres = apresValidation(s, qteRapportParTache[String(li.tache_id)], termineeTache);
    return { ...li, avancement_arbitre: apres.avancement };
  });

  useEffect(() => {
    // Avancement retenu sur la page de la journée pour une tâche déclarée
    // différemment par plusieurs ouvriers : appliqué d'office (modifiable).
    const init = appliquerArbitrages(lignesDepuisRapport(rapport), arbitrages);
    setLignes(init);
    // Pré-remplit la zone heures indirectes avec ce que l'ouvrier a déclaré
    // (P7). Le conducteur peut compléter/corriger/supprimer avant validation.
    const initIndirectes = Array.isArray(rapport.heures_indirectes)
      ? rapport.heures_indirectes.map(h => ({
          motif: h.motif || "",
          heures: h.heures != null ? h.heures : "",
        }))
      : [];
    setIndirectes(initIndirectes);
  }, [rapport.id]);

  // Auto-match : pour les lignes sans tache_id, on cherche la meilleure
  // correspondance dans le plan du chantier (fuzzy match). Pré-sélectionne la
  // dropdown — le conducteur a juste à corriger si c'est faux. On marque la
  // ligne comme _autoMatched pour afficher un badge visuel.
  useEffect(() => {
    if (!Array.isArray(tachesPlan) || tachesPlan.length === 0) return;
    setLignes(prev => prev.map(li => {
      if (li.tache_id) return li;            // déjà rattachée (via planning ou réaffectation manuelle)
      if (!li.planifie?.trim()) return li;   // ligne vide
      // Nouvelle tâche proposée par l'ouvrier : jamais de rattachement
      // automatique (une tâche proche est seulement SUGGÉRÉE dans son bloc).
      if (li.proposition) return li;
      const best = meilleureTachePlan(li.planifie, tachesPlan);
      if (!best || best.score < SEUIL_AUTOMATCH) return li;
      return {
        ...li,
        tache_id: best.tache.id,
        phase_id: best.tache.phase_id || null,
        ouvrage_id: best.tache.ouvrage_id || null,
        _autoMatched: true,
        _autoMatchScore: best.score,
      };
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tachesPlan, rapport.id]);

  const totalHTaches = lignes.reduce((s, l) => s + (parseFloat(l.heures) || 0), 0);
  const totalHIndirect = indirectes.reduce((s, t) => s + (parseFloat(t.heures) || 0), 0);
  const trajetMin = (parseInt(rapport.trajet_matin_min) || 0) + (parseInt(rapport.trajet_soir_min) || 0);
  // ⚠️ Trajet pondéré par le temps passé : la quote-part de CE rapport dépend de
  // ses heures rapportées aux heures des autres chantiers du jour. Un chantier à
  // 0h ne porte aucun trajet. On reproduit EXACTEMENT le calcul en centimes de
  // buildPointagesRapport (plus grand reste), avec les heures ÉDITÉES ici.
  const heuresCeRapport = totalHTaches + totalHIndirect;
  const rapportsJourTri = [
    ...autresRapportsDuJour.map(a => ({ id: a.id, h: parseFloat(a.heures) || 0 })),
    { id: rapport.id, h: heuresCeRapport },
  ].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const centsJour = repartTrajetCents(trajetMin, rapportsJourTri.map(x => x.h));
  const rangCeRapport = rapportsJourTri.findIndex(x => x.id === rapport.id);
  const totalHTrajet = (centsJour[rangCeRapport] || 0) / 100;
  const totalCout = (totalHTaches + totalHIndirect + totalHTrajet) * taux;

  const updateLigne = (rowId, patch) => setLignes(prev => prev.map(l => l.rowId === rowId ? { ...l, ...patch } : l));
  // « Découper » : fenêtre « Répartir sur les tâches du phasage » (CR-5). La
  // ligne est remplacée par une ligne par tâche ; rien n'est écrit avant la
  // validation. Le compteur vient du suivi qualité (CR-1) : lignes déjà
  // découpées à la validation pour cet ouvrier ce mois-ci, + celle-ci.
  const [repartirRowId, setRepartirRowId] = useState(null);
  const [compteurRegroupees, setCompteurRegroupees] = useState(null);
  const ouvrirRepartition = async (rowId) => {
    setRepartirRowId(rowId);
    setCompteurRegroupees(null);
    const mois = String(frToISO(rapport.date_rapport) || "").slice(0, 7);
    const { data: rs, error } = await supabase.from("rapports")
      .select("id, ouvrier, chantier_id, date_rapport, statut, taches, heures_indirectes, remarque, formulaire_version")
      .eq("ouvrier", rapport.ouvrier).eq("statut", "valide");
    if (error) { console.warn("Validation — compteur des tâches regroupées :", error.message); return; }
    const duMois = (rs || []).filter(r => String(frToISO(r.date_rapport) || "").slice(0, 7) === mois && r.id !== rapport.id);
    const pts = [];
    for (let i = 0; i < duMois.length; i += 100) {
      const { data, error: e2 } = await supabase.from("pointages").select("rapport_id, tache_id, heures, type_pointage")
        .in("rapport_id", duMois.slice(i, i + 100).map(r => r.id));
      if (e2) { console.warn("Validation — compteur des tâches regroupées :", e2.message); return; }
      pts.push(...(data || []));
    }
    const decoupes = decoupesParOuvrierEtMois(faitsComptesRendus({ rapports: duMois, pointages: pts }));
    setCompteurRegroupees(rangTacheRegroupee(decoupes, rapport.ouvrier, mois).texte);
  };
  const appliquerRepartition = (parts, garder) => {
    const origine = remarqueAffichee(rapport)?.origine || (rapport?.dictee?.texte_origine ?? "");
    setLignes(prev => {
      const i = prev.findIndex(l => l.rowId === repartirRowId);
      if (i < 0) return prev;
      const nouvelles = lignesDepuisRepartition({ ...prev[i], texte_dicte: origine }, parts,
        { garderPhotosEtTexte: garder, genId: () => `r${genId()}` });
      return [...prev.slice(0, i), ...nouvelles, ...prev.slice(i + 1)];
    });
    setRepartirRowId(null);
  };
  const dureesPrevues = useMemo(() => {
    const m = {};
    (phasageOuvrages || []).forEach(o => (o.taches || []).forEach(t => { if (t?.id != null) m[String(t.id)] = tacheHeuresVendues(t); }));
    return m;
  }, [phasageOuvrages]);
  const removeLigne = (rowId) => setLignes(prev => prev.filter(l => l.rowId !== rowId));
  // Correction : ligne vide à rattacher à une tâche du phasage (ou à créer).
  const ajouterLigne = () => setLignes(prev => [...prev, {
    rowId: `a${genId()}`, _origine: false, tache_id: null, phase_id: null, planifie: "", heures: 0, heures_origine: 0,
    statut: "en_cours", avancement_declare: null, avancement_arbitre: "", remarque: "", photos: [], bascules: [],
  }]);

  // CR-5 : barre de budget de chaque tâche. Heures pointées AVANT le jour du
  // rapport (registre), heures du jour de tous les ouvriers (ce rapport tel
  // qu'il est corrigé + les autres comptes rendus du chantier), heures prévues
  // de la tâche ; coût d'une heure en trop = coût MO moyen de la tâche (à
  // défaut le taux de l'ouvrier) + frais généraux du jour (méthode étape 2).
  const [pointagesAvant, setPointagesAvant] = useState({});
  useEffect(() => {
    let annule = false;
    (async () => {
      const { data, error } = await supabase.from("pointages")
        .select("tache_id, heures, taux_horaire, date, type_pointage")
        .eq("chantier_id", rapport.chantier_id).lt("date", frToISO(rapport.date_rapport)).not("tache_id", "is", null);
      if (annule) return;
      if (error) { console.warn("Validation — heures avant le jour :", error.message); setPointagesAvant(null); return; }
      const m = {};
      (data || []).forEach(p => {
        if (p.type_pointage && p.type_pointage !== "tache") return;
        (m[String(p.tache_id)] ||= []).push(p);
      });
      setPointagesAvant(m);
    })();
    return () => { annule = true; };
  }, [rapport.chantier_id, rapport.date_rapport]);
  const enteteCarte = (li) => {
    if (!li.tache_id) return {};
    const id = String(li.tache_id);
    const to = tacheEtOuvrage(phasageOuvrages, li.tache_id);
    const lot = to?.ouvrage?.lot_id ? (lots || []).find(l => l.id === to.ouvrage.lot_id)?.label : null;
    const chemin = to ? [lot, libelleOuvrage(to.ouvrage)].filter(Boolean).join(" › ") : null;
    const devis = to ? nomTacheDevis(to.tache) : null;
    const pts = pointagesAvant ? (pointagesAvant[id] || []) : null;
    const heuresJour = [
      { ouvrier: rapport.ouvrier, heures: lignes.filter(x => String(x.tache_id) === id).reduce((s, x) => s + (parseFloat(x.heures) || 0), 0) },
      ...rapportsChantierJour.flatMap(r => (r.taches || []).filter(t => String(t.tache_id) === id)
        .map(t => ({ ouvrier: r.ouvrier, heures: parseFloat(t.heures_reelles) || 0 }))),
    ];
    const budget = to && pts ? budgetTache({
      heuresAvant: pts.reduce((s, p) => s + (parseFloat(p.heures) || 0), 0), heuresJour,
      heuresPrevues: tacheHeuresVendues(to.tache), coutHoraire: coutHoraireMoyen(pts) ?? (taux || null), tauxFG: tauxFGJour,
    }) : null;
    const declarations = [
      ...(li.avancement_declare != null ? [{ ouvrier: rapport.ouvrier, texte: `${li.avancement_declare} %` }] : []),
      ...((autresPropositions[id] || []).map(a => ({ ouvrier: a.ouvrier, texte: a.quantite != null ? `${fmtQuantite(a.quantite)} ${a.unite}` : `${a.avancement} %` }))),
    ];
    return {
      chemin, libelleDevis: devis && devis !== nomTache(to.tache) ? devis : null, budget,
      avant: avancementParTache[id] ?? null, declarations, retenu: li.avancement_arbitre,
    };
  };

  // Bascule vers un autre chantier : la page écrit en base (rapport cible +
  // rapport d'origine), puis on reflète localement — la ligne disparaît si tout
  // est parti, sinon elle garde le reste. Les autres corrections en cours dans
  // la modale sont conservées.
  const ouvrirBascule = (rowId) => {
    const li = lignes.find(l => l.rowId === rowId);
    if (!li) return;
    setBasculeState({ rowId, chantierId: "", heures: parseFloat(li.heures) || 0 });
  };
  const confirmerBascule = async () => {
    if (!basculeState || basculeBusy) return;
    const li = lignes.find(l => l.rowId === basculeState.rowId);
    if (!li) { setBasculeState(null); return; }
    if (!basculeState.chantierId) { alert("Choisis le chantier de destination."); return; }
    const h = Math.round((parseFloat(basculeState.heures) || 0) * 100) / 100;
    if (h <= 0) { alert("Indique un nombre d'heures supérieur à 0."); return; }
    setBasculeBusy(true);
    const ok = await onBasculerLigne?.({ ligne: li, chantierId: basculeState.chantierId, heures: h });
    setBasculeBusy(false);
    if (!ok) return;
    const reste = Math.round(((parseFloat(li.heures) || 0) - h) * 100) / 100;
    setLignes(prev => reste > 0
      ? prev.map(l => l.rowId === li.rowId ? { ...l, heures: reste } : l)
      : prev.filter(l => l.rowId !== li.rowId));
    setBasculeState(null);
  };

  // Réaffectation : on capture la sélection (tache_id du plan, "__libre__", ou "__creer__")
  // V2 si les options du menu portent un ouvrage_id (chantier avec ouvrages).
  const chantierV2 = (tachesPlan || []).some(t => t.ouvrage_id);
  const onChangeTache = (rowId, value) => {
    if (value === "__creer__") {
      // Pré-remplit le nom avec ce que l'ouvrier avait déclaré (modifiable).
      // V2 : ouvrage « Divers / hors devis » par défaut, nature non renseignée.
      const ligne = lignes.find(l => l.rowId === rowId);
      setCreerTacheState({
        rowId, nom: ligne?.planifie || "", phase_id: chantierV2 ? null : (phases[0]?.id || ""), useOuvrages: chantierV2,
        ouvrage_id: null, nature: null, hors_devis: false,
      });
      return;
    }
    // Nouvelle tâche proposée : revenir à la création (décision préremplie
    // depuis l'ouvrier, ou celle déjà retouchée par le conducteur).
    if (value === "__proposee__") {
      const ligne = lignes.find(l => l.rowId === rowId);
      if (!ligne?.proposition) return;
      const creation = ligne.creation || creationParDefaut({ planifie: ligne.planifie, proposition: ligne.proposition });
      updateLigne(rowId, {
        tache_id: null, phase_id: null, ouvrage_id: null, _autoMatched: false,
        creation, planifie: creation.nom || ligne.planifie,
      });
      return;
    }
    if (value === "__libre__" || !value) {
      // Sur une proposition : « ne pas créer », la ligne reste libre.
      updateLigne(rowId, { tache_id: null, phase_id: null, ouvrage_id: null, _autoMatched: false, creation: null });
      return;
    }
    const t = tachesPlan.find(x => String(x.id) === String(value));
    if (t) updateLigne(rowId, { tache_id: t.id, phase_id: t.phase_id || null, ouvrage_id: t.ouvrage_id || null, planifie: t.nom, _autoMatched: false, qte_edit: null });
  };

  const validerCreation = async () => {
    if (!creerTacheState?.nom?.trim()) { alert("Renseigne le nom de la tâche."); return; }
    if (creerTacheState.cas === "B" && !(parseFloat(creerTacheState.heures_normales) > 0)) {
      alert("Cas B : indique les heures normales de ce travail (le poids de la tâche dans l'avancement).");
      return;
    }
    if (!creerTacheState.useOuvrages && !creerTacheState.phase_id) {
      alert("Renseigne au moins le nom et la phase.");
      return;
    }
    const res = await onCreerTache({
      phase_id: creerTacheState.phase_id || null,
      nom: creerTacheState.nom,
      // V2 : pas d'heures vendues (le champ n'existe plus) ; ouvrage, nature
      // et « Hors devis » choisis dans la fenêtre.
      heures_vendues: creerTacheState.useOuvrages ? null : creerTacheState.heures_vendues,
      ouvriers: rapport.ouvrier ? [rapport.ouvrier] : [],
      ...(creerTacheState.useOuvrages ? {
        ouvrage_id: creerTacheState.ouvrage_id || null,
        nature: creerTacheState.nature || null,
        hors_devis: creerTacheState.hors_devis === true,
        cree_par: rapport.ouvrier || null,
        rapport_id: rapport.id,
        cas: creerTacheState.cas || null,
        heures_normales: creerTacheState.heures_normales ?? null,
        date: frToISO(rapport.date_rapport),
      } : {}),
    });
    if (res?.tache_id) {
      updateLigne(creerTacheState.rowId, {
        tache_id: res.tache_id,
        phase_id: res.phase_id || null,
        ouvrage_id: res.ouvrage_id || null,
        planifie: creerTacheState.nom.trim(),
      });
      setCreerTacheState(null);
    }
  };

  // Tâche du phasage au nom proche d'une proposition : SUGGÉRÉE (doublon
  // possible), jamais rattachée d'office. La tâche créée par une validation
  // précédente de ce même rapport n'est pas un doublon : on l'écarte.
  const suggestionProposition = (li) => {
    const nom = li.creation?.nom || li.planifie;
    const idPropre = idTacheProposee(rapport.id, li.origineIdx);
    const best = meilleureTachePlan(nom, (tachesPlan || []).filter(t => String(t.id) !== idPropre));
    return best && best.score >= SEUIL_AUTOMATCH ? best.tache : null;
  };

  const ajouterIndirect = () => setIndirectes(prev => [...prev, { motif: "", heures: "" }]);
  const removeIndirect = (idx) => setIndirectes(prev => prev.filter((_, i) => i !== idx));
  const updateIndirect = (idx, patch) => setIndirectes(prev => prev.map((x, i) => i === idx ? { ...x, ...patch } : x));

  // zIndex 210 : au-dessus du menu du bas du téléphone (200), sinon il cache
  // les boutons « Valider » de la barre fixée en bas de l'écran.
  return (
    <div data-validation-detail-defilement style={{ position: "fixed", inset: 0, zIndex: 210, background: T.bg, color: T.text, overflowY: "auto", WebkitOverflowScrolling: "touch",
      ...(isMobile ? { overflowX: "hidden" } : null) }}>
      <div>
        <EnteteDetail
          isMobile={isMobile}
          rapport={rapport} classement={classement} titreDate={dateLabel(rapport.date_rapport)}
          position={position} suivant={suivant} T={T} acc={acc} verrouille={verrouille} validating={validating}
          onRetour={onClose}
          onValider={() => onValider({ lignes: lignesPourValidation(), indirectes })}
          onValiderEtSuivant={() => onValiderEtSuivant?.({ lignes: lignesPourValidation(), indirectes })}
          actionValide={valide ? (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 12, color: T.textSub, fontStyle: "italic" }}>
                Validé{rapport.valide_par ? ` par ${rapport.valide_par}` : ""}
              </span>
              <button
                onClick={onDevalider}
                disabled={validating || journeeCloturee}
                title={journeeCloturee ? "Journée clôturée — rouvre-la d'abord" : "Rouvrir ce rapport pour corriger une erreur"}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  padding: "8px 16px", borderRadius: RADIUS.md, minHeight: isMobile ? 44 : undefined,
                  border: `1px solid ${T.border}`, background: "transparent", color: T.text,
                  cursor: (validating || journeeCloturee) ? "not-allowed" : "pointer",
                  fontFamily: "inherit", fontSize: 13, fontWeight: 700,
                  opacity: (validating || journeeCloturee) ? 0.5 : 1,
                }}
              >
                <Icon as={LockOpen} size={13}/> {validating ? "…" : "Corriger"}
              </button>
            </div>
          ) : journeeCloturee ? (
            <span style={{ fontSize: 12, color: "#b27416", fontStyle: "italic", display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Icon as={Lock} size={12}/> Journée clôturée — rouvre pour valider
            </span>
          ) : null}
        />
        {/* Téléphone : une seule colonne (tâches puis colonne latérale), marge
            basse pour la barre « Valider » fixée en bas de l'écran. */}
        <div data-validation-detail-grille style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "minmax(0, 1fr) 340px", gap: isMobile ? 12 : 18,
          padding: isMobile ? "10px 8px 120px" : "14px 22px 30px", maxWidth: 1440, margin: "0 auto", alignItems: "start" }}>
        <div style={{ minWidth: 0, background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg || 12 }}>
        {/* Alertes */}
        {alertes.length > 0 && (
          <div style={{ padding: isMobile ? "12px 10px 0" : "12px 20px 0", display: "flex", flexDirection: "column", gap: 6 }}>
            {alertes.map((a, i) => <AlerteBox key={i} icon={a.icon} text={a.text} T={T}/>)}
          </div>
        )}

        {/* Tâches éditables */}
        <div style={{ padding: isMobile ? "14px 10px" : "16px 20px" }}>
          <h3 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: .5, color: T.textSub }}>
            Tâches du rapport — correction & avancement
          </h3>
          {lignes.length === 0 ? (
            <div style={{ color: T.textSub, fontSize: 13 }}>Aucune tâche.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {lignes.map(li => (
                <div key={li.rowId} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <EnteteCarteTache {...enteteCarte(li)} T={T} acc={acc}/>
                <LigneEditable
                  key={li.rowId}
                  ligne={li}
                  qte={quantiteEffective(li, suiviDe(li))}
                  suiviQte={suiviDe(li)}
                  qteRapport={li.tache_id ? (qteRapportParTache[String(li.tache_id)] || 0) : 0}
                  termineeRapport={lignesQte.some(x => x.qte && li.tache_id && String(x.tache_id) === String(li.tache_id) && x.qte.terminee)}
                  onQte={(patch) => updateLigne(li.rowId, { qte_edit: { ...(li.qte_edit || {}), ...patch } })}
                  T={T} acc={acc}
                  valide={verrouille}
                  tachesPlan={tachesPlan}
                  ouvragesPlan={ouvragesPlan}
                  ouvrier={rapport.ouvrier}
                  dejaCreee={li.proposition ? tacheExistante(idTacheProposee(rapport.id, li.origineIdx)) : null}
                  suggestion={li.proposition ? suggestionProposition(li) : null}
                  phasageOuvrages={phasageOuvrages}
                  bibliotheque={bibliotheque}
                  tachesPrevuesJour={tachesPrevuesJour}
                  phases={phases}
                  avancementActuel={li.tache_id ? avancementParTache[String(li.tache_id)] : null}
                  autres={li.tache_id ? (autresPropositions[String(li.tache_id)] || []) : []}
                  onChange={(patch) => updateLigne(li.rowId, patch)}
                  onChangeTache={(value) => onChangeTache(li.rowId, value)}
                  onSplit={() => ouvrirRepartition(li.rowId)}
                  onBasculer={chantiers.length > 0 && onBasculerLigne ? () => ouvrirBascule(li.rowId) : null}
                  onRemove={() => removeLigne(li.rowId)}
                />
                </div>
              ))}
            </div>
          )}
          {(() => {
            const r = remarqueAffichee(rapport);
            if (!r) return null;
            return (
              <div style={{ marginTop: 10, padding: "8px 12px", background: T.widgetBg || T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, fontSize: 13, color: T.text }}>
                <strong>{r.libelle} :</strong> {r.texte}
                {r.origine && (
                  <details style={{ marginTop: 6 }}>
                    <summary style={{ cursor: "pointer", color: T.textSub, fontSize: 12.5 }}>Voir le texte dicté d'origine</summary>
                    <div style={{ marginTop: 4, whiteSpace: "pre-wrap", color: T.textSub, fontStyle: "italic" }}>{r.origine}</div>
                  </details>
                )}
              </div>
            );
          })()}
        </div>

        {/* Heures indirectes */}
        <div style={{ padding: isMobile ? "0 10px 16px" : "0 20px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: .5, color: T.textSub }}>
              Heures indirectes (optionnel)
            </h3>
            {!verrouille && (
              <button onClick={ajouterIndirect} style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                padding: "4px 10px", border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
                background: "transparent", color: T.text, cursor: "pointer",
                fontFamily: "inherit", fontSize: 12, minHeight: isMobile ? 40 : undefined, flexShrink: 0,
              }}>
                <Icon as={Plus} size={12}/> Ajouter
              </button>
            )}
          </div>
          {indirectes.length === 0 ? (
            <div style={{ fontSize: 12, color: T.textSub, fontStyle: "italic" }}>
              Trajet, intempéries, nettoyage, SAV, … (non imputées à une tâche vendue).
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {indirectes.map((li, i) => (
                <div key={i} style={{
                  display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr) 84px 40px" : "1fr 90px 32px",
                  gap: 8, alignItems: "center",
                }}>
                  <input
                    type="text" placeholder="Motif (ex: intempéries)"
                    value={li.motif}
                    onChange={e => updateIndirect(i, { motif: e.target.value })}
                    disabled={verrouille}
                    style={inputStyle(T, isMobile)}
                  />
                  <input
                    type="number" placeholder="Heures"
                    value={li.heures}
                    onChange={e => updateIndirect(i, { heures: e.target.value })}
                    disabled={verrouille}
                    step="0.25" min="0"
                    style={{ ...inputStyle(T, isMobile), textAlign: "right" }}
                  />
                  <button onClick={() => removeIndirect(i)} disabled={verrouille} aria-label="Supprimer cette ligne d'heures indirectes" style={{
                    background: "transparent", border: "none", cursor: "pointer",
                    color: "#e05c5c", padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
                    ...(isMobile ? { width: 40, height: 40 } : null),
                  }}>
                    <Icon as={Trash2} size={14}/>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Photos générales du chantier */}
        {Array.isArray(rapport.photos_chantier) && rapport.photos_chantier.length > 0 && (
          <div style={{ padding: isMobile ? "0 10px 16px" : "0 20px 16px" }}>
            <h3 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: .5, color: T.textSub }}>
              Photos générales ({rapport.photos_chantier.length})
              {Array.isArray(rapport.photos_fin_journee) && rapport.photos_fin_journee.length > 0
                ? ` · dont ${rapport.photos_fin_journee.length} de fin de journée` : ""}
            </h3>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {rapport.photos_chantier.map((url, i) => (
                <a key={i} href={url} target="_blank" rel="noopener noreferrer" style={{
                  width: 72, height: 72, borderRadius: 8, overflow: "hidden",
                  border: `1px solid ${T.border}`, background: T.bg, flexShrink: 0,
                }}>
                  <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}/>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Matériel demandé par l'ouvrier ce jour-là sur ce chantier */}
        {(materiel === null || materiel.length > 0) && (
          <div style={{ padding: isMobile ? "0 10px 16px" : "0 20px 16px" }}>
            <h3 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: .5, color: T.textSub }}>
              Matériel demandé{materiel ? ` (${materiel.length})` : ""}
            </h3>
            {materiel === null ? (
              <div style={{ fontSize: 12.5, color: T.textSub, fontStyle: "italic" }}>Demandes de matériel illisibles pour le moment.</div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: T.text }}>
                {materiel.map((m, i) => (
                  <li key={i}>{m.quantite ? `${m.quantite}${m.unite ? ` ${m.unite}` : ""} × ` : ""}{m.article}{m.statut ? <span style={{ color: T.textSub }}> · {m.statut}</span> : null}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Totaux */}
        <div style={{ padding: isMobile ? "12px 10px" : "12px 20px", borderTop: `1px solid ${T.border}`, fontSize: 13, color: T.textSub }}>
          Total : <strong style={{ color: T.text }}>{fmtH(totalHTaches + totalHIndirect + totalHTrajet)}h</strong>
          {totalHTrajet > 0 && <span> (dont {fmtH(totalHTrajet)}h trajet{nbChantiersDuJour > 1 ? `, quote-part de ${fmtH(trajetMin / 60)}h pondérée au temps passé` : ""})</span>}
          {" · "}Coût MO : <strong style={{ color: T.text }}>{totalCout.toFixed(2)}€</strong>
          {" · "}taux {taux}€/h
        </div>
        </div>

        <ColonneLaterale
          isMobile={isMobile}
          rapport={rapport} rapportsOuvrierJour={rapportsOuvrierJour} rapportsChantierJour={rapportsChantierJour}
          heuresAttendues={heuresAttendues} classements={classements} T={T} acc={acc} onOuvrir={onOuvrir}
          correction={!verrouille ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {chantiers.length > 0 && (
                <label style={{ fontSize: 12, color: T.textSub, display: "flex", flexDirection: "column", gap: 4 }}>
                  Chantier du compte rendu (erreur de l'ouvrier)
                  <select
                    value={rapport.chantier_id || ""}
                    onChange={e => { if (e.target.value) onChangerChantier?.(e.target.value); }}
                    style={{ padding: "5px 8px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: T.inputBg || T.surface, color: T.text, fontSize: 12.5, fontFamily: "inherit",
                      ...(isMobile ? { minHeight: 40, fontSize: 16 } : null) }}
                  >
                    {!chantiers.some(c => String(c.id) === String(rapport.chantier_id)) && (
                      <option value={rapport.chantier_id || ""}>{libelleCourt(rapport.chantier_nom || rapport.chantier_id || "(inconnu)", 60)}</option>
                    )}
                    {[...chantiers].sort((a, b) => String(a.nom || a.id).localeCompare(String(b.nom || b.id))).map(c => (
                      <option key={c.id} value={c.id}>{libelleCourt(c.nom || c.id, 60)}</option>
                    ))}
                  </select>
                </label>
              )}
              <button onClick={ajouterLigne} style={{
                display: "inline-flex", alignItems: "center", gap: 6, alignSelf: "flex-start",
                padding: "6px 12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: "transparent",
                color: T.text, fontFamily: "inherit", fontSize: 12.5, cursor: "pointer", minHeight: isMobile ? 40 : undefined,
              }}><Icon as={Plus} size={13}/> Ajouter une tâche</button>
            </div>
          ) : null}
        />
        </div>
      </div>

      {/* Répartir une tâche regroupée sur les tâches du phasage (CR-5) */}
      {repartirRowId && (() => {
        const li = lignes.find(l => l.rowId === repartirRowId);
        return li ? (
          <RepartirTache
            ligne={li}
            texteDicte={remarqueAffichee(rapport)?.origine || (rapport?.dictee?.texte_origine ?? "")}
            tachesPlan={tachesPlan}
            tachesPrevuesJour={tachesPrevuesJour}
            dureesPrevues={dureesPrevues}
            compteur={compteurRegroupees}
            T={T} acc={acc}
            onValider={appliquerRepartition}
            onClose={() => setRepartirRowId(null)}
          />
        ) : null;
      })()}

      {/* Sous-modale création nouvelle tâche du plan */}
      {creerTacheState && (
        <CreerTacheModale
          state={creerTacheState}
          setState={setCreerTacheState}
          phases={phases}
          ouvragesPlan={ouvragesPlan}
          phasageOuvrages={phasageOuvrages}
          bibliotheque={bibliotheque}
          T={T} acc={acc}
          onValider={validerCreation}
          onClose={() => setCreerTacheState(null)}
        />
      )}

      {/* Sous-modale bascule d'une ligne vers un autre chantier */}
      {basculeState && (() => {
        const li = lignes.find(l => l.rowId === basculeState.rowId);
        return li ? (
          <BasculerChantierModale
            state={basculeState}
            setState={setBasculeState}
            ligne={li}
            rapport={rapport}
            chantiers={chantiers}
            busy={basculeBusy}
            T={T} acc={acc}
            onValider={confirmerBascule}
            onClose={() => setBasculeState(null)}
          />
        ) : null;
      })()}
    </div>
  );
}

// ─── Ligne éditable (P4 correction + P5 avancement arbitré) ──────────────────

function LigneEditable({
  ligne, T, acc, valide, tachesPlan, phases,
  ouvragesPlan = [], ouvrier = null, dejaCreee = null, suggestion = null,
  phasageOuvrages = [], bibliotheque = [], tachesPrevuesJour = [],
  qte = null, suiviQte = null, qteRapport = 0, termineeRapport = false, onQte = () => {},
  avancementActuel, autres, onChange, onChangeTache, onSplit, onRemove, onBasculer,
}) {
  // Téléphone (< 768 px) : une colonne, cibles d'au moins 40 px, texte d'au moins 12 px.
  const isMobile = useIsMobile();
  const phasesById = useMemo(() => Object.fromEntries((phases || []).map(p => [p.id, p])), [phases]);
  // Groupe les tâches par `groupe` : libellé d'ouvrage (V2) ou id de phase (V1).
  const tachesParGroupe = useMemo(() => {
    const m = {};
    (tachesPlan || []).forEach(t => {
      const g = t.groupe || t.phase_id || "Autres";
      if (!m[g]) m[g] = [];
      m[g].push(t);
    });
    return m;
  }, [tachesPlan]);

  const libre = !ligne.tache_id;
  const aCreer = propositionACreer(ligne);
  const baisse = (() => {
    if (avancementActuel == null) return false;
    const arb = parseInt(ligne.avancement_arbitre);
    if (Number.isNaN(arb)) return false;
    return arb < avancementActuel;
  })();

  return (
    <div data-validation-ligne-editable style={{
      display: "grid",
      // Téléphone : la tâche sur toute la largeur, heures et avancement côte à
      // côte, puis les boutons Découper / Basculer / Supprimer en ligne.
      gridTemplateColumns: isMobile ? "minmax(0, 1fr) minmax(0, 1fr)" : "1fr 80px 110px 60px",
      gap: isMobile ? 10 : 8, alignItems: "start",
      padding: isMobile ? "10px" : "10px 12px", borderRadius: RADIUS.md,
      background: T.widgetBg || T.bg, border: `1px solid ${T.border}`,
    }}>
      {/* Colonne gauche : tâche + sélecteur */}
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 4, ...(isMobile ? { gridColumn: "1 / -1" } : null) }}>
        <div style={{ fontSize: isMobile ? 14 : 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: isMobile ? "normal" : "nowrap" }}>
          {ligne.planifie || "(sans titre)"}
        </div>
        {(() => {
          const tp = ligne.tache_id ? (tachesPlan || []).find(t => String(t.id) === String(ligne.tache_id)) : null;
          return tp?.nom_devis && tp.nom_devis !== tp.nom
            ? <div title={tp.nom_devis} style={{ fontSize: isMobile ? 12 : 11, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Devis : {tp.nom_devis}</div>
            : null;
        })()}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <select
            value={ligne.tache_id || (aCreer ? "__proposee__" : libre ? "__libre__" : "")}
            onChange={e => onChangeTache(e.target.value)}
            disabled={valide}
            style={{
              flex: 1, minWidth: 0,
              padding: "4px 6px", borderRadius: RADIUS.md,
              border: `1px solid ${T.border}`, background: T.inputBg || T.surface, color: T.text,
              fontSize: 12, fontFamily: "inherit",
              ...(isMobile ? { minHeight: 40, fontSize: 16, flexBasis: "100%" } : null),
            }}
          >
            {ligne.proposition && (
              <option value="__proposee__">★ Nouvelle tâche proposée (créée à la validation)</option>
            )}
            <option value="__libre__">{ligne.proposition ? "— Ne pas créer : laisser en tâche libre —" : "— Tâche libre / non rattachée —"}</option>
            {Object.keys(tachesParGroupe).map(groupe => {
              const ph = phasesById[groupe];
              const label = ph ? `${ph.emoji || ""} ${ph.label}` : groupe;
              return (
                <optgroup key={groupe} label={libelleCourt(label)}>
                  {tachesParGroupe[groupe].map(t => (
                    <option key={t.id} value={t.id}>
                      {libelleCourt(t.nom)}{ligne.tache_id === t.id ? " ✓" : ""}
                    </option>
                  ))}
                </optgroup>
              );
            })}
            <option value="__creer__">+ Créer nouvelle tâche…</option>
          </select>
          <StatutTacheLabel statut={ligne.statut} bloque={ligne.bloque}/>
        </div>
        {/* Sous-info : badge libre, badge auto-match, autres propositions */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {libre && !aCreer && (
            <span style={{
              fontSize: isMobile ? 12 : 10, fontWeight: 600, padding: "1px 6px", borderRadius: 999,
              background: "rgba(245,166,35,0.15)", color: "#b27416", textTransform: "uppercase", letterSpacing: .3,
            }}>
              Tâche libre
            </span>
          )}
          {ligne.origine === "phasage" && (
            <span title="Tâche non prévue au planning, choisie par l'ouvrier dans le phasage du chantier (nouveau compte rendu)" style={{
              fontSize: isMobile ? 12 : 10, fontWeight: 600, padding: "1px 6px", borderRadius: 999,
              background: "rgba(139,92,246,0.14)", color: "#7c3aed", textTransform: "uppercase", letterSpacing: .3,
            }}>
              Ajoutée par l'ouvrier
            </span>
          )}
          {ligne._autoMatched && (
            <span title={`Auto-détecté (similarité ${Math.round((ligne._autoMatchScore || 0) * 100)}%) — vérifie et corrige si besoin`} style={{
              fontSize: isMobile ? 12 : 10, fontWeight: 600, padding: "1px 6px", borderRadius: 999,
              background: "rgba(80,200,120,0.15)", color: "#22a060", textTransform: "uppercase", letterSpacing: .3,
              cursor: "help",
            }}>
              ✨ Auto-détecté
            </span>
          )}
          {ligne.bascule_depuis && (
            <span title={`Heures basculées depuis « ${ligne.bascule_depuis.chantier_nom || ligne.bascule_depuis.chantier_id} » par ${ligne.bascule_depuis.par || "?"} — à rattacher au plan de CE chantier`} style={{
              fontSize: isMobile ? 12 : 10, fontWeight: 600, padding: "1px 6px", borderRadius: 999,
              background: "rgba(77,184,255,0.15)", color: "#2a8fd6", textTransform: "uppercase", letterSpacing: .3,
              cursor: "help",
            }}>
              ⇄ Reçue de {libelleCourt(ligne.bascule_depuis.chantier_nom || ligne.bascule_depuis.chantier_id || "?", 28)}
            </span>
          )}
          {Array.isArray(ligne.bascules) && ligne.bascules.length > 0 && (
            <span title={ligne.bascules.map(b => `${fmtH(b.heures)}h → « ${b.vers_chantier_nom || b.vers_chantier_id} » (${b.par || "?"})`).join("\n")} style={{
              fontSize: isMobile ? 12 : 10, fontWeight: 600, padding: "1px 6px", borderRadius: 999,
              background: "rgba(77,184,255,0.15)", color: "#2a8fd6", textTransform: "uppercase", letterSpacing: .3,
              cursor: "help",
            }}>
              ⇄ {fmtH(ligne.bascules.reduce((t, b) => t + (parseFloat(b.heures) || 0), 0))}h basculées ailleurs
            </span>
          )}
          {autres.length > 0 && (
            <span style={{ fontSize: isMobile ? 12 : 11, color: T.textSub }}>
              Aussi pointée par : {autres.map((a, i) => (
                <span key={i}>
                  {i > 0 && " · "}
                  <strong>{a.ouvrier}</strong> {a.quantite != null ? `${fmtQuantite(a.quantite)} ${a.unite}` : `${a.avancement}%`}{a.quantite != null && !a.valide ? " (en attente)" : ""}
                </span>
              ))}
            </span>
          )}
          {/* Explication : la remarque (ancien formulaire) ou le motif choisi +
              la précision (formulaire bêta). Une ligne avec un motif et sans
              remarque est complète. */}
          {explicationLigne(ligne) && (
            <span style={{ fontSize: isMobile ? 12 : 11, color: T.text, fontStyle: "italic" }}>
              💬 {explicationLigne(ligne)}
            </span>
          )}
          {ligne.motif_depassement && (() => {
            const d = depassementAffichable(ligne);
            return (
              <span title={d ? "Relevé au moment de la saisie de l'ouvrier" : "La ligne a été réaffectée, découpée ou ses heures corrigées : le relevé d'origine ne s'applique plus, seul le motif de l'ouvrier est conservé."} style={{
                fontSize: isMobile ? 12 : 11, fontWeight: 600, padding: "1px 7px", borderRadius: 999,
                background: "rgba(225,90,90,0.12)", color: "#c0392b",
              }}>
                {d ? `${fmtH(d.heures_avant + d.heures_jour)}h sur ${fmtH(d.heures_vendues)}h prévues : ` : "Motif de dépassement : "}
                {libelleMotifDepassement(ligne.motif_depassement)}
              </span>
            );
          })()}
        </div>
        {ligne.proposition && (
          <BlocProposition ligne={ligne} T={T} valide={valide} ouvragesPlan={ouvragesPlan}
            phasageOuvrages={phasageOuvrages} bibliotheque={bibliotheque} tachesPrevuesJour={tachesPrevuesJour}
            ouvrier={ouvrier} dejaCreee={dejaCreee} suggestion={suggestion}
            onChange={onChange} onChangeTache={onChangeTache}/>
        )}
        {qte && suiviQte && (
          <BlocQuantite qte={qte} suivi={suiviQte} qteRapport={qteRapport} termineeRapport={termineeRapport}
            heures={ligne.heures} valide={valide} T={T} onQte={onQte}/>
        )}
        {!qte && ligne.quantite_declaree != null && (
          <span style={{ fontSize: isMobile ? 12 : 11, color: T.textSub }}>
            Posé déclaré : {fmtQuantite(ligne.quantite_declaree)} {ligne.unite_declaree || ""} — non utilisé : cette tâche se suit en pourcentage.
          </span>
        )}
        {ligne.photo_apres_manquante && (
          <span title={ligne.photo_apres_raison === "hors_connexion" ? "Le téléphone de l'ouvrier était hors connexion à l'envoi"
            : ligne.photo_apres_raison === "bouton" ? "L'ouvrier a indiqué ne pas pouvoir envoyer la photo" : ""} style={{
            alignSelf: "flex-start", fontSize: isMobile ? 12 : 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 999,
            background: "rgba(245,166,35,0.15)", color: "#b27416",
          }}>
            Photo « après » manquante{ligne.photo_apres_raison === "hors_connexion" ? " (hors connexion)" : ligne.photo_apres_raison === "bouton" ? " (signalé par l'ouvrier)" : ""}
          </span>
        )}
        {/* Nouveau parcours (CR-3) : tâche déjà déclarée par un collègue le même
            jour — un désaccord est signalé ici, au conducteur de trancher. */}
        {ligne.collegue?.ouvrier && (
          <span style={{
            alignSelf: "flex-start", fontSize: isMobile ? 12 : 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 999,
            background: ligne.collegue.accord ? "rgba(80,200,120,0.15)" : "rgba(224,92,92,0.15)",
            color: ligne.collegue.accord ? "#2f8f57" : "#c0392b",
          }}>
            {ligne.collegue.accord
              ? `D'accord avec ${ligne.collegue.ouvrier}`
              : `Pas d'accord avec ${ligne.collegue.ouvrier}, qui a déclaré ${ligne.collegue.etat === "termine" ? "terminée" : ligne.collegue.etat === "bloque" ? "bloquée" : "en cours"}`}
          </span>
        )}
        {/* Photos déclarées par l'ouvrier pour cette tâche (clic = ouvre en plein) */}
        {Array.isArray(ligne.photos) && ligne.photos.length > 0 && (
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
            {ligne.photos.map((url, i) => {
              const apres = Array.isArray(ligne.photos_apres) && ligne.photos_apres.includes(url);
              return (
                <a key={i} href={url} target="_blank" rel="noopener noreferrer" title={apres ? "Photo « après »" : ""} style={{
                  position: "relative", width: 48, height: 48, borderRadius: 6, overflow: "hidden",
                  border: apres ? "2px solid #166534" : `1px solid ${T.border}`, background: T.bg, flexShrink: 0,
                }}>
                  <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}/>
                  {apres && (
                    <span style={{ position: "absolute", left: 0, right: 0, bottom: 0, background: "#166534", color: "#fff",
                      fontSize: isMobile ? 12 : 8.5, fontWeight: 800, textAlign: "center", textTransform: "uppercase", letterSpacing: .3 }}>après</span>
                  )}
                </a>
              );
            })}
          </div>
        )}
      </div>

      {/* Heures */}
      <div>
        <label style={miniLabel(T, isMobile)}>Heures</label>
        <InputNombre
          min="0"
          valeur={ligne.heures ?? ""}
          onValeur={n => onChange({ heures: n === null ? "" : n })} vide={""}
          onWheel={e => e.currentTarget.blur()}
          disabled={valide}
          style={{ ...inputStyle(T, isMobile), textAlign: "right" }}
        />
        {Math.abs((parseFloat(ligne.heures) || 0) - (parseFloat(ligne.heures_origine) || 0)) > 0.001 && (
          <div style={{ fontSize: isMobile ? 12 : 10, color: "#e05c5c", marginTop: 2, fontWeight: 700 }}>
            Déclaré {fmtH(ligne.heures_origine)}h → retenu {fmtH(ligne.heures)}h
          </div>
        )}
      </div>

      {/* Avancement déclaré + arbitré */}
      <div>
        <label style={miniLabel(T, isMobile)}>
          Av. arbitré
          {ligne.avancement_declare != null && (
            <span style={{ marginLeft: 4, fontWeight: 400, color: T.textSub }}>
              (déclaré {ligne.avancement_declare}%)
            </span>
          )}
        </label>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <InputNombre
            min="0" max="100"
            valeur={ligne.avancement_arbitre ?? ""}
            entier onValeur={n => onChange({ avancement_arbitre: n === null ? "" : Math.max(0, Math.min(100, n)) })} vide={""}
            disabled={valide || (!ligne.tache_id && !aCreer) || !!qte}
            style={{
              ...inputStyle(T, isMobile), textAlign: "right",
              borderColor: baisse ? "#e05c5c" : T.border,
            }}
          />
          <span style={{ fontSize: isMobile ? 12 : 11, color: T.textSub }}>%</span>
        </div>
        {avancementActuel != null && (
          <div style={{ fontSize: isMobile ? 12 : 10, color: baisse ? "#e05c5c" : T.textSub, marginTop: 2 }}>
            Plan : {avancementActuel}%{baisse ? " · baisse !" : ""}
          </div>
        )}
      </div>

      {/* Actions */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end",
        ...(isMobile ? { gridColumn: "1 / -1", flexDirection: "row", justifyContent: "flex-end", gap: 8 } : null) }}>
        <button onClick={onSplit} disabled={valide} title="Découper : répartir sur les tâches du phasage" aria-label="Découper : répartir sur les tâches du phasage" style={iconBtnStyle(T, isMobile)}>
          <Icon as={Split} size={14}/>
        </button>
        {onBasculer && (
          <button onClick={onBasculer} disabled={valide} aria-label="Basculer vers un autre chantier" title="Basculer tout ou partie de ces heures vers un autre chantier (erreur de chantier de l'ouvrier)" style={{ ...iconBtnStyle(T, isMobile), color: "#2a8fd6" }}>
            <Icon as={ArrowRightLeft} size={14}/>
          </button>
        )}
        <button onClick={onRemove} disabled={valide} title="Supprimer la ligne" aria-label="Supprimer la ligne" style={{ ...iconBtnStyle(T, isMobile), color: "#e05c5c" }}>
          <Icon as={Trash2} size={14}/>
        </button>
      </div>
    </div>
  );
}

// ─── Bloc « Quantité posée » (tâche suivie en quantité) ─────────────────────
// Quantité déclarée (ou % de l'ancien formulaire converti), quantité validée
// préremplie et modifiable (>= 0), cumul avant → après, avancement résultant,
// case « Tâche terminée » (100 %, prime sur le cumul) et alertes.
function BlocQuantite({ qte, suivi, qteRapport, termineeRapport, heures, valide, T, onQte }) {
  // Téléphone (< 768 px) : une colonne, cibles d'au moins 40 px, texte d'au moins 12 px.
  const isMobile = useIsMobile();
  const bleu = "#1d4ed8";
  const apres = apresValidation(suivi, qteRapport, termineeRapport);
  const u = suivi.unite;
  const ecart = ecartTerminee({ terminee: apres.terminee, cumul: apres.cumul, quantite: suivi.quantite, unite: u });
  return (
    <div style={{ marginTop: 4, padding: "8px 10px", borderRadius: RADIUS.md, background: "rgba(37,99,235,0.06)", border: "1px solid rgba(37,99,235,0.3)" }}>
      <div style={{ fontSize: isMobile ? 12 : 10.5, fontWeight: 800, color: bleu, textTransform: "uppercase", letterSpacing: .4 }}>
        Suivi en quantité · {u}
      </div>
      <div style={{ fontSize: 12, color: T.text, marginTop: 3 }}>
        {qte.source === "declaree"
          ? <>Posé déclaré : <strong>{fmtQuantite(qte.declaree)} {u}</strong></>
          : <>Déclaré en % : <strong>{Math.round(Number(qte.pourcent) || 0)} %</strong>, soit {fmtQuantite((Math.max(0, Math.min(100, Number(qte.pourcent) || 0)) / 100) * suivi.quantite)} {u} au total
              (cumul déjà à {fmtQuantite(suivi.cumul)} {u}) : quantité ajoutée préremplie ci-dessous.</>}
      </div>
      {qte.uniteDifferente && (
        <div style={{ fontSize: isMobile ? 12 : 11, color: "#e05c5c", fontWeight: 700 }}>
          Déclaré dans une autre unité que celle de la tâche ({u}) : vérifie la quantité validée.
        </div>
      )}
      {!suivi.allumee && (
        <div style={{ fontSize: isMobile ? 12 : 11, color: T.textSub, marginTop: 2 }}>
          Premier relevé en quantité sur cette tâche : point de départ fixé à {fmtQuantite(suivi.depart)} {u}
          {" "}({Math.round(Number(suivi.tache?.avancement) || 0)} % × {fmtQuantite(suivi.quantite)} {u}).
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
        <label style={{ ...miniLabel(T, isMobile), margin: 0 }}>Quantité validée</label>
        <InputNombre min="0" valeur={qte.validee ?? ""}
          onValeur={n => onQte({ validee: n === null ? 0 : Math.max(0, n) })} vide={""}
          onWheel={e => e.currentTarget.blur()} disabled={valide}
          style={{ ...inputStyle(T, isMobile), width: 90, textAlign: "right", padding: "4px 8px" }}/>
        <span style={{ fontSize: 12, color: T.textSub }}>{u}</span>
      </div>
      <div style={{ fontSize: 12, color: T.text, marginTop: 6 }}>
        Cumul : {fmtQuantite(suivi.cumul)} → <strong>{libelleQuantite(apres.cumul, suivi.quantite, u)}</strong> · <strong>{apres.avancement} %</strong>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.text, marginTop: 4, ...(isMobile ? { minHeight: 40, fontSize: 13 } : null) }}>
        <input type="checkbox" checked={!!qte.terminee || suivi.terminee} disabled={valide || suivi.terminee}
          onChange={e => onQte({ terminee: e.target.checked })}/>
        Tâche terminée (100 %){suivi.terminee ? " — déjà marquée terminée" : ""}
      </label>
      {ecart && <div style={{ fontSize: isMobile ? 12 : 11.5, color: T.textSub, marginTop: 2 }}>La tâche sera {ecart}.</div>}
      {apres.cumul > suivi.quantite + 1e-9 && (
        <div style={{ fontSize: isMobile ? 12 : 11.5, color: "#b27416", fontWeight: 700, marginTop: 2 }}>
          Cumul au-delà de la quantité prévue au devis ({fmtQuantite(suivi.quantite)} {u}).
        </div>
      )}
      {(parseFloat(heures) || 0) <= 0 && quantiteValide(qte.validee) > 0 && (
        <div style={{ fontSize: isMobile ? 12 : 11.5, color: "#e05c5c", fontWeight: 700, marginTop: 2 }}>
          0 h sur cette ligne : la quantité ne sera pas enregistrée (une quantité suit les heures).
        </div>
      )}
    </div>
  );
}

// ─── Bloc « Nouvelle tâche proposée » (formulaire bêta) ──────────────────────
// L'ouvrier a proposé une tâche absente du phasage, dans un ouvrage, avec une
// nature. Par défaut le conducteur CONFIRME : la tâche est créée à la
// validation du rapport. Il peut changer l'ouvrage, la nature, la case « Hors
// devis » (préremplie par la nature), ou rattacher la ligne à une tâche
// existante (menu au-dessus, ou suggestion d'une tâche au nom proche).
const libelleOuvrageOption = (o) => `${o.code ? `${o.code} · ` : ""}${libelleCourt(o.libelle, 80)}`;

function BlocProposition({ ligne, T, valide, ouvragesPlan, phasageOuvrages = [], bibliotheque = [], tachesPrevuesJour = [],
  ouvrier, dejaCreee, suggestion, onChange, onChangeTache }) {
  // Téléphone (< 768 px) : une colonne, cibles d'au moins 40 px, texte d'au moins 12 px.
  const isMobile = useIsMobile();
  const p = ligne.proposition || {};
  const c = ligne.creation;
  const violet = "#7c3aed";
  const setCreation = (patch) => onChange({ creation: { ...c, ...patch } });
  const ouvrageConnu = !c?.ouvrage_id || ouvragesPlan.some(o => String(o.id) === String(c.ouvrage_id));
  const champ = { ...inputStyle(T, isMobile), padding: "5px 8px", fontSize: isMobile ? 16 : 12.5 };
  const bouton = {
    ...(isMobile ? { minHeight: 40 } : null),
    padding: "4px 10px", borderRadius: RADIUS.md, border: `1px solid ${violet}`, background: "transparent",
    color: violet, cursor: valide ? "default" : "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700,
  };
  return (
    <div style={{ marginTop: 4, padding: "8px 10px", borderRadius: RADIUS.md, background: "rgba(139,92,246,0.07)", border: "1px solid rgba(139,92,246,0.35)" }}>
      <div style={{ fontSize: isMobile ? 12 : 10.5, fontWeight: 800, color: violet, textTransform: "uppercase", letterSpacing: .4 }}>
        Nouvelle tâche proposée{ouvrier ? ` par ${ouvrier}` : ""}
      </div>
      <div style={{ fontSize: 12, color: T.text, marginTop: 3, lineHeight: 1.45 }}>
        Dans <strong title={p.ouvrage_libelle}>« {libelleCourt(p.ouvrage_libelle || DIVERS_HORS_DEVIS, 90)} »</strong>
        {" · "}{libelleNature(p.nature) || "nature non renseignée"}
        {p.demandeur ? <> · demandée par <strong>{p.demandeur}</strong></> : null}
      </div>

      {ligne.tache_id ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6, fontSize: 12, color: T.textSub }}>
          Rattachée à une tâche existante : elle ne sera pas créée.
          {!valide && <button onClick={() => onChangeTache("__proposee__")} style={bouton}>Créer la nouvelle tâche à la place</button>}
        </div>
      ) : !c ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6, fontSize: 12, color: T.textSub }}>
          Laissée en tâche libre : elle ne sera pas créée.
          {!valide && <button onClick={() => onChangeTache("__proposee__")} style={bouton}>Revenir à la création</button>}
        </div>
      ) : dejaCreee ? (
        <div style={{ marginTop: 6, fontSize: 12, color: T.text }}>
          ✓ Déjà créée lors d'une validation précédente, dans « {libelleCourt(dejaCreee.ouvrage.libelle, 70)} » :
          la ligne y sera rattachée, rien n'est recréé.
        </div>
      ) : valide ? (
        <div style={{ marginTop: 6, fontSize: 12, color: T.textSub }}>Non créée.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "1fr 1fr", gap: 6, marginTop: 8 }}>
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={miniLabel(T, isMobile)}>Nom de la tâche créée</label>
            <input type="text" value={c.nom || ""} onChange={e => onChange({ creation: { ...c, nom: e.target.value }, planifie: e.target.value })} style={champ}/>
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <ChoixCasHorsDevis valeur={c} onChange={setCreation} onRattacher={(id) => onChangeTache(id)}
              nom={c.nom || ligne.planifie} ouvrages={phasageOuvrages} bibliotheque={bibliotheque}
              tachesPrevuesJour={tachesPrevuesJour} T={T}/>
          </div>
          {!c.cas && <>
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={miniLabel(T, isMobile)}>Ouvrage</label>
            <select value={c.ouvrage_id || ouvragesPlan.find(o => o.divers)?.id || ""} onChange={e => setCreation({ ouvrage_id: e.target.value || null })} style={champ}>
              {!ouvrageConnu && <option value={c.ouvrage_id}>⚠ Ouvrage proposé introuvable sur ce chantier — choisis-en un</option>}
              {ouvragesPlan.map(o => (
                <option key={o.id || "__divers__"} value={o.id || ""}>{libelleOuvrageOption(o)}{o.id ? "" : " (sera créé)"}</option>
              ))}
            </select>
            {!ouvrageConnu && (
              <div style={{ fontSize: isMobile ? 12 : 11, color: "#e05c5c", fontWeight: 700, marginTop: 2 }}>
                L'ouvrage proposé n'existe plus dans ce phasage : la validation sera refusée tant qu'un autre n'est pas choisi.
              </div>
            )}
          </div>
          <div>
            <label style={miniLabel(T, isMobile)}>Nature</label>
            <select value={c.nature || ""} onChange={e => {
              const nature = e.target.value || null;
              const parDefaut = horsDevisParDefaut(nature);
              setCreation({ nature, hors_devis: parDefaut == null ? c.hors_devis : parDefaut });
            }} style={champ}>
              {!c.nature && <option value="">Non renseignée</option>}
              {NATURES_TACHE.map(n => <option key={n.code} value={n.code}>{n.label}</option>)}
            </select>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.text, alignSelf: "end", paddingBottom: 4 }}>
            <input type="checkbox" checked={c.hors_devis === true} onChange={e => setCreation({ hors_devis: e.target.checked })}/>
            Hors devis : ne consomme pas les heures prévues de l'ouvrage
          </label>
          </>}
          <div style={{ gridColumn: "1 / -1", fontSize: isMobile ? 12 : 11, color: T.textSub }}>
            Sera créée à la validation du rapport{c.cas === "B" ? " (heures normales comme poids, ajoutée en cours de chantier)" : c.cas === "C" ? " dans « Divers / hors devis », à arbitrer" : " (sans heures prévues)"}, au nom de {ouvrier || "l'ouvrier"}.
          </div>
        </div>
      )}

      {!valide && c && !ligne.tache_id && !dejaCreee && suggestion && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 8, fontSize: 12, color: T.text }}>
          <span>Doublon possible : <strong>« {libelleCourt(suggestion.nom, 60)} »</strong> existe déjà{suggestion.groupe ? ` (${libelleCourt(suggestion.groupe, 40)})` : ""}.</span>
          <button onClick={() => onChangeTache(suggestion.id)} style={bouton}>Rattacher à celle-ci</button>
        </div>
      )}
    </div>
  );
}

// ─── Sous-modale création nouvelle tâche du plan ─────────────────────────────

function CreerTacheModale({ state, setState, phases, ouvragesPlan = [], phasageOuvrages = [], bibliotheque = [], T, acc, onValider, onClose }) {
  // Téléphone (< 768 px) : une colonne, cibles d'au moins 40 px, texte d'au moins 12 px.
  const isMobile = useIsMobile();
  return (
    <div onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 300,
      background: "rgba(0,0,0,0.65)",
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: isMobile ? 10 : 16,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: T.surface, color: T.text,
        borderRadius: RADIUS.lg || 12,
        width: "100%", maxWidth: 480,
        border: `1px solid ${T.border}`,
        // Téléphone : la fenêtre tient dans l'écran et défile dans son cadre.
        ...(isMobile ? { maxHeight: "calc(100dvh - 20px)", overflowY: "auto" } : null),
      }}>
        <div style={{
          padding: "14px 20px", borderBottom: `1px solid ${T.border}`,
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon as={PlusCircle} size={18} color={acc.accent}/>
            <span style={{ fontWeight: 700, fontSize: 15 }}>Créer une tâche du plan</span>
          </div>
          <button onClick={onClose} aria-label="Fermer" style={{
            background: "transparent", border: "none", cursor: "pointer", padding: 4,
            color: T.textSub, display: "flex", alignItems: "center",
            ...(isMobile ? { width: 40, height: 40, justifyContent: "center" } : null),
          }}>
            <Icon as={X} size={18}/>
          </button>
        </div>
        <div style={{ padding: isMobile ? 14 : 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={miniLabel(T, isMobile)}>Nom de la tâche</label>
            <input
              type="text" autoFocus
              value={state.nom || ""}
              onChange={e => setState({ ...state, nom: e.target.value })}
              placeholder="Ex: Pose carrelage salle de bain"
              style={inputStyle(T, isMobile)}
            />
          </div>
          {state.useOuvrages ? (
            <>
              <ChoixCasHorsDevis valeur={state} onChange={(patch) => setState({ ...state, ...patch })}
                nom={state.nom} ouvrages={phasageOuvrages} bibliotheque={bibliotheque} T={T}/>
              {!state.cas && <>
              <div>
                <label style={miniLabel(T, isMobile)}>Ouvrage</label>
                <select
                  value={state.ouvrage_id || ouvragesPlan.find(o => o.divers)?.id || ""}
                  onChange={e => setState({ ...state, ouvrage_id: e.target.value || null })}
                  style={inputStyle(T, isMobile)}
                >
                  {ouvragesPlan.map(o => (
                    <option key={o.id || "__divers__"} value={o.id || ""}>{libelleOuvrageOption(o)}{o.id ? "" : " (sera créé)"}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={miniLabel(T, isMobile)}>Nature</label>
                <select
                  value={state.nature || ""}
                  onChange={e => {
                    const nature = e.target.value || null;
                    const parDefaut = horsDevisParDefaut(nature);
                    setState({ ...state, nature, hors_devis: parDefaut == null ? state.hors_devis : parDefaut });
                  }}
                  style={inputStyle(T, isMobile)}
                >
                  <option value="">Non renseignée</option>
                  {NATURES_TACHE.map(n => <option key={n.code} value={n.code}>{n.label} — {n.description}</option>)}
                </select>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: T.text }}>
                <input type="checkbox" checked={state.hors_devis === true} onChange={e => setState({ ...state, hors_devis: e.target.checked })}/>
                Hors devis : ne consomme pas les heures prévues de l'ouvrage
              </label>
              </>}
            </>
          ) : (
            <div>
              <label style={miniLabel(T, isMobile)}>Phase</label>
              <select
                value={state.phase_id || ""}
                onChange={e => setState({ ...state, phase_id: e.target.value })}
                style={inputStyle(T, isMobile)}
              >
                {phases.map(p => (
                  <option key={p.id} value={p.id}>{p.emoji ? `${p.emoji} ` : ""}{p.label}</option>
                ))}
              </select>
            </div>
          )}
          {/* V1 seulement : en V2 une tâche créée ici n'a pas d'heures prévues
              (le champ était affiché mais ignoré). */}
          {!state.useOuvrages && (
            <div>
              <label style={miniLabel(T, isMobile)}>Heures prévues (optionnel)</label>
              <input
                type="number" step="0.5" min="0"
                value={state.heures_vendues || ""}
                onChange={e => setState({ ...state, heures_vendues: e.target.value })}
                placeholder="0"
                style={{ ...inputStyle(T, isMobile), textAlign: "right" }}
              />
            </div>
          )}
        </div>
        <div style={{
          padding: "12px 20px", borderTop: `1px solid ${T.border}`,
          display: "flex", justifyContent: "flex-end", gap: 8,
        }}>
          <button onClick={onClose} style={{
            padding: "8px 16px", borderRadius: RADIUS.md, minHeight: isMobile ? 44 : undefined, flex: isMobile ? 1 : undefined,
            border: `1px solid ${T.border}`, background: "transparent", color: T.text,
            cursor: "pointer", fontFamily: "inherit", fontSize: 13,
          }}>
            Annuler
          </button>
          <button onClick={onValider} style={{
            padding: "8px 16px", borderRadius: RADIUS.md, minHeight: isMobile ? 44 : undefined, flex: isMobile ? 1 : undefined,
            border: "none", background: acc.accent, color: "#fff",
            cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700,
          }}>
            Créer et rattacher
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Sous-modale bascule d'une ligne vers un autre chantier ──────────────────
// L'ouvrier a déclaré ses heures sur le mauvais chantier (en tout ou partie).
// On choisit le chantier de destination et le nombre d'heures à déplacer ; le
// reste (s'il y en a) demeure sur la ligne courante.

function BasculerChantierModale({ state, setState, ligne, rapport, chantiers, busy, T, acc, onValider, onClose }) {
  // Téléphone (< 768 px) : une colonne, cibles d'au moins 40 px, texte d'au moins 12 px.
  const isMobile = useIsMobile();
  const heuresLigne = parseFloat(ligne.heures) || 0;
  const h = parseFloat(state.heures) || 0;
  const reste = Math.max(0, Math.round((heuresLigne - h) * 100) / 100);
  const tout = h >= heuresLigne - 0.001;
  const chCible = chantiers.find(c => String(c.id) === String(state.chantierId));
  const liste = [...chantiers]
    .filter(c => String(c.id) !== String(rapport.chantier_id))
    .sort((a, b) => String(a.nom || a.id).localeCompare(String(b.nom || b.id)));
  return (
    <div onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 300,
      background: "rgba(0,0,0,0.65)",
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: isMobile ? 10 : 16,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: T.surface, color: T.text,
        borderRadius: RADIUS.lg || 12,
        width: "100%", maxWidth: 480,
        border: `1px solid ${T.border}`,
        // Téléphone : la fenêtre tient dans l'écran et défile dans son cadre.
        ...(isMobile ? { maxHeight: "calc(100dvh - 20px)", overflowY: "auto" } : null),
      }}>
        <div style={{
          padding: "14px 20px", borderBottom: `1px solid ${T.border}`,
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon as={ArrowRightLeft} size={18} color={acc.accent}/>
            <span style={{ fontWeight: 700, fontSize: 15 }}>Basculer vers un autre chantier</span>
          </div>
          <button onClick={onClose} aria-label="Fermer" style={{
            background: "transparent", border: "none", cursor: "pointer", padding: 4,
            color: T.textSub, display: "flex", alignItems: "center",
            ...(isMobile ? { width: 40, height: 40, justifyContent: "center" } : null),
          }}>
            <Icon as={X} size={18}/>
          </button>
        </div>
        <div style={{ padding: isMobile ? 14 : 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 13, color: T.textSub }}>
            <strong style={{ color: T.text }}>{rapport.ouvrier}</strong> a déclaré{" "}
            <strong style={{ color: T.text }}>{fmtH(heuresLigne)}h</strong> sur « {libelleCourt(ligne.planifie || "(sans nom)", 60)} »
            pour le chantier <strong style={{ color: T.text }}>{rapport.chantier_nom || rapport.chantier_id}</strong>.
          </div>
          <div>
            <label style={miniLabel(T, isMobile)}>Chantier de destination</label>
            <select
              autoFocus
              value={state.chantierId || ""}
              onChange={e => setState({ ...state, chantierId: e.target.value })}
              style={inputStyle(T, isMobile)}
            >
              <option value="">— Choisir un chantier —</option>
              {liste.map(c => (
                <option key={c.id} value={c.id}>{libelleCourt(c.nom || c.id, 70)}</option>
              ))}
            </select>
          </div>
          <div>
            <label style={miniLabel(T, isMobile)}>Heures à basculer</label>
            <InputNombre
              min="0"
              valeur={state.heures ?? ""}
              onValeur={n => setState({ ...state, heures: n === null ? "" : n })} vide={""}
              onWheel={e => e.currentTarget.blur()}
              style={{ ...inputStyle(T, isMobile), textAlign: "right" }}
            />
            <div style={{ fontSize: isMobile ? 12 : 11, color: T.textSub, marginTop: 4 }}>
              {h <= 0
                ? "Indique le nombre d'heures réellement passées sur l'autre chantier."
                : tout
                  ? `Toute la ligne part vers ${chCible ? `« ${libelleCourt(chCible.nom || chCible.id, 40)} »` : "l'autre chantier"} — elle disparaît d'ici.`
                  : `${fmtH(h)}h partent vers ${chCible ? `« ${libelleCourt(chCible.nom || chCible.id, 40)} »` : "l'autre chantier"} · ${fmtH(reste)}h restent sur ce chantier.`}
            </div>
          </div>
          <div style={{
            fontSize: 12, color: "#2a6fa8", padding: "8px 10px", borderRadius: RADIUS.md,
            background: "rgba(77,184,255,0.10)", border: "1px solid rgba(77,184,255,0.35)",
          }}>
            Les heures rejoignent le rapport de {rapport.ouvrier} du même jour sur le chantier cible
            (créé s'il n'existe pas). Il apparaît « En attente » dans la liste : ouvre-le pour rattacher
            la tâche à son plan et le valider. Le trajet du jour se répartit automatiquement au temps passé.
          </div>
        </div>
        <div style={{
          padding: "12px 20px", borderTop: `1px solid ${T.border}`,
          display: "flex", justifyContent: "flex-end", gap: 8,
        }}>
          <button onClick={onClose} disabled={busy} style={{
            padding: "8px 16px", borderRadius: RADIUS.md, minHeight: isMobile ? 44 : undefined, flex: isMobile ? 1 : undefined,
            border: `1px solid ${T.border}`, background: "transparent", color: T.text,
            cursor: "pointer", fontFamily: "inherit", fontSize: 13,
          }}>
            Annuler
          </button>
          <button onClick={onValider} disabled={busy || !state.chantierId || h <= 0} style={{
            padding: "8px 16px", borderRadius: RADIUS.md, minHeight: isMobile ? 44 : undefined, flex: isMobile ? 1 : undefined,
            border: "none", background: acc.accent, color: "#fff",
            cursor: busy || !state.chantierId || h <= 0 ? "not-allowed" : "pointer",
            opacity: busy || !state.chantierId || h <= 0 ? .6 : 1,
            fontFamily: "inherit", fontSize: 13, fontWeight: 700,
          }}>
            {busy ? "…" : "Basculer"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Styles inline réutilisables ─────────────────────────────────────────────

// `mobile` (téléphone) : champs de 40 px de haut en 16 px (pas de zoom
// automatique du navigateur), boutons icônes de 40 px, libellés de 12 px.
const inputStyle = (T, mobile = false) => ({
  width: "100%", padding: "6px 8px", borderRadius: RADIUS.md,
  border: `1px solid ${T.border}`, background: T.inputBg || T.surface, color: T.text,
  fontSize: 13, fontFamily: "inherit",
  ...(mobile ? { minHeight: 40, fontSize: 16 } : null),
});

const miniLabel = (T, mobile = false) => ({
  display: "block", fontSize: mobile ? 12 : 10, color: T.textSub,
  textTransform: "uppercase", letterSpacing: .3, marginBottom: 2, fontWeight: 600,
});

const iconBtnStyle = (T, mobile = false) => ({
  background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
  width: mobile ? 40 : 26, height: mobile ? 40 : 26, cursor: "pointer", color: T.textSub,
  display: "flex", alignItems: "center", justifyContent: "center",
});

export default PageValidation;
