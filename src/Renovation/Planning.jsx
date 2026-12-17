import PlanningExportModal from "./PlanningExportModal";
import { lienGoogleAgenda, dateGoogle } from "./agendaGoogle";
import CellModal from "./CellModal";
import BandeauAReplanifier from "./BandeauAReplanifier";
import { PanneauLignesALier, cellulesDepuisCarte } from "./LiaisonLignePlanning";
import { tauxLiaisonPlanning, etatLiaisonLigne } from "./liaisonPlanningV1";
import { useArgentPlanningSemaine } from "./useArgentPlanningSemaine";
import { EXPLICATION_ARGENT_PREVU, fmtEur, reelSemainePlanningV1, sousTraitanceJourPlanningV1 } from "./argentPlanningSemaineV1";
import { EXPLICATION_PRODUCTION_JOUR } from "./productionJourneeV1";
import PlanningBaselinePanel from "./PlanningBaselinePanel";
import PlanningEngineSimulationPanel from "./PlanningEngineSimulationPanel";
import { creerAllocationUid } from "./planningBaselineModelV1.js";
import { estAllocationVerrouilleeV1 } from "./planningAllocationLockDataV1.js";
import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabase";
import { JOURS, emptyCell, parseTachesFromPlanifie, getCurrentWeek, getTodayJour, getWeekId, getBranchAccent, FONT, RADIUS, SHADOW } from "../constants";
import { useIsMobile } from "./Navigation";
import { filtrerChantiersActifs } from "./chantierActif";
import { lignesPlanningSemaine, barresSousTraitants, barresDeLaPeriode, barresDuJour, celluleRemplie, EXPLICATION_HISTORIQUE } from "./planningSousTraitant";
import { useNomsSousTraitants } from "./useNomsSousTraitants";
import { Icon } from "../ui";
import { CARD_SHADOW, MobileSection, MobileHero, HeroTuile, HERO } from "../mobileUI";
import { resumeSemainePlanning, niveauHeuresOuvrier, resumeHeuresOuvriers } from "./accueilPlanning.js";
import { syncDatePrevueTache } from "./phasagePlanning";
import { capaciteJour, estJourNonTravaille, libelleRythme, detailRythme, semainesDansAnnee } from "../rythmeSemaine";
import {
  ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Printer, Calendar, Plus, CalendarCheck, Package, StickyNote,
  ArrowRightLeft, Clock, TriangleAlert, Check, Snowflake, Link2, Euro,
  Sun, Cloud, CloudRain, CloudSnow, CloudDrizzle, CloudFog, Zap,
} from "lucide-react";

const MOIS_COURTS = ["jan","fév","mar","avr","mai","jun","jul","aoû","sep","oct","nov","déc"];

// Calcule la luminance d'une couleur hex et renvoie un texte lisible (blanc ou foncé).
function contrastText(hex) {
  if (!hex || typeof hex !== "string" || !hex.startsWith("#")) return "#111";
  const h = hex.length === 4 ? "#" + hex.slice(1).split("").map(c => c+c).join("") : hex;
  const r = parseInt(h.slice(1,3),16), g = parseInt(h.slice(3,5),16), b = parseInt(h.slice(5,7),16);
  const lum = (0.299*r + 0.587*g + 0.114*b) / 255;
  return lum > 0.62 ? "#1a1f2e" : "#ffffff";
}

// Code WMO → icône + couleur (compact pour la vue planning).
function weatherInfo(code) {
  if (code == null)                       return null;
  if (code === 0)                         return { icon: Sun,          color: "#f5a623", label: "Ensoleillé" };
  if (code >= 1 && code <= 3)             return { icon: Cloud,        color: "#94a3b8", label: "Nuageux" };
  if (code === 45 || code === 48)         return { icon: CloudFog,     color: "#94a3b8", label: "Brouillard" };
  if (code >= 51 && code <= 57)           return { icon: CloudDrizzle, color: "#5b8af5", label: "Bruine" };
  if (code >= 61 && code <= 67)           return { icon: CloudRain,    color: "#5b8af5", label: "Pluie" };
  if (code >= 71 && code <= 77)           return { icon: CloudSnow,    color: "#cbd5e1", label: "Neige" };
  if (code >= 80 && code <= 82)           return { icon: CloudRain,    color: "#5b8af5", label: "Averses" };
  if (code >= 95 && code <= 99)           return { icon: Zap,          color: "#a855f7", label: "Orage" };
  return                                         { icon: Cloud,        color: "#94a3b8", label: "Variable" };
}

const toIsoDate = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;

// ─── PAGE PLANNING ────────────────────────────────────────────────────────────
function PagePlanning({ chantiers: chantiersAll, ouvriers, ouvrierEmails, vehicules = [], cells, setCells, commandes, setCommandes, notesData, setNotesData, weekId, view, setView, year, week, setYear, setWeek, T, branch = "renovation" }) {
  // Un chantier marqué "Terminé" (dans la page Chantiers) disparaît du planning hebdo.
  // Règle unique : estChantierActif() (src/Renovation/chantierActif.mjs).
  const chantiersActifs = useMemo(() => filtrerChantiersActifs(chantiersAll), [chantiersAll]);
  // Chantiers sous-traités (tâche 7, planningSousTraitant.mjs) : plus de ligne
  // où affecter nos ouvriers ; une ligne déjà remplie cette semaine reste
  // (historique, sans nouvelle affectation) ; à la place, une barre en lecture
  // seule « Sous-traitant <nom> — <chantier> » sur les dates d'intervention.
  // Sans chantier sous-traité : `chantiers` === liste des chantiers actifs.
  const { lignes: chantiers, historique: lignesHistorique } = useMemo(
    () => lignesPlanningSemaine({ chantiers: chantiersActifs, cells, jours: JOURS }), [chantiersActifs, cells]);
  const { nomsParId: nomsSousTraitants, erreur: erreurSousTraitants } = useNomsSousTraitants(chantiersAll);
  const sousTraitants = useMemo(() => barresSousTraitants({ chantiers: chantiersAll, nomsParId: nomsSousTraitants }), [chantiersAll, nomsSousTraitants]);
  const isMobile = useIsMobile();
  const acc = getBranchAccent(branch);
  // Vue forcée à "planifie" — les vues "réel" et "bilan" ont été retirées
  // car peu utilisées (les rapports ouvriers couvrent déjà le réel).
  const v = "planifie";
  const [showEmptyWeek, setShowEmptyWeek] = useState(false); // grille PC : afficher les chantiers sans tâche de la semaine
  const [modal, setModal] = useState(null);
  // CR-6C : liste des lignes de la semaine à lier au phasage (ouverte depuis le compteur).
  const [lignesALierOuvert, setLignesALierOuvert] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [baselineOpen, setBaselineOpen] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [cellDraft, setCellDraft] = useState(null);
  const [cmdDraft, setCmdDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [mobileDay, setMobileDay] = useState(() => getTodayJour() || "Lundi");
  // Menu "déplacer vers …" — ancré sur la position du bouton dans la viewport.
  // tYear/tWeek : semaine cible (par défaut la semaine affichée) ; all : true
  // pour déplacer toutes les tâches du jour au lieu d'une seule.
  const [moveMenu, setMoveMenu] = useState(null); // { cId, jour, taskIdx, x, y, all, tYear, tWeek }

  // Navigation : respecte les années à 53 semaines ISO (ex. 2026) — sauter la
  // W53 inverserait la parité perçue du rythme 4j/5j en début d'année suivante.
  const prevWeek = () => { if (week === 1) { setYear(y => y - 1); setWeek(semainesDansAnnee(year - 1)); } else setWeek(w => w - 1); };
  const nextWeek = () => { if (week >= semainesDansAnnee(year)) { setYear(y => y + 1); setWeek(1); } else setWeek(w => w + 1); };
  const goNow = () => { const { year:y, week:w } = getCurrentWeek(); setYear(y); setWeek(w); };

  // Date d'un jour (index 0 = lundi) pour une semaine ISO quelconque —
  // utilisé par la grille (semaine affichée) et par le menu "déplacer vers".
  const getDateJourSemaine = (y, w, dayIndex) => {
    const jan4 = new Date(y, 0, 4);
    const mon = new Date(jan4);
    mon.setDate(jan4.getDate() - (((jan4.getDay() || 7) - 1)) + (w - 1) * 7);
    const d = new Date(mon);
    d.setDate(mon.getDate() + dayIndex);
    return d;
  };
  const getDateDuJour = (dayIndex) => getDateJourSemaine(year, week, dayIndex);
  // Date ISO d'un jour de la semaine affichée (« Lundi » → "2026-10-26").
  const dateISODuJour = (jour) => { const i = JOURS.indexOf(jour); return i < 0 ? null : toIsoDate(getDateDuJour(i)); };
  // Barres « Sous-traitant » qui touchent la semaine affichée (lecture seule).
  const barresSemaine = barresDeLaPeriode(sousTraitants.barres, JOURS.map(j => ({ jour: j, date: dateISODuJour(j) })));
  const estHistorique = (cId) => lignesHistorique.has(String(cId));
  const fmtJourCourt = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MOIS_COURTS[m - 1]} ${y}`; };
  const titreBarre = (b) => `${b.libelle}\nIntervention du ${fmtJourCourt(b.debut)} au ${fmtJourCourt(b.fin)}.\nLecture seule : chantier réalisé par un sous-traitant, pas d'affectation de nos ouvriers.`;
  // Chantiers sous-traités sans barre (dates manquantes) + lecture des noms en échec.
  const renderSansDates = (marge) => (sousTraitants.sansDates.length > 0 || erreurSousTraitants) && (
    <div data-planning-sous-traitants-sans-dates style={{ margin: marge, fontSize: 11.5, color: T.textMuted, lineHeight: 1.5 }}>
      {sousTraitants.sansDates.length > 0 && (
        <div>Sous-traités sans barre dans le planning : {sousTraitants.sansDates.map(x => `${x.libelle} (${x.raison})`).join(" · ")}</div>
      )}
      {erreurSousTraitants && <div style={{ color: "#b27416" }}>{erreurSousTraitants}</div>}
    </div>
  );

  // ── CR-6C : « X % des lignes de la semaine liées au phasage ». Même fonction
  //    que la page « Qualité des comptes rendus » (liaisonPlanningV1) : toutes
  //    les cases de la semaine, lignes libres non comptées.
  const tauxLiaison = useMemo(() => tauxLiaisonPlanning(cellulesDepuisCarte(cells)), [cells]);

  // ── Argent prévu (planning × prix au devis) et réel (comptes rendus
  //    validés, même chiffre que « Validation fin de journée » et le Bilan),
  //    par jour et pour la semaine (demande de François du 04/12/2026).
  const argent = useArgentPlanningSemaine({ chantiers, chantiersTous: chantiersAll, cells, dateISODuJour, weekId });
  const texteReelJour = (jour) => {
    if (!argent.joursPasses.includes(jour)) return null; // jour à venir : pas de réel
    if (!argent.reel.charge) return { texte: "…", titre: "Chargement de l'argent produit…" };
    if (argent.reel.erreur) return { texte: "inconnu", titre: "Lecture des comptes rendus ou des relevés impossible." };
    const p = argent.reel.parJour[jour];
    if (!p || p.nbChantiers === 0) return { texte: "aucun CR validé", titre: "Aucun compte rendu validé ce jour-là : l'argent produit n'est pas encore connu." };
    return { texte: p.total != null ? fmtEur(p.total) : (p.texteTotal || "relevé pas encore disponible"), titre: `${p.texteTotal}\n\n${EXPLICATION_PRODUCTION_JOUR}` };
  };
  const textePrevu = (r) => {
    if (!r) return { texte: "…", titre: "Chargement du phasage…" };
    return { texte: r.texte, titre: [r.detail, EXPLICATION_ARGENT_PREVU].filter(Boolean).join("\n\n") };
  };
  const pastilleArgent = (label, v, couleur) => v && (
    <span title={v.titre} style={{
      fontSize:10, fontWeight:700, color:couleur, background:couleur + "14", border:`1px solid ${couleur}44`,
      borderRadius:6, padding:"1px 6px", whiteSpace:"nowrap", cursor:"help",
    }}>{label} {v.texte}</span>
  );
  const renderArgentJour = (jour) => (
    <>
      {pastilleArgent("Prévu", textePrevu(argent.prevu?.parJour?.[jour]), "#8b5cf6")}
      {pastilleArgent("Réel", texteReelJour(jour), "#16a34a")}
      {argent.joursPasses.includes(jour) && pastilleArgent("Sous-traitance", sousTraitanceJourPlanningV1(argent.reel.sousTraitanceParJour?.[jour]), "#64748b")}
    </>
  );
  // Projet « production sous-traitée à part », tâche 4a : mêmes textes que la
  // case « Argent produit · semaine » de la Validation (total + ligne « dont »).
  const reelSemaine = reelSemainePlanningV1({ joursPasses: argent.joursPasses, reel: argent.reel });

  // ── Total d'heures par ouvrier sur la semaine, calculé depuis les tâches
  //    structurées (taches[].duree, distribuées sur taches[].ouvriers).
  //    Si une tâche n'a pas d'ouvriers spécifiés, elle s'applique à tous les
  //    ouvriers de la cellule.
  const heuresParOuvrier = useMemo(() => {
    const totals = {};
    chantiers.forEach(c => {
      JOURS.forEach(jour => {
        const cell = cells[`${c.id}_${jour}`];
        if (!cell?.taches) return;
        cell.taches.forEach(t => {
          const duree = parseFloat(t.duree) || 0;
          if (duree === 0) return;
          const ouvs = (t.ouvriers && t.ouvriers.length > 0) ? t.ouvriers : (cell.ouvriers || []);
          ouvs.forEach(o => { totals[o] = (totals[o] || 0) + duree; });
        });
      });
    });
    return totals;
  }, [chantiers, cells]);

  // ── Météo de la semaine (Open-Meteo, gratuit, sans clé).
  //    On ne fetch que si la semaine est dans la fenêtre de prévision
  //    (~14 jours dans le futur, depuis aujourd'hui).
  const [weatherByDay, setWeatherByDay] = useState({});
  useEffect(() => {
    const monday = getDateDuJour(0);
    const friday = getDateDuJour(4);
    const today  = new Date(); today.setHours(0,0,0,0);
    const maxForecast = new Date(today); maxForecast.setDate(today.getDate() + 14);
    if (friday < today || monday > maxForecast) { setWeatherByDay({}); return; }

    const city = localStorage.getItem("dash_weather_city") || "Paris";
    let cancelled = false;
    (async () => {
      try {
        const geo = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr&format=json`).then(r => r.json());
        const loc = geo?.results?.[0];
        if (!loc) return;
        const start = toIsoDate(monday), end = toIsoDate(friday);
        const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&daily=weather_code,temperature_2m_max,precipitation_sum&start_date=${start}&end_date=${end}&timezone=Europe%2FParis`).then(r => r.json());
        if (cancelled || !f?.daily) return;
        const map = {};
        (f.daily.time || []).forEach((iso, i) => {
          map[iso] = {
            code: f.daily.weather_code[i],
            tempMax: f.daily.temperature_2m_max[i],
            rain: f.daily.precipitation_sum[i],
          };
        });
        setWeatherByDay(map);
      } catch (e) { /* silencieux : météo est non bloquant */ }
    })();
    return () => { cancelled = true; };
  }, [year, week]);

  const getCell = (cId, jour) => {
    if (modal?.cId === cId && modal?.jour === jour && cellDraft) return cellDraft;
    return cells[`${cId}_${jour}`] || emptyCell();
  };

  // Heures planifiées ce jour-là par ouvrier, tous chantiers (exceptCid :
  // chantier à exclure, pour le cumul de la modale ; null = tous). Même
  // règle que heuresParOuvrier : une tâche sans ouvrier assigné compte pour
  // tous les ouvriers de la cellule.
  const heuresJourAutresChantiers = (jour, exceptCid) => {
    const totals = {};
    chantiers.forEach(c => {
      if (c.id === exceptCid) return;
      const cell = cells[`${c.id}_${jour}`];
      if (!cell?.taches) return;
      cell.taches.forEach(t => {
        const duree = parseFloat(t.duree) || 0;
        if (!duree) return;
        const ouvs = (t.ouvriers && t.ouvriers.length > 0) ? t.ouvriers : (cell.ouvriers || []);
        ouvs.forEach(o => { totals[o] = (totals[o] || 0) + duree; });
      });
    });
    return totals;
  };

  // Chips « ouvrier · Xh » d'un jour (ligne Charge de la grille + vue mobile).
  // Rouge : dépasse la capacité du jour ; vert : journée pleine pile.
  // La capacité dépend de la parité de la semaine (rythme 4j/5j) : un vendredi
  // de semaine impaire a une capacité de 0 h → toute heure posée passe en rouge.
  const renderChargeJour = (jour, compact = false) => {
    const totals = heuresJourAutresChantiers(jour, null);
    const noms = ouvriers.filter(o => totals[o] > 0);
    const cap = capaciteJour(jour, year, week);
    if (noms.length === 0) return <span style={{ fontSize:10, color:T.textMuted, opacity:.5 }}>—</span>;
    return noms.map(o => {
      const h = Math.round(totals[o] * 4) / 4;
      const col = h > cap ? "#ef4444" : h === cap ? "#22c55e" : T.textSub;
      return (
        <span key={o} title={`${o} : ${h}h planifiées ${jour.toLowerCase()} (capacité ${cap}h)`} style={{
          fontSize: compact ? 10.5 : 10, fontWeight:700, color:col,
          background: col === "#ef4444" ? "rgba(239,68,68,0.10)" : col === "#22c55e" ? "rgba(34,197,94,0.10)" : T.card,
          border:`1px solid ${col === T.textSub ? T.border : col + "44"}`,
          borderRadius:6, padding:"1px 6px", whiteSpace:"nowrap",
        }}>
          {o} · {h}h
        </span>
      );
    });
  };

  // ── « À replanifier » : aller à la case où la tâche était prévue ──────────
  // Autre semaine : on change de semaine, puis on attend que ses cases ET ses
  // commandes soient chargées avant d'ouvrir la case (sinon la case s'ouvrirait
  // avec les données de l'ancienne semaine, et les enregistrerait au mauvais
  // endroit en se refermant). Si l'utilisateur part ailleurs entre-temps, on
  // abandonne.
  const [cibleReplan, setCibleReplan] = useState(null); // { weekId, cId, jour, depuisWeekId, cellsAvant, commandesAvant }
  const voirTacheAReplanifier = (it) => {
    const m = /^(\d{4})-W(\d{1,2})$/.exec(it?.weekId || "");
    if (!m || !it.jour || !it.chantier_id) return;
    if (isMobile) setMobileDay(it.jour);
    if (it.weekId === weekId) { openModal(it.chantier_id, it.jour); return; }
    setCibleReplan({ weekId: it.weekId, cId: it.chantier_id, jour: it.jour, depuisWeekId: weekId, cellsAvant: cells, commandesAvant: commandes });
    setYear(+m[1]); setWeek(+m[2]);
  };
  useEffect(() => {
    if (!cibleReplan) return;
    if (weekId !== cibleReplan.weekId) {
      if (weekId !== cibleReplan.depuisWeekId) setCibleReplan(null); // parti ailleurs
      return;
    }
    if (cells === cibleReplan.cellsAvant || commandes === cibleReplan.commandesAvant) return; // pas encore chargée
    setCibleReplan(null);
    openModal(cibleReplan.cId, cibleReplan.jour);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekId, cells, commandes, cibleReplan]);

  const openModal = (cId, jour, { lierUid = null } = {}) => {
    // Chantier passé en sous-traitance (ligne historique) : une case vide ne
    // s'ouvre plus — aucune nouvelle affectation de nos ouvriers.
    if (estHistorique(cId) && !celluleRemplie(cells[`${cId}_${jour}`])) return;
    setModal({ cId, jour, lierUid });
    const existing = cells[`${cId}_${jour}`] || emptyCell();
    const taches = parseTachesFromPlanifie(existing.planifie, existing.taches)
      .map(t => t.allocation_uid ? t : { ...t, allocation_uid: creerAllocationUid() });
    setCellDraft({ ...existing, taches });
    setCmdDraft(commandes[cId] || "");
    setNoteDraft(notesData[cId] || "");
  };

  // Liste de tâches affichables pour une cellule. Si `taches` est vide mais
  // que `planifie` contient du texte (ancien format), on découpe ligne à ligne
  // pour pouvoir quand même proposer un bouton "déplacer".
  const getDisplayTaches = (cell) => {
    if (cell.taches?.length > 0) return cell.taches;
    if (cell.planifie?.trim()) {
      return cell.planifie.split("\n").filter(l => l.trim()).map((text, i) => ({
        id: `legacy-${i}`, text, ouvriers: [],
      }));
    }
    return [];
  };

  // Déplace une tâche (taskIdx) ou toutes les tâches du jour (taskIdx = null)
  // vers un autre jour, de la même semaine ou d'une autre (toYear/toWeek).
  // Même semaine : les deux cellules sont dans le state local. Autre semaine :
  // la cellule cible n'est pas chargée, on la RELIT depuis Supabase avant de
  // fusionner (jamais d'écrasement aveugle) ; en cas d'erreur de lecture on
  // annule le déplacement plutôt que de risquer d'écraser la cible.
  const moveTache = async (cId, fromJour, taskIdx, toYear, toWeek, toJour) => {
    setMoveMenu(null);
    const sameWeek = toYear === year && toWeek === week;
    if (sameWeek && fromJour === toJour) return;
    const moveAll = taskIdx == null;
    const fromKey = `${cId}_${fromJour}`;
    const fromCell = cells[fromKey] || emptyCell();
    // On reconstruit toujours des tâches avec id stable (pour les legacy).
    const withIds = (taches) => taches.map(t => {
      const base = String(t.id).startsWith("legacy-") ? { ...t, id: Math.random().toString(36).slice(2) } : t;
      return base.allocation_uid ? base : { ...base, allocation_uid: creerAllocationUid() };
    });
    const fromTaches = withIds(getDisplayTaches(fromCell));
    if (fromTaches.length === 0) return;
    if (!moveAll && (taskIdx < 0 || taskIdx >= fromTaches.length)) return;
    const movedTaches = moveAll ? fromTaches : [fromTaches[taskIdx]];
    // Verrou baseline : si l'une des tâches déplacées est verrouillée (ou si
    // la vérification échoue), on annule TOUT le déplacement.
    try {
      const verrous = await Promise.all(
        movedTaches.map(t => t?.allocation_uid ? estAllocationVerrouilleeV1(t.allocation_uid) : false)
      );
      if (verrous.some(Boolean)) {
        window.alert(moveAll
          ? "Au moins une allocation de ce jour est verrouillée. Déverrouille-la dans la cellule avant de déplacer le jour."
          : "Cette allocation est verrouillée. Déverrouille-la dans la cellule avant de la déplacer.");
        return;
      }
    } catch (e) {
      console.warn("Vérification verrou allocation :", e?.message || e);
      window.alert("Impossible de vérifier le verrou de cette allocation. Le déplacement est annulé par sécurité.");
      return;
    }
    const newFromTaches = moveAll ? [] : fromTaches.filter((_, i) => i !== taskIdx);
    const newFromCell = {
      ...fromCell,
      taches: newFromTaches,
      planifie: newFromTaches.map(t => t.text).join("\n"),
      // Tout le jour déménage : ses ouvriers/véhicules suivent.
      ...(moveAll ? { ouvriers: [], vehicules: [] } : {}),
    };

    const toWeekId = getWeekId(toYear, toWeek);
    let toCell;
    if (sameWeek) {
      toCell = cells[`${cId}_${toJour}`] || emptyCell();
    } else {
      const { data, error } = await supabase.from("planning_cells")
        .select("planifie, reel, ouvriers, vehicules, taches")
        .eq("week_id", toWeekId).eq("chantier_id", cId).eq("jour", toJour)
        .maybeSingle();
      if (error) { console.error("moveTache:", error.message); return; }
      toCell = data
        ? { planifie: data.planifie || "", reel: data.reel || "", ouvriers: data.ouvriers || [], vehicules: data.vehicules || [], taches: data.taches || [] }
        : emptyCell();
    }
    const newToTaches = [...withIds(getDisplayTaches(toCell)), ...movedTaches];
    const newToCell = {
      ...toCell,
      taches: newToTaches,
      planifie: newToTaches.map(t => t.text).join("\n"),
    };
    if (moveAll) {
      newToCell.ouvriers = [...new Set([...(toCell.ouvriers || []), ...(fromCell.ouvriers || [])])];
      const idsVus = new Set((toCell.vehicules || []).map(v => v.id));
      newToCell.vehicules = [...(toCell.vehicules || []), ...(fromCell.vehicules || []).filter(v => !idsVus.has(v.id))];
    }

    setCells(prev => sameWeek
      ? { ...prev, [fromKey]: newFromCell, [`${cId}_${toJour}`]: newToCell }
      : { ...prev, [fromKey]: newFromCell });
    await Promise.all([
      supabase.from("planning_cells").upsert(
        { week_id: weekId, chantier_id: cId, jour: fromJour, ...newFromCell },
        { onConflict: "week_id,chantier_id,jour" }
      ),
      supabase.from("planning_cells").upsert(
        { week_id: toWeekId, chantier_id: cId, jour: toJour, ...newToCell },
        { onConflict: "week_id,chantier_id,jour" }
      ),
    ]);
    // Tâches liées au phasage : recalcule date_prevue = premier jour planifié
    // (les cellules viennent d'être sauvegardées, la DB est à jour).
    movedTaches.forEach(t => { if (t?.tache_id) syncDatePrevueTache(cId, t.tache_id); });
  };

  const closeModal = async () => {
    if (!modal || !cellDraft) { setModal(null); return; }
    const { cId, jour } = modal;
    setSaving(true);
    const taches = (cellDraft.taches || []).filter(t => t.text.trim())
      .map(t => t.allocation_uid ? t : { ...t, allocation_uid: creerAllocationUid() });
    const planifie = taches.map(t => t.text).join("\n");
    const finalDraft = { ...cellDraft, taches, planifie };
    setCells(prev => ({ ...prev, [`${cId}_${jour}`]: finalDraft }));
    setCommandes(prev => ({ ...prev, [cId]: cmdDraft }));
    setNotesData(prev => ({ ...prev, [cId]: noteDraft }));
    await Promise.all([
      supabase.from("planning_cells").upsert({ week_id: weekId, chantier_id: cId, jour, ...finalDraft }, { onConflict: "week_id,chantier_id,jour" }),
      supabase.from("planning_commandes").upsert({ week_id: weekId, chantier_id: cId, contenu: cmdDraft }, { onConflict: "week_id,chantier_id" }),
      supabase.from("planning_notes").upsert({ chantier_id: cId, contenu: noteDraft }, { onConflict: "chantier_id" }),
    ]);
    setSaving(false); setModal(null); setCellDraft(null);
  };

  // ── Google Calendar : lien direct par cellule ──
  const makeGCalUrl = (chantier, jour, dayIndex, cell) => {
    const jan4 = new Date(year, 0, 4);
    const mon = new Date(jan4);
    mon.setDate(jan4.getDate() - (((jan4.getDay() || 7) - 1)) + (week - 1) * 7);
    const d = new Date(mon); d.setDate(mon.getDate() + dayIndex);
    const dateStr = dateGoogle(d);
    const endHour = dayIndex <= 2 ? '173000' : '163000';
    const taches = (cell.taches || []).filter(t => t.text?.trim());
    const lignes = taches.length
      ? taches.map(t => `• ${t.text}${t.duree ? ` (${t.duree}h)` : ''}${t.ouvriers?.length ? ` → ${t.ouvriers.join(', ')}` : ' → tous'}`)
      : (cell.planifie || '').split('\n').filter(l => l.trim()).map(l => `• ${l}`);
    const ouv = (cell.ouvriers || []).map(n => n.toUpperCase()).join(' ');
    const title = ouv ? `${chantier.nom} / ${ouv}` : chantier.nom;
    const descLines = [...lignes];
    if (cell.reel) descLines.push('', 'Réalisé :', cell.reel);
    descLines.push('', 'Compte rendu : https://app.groupe-profero.com/rapport#rapport');
    // Lien fabriqué par le module unique agendaGoogle.mjs (aussi utilisé par
    // les étapes « visite » du cycle de vie du chantier).
    return lienGoogleAgenda({
      titre: title, debut: `${dateStr}T073000`, fin: `${dateStr}T${endHour}`,
      details: descLines.join('\n'),
      invites: (cell.ouvriers || []).map(n => ouvrierEmails?.[n]).filter(Boolean),
    });
  };

  const handlePrint = () => setExportOpen(true);

  // ── Résumé de la semaine (bandeau) : mêmes calculs qu'avant, dans accueilPlanning.mjs.
  const capSemaine = JOURS.reduce((s, j) => s + capaciteJour(j, year, week), 0);
  const resumeSemaine = resumeSemainePlanning({
    heuresParOuvrier, capSemaine,
    nbChantiersActifs: chantiers.filter(c => JOURS.some(j => { const cell = getCell(c.id, j); return cell.planifie || cell.ouvriers?.length > 0; })).length,
  });

  const modalChantier = modal ? chantiers.find(c => c.id === modal.cId) : null;

  return (
    // Mobile (12/12/2026) : toute la page défile d'un bloc. Avant, le bandeau
    // restait figé en haut et la liste des chantiers défilait dessous, dans
    // l'espace restant (à peine un tiers de l'écran).
    <div data-planning-page style={{ flex:1, display:"flex", flexDirection:"column", minHeight:0, minWidth:0,
      ...(isMobile ? { overflowY:"auto", WebkitOverflowScrolling:"touch" } : null) }}>
      <style>{`
        .cell-with-agenda:hover .cell-agenda-btn { opacity: .85 !important; pointer-events: auto !important; }
        .cell-with-agenda .cell-agenda-btn:hover { opacity: 1 !important; }
        .cell-with-agenda:hover .tache-move-btn { opacity: .6 !important; pointer-events: auto !important; }
        .tache-move-btn:hover { opacity: 1 !important; }
      `}</style>

      {exportOpen && <PlanningExportModal key={weekId} weekId={weekId} week={week} year={year}
        chantiers={chantiers} cells={cells} ouvriers={ouvriers} T={T}
        dates={JOURS.map((_, i) => getDateDuJour(i))} getDisplayTaches={getDisplayTaches}
        onClose={() => setExportOpen(false)} />}

      {/* ── Menu "déplacer vers …" (popup ancré sur le bouton) ── */}
      {moveMenu && (() => {
        const memeSemaine = moveMenu.tYear === year && moveMenu.tWeek === week;
        const nbTaches = getDisplayTaches(cells[`${moveMenu.cId}_${moveMenu.jour}`] || emptyCell()).length;
        const menuPrevWeek = () => setMoveMenu(m => m.tWeek === 1
          ? { ...m, tYear: m.tYear - 1, tWeek: semainesDansAnnee(m.tYear - 1) }
          : { ...m, tWeek: m.tWeek - 1 });
        const menuNextWeek = () => setMoveMenu(m => m.tWeek >= semainesDansAnnee(m.tYear)
          ? { ...m, tYear: m.tYear + 1, tWeek: 1 }
          : { ...m, tWeek: m.tWeek + 1 });
        const chipBtn = (active) => ({
          flex:"1 1 auto",
          background: active ? acc.bg10 : "transparent",
          border:`1px solid ${active ? acc.accent : T.border}`,
          borderRadius:RADIUS.sm, padding:"5px 8px",
          fontSize:10.5, fontWeight:700, letterSpacing:.4,
          cursor:"pointer", color: active ? (acc.accentDark || acc.accent) : T.textSub,
          fontFamily:"inherit", transition:"all .1s",
        });
        return (
        <>
          <div onClick={() => setMoveMenu(null)}
            style={{ position:"fixed", inset:0, zIndex:100, background:"transparent" }}/>
          <div onClick={(e) => e.stopPropagation()}
            style={{
              position:"fixed",
              top: Math.min(moveMenu.y + 4, window.innerHeight - 190),
              left: Math.max(8, Math.min(moveMenu.x - 240, window.innerWidth - 250)),
              zIndex:101, background:T.modal, border:`1px solid ${T.border}`,
              borderRadius:RADIUS.md, padding:6, boxShadow:SHADOW.lg,
              display:"flex", flexDirection:"column", gap:5, minWidth:230,
            }}>
            <div style={{
              fontSize:10, fontWeight:700, letterSpacing:1.2, textTransform:"uppercase",
              color:T.textMuted, padding:"2px 4px 0",
            }}>
              Déplacer vers
            </div>

            {/* Portée : la tâche cliquée ou toutes les tâches du jour */}
            {nbTaches > 1 && (
              <div style={{ display:"flex", gap:4 }}>
                <button onClick={() => setMoveMenu(m => ({ ...m, all:false }))} style={chipBtn(!moveMenu.all)}>
                  Cette tâche
                </button>
                <button onClick={() => setMoveMenu(m => ({ ...m, all:true }))} style={chipBtn(moveMenu.all)}>
                  Tout le jour ({nbTaches})
                </button>
              </div>
            )}

            {/* Semaine cible */}
            <div style={{ display:"flex", alignItems:"center", gap:4 }}>
              <button title="Semaine précédente" onClick={menuPrevWeek} style={{
                width:26, height:26, borderRadius:RADIUS.sm, background:"transparent",
                border:`1px solid ${T.border}`, color:T.textSub, cursor:"pointer",
                display:"inline-flex", alignItems:"center", justifyContent:"center", flexShrink:0,
              }}>
                <Icon as={ChevronLeft} size={13}/>
              </button>
              <div style={{
                flex:1, textAlign:"center", fontSize:11, fontWeight:800, letterSpacing:.4,
                color: memeSemaine ? T.textSub : (acc.accentDark || acc.accent),
              }}>
                {memeSemaine ? `Cette semaine · S${week}` : `Semaine ${moveMenu.tWeek} · ${moveMenu.tYear}`}
              </div>
              <button title="Semaine suivante" onClick={menuNextWeek} style={{
                width:26, height:26, borderRadius:RADIUS.sm, background:"transparent",
                border:`1px solid ${T.border}`, color:T.textSub, cursor:"pointer",
                display:"inline-flex", alignItems:"center", justifyContent:"center", flexShrink:0,
              }}>
                <Icon as={ChevronRight} size={13}/>
              </button>
            </div>

            {/* Jours de la semaine cible */}
            <div style={{ display:"flex", flexWrap:"wrap", gap:4 }}>
              {JOURS.map((targetJour, di) => {
                if (memeSemaine && targetJour === moveMenu.jour) return null;
                const d = getDateJourSemaine(moveMenu.tYear, moveMenu.tWeek, di);
                const off = estJourNonTravaille(targetJour, moveMenu.tYear, moveMenu.tWeek);
                return (
                  <button key={targetJour}
                    onClick={() => moveTache(moveMenu.cId, moveMenu.jour, moveMenu.all ? null : moveMenu.taskIdx, moveMenu.tYear, moveMenu.tWeek, targetJour)}
                    title={off ? `${targetJour} ${d.getDate()} ${MOIS_COURTS[d.getMonth()]} — jour non travaillé (rythme 4j)` : `${targetJour} ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}`}
                    style={{
                      flex:"1 1 auto",
                      background:"transparent", border:`1px solid ${T.border}`,
                      borderRadius:RADIUS.sm, padding:"5px 8px",
                      fontSize:11, fontWeight:700, letterSpacing:.4, textTransform:"uppercase",
                      cursor:"pointer", color:T.textSub, fontFamily:"inherit", transition:"all .1s",
                      display:"flex", flexDirection:"column", alignItems:"center", gap:1,
                      opacity: off ? .45 : 1,
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.background = acc.accent;
                      e.currentTarget.style.color = acc.onAccent;
                      e.currentTarget.style.borderColor = acc.accent;
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.background = "transparent";
                      e.currentTarget.style.color = T.textSub;
                      e.currentTarget.style.borderColor = T.border;
                    }}>
                    <span>{targetJour.slice(0,3)}</span>
                    <span style={{ fontSize:9.5, fontWeight:600, opacity:.75, textTransform:"none" }}>
                      {d.getDate()} {MOIS_COURTS[d.getMonth()]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
        );
      })()}

      {baselineOpen && <PlanningBaselinePanel chantiers={chantiers} T={T} acc={acc} onClose={()=>setBaselineOpen(false)}/>}
      {simulationOpen && <PlanningEngineSimulationPanel T={T} acc={acc} onClose={()=>setSimulationOpen(false)}/>}

      {modal && cellDraft && <CellModal
        chantier={modalChantier}
        jour={modal.jour}
        draft={cellDraft} setDraft={setCellDraft}
        commande={{ value: cmdDraft, set: setCmdDraft }}
        note={{ value: noteDraft, set: setNoteDraft }}
        ouvriers={ouvriers} vehicules={vehicules} saving={saving} onClose={closeModal}
        T={T} weekId={weekId} year={year} week={week}
        autresHeuresJour={heuresJourAutresChantiers(modal.jour, modal.cId)}
        argentAutresChantiersJour={argent.prevuJourSans(modal.jour, modal.cId)}
        argentAutresCasesSemaine={argent.prevuSemaineSans(modal.jour, modal.cId)}
        lierLigneUid={modal.lierUid || null}
      />}

      {/* ── BANDEAU (demande de François du 05/12/2026) : même présentation
          que Banque / Rapprochement / Bilan / Validation. Semaine, navigation,
          actions, rythme, lignes liées et chiffres de la semaine. ── */}
      {(() => {
        const btnHero = {
          height: 38, minWidth: 38, borderRadius: 11, border: "1px solid rgba(255,255,255,0.18)",
          background: "rgba(255,255,255,0.08)", color: "#fff", cursor: "pointer", fontFamily: "inherit",
          display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
          fontSize: 12.5, fontWeight: 700, padding: "0 10px", whiteSpace: "nowrap",
        };
        const lundi = getDateDuJour(0), dernier = getDateDuJour(JOURS.length - 1);
        const periode = `du ${lundi.getDate()} ${MOIS_COURTS[lundi.getMonth()]} au ${dernier.getDate()} ${MOIS_COURTS[dernier.getMonth()]} ${year}`;
        const prevuSemaine = textePrevu(argent.prevu?.semaine);
        // Case commune des bandeaux (src/mobileUI.jsx, tâche 14 : contraste relevé).
        const tuile = (cle, icone, couleur, libelle, valeur, sous, titre) => (
          <HeroTuile key={cle} data-planning-tuile={cle} title={titre} icone={icone} couleurIcone={couleur} libelle={libelle}
            valeur={valeur} valeurStyle={{ fontSize: isMobile ? 18 : 20, lineHeight: 1.1, whiteSpace: "nowrap" }}
            sous={sous || null} style={{ gap: 4 }}/>
        );
        const navigation = (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button title="Semaine précédente" aria-label="Semaine précédente" onClick={prevWeek} style={btnHero}><Icon as={ChevronLeft} size={17}/></button>
            <button title="Cette semaine" onClick={goNow} style={btnHero}><Icon as={CalendarCheck} size={14}/>{!isMobile && "Aujourd'hui"}</button>
            <button title="Semaine suivante" aria-label="Semaine suivante" onClick={nextWeek} style={btnHero}><Icon as={ChevronRight} size={17}/></button>
          </div>
        );
        const actions = (
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <button title="Simuler le planning global" onClick={() => setSimulationOpen(true)} style={btnHero}><Icon as={CalendarCheck} size={14}/> Simulation</button>
            <button title="Planning de référence" onClick={() => setBaselineOpen(true)} style={btnHero}><Icon as={Snowflake} size={14}/> Référence</button>
            <button title="Imprimer / Exporter" onClick={handlePrint} style={btnHero}><Icon as={Printer} size={15}/>{!isMobile && "Imprimer"}</button>
          </div>
        );
        return (
          <div data-planning-bandeau style={{ padding: isMobile ? "12px 12px 0" : "16px 28px 0" }}>
            <MobileHero accent={acc.accent} eyebrow={<span style={{ textTransform: "none" }}>Planning semaine · {periode}</span>}
              title={`Semaine ${week}`}
              right={isMobile ? null : <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>{navigation}{actions}</div>}>
              {isMobile && <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>{navigation}{actions}</div>}
              <div style={{ marginTop: 12, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                {libelleRythme(year, week) && (
                  <span title={detailRythme(year, week)} style={{
                    fontSize: 12.5, fontWeight: 700, color: "#fff", background: HERO.caseFond,
                    border: `1px solid ${acc.accent}88`, borderRadius: 999, padding: "5px 11px", whiteSpace: "nowrap",
                  }}>{libelleRythme(year, week)}</span>
                )}
                <button onClick={() => setLignesALierOuvert(o => !o)} aria-pressed={lignesALierOuvert}
                  title={[tauxLiaison.explication, tauxLiaison.detail, tauxLiaison.aLier > 0 ? "Cliquer pour voir les lignes à lier." : null].filter(Boolean).join("\n")}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer",
                    color: tauxLiaison.aLier > 0 ? HERO.tons.orange : HERO.sous,
                    background: HERO.caseFond,
                    border: `1px solid ${tauxLiaison.aLier > 0 ? "rgba(251,191,36,0.55)" : "rgba(255,255,255,0.18)"}`,
                    borderRadius: 999, padding: "5px 11px", whiteSpace: "nowrap",
                  }}>
                  <Icon as={Link2} size={12}/>
                  {tauxLiaison.libelle}
                </button>
              </div>
              <div data-planning-chiffres style={{ marginTop: 12, display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
                {tuile("chantiers", CalendarCheck, acc.accent, "Chantiers actifs", resumeSemaine.nbChantiersActifs, "au moins une case planifiée")}
                {tuile("heures", Clock, "#8ab0ff", "Heures équipe", `${resumeSemaine.totalH}h`, `${resumeSemaine.nbOuvriers} ouvrier${resumeSemaine.nbOuvriers > 1 ? "s" : ""} planifié${resumeSemaine.nbOuvriers > 1 ? "s" : ""}`)}
                {tuile("charge", resumeSemaine.surcharge > 0 ? TriangleAlert : Check, resumeSemaine.surcharge > 0 ? "#f87171" : "#4ade80",
                  resumeSemaine.surcharge > 0 ? "En surcharge" : "Charge OK", resumeSemaine.surcharge > 0 ? resumeSemaine.surcharge : "✓",
                  resumeSemaine.surcharge > 0 ? `ouvrier${resumeSemaine.surcharge > 1 ? "s" : ""} au-delà de ${capSemaine}h` : `personne au-delà de ${capSemaine}h`)}
                {tuile("prevu", Euro, "#c4b5fd", "Argent prévu · semaine", prevuSemaine.texte, "tâches planifiées × prix au devis", prevuSemaine.titre)}
                {tuile("reel", Euro, "#4ade80", "Argent produit · semaine", reelSemaine ? reelSemaine.texte : "—",
                  reelSemaine ? (reelSemaine.dont ? ["comptes rendus validés", reelSemaine.dont] : "comptes rendus validés") : "aucun jour passé dans la semaine", reelSemaine?.titre)}
              </div>
            </MobileHero>
          </div>
        );
      })()}

      {/* Tâches déclarées « Pas commencé » / « Bloqué », restées sans suite */}
      <BandeauAReplanifier weekId={weekId} chantiersVisibles={chantiers} T={T} onVoir={voirTacheAReplanifier} rafraichir={`${weekId}-${modal ? 1 : 0}`} marge={isMobile ? "10px 12px 0" : "10px 28px 0"}/>

      {/* CR-6C : lignes de la semaine à lier au phasage */}
      {lignesALierOuvert && (
        <PanneauLignesALier cells={cells} setCells={setCells} chantiers={chantiersAll} weekId={weekId} T={T}
          marge={isMobile ? "10px 12px 0" : "10px 28px 0"}
          dateISO={dateISODuJour}
          onChoisir={(it) => { if (isMobile) setMobileDay(it.jour); openModal(it.chantier_id, it.jour, { lierUid: it.allocation_uid }); }}
          onFermer={() => setLignesALierOuvert(false)}/>
      )}

      {/* === VUE MOBILE === */}
      {isMobile && (
        <div style={{ flex:"0 0 auto", padding:"12px 12px 96px" }}>
          {/* Sélecteur de jour en chips */}
          <div className="tabs-scroll" style={{ display:"flex", gap:6, marginBottom:14, paddingBottom:4 }}>
            {JOURS.map((j, di) => {
              const d = getDateDuJour(di);
              const sel = j === mobileDay;
              const today = getTodayJour() === j;
              const off = estJourNonTravaille(j, year, week); // vendredi des semaines impaires (rythme 4j)
              const w = weatherByDay[toIsoDate(d)];
              const wi = w ? weatherInfo(w.code) : null;
              return (
                <button key={j} onClick={() => setMobileDay(j)} style={{
                  flex:"0 0 auto", padding:"8px 11px", borderRadius:14, cursor:"pointer",
                  fontFamily:"inherit", transition:"all .15s",
                  display:"flex", flexDirection:"column", alignItems:"center", gap:3, minWidth:60,
                  background: sel ? `linear-gradient(135deg, ${acc.accent}, ${acc.accent}cc)` : T.surface,
                  color:      sel ? acc.onAccent : T.textSub,
                  border:    `1.5px solid ${sel ? "transparent" : T.border}`,
                  boxShadow:  sel ? `0 5px 14px ${acc.accent}55` : CARD_SHADOW,
                  fontWeight: sel ? 800 : 600,
                  opacity: off && !sel ? 0.45 : 1,
                }}>
                  <span style={{ fontSize: FONT.xs.size, letterSpacing:.8, textTransform:"uppercase" }}>{j.slice(0,3)}</span>
                  <span style={{ fontSize: 16, fontWeight: 800 }}>{d.getDate()}</span>
                  {wi ? (
                    <Icon as={wi.icon} size={11} color={sel ? acc.onAccent : wi.color}/>
                  ) : today && !sel ? (
                    <span style={{ width:4, height:4, borderRadius:"50%", background:acc.accent }}/>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Charge du jour sélectionné par ouvrier (tous chantiers) */}
          {Object.keys(heuresJourAutresChantiers(mobileDay, null)).length > 0 && (
            <div style={{ display:"flex", flexWrap:"wrap", gap:4, alignItems:"center", marginBottom:12 }}>
              <span style={{ fontSize:10, fontWeight:700, letterSpacing:1, textTransform:"uppercase", color:T.textMuted, marginRight:2 }}>
                ⏱ Charge
              </span>
              {renderChargeJour(mobileDay, true)}
            </div>
          )}

          {/* Argent prévu / réel du jour sélectionné et de la semaine */}
          <div style={{ display:"flex", flexWrap:"wrap", gap:4, alignItems:"center", marginBottom:12 }}>
            <span style={{ fontSize:10, fontWeight:700, letterSpacing:1, textTransform:"uppercase", color:T.textMuted, marginRight:2 }}>
              € {mobileDay}
            </span>
            {renderArgentJour(mobileDay)}
            <span style={{ fontSize:10, fontWeight:700, letterSpacing:1, textTransform:"uppercase", color:T.textMuted, margin:"0 2px 0 8px" }}>
              Semaine
            </span>
            {pastilleArgent("Prévu", textePrevu(argent.prevu?.semaine), "#8b5cf6")}
            {pastilleArgent("Réel", reelSemaine, "#16a34a")}
          </div>

          {/* Chantiers actifs du jour en cartes ; les vides regroupés dans « À planifier » */}
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            {(() => {
              const isFilled = (cc) => { const cl = getCell(cc.id, mobileDay); return cl.planifie || cl.reel || cl.ouvriers?.length > 0 || cl.vehicules?.length > 0; };
              const actifs = chantiers.filter(isFilled);
              // Ligne historique (chantier passé en sous-traitance) : jamais dans « À planifier ».
              const vides  = chantiers.filter(cc => !isFilled(cc) && !estHistorique(cc.id));
              const barresJour = barresDuJour(barresSemaine, dateISODuJour(mobileDay));
              const renderCard = (c) => {
              const cell = getCell(c.id, mobileDay);
              const filled = cell.planifie || cell.reel || cell.ouvriers?.length > 0 || cell.vehicules?.length > 0;
              const di = JOURS.indexOf(mobileDay);
              const onChip = contrastText(c.couleur);
              const taches = filled ? getDisplayTaches(cell) : [];
              return (
                <div key={c.id} onClick={() => openModal(c.id, mobileDay)}
                  style={{
                    background: filled ? `linear-gradient(160deg, ${c.couleur}10, ${T.surface} 55%)` : T.surface,
                    border: `1px solid ${filled ? c.couleur + "44" : T.border}`,
                    borderLeft: `5px solid ${c.couleur}`,
                    borderRadius: 14,
                    boxShadow: CARD_SHADOW,
                    padding: "11px 13px", cursor: "pointer",
                    display: "flex", flexDirection: "column", gap: 6,
                  }}>
                  {/* En-tête : nom + nb tâches + indicateurs + calendrier (icône) */}
                  <div style={{ display:"flex", alignItems:"center", gap:7 }}>
                    <div style={{
                      fontWeight:800, fontSize:14, letterSpacing:.3, textTransform:"uppercase",
                      color:T.text, flex:1, minWidth:0,
                      overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                    }}>
                      {c.nom}
                    </div>
                    {estHistorique(c.id) && (
                      <span title={EXPLICATION_HISTORIQUE} style={{ fontSize:10.5, fontWeight:800, color:T.textMuted, flexShrink:0 }}>
                        sous-traité · historique
                      </span>
                    )}
                    {filled && taches.length > 0 && (
                      <span style={{ fontSize:10.5, fontWeight:800, color:T.textMuted, flexShrink:0 }}>
                        {taches.length} tâche{taches.length > 1 ? "s" : ""}
                      </span>
                    )}
                    {(() => {
                      const n = taches.filter(t => etatLiaisonLigne(t) === "a_lier").length;
                      return n > 0 ? (
                        <span title="Lignes pas liées à une tâche du phasage" style={{ fontSize:10.5, fontWeight:800, color:"#b27416", flexShrink:0 }}>
                          {n} à lier
                        </span>
                      ) : null;
                    })()}
                    {commandes[c.id]?.trim() && <Icon as={Package} size={13} color="#f5a623"/>}
                    {notesData[c.id]?.trim() && <Icon as={StickyNote} size={13} color="#8070d0"/>}
                    {filled && (
                      <a href={makeGCalUrl(c, mobileDay, di, cell)} target="_blank" rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()} title="Ajouter à Google Agenda"
                        style={{ display:"inline-flex", color:T.textSub, lineHeight:0, flexShrink:0 }}>
                        <Icon as={Calendar} size={14}/>
                      </a>
                    )}
                  </div>
                  {!filled ? (
                    <div style={{ color:T.textMuted, fontSize:13, fontStyle:"italic", display:"flex", alignItems:"center", gap:6 }}>
                      <Icon as={Plus} size={14}/>
                      Toucher pour planifier
                    </div>
                  ) : (
                    <>
                      {/* Aperçu des tâches : 2 lignes max (détail complet dans la modale au tap) */}
                      {taches.length > 0 && (
                        <div style={{
                          fontSize:12.5, lineHeight:1.45, color:T.textSub,
                          overflow:"hidden", display:"-webkit-box",
                          WebkitLineClamp:2, WebkitBoxOrient:"vertical",
                        }}>
                          {taches.map(t => t.text).join("  ·  ")}
                        </div>
                      )}
                      {(cell.ouvriers?.length > 0 || cell.vehicules?.length > 0) && (
                        <div style={{ display:"flex", flexWrap:"wrap", gap:4 }}>
                          {cell.ouvriers?.map(o => (
                            <span key={o} style={{
                              background: c.couleur, color: onChip,
                              borderRadius: RADIUS.sm + 2,
                              padding: "2px 9px", fontSize: 11, fontWeight: 700,
                            }}>{o}</span>
                          ))}
                          {cell.vehicules?.map(vh => (
                            <span key={vh.id} style={{
                              display:"inline-flex", alignItems:"center", gap:4,
                              background: "transparent", color: T.textSub,
                              border:`1px solid ${T.border}`, borderRadius: RADIUS.sm + 2,
                              padding: "2px 9px", fontSize: 11, fontWeight: 700,
                            }}>🚐 {vh.nom}</span>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
              };
              const renderBarreMobile = (b) => (
                <div key={`st-${b.chantierId}`} data-planning-barre-sous-traitant title={titreBarre(b)} style={{
                  background: `repeating-linear-gradient(135deg, ${(b.couleur || "#888888")}14 0 8px, transparent 8px 16px)`,
                  border: `1px dashed ${(b.couleur || "#888888")}88`, borderLeft: `5px solid ${b.couleur || "#888888"}`,
                  borderRadius: 14, padding: "10px 13px", display:"flex", flexDirection:"column", gap:3, cursor:"default",
                }}>
                  <div style={{ fontWeight:800, fontSize:13, color:T.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{b.libelle}</div>
                  <div style={{ fontSize:11.5, color:T.textMuted }}>Lecture seule · intervention du {fmtJourCourt(b.debut)} au {fmtJourCourt(b.fin)}</div>
                </div>
              );
              if (chantiers.length === 0 && barresJour.length === 0) return (
                <>
                  <div style={{ textAlign:"center", padding:"40px 20px", color:T.textMuted, fontSize:14 }}>
                    Aucun chantier configuré.
                  </div>
                  {renderSansDates("0")}
                </>
              );
              return (
                <>
                  {actifs.length === 0 && barresJour.length === 0 && (
                    <div style={{ textAlign:"center", padding:"6px 12px 2px", color:T.textMuted, fontSize:13, lineHeight:1.5 }}>
                      Rien de planifié ce jour. Déplie « À planifier » pour assigner un chantier.
                    </div>
                  )}
                  {actifs.map(renderCard)}
                  {barresJour.map(renderBarreMobile)}
                  {renderSansDates("0")}
                  {vides.length > 0 && (
                    <MobileSection T={T} accent="#94a3b8" icon={Plus} title="À planifier" summary={vides.length} defaultOpen={actifs.length === 0}>
                      <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                        {vides.map(c => (
                          <button key={c.id} onClick={() => openModal(c.id, mobileDay)} style={{
                            display:"flex", alignItems:"center", gap:10, width:"100%", textAlign:"left",
                            background:T.surface, border:`1px solid ${T.border}`, borderLeft:`4px solid ${c.couleur}`,
                            borderRadius:12, padding:"10px 12px", cursor:"pointer", fontFamily:"inherit",
                          }}>
                            <span style={{ flex:1, minWidth:0, fontWeight:700, fontSize:14, color:T.text, textTransform:"uppercase", letterSpacing:.3, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{c.nom}</span>
                            <span style={{ display:"inline-flex", alignItems:"center", gap:4, color:acc.accent, fontSize:12, fontWeight:700, flexShrink:0 }}>
                              <Icon as={Plus} size={14}/> Planifier
                            </span>
                          </button>
                        ))}
                      </div>
                    </MobileSection>
                  )}
                </>
              );
            })()}

            {/* Récap heures par ouvrier sur la semaine — repliable */}
            {Object.keys(heuresParOuvrier).length > 0 && (
              <MobileSection T={T} accent="#5b8af5" icon={Clock} title={`Heures · semaine ${week}`} summary={resumeHeuresOuvriers(heuresParOuvrier)}>
                <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                  {ouvriers.filter(o => heuresParOuvrier[o]).map(o => {
                    const h = heuresParOuvrier[o];
                    const col = h > 40 ? "#ef4444" : h >= 35 ? "#22c55e" : T.textSub;
                    const bg  = h > 40 ? "rgba(239,68,68,0.10)"
                              : h >= 35 ? "rgba(34,197,94,0.10)"
                              : T.card;
                    return (
                      <div key={o} style={{
                        display:"inline-flex", alignItems:"baseline", gap:5,
                        padding:"5px 10px", background:bg,
                        border:`1px solid ${col === T.textSub ? T.border : col + "44"}`,
                        borderRadius: RADIUS.md,
                      }}>
                        <span style={{ fontSize:11, fontWeight:700, color:T.textSub }}>{o}</span>
                        <span style={{ fontSize:13, fontWeight:800, color:col }}>{h}h</span>
                      </div>
                    );
                  })}
                </div>
              </MobileSection>
            )}
          </div>
        </div>
      )}

      {/* === VUE DESKTOP === */}
      {!isMobile && (
        <div style={{ flex:1, overflowY:"auto", padding:"20px 28px" }}>
          <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch", background:T.surface, border:`1px solid ${T.border}`, borderRadius:16, boxShadow:CARD_SHADOW, padding:18 }}>
            {/* En-tête colonnes : jours + dates + météo */}
            <div style={{
              display:"grid", gridTemplateColumns:`160px repeat(${JOURS.length},minmax(140px,1fr))`,
              gap:5, marginBottom:6, minWidth:860,
            }}>
              <div/>
              {JOURS.map((j, di) => {
                const d = getDateDuJour(di);
                const today = getTodayJour() === j;
                const off = estJourNonTravaille(j, year, week); // vendredi des semaines impaires (rythme 4j)
                const w = weatherByDay[toIsoDate(d)];
                const wi = w ? weatherInfo(w.code) : null;
                return (
                  <div key={j} style={{
                    textAlign:"center", padding:"6px 0",
                    borderBottom: today ? `2px solid ${acc.accent}` : "2px solid transparent",
                    opacity: off ? 0.5 : 1,
                  }}>
                    <div style={{
                      fontWeight: today ? 800 : 700, fontSize: FONT.xs.size + 1,
                      letterSpacing: 1.5, textTransform: "uppercase",
                      color: today ? acc.accent : T.textMuted,
                      textDecoration: off ? "line-through" : "none",
                    }}>{j}</div>
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, opacity: today ? 1 : .65, marginTop: 2 }}>
                      {d.getDate()} {MOIS_COURTS[d.getMonth()]}
                    </div>
                    {off && (
                      <div style={{ fontSize: FONT.xs.size - 1, fontWeight: 700, color: T.textMuted, marginTop: 2, textTransform: "none", letterSpacing: 0 }}>
                        non travaillé
                      </div>
                    )}
                    {wi && (
                      <div title={`${wi.label} · ${Math.round(w.tempMax)}°${w.rain > 0.5 ? ` · ${w.rain.toFixed(1)} mm` : ""}`}
                        style={{ display:"inline-flex", alignItems:"center", gap:4, marginTop:4,
                          fontSize: FONT.xs.size, color: wi.color, fontWeight: 600 }}>
                        <Icon as={wi.icon} size={13}/>
                        <span>{Math.round(w.tempMax)}°</span>
                        {w.rain > 0.5 && <span style={{ color:"#5b8af5" }}>· {w.rain.toFixed(1)}mm</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Charge par ouvrier et par jour (tous chantiers confondus) */}
            <div style={{
              display:"grid", gridTemplateColumns:`160px repeat(${JOURS.length},minmax(140px,1fr))`,
              gap:5, marginBottom:8, minWidth:860,
            }}>
              <div style={{
                display:"flex", alignItems:"center", justifyContent:"flex-end", gap:5, paddingRight:10,
                fontSize:10, fontWeight:700, letterSpacing:1.2, textTransform:"uppercase", color:T.textMuted,
              }}>
                <Icon as={Clock} size={11}/> Charge
              </div>
              {JOURS.map(j => (
                <div key={j} style={{ display:"flex", flexWrap:"wrap", gap:3, alignItems:"center", justifyContent:"center", padding:"1px 2px" }}>
                  {renderChargeJour(j)}
                </div>
              ))}
            </div>

            {/* Argent prévu / réel par jour, total de la semaine à gauche */}
            <div style={{
              display:"grid", gridTemplateColumns:`160px repeat(${JOURS.length},minmax(140px,1fr))`,
              gap:5, marginBottom:8, minWidth:860,
            }}>
              <div style={{ display:"flex", flexDirection:"column", alignItems:"flex-end", gap:3, paddingRight:10 }}>
                <span style={{ display:"flex", alignItems:"center", gap:5, fontSize:10, fontWeight:700, letterSpacing:1.2, textTransform:"uppercase", color:T.textMuted }}>
                  <Icon as={Euro} size={11}/> Argent · semaine
                </span>
                <div style={{ display:"flex", flexWrap:"wrap", gap:3, justifyContent:"flex-end" }}>
                  {pastilleArgent("Prévu", textePrevu(argent.prevu?.semaine), "#8b5cf6")}
                  {pastilleArgent("Réel", reelSemaine, "#16a34a")}
                </div>
              </div>
              {JOURS.map(j => (
                <div key={j} style={{ display:"flex", flexWrap:"wrap", gap:3, alignItems:"center", justifyContent:"center", padding:"1px 2px" }}>
                  {renderArgentJour(j)}
                </div>
              ))}
            </div>

            {/* Lignes de chantier : actives visibles, vides repliées en bas */}
            {(() => {
              const hasWeekActivity = (cc) => JOURS.some(j => { const cl = getCell(cc.id, j); return cl.planifie || cl.reel || cl.ouvriers?.length > 0 || cl.vehicules?.length > 0; });
              const actifs = chantiers.filter(hasWeekActivity);
              const vides  = chantiers.filter(cc => !hasWeekActivity(cc));
              const renderRow = (c) => {
              const onLabel = contrastText(c.couleur);
              const onChip = onLabel;
              return (
                <div key={c.id} style={{
                  display:"grid", gridTemplateColumns:`160px repeat(${JOURS.length},minmax(140px,1fr))`,
                  gap:5, marginBottom:5, minWidth:860,
                }}>
                  {/* Label chantier coloré */}
                  <div style={{
                    background: c.couleur, color: onLabel,
                    borderRadius: `${RADIUS.lg}px 0 0 ${RADIUS.lg}px`,
                    display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
                    textAlign:"center", fontWeight:800,
                    fontSize: FONT.sm.size, letterSpacing: .8, textTransform:"uppercase",
                    padding:"10px 8px", gap:5,
                  }}>
                    <span>{c.nom}</span>
                    {estHistorique(c.id) && (
                      <span title={EXPLICATION_HISTORIQUE} style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: .3, textTransform: "none", opacity: .9 }}>
                        sous-traité · historique
                      </span>
                    )}
                    <div style={{ display:"flex", gap:6, opacity:.85 }}>
                      {commandes[c.id]?.trim() && <Icon as={Package}    size={11}/>}
                      {notesData[c.id]?.trim() && <Icon as={StickyNote} size={11}/>}
                    </div>
                  </div>

                  {/* Cellules par jour */}
                  {JOURS.map((jour, di) => {
                    const cell = getCell(c.id, jour);
                    const filled = cell.planifie || cell.reel || cell.ouvriers?.length > 0 || cell.vehicules?.length > 0;
                    const displayTaches = getDisplayTaches(cell);
                    return (
                      <div key={jour} className={`cell ${filled ? "filled" : ""} cell-with-agenda`} onClick={() => openModal(c.id, jour)}
                        title={!filled && estHistorique(c.id) ? EXPLICATION_HISTORIQUE : undefined}
                        style={{ position:"relative", ...(!filled && estHistorique(c.id) ? { cursor:"default", opacity:.5 } : {}) }}>
                        {filled ? (
                          <>
                            <div style={{ fontSize:12, lineHeight:1.5, color: T.text, display:"flex", flexDirection:"column", gap:2 }}>
                              {displayTaches.length > 0 ? displayTaches.map((tache, ti) => (
                                <div key={tache.id || ti} style={{ display:"flex", alignItems:"flex-start", gap:3 }}>
                                  {etatLiaisonLigne(tache) === "a_lier" && (
                                    <span title="Pas liée à une tâche du phasage — ouvre la case pour la lier"
                                      style={{ width:6, height:6, borderRadius:"50%", background:"#f5a623", flexShrink:0, marginTop:6 }}/>
                                  )}
                                  <span style={{ flex:1, minWidth:0, whiteSpace:"pre-wrap", wordBreak:"break-word" }}>{tache.text}</span>
                                  {!estHistorique(c.id) && <button
                                    className="tache-move-btn"
                                    title="Déplacer vers un autre jour ou une autre semaine"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const r = e.currentTarget.getBoundingClientRect();
                                      setMoveMenu({ cId: c.id, jour, taskIdx: ti, x: r.right, y: r.bottom, all: false, tYear: year, tWeek: week });
                                    }}
                                    style={{
                                      background:"transparent", border:"none", padding:2,
                                      cursor:"pointer", color:T.textMuted, flexShrink:0, lineHeight:0,
                                      opacity:0, pointerEvents:"none", transition:"opacity .15s",
                                    }}>
                                    <Icon as={ArrowRightLeft} size={11}/>
                                  </button>}
                                </div>
                              )) : <span style={{ color:T.emptyColor }}>—</span>}
                            </div>
                            {cell.ouvriers?.length > 0 && (
                              <div style={{ marginTop:5, display:"flex", flexWrap:"wrap", gap:3 }}>
                                {cell.ouvriers.map(o => (
                                  <span key={o} style={{
                                    background: c.couleur, color: onChip,
                                    borderRadius: RADIUS.sm,
                                    padding: "1px 7px", fontSize: 11, fontWeight: 700,
                                  }}>{o}</span>
                                ))}
                              </div>
                            )}
                            {cell.vehicules?.length > 0 && (
                              <div style={{ marginTop:4, display:"flex", flexWrap:"wrap", gap:3 }}>
                                {cell.vehicules.map(vh => (
                                  <span key={vh.id} title={vh.immatriculation || vh.nom} style={{
                                    display:"inline-flex", alignItems:"center", gap:3,
                                    background: "transparent", color: T.textSub,
                                    border:`1px solid ${T.border}`, borderRadius: RADIUS.sm,
                                    padding: "1px 6px", fontSize: 10.5, fontWeight: 700,
                                  }}>🚐 {vh.nom}</span>
                                ))}
                              </div>
                            )}
                            {/* Bouton Google Agenda — visible seulement au survol */}
                            <a href={makeGCalUrl(c, jour, di, cell)} target="_blank" rel="noopener noreferrer"
                              onClick={e => e.stopPropagation()}
                              title="Ajouter à Google Agenda"
                              className="cell-agenda-btn"
                              style={{
                                position:"absolute", bottom:4, right:4,
                                display:"inline-flex", alignItems:"center",
                                background: T.card, border:`1px solid ${T.border}`,
                                color: T.textSub,
                                borderRadius: RADIUS.sm, padding:"2px 5px",
                                opacity: 0, transition:"opacity .15s",
                                textDecoration:"none", pointerEvents:"none",
                              }}>
                              <Icon as={Calendar} size={11}/>
                            </a>
                          </>
                        ) : estHistorique(c.id) ? null : (
                          <div className="cell-add-hint" style={{
                            position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center",
                            opacity:0, transition:"opacity .15s", color: T.textMuted,
                          }}>
                            <Icon as={Plus} size={20}/>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
              };
              // Barres « Sous-traitant » (lecture seule) : un chantier sous-traité
              // n'a plus de ligne où affecter nos ouvriers.
              const renderBarre = (b) => (
                <div key={`st-${b.chantierId}`} data-planning-barre-sous-traitant style={{
                  display:"grid", gridTemplateColumns:`160px repeat(${JOURS.length},minmax(140px,1fr))`,
                  gap:5, marginBottom:5, minWidth:860,
                }}>
                  <div title={titreBarre(b)} style={{
                    border: `1px dashed ${(b.couleur || "#888888")}99`, borderLeft: `4px solid ${b.couleur || "#888888"}`,
                    borderRadius: `${RADIUS.lg}px 0 0 ${RADIUS.lg}px`, color: T.textSub,
                    display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
                    textAlign:"center", fontWeight:700, fontSize: FONT.xs.size + 1, padding:"8px 6px", gap:2,
                  }}>
                    <span>{b.libelle}</span>
                    <span style={{ fontSize: 9.5, fontWeight: 600, color: T.textMuted }}>lecture seule</span>
                  </div>
                  {JOURS.map(jour => b.parJour[jour] ? (
                    <div key={jour} title={titreBarre(b)} style={{
                      background: `repeating-linear-gradient(135deg, ${(b.couleur || "#888888")}22 0 8px, ${(b.couleur || "#888888")}0d 8px 16px)`,
                      border: `1px dashed ${(b.couleur || "#888888")}88`, borderRadius: RADIUS.sm,
                      display:"flex", alignItems:"center", justifyContent:"center", padding:"6px 8px",
                      fontSize: 11, fontWeight: 700, color: T.textSub, textAlign:"center", cursor:"default",
                    }}>{b.libelle}</div>
                  ) : <div key={jour}/>)}
                </div>
              );
              return (
                <>
                  {actifs.map(renderRow)}
                  {barresSemaine.map(renderBarre)}
                  {renderSansDates("4px 0 8px")}
                  {vides.length > 0 && (
                    <div style={{ minWidth: 860, marginTop: 6 }}>
                      <button onClick={() => setShowEmptyWeek(s => !s)} style={{
                        width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                        background: "transparent", border: `1px dashed ${T.border}`, color: T.textSub,
                        borderRadius: RADIUS.md, padding: "9px 12px", cursor: "pointer", fontFamily: "inherit",
                        fontSize: FONT.sm.size, fontWeight: 700,
                      }}>
                        <Icon as={showEmptyWeek ? ChevronUp : ChevronDown} size={15}/>
                        {showEmptyWeek ? "Masquer les chantiers sans tâche" : `${vides.length} chantier${vides.length > 1 ? "s" : ""} sans tâche cette semaine`}
                      </button>
                    </div>
                  )}
                  {showEmptyWeek && vides.map(renderRow)}
                </>
              );
            })()}

            {/* Récap heures par ouvrier sur la semaine — replié par défaut */}
            {Object.keys(heuresParOuvrier).length > 0 && (
              <div data-planning-heures style={{ marginTop: 16, minWidth: 860 }}>
                <MobileSection T={T} accent="#5b8af5" icon={Clock} title={`Heures planifiées · semaine ${week}`}
                  summary={resumeHeuresOuvriers(heuresParOuvrier)}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {ouvriers.filter(o => heuresParOuvrier[o]).map(o => {
                      const h = heuresParOuvrier[o];
                      // Seuil indicatif : 35-40h = OK (vert), <35 = sous-utilisé (gris),
                      // >40 = surcharge (rouge). Le BTP français est à 35h.
                      const niveau = niveauHeuresOuvrier(h);
                      const col = niveau === "surcharge" ? "#ef4444" : niveau === "ok" ? "#22c55e" : T.textSub;
                      const bg  = niveau === "surcharge" ? "rgba(239,68,68,0.10)" : niveau === "ok" ? "rgba(34,197,94,0.10)" : T.card;
                      return (
                        <div key={o} style={{
                          display:"inline-flex", alignItems:"baseline", gap:6, padding:"6px 12px", background: bg,
                          border: `1px solid ${col === T.textSub ? T.border : col + "44"}`, borderRadius: 999,
                        }}>
                          <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: T.textSub, letterSpacing: .3 }}>{o}</span>
                          <span style={{ fontSize: FONT.sm.size + 1, fontWeight: 800, color: col }}>{h}h</span>
                        </div>
                      );
                    })}
                  </div>
                </MobileSection>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default PagePlanning;
