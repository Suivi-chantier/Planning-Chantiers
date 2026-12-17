import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../supabase";
import { chargerTousLesMateriaux } from "./chargerMateriaux";
// Explication d'une ligne de compte rendu : la remarque, ou le motif du formulaire bêta + précision.
import { explicationLigne, NATURES_TACHE, horsDevisParDefaut } from "./motifsCompteRendu";
// Suivi en quantité (m², ml, m³, U) : règle unique, partagée avec le compte
// rendu, l'onglet Phases et la Validation.
import {
  etatSuivi, avancementRecalcule, sommeQuantitesValidees, libelleQuantite, fmtQuantite, normaliserUnite,
  quantiteReprise, repriseCorrigee, MODE_QUANTITE,
} from "./suiviQuantite";
// Répartition des heures vendues d'un ouvrage sur ses tâches : module pur
// (testé par scripts/verif-hors-devis.mjs), déplacé tel quel d'ici.
import { repartirHeuresVendues } from "./repartitionHeuresVendues.mjs";
import { lignesDeCout, estLigneEngagement } from "./lignesCoutChantier";
import ChoixMateriau from "./ChoixMateriau";
import { FONT, RADIUS, getBranchAccent, LOTS_DEFAUT, loadLots, loadGroupesTypes, loadEquipes, getCurrentWeek, getWeekId, LOGO_RENO_H } from "../constants";
import { Icon, InputNombre } from "../ui";
import { cssLisibiliteMobile, REQUETE_MOBILE } from "./lisibiliteMobile";
import { MobileHero, MobileTabs, HERO, couleurLisibleBandeau } from "../mobileUI";
import {
  Sparkles, Building2, Boxes, Hammer, ClipboardList,
  ChevronDown, Plus, Trash2, FileSpreadsheet, X, Check, AlertTriangle,
  Pencil, Settings, FileDown, GanttChartSquare, LayoutGrid,
  Banknote, HardHat, Receipt, TrendingUp, TrendingDown, Percent, Clock, Target,
  FileText, User, Calendar, Link2, Car, ListOrdered, GripVertical, FolderPlus, Flag,
  ChevronUp, ChevronRight, Filter, CalendarClock, ClipboardCheck, Network, ArrowLeft,
  MoreHorizontal, ChevronLeft, Search,
} from "lucide-react";
import { parseDevisExcel } from "../devisImport";
import { ajustementPourImport } from "./ajustementsLigne.js";
import {
  PLANNING_MODEL_VERSION, codeOuvrageDepuisLibelle, construireTachesDepuisOuvrageV2,
  estOuvrageV2, normaliserOuvrageV2,
} from "./planningModelV1";
import {
  buildChronoInitFromGroupesTypes, sortByChrono,
  estJalonControle, JALON_TYPE_REPERE, buildJalonControle, completerJalonsControle,
  affectationChronoNouvelleTacheV1, rattraperAffectationsChronoV1,
} from "./chronoTemplate";
// Écran de contrôle de fin de groupe (Point 2 b) — overlay plein écran monté
// depuis la vue chrono (bouton « Contrôler » du jalon de contrôle).
import ControleGroupe from "./ControleGroupe";
// File d'auto-save en verrouillage optimiste : plus aucune écriture de cet
// éditeur n'est inconditionnelle (voir sql/202609_phasages_revision_verrou_optimiste.sql).
import {
  etatInitial as fileInitiale, avecRevision, planifier, demarrer,
  succes as fileSucces, conflit as fileConflit, echec as fileEchec,
  apresRechargement, aDesChangementsNonEnregistres,
} from "./phasageSauvegarde";
// Un chantier ne devrait porter qu'un phasage ; choisirPhasage décide lequel
// ouvrir quand il y en a plusieurs, au lieu d'échouer en silence.
import { choisirPhasage } from "./phasageRegistre.mjs";
// Éditeur des matériaux d'un ouvrage (modale) — écrit dans
// ouvrages[].materiaux_liens via updateOuvrage, jamais dans la bibliothèque.
import MateriauxOuvrage from "./MateriauxOuvrage";
// État de contrôle d'un groupe (badge signalé, jamais bloquant).
import { etatControleGroupe } from "./controles";
import { confirmPerteMassive } from "../guards";
import { useDirtyGuard, useIsMobile, useEcranVisible } from "../hooks";
import LibelleEditable from "./LibelleEditable";
import { PiecesPanel, BarreSelectionPieces, DuplicationPieces, BadgePiece } from "./PiecesPhasage";
import PreparationChantier from "./PreparationChantier";
// Chantier sous-traité (projet « Chantiers sous-traités », tâche 4) : % saisi
// par ouvrage, écrit dans les tâches par le module pur avancementSousTraite.
import { estSousTraite } from "./sousTraitance";
import { appliquerAvancementSaisiDansListe, avancementAfficheOuvrage, aDesTachesManuelles } from "./avancementSousTraite";
import { piecesDuPhasage, rattacherTaches, detacherPiece, filtrerParPiece, grouperParPiece, SANS_PIECE } from "./piecesPhasageV1";
import { rechercherPhasage, initialesOuvrier } from "./rechercheTachesPhasage";
// Téléphone (v2, tâche 2) : « tout le chantier sur un écran » (module pur).
import { vueChantierMobile as calculerVueChantierMobile } from "./vueChantierMobilePhasage";
import { vueOuvrageDense, libelleHeuresLigne, libelleHeuresComplet, basculerFiltre, avancementLigne, CLE_FINIES_DEPLIEES, lireFiniesDepliees, FILTRE_A_FAIRE, FILTRE_DEPASSEES, FILTRE_FINIES } from "./ouvrageDenseMobile";
import { DELAI_APPUI_LONG_MS, POURCENTAGES_GROUPES, appuiDeplace, basculerChoix, ajouterChoix, idsVisibles, toutEstChoisi, choisirTout, tachesChoisies, cibleAvancement, cibleOuvrier, libelleBandeau, nbTaches, messageAvancement, messageOuvrier, messageDate, messagePiece } from "./selectionMobile";
import { libelleOuvrage, libelleOuvrageDevis, nomTache, nomTacheDevis, aLibellePerso, aNomPerso, textesTache, tacheCorrespond, patchLibelleOuvrage, patchNomTache } from "./libellesPhasageV1";
// Méthode des rangs (Point 4a) : calculs PURS — chaînage par défaut déduit de
// l'ordre des groupes + chrono_ordre, rangs, incohérences. Rien n'est stocké.
import { calculerRangs, predecesseursEffectifs, positionsManuelles, cycleApresPatch, organiserTaches, reordonnancementPropose } from "./rang";
import { fetchPointages } from "../pointages";
// Archives de la bibliothèque : un ouvrage archivé n'est plus PROPOSÉ à
// l'ajout. Les ouvrages déjà liés à ce phasage ne sont pas concernés : ils
// sont lus par leur bibliotheque_id, pas choisis dans cette liste.
import {
  CLE_ARCHIVES_BIBLIOTHEQUE, lireArchivesV1, filtrerPourChoixV1,
} from "./archivesBibliothequeV1.js";
// SOURCE DE VÉRITÉ des calculs financiers et d'avancement : src/chantierFinance.js.
// Ce composant ne calcule plus rien — il lit les Donnee du module et garde la présentation.
import {
  computeChantierFinance, indexPointagesParTache,
  tachePointages as cfTachePointages,
  tacheHeuresReelles as cfTacheHeuresReelles,
  tacheHeuresVendues,
  tachePointagesParOuvrier as cfTachePointagesParOuvrier,
  heuresReellesOuvrage as cfHeuresReellesOuvrage,
  heuresReellesComparablesOuvrage as cfHeuresComparablesOuvrage,
  heuresHorsDevisOuvrage as cfHeuresHorsDevisOuvrage,
  tacheHorsDevis,
  heuresVenduesOuvrage, prixHTOuvrage, coutMatOuvrage, totalLignes,
  avancementOuvrage, avancementOuvrageDetail, avancementTacheDetail,
  ouvragesDuLot as cfOuvragesDuLot,
  avancementLotDetail as cfAvancementLotDetail,
  avancementChantierDetail as cfAvancementChantierDetail,
  couleurDerive, couleurDepassement, couleurMarge,
  fmtH, eur,
  heuresParMois as cfHeuresParMois,
} from "../chantierFinance";
// Composants partagés (KPI, infobulles, modale de ventilation) — communs avec
// la page Bilan semaine. La présentation vit là, le contenu dans les Donnee.
import { KpiCard, KpiDetailModal, cfgFromDonnee, InfoBulle, Donnee } from "./chantierFinanceUI";
import { FAMILLES_DETAIL as FAMILLES_DETAIL_KPI, CLE_DETAIL_OUVERT, lireDetailOuvert } from "./phasageKpi";
// Carte « Marge prévue → marge probable » : composant partagé avec l'onglet
// Financier de la page Opération (tâche 4).
import KpiMargePrevueProbable from "./KpiMargePrevueProbable.jsx";
import { chargerAchatsTermines, marquerAchatsTermines, annulerAchatsTermines } from "./achatsLotsTermines";
import { demanderRecalculReleve } from "./relevesJournaliersApi";
import HorsDevisPhasage from "./HorsDevisPhasage";
import { tauxFGALaDate as tauxFGALaDateCF, baseHeuresOuvrage, heuresPrevuesTache } from "../chantierFinance";
import { syntheseHorsDevisChantierV2 } from "./horsDevisV2";
// Répartition en % des tâches d'origine devis : toujours 100 % (29/10/2026).
import {
  etatRepartition, lignesRepartition, verifierRepartition, ajusterDerniere, repartirEcart,
  appliquerRepartition, retirerTacheRepartition, tacheDansRepartition,
} from "./repartitionPourcentagesV1";
// Trois marges (étape 2) : seuils Admin + dérives historiques, communs à toutes les pages.
import { useReglagesMarges } from "./reglagesMarges";
import { LIBELLES_PROVENANCE_COEF } from "../chantierFinance";
// Heures prévues (16/10/2026) : cadence × quantité de la bibliothèque, à défaut
// heures du devis (signalé). Elles vivent dans heures_devis / heures_vendues.
import {
  mentionHeuresPrevues, SOURCE_PREVUES_BIBLIOTHEQUE, SOURCE_PREVUES_DEVIS, SOURCE_PREVUES_MANUEL,
} from "./reportRatiosBibliotheque.js";
// Prévisionnel client : structure, génération auto depuis les groupes datés et
// gabarit PDF — module partagé avec le Chemin de fer (prévisionnel d'opération).
import {
  defaultPrevisionnel, normalizePrevisionnel,
  blocsAutoDepuisGroupes, buildPrevisionnelDocHTML,
} from "./previsionnelDoc";

// ─── PAGE PHASAGE V2 ──────────────────────────────────────────────────────────
// Refonte du phasage : vue 3 colonnes (Lots → Ouvrages → Tâches) pour un
// chantier sélectionné en haut de page. Lit/écrit dans les mêmes tables
// Supabase que la v1 (`phasages`, `bibliotheque_ratios`, `planning_config`).
// Les ouvrages portent un nouveau champ `lot_id` qui les rattache à un lot.

const rid = () => Math.random().toString(36).slice(2, 10);

// Membres proposables d'une équipe : responsables + membres, par prénom
// (la clé de jointure de toute l'appli), sans doublon. Un membre avec une
// date_dispo FUTURE (embauche à venir, ex : Keita en septembre) reste visible
// dans l'Admin mais n'est ni proposé au pré-remplissage ni compté ici tant
// que sa date n'est pas atteinte. L'équipe Externe (externe: true, sans
// membres) renvoie donc une liste vide.
const membresEquipe = (eq) => {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const list = [
    // Multi-chefs : responsables[] avec repli sur l'ancien champ responsable.
    ...(Array.isArray(eq?.responsables) && eq.responsables.length ? eq.responsables : [eq?.responsable]),
    ...(eq?.membres || [])
      .filter(m => !m.date_dispo || String(m.date_dispo).slice(0, 10) <= aujourdhui)
      .map(m => m.ouvrier),
  ].filter(Boolean);
  return [...new Set(list)];
};

const JOURS_SEM = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];

// Arrondit un nombre d'heures au quart d'heure le plus proche (0,25 / 0,5 /
// 0,75 / 1 …). Utilisé UNIQUEMENT pour la durée envoyée au planning hebdo (ce
// que voient les ouvriers) — les heures restent exactes dans le phasage.
const arrondiQuart = (h) => {
  const n = parseFloat(h);
  if (isNaN(n)) return null;
  return Math.round(n * 4) / 4;
};


// Convertit un weekId "YYYY-W##" + un jour ("Lundi", etc.) en date ISO
// yyyy-mm-dd. ISO 8601 : la semaine 1 contient le 4 janvier.
function getDateFromWeekAndDay(weekId, jourName) {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(weekId || "");
  if (!m) return "";
  const year = parseInt(m[1], 10), week = parseInt(m[2], 10);
  const idx = JOURS_SEM.indexOf(jourName);
  if (idx < 0) return "";
  const jan4 = new Date(year, 0, 4);
  const mon = new Date(jan4);
  mon.setDate(jan4.getDate() - ((jan4.getDay() || 7) - 1) + (week - 1) * 7);
  const d = new Date(mon);
  d.setDate(mon.getDate() + idx);
  const y = d.getFullYear(), mo = String(d.getMonth() + 1).padStart(2, "0"), da = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

// ─── PRÉVISIONNEL CLIENT ──────────────────────────────────────────────────────
// Structure, normalisation et gabarit PDF : src/Renovation/previsionnelDoc.js
// (module PARTAGÉ avec le Chemin de fer pour le prévisionnel d'opération).
// Stocké dans phasage.plan_travaux.meta.previsionnel.

// ─── ÉDITEUR PRÉVISIONNEL CLIENT ──────────────────────────────────────────────
// Formulaire d'édition du calendrier prévisionnel (sous-titre, livraison,
// blocs mois/encadrés). Les modifications remontent via updatePrev (debounce +
// persistance dans meta.previsionnel). Le rendu final se voit dans l'export PDF.
// onGenerer : remplit les blocs automatiquement depuis les groupes planifiés
// (date_prevue) — la saisie manuelle reste possible pour retoucher.
function PrevisionnelEditor({ prev, updatePrev, chantier, T, acc, onGenerer }) {
  const p = prev || defaultPrevisionnel();

  const setField = (field, val) => updatePrev(cur => ({ ...cur, [field]: val }));
  const setBlocs = (fn) => updatePrev(cur => ({ ...cur, blocs: fn(cur.blocs || []) }));
  const addMois = () => setBlocs(bs => [...bs, { id: rid(), type: "mois", titre: "", lignes: [""] }]);
  const addEncadre = () => setBlocs(bs => [...bs, { id: rid(), type: "encadre", titre: "Étape conditionnelle", texte: "" }]);
  const updateBloc = (id, patch) => setBlocs(bs => bs.map(b => b.id === id ? { ...b, ...patch } : b));
  const removeBloc = (id) => setBlocs(bs => bs.filter(b => b.id !== id));
  const moveBloc = (id, dir) => setBlocs(bs => {
    const i = bs.findIndex(b => b.id === id); const j = i + dir;
    if (i < 0 || j < 0 || j >= bs.length) return bs;
    const next = [...bs]; [next[i], next[j]] = [next[j], next[i]]; return next;
  });
  const addLigne = (blocId) => setBlocs(bs => bs.map(b => b.id === blocId ? { ...b, lignes: [...(b.lignes || []), ""] } : b));
  const updateLigne = (blocId, idx, val) => setBlocs(bs => bs.map(b => b.id === blocId ? { ...b, lignes: (b.lignes || []).map((l, i) => i === idx ? val : l) } : b));
  const removeLigne = (blocId, idx) => setBlocs(bs => bs.map(b => b.id === blocId ? { ...b, lignes: (b.lignes || []).filter((_, i) => i !== idx) } : b));

  const inputStyle = {
    width: "100%", padding: "8px 10px", borderRadius: RADIUS.md,
    border: `1px solid ${T.border}`, background: T.inputBg, color: T.text,
    fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none",
  };
  const labelStyle = {
    display: "block", fontSize: 9, fontWeight: 700, letterSpacing: .6,
    textTransform: "uppercase", color: T.textMuted, marginBottom: 5,
  };
  const cardStyle = {
    background: T.card, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, padding: 16,
  };
  const iconBtn = (title, onClick, opts = {}) => (
    <button onClick={onClick} title={title} disabled={opts.disabled} style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      width: 26, height: 26, borderRadius: RADIUS.sm, flexShrink: 0,
      border: `1px solid ${T.border}`, background: "transparent",
      color: opts.danger ? "#e15a5a" : T.textSub,
      cursor: opts.disabled ? "default" : "pointer", opacity: opts.disabled ? .35 : 1,
      fontSize: 13, fontWeight: 700, lineHeight: 1,
    }}>{opts.children}</button>
  );

  return (
    <div style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "20px 22px", background: T.bg || T.surface }}>
      <div style={{ maxWidth: 760, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>

        {/* En-tête d'aide + génération automatique depuis les tâches datées */}
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "12px 14px", background: acc.bg10, border: `1px solid ${acc.border}`, borderRadius: RADIUS.lg }}>
          <Icon as={Calendar} size={16} color={acc.accent} style={{ marginTop: 2, flexShrink: 0 }} />
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.55, flex: 1 }}>
            Prépare un <strong style={{ color: T.text }}>calendrier prévisionnel à communiquer au client</strong>. Si les tâches sont déjà datées, <strong style={{ color: T.text }}>génère les étapes automatiquement</strong> depuis le planning, retouche si besoin, puis exporte en PDF via le bouton <strong style={{ color: T.text }}>PDF Prévisionnel</strong>.
          </div>
          {onGenerer && (
            <button onClick={onGenerer} title="Remplit les mois automatiquement depuis les groupes de tâches datés (date prévue)" style={{
              display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0,
              padding: "8px 14px", borderRadius: RADIUS.md,
              border: "none", background: acc.accent, color: "#1a1f2e",
              fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
            }}>
              <Icon as={Sparkles} size={14} /> Générer depuis le planning
            </button>
          )}
        </div>

        {/* Bloc identité : sous-titre + livraison */}
        <div style={cardStyle}>
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>Sous-titre du chantier</label>
            <input style={inputStyle} value={p.sous_titre} placeholder="ex : Rénovation — appartements 1 à 5"
              onChange={e => setField("sous_titre", e.target.value)} />
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 140px" }}>
              <label style={labelStyle}>Livraison — mois</label>
              <input style={inputStyle} value={p.livraison_mois} placeholder="ex : Oct."
                onChange={e => setField("livraison_mois", e.target.value)} />
            </div>
            <div style={{ flex: "1 1 140px" }}>
              <label style={labelStyle}>Livraison — année</label>
              <input style={inputStyle} value={p.livraison_annee} placeholder="ex : 2026"
                onChange={e => setField("livraison_annee", e.target.value)} />
            </div>
          </div>
        </div>

        {/* Blocs */}
        {(p.blocs || []).length === 0 && (
          <div style={{ textAlign: "center", padding: "26px 16px", color: T.textMuted, fontSize: FONT.sm.size, border: `1px dashed ${T.border}`, borderRadius: RADIUS.lg }}>
            Aucune étape. Ajoute un mois pour commencer.
          </div>
        )}

        {(p.blocs || []).map((b, idx) => (
          <div key={b.id} style={{
            ...cardStyle,
            borderLeft: `4px solid ${b.type === "encadre" ? "#f5c400" : acc.accent}`,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <Icon as={b.type === "encadre" ? AlertTriangle : Calendar} size={14} color={b.type === "encadre" ? "#d4a017" : acc.accent} />
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: .6, textTransform: "uppercase", color: T.textMuted }}>
                {b.type === "encadre" ? "Encadré conditionnel" : "Mois"}
              </span>
              <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                {iconBtn("Monter", () => moveBloc(b.id, -1), { disabled: idx === 0, children: "↑" })}
                {iconBtn("Descendre", () => moveBloc(b.id, +1), { disabled: idx === (p.blocs.length - 1), children: "↓" })}
                {iconBtn("Supprimer", () => removeBloc(b.id), { danger: true, children: <Icon as={Trash2} size={13} /> })}
              </div>
            </div>

            {b.type === "encadre" ? (
              <>
                <div style={{ marginBottom: 10 }}>
                  <label style={labelStyle}>Titre de l'encadré</label>
                  <input style={inputStyle} value={b.titre} placeholder="ex : Étape conditionnelle"
                    onChange={e => updateBloc(b.id, { titre: e.target.value })} />
                </div>
                <div>
                  <label style={labelStyle}>Texte</label>
                  <textarea style={{ ...inputStyle, minHeight: 70, resize: "vertical", lineHeight: 1.5 }}
                    value={b.texte} placeholder="ex : la réalisation des sols est subordonnée à l'intervention d'Enedis…"
                    onChange={e => updateBloc(b.id, { texte: e.target.value })} />
                </div>
              </>
            ) : (
              <>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Titre du mois</label>
                  <input style={inputStyle} value={b.titre} placeholder="ex : Fin juillet 2026"
                    onChange={e => updateBloc(b.id, { titre: e.target.value })} />
                </div>
                <label style={labelStyle}>Étapes prévues</label>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {(b.lignes || []).map((ligne, li) => (
                    <div key={li} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#f5c400", flexShrink: 0 }} />
                      <input style={{ ...inputStyle, flex: 1 }} value={ligne} placeholder="ex : Pose de la baie vitrée — appartement 2"
                        onChange={e => updateLigne(b.id, li, e.target.value)} />
                      {iconBtn("Retirer la ligne", () => removeLigne(b.id, li), { danger: true, children: <Icon as={X} size={13} /> })}
                    </div>
                  ))}
                  <button onClick={() => addLigne(b.id)} style={{
                    alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 5,
                    padding: "5px 10px", borderRadius: RADIUS.sm, marginTop: 2,
                    border: `1px solid ${T.border}`, background: "transparent", color: T.textSub,
                    fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer",
                  }}>
                    <Icon as={Plus} size={12} /> Ajouter une étape
                  </button>
                </div>
              </>
            )}
          </div>
        ))}

        {/* Boutons d'ajout de blocs */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button onClick={addMois} style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            padding: "9px 16px", borderRadius: RADIUS.md,
            border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent,
            fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
          }}>
            <Icon as={Plus} size={14} /> Ajouter un mois
          </button>
          <button onClick={addEncadre} style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            padding: "9px 16px", borderRadius: RADIUS.md,
            border: `1px solid ${T.border}`, background: "transparent", color: T.textSub,
            fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
          }}>
            <Icon as={AlertTriangle} size={14} /> Ajouter un encadré conditionnel
          </button>
        </div>

        {/* Mention de bas de page */}
        <div style={cardStyle}>
          <label style={labelStyle}>Mention de bas de page</label>
          <textarea style={{ ...inputStyle, minHeight: 56, resize: "vertical", lineHeight: 1.5 }}
            value={p.note_bas} onChange={e => setField("note_bas", e.target.value)} />
        </div>

      </div>
    </div>
  );
}

function PagePhasageV2({ chantiers = [], ouvriers = [], tauxHoraires = {}, tauxMOPrev = 0, tauxFG = null, T, branch = "renovation", profil = null, onOuvrirOperation = null, onOuvrirChantier = null }) {
  const acc = getBranchAccent(branch);

  // ── État ────────────────────────────────────────────────────────────────
  const [lots, setLots] = useState(LOTS_DEFAUT);
  const [chantierId, setChantierId] = useState(() => {
    try { return localStorage.getItem("phasage_v2_chantier") || ""; } catch { return ""; }
  });
  const [phasage, setPhasage] = useState(null);
  const [loadingPhasage, setLoadingPhasage] = useState(false);
  const [selectedLotId, setSelectedLotId] = useState(null);
  const [selectedOuvrageId, setSelectedOuvrageId] = useState(null);
  // Glisser-déposer : ouvrage en cours de déplacement + lot survolé (cible)
  const [draggedOuvrageId, setDraggedOuvrageId] = useState(null);
  const [dragOverLotId, setDragOverLotId] = useState(null);
  // Les lots vides (sans ouvrage) sont masqués par défaut ; ce flag les révèle
  // pour pouvoir y ajouter un premier ouvrage manuellement.
  const [showEmptyLots, setShowEmptyLots] = useState(false);
  // Registre de pointage du chantier (P8). Les heures réelles et le coût MO des
  // tâches sont dérivés de ce registre (taux figé par ouvrier), avec repli sur
  // l'ancien champ heures_reelles pour les chantiers sans pointage.
  const [pointages, setPointages] = useState([]);
  const [autoSaveStatus, setAutoSaveStatus] = useState("saved"); // saved | pending | saving | error | conflit
  // Verrouillage optimiste : la file porte la dernière révision CONFIRMÉE,
  // ce qui reste à écrire et l'état de conflit. Une ref, pas un state :
  // elle est lue et écrite dans des callbacks asynchrones.
  const fileRef = useRef(fileInitiale());
  // Journal d'avancement daté (étape 1C) : date de réalisation choisie pour
  // une tâche dont on modifie l'avancement ici. Envoyée avec chaque
  // sauvegarde ; le serveur ne l'utilise que si l'avancement a changé.
  const [datesAvancement, setDatesAvancement] = useState({});
  const datesAvancementRef = useRef({});
  // Écritures groupées (grouperEcritures) : état du phasage en cours de
  // construction, null hors groupe.
  const groupeEcrituresRef = useRef(null);
  // Relevé journalier (étape 1D) : après une rafale de sauvegardes, UN recalcul
  // demandé au serveur (il retrouve lui-même les jours touchés par le journal).
  const recalculReleveRef = useRef(null);
  // Empreinte des avancements déjà enregistrés : seul un changement
  // d'avancement déclenche le recalcul (pas une modification de libellé).
  const sigAvancementsRef = useRef(null);
  const signatureAvancements = (ouvs) => JSON.stringify((ouvs || []).flatMap(o => (o.taches || []).map(t => [t.id, t.avancement ?? null])));
  // Point de départ : les avancements du phasage tel qu'il a été chargé.
  useEffect(() => {
    sigAvancementsRef.current = phasage ? signatureAvancements(phasage.ouvrages) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phasage?.id]);
  const planifierRecalculReleve = (idChantier) => {
    if (!idChantier) return;
    if (recalculReleveRef.current) clearTimeout(recalculReleveRef.current);
    recalculReleveRef.current = setTimeout(() => {
      recalculReleveRef.current = null;
      demanderRecalculReleve({ chantierId: idChantier });
    }, 8000);
  };
  // Identité de la ligne écrite. Une REF, pas le state `phasage` : dans le
  // .then() du chargement, setPhasage(data) n'a pas encore re-rendu, donc
  // `phasage` y vaut encore null. S'y fier a fait créer un phasage EN DOUBLE
  // (régression du 17/09 : la normalisation des ids à l'ouverture passait par
  // ensurePhasage, qui ne voyait aucune ligne et en insérait une seconde).
  const phasageIdRef = useRef(null);
  const creationRef = useRef(null);   // promesse de création en cours (anti-double)
  const [conflitInfo, setConflitInfo] = useState(null);   // { revision } | null
  const [bandeauReduit, setBandeauReduit] = useState(false);
  const [rechargeEnCours, setRechargeEnCours] = useState(false);
  const saveTimerRef = useRef(null);
  const newOuvrageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  // Modales d'édition : id de l'ouvrage / de la tâche en cours d'édition
  const [editingOuvrageId, setEditingOuvrageId] = useState(null);
  const [editingTache, setEditingTache] = useState(null); // { ouvrageId, tacheId }
  // Pièces du chantier (CR-2) : panneau, filtre / regroupement de la colonne
  // Tâches, sélection multiple pour rattacher, duplication par pièce.
  const [piecesOuvert, setPiecesOuvert] = useState(false);
  // Parcours « Préparer le chantier » (plein écran) ouvert ou non.
  const [preparationOuverte, setPreparationOuverte] = useState(false);
  // Répartition en % ouverte : id de l'ouvrage (null = fermée).
  const [repartitionOuvrageId, setRepartitionOuvrageId] = useState(null);
  const [pieceFiltre, setPieceFiltre] = useState("");
  const [grouperPieces, setGrouperPieces] = useState(false);
  const [selectionTaches, setSelectionTaches] = useState(null); // Set d'ids ou null
  const [duplication, setDuplication] = useState(null); // { ouvrageId, tacheId }
  // Comptes rendus (rapports) du chantier — pour le bouton "voir le dernier CR"
  const [rapports, setRapports] = useState([]);
  const [rapportsModal, setRapportsModal] = useState(null); // { tacheNom, rapports } — tous les CR d'une tâche
  // Repli du bandeau KPI (on ne garde que la barre d'avancement). Préférence
  // d'affichage locale, mémorisée entre les sessions.
  const [kpiCollapsed, setKpiCollapsed] = useState(() => {
    try {
      const memo = localStorage.getItem("p2_kpi_collapsed");
      if (memo != null) return memo === "1";
    } catch { /* ignore */ }
    // Sans préférence mémorisée : replié par défaut sur MOBILE — la douzaine
    // de cartes empilées occupait tout l'écran et repoussait la vue (qui
    // porte le scroll) hors de portée.
    // Même seuil que useIsMobile (src/hooks.js) et la feuille mobile d'App.jsx.
    return typeof window !== "undefined" && window.matchMedia(REQUETE_MOBILE).matches;
  });
  const toggleKpiCollapsed = () => setKpiCollapsed(v => {
    const n = !v;
    try { localStorage.setItem("p2_kpi_collapsed", n ? "1" : "0"); } catch { /* ignore */ }
    return n;
  });
  // Dépliant « Voir le détail des chiffres » sous les 4 cartes principales
  // (tâche 9) : fermé par défaut, état mémorisé localement.
  const [kpiDetailOuvert, setKpiDetailOuvert] = useState(() => {
    try { return lireDetailOuvert(localStorage.getItem(CLE_DETAIL_OUVERT)); } catch { return false; }
  });
  const toggleKpiDetailOuvert = () => setKpiDetailOuvert(v => {
    const n = !v;
    try { localStorage.setItem(CLE_DETAIL_OUVERT, n ? "1" : "0"); } catch { /* ignore */ }
    return n;
  });
  // Lignes de commande du chantier + panneau "Matériaux & commandes"
  const [commandeLignes, setCommandeLignes] = useState([]);
  const [matPanel, setMatPanel] = useState(null); // { type: 'lot'|'ouvrage', id }
  const [matKpiModal, setMatKpiModal] = useState(false); // modale "toutes les commandes du chantier"
  const [matKpiSearch, setMatKpiSearch] = useState("");
  const [kpiDetail, setKpiDetail] = useState(null); // détail d'un KPI : "vendu" | "heures" | "mo" | "fg" | "marge"
  const [moisModal, setMoisModal] = useState(false); // modale « heures par mois / par ouvrier »
  const [moisOuvert, setMoisOuvert] = useState({});  // { "2026-07": true } — mois dépliés dans la modale
  // Champs « reprise » : état LOCAL (saisie fluide) sauvegardé à la sortie du champ.
  // Piloter les <input> directement par meta + saveMeta à chaque frappe créait une
  // course (relecture DB → réécriture) qui effaçait la valeur de l'autre champ.
  const [repriseHInput, setRepriseHInput] = useState("");
  const [repriseTInput, setRepriseTInput] = useState("");
  // Form d'ajout de référence dans le panneau
  const [refForm, setRefForm] = useState({ materiau_id: "", libelle: "", quantite: "", prix: "", unite: "U" });
  const [refSaving, setRefSaving] = useState(false);
  // Modale suivi direction (marge cible, seuil prime, prime chantier)
  const [showSuiviDirection, setShowSuiviDirection] = useState(false);
  // Marge probable : détail par lot + neutralisation de la dérive (étape 2).
  const [margesLotsOuvert, setMargesLotsOuvert] = useState(false);
  const [horsDevisOuvert, setHorsDevisOuvert] = useState(false);
  // Mode d'affichage : "list" (3 colonnes Lots/Ouvrages/Tâches) | "gantt" (timeline)
  //                     | "previsionnel" (calendrier client + export PDF)
  const [viewMode, setViewMode] = useState("list");
  // Téléphone (< 768 px, même seuil que la feuille mobile d'App.jsx) : en-tête
  // compact sur une ligne et menu « ⋯ » en feuille du bas (projet « Phasage
  // utilisable sur téléphone », tâche 1). Sur ordinateur, rien ne change.
  const isMobile = useIsMobile();
  // Tâche 5 : zone visible de l'écran (clavier compris) pour les fenêtres
  // plein écran du Phasage (classes p2-fenetre-*). Téléphone seulement.
  useEcranVisible(isMobile);
  const [menuMobileOuvert, setMenuMobileOuvert] = useState(false);
  useEffect(() => {
    if (!menuMobileOuvert) return undefined;
    const echap = (e) => { if (e.key === "Escape") setMenuMobileOuvert(false); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [menuMobileOuvert]);
  // Le menu se referme si on repasse sur ordinateur (rotation, fenêtre agrandie).
  useEffect(() => { if (!isMobile) setMenuMobileOuvert(false); }, [isMobile]);
  // Téléphone (tâche 3) : identifiant de la tâche dont la feuille « mise à
  // jour rapide » est ouverte (remplace le panneau au survol, inexistant au
  // doigt). Refermée si on repasse sur ordinateur.
  const [saisieMobileTacheId, setSaisieMobileTacheId] = useState(null);
  useEffect(() => { if (!isMobile) setSaisieMobileTacheId(null); }, [isMobile]);
  // Téléphone (tâche 4) : recherche d'une tâche par son nom (sur les données
  // déjà chargées, aucune requête) et tâche à montrer après un résultat touché
  // (défilée jusqu'à elle et soulignée quelques secondes).
  const [rechercheMobile, setRechercheMobile] = useState("");
  const [tacheTrouveeId, setTacheTrouveeId] = useState(null);
  const [piecesMobileOuvert, setPiecesMobileOuvert] = useState(false);
  // Téléphone (v2, tâche 2) : « tout le chantier sur un écran ». Pastilles de
  // filtre, lots terminés dépliés ou non, feuille d'actions d'un lot ou d'un
  // ouvrage, et dernier ouvrage ouvert (la liste y revient au retour).
  // « Reste à faire » activé à chaque ouverture d'un chantier (décision de
  // François du 17/12/2026) ; un appui le désactive.
  const [filtresChantierMobile, setFiltresChantierMobile] = useState({ resteAFaire: true, cetteSemaine: false, parPiece: false });
  const [lotsTerminesOuverts, setLotsTerminesOuverts] = useState(false);
  const [actionsChantierMobile, setActionsChantierMobile] = useState(null); // { type: "lot"|"ouvrage", id }
  const [dernierOuvrageMobileId, setDernierOuvrageMobileId] = useState(null);
  useEffect(() => { if (!isMobile) setActionsChantierMobile(null); }, [isMobile]);
  useEffect(() => {
    if (!isMobile || selectedOuvrageId != null || dernierOuvrageMobileId == null) return undefined;
    const image = requestAnimationFrame(() => {
      const el = document.querySelector(`[data-ouvrage-mobile="${CSS.escape(String(dernierOuvrageMobileId))}"]`);
      if (el) el.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(image);
  }, [isMobile, selectedOuvrageId, dernierOuvrageMobileId]);
  // Téléphone (projet v2, tâche 1) : ouvrage dense. Filtre en pastilles
  // (« À faire », « Dépassées », « Finies » ; null = vue normale), remis à
  // zéro à chaque ouvrage ; repli des tâches finies, préférence locale
  // mémorisée (dépliées par défaut).
  const [filtreDense, setFiltreDense] = useState(null);
  const [finiesDepliees, setFiniesDepliees] = useState(() => {
    try { return lireFiniesDepliees(localStorage.getItem(CLE_FINIES_DEPLIEES)); } catch { return true; }
  });
  const changerFiniesDepliees = (v) => {
    setFiniesDepliees(v);
    try { localStorage.setItem(CLE_FINIES_DEPLIEES, v ? "1" : "0"); } catch { /* ignore */ }
  };
  useEffect(() => { setFiltreDense(null); }, [selectedOuvrageId]);
  // Téléphone (projet v2, tâche 3) : plusieurs tâches d'un coup. On y entre
  // par un appui long sur une ligne (ou « Choisir plusieurs ») ; la sélection
  // est celle de l'ordinateur (selectionTaches). Feuille ouverte depuis la
  // barre d'actions (« ouvrier », « date », « piece »), message bref après
  // une action, suivi de l'appui long (minuteur, point de départ).
  const [feuilleSelection, setFeuilleSelection] = useState(null);
  const [messageSelection, setMessageSelection] = useState(null); // { texte, alerte }
  const [dateSelection, setDateSelection] = useState("");
  const appuiLongRef = useRef({ minuteur: null, depart: null, declenche: false });
  // Sur téléphone, la sélection ne suit pas d'un ouvrage à l'autre (chemin,
  // retour, recherche) : changer d'ouvrage ferme le mode.
  useEffect(() => { if (isMobile) setSelectionTaches(null); }, [selectedOuvrageId]);
  useEffect(() => { if (!selectionTaches) setFeuilleSelection(null); }, [selectionTaches]);
  useEffect(() => {
    if (!messageSelection) return undefined;
    const fin = setTimeout(() => setMessageSelection(null), messageSelection.alerte ? 7000 : 4000);
    return () => clearTimeout(fin);
  }, [messageSelection]);
  useEffect(() => () => clearTimeout(appuiLongRef.current.minuteur), []);
  // (Le clic qui suit un appui long est ignoré par avalerClicAppuiLong.)
  useEffect(() => { if (!isMobile) { setRechercheMobile(""); setTacheTrouveeId(null); } }, [isMobile]);
  useEffect(() => {
    if (tacheTrouveeId == null) return undefined;
    const image = requestAnimationFrame(() => {
      const el = document.querySelector(`[data-tache-id="${CSS.escape(String(tacheTrouveeId))}"]`);
      if (el) el.scrollIntoView({ block: "center" });
    });
    const fin = setTimeout(() => setTacheTrouveeId(null), 4000);
    return () => { cancelAnimationFrame(image); clearTimeout(fin); };
  }, [tacheTrouveeId]);
  useEffect(() => {
    if (saisieMobileTacheId == null) return undefined;
    const echap = (e) => { if (e.key === "Escape") setSaisieMobileTacheId(null); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [saisieMobileTacheId]);
  // Prévisionnel client : édité localement puis persisté (debounce) dans
  // plan_travaux.meta.previsionnel. Chargé une fois par chantier.
  const [prev, setPrev] = useState(null);
  const prevLoadedRef = useRef(null);
  const prevSaveTimerRef = useRef(null);
  // Form planification (envoyer une tâche dans planning_cells)
  const initialSemaine = (() => { const { year, week } = getCurrentWeek(); return getWeekId(year, week); })();
  const [planifSemaine, setPlanifSemaine] = useState(initialSemaine);
  const [planifJour, setPlanifJour] = useState("Lundi");
  const [planifDuree, setPlanifDuree] = useState("");
  const [planifMsg, setPlanifMsg] = useState(null); // { ok: bool, txt: string }
  const [planifSaving, setPlanifSaving] = useState(false);
  // Reset le form de planification quand on ouvre une nouvelle tâche.
  useEffect(() => {
    if (!editingTache) return;
    const o = ouvrages.find(x => x.id === editingTache.ouvrageId);
    const t = o?.taches?.find(x => x.id === editingTache.tacheId);
    setPlanifSemaine(initialSemaine);
    setPlanifJour("Lundi");
    // Durée pré-remplie = heures VENDUES de la tâche, arrondies à 0,25 (ce que
    // verront les ouvriers). Repli sur les heures estimées si pas d'heures
    // vendues calculées.
    const hBase = t?.heures_vendues != null ? t.heures_vendues : t?.heures_estimees;
    const hArrondi = arrondiQuart(hBase);
    setPlanifDuree(hArrondi != null ? String(hArrondi) : "");
    setPlanifMsg(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTache?.tacheId]);

  // Aligne l'affectation sur le réalisé : à l'ouverture d'une tâche qui a des
  // pointages, on ajoute les ouvriers du registre (ceux qui ont réellement
  // pointé) à la liste des ouvriers assignés, sans retirer les affectations
  // manuelles existantes. N'écrit que s'il manque effectivement un ouvrier.
  useEffect(() => {
    if (!editingTache) return;
    const o = ouvrages.find(x => x.id === editingTache.ouvrageId);
    const t = o?.taches?.find(x => x.id === editingTache.tacheId);
    if (!t) return;
    const regOuvriers = [...new Set(tachePointages(t).map(p => p.ouvrier).filter(Boolean))];
    if (regOuvriers.length === 0) return;
    const actuels = Array.isArray(t.ouvriers) ? t.ouvriers : [];
    const manquants = regOuvriers.filter(n => !actuels.includes(n));
    if (manquants.length > 0) updateTache(o.id, t.id, { ouvriers: [...actuels, ...manquants] });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTache?.tacheId, pointages]);

  // Construit la liste des 12 prochaines semaines pour le select.
  const semainesFutures = (() => {
    const list = [];
    const now = getCurrentWeek();
    for (let i = 0; i < 12; i++) {
      let w = now.week + i, y = now.year;
      while (w > 52) { w -= 52; y += 1; }
      list.push(getWeekId(y, w));
    }
    return list;
  })();

  // Envoie une tâche dans planning_cells (week + chantier + jour). Si la
  // cellule existe déjà, on ajoute la tâche à son tableau au lieu de
  // remplacer. Met aussi à jour date_prevue sur la tâche source.
  const envoyerDansPlanning = async (ouvrageId, tache) => {
    if (!chantierId || !planifSemaine || !planifJour) {
      setPlanifMsg({ ok: false, txt: "Choisis une semaine et un jour." });
      return;
    }
    setPlanifSaving(true);
    setPlanifMsg(null);
    try {
      const { data: ex } = await supabase.from("planning_cells")
        .select("*")
        .eq("week_id", planifSemaine).eq("chantier_id", chantierId).eq("jour", planifJour)
        .maybeSingle();
      const base = ex || { planifie: "", reel: "", ouvriers: [], taches: [] };
      const ouvriersTache = Array.isArray(tache.ouvriers) ? tache.ouvriers : [];
      // La durée affichée sur le planning est toujours arrondie à 0,25.
      const duree = arrondiQuart(planifDuree) || 0;
      // tache_id : lie la ligne du planning à la tâche du phasage — déplacer
      // la ligne dans le planning semaine met alors à jour date_prevue.
      // Tâche externe (prestataire) : le marqueur suit dans le planning comme
      // repère — texte suffixé « (externe) » et flag sur la tâche de cellule.
      // Aucun ouvrier interne n'est ajouté, donc rien ne change aux heures.
      const newTask = { id: rid(), tache_id: tache.id, text: nomTache(tache) || "", duree, ouvriers: ouvriersTache, ...(tache.externe ? { externe: true } : {}) };
      const ligne = (nomTache(tache) || "") + (tache.externe ? " (externe)" : "");
      const nouveauPlanifie = base.planifie ? `${base.planifie}\n${ligne}` : ligne;
      const upsertPayload = {
        week_id: planifSemaine,
        chantier_id: chantierId,
        jour: planifJour,
        planifie: nouveauPlanifie,
        taches: [...(base.taches || []), newTask],
        reel: base.reel || "",
        ouvriers: [...new Set([...(base.ouvriers || []), ...ouvriersTache])],
      };
      const { error } = await supabase.from("planning_cells").upsert(upsertPayload, { onConflict: "week_id,chantier_id,jour" });
      if (error) throw error;
      // Met à jour la date_prevue sur la tâche d'origine. date_prevue = date
      // de DÉBUT : une tâche peut être posée sur plusieurs jours, envoyer un
      // jour de continuation (plus tard) ne recule pas le début.
      const exactDate = getDateFromWeekAndDay(planifSemaine, planifJour);
      const dejaISO = tache.date_prevue ? String(tache.date_prevue).slice(0, 10) : "";
      if (exactDate && (!dejaISO || exactDate < dejaISO)) {
        updateTache(ouvrageId, tache.id, { date_prevue: exactDate });
      }
      setPlanifMsg({ ok: true, txt: `✓ Envoyé dans ${planifSemaine} · ${planifJour}` });
    } catch (e) {
      console.error("envoyerDansPlanning:", e);
      setPlanifMsg({ ok: false, txt: e.message || "Erreur lors de l'envoi." });
    }
    setPlanifSaving(false);
  };
  // Bibliothèque ouvrages (sert au matching à l'import devis)
  const [bibliotheque, setBibliotheque] = useState([]);
  // Liste des ouvrages archivés. État de départ « indisponible » : tant que la
  // lecture n'a pas répondu, on ne masque RIEN. Cacher un ouvrage actif
  // pousserait à le recréer ; montrer un archivé ne coûte rien.
  const [archivesBiblio, setArchivesBiblio] = useState({ disponible: false, ids: [], raison: null });
  // Bibliothèque matériaux (sert à valoriser les materiaux_liens d'un ouvrage)
  const [materiauxBiblio, setMateriauxBiblio] = useState([]);
  // État de la modale d'import (null si fermée)
  // { items: [...], unknownLotHeaders: [...], parsing: bool, error: string|null }
  const [importState, setImportState] = useState(null);

  // Charge les lots (config Admin)
  useEffect(() => { loadLots().then(setLots); }, []);
  // Charge les groupes types (référentiel Admin) : sert à initialiser les
  // groupes de la vue Chronologique. [] tant que le chargement n'est pas fini,
  // pour ne jamais initialiser un chantier avec une liste partielle.
  const [groupesTypes, setGroupesTypes] = useState([]);
  useEffect(() => { loadGroupesTypes().then(setGroupesTypes); }, []);
  // Charge les équipes (référentiel Admin) : sert à proposer l'équipe par
  // défaut sur les groupes de la vue Chronologique.
  const [equipes, setEquipes] = useState([]);
  useEffect(() => { loadEquipes().then(setEquipes); }, []);
  // Charge la bibliothèque d'ouvrages
  useEffect(() => {
    supabase.from("bibliotheque_ratios").select("*").order("libelle")
      .then(({ data }) => setBibliotheque(data || []));
  }, []);
  // Charge la liste des archivés (planning_config, clé dédiée).
  useEffect(() => {
    supabase.from("planning_config").select("value").eq("key", CLE_ARCHIVES_BIBLIOTHEQUE).maybeSingle()
      .then(({ data, error }) => setArchivesBiblio(lireArchivesV1(error, data)));
  }, []);
  // La bibliothèque telle qu'elle est PROPOSÉE à un choix humain : sans les
  // archivés. Un seul consommateur — le sélecteur manuel de la modale
  // d'import, où l'utilisateur désigne lui-même une fiche.
  // NE PAS l'utiliser pour le rapprochement automatique : reconnaître une
  // ligne de devis est une lecture, pas un choix, et une liste amputée y
  // produit des liens FAUX plutôt qu'absents (voir l'appel à parseDevisExcel).
  const bibliothequePourChoix = useMemo(
    () => filtrerPourChoixV1(bibliotheque, archivesBiblio),
    [bibliotheque, archivesBiblio]
  );
  // Charge la bibliothèque matériaux : prix unitaire pour le calcul du coût
  // matériaux à l'import devis, et — depuis l'éditeur de matériaux de la
  // modale d'ouvrage — référence, catégorie et fournisseur, sur lesquels
  // porte la recherche d'ajout. Lecture directe de la table : c'est un écran
  // BUREAU, seul profil à y avoir encore accès (materiaux_bibliotheque_bureau).
  // Plus de 1 000 articles : lecture par tranches (chargerMateriaux.js).
  useEffect(() => {
    chargerTousLesMateriaux("id,nom,unite,prix_unitaire,reference,categorie,fournisseur")
      .then(({ data }) => setMateriauxBiblio(data || []));
  }, []);

  // Mémorise le dernier chantier ouvert
  useEffect(() => {
    if (chantierId) {
      try { localStorage.setItem("phasage_v2_chantier", chantierId); } catch {}
    }
  }, [chantierId]);

  // Charge le phasage du chantier sélectionné. Au passage on normalise les
  // ids : les tâches importées en v1 (ou via devis biblio) n'ont pas
  // toujours de champ `id`. Sans id, tous les updateTache(undefined)
  // matchaient toutes les tâches de l'ouvrage en même temps. On assigne
  // un id manquant ici, et on persiste silencieusement si on a dû en
  // créer (sinon chaque reload réassignerait des ids différents).
  useEffect(() => {
    if (!chantierId) { setPhasage(null); return; }
    let cancelled = false;
    setLoadingPhasage(true);
    // Pas de maybeSingle() : si le chantier porte plusieurs lignes, il renvoie
    // une erreur et l'éditeur reste vide sans rien dire. On ouvre celle qui
    // porte le travail et on signale le doublon dans la console.
    supabase.from("phasages").select("*").eq("chantier_id", chantierId).limit(5)
      .then(({ data: lignes, error }) => {
        if (cancelled) return;
        if (error) console.warn("PhasageV2 load:", error.message);
        if (Array.isArray(lignes) && lignes.length > 1) {
          console.warn(`PhasageV2 : ${lignes.length} phasages pour le chantier ${chantierId} — le plus fourni est ouvert.`);
        }
        const data = choisirPhasage(lignes);
        let mutated = false;
        if (data && Array.isArray(data.ouvrages)) {
          data.ouvrages = data.ouvrages.map(o => {
            const oid = o.id || (() => { mutated = true; return rid(); })();
            let taches = (o.taches || []).map(t => {
              if (t.id) return t;
              mutated = true;
              return { ...t, id: rid() };
            });
            // Backfill heures_vendues : pour un ouvrage importé avant cette
            // fonctionnalité, si l'ouvrage a des heures vendues mais qu'aucune
            // tâche n'en porte encore, on les répartit (ratio → estimées →
            // parts égales). Valeurs exactes ; l'arrondi reste côté planning.
            const heuresDevis = parseFloat(o.heures_devis);
            // Tâches hors devis : ni prises en compte ni servies (travail non vendu).
            const comparablesBF = taches.filter(t => !tacheHorsDevis(t));
            const aucuneVendue = comparablesBF.length > 0 && comparablesBF.every(t => t.heures_vendues == null);
            if (!isNaN(heuresDevis) && aucuneVendue) {
              const parts = repartirHeuresVendues(heuresDevis, taches);
              taches = taches.map((t, i) => ({ ...t, heures_vendues: parts[i] }));
              mutated = true;
            }
            return { ...o, id: oid, taches };
          });
        }
        setPhasage(data || null);
        // Identité connue tout de suite : le state React ne l'est pas encore.
        phasageIdRef.current = data?.id ?? null;
        // Révision de départ du verrouillage optimiste. Sans elle, aucune
        // écriture n'est tentée (cf. phasageSauvegarde.demarrer).
        fileRef.current = avecRevision(fileInitiale(), data?.revision ?? null);
        setConflitInfo(null);
        setLoadingPhasage(false);
        // Si on a assigné de nouveaux ids, on les persiste pour que le
        // prochain chargement parte sur des ids stables.
        if (mutated && data?.id) {
          // Passe par la file versionnée comme toute autre écriture de
          // l'éditeur : aucun chemin de sauvegarde ne reste inconditionnel.
          enregistrer({ ouvrages: data.ouvrages });
        }
      });
    return () => { cancelled = true; };
  }, [chantierId]);

  // Reset des sélections quand on change de chantier
  useEffect(() => { setSelectedLotId(null); setSelectedOuvrageId(null); setRechercheMobile(""); setTacheTrouveeId(null); }, [chantierId]);
  useEffect(() => { setFiltresChantierMobile({ resteAFaire: true, cetteSemaine: false, parPiece: false }); }, [chantierId]);

  // Charge le registre de pointage du chantier (heures réelles + coût MO).
  useEffect(() => {
    if (!chantierId) { setPointages([]); return; }
    let cancelled = false;
    fetchPointages({ chantier_id: chantierId }).then(pts => { if (!cancelled) setPointages(pts); });
    return () => { cancelled = true; };
  }, [chantierId]);
  // Index { tache_id: [pointages] } — pointages "tâche" productifs uniquement.
  const pointagesParTache = indexPointagesParTache(pointages);

  // Charge les comptes rendus (rapports) du chantier, du plus récent au plus ancien.
  useEffect(() => {
    if (!chantierId) { setRapports([]); return; }
    let cancelled = false;
    supabase.from("rapports").select("*").eq("chantier_id", chantierId)
      .order("submitted_at", { ascending: false })
      .then(({ data }) => { if (!cancelled) setRapports(data || []); });
    return () => { cancelled = true; };
  }, [chantierId]);

  // Charge les lignes de commande du chantier (avec le statut de la commande parente).
  const loadCommandeLignes = React.useCallback(async () => {
    if (!chantierId) { setCommandeLignes([]); return; }
    const { data } = await supabase.from("commande_lignes")
      .select("id, libelle, reference, quantite, unite, prix_unitaire, prix_total, materiau_id, lot_id, nature, ouvrage_id, chantier_id, commande:commandes(statut_completude, statut_facturation, fournisseur_nom, doc_numero, doc_type)")
      .eq("chantier_id", chantierId);
    setCommandeLignes(data || []);
  }, [chantierId]);
  useEffect(() => { loadCommandeLignes(); }, [loadCommandeLignes]);

  // Lots « achats terminés » du chantier : leur reste à commander vaut 0.
  const [achatsTermines, setAchatsTermines] = useState([]);
  const loadAchatsTermines = React.useCallback(async () => {
    if (!chantierId) { setAchatsTermines([]); return; }
    const { data } = await chargerAchatsTermines(chantierId);
    setAchatsTermines(data);
  }, [chantierId]);
  useEffect(() => { loadAchatsTermines(); }, [loadAchatsTermines]);

  const ouvrages = phasage?.ouvrages || [];
  const chantier = chantiers.find(c => c.id === chantierId);
  // Chantier sous-traité : vue Liste seule, sans colonne Tâches ni « Préparer
  // le chantier » ; l'avancement se saisit en % par ouvrage. Chantier
  // interne : rien ne change.
  const sousTraite = estSousTraite(chantier);
  // Seuls le mode et le montant comptent pour la finance (mémo stable).
  const chantierFinance = useMemo(() => (chantier ? { mode_execution: chantier.mode_execution, montant_sous_traite_ht: chantier.montant_sous_traite_ht } : null),
    [chantier?.mode_execution, chantier?.montant_sous_traite_ht]);
  useEffect(() => {
    if (!sousTraite) return;
    setViewMode("list");
    setSelectedOuvrageId(null);
    setPreparationOuverte(false);
  }, [sousTraite, chantierId]);

  // ─── CALCULS : une seule passe du module (source de vérité) ──────────────
  // Frais généraux : barème daté de l'Admin (tauxFG) ; projections au taux du jour.
  const reglagesMarges = useReglagesMarges();
  const fin = useMemo(() => computeChantierFinance({
    phasage, pointages, commandeLignes, tauxHoraires, tauxMOPrev, lots,
    tauxFG, aujourdhui: new Date().toISOString().slice(0, 10), achatsTermines,
    seuilsMarges: reglagesMarges.seuilsMarges, derivesHistoriques: reglagesMarges.derivesHistoriques,
    // Chantier sous-traité (tâche 5) : marge prévue = vendu − montant sous-traité.
    chantier: chantierFinance,
  }), [phasage, pointages, commandeLignes, tauxHoraires, tauxMOPrev, lots, tauxFG, achatsTermines, reglagesMarges, chantierFinance]);

  // TOUS les comptes rendus liés à la tâche `t`, du plus récent au plus ancien.
  // On matche par tache_id (tâches créées/planifiées en V2) OU par nom (tâches
  // migrées depuis la V1, dont l'id a été régénéré).
  const rapportsPourTache = (t) => {
    if (!t) return [];
    const noms = textesTache(t).map(n => n.toLowerCase());
    return rapports.filter(r => (r.taches || []).some(x =>
      (x.tache_id && String(x.tache_id) === String(t.id)) ||
      (noms.length > 0 && noms.includes((x.planifie || x.nom || "").trim().toLowerCase()))
    ));
  };

  // Date d'un compte rendu (minuit locale) : date_rapport au format FR
  // « DD/MM/YYYY » (anciens CR) ou ISO (récents), repli sur submitted_at.
  const dateDuRapport = (r) => {
    const s = r.date_rapport;
    if (s) {
      const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
      const d = new Date(s);
      if (!isNaN(d.getTime())) { d.setHours(0, 0, 0, 0); return d; }
    }
    if (r.submitted_at) {
      const d = new Date(r.submitted_at);
      if (!isNaN(d.getTime())) { d.setHours(0, 0, 0, 0); return d; }
    }
    return null;
  };
  // Fenêtre d'exécution RÉELLE d'une tâche d'après ses comptes rendus :
  // { debut, fin } (premier / dernier CR daté) ou null si aucun. Sert aux
  // vues Gantt à placer les tâches réalisées mais jamais datées (pas de
  // date_prevue) au lieu de les laisser dans « Non planifiées ».
  const crWindowPourTache = (t) => {
    const ds = rapportsPourTache(t).map(dateDuRapport).filter(Boolean);
    if (!ds.length) return null;
    const ts = ds.map(d => d.getTime());
    return { debut: new Date(Math.min(...ts)), fin: new Date(Math.max(...ts)) };
  };

  // ─── Panneau "Matériaux & commandes" (ouvrage / lot) ──────────────────────
  const matBiblioById = (() => { const m = {}; materiauxBiblio.forEach(x => { m[String(x.id)] = x; }); return m; })();
  // Lignes de commande rattachées à un lot.
  const lignesDuLot = (lotId) => commandeLignes.filter(l => l.lot_id === lotId);
  // Lignes rattachées à un ouvrage : par ouvrage_id, ou (à défaut) par matériau présent dans ses liens.
  const lignesDeLOuvrage = (o) => commandeLignes.filter(l =>
    l.ouvrage_id === o.id ||
    (!l.ouvrage_id && l.materiau_id && (o.materiaux_liens || []).some(ml => String(ml.materiau_id) === String(l.materiau_id)))
  );
  // Matériaux "prévus de base" d'un ouvrage (depuis materiaux_liens, valorisés via biblio).
  const prevusOuvrage = (o) => (o.materiaux_liens || [])
    .filter(ml => ml && ml.materiau_id != null)
    .map(ml => {
      const m = matBiblioById[String(ml.materiau_id)];
      return { materiau_id: ml.materiau_id, nom: m?.nom || "(matériau inconnu)", unite: m?.unite || "U", prix: parseFloat(m?.prix_unitaire) || 0, quantite: ml.quantite };
    });
  const estCommande = (materiauId, lignes) => materiauId != null && lignes.some(l => String(l.materiau_id) === String(materiauId));
  const statutLigne = (l) => {
    const c = l.commande || {};
    // Engagement (bon de commande / accusé de réception) : jamais dans le coût.
    if (estLigneEngagement(l)) return { label: "Bon de commande · hors coût", color: "#94a3b8" };
    if (c.statut_facturation === "facture") return { label: "Facturé", color: "#22c55e" };
    if (c.statut_completude === "complete") return { label: "Complété", color: "#5b8af5" };
    return { label: "À compléter", color: "#eab308" };
  };

  // Crée une commande (statut à compléter) + sa ligne, liée au lot (+ ouvrage optionnel).
  const ajouterReference = async (lotId, ouvrageId) => {
    const libelle = (refForm.libelle || matBiblioById[String(refForm.materiau_id)]?.nom || "").trim();
    if (!libelle) { return; }
    setRefSaving(true);
    try {
      const q = parseFloat(refForm.quantite) || null;
      const pu = parseFloat(refForm.prix) || null;
      const { data: cmd, error: cErr } = await supabase.from("commandes").insert({
        type_evenement: "commande", doc_type: "bon_commande", numero_en_attente: true,
        montant_ht: (pu != null && q != null) ? +(pu * q).toFixed(2) : pu,
        source: "manuel", statut_completude: "a_completer", statut_facturation: "en_attente_facture",
        notes: "Ajouté depuis Phasage V2",
      }).select("id").single();
      if (cErr || !cmd) throw new Error(cErr?.message || "création commande");
      const { error: lErr } = await supabase.from("commande_lignes").insert({
        commande_id: cmd.id,
        libelle,
        quantite: q,
        unite: refForm.unite || "U",
        prix_unitaire: pu,
        prix_total: (pu != null && q != null) ? +(pu * q).toFixed(2) : null,
        materiau_id: refForm.materiau_id || null,
        chantier_id: chantierId,
        phasage_id: phasage?.id || null,
        lot_id: lotId || null,
        ouvrage_id: ouvrageId || null,
      });
      if (lErr) throw new Error(lErr.message);
      setRefForm({ materiau_id: "", libelle: "", quantite: "", prix: "", unite: "U" });
      await loadCommandeLignes();
    } catch (e) {
      console.error("ajouterReference:", e);
      alert("Erreur lors de l'ajout : " + (e.message || e));
    }
    setRefSaving(false);
  };

  // Rattache (ou détache) une ligne de commande à un ouvrage.
  const affecterLigneOuvrage = async (ligneId, ouvrageId) => {
    await supabase.from("commande_lignes").update({ ouvrage_id: ouvrageId || null }).eq("id", ligneId);
    await loadCommandeLignes();
  };

  // ─── PERSISTANCE ────────────────────────────────────────────────────────
  // Toutes les écritures de cet éditeur passent par ici : une seule requête à
  // la fois, chacune accompagnée de la dernière révision confirmée. Si la
  // ligne a bougé ailleurs — typiquement l'acceptation d'un matériau suggéré —
  // le serveur refuse, RIEN n'est réécrit, et l'auto-save se met en pause.
  const pousserSauvegarde = async () => {
    // L'identité de la ligne se résout AVANT de figer la révision : sinon on
    // vérifie la révision d'une ligne et on écrit dans une autre — c'est ce
    // qui produisait un « conflit » immédiat sans aucune modification
    // externe. ensurePhasage peut faire avancer la révision de la file
    // (adoption ou création) ; demarrer doit donc venir après.
    const p = await ensurePhasage();
    if (!p?.id) { setAutoSaveStatus("error"); return; }

    const depart = demarrer(fileRef.current);
    fileRef.current = depart.etat;
    if (!depart.lot) return;
    const { lot, seq } = depart;
    const revisionAttendue = depart.etat.revision;
    setAutoSaveStatus("saving");
    try {
      const { data, error } = await supabase.rpc("conducteur_sauvegarder_phasage_v2", {
        p_phasage_id: p.id,
        p_revision_attendue: revisionAttendue,
        p_ouvrages: lot.ouvrages ?? null,
        p_plan_travaux: lot.plan_travaux ?? null,
        p_journal: { source: "phasage", dates: { ...datesAvancementRef.current }, ...auteurJournalSousTraite() },
      });
      if (error) {
        console.warn("sauvegarde phasage:", error.message);
        fileRef.current = fileEchec(fileRef.current, seq);
        setAutoSaveStatus("error");
        return;
      }
      if (!data) {            // null = compte non autorisé à écrire
        console.warn("sauvegarde phasage: refusée pour ce compte");
        fileRef.current = fileEchec(fileRef.current, seq);
        setAutoSaveStatus("error");
        return;
      }
      if (data.ok !== true) {
        if (data.code === "conflit") {
          fileRef.current = fileConflit(fileRef.current, seq, data.revision);
          setConflitInfo({ revision: data.revision });
          setBandeauReduit(false);
          setAutoSaveStatus("conflit");
          return;
        }
        console.warn("sauvegarde phasage:", data.code);
        fileRef.current = fileEchec(fileRef.current, seq);
        setAutoSaveStatus("error");
        return;
      }
      fileRef.current = fileSucces(fileRef.current, seq, data.revision);
      if (lot.ouvrages) {
        const sig = signatureAvancements(lot.ouvrages);
        if (sigAvancementsRef.current != null && sig !== sigAvancementsRef.current) planifierRecalculReleve(chantierId);
        sigAvancementsRef.current = sig;
      }
      setAutoSaveStatus(fileRef.current.attente ? "pending" : "saved");
      if (fileRef.current.attente) pousserSauvegarde();   // ce qui s'est accumulé
    } catch (e) {
      console.warn("sauvegarde phasage:", e);
      fileRef.current = fileEchec(fileRef.current, seq);
      setAutoSaveStatus("error");
    }
  };

  // Chantier sous-traité : l'auteur du journal d'avancement est nommé
  // (l'utilisateur connecté). Chantier interne : contexte inchangé (le
  // serveur prend l'e-mail du compte).
  const auteurJournalSousTraite = () => {
    const auteur = sousTraite ? (profil?.nom || profil?.email || null) : null;
    return auteur ? { auteur } : {};
  };

  // Point d'entrée unique de l'éditeur : empiler des champs puis pousser.
  const enregistrer = (champs) => {
    fileRef.current = planifier(fileRef.current, champs);
    if (fileRef.current.conflit) return;    // auto-save suspendu
    setAutoSaveStatus("pending");
    pousserSauvegarde();
  };

  // Donne la ligne phasages du chantier, en la créant SEULEMENT s'il n'en
  // existe aucune. Trois gardes, chacune contre un doublon déjà constaté :
  //   1. la ref d'identité (le state `phasage` peut être périmé) ;
  //   2. une relecture en base avant toute insertion ;
  //   3. une promesse partagée, pour que deux sauvegardes simultanées
  //      n'insèrent pas chacune leur ligne.
  const ensurePhasage = async () => {
    if (phasageIdRef.current) return { id: phasageIdRef.current };
    if (phasage?.id) { phasageIdRef.current = phasage.id; return phasage; }
    if (creationRef.current) return creationRef.current;

    creationRef.current = (async () => {
      const { data: lignes, error: lireErr } = await supabase.from("phasages")
        .select("*").eq("chantier_id", chantierId).limit(5);
      if (lireErr) { console.error("ensurePhasage (relecture) :", lireErr.message); return null; }
      const dejaLa = choisirPhasage(lignes);
      if (dejaLa?.id) {
        // Une ligne existait : on l'adopte au lieu d'en créer une seconde.
        phasageIdRef.current = dejaLa.id;
        setPhasage(dejaLa);
        fileRef.current = avecRevision(fileRef.current, dejaLa.revision ?? 0);
        return dejaLa;
      }
      const { data, error } = await supabase.from("phasages").insert({
        chantier_id: chantierId,
        chantier_nom: chantier?.nom || chantierId,
        ouvrages: [],
      }).select().single();
      if (error) { console.error("ensurePhasage:", error.message); return null; }
      phasageIdRef.current = data.id;
      setPhasage(data);
      // La ligne vient de naître : sa révision est le point de départ du verrou.
      fileRef.current = avecRevision(fileRef.current, data?.revision ?? 0);
      return data;
    })();
    try { return await creationRef.current; }
    finally { creationRef.current = null; }
  };

  // Autosave debounced 800ms : on push tout le tableau ouvrages à chaque
  // modif. Simple et fiable pour la v2 ; le merge collab par id pourra être
  // ajouté plus tard si nécessaire.
  // Garde anti-écrasement : avant d'écrire on relit le distant ; si on
  // s'apprête à supprimer > 50 % des ouvrages alors que le distant en
  // a plus de 2, on demande confirmation. Évite qu'un state local périmé
  // (V2 n'a pas de sub realtime, donc il ne sait pas si V1 a modifié) ne
  // wipe le travail d'un collègue.
  const scheduleSave = (ouvragesNext) => {
    setAutoSaveStatus("pending");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      setAutoSaveStatus("saving");
      const p = await ensurePhasage();
      if (!p?.id) { setAutoSaveStatus("error"); return; }
      const { data: remote } = await supabase.from("phasages")
        .select("ouvrages").eq("id", p.id).maybeSingle();
      const remoteO = Array.isArray(remote?.ouvrages) ? remote.ouvrages.length : 0;
      const nextO   = Array.isArray(ouvragesNext) ? ouvragesNext.length : 0;
      const ok = confirmPerteMassive({
        label: "Ouvrages",
        avant: remoteO,
        apres: nextO,
        seuilMin: 2,
        contexte: "Sauvegarde du phasage : on s'apprête à écraser le distant par un état plus réduit.",
      });
      if (!ok) {
        setAutoSaveStatus("error");
        // Resynchronise depuis le distant pour stopper le ping-pong
        const { data: full } = await supabase.from("phasages")
          .select("*").eq("id", p.id).maybeSingle();
        if (full) setPhasage(full);
        return;
      }
      enregistrer({ ouvrages: ouvragesNext });
    }, 800);
  };

  const updateOuvrages = (next) => {
    // Écritures groupées en cours (grouperEcritures) : on retient l'état,
    // une seule mise à jour (donc une seule sauvegarde) à la fin.
    if (groupeEcrituresRef.current) { groupeEcrituresRef.current.ouvrages = next; return; }
    setPhasage(p => ({ ...(p || { chantier_id: chantierId }), ouvrages: next }));
    scheduleSave(next);
  };
  // Projet v2, tâche 3 (plusieurs tâches d'un coup, téléphone) : appelle les
  // fonctions d'écriture habituelles (majAvancementTache, toggleOuvrier,
  // updateTache) pour chaque tâche choisie. Chacune repart de l'état laissé
  // par la précédente (ouvragesCourants) au lieu de l'état du dernier rendu,
  // et le tout aboutit à UNE mise à jour du phasage. Hors groupe,
  // ouvragesCourants() est exactement `ouvrages` : rien ne change.
  const ouvragesCourants = () => (groupeEcrituresRef.current ? groupeEcrituresRef.current.ouvrages : ouvrages);
  const grouperEcritures = (ecrire) => {
    const groupe = { ouvrages };
    groupeEcrituresRef.current = groupe;
    try { ecrire(); } finally { groupeEcrituresRef.current = null; }
    if (groupe.ouvrages !== ouvrages) updateOuvrages(groupe.ouvrages);
  };

  // ─── TÂCHES HORS DEVIS (étape 4) ─────────────────────────────────────────
  // Cas A : les pointages passent d'abord sur la tâche existante, puis la
  // tâche hors devis quitte le phasage. Avenant / cas A / cas B : le relevé
  // journalier est recalculé depuis le premier jour déclaré de la tâche.
  const tauxFGJour = React.useCallback((d) => tauxFGALaDateCF(tauxFG, d), [tauxFG]);
  const appliquerHorsDevis = async (next, extra = {}) => {
    if (extra.pointages) {
      const { de, vers } = extra.pointages;
      const { error } = await supabase.from("pointages").update({ tache_id: vers })
        .eq("chantier_id", chantierId).eq("tache_id", de);
      if (error) {
        console.error("Réaffectation des pointages :", error.message);
        alert("Les heures n'ont pas pu être réaffectées : rien n'a été modifié. Réessayez.");
        return false;
      }
      setPointages(pts => pts.map(p => (String(p.tache_id) === String(de) ? { ...p, tache_id: vers } : p)));
    }
    updateOuvrages(next);
    if (extra.recalculerDepuis) demanderRecalculReleve({ chantierId, date: extra.recalculerDepuis });
    return true;
  };
  const resumeHorsDevis = useMemo(() => syntheseHorsDevisChantierV2({
    ouvrages: phasage?.ouvrages || [], pointages, tauxFG: tauxFGJour, aujourdHui: new Date().toISOString().slice(0, 10),
  }), [phasage, pointages, tauxFGJour]);

  // ─── CRUD OUVRAGES ──────────────────────────────────────────────────────
  const createOuvrage = (lotId) => {
    const newO = {
      id: rid(),
      libelle: "",
      lot_id: lotId === "_orphans" ? null : lotId,
      heures_devis: null,
      quantite: null,
      unite: "U",
      prix_ht: null,
      cout_materiaux: null,
      taches: [],
    };
    const next = [...ouvrages, newO];
    updateOuvrages(next);
    setSelectedOuvrageId(newO.id);
    // Ouvre directement la modale d'édition pour le nouveau
    setEditingOuvrageId(newO.id);
  };

  const updateOuvrage = (id, patch) => {
    updateOuvrages(ouvrages.map(o => o.id === id ? { ...o, ...patch } : o));
  };

  // Met à jour les heures PRÉVUES de l'ouvrage (champ heures_devis) ET les
  // redistribue sur ses tâches (selon leur ratio, à défaut leurs heures
  // estimées, à défaut à parts égales). Saisie manuelle : marquée comme telle
  // (heures_prevues_source "manuel") ; elle fait foi partout et n'est JAMAIS
  // écrasée par un report de la bibliothèque (décision du 29/10/2026).
  // Les heures du devis Excel restent dans heures_devis_origine.
  const setOuvrageHeuresDevis = (id, value) => {
    updateOuvrages(ouvrages.map(o => {
      if (o.id !== id) return o;
      const parts = repartirHeuresVendues(value, o.taches || []);
      const taches = (o.taches || []).map((t, i) => ({ ...t, heures_vendues: parts[i] }));
      const origine = Object.prototype.hasOwnProperty.call(o, "heures_devis_origine")
        ? {} : { heures_devis_origine: o.heures_devis ?? null };
      return { ...o, ...origine, heures_devis: value, heures_prevues_source: SOURCE_PREVUES_MANUEL, taches };
    }));
  };

  // Déplace un ouvrage vers un lot (drag & drop). lotId === null => "Sans lot".
  const moveOuvrageToLot = (ouvrageId, lotId) => {
    const o = ouvrages.find(x => x.id === ouvrageId);
    if (!o || o.lot_id === lotId) return;
    updateOuvrage(ouvrageId, { lot_id: lotId });
  };

  const deleteOuvrage = (id) => {
    const o = ouvrages.find(x => x.id === id);
    if (!o) return;
    if (!window.confirm(`Supprimer l'ouvrage « ${o.libelle || "sans libellé"} » et toutes ses tâches ?`)) return;
    updateOuvrages(ouvrages.filter(x => x.id !== id));
    if (selectedOuvrageId === id) setSelectedOuvrageId(null);
  };

  // ─── CRUD TÂCHES ────────────────────────────────────────────────────────
  const createTache = (ouvrageId) => {
    const newT = { id: rid(), nom: "", ratio: null, heures_estimees: null, heures_vendues: null, heures_reelles: null, avancement: 0, ouvriers: [] };
    // Une tâche ajoutée en cours de chantier (typiquement remontée par un
    // compte rendu) doit entrer dans la vue Chrono comme si elle avait été là
    // au semis : sans `chrono_groupe_id`, l'adaptateur du moteur ne peut plus
    // résoudre son groupe métier ni son pool HARD, et la tâche est exclue de
    // la planification. Même règle que `buildChronoInitFromGroupesTypes`,
    // jamais de groupe deviné : si le lot n'est rattaché à aucun groupe type,
    // la tâche reste « à classer » et c'est visible.
    const ouvrageCible = ouvrages.find(o => o.id === ouvrageId) || null;
    const affectation = affectationChronoNouvelleTacheV1({
      tache: newT, ouvrage: ouvrageCible, ouvrages, chronoGroupes, groupesTypes,
    });
    const tacheCreee = affectation ? { ...newT, ...affectation } : newT;
    updateOuvrages(ouvrages.map(o => o.id === ouvrageId
      ? { ...o, taches: [...(o.taches || []), tacheCreee] }
      : o));
    setEditingTache({ ouvrageId, tacheId: newT.id });
  };

  // Toggle un ouvrier dans le tableau ouvriers d'une tâche (multi-select).
  const toggleOuvrier = (ouvrageId, tacheId, nom) => {
    updateOuvrages(ouvragesCourants().map(o => o.id === ouvrageId
      ? { ...o, taches: (o.taches || []).map(t => {
          if (t.id !== tacheId) return t;
          const list = Array.isArray(t.ouvriers) ? [...t.ouvriers] : [];
          const idx = list.indexOf(nom);
          if (idx >= 0) list.splice(idx, 1); else list.push(nom);
          return { ...t, ouvriers: list };
        }) }
      : o));
  };

  // Initiales pour les badges ouvriers (2 lettres max) : même règle que la
  // recherche par ouvrier du téléphone (rechercheTachesPhasage.mjs).
  const initiales = initialesOuvrier;

  // Liaisons vers le module (mêmes noms et signatures qu'avant : le reste du
  // composant est inchangé). Le registre indexé et les taux sont pré-liés.
  const tachePointages = (t) => cfTachePointages(t, pointagesParTache);
  const tacheHeuresReelles = (t) => cfTacheHeuresReelles(t, pointagesParTache);
  const tachePointagesParOuvrier = (t) => cfTachePointagesParOuvrier(t, pointagesParTache);
  const heuresReellesOuvrage = (o) => cfHeuresReellesOuvrage(o, pointagesParTache);
  // Comparaisons au vendu : sans les tâches hors devis (affichées à part).
  const heuresComparablesOuvrage = (o) => cfHeuresComparablesOuvrage(o, pointagesParTache);
  const heuresHorsDevisOuvrage = (o) => cfHeuresHorsDevisOuvrage(o, pointagesParTache);
  const heuresReellesLot = (lotId) => fin.lots.find(l => l.id === lotId)?.heuresReelles || 0;
  const heuresVenduesLot = (lotId) => fin.lots.find(l => l.id === lotId)?.heuresVendues || 0;

  // Scalaires chantier — calculés une seule fois par computeChantierFinance.
  const {
    prixHTChantier, heuresVenduesChantier, heuresReellesTotalChantier,
    coutMOTotalChantier, coutMatChantier, commandesPrevChantier,
    moPrevChantier, tauxMOPrevEff, fgChantier,
    margePrevChantier, margePrevPctChantier,
    repriseHeures, repriseTaux, repriseCout,
    heuresComparablesChantier,
  } = fin.brut;
  const trajetStats   = { heures: fin.brut.trajetHeures,   cout: fin.brut.trajetCout };
  const indirectStats = { heures: fin.brut.indirectHeures, cout: fin.brut.indirectCout };
  // Recharge les champs locaux depuis meta uniquement quand on change de chantier
  // (pas à chaque saveMeta, sinon on écraserait la frappe en cours).
  useEffect(() => {
    const m = phasage?.plan_travaux?.meta || {};
    setRepriseHInput(m.reprise_heures ?? "");
    setRepriseTInput(m.reprise_taux ?? "");
  }, [phasage?.id]);

  // Heures ventilées PAR MOIS / PAR OUVRIER (module) + mois en cours (horloge,
  // donc côté UI). Le détail par mois reste accessible via la modale.
  const heuresParMois = useMemo(() => cfHeuresParMois(pointages), [pointages]);
  const heuresTotalTousMois = useMemo(() => heuresParMois.reduce((s, m) => s + m.heures, 0), [heuresParMois]);
  const moisCourant = useMemo(() => {
    const d = new Date();
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    return { k, label, heures: heuresParMois.find(m => m.mois === k)?.heures || 0 };
  }, [heuresParMois]);

  const fmtEur = (n) => eur(n);
  // Date de référence des infobulles <Donnee> (« à date du ... ») — horloge
  // côté UI, jamais dans le module.
  const todayRefISO = new Date().toISOString().slice(0, 10);

  // ─── SUIVI DIRECTION (scalaires stockés dans plan_travaux.meta) ─────────
  // Compatibilité v1 : on lit/écrit dans phasage.plan_travaux.meta avec les
  // mêmes clés. La v1 PlanTravaux continue de fonctionner si on bascule.
  const meta = phasage?.plan_travaux?.meta || {};
  const margeCible  = fin.meta.margeCible;
  const seuilPrime  = fin.meta.seuilPrime;
  const primeChant  = fin.meta.prime;
  // Sauvegarde des meta dans plan_travaux. Le reste de plan_travaux est
  // conservé (les tâches v1 par phase, etc.).
  // CRITIQUE : on relit plan_travaux depuis la DB AVANT d'écrire, pas depuis
  // le state React. Sans sub realtime en V2, le state local peut être
  // périmé si V1 a modifié plan_travaux entretemps — et écrire l'ancien
  // state wiperait tout le travail V1 (incident du 2026-06-03).
  // Renvoie false si rien n'a pu être mis en file (pas de phasage, relecture
  // en échec, sauvegarde en pause pour conflit), true sinon.
  const saveMeta = async (patch) => {
    if (!chantierId) return false;
    const p = await ensurePhasage();
    if (!p?.id) return false;
    const { data: fresh, error: fetchErr } = await supabase.from("phasages")
      .select("plan_travaux").eq("id", p.id).maybeSingle();
    if (fetchErr) { console.warn("saveMeta fetch:", fetchErr.message); return false; }
    const currentPlan = fresh?.plan_travaux || {};
    const newMeta = { ...(currentPlan.meta || {}), ...patch };
    const newPlan = { ...currentPlan, meta: newMeta };
    setPhasage(prev => ({ ...prev, plan_travaux: newPlan }));
    enregistrer({ plan_travaux: newPlan });
    return !fileRef.current.conflit;
  };

  // Saisie des champs « Suivi direction » : chaque frappe déclenchait un
  // saveMeta (aller-retour réseau qui relit puis réécrit tout plan_travaux).
  // Les réponses revenaient dans le désordre et remettaient dans le champ la
  // valeur d'une frappe précédente — le nombre « revenait en arrière ».
  // On garde donc la frappe en local (texte brut, pour pouvoir taper « 12.5 »)
  // et on n'écrit qu'une fois la saisie retombée.
  const [metaDraft, setMetaDraft] = useState({});     // champ -> texte en cours
  const metaSaveTimers = useRef({});

  const champMeta = (champ) => metaDraft[champ] ?? (meta[champ] ?? "");

  const majChampMeta = (champ, texte) => {
    setMetaDraft(d => ({ ...d, [champ]: texte }));
    if (metaSaveTimers.current[champ]) clearTimeout(metaSaveTimers.current[champ]);
    metaSaveTimers.current[champ] = setTimeout(async () => {
      delete metaSaveTimers.current[champ];
      await saveMeta({ [champ]: texte === "" ? null : parseFloat(texte) });
      setMetaDraft(d => {
        // Une frappe est repartie entre-temps : on laisse la main au brouillon.
        if (metaSaveTimers.current[champ]) return d;
        const n = { ...d }; delete n[champ]; return n;
      });
    }, 600);
  };

  // Reprise : on écrit TOUJOURS les deux champs ensemble (une seule écriture),
  // pour qu'aucun ne puisse effacer l'autre en cas de saisie rapide.
  const saveReprise = () => saveMeta({
    reprise_heures: repriseHInput === "" ? null : parseFloat(repriseHInput),
    reprise_taux:   repriseTInput === "" ? null : parseFloat(repriseTInput),
  });

  // ─── PRÉVISIONNEL : chargement (1×/chantier) + sauvegarde debounced ──────
  // On charge depuis meta.previsionnel une seule fois par chantier (une fois
  // le phasage résolu), pour ne pas écraser une édition en cours quand
  // saveMeta re-set le state phasage.
  useEffect(() => {
    if (!chantierId) { setPrev(null); prevLoadedRef.current = null; return; }
    if (loadingPhasage) return;
    if (prevLoadedRef.current === chantierId) return;
    setPrev(normalizePrevisionnel(phasage?.plan_travaux?.meta?.previsionnel));
    prevLoadedRef.current = chantierId;
  }, [chantierId, loadingPhasage, phasage]);

  const updatePrev = (updater) => {
    setPrev(cur => {
      const base = cur || defaultPrevisionnel();
      const next = typeof updater === "function" ? updater(base) : updater;
      setAutoSaveStatus("pending");
      if (prevSaveTimerRef.current) clearTimeout(prevSaveTimerRef.current);
      prevSaveTimerRef.current = setTimeout(async () => {
        setAutoSaveStatus("saving");
        try { await saveMeta({ previsionnel: next }); setAutoSaveStatus("saved"); }
        catch (e) { setAutoSaveStatus("error"); console.warn("save previsionnel:", e?.message || e); }
      }, 800);
      return next;
    });
  };

  // Groupes chrono avec leurs bornes de dates (min/max des date_prevue) et
  // leur couleur — sert à la génération auto des blocs ET à la frise
  // horizontale « Vue d'ensemble » du PDF prévisionnel.
  const groupesPourPrevisionnel = () => {
    const toutesTaches = ouvrages.flatMap(o => o?.taches || []);
    return chronoGroupes
      .slice().sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
      .map(g => {
        const taches = toutesTaches.filter(t => t.chrono_groupe_id === g.id);
        if (taches.length === 0) return null;
        const dates = taches.map(t => (t.date_prevue || "").slice(0, 10)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
        return { nom: g.nom || "", debut: dates[0] || "", fin: dates[dates.length - 1] || "", ordre: g.ordre ?? 0, couleur: g.couleur || "#5b8af5" };
      })
      .filter(Boolean);
  };

  // Génère les blocs du prévisionnel depuis les groupes chrono déjà planifiés
  // (bornes des date_prevue) — module partagé previsionnelDoc. Remplace les
  // blocs existants (après confirmation) ; sous-titre et mention de bas de
  // page sont conservés, la livraison est recalculée depuis le planning.
  const genererPrevisionnelAuto = () => {
    const auto = blocsAutoDepuisGroupes(groupesPourPrevisionnel());
    if (auto.nbDates === 0) {
      alert("Aucun groupe de tâches daté sur ce chantier. Planifie les tâches (vue Chronologique ou Planning) puis regénère.");
      return;
    }
    const cur = normalizePrevisionnel(prev);
    if ((cur.blocs || []).length > 0 &&
      !window.confirm("Remplacer les étapes actuelles du prévisionnel par celles générées depuis le planning ?")) return;
    updatePrev(c => ({
      ...c,
      blocs: auto.blocs,
      livraison_mois: auto.livraison_mois,
      livraison_annee: auto.livraison_annee,
    }));
  };

  // Chantier sous-traité : % saisi sur un ouvrage. Le module pur l'écrit dans
  // les tâches (tâche gérée « Réalisé par le sous-traitant », ou tâches déjà
  // présentes) ; la sauvegarde habituelle et le journal d'avancement font le
  // reste, à la date choisie sur la ligne de l'ouvrage (aujourd'hui par
  // défaut, modifiable comme dans le phasage classique).
  const saisirAvancementSousTraite = (ouvrageId, valeur) => {
    const r = appliquerAvancementSaisiDansListe(ouvrages, ouvrageId, valeur);
    if (!r.modifie) return;
    const jour = dateOuvrageSousTraite(ouvrageId);
    const dates = { ...datesAvancementRef.current };
    r.tachesModifiees.forEach(id => { dates[String(id)] = jour; });
    datesAvancementRef.current = dates;
    setDatesAvancement(dates);
    updateOuvrages(r.ouvrages);
  };

  // Date de réalisation choisie pour un ouvrage d'un chantier sous-traité.
  // Changer la date après avoir bougé le % (avant l'enregistrement) la
  // reporte sur les tâches de l'ouvrage déjà datées par cette saisie.
  const [datesOuvragesSousTraite, setDatesOuvragesSousTraite] = useState({});
  const dateOuvrageSousTraite = (ouvrageId) =>
    datesOuvragesSousTraite[String(ouvrageId)] || new Date().toISOString().slice(0, 10);
  const choisirDateOuvrageSousTraite = (ouvrageId, date) => {
    if (!date) return;
    setDatesOuvragesSousTraite(d => ({ ...d, [String(ouvrageId)]: date }));
    const o = ouvrages.find(x => x.id === ouvrageId);
    const dates = { ...datesAvancementRef.current };
    let change = false;
    (o?.taches || []).forEach(t => { if (dates[String(t.id)]) { dates[String(t.id)] = date; change = true; } });
    if (change) { datesAvancementRef.current = dates; setDatesAvancement(dates); }
  };

  const updateTache = (ouvrageId, tacheId, patch) => {
    updateOuvrages(ouvragesCourants().map(o => o.id === ouvrageId
      ? { ...o, taches: (o.taches || []).map(t => t.id === tacheId ? { ...t, ...patch } : t) }
      : o));
  };

  // Date de réalisation d'un changement d'avancement saisi ici : préremplie
  // avec le dernier jour où la tâche a été pointée (sinon aujourd'hui),
  // modifiable — c'est la date que le journal retiendra.
  const aujourdhuiISO = () => new Date().toISOString().slice(0, 10);
  const dateAvancementDefaut = (t) => {
    const auj = aujourdhuiISO();
    const d = tachePointages(t).reduce((m, p) => {
      const x = String(p.date || "").slice(0, 10);
      return x && x <= auj && (!m || x > m) ? x : m;
    }, null);
    return d || auj;
  };
  const dateAvancementTache = (t) => datesAvancement[String(t.id)] || dateAvancementDefaut(t);
  const choisirDateAvancement = (t, date) => {
    const next = { ...datesAvancementRef.current, [String(t.id)]: date };
    datesAvancementRef.current = next;
    setDatesAvancement(next);
  };
  const majAvancementTache = (ouvrageId, t, n) => {
    // La date affichée est figée pour cette modification (envoyée au serveur).
    choisirDateAvancement(t, dateAvancementTache(t));
    updateTache(ouvrageId, t.id, { avancement: Math.max(0, Math.min(100, n || 0)) });
  };
  const champDateAvancement = (t, style = {}) => (
    <input type="date" value={dateAvancementTache(t)} max={aujourdhuiISO()}
      onClick={e => e.stopPropagation()}
      onChange={e => { if (e.target.value) choisirDateAvancement(t, e.target.value); }}
      title="Date à laquelle cet avancement a été réalisé (journal d'avancement)"
      style={{ padding: "3px 6px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
        background: T.fieldBg || T.card, color: T.textSub, fontSize: FONT.xs.size, fontFamily: "inherit", outline: "none", ...style }}/>
  );

  // Tâche suivie en quantité : suivi (cumul = point de départ + quantités
  // validées du registre) et modification qui recalcule l'avancement d'une
  // tâche déjà « allumée » (sinon l'avancement reste saisi en %).
  const suiviQte = (t, o) => etatSuivi(t, o, { validee: sommeQuantitesValidees(tachePointages(t)) });
  const updateTacheQte = (o, t, patch) => {
    const av = avancementRecalcule({ ...t, ...patch }, o, sommeQuantitesValidees(tachePointages(t)));
    updateTache(o.id, t.id, av == null ? patch : { ...patch, avancement: av });
  };
  // Correction de l'avancement d'une tâche allumée, malgré les quantités des
  // comptes rendus : le point de départ devient la correction qui donne cet
  // avancement (négatif si les comptes rendus en ont trop déclaré). Les
  // pointages ne sont pas touchés et les comptes rendus suivants s'ajoutent.
  const corrigerAvancementQte = (o, t, n) => {
    const av = Math.max(0, Math.min(100, n || 0));
    const sq = suiviQte(t, o);
    choisirDateAvancement(t, dateAvancementTache(t));
    updateTacheQte(o, t, {
      quantite_reprise: repriseCorrigee({ avancement: av, quantite: sq.quantite, validee: sq.validee }),
      quantite_terminee: av >= 100 ? (t.quantite_terminee || true) : null,
    });
  };

  // Supprimer une tâche qui portait un % de la répartition rééquilibre les
  // autres pour retomber à 100 % (retirerTacheRepartition).
  const deleteTache = (ouvrageId, tacheId) => {
    updateOuvrages(ouvrages.map(o => o.id === ouvrageId ? retirerTacheRepartition(o, tacheId) : o));
  };
  // Enregistre une répartition en % (refusée si le total n'est pas 100 %).
  const enregistrerRepartition = (ouvrageId, lignes) => {
    const o = ouvrages.find(x => x.id === ouvrageId);
    if (!o) return false;
    const r = appliquerRepartition(o, lignes);
    if (!r.ok) { alert(r.raison); return false; }
    updateOuvrages(ouvrages.map(x => (x.id === ouvrageId ? r.ouvrage : x)));
    return true;
  };

  // ─── VUE CHRONOLOGIQUE ────────────────────────────────────────────────────
  // Groupes de tâches personnalisés (libres), stockés dans meta.chrono_groupes
  // ([{ id, nom, couleur, ordre, groupe_type_id? }] — groupe_type_id présent
  // quand le groupe a été semé depuis un groupe type : il permet de retrouver
  // l'équipe par défaut). Chaque tâche porte chrono_groupe_id +
  // chrono_ordre (dans ouvrages[].taches). La date reste date_prevue (partagée
  // avec le Gantt). Ordre/affectation → applyChrono ; date → updateTache.
  const chronoGroupes = Array.isArray(phasage?.plan_travaux?.meta?.chrono_groupes)
    ? phasage.plan_travaux.meta.chrono_groupes : [];
  const setChronoGroupes = (next) => saveMeta({ chrono_groupes: next });
  // Jalons de la vue chronologique ([{ id, nom, date, groupe_id, ordre }]).
  // Ce sont des repères (livraison, réception…) intercalés entre les tâches
  // d'un groupe. Ordonnés avec les tâches via le même index `ordre`.
  const chronoJalons = Array.isArray(phasage?.plan_travaux?.meta?.chrono_jalons)
    ? phasage.plan_travaux.meta.chrono_jalons : [];
  const setChronoJalons = (next) => saveMeta({ chrono_jalons: next });
  // Écriture COMBINÉE groupes + jalons en UN SEUL saveMeta. Indispensable :
  // saveMeta relit la DB avant d'écrire (non debouncé) — deux appels dans le
  // même tick se perdent mutuellement un patch. Même principe que saveReprise.
  const setChronoGroupesEtJalons = (g, j) => saveMeta({ chrono_groupes: g, chrono_jalons: j });
  // Applique en un seul passage un lot d'affectations
  // { [tacheId]: { groupe_id, ordre } } sur les tâches concernées.
  const applyChrono = (assignments) => {
    updateOuvrages(ouvrages.map(o => ({
      ...o,
      taches: (o.taches || []).map(t =>
        assignments[t.id]
          ? { ...t, chrono_groupe_id: assignments[t.id].groupe_id, chrono_ordre: assignments[t.id].ordre }
          : t),
    })));
  };
  // Applique en un seul passage un patch libre par tâche
  // { [tacheId]: { …champs } } — utilisé pour dater/décaler un groupe entier.
  const patchTaches = (patchesById) => {
    updateOuvrages(ouvrages.map(o => ({
      ...o,
      taches: (o.taches || []).map(t => patchesById[t.id] ? { ...t, ...patchesById[t.id] } : t),
    })));
  };

  // ── Écriture GARDÉE des prédécesseurs (Point 4a) ─────────────────────────
  // patchMap : { [tacheId]: string[] | null } — tableau = explicite ([] =
  // parallèle libre), null = revenir au chaînage par défaut. Refuse l'écriture
  // si elle créerait un cycle (message avec la boucle), sinon UN SEUL
  // patchTaches. Le chaînage par défaut n'est JAMAIS écrit en base.
  const appliquerPredecesseurs = (patchMap) => {
    const cycle = cycleApresPatch(ouvrages, chronoGroupes, patchMap);
    if (cycle) {
      const nomDe = (id) => {
        for (const o of ouvrages) { const t = (o.taches || []).find(x => String(x.id) === String(id)); if (t) return nomTache(t) || "(sans nom)"; }
        return "(tâche supprimée)";
      };
      alert(`Impossible : cela créerait une boucle de dépendances :\n${[...cycle, cycle[0]].map(nomDe).join(" → ")}\n\nRien n'a été modifié.`);
      return false;
    }
    patchTaches(Object.fromEntries(
      Object.entries(patchMap).map(([id, v]) => [id, { predecesseurs: Array.isArray(v) ? v : null }])
    ));
    return true;
  };

  // ─── Semis de la vue Chrono depuis les GROUPES TYPES (référentiel Admin) ─
  // Un phasage est « vierge côté chrono » quand il n'a AUCUN groupe et
  // qu'aucune tâche ne porte d'affectation. Dans ce cas le semis s'applique
  // sans confirmation (auto à l'ouverture de la vue si des tâches existent,
  // ou via le bouton). Un phasage qui a déjà des groupes n'est JAMAIS
  // retouché sans action explicite : le bouton demande alors quoi faire
  // (ajouter les groupes types manquants — défaut — ou tout remplacer).
  const chronoVierge = chronoGroupes.length === 0 &&
    !ouvrages.some(o => (o.taches || []).some(t => t.chrono_groupe_id));
  const normNom = (s) => (s || "").toString().trim().toLowerCase()
    .normalize("NFD").replace(/\p{Diacritic}/gu, "");
  // Groupes types absents du chantier : ni liés (groupe_type_id) ni homonymes.
  const gtManquants = groupesTypes.filter(gt =>
    !chronoGroupes.some(g => g.groupe_type_id === gt.id || normNom(g.nom) === normNom(gt.nom)));
  const initChronoDepuisGroupesTypes = (mode) => {
    if (groupesTypes.length === 0) return;
    if (mode === "remplacer" || chronoVierge) {
      const init = buildChronoInitFromGroupesTypes(ouvrages, groupesTypes, rid);
      if (!init) return;
      // Reclasse TOUTES les tâches : celles dont le lot n'est rattaché à
      // aucun groupe type repassent « à classer » (l'ancien groupe disparaît).
      const assignments = { ...init.assignments };
      ouvrages.forEach(o => (o.taches || []).forEach(t => {
        if (!assignments[t.id]) assignments[t.id] = { groupe_id: null, ordre: 0 };
      }));
      // Les jalons étaient accrochés aux anciens groupes → supprimés aussi
      // (même règle que la suppression manuelle d'un groupe), et chaque
      // nouveau groupe reçoit son jalon de contrôle. UNE seule écriture
      // (l'ancien couple setChronoJalons + setChronoGroupes se perdait un
      // patch : race du read-before-write de saveMeta).
      setChronoGroupesEtJalons(init.groupes, completerJalonsControle(init.groupes, [], rid) || []);
      applyChrono(assignments);
      return;
    }
    // mode "ajouter" (défaut) : complète sans toucher à l'existant. Un groupe
    // homonyme pas encore lié adopte le lien groupe_type_id ; les groupes
    // types absents sont créés vides à leur rang d'exécution. Les groupes,
    // affectations et jalons existants ne bougent pas.
    const next = chronoGroupes.map(g => {
      if (g.groupe_type_id) return g;
      const gt = groupesTypes.find(x => normNom(x.nom) === normNom(g.nom));
      return gt ? { ...g, groupe_type_id: gt.id } : g;
    });
    const crees = groupesTypes
      .filter(gt => !next.some(g => g.groupe_type_id === gt.id))
      .map(gt => ({ id: rid(), nom: gt.nom, couleur: gt.couleur, ordre: gt.ordre ?? 0, groupe_type_id: gt.id }));
    const adoptes = next.some((g, i) => g !== chronoGroupes[i]);
    if (!crees.length && !adoptes) return;
    const tousGroupes = [...next, ...crees];
    // Jalons de contrôle des groupes créés (et rattrapage des manquants),
    // dans la MÊME écriture que les groupes (race saveMeta sinon).
    const nextJalons = completerJalonsControle(tousGroupes, chronoJalons, rid);
    if (nextJalons) setChronoGroupesEtJalons(tousGroupes, nextJalons);
    else setChronoGroupes(tousGroupes);
  };
  // ─── Rattrapage des tâches ajoutées après le semis chrono ────────────────
  // Une tâche créée après l'initialisation de la vue Chrono — typiquement
  // remontée par un compte rendu — n'a jamais reçu de `chrono_groupe_id` et
  // reste invisible au moteur de planification. `createTache` affecte
  // désormais le groupe à la création ; ce rattrapage traite le stock existant.
  // Il n'affecte QUE les tâches sans groupe : rien de déjà classé ne bouge.
  const affectationsRattrapage = useMemo(
    () => rattraperAffectationsChronoV1({ ouvrages, chronoGroupes, groupesTypes }),
    [ouvrages, chronoGroupes, groupesTypes]);
  const nbTachesARattraper = Object.keys(affectationsRattrapage).length;
  // Tâches sans groupe que la règle du lot ne sait PAS classer : leur lot n'est
  // rattaché à aucun groupe type. À afficher telles quelles — une impossibilité
  // doit rester visible plutôt que d'être comblée par une heuristique.
  const nbTachesNonClassables = useMemo(
    () => ouvrages.reduce((n, o) => n + (o.taches || []).filter(
      t => t?.id && !t.chrono_groupe_id && !affectationsRattrapage[t.id]).length, 0),
    [ouvrages, affectationsRattrapage]);
  const rattraperChrono = () => {
    if (nbTachesARattraper === 0) return;
    applyChrono(affectationsRattrapage);
  };

  // ─── Équipe par défaut d'un groupe chrono ─────────────────────────────────
  // Résolution : groupe.groupe_type_id → groupe type → equipe_id → équipe.
  // Renvoie null ou { equipe, noms, prioritaires } : `noms` = les OUVRIERS
  // PRIORITAIRES du groupe type s'ils sont définis (ex : Peinture → Margaux,
  // pas Davy), sinon toute l'équipe disponible. Toujours proposé, jamais imposé.
  const propositionPourGroupe = (g) => {
    if (!g?.groupe_type_id) return null;
    const gt = groupesTypes.find(x => x.id === g.groupe_type_id);
    if (!gt?.equipe_id) return null;
    const equipe = equipes.find(e => e.id === gt.equipe_id);
    if (!equipe) return null;
    const dispo = membresEquipe(equipe); // filtre déjà les date_dispo futures
    const prios = (gt.ouvriers_prio || []).filter(p => dispo.includes(p));
    return { equipe, noms: prios.length ? prios : dispo, prioritaires: prios.length > 0 };
  };
  // Pré-remplit taches[].ouvriers des tâches du groupe avec les ouvriers
  // proposés. mode "ajouter" : complète sans retirer les ouvriers déjà
  // saisis ; mode "remplacer" : écrase (après confirmation côté UI). Passe
  // par patchTaches — le même mécanisme que le reste de la vue chrono — et le
  // flux vers le planning reste envoyerDansPlanning, qui lit taches[].ouvriers
  // à l'envoi : aucun second chemin.
  const affecterOuvriersAuGroupe = (groupeId, noms, mode) => {
    if (!noms?.length) return;
    const patch = {};
    ouvrages.forEach(o => (o.taches || []).forEach(t => {
      if (t.chrono_groupe_id !== groupeId) return;
      const actuels = Array.isArray(t.ouvriers) ? t.ouvriers : [];
      const next = mode === "remplacer" ? noms : [...actuels, ...noms.filter(n => !actuels.includes(n))];
      if (next.length !== actuels.length || next.some((n, i) => n !== actuels[i])) patch[t.id] = { ouvriers: next };
    }));
    if (Object.keys(patch).length) patchTaches(patch);
  };
  // Marque (ou démarque) les tâches d'un groupe comme réalisées par un
  // PRESTATAIRE EXTERNE (équipe externe: true). Le marqueur `externe` est un
  // simple repère : on n'ajoute AUCUN ouvrier interne, donc pas d'heures
  // internes ni d'effectif interne — les calculs existants ne voient rien.
  const marquerGroupeExterne = (groupeId, on) => {
    const patch = {};
    ouvrages.forEach(o => (o.taches || []).forEach(t => {
      if (t.chrono_groupe_id !== groupeId) return;
      if (!!t.externe !== !!on) patch[t.id] = { externe: !!on };
    }));
    if (Object.keys(patch).length) patchTaches(patch);
  };

  // Semis automatique d'un phasage vierge qui a des tâches, une seule
  // application par chantier.
  //
  // Ce semis était conditionné à `viewMode === "chrono"` : il ne partait que si
  // quelqu'un OUVRAIT la vue Chrono. Un phasage dont personne n'avait ouvert
  // cet écran n'était donc jamais classé, et tout son travail restait invisible
  // au moteur de planification — sans que rien ne le signale : il manquait
  // simplement des heures dans le planning. Constaté le 22/09/2026 : 291 h sur
  // 7 chantiers. La condition d'écran est retirée, le classement part au
  // chargement du phasage quel que soit l'onglet affiché. Toutes les autres
  // protections sont conservées.
  const chronoAutoGenRef = useRef(null);
  useEffect(() => {
    if (loadingPhasage || !chantierId) return;
    // Anti-course au changement de chantier : dans le commit où chantierId
    // vient de changer, `phasage` (donc `ouvrages`) est encore celui de
    // l'ancien chantier et loadingPhasage capturé vaut encore false. On
    // n'agit que si le phasage chargé appartient bien au chantier courant.
    if (phasage?.chantier_id !== chantierId) return;
    if (groupesTypes.length === 0) return; // référentiel pas encore chargé
    if (!chronoVierge) return;
    if (!ouvrages.some(o => (o.taches || []).length > 0)) return;
    if (chronoAutoGenRef.current === chantierId) return;
    chronoAutoGenRef.current = chantierId;
    initChronoDepuisGroupesTypes("init");
  }, [loadingPhasage, chantierId, phasage, chronoVierge, ouvrages, groupesTypes]);

  // Rattrapage automatique des phasages DÉJÀ semés. Le semis ci-dessus ne
  // traite que les phasages vierges ; un phasage déjà classé qui a reçu des
  // tâches ensuite (compte rendu d'ouvrier, ajout manuel) gardait son stock
  // « à classer » jusqu'à ce que quelqu'un pense à cliquer sur le bouton.
  // Mêmes protections que le semis, plus un garde par ref : `applyChrono`
  // réécrit `ouvrages`, ce qui relance ce même effet — sans le ref on
  // bouclerait écriture → rendu → écriture.
  //
  // Ne classe QUE les tâches sans groupe, et les range en fin de groupe
  // (`rattraperAffectationsChronoV1`) : rien de déjà classé ne bouge, rien ne
  // s'intercale devant du travail séquencé. Les tâches dont le lot n'est
  // rattaché à aucun groupe type ne sont PAS classées d'office — elles restent
  // comptées à part par `nbTachesNonClassables`, et cette impossibilité reste
  // visible à l'écran.
  const chronoRattrapageRef = useRef(null);
  useEffect(() => {
    if (loadingPhasage || !chantierId) return;
    if (phasage?.chantier_id !== chantierId) return;   // anti-course, cf. semis
    if (groupesTypes.length === 0) return;             // référentiel pas encore chargé
    if (chronoVierge) return;                          // cas traité par le semis
    if (nbTachesARattraper === 0) return;
    if (chronoRattrapageRef.current === chantierId) return;
    chronoRattrapageRef.current = chantierId;
    rattraperChrono();
  }, [loadingPhasage, chantierId, phasage, chronoVierge, groupesTypes, nbTachesARattraper]);

  // Contrôles & réserves du chantier (Point 2 b) : alimentent le badge d'état
  // des groupes de la vue chrono. Rechargés à la fermeture de l'écran de
  // contrôle (controleVersion). Tables absentes (SQL pas lancé) → listes
  // vides, badge simplement absent : jamais bloquant.
  const [controlesChantier, setControlesChantier] = useState([]);
  const [reservesChantier, setReservesChantier] = useState([]);
  const [controleVersion, setControleVersion] = useState(0);
  useEffect(() => {
    if (!chantierId) { setControlesChantier([]); setReservesChantier([]); return; }
    let actif = true;
    (async () => {
      const [rc, rr] = await Promise.all([
        supabase.from("controles_groupe")
          .select("id, groupe_id, date_controle, nb_taches, nb_conformes")
          .eq("chantier_id", chantierId),
        supabase.from("reserves")
          .select("id, groupe_id, controle_id, statut, created_at, levee_le")
          .eq("chantier_id", chantierId),
      ]);
      if (!actif) return;
      setControlesChantier(rc.error ? [] : (rc.data || []));
      setReservesChantier(rr.error ? [] : (rr.data || []));
    })();
    return () => { actif = false; };
  }, [chantierId, controleVersion]);

  // Rattrapage Point 2 b : garantit à chaque groupe déjà existant son jalon
  // de contrôle. Ajout SEUL (rien d'autre ne bouge), une seule écriture, une
  // seule fois par chantier chargé — la garde est posée AVANT l'écriture car
  // chaque saveMeta fait changer `phasage` et relancerait l'effet.
  const controleBackfillRef = useRef(null);
  useEffect(() => {
    if (loadingPhasage || !chantierId) return;
    if (phasage?.chantier_id !== chantierId) return; // anti-course au changement de chantier
    if (controleBackfillRef.current === chantierId) return;
    controleBackfillRef.current = chantierId;
    const next = completerJalonsControle(chronoGroupes, chronoJalons, rid);
    if (next) setChronoJalons(next);
  }, [loadingPhasage, chantierId, phasage]);

  // Déplace une tâche vers un autre ouvrage (réparation des tâches atterries
  // dans « Divers / hors devis »). La tâche garde son id : ses pointages
  // (heures réelles + coût) suivent automatiquement. On ne touche pas aux
  // heures vendues (elles vivent au niveau ouvrage). Retourne true si déplacé.
  const moveTacheToOuvrage = (fromOuvrageId, tacheId, toOuvrageId) => {
    if (!toOuvrageId || fromOuvrageId === toOuvrageId) return false;
    const from = ouvrages.find(o => o.id === fromOuvrageId);
    const tache = from?.taches?.find(t => t.id === tacheId);
    if (!tache) return false;
    updateOuvrages(ouvrages.map(o => {
      if (o.id === fromOuvrageId) return { ...o, taches: (o.taches || []).filter(t => t.id !== tacheId) };
      if (o.id === toOuvrageId)   return { ...o, taches: [...(o.taches || []), tache] };
      return o;
    }));
    return true;
  };

  // ─── IMPORT DEVIS ───────────────────────────────────────────────────────
  const onFilePicked = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportState({ items: [], unknownLotHeaders: [], parsing: true, error: null });
    try {
      // RAPPROCHEMENT AUTOMATIQUE : bibliothèque COMPLÈTE, archivés compris.
      // Reconnaître une ligne n'est pas un choix. Avec la liste filtrée, une
      // ligne dont le code désigne exactement un ouvrage archivé ne le trouvait
      // plus, et le repli par similarité de libellé la rattachait
      // SILENCIEUSEMENT à un ouvrage voisin — pire qu'une absence de lien.
      // Les ids archivés ne restreignent rien : ils posent `matchArchive` sur
      // la ligne, que l'aperçu signale pour que l'utilisateur tranche.
      const { items, unknownLotHeaders } = await parseDevisExcel(
        file, lots, bibliotheque, archivesBiblio.disponible ? archivesBiblio.ids : []
      );
      // Lignes du (des) chiffrage(s) rattaché(s) à ce chantier : une ligne
      // AJUSTÉE dans le Chiffrage (heures, matériaux) donne ses valeurs à
      // l'import, à la place de celles de la bibliothèque (ajustementPourImport).
      const chiffrage = await chargerLignesChiffrageChantier(chantierId);
      setImportState({ items, unknownLotHeaders, parsing: false, error: null, lignesChiffrage: chiffrage.lignes, erreurChiffrage: chiffrage.erreur });
    } catch (err) {
      console.error("Parsing devis:", err);
      setImportState({ items: [], unknownLotHeaders: [], parsing: false, error: err.message || "Impossible de lire le fichier." });
    }
    // Reset input pour permettre re-import du même fichier après cancel
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Lignes de chiffrage rattachées au chantier (chantier_projets). Une erreur
  // de lecture n'empêche pas l'import : elle est signalée dans l'aperçu.
  async function chargerLignesChiffrageChantier(idChantier) {
    if (!idChantier) return { lignes: [], erreur: null };
    const { data: liens, error: e1 } = await supabase.from("chantier_projets").select("projet_id").eq("chantier_id", idChantier);
    if (e1) return { lignes: [], erreur: e1.message };
    const ids = (liens || []).map(l => l.projet_id).filter(Boolean);
    if (ids.length === 0) return { lignes: [], erreur: null };
    const { data, error } = await supabase.from("profero_ouvrages_selectionnes")
      .select("id, projet_id, bibliotheque_id, item, quantite, zone, calcul_detail, ajustements_ligne").in("projet_id", ids);
    return { lignes: data || [], erreur: error ? error.message : null };
  }

  const updateImportItem = (key, patch) => {
    setImportState(s => ({ ...s, items: s.items.map(it => it._key === key ? { ...it, ...patch } : it) }));
  };
  const toggleAllImport = (val) => {
    setImportState(s => ({ ...s, items: s.items.map(it => ({ ...it, selectionne: val })) }));
  };

  const confirmImport = () => {
    if (!importState) return;
    const selected = importState.items.filter(it => it.selectionne);
    if (selected.length === 0) { setImportState(null); return; }
    const importedAt = new Date().toISOString();

    const newOuvrages = selected.map(it => {
      const isV2 = !!it.match && estOuvrageV2(it.match);
      const ref = isV2 ? normaliserOuvrageV2(it.match) : it.match;
      // Ligne ajustée dans le Chiffrage : ses heures / unité et ses matériaux
      // remplacent ceux de la bibliothèque (sinon : comportement d'avant).
      const ajChiffrage = ref ? ajustementPourImport({ bibliothequeId: ref.id, libelle: it.libelle, quantite: it.quantite }, importState.lignesChiffrage || []) : { statut: "aucune" };
      const depuisChiffrage = ajChiffrage.statut === "ajustee";
      const cadence = depuisChiffrage ? ajChiffrage.heuresUnitaires : (parseFloat(ref?.cadence) || null);
      const heuresEstimees = cadence && it.quantite ? parseFloat((cadence * it.quantite).toFixed(2)) : null;
      const sousTaches = ref?.sous_taches || [];
      const sumRatios = sousTaches.reduce((sum, st) => sum + (parseFloat(st.ratio) || 0), 0);
      // Heures prévues : cadence × quantité ; sans cadence, heures du devis.
      const heuresDevis = heuresEstimees != null ? heuresEstimees : parseFloat(it.heures);
      const resolveChronoGroupId = (groupeTypeId) =>
        chronoGroupes.find(g => String(g.groupe_type_id || "") === String(groupeTypeId || ""))?.id || null;

      let taches;
      if (isV2) {
        // Le constructeur V2 conserve l'identité source, le groupe d'exécution,
        // les dépendances riches et projette les HARD dans predecesseurs pour
        // rester compatible avec rang.js. La répartition des heures conserve la
        // règle historique : ratio normalisé par la somme réellement saisie.
        taches = construireTachesDepuisOuvrageV2(ref, {
          makeTaskId: rid,
          resolveChronoGroupId,
          heuresTotales: null,
        }).map(t => {
          const ratio = parseFloat(t.ratio) || 0;
          const part = (sumRatios > 0 && ratio > 0) ? ratio / sumRatios : null;
          return {
            ...t,
            heures_estimees: (heuresEstimees != null && part != null)
              ? parseFloat((heuresEstimees * part).toFixed(2)) : null,
            heures_vendues: (!isNaN(heuresDevis) && part != null)
              ? parseFloat((heuresDevis * part).toFixed(2)) : null,
          };
        });
      } else {
        // Compatibilité stricte des ouvrages historiques : ancien chemin inchangé.
        taches = sousTaches.map(st => {
          const ratio = parseFloat(st.ratio) || 0;
          const part = (sumRatios > 0 && ratio > 0) ? ratio / sumRatios : null;
          return {
            id: rid(),
            nom: st.nom || "",
            ratio,
            heures_estimees: (heuresEstimees != null && part != null)
              ? parseFloat((heuresEstimees * part).toFixed(2)) : null,
            heures_vendues: (!isNaN(heuresDevis) && part != null)
              ? parseFloat((heuresDevis * part).toFixed(2)) : null,
            avancement: 0,
          };
        });
      }

      const liens = (depuisChiffrage ? ajChiffrage.materiauxLiens : (ref?.materiaux_liens || []))
        .filter(ml => ml && ml.materiau_id != null)
        .map(ml => ({
          materiau_id: ml.materiau_id,
          quantite: ml.quantite == null ? null : parseFloat(ml.quantite),
        }));
      const qOuvrage = parseFloat(it.quantite) || 0;
      const coutMatParUnite = liens.reduce((sum, ml) => {
        const m = materiauxBiblio.find(x => x.id === ml.materiau_id);
        return sum + (parseFloat(m?.prix_unitaire) || 0) * (parseFloat(ml.quantite) || 0);
      }, 0);
      const coutMateriaux = liens.length > 0 && qOuvrage > 0
        ? parseFloat((coutMatParUnite * qOuvrage).toFixed(2))
        : null;

      const codeOuvrage = isV2
        ? (ref?.code_ouvrage || codeOuvrageDepuisLibelle(it.libelle) || null)
        : null;
      const biblioRef = isV2 ? {
        id: ref?.id || null,
        code_ouvrage: codeOuvrage,
        planning_model_version: PLANNING_MODEL_VERSION,
        importe_le: importedAt,
        sous_taches: (ref?.sous_taches || []).map(st => ({
          id: st.id || null,
          groupe_type_id: st.groupe_type_id || null,
          dependance_mode: st.dependance_mode || "sequence",
          predecesseur_ids: Array.isArray(st.predecesseur_ids) ? st.predecesseur_ids : [],
          delai_min_calendaire: parseFloat(st.delai_min_calendaire) || 0,
          unite_delai: st.unite_delai || "heures",
        })),
      } : null;

      return {
        id: rid(),
        libelle: it.libelle,
        lot_id: it.lot_id || null,
        heures_devis: heuresEstimees != null ? heuresEstimees : it.heures,
        heures_devis_origine: it.heures ?? null,   // heures du devis Excel, pour information
        heures_prevues_source: heuresEstimees != null ? SOURCE_PREVUES_BIBLIOTHEQUE : SOURCE_PREVUES_DEVIS,
        quantite: it.quantite,
        unite: it.unite || "U",
        prix_ht: it.prix_ht,
        heures_estimees: heuresEstimees,
        bibliotheque_id: ref?.id || null,
        materiaux_liens: liens,
        // Heures / matériaux repris d'une ligne AJUSTÉE du chiffrage (traçabilité)
        ...(depuisChiffrage ? { ajuste_depuis_chiffrage: { ligne_id: ajChiffrage.ligne?.id ?? null, projet_id: ajChiffrage.ligne?.projet_id ?? null, heures_unitaires: ajChiffrage.heuresUnitaires, importe_le: importedAt } } : {}),
        ...(coutMateriaux != null ? { cout_materiaux: coutMateriaux } : {}),
        ...(isV2 ? {
          code_ouvrage: codeOuvrage,
          planning_model_version: PLANNING_MODEL_VERSION,
          bibliotheque_ref: biblioRef,
        } : {}),
        taches,
      };
    });
    updateOuvrages([...ouvrages, ...newOuvrages]);
    setImportState(null);
  };

  // Comptes pour les badges
  const countByLot = lots.reduce((acc, l) => {
    acc[l.id] = ouvrages.filter(o => o.lot_id === l.id).length;
    return acc;
  }, {});
  const orphans = ouvrages.filter(o => !o.lot_id || !lots.some(l => l.id === o.lot_id)).length;

  // ─── AVANCEMENT : liaisons vers le module (mêmes noms qu'avant) ──────────
  // avancementOuvrage / avancementOuvrageDetail / avancementTacheDetail sont
  // importés tels quels ; les fonctions par lot / chantier sont pré-liées.
  const ouvragesDuLot = (lotId) => cfOuvragesDuLot(ouvrages, lots, lotId);
  const avancementLot = (lotId) => fin.lots.find(l => l.id === lotId)?.avancement || 0;
  const avancementLotDetail = (lotId) => cfAvancementLotDetail(ouvrages, lots, lotId);
  const avancementChantier = fin.brut.avancementChantier;
  const avancementChantierDetail = cfAvancementChantierDetail(ouvrages);

  const ouvragesLot = selectedLotId
    ? ouvrages.filter(o => (selectedLotId === "_orphans"
        ? (!o.lot_id || !lots.some(l => l.id === o.lot_id))
        : o.lot_id === selectedLotId))
    : [];
  const selectedOuvrage = ouvrages.find(o => o.id === selectedOuvrageId) || null;
  const pieces = piecesDuPhasage(phasage?.plan_travaux?.meta);
  const nomPiece = new Map(pieces.map(p => [p.id, p.nom]));
  const setPieces = (next) => saveMeta({ pieces: next });
  const supprimerPieceChantier = (id) => {
    setPieces(pieces.filter(p => p.id !== id));
    if (ouvrages.some(o => (o.taches || []).some(t => t.piece_id === id))) updateOuvrages(detacherPiece(ouvrages, id));
    if (pieceFiltre === id) setPieceFiltre("");
  };
  const basculerSelection = (id) => setSelectionTaches(prev => {
    const n = new Set(prev || []); const k = String(id);
    if (n.has(k)) n.delete(k); else n.add(k);
    return n;
  });
  const rattacherSelection = (pieceId) => {
    updateOuvrages(rattacherTaches(ouvrages, [...(selectionTaches || [])], pieceId));
    setSelectionTaches(null);
  };
  // ── Téléphone, projet v2 tâche 3 : plusieurs tâches d'un coup. Le choix
  // des tâches et les messages viennent du module pur selectionMobile ;
  // l'écriture, des fonctions habituelles (majAvancementTache, toggleOuvrier,
  // updateTache, rattacherSelection), regroupées en UNE sauvegarde
  // (grouperEcritures). Aucune règle nouvelle.
  // Appui long (~500 ms) sur une ligne : entre dans le mode et coche la
  // tâche ; annulé si le doigt bouge (défilement) ou se lève avant.
  const debutAppuiLigne = (e, t) => {
    const a = appuiLongRef.current;
    clearTimeout(a.minuteur);
    a.minuteur = null;
    a.declenche = false;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    a.depart = { x: e.clientX, y: e.clientY };
    a.minuteur = setTimeout(() => {
      a.minuteur = null;
      a.declenche = true;
      // Le doigt relevé produira un « clic » ; le bandeau qui apparaît a pu
      // décaler ce qui est sous le doigt (pastille, autre ligne) : ce clic-là
      // est ignoré, où qu'il tombe.
      document.addEventListener("click", avalerClicAppuiLong, true);
      setSaisieMobileTacheId(null);
      setSelectionTaches(prev => ajouterChoix(prev, t.id));
    }, DELAI_APPUI_LONG_MS);
  };
  const avalerClicAppuiLong = (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    oublierClicAppuiLong();
  };
  const oublierClicAppuiLong = () => {
    appuiLongRef.current.declenche = false;
    document.removeEventListener("click", avalerClicAppuiLong, true);
  };
  const suiviAppuiLigne = (e) => {
    const a = appuiLongRef.current;
    if (a.minuteur && appuiDeplace(a.depart, { x: e.clientX, y: e.clientY })) { clearTimeout(a.minuteur); a.minuteur = null; }
  };
  const finAppuiLigne = () => {
    const a = appuiLongRef.current;
    clearTimeout(a.minuteur);
    a.minuteur = null;
    // Après un appui long, le clic arrive juste après le doigt relevé ; s'il
    // ne vient pas (navigateur qui le supprime), on cesse de l'attendre.
    if (a.declenche) setTimeout(oublierClicAppuiLong, 400);
  };
  const fermerSelection = () => setSelectionTaches(null);
  // Tâches choisies + « suivie en quantités ? » : même condition que la
  // feuille « mise à jour rapide » (MODE_QUANTITE et allumée).
  const entreesChoisies = () => tachesChoisies(ouvrages, selectionTaches).map(e => {
    const sq = suiviQte(e.tache, e.ouvrage);
    return { ...e, enQuantite: sq.mode === MODE_QUANTITE && sq.allumee };
  });
  const avancementSelection = (pct) => {
    const { cibles, exclues } = cibleAvancement(entreesChoisies());
    grouperEcritures(() => cibles.forEach(e => majAvancementTache(e.ouvrageId, e.tache, pct)));
    setMessageSelection({ texte: messageAvancement({ n: cibles.length, pct, exclues: exclues.length }), alerte: exclues.length > 0 });
    fermerSelection();
  };
  // Ajouter un ouvrier : toggleOuvrier seulement là où il n'est pas encore
  // (jamais de retrait, y compris des ouvriers venus du registre de pointage).
  const ouvrierSelection = (nom) => {
    const { cibles, deja } = cibleOuvrier(entreesChoisies(), nom);
    grouperEcritures(() => cibles.forEach(e => toggleOuvrier(e.ouvrageId, e.tache.id, nom)));
    setMessageSelection({ texte: messageOuvrier({ nom, n: cibles.length, deja: deja.length }) });
    fermerSelection();
  };
  // Planifier une date : la date prévue de la tâche (date_prevue), écrite
  // comme le champ date de la vue Chronologique (updateTache). N'envoie rien
  // dans le planning de la semaine (fenêtre « Modifier tout »).
  const dateSelectionTaches = (dateISO) => {
    if (!dateISO) return;
    const entrees = entreesChoisies();
    grouperEcritures(() => entrees.forEach(e => updateTache(e.ouvrageId, e.tache.id, { date_prevue: dateISO })));
    setMessageSelection({ texte: messageDate({ n: entrees.length, dateISO }) });
    fermerSelection();
  };
  const pieceSelection = (pieceId) => {
    const n = tachesChoisies(ouvrages, selectionTaches).length;
    rattacherSelection(pieceId);
    setMessageSelection({ texte: messagePiece({ n, nomPiece: pieceId ? (nomPiece.get(pieceId) || "?") : null }) });
  };
  const appliquerDuplication = (ouvrageId, tacheId, nouvelles) => {
    updateOuvrages(ouvrages.map(o => o.id !== ouvrageId ? o : {
      ...o, taches: (o.taches || []).flatMap(t => (t.id === tacheId ? nouvelles : [t])),
    }));
    setDuplication(null);
  };
  // Colonne Tâches : filtre et regroupement par pièce.
  const blocTachesParPiece = (liste, rendre) => {
    const visibles = filtrerParPiece(liste, pieceFiltre, pieces);
    if (visibles.length === 0) return emptyColMsg("Aucune tâche pour cette pièce");
    if (!grouperPieces || pieces.length === 0) return visibles.map(rendre);
    return grouperParPiece(visibles, pieces).map(g => (
      <React.Fragment key={g.id}>
        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: .5, textTransform: "uppercase", color: T.textMuted, margin: "8px 2px 4px" }}>
          {g.nom} · {g.taches.length}
        </div>
        {g.taches.map(rendre)}
      </React.Fragment>
    ));
  };
  const taches = selectedOuvrage?.taches || [];

  // ── Styles ──────────────────────────────────────────────────────────────
  const colHeader = {
    padding: "10px 14px",
    borderBottom: `1px solid ${T.border}`,
    background: T.surface,
    display: "flex", alignItems: "center", gap: 8,
    fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase",
    color: T.textMuted,
    flexShrink: 0,
  };
  const colBody = { flex: 1, overflowY: "auto", padding: "10px 10px" };
  const emptyColMsg = (label) => (
    <div style={{ padding: 24, textAlign: "center", color: T.textMuted, fontSize: FONT.xs.size + 1, fontStyle: "italic" }}>
      {label}
    </div>
  );
  const addBtn = {
    marginLeft: "auto",
    display: "inline-flex", alignItems: "center", gap: 4,
    padding: "4px 9px", borderRadius: RADIUS.sm + 2,
    border: "none", background: acc.accent, color: acc.onAccent,
    fontSize: 10, fontWeight: 800, letterSpacing: .5, textTransform: "uppercase",
    cursor: "pointer", fontFamily: "inherit",
  };
  const iconBtnDanger = {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    width: 26, height: 26, borderRadius: RADIUS.sm,
    background: "transparent", border: `1px solid transparent`,
    color: "#e15a5a", cursor: "pointer",
    transition: "all .12s",
  };
  // ── Téléphone : navigation Lots › Ouvrages › Tâches (projet « Phasage
  // utilisable sur téléphone », tâche 4). Un seul panneau à la fois (classes
  // show-* d'App.jsx) ; ces éléments n'existent que sur téléphone. Ils ne
  // font que changer la sélection (setSelectedLotId / setSelectedOuvrageId),
  // exactement comme les anciens petits boutons « ‹ Lots » / « ‹ Ouvrages ».
  // Projet v2, tâche 2 : sur téléphone (hors chantier sous-traité), le niveau
  // « Ouvrages d'un lot » disparaît — le niveau de départ est la liste de tout
  // le chantier (lots et leurs ouvrages). Ordinateur et sous-traité : inchangés.
  const chantierSurUnEcran = isMobile && !sousTraite;
  const niveauMobile = selectedOuvrageId && !sousTraite ? "taches" : selectedLotId && !chantierSurUnEcran ? "ouvrages" : "lots";
  const rechercheMobileActive = isMobile && niveauMobile !== "taches" && !sousTraite && rechercheMobile.trim() !== "";
  const allerAuxLots = () => { setSelectedLotId(null); setSelectedOuvrageId(null); };
  const allerAuxOuvrages = () => setSelectedOuvrageId(null);
  const remonterUnNiveau = () => (niveauMobile === "taches" ? allerAuxOuvrages() : allerAuxLots());
  const btnMobile = {
    minHeight: 44, padding: "0 14px", borderRadius: RADIUS.md,
    border: `1px solid ${T.border}`, background: T.card, color: T.text,
    fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer",
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
  };
  const barreCheminMobile = () => {
    // Liste de tout le chantier : rien au-dessus, la recherche est en haut.
    if (chantierSurUnEcran && niveauMobile === "lots") return null;
    const nomLot = selectedLotId === "_orphans" ? "Sans lot" : (lots.find(l => l.id === selectedLotId)?.label || "Lot");
    const nomOuvrage = selectedOuvrage ? (libelleOuvrage(selectedOuvrage) || "(sans libellé)") : "";
    const etapes = [{ cle: "lots", label: chantierSurUnEcran ? "Chantier" : "Lots", aller: allerAuxLots }];
    if (niveauMobile !== "lots") etapes.push({ cle: "lot", label: nomLot, aller: allerAuxOuvrages });
    if (niveauMobile === "taches") etapes.push({ cle: "ouvrage", label: nomOuvrage, aller: null });
    return (
      <nav className="p2-chemin-mobile" aria-label="Chemin dans le phasage" style={{
        position: "sticky", top: 0, zIndex: 5, flexShrink: 0,
        display: "flex", alignItems: "center", gap: 2, minHeight: 52, padding: "4px 8px 4px 4px",
        background: T.surface, borderBottom: `1px solid ${T.border}`,
      }}>
        {niveauMobile !== "lots" && (
          <button type="button" data-chemin-mobile="retour" onClick={remonterUnNiveau}
            aria-label={chantierSurUnEcran ? "Revenir à la liste du chantier" : niveauMobile === "taches" ? "Remonter aux ouvrages" : "Remonter aux lots"}
            title={chantierSurUnEcran ? "Revenir à la liste du chantier" : niveauMobile === "taches" ? "Remonter aux ouvrages" : "Remonter aux lots"}
            style={{ flexShrink: 0, width: 44, height: 44, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
              background: "transparent", border: "none", borderRadius: RADIUS.md, color: T.text, cursor: "pointer" }}>
            <Icon as={ChevronLeft} size={24}/>
          </button>
        )}
        <ol style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0, listStyle: "none", margin: 0,
          padding: niveauMobile === "lots" ? "0 0 0 10px" : 0 }}>
          {etapes.map((e, i) => {
            const courant = i === etapes.length - 1;
            return (
              <li key={e.cle} style={{ display: "flex", alignItems: "center", minWidth: 0, flex: e.cle === "lots" ? "0 0 auto" : "0 1 auto" }}>
                {i > 0 && <span aria-hidden="true" style={{ fontSize: 15, color: T.textMuted, padding: "0 2px", flexShrink: 0 }}>›</span>}
                {courant ? (
                  <span data-chemin-mobile={e.cle} aria-current="page" title={e.label} style={{
                    minHeight: 44, display: "inline-flex", alignItems: "center", minWidth: 0, padding: "0 4px",
                    fontSize: 15, fontWeight: 800, color: T.text }}>
                    <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.label}</span>
                  </span>
                ) : (
                  <button type="button" data-chemin-mobile={e.cle} onClick={e.aller} title={e.label} style={{
                    minHeight: 44, display: "inline-flex", alignItems: "center", minWidth: 0, padding: "0 6px",
                    background: "transparent", border: "none", borderRadius: RADIUS.sm, cursor: "pointer",
                    fontFamily: "inherit", fontSize: 15, fontWeight: 700, color: acc.accent, textDecoration: "underline", textUnderlineOffset: 3 }}>
                    <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.label}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        {/* Projet v2, tâche 3 (décision du 17/12/2026) : au niveau Tâches, le
            bandeau d'avancement du chantier n'est plus affiché sur téléphone ;
            l'avancement de l'ouvrage ouvert est rappelé ici, même calcul que
            sa ligne dans la liste du chantier (avancementOuvrage). */}
        {niveauMobile === "taches" && selectedOuvrage && (() => {
          const avO = (selectedOuvrage.taches || []).length > 0 ? avancementOuvrage(selectedOuvrage) : 0;
          return (
            <span data-chemin-mobile="avancement" title="Avancement de l'ouvrage" aria-label={`Avancement de l'ouvrage : ${avO} %`}
              style={{ flexShrink: 0, paddingLeft: 6, fontSize: 15, fontWeight: 800, whiteSpace: "nowrap",
                color: avO >= 100 ? "#22c55e" : T.textSub }}>
              {avO} %
            </span>
          );
        })()}
      </nav>
    );
  };
  const blocRechercheMobile = () => (
    <div className="p2-recherche-mobile" style={{ flexShrink: 0, padding: "8px 10px 4px" }}>
      <label style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <Icon as={Search} size={18} color={T.textMuted} style={{ position: "absolute", left: 12, pointerEvents: "none" }}/>
        <input type="search" value={rechercheMobile} onChange={e => setRechercheMobile(e.target.value)}
          placeholder="Tâche, pièce ou ouvrier…" aria-label="Chercher une tâche, une pièce ou un ouvrier"
          enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
          style={{ width: "100%", minHeight: 44, fontSize: 16, padding: "0 46px 0 38px", borderRadius: RADIUS.md,
            border: `1px solid ${T.border}`, background: T.fieldBg || T.card, color: T.text, fontFamily: "inherit", outline: "none" }}/>
        {rechercheMobile && (
          <button type="button" onClick={() => setRechercheMobile("")} aria-label="Effacer la recherche" title="Effacer la recherche"
            style={{ position: "absolute", right: 0, width: 44, height: 44, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
              background: "transparent", border: "none", color: T.textMuted, cursor: "pointer" }}>
            <Icon as={X} size={18}/>
          </button>
        )}
      </label>
      {/* Pastilles de filtre de la liste du chantier (v2, tâche 2). */}
      {chantierSurUnEcran && !rechercheMobileActive && (
        <div data-filtres-chantier-mobile="" style={{ display: "flex", gap: 6, marginTop: 8, overflowX: "auto" }}>
          {[["resteAFaire", "Reste à faire"], ["cetteSemaine", "Cette semaine"], ["parPiece", "Par pièce"]].map(([cle, label]) => {
            const actif = !!filtresChantierMobile[cle];
            return (
              <button key={cle} type="button" data-filtre-chantier-mobile={cle} aria-pressed={actif}
                onClick={() => setFiltresChantierMobile(f => ({ ...f, [cle]: !f[cle] }))}
                style={{ flexShrink: 0, minHeight: 44, padding: "0 14px", borderRadius: 22, cursor: "pointer", fontFamily: "inherit",
                  fontSize: 15, fontWeight: 700, whiteSpace: "nowrap",
                  border: actif ? "none" : `1px solid ${T.border}`, background: actif ? acc.accent : T.card, color: actif ? acc.onAccent : T.text }}>
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
  // Toucher un résultat : on ouvre son lot et son ouvrage, la tâche est
  // défilée jusqu'à l'écran et soulignée, et sa feuille « mise à jour rapide »
  // (tâche 3) s'ouvre. Si le filtre par pièce la cachait, il est remis à
  // « Toutes les pièces » pour qu'elle soit bien visible.
  const ouvrirResultatRecherche = (r) => {
    setSelectedLotId(r.lotId);
    setSelectedOuvrageId(r.ouvrageId);
    if (pieceFiltre && filtrerParPiece([r.tache], pieceFiltre, pieces).length === 0) setPieceFiltre("");
    setRechercheMobile("");
    // Ouvrage dense (v2, tâche 1) : la tâche trouvée doit être à l'écran —
    // vue normale, et tâches finies dépliées si c'en est une.
    setFiltreDense(null);
    if (avancementLigne(r.tache) >= 100 && !finiesDepliees) changerFiniesDepliees(true);
    setTacheTrouveeId(r.tacheId);
    setSaisieMobileTacheId(r.tacheId);
  };
  // Recherche unique (v2, tâche 2) : tâches par leur nom, pièces (→ leurs
  // tâches) et ouvriers par nom ou initiales (→ leurs tâches), en groupes.
  const resultatsRechercheMobile = () => {
    const res = rechercherPhasage(ouvrages, lots, pieces, rechercheMobile);
    const titreGroupe = (txt, cle) => (
      <div key={cle} data-recherche-mobile="groupe" style={{ fontSize: 15, fontWeight: 800, color: T.text, padding: "10px 2px 6px" }}>{txt}</div>
    );
    const ligneResultat = (r, prefixe) => (
      <button key={`${prefixe}:${r.ouvrageId}:${r.tacheId}`} type="button" data-recherche-mobile="resultat" onClick={() => ouvrirResultatRecherche(r)}
        style={{ display: "block", width: "100%", minHeight: 56, margin: "0 0 8px", padding: "10px 12px", textAlign: "left",
          borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: T.card, color: T.text,
          fontFamily: "inherit", cursor: "pointer" }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>{r.nom}</span>
        <span style={{ display: "block", fontSize: 15, color: T.textSub, lineHeight: 1.3, marginTop: 2 }}>{r.lot} › {r.ouvrage}</span>
      </button>
    );
    const reste = (total, rendus) => (total > rendus ? (
      <div style={{ fontSize: 15, color: T.textSub, padding: "4px 2px" }}>
        … et {total - rendus} autre{total - rendus > 1 ? "s" : ""} : précisez la recherche.
      </div>
    ) : null);
    const nbT = (n) => `${n} tâche${n > 1 ? "s" : ""}`;
    return (
      <div className="p2-col-corps" data-recherche-mobile="resultats" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 10px 16px" }}>
        {res.total === 0 ? (
          <div role="status" data-recherche-mobile="aucune" style={{ padding: "28px 12px", textAlign: "center", fontSize: 15, color: T.textSub, lineHeight: 1.5 }}>
            <div style={{ fontWeight: 800, color: T.text }}>Aucun résultat</div>
            <div>pour « {rechercheMobile.trim()} » : aucune tâche, pièce ou ouvrier de ce chantier.</div>
          </div>
        ) : (
          <>
            {res.ouvriers.map(o => (
              <React.Fragment key={`ouvrier:${o.nom}`}>
                {titreGroupe(`Ouvrier : ${o.nom} (${o.initiales}) · ${nbT(o.total)}`, `t-ouvrier:${o.nom}`)}
                {o.liste.map(r => ligneResultat(r, `ouvrier:${o.nom}`))}
                {reste(o.total, o.liste.length)}
              </React.Fragment>
            ))}
            {res.pieces.map(pc => (
              <React.Fragment key={`piece:${pc.id}`}>
                {titreGroupe(`Pièce : ${pc.nom} · ${nbT(pc.total)}`, `t-piece:${pc.id}`)}
                {pc.total === 0 && (
                  <div style={{ fontSize: 15, color: T.textSub, padding: "0 2px 8px" }}>Aucune tâche rattachée à cette pièce.</div>
                )}
                {pc.liste.map(r => ligneResultat(r, `piece:${pc.id}`))}
                {reste(pc.total, pc.liste.length)}
              </React.Fragment>
            ))}
            {res.taches.total > 0 && (
              <>
                {titreGroupe(`Tâches dont le nom correspond · ${res.taches.total}`, "t-taches")}
                {res.taches.liste.map(r => ligneResultat(r, "tache"))}
                {reste(res.taches.total, res.taches.liste.length)}
              </>
            )}
          </>
        )}
      </div>
    );
  };
  // En-tête de la colonne Tâches sur téléphone : mêmes commandes et mêmes
  // actions que l'en-tête ordinateur (+ Tâche, répartition des %, Pièces,
  // filtre par pièce, regroupement, choix multiple), en cibles de 44 px et
  // textes de 15-16 px ; le bouton % dit ce qu'il mesure.
  const enteteTachesMobile = () => {
    if (!selectedOuvrage) return null;
    const er = etatRepartition(selectedOuvrage);
    const totalTxt = String(er.total).replace(".", ",");
    // Réglages des pièces dépliés à la demande.
    // (Projet v2, tâche 3 : la sélection a son bandeau avec ✕ ; le panneau
    // ne s'ouvre plus de lui-même pendant une sélection.)
    const panneauPieces = piecesMobileOuvert;
    return (
      <div data-entete-taches-mobile="" style={{ width: "100%", display: "flex", flexDirection: "column", gap: 6,
        textTransform: "none", letterSpacing: "normal", fontSize: 15, fontWeight: 700, color: T.text }}>
        {/* Projet v2, tâche 1 : une seule ligne d'actions (+ Tâche,
            Répartition, Pièces) pour laisser la place aux tâches ; le nombre
            de tâches est donné par les pastilles de filtre juste dessous. */}
        <div data-actions-taches-mobile="" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button type="button" onClick={() => createTache(selectedOuvrage.id)} aria-label="Ajouter une tâche"
            style={{ ...btnMobile, padding: "0 12px", flexShrink: 0, border: "none", background: acc.accent, color: acc.onAccent, fontWeight: 800 }}>
            <Icon as={Plus} size={16}/> Tâche
          </button>
          {er.applicable && (
            <button type="button" data-repartition-mobile="" onClick={() => setRepartitionOuvrageId(selectedOuvrage.id)}
              title={er.ok ? "Répartition des heures prévues de l'ouvrage entre ses tâches : 100 %"
                : `Les % des tâches font ${totalTxt} % au lieu de 100 % : toucher pour corriger`}
              style={{ ...btnMobile, padding: "0 10px", flexShrink: 0, ...(er.ok ? {} : { color: "#e15a5a", borderColor: "#e15a5a", fontWeight: 800 }) }}>
              {er.ok ? "Répartition : 100 %" : `Répartition : ${totalTxt} % ≠ 100 %`}
            </button>
          )}
          {pieces.length === 0 ? (
            <button type="button" onClick={() => setPiecesOuvert(true)} style={{ ...btnMobile, padding: "0 12px" }} title="Pièces du chantier">
              Pièces
            </button>
          ) : (
            // Filtre par pièce : toujours affiché (un filtre actif reste visible),
            // ses réglages se déplient au toucher pour laisser la place aux tâches.
            <button type="button" data-pieces-mobile="bouton" onClick={() => setPiecesMobileOuvert(v => !v)}
              aria-expanded={panneauPieces} title="Filtrer ou regrouper les tâches par pièce"
              style={{ ...btnMobile, padding: "0 10px", flex: "1 1 120px", minWidth: 0, justifyContent: "space-between",
                ...(pieceFiltre ? { borderColor: acc.accent, color: acc.accent } : {}) }}>
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {pieceFiltre ? `Pièce : ${pieceFiltre === SANS_PIECE ? "sans pièce" : (nomPiece.get(pieceFiltre) || "?")}` : "Pièces : toutes"}
              </span>
              <Icon as={panneauPieces ? ChevronUp : ChevronDown} size={16} style={{ flexShrink: 0 }}/>
            </button>
          )}
        </div>
        {pieces.length > 0 && panneauPieces && (
          <div data-pieces-mobile="reglages" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select value={pieceFiltre} onChange={e => setPieceFiltre(e.target.value)} aria-label="Filtrer par pièce" title="Filtrer par pièce"
              style={{ flex: "1 1 100%", minWidth: 0, minHeight: 44, fontSize: 16, padding: "0 10px", borderRadius: RADIUS.md,
                border: `1px solid ${pieceFiltre ? acc.accent : T.border}`, background: T.fieldBg || T.card, color: T.text, fontFamily: "inherit" }}>
              <option value="">Toutes les pièces</option>
              {pieces.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
              <option value={SANS_PIECE}>Sans pièce</option>
            </select>
            <label title="Regrouper les tâches par pièce" style={{ ...btnMobile, gap: 8, fontWeight: 600 }}>
              <input type="checkbox" checked={grouperPieces} onChange={e => setGrouperPieces(e.target.checked)}
                style={{ width: 20, height: 20, margin: 0 }}/> Grouper
            </label>
            <button type="button" onClick={() => setPiecesOuvert(true)} style={btnMobile} title="Pièces du chantier">
              Pièces · {pieces.length}
            </button>
            <button type="button" onClick={() => setSelectionTaches(sel => (sel ? null : new Set()))} style={btnMobile}
              title="Cocher plusieurs tâches pour les rattacher à une pièce">
              {selectionTaches ? "Fin de sélection" : "Choisir plusieurs"}
            </button>
          </div>
        )}
      </div>
    );
  };
  // ── Téléphone, projet v2 tâche 1 : ouvrage dense. Les tâches affichées
  // (après le filtre par pièce, comme l'ordinateur) sont rangées par le module
  // pur ouvrageDenseMobile à partir des heures que l'écran lit déjà
  // (tacheHeuresReelles / tacheHeuresVendues / tacheHorsDevis) : mêmes
  // chiffres, même règle de dépassement (couleurDepassement).
  const vueDenseMobile = () => {
    const visibles = filtrerParPiece(taches, pieceFiltre, pieces);
    const entrees = visibles.map(t => ({ tache: t, heuresReelles: tacheHeuresReelles(t), heuresVendues: tacheHeuresVendues(t), horsDevis: tacheHorsDevis(t) }));
    return { visibles, vue: vueOuvrageDense(entrees, { filtre: filtreDense, finiesDepliees }) };
  };
  // Pastilles de filtre, collées sous le chemin quand la liste défile : un
  // appui active le filtre, un second appui revient à la vue normale.
  const filtresDenseMobile = () => {
    const { compteurs } = vueDenseMobile().vue;
    const pastilles = [
      [FILTRE_A_FAIRE, "À faire"], [FILTRE_DEPASSEES, "Dépassées"], [FILTRE_FINIES, "Finies"],
    ];
    return (
      <div className="p2-filtres-dense" data-filtres-dense="" role="group" aria-label="Filtrer les tâches de l'ouvrage"
        style={{ display: "flex", gap: 6, padding: "4px 10px", background: T.surface, borderBottom: `1px solid ${T.border}`,
          ...(selectionTaches ? { top: 106 } : {}) }}>
        {pastilles.map(([cle, libelle]) => {
          const actif = filtreDense === cle;
          const n = compteurs[cle];
          const rouge = cle === FILTRE_DEPASSEES && n > 0 && !actif;
          return (
            <button key={cle} type="button" data-filtre-dense={cle} aria-pressed={actif ? "true" : "false"}
              onClick={() => setFiltreDense(f => basculerFiltre(f, cle))}
              style={{ minHeight: 44, padding: "0 12px", borderRadius: 22, flex: "1 1 auto", minWidth: 0, whiteSpace: "nowrap",
                fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer",
                border: actif ? "none" : `1px solid ${rouge ? "#e15a5a" : T.border}`,
                background: actif ? acc.accent : T.card, color: actif ? acc.onAccent : rouge ? "#e15a5a" : T.text }}>
              {libelle} · {n}
            </button>
          );
        })}
      </div>
    );
  };
  const inp = {
    padding: "6px 10px", borderRadius: RADIUS.md,
    border: `1px solid ${T.border}`, background: T.fieldBg || T.card,
    color: T.text, fontSize: FONT.sm.size, fontFamily: "inherit",
    outline: "none", width: "100%",
  };
  const lbl = {
    display: "block", fontSize: 9, fontWeight: 700, letterSpacing: .6,
    textTransform: "uppercase", color: T.textMuted, marginBottom: 4,
  };

  // ── Téléphone, projet v2 tâche 3 : plusieurs tâches d'un coup ─────────
  // Bandeau « N tâches choisies » (✕, Tout choisir), barre d'actions collée
  // au-dessus de la barre du bas de l'application, feuilles « ouvrier »,
  // « date » et « pièce », message bref après une action. Cibles ≥ 44 px,
  // textes ≥ 15 px. Rien de tout cela n'existe sur ordinateur.
  const BAS_BARRE_APPLI = 56; // hauteur mesurée de la barre du bas de l'application (App.jsx, 390 px)
  const hauteurBarreSelection = () => (pieces.length > 0 ? 212 : 156);
  const bandeauSelectionMobile = () => {
    const n = selectionTaches ? selectionTaches.size : 0;
    const visibles = idsVisibles(vueDenseMobile().vue);
    const tout = toutEstChoisi(selectionTaches, visibles);
    return (
      <div data-selection-mobile="bandeau" role="region" aria-label="Plusieurs tâches d'un coup"
        style={{ position: "sticky", top: 53, zIndex: 4, display: "flex", alignItems: "center", gap: 8, minHeight: 52,
          padding: "4px 10px 4px 4px", boxSizing: "border-box", background: `color-mix(in srgb, ${acc.accent} 16%, ${T.surface})`,
          borderBottom: `1px solid ${acc.accent}`, color: T.text }}>
        <button type="button" data-selection-mobile="annuler" onClick={fermerSelection} aria-label="Annuler la sélection" title="Annuler la sélection"
          style={{ flexShrink: 0, width: 44, height: 44, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
            background: "transparent", border: "none", color: T.text, cursor: "pointer" }}>
          <Icon as={X} size={22}/>
        </button>
        <span data-selection-mobile="nombre" aria-live="polite"
          style={{ flex: 1, minWidth: 0, fontSize: 19, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {libelleBandeau(n)}
        </span>
        <button type="button" data-selection-mobile="tout" disabled={visibles.length === 0}
          onClick={() => setSelectionTaches(sel => choisirTout(sel, visibles))}
          title={tout ? "Retirer toutes les tâches affichées" : "Choisir toutes les tâches affichées (filtre actif)"}
          style={{ flexShrink: 0, minHeight: 44, padding: "0 12px", borderRadius: RADIUS.md, border: `1px solid ${acc.accent}`,
            background: "transparent", color: acc.accent, fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
          {tout ? "Tout retirer" : "Tout choisir"}
        </button>
      </div>
    );
  };
  const barreSelectionMobile = () => {
    const n = selectionTaches ? selectionTaches.size : 0;
    const aucune = n === 0;
    const bouton = (actif = false) => ({
      minHeight: 48, minWidth: 0, padding: "0 8px", borderRadius: RADIUS.md,
      border: actif ? "none" : `1px solid ${T.border}`, background: actif ? "#22c55e" : T.card,
      color: actif ? "#0b1a10" : T.text, fontFamily: "inherit", fontSize: 16, fontWeight: 800,
      cursor: aucune ? "default" : "pointer", opacity: aucune ? 0.45 : 1,
      display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
    });
    return createPortal(
      <div className="p2-selection-barre" data-selection-mobile="barre" role="toolbar" aria-label="Actions sur les tâches choisies"
        style={{ position: "fixed", left: 0, right: 0, bottom: `calc(${BAS_BARRE_APPLI}px + env(safe-area-inset-bottom, 0px))`, zIndex: 195,
          height: hauteurBarreSelection(), boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 8,
          padding: "10px 12px 12px", background: T.surface, borderTop: `1px solid ${T.border}`,
          boxShadow: "0 -6px 20px rgba(0,0,0,0.25)", color: T.text }}>
        <div style={{ fontSize: 15, lineHeight: "20px", color: T.textSub }}>
          {aucune ? "Touchez des tâches pour les choisir." : `Pour ${n > 1 ? `les ${nbTaches(n)} choisies` : "la tâche choisie"} :`}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
          {POURCENTAGES_GROUPES.map(p => (
            <button key={p} type="button" data-selection-mobile={`pct-${p}`} disabled={aucune}
              onClick={() => avancementSelection(p)} style={bouton(p === 100)}>
              {p === 100 ? "Fini" : `${p} %`}
            </button>
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
          <button type="button" data-selection-mobile="ouvrier" disabled={aucune} onClick={() => setFeuilleSelection("ouvrier")}
            style={{ ...bouton(), fontSize: 15, fontWeight: 700 }}>
            Affecter un ouvrier
          </button>
          <button type="button" data-selection-mobile="date" disabled={aucune}
            onClick={() => { setDateSelection(""); setFeuilleSelection("date"); }}
            style={{ ...bouton(), fontSize: 15, fontWeight: 700 }}>
            Planifier une date
          </button>
        </div>
        {pieces.length > 0 && (
          <button type="button" data-selection-mobile="piece" disabled={aucune} onClick={() => setFeuilleSelection("piece")}
            style={{ ...bouton(), fontSize: 15, fontWeight: 700 }}>
            Rattacher à une pièce
          </button>
        )}
      </div>,
      document.body
    );
  };
  const feuilleSelectionMobile = () => {
    if (!feuilleSelection || !selectionTaches) return null;
    const entrees = tachesChoisies(ouvrages, selectionTaches);
    const n = entrees.length;
    const fermer = () => setFeuilleSelection(null);
    const titres = { ouvrier: "Affecter un ouvrier", date: "Planifier une date", piece: "Rattacher à une pièce" };
    const ligne = (actif = false) => ({
      minHeight: 48, width: "100%", padding: "0 14px", borderRadius: RADIUS.md, boxSizing: "border-box",
      border: `1.5px solid ${actif ? acc.accent : T.border}`, background: actif ? acc.accent : "rgba(255,255,255,0.04)",
      color: actif ? acc.onAccent : T.text, fontFamily: "inherit", fontSize: 16, fontWeight: 700, cursor: "pointer",
      display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, textAlign: "left",
    });
    let corps = null;
    if (feuilleSelection === "ouvrier") {
      corps = ouvriers.length === 0 ? (
        <div style={{ fontSize: 15, color: T.textMuted, fontStyle: "italic" }}>Aucun ouvrier configuré — ajoutez-en dans Réglages → Ouvriers.</div>
      ) : (
        <div data-selection-mobile="ouvriers" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 15, color: T.textSub }}>
            Ajouté aux {nbTaches(n)} choisie{n > 1 ? "s" : ""}. Les ouvriers déjà affectés restent.
          </div>
          {ouvriers.map(nom => {
            const deja = cibleOuvrier(entrees, nom).deja.length;
            return (
              <button key={nom} type="button" data-selection-ouvrier={nom} onClick={() => ouvrierSelection(nom)} style={ligne()}>
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nom}</span>
                {deja > 0 && (
                  <span style={{ flexShrink: 0, fontSize: 15, fontWeight: 600, color: T.textSub }}>
                    déjà sur {deja === n ? (n > 1 ? "toutes" : "la tâche") : `${deja}/${n}`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      );
    } else if (feuilleSelection === "date") {
      corps = (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 15, color: T.textSub, lineHeight: 1.4 }}>
            Date prévue des {nbTaches(n)} choisie{n > 1 ? "s" : ""} : la même que dans la vue Chronologique et le Gantt.
            Elle n'envoie pas les tâches dans le planning de la semaine (fenêtre « Modifier tout » d'une tâche).
          </div>
          <input type="date" value={dateSelection} onChange={e => setDateSelection(e.target.value)} aria-label="Date prévue"
            data-selection-mobile="date-champ"
            style={{ minHeight: 48, padding: "0 12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
              background: T.fieldBg || T.card, color: T.text, fontSize: 16, fontFamily: "inherit", boxSizing: "border-box", width: "100%" }}/>
          <button type="button" data-selection-mobile="date-valider" disabled={!dateSelection}
            onClick={() => dateSelectionTaches(dateSelection)}
            style={{ ...ligne(!!dateSelection), justifyContent: "center", opacity: dateSelection ? 1 : 0.45, cursor: dateSelection ? "pointer" : "default" }}>
            Planifier
          </button>
        </div>
      );
    } else if (feuilleSelection === "piece") {
      corps = (
        <div data-selection-mobile="pieces" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {pieces.map(p => (
            <button key={p.id} type="button" data-selection-piece={p.id} onClick={() => pieceSelection(p.id)} style={ligne()}>{p.nom}</button>
          ))}
          <button type="button" data-selection-piece="" onClick={() => pieceSelection(null)} style={{ ...ligne(), color: T.textSub }}>
            Sans pièce (détacher)
          </button>
        </div>
      );
    }
    return createPortal(
      <div className="fenetre-mobile-fond p2-saisie-mobile-fond p2-ecran-visible" onClick={fermer}
        style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.55)",
          display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        <div className="fenetre-mobile p2-saisie-mobile" data-selection-mobile="feuille"
          role="dialog" aria-modal="true" aria-label={titres[feuilleSelection]}
          onClick={e => e.stopPropagation()}
          style={{ width: "100%", maxHeight: "88dvh", overflowY: "auto", background: T.modal || T.surface,
            borderRadius: "16px 16px 0 0", border: `1px solid ${T.border}`, borderBottom: "none", borderTop: `4px solid ${acc.accent}`,
            padding: "0 16px calc(16px + env(safe-area-inset-bottom, 0px))", fontSize: 15, color: T.text, boxSizing: "border-box" }}>
          <div style={{ position: "sticky", top: 0, zIndex: 1, background: T.modal || T.surface,
            display: "flex", alignItems: "center", gap: 8, padding: "12px 0 8px" }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 800 }}>{titres[feuilleSelection]}</div>
            <button type="button" onClick={fermer} aria-label="Fermer" data-selection-mobile="feuille-fermer"
              style={{ flexShrink: 0, width: 44, height: 44, display: "inline-flex", alignItems: "center", justifyContent: "center",
                background: "transparent", border: "none", color: T.textSub, cursor: "pointer", padding: 0 }}>
              <Icon as={X} size={22}/>
            </button>
          </div>
          {corps}
        </div>
      </div>,
      document.body
    );
  };
  const messageSelectionMobile = () => messageSelection && createPortal(
    <div role="status" aria-live="polite" data-selection-mobile="message"
      style={{ position: "fixed", left: 12, right: 12, bottom: `calc(${BAS_BARRE_APPLI + 12}px + env(safe-area-inset-bottom, 0px))`, zIndex: 195,
        padding: "12px 14px", borderRadius: RADIUS.md, boxSizing: "border-box",
        background: messageSelection.alerte ? "#3a3110" : "#14361f", border: `1px solid ${messageSelection.alerte ? "#b98f00" : "#22c55e"}`,
        color: "#eef0f4", fontSize: 15, fontWeight: 700, lineHeight: 1.35, boxShadow: "0 6px 24px rgba(0,0,0,0.35)" }}
      onClick={() => setMessageSelection(null)}>
      {messageSelection.texte}
    </div>,
    document.body
  );

  // ─── Téléphone (projet v2, tâche 2) : « tout le chantier sur un écran » ──
  // Tous les lots avec leurs ouvrages en lignes compactes ; lots terminés
  // repliés en bas ; pastilles « Reste à faire » / « Cette semaine » /
  // « Par pièce ». Regroupement, comptes et filtres : module pur
  // vueChantierMobilePhasage.mjs, avec les règles déjà utilisées par l'écran
  // (avancements, tâche finie, dépassement). Toucher un ouvrage ouvre ses
  // tâches ; ses autres actions (modifier, matériaux, + ouvrage) sont dans la
  // feuille « ⋯ » de la ligne ou du lot. Ordinateur : rien de tout cela.
  const aujourdhuiLocalISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const jourCourt = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");
  const ouvrirOuvrageMobile = (ligne, pieceId = null) => {
    setSelectedLotId(ligne.lotId && lots.some(l => l.id === ligne.lotId) ? ligne.lotId : "_orphans");
    setSelectedOuvrageId(ligne.id);
    setDernierOuvrageMobileId(ligne.id);
    // Depuis « Par pièce » : l'ouvrage s'ouvre filtré sur cette pièce (même
    // filtre que le bouton « Pièces » de la liste des tâches).
    if (pieceId) setPieceFiltre(pieceId);
  };
  const vueChantierMobileUI = () => {
    const avancementLots = Object.fromEntries([...lots.map(l => [l.id, avancementLot(l.id)]), ["_orphans", avancementLot("_orphans")]]);
    const f = filtresChantierMobile;
    const v = calculerVueChantierMobile({
      ouvrages, lots, pointagesParTache, avancementLots, pieces,
      resteAFaire: f.resteAFaire, cetteSemaine: f.cetteSemaine, parPiece: f.parPiece, aujourdhui: aujourdhuiLocalISO(),
    });
    const couleurLot = (id) => lots.find(l => l.id === id)?.couleur || T.textMuted;
    const avis = (txt, cle, enfant = null) => (
      <div key={cle} role="status" data-chantier-mobile-avis={cle} style={{ margin: "0 0 10px", padding: "10px 12px", borderRadius: RADIUS.md,
        border: `1px solid ${T.border}`, background: T.surface, color: T.textSub, fontSize: 15, lineHeight: 1.4 }}>
        {txt}{enfant}
      </div>
    );
    const boutonPoints = (label, onClick) => (
      <button type="button" aria-label={label} title={label} onClick={onClick}
        style={{ flexShrink: 0, width: 44, height: 44, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
          background: "transparent", border: "none", borderRadius: RADIUS.md, color: T.textSub, cursor: "pointer", fontSize: 20, fontWeight: 800 }}>
        ⋯
      </button>
    );
    const ligneOuvrageUI = (l, pieceId = null) => {
      const couleurBarre = l.fini ? "#22c55e" : (v.mode === "pieces" ? couleurLot(l.lotId) : null) || acc.accent;
      return (
        <div key={l.id} data-ouvrage-mobile={String(l.id)} style={{ display: "flex", alignItems: "center", marginBottom: 4,
          borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: T.card }}>
          <button type="button" data-ouvrage-mobile-ouvrir="" onClick={() => ouvrirOuvrageMobile(l, pieceId)}
            style={{ flex: 1, minWidth: 0, minHeight: 52, padding: "6px 4px 6px 10px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 5,
              background: "transparent", border: "none", color: T.text, textAlign: "left", fontFamily: "inherit", cursor: "pointer" }}>
            <span style={{ display: "flex", alignItems: "baseline", gap: 8, width: "100%" }}>
              {v.mode === "pieces" && (
                <span aria-hidden="true" style={{ flexShrink: 0, width: 8, height: 8, borderRadius: 2, background: couleurLot(l.lotId) }}/>
              )}
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.nom}</span>
              <span style={{ flexShrink: 0, fontSize: 13, color: T.textSub, whiteSpace: "nowrap" }}>
                {l.nbTaches > 0 ? `${l.nbFinies}/${l.nbTaches} tâches` : "aucune tâche"}
              </span>
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
              <span aria-hidden="true" style={{ flex: 1, display: "block", height: 5, borderRadius: 3, background: T.border, overflow: "hidden" }}>
                <span style={{ display: "block", height: "100%", width: `${l.avancement}%`, background: couleurBarre }}/>
              </span>
              {l.nbDepassees > 0 && (
                <span data-ouvrage-mobile-depassees="" title="Tâches dont les heures faites dépassent les heures prévues"
                  style={{ flexShrink: 0, fontSize: 13, fontWeight: 800, color: "#e15a5a", border: "1px solid #e15a5a", borderRadius: 6, padding: "0 6px", lineHeight: "18px" }}>
                  {l.nbDepassees} dépassée{l.nbDepassees > 1 ? "s" : ""}
                </span>
              )}
            </span>
          </button>
          {boutonPoints(`Autres actions : ${l.nom}`, () => setActionsChantierMobile({ type: "ouvrage", id: l.id }))}
        </div>
      );
    };
    const enteteGroupe = (g, resume, actions = true) => (
      <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, padding: "0 0 2px 2px" }}>
        <span aria-hidden="true" style={{ flexShrink: 0, width: 10, height: 10, borderRadius: 3, background: g.couleur || T.textMuted }}/>
        <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 800, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
          fontStyle: g.id === "_orphans" ? "italic" : "normal" }}>{g.label}</span>
        <span style={{ flexShrink: 0, fontSize: 13, color: T.textSub, whiteSpace: "nowrap" }}>{resume}</span>
        {actions && boutonPoints(`Actions du lot ${g.label}`, () => setActionsChantierMobile({ type: "lot", id: g.id }))}
      </div>
    );
    const nbO = (n) => `${n} ouvrage${n > 1 ? "s" : ""}`;
    const groupeLot = (g) => (
      <section key={g.id} data-lot-mobile={String(g.id)} style={{ marginBottom: 12 }}>
        {enteteGroupe(g, `${nbO(g.nbOuvrages)} · ${g.avancement} %`)}
        {g.lignes.map(l => ligneOuvrageUI(l))}
      </section>
    );
    const boutonLarge = (txt, onClick, extra = {}) => (
      <button type="button" onClick={onClick} {...extra}
        style={{ width: "100%", minHeight: 44, margin: "4px 0 8px", padding: "0 12px", borderRadius: RADIUS.md, cursor: "pointer",
          border: `1px dashed ${T.border}`, background: "transparent", color: T.textSub, fontFamily: "inherit", fontSize: 15, fontWeight: 700, textAlign: "left" }}>
        {txt}
      </button>
    );
    return (
      <div data-chantier-mobile="liste">
        {f.cetteSemaine && v.dateIllisible && avis("Date du jour illisible : impossible de savoir quelle est la semaine en cours.", "date")}
        {f.cetteSemaine && !v.dateIllisible && v.aucuneDatePrevue
          && avis("Aucune tâche de ce chantier n'a de date prévue : impossible de montrer ce qui est prévu cette semaine.", "sans-date")}
        {f.cetteSemaine && !v.dateIllisible && !v.aucuneDatePrevue && v.nbLignes === 0
          && avis(`Aucune tâche prévue cette semaine (du ${jourCourt(v.semaine.lundi)} au ${jourCourt(v.semaine.dimanche)}).`, "semaine-vide")}
        {f.cetteSemaine && v.semaine && v.nbLignes > 0 && (
          <div data-chantier-mobile-avis="semaine" style={{ fontSize: 13, color: T.textSub, padding: "0 2px 8px" }}>
            Ouvrages ayant une tâche prévue du {jourCourt(v.semaine.lundi)} au {jourCourt(v.semaine.dimanche)}
          </div>
        )}
        {f.resteAFaire && v.nbOuvragesFinisMasques > 0 && (
          <div data-chantier-mobile-avis="finis-masques" style={{ fontSize: 13, color: T.textSub, padding: "0 2px 8px" }}>
            {v.nbOuvragesFinisMasques} ouvrage{v.nbOuvragesFinisMasques > 1 ? "s" : ""} fini{v.nbOuvragesFinisMasques > 1 ? "s" : ""} masqué{v.nbOuvragesFinisMasques > 1 ? "s" : ""}
          </div>
        )}
        {v.mode === "pieces" && v.aucunePiece && avis("Aucune pièce n'est définie pour ce chantier : tout est rangé « Sans pièce ». ", "sans-piece",
          <button type="button" onClick={() => setPiecesOuvert(true)} style={{ ...btnMobile, marginTop: 8, display: "flex" }}>Définir les pièces</button>)}
        {ouvrages.length === 0 && avis("Aucun ouvrage dans ce chantier pour l'instant.", "vide")}
        {!f.cetteSemaine && f.resteAFaire && ouvrages.length > 0 && v.nbLignes === 0 && avis("Tous les ouvrages sont finis.", "tout-fini")}

        {v.mode === "pieces" ? v.groupes.map(g => (
          <section key={g.id} data-piece-mobile={String(g.id)} style={{ marginBottom: 12 }}>
            {enteteGroupe({ ...g, couleur: T.textMuted }, `${nbO(g.nbOuvrages)} · ${g.nbTaches} tâche${g.nbTaches > 1 ? "s" : ""}`, false)}
            {g.lignes.map(l => ligneOuvrageUI(l, g.id))}
          </section>
        )) : (
          <>
            {v.groupes.map(groupeLot)}
            {v.groupesTermines.length > 0 && boutonLarge(
              lotsTerminesOuverts
                ? `✓ ${v.groupesTermines.length} lot${v.groupesTermines.length > 1 ? "s" : ""} terminé${v.groupesTermines.length > 1 ? "s" : ""} — masquer`
                : `✓ ${v.groupesTermines.length} lot${v.groupesTermines.length > 1 ? "s" : ""} terminé${v.groupesTermines.length > 1 ? "s" : ""} — afficher`,
              () => setLotsTerminesOuverts(o => !o),
              { "data-lots-termines-mobile": "", "aria-expanded": lotsTerminesOuverts })}
            {lotsTerminesOuverts && v.groupesTermines.map(groupeLot)}
            {/* Lots vides : seulement sans filtre (un filtre ne garde que des ouvrages). */}
            {!f.resteAFaire && !f.cetteSemaine && v.lotsVides.length > 0 && boutonLarge(
              showEmptyLots ? "Masquer les lots vides" : `+ ${v.lotsVides.length} lot${v.lotsVides.length > 1 ? "s" : ""} vide${v.lotsVides.length > 1 ? "s" : ""}`,
              () => setShowEmptyLots(x => !x), { "data-lots-vides-mobile": "" })}
            {!f.resteAFaire && !f.cetteSemaine && showEmptyLots && v.lotsVides.map(g => (
              <section key={g.id} data-lot-mobile={String(g.id)} style={{ marginBottom: 8 }}>
                {enteteGroupe(g, "aucun ouvrage")}
              </section>
            ))}
          </>
        )}
      </div>
    );
  };
  // Feuille « ⋯ » d'un lot ou d'un ouvrage de la liste du chantier : les
  // informations et actions de l'ancien niveau « Ouvrages » (heures, détail de
  // l'avancement, + Ouvrage, Modifier l'ouvrage, Matériaux & commandes), mêmes
  // fonctions qu'avant.
  const feuilleActionsChantierMobile = () => {
    const a = actionsChantierMobile;
    if (!a || !chantierSurUnEcran) return null;
    const fermer = () => setActionsChantierMobile(null);
    const agir = (fn) => () => { fermer(); fn(); };
    const o = a.type === "ouvrage" ? ouvrages.find(x => x.id === a.id) : null;
    if (a.type === "ouvrage" && !o) return null;
    const lot = a.type === "lot" ? (a.id === "_orphans" ? { id: "_orphans", label: "Sans lot" } : lots.find(l => l.id === a.id)) : null;
    if (a.type === "lot" && !lot) return null;
    const entree = {
      display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 48, padding: "10px 14px",
      borderRadius: RADIUS.md, border: "1px solid transparent", background: "transparent", color: T.text, textAlign: "left",
      fontFamily: "inherit", fontSize: 16, fontWeight: 600, cursor: "pointer",
    };
    const ligneTexte = (contenu, cle, extra = {}) => (
      <div key={cle} style={{ padding: "4px 14px", fontSize: 15, color: T.textSub, lineHeight: 1.4, ...extra }}>{contenu}</div>
    );
    // Détail de l'avancement (le texte de l'infobulle de l'ordinateur) : replié,
    // il peut compter une ligne par tâche.
    const detailCalcul = (texte) => (
      <details key="detail" style={{ padding: "4px 14px" }}>
        <summary style={{ minHeight: 44, display: "flex", alignItems: "center", fontSize: 15, fontWeight: 700, color: T.textSub, cursor: "pointer" }}>
          Détail du calcul de l'avancement
        </summary>
        <div style={{ fontSize: 13, color: T.textSub, whiteSpace: "pre-line", lineHeight: 1.4 }}>{texte}</div>
      </details>
    );
    let titre, infos, actions;
    if (o) {
      const nbTaches = (o.taches || []).length;
      const av = nbTaches > 0 ? avancementOuvrage(o) : 0;
      const hr = heuresComparablesOuvrage(o);
      const hd = heuresHorsDevisOuvrage(o);
      const hv = heuresVenduesOuvrage(o);
      const col = couleurDepassement(hr, hv);
      const er = etatRepartition(o);
      titre = libelleOuvrage(o) || "(sans libellé)";
      infos = [
        ligneTexte(<>Avancement : <b style={{ color: av >= 100 ? "#22c55e" : T.text }}>{av} %</b></>, "av"),
        (hr > 0 || hv > 0) && ligneTexte(
          <span style={{ color: col || T.textSub, fontWeight: col ? 700 : 400 }}>
            {hv > 0 ? `Réalisé ${fmtH(hr)} h sur ${fmtH(hv)} h prévues` : `${fmtH(hr)} h réelles`}
          </span>, "h"),
        hd > 0 && ligneTexte(<span style={{ color: "#2563eb", fontWeight: 700 }}>+ {fmtH(hd)} h hors devis (comptées dans le coût, pas comparées aux heures prévues)</span>, "hd"),
        hv > 0 && mentionHeuresPrevues(o) && ligneTexte(<i>Heures prévues : {mentionHeuresPrevues(o)}</i>, "mention"),
        er.applicable && !er.ok && ligneTexte(<span style={{ color: "#e15a5a", fontWeight: 800 }}>Les % des tâches font {String(er.total).replace(".", ",")} % au lieu de 100 %</span>, "rep"),
        (o.quantite || o.prix_ht) && ligneTexte([o.quantite ? `${o.quantite} ${o.unite || ""}` : "", o.prix_ht ? `${o.prix_ht.toLocaleString("fr-FR")} €` : ""].filter(Boolean).join(" · "), "qp"),
        nbTaches > 0 && detailCalcul(avancementOuvrageDetail(o)),
      ];
      actions = [
        <button key="ouvrir" type="button" data-actions-chantier-mobile="ouvrir" style={entree}
          onClick={agir(() => ouvrirOuvrageMobile({ id: o.id, lotId: o.lot_id }))}>
          <Icon as={ClipboardList} size={18}/> <span style={{ flex: 1 }}>Voir les tâches{nbTaches > 0 ? ` (${nbTaches})` : ""}</span>
        </button>,
        <button key="modifier" type="button" data-actions-chantier-mobile="modifier" style={entree}
          onClick={agir(() => setEditingOuvrageId(o.id))}>
          <Icon as={Pencil} size={18}/> <span style={{ flex: 1 }}>Modifier l'ouvrage (nom, lot, heures…)</span>
        </button>,
        <button key="materiaux" type="button" data-actions-chantier-mobile="materiaux" style={entree}
          onClick={agir(() => setMatPanel({ type: "ouvrage", id: o.id }))}>
          <Icon as={Receipt} size={18}/> <span style={{ flex: 1 }}>Matériaux & commandes de l'ouvrage</span>
        </button>,
      ];
    } else {
      const hr = heuresReellesLot(lot.id);
      const hv = heuresVenduesLot(lot.id);
      const col = couleurDepassement(hr, hv);
      const nb = ouvragesDuLot(lot.id).length;
      titre = lot.label;
      infos = [
        nb > 0 && ligneTexte(<>Avancement : <b style={{ color: avancementLot(lot.id) >= 100 ? "#22c55e" : T.text }}>{avancementLot(lot.id)} %</b></>, "av"),
        lot.id !== "_orphans" && (hr > 0 || hv > 0) && ligneTexte(
          <span style={{ color: col || T.textSub, fontWeight: col ? 700 : 400 }}>
            {hv > 0 ? `Réalisé ${fmtH(hr)} h sur ${fmtH(hv)} h prévues` : `${fmtH(hr)} h réelles`}
          </span>, "h"),
        nb > 0 && detailCalcul(avancementLotDetail(lot.id)),
      ];
      actions = [
        <button key="ajouter" type="button" data-actions-chantier-mobile="ajouter-ouvrage" style={entree}
          onClick={agir(() => { setSelectedLotId(lot.id); setDernierOuvrageMobileId(null); createOuvrage(lot.id); })}>
          <Icon as={Plus} size={18}/> <span style={{ flex: 1 }}>Ajouter un ouvrage</span>
        </button>,
        lot.id !== "_orphans" && (
          <button key="materiaux" type="button" data-actions-chantier-mobile="materiaux-lot" style={entree}
            onClick={agir(() => setMatPanel({ type: "lot", id: lot.id }))}>
            <Icon as={Receipt} size={18}/> <span style={{ flex: 1 }}>Matériaux & commandes du lot</span>
          </button>
        ),
      ];
    }
    return createPortal(
      <div className="fenetre-mobile-fond p2-actions-chantier-mobile-fond" onClick={fermer}
        style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        <div className="fenetre-mobile p2-actions-chantier-mobile" role="dialog" aria-modal="true" aria-label={titre}
          onClick={e => e.stopPropagation()}
          style={{ width: "100%", maxHeight: "85dvh", overflowY: "auto", background: T.modal || T.surface,
            borderRadius: "16px 16px 0 0", border: `1px solid ${T.border}`, borderBottom: "none",
            padding: "6px 8px calc(12px + env(safe-area-inset-bottom, 0px))" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 6px 0 14px" }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 800, color: T.text, overflow: "hidden", textOverflow: "ellipsis" }}>{titre}</div>
            <button type="button" onClick={fermer} aria-label="Fermer"
              style={{ flexShrink: 0, width: 44, height: 44, display: "inline-flex", alignItems: "center", justifyContent: "center",
                background: "transparent", border: "none", color: T.textSub, cursor: "pointer", padding: 0 }}>
              <Icon as={X} size={20}/>
            </button>
          </div>
          {actions.filter(Boolean)}
          <div style={{ padding: "8px 0 4px", marginTop: 6, borderTop: `1px solid ${T.border}` }}>{infos.filter(Boolean)}</div>
        </div>
      </div>,
      document.body,
    );
  };

  // ─── EXPORT PDF DU PHASAGE ──────────────────────────────────────────────
  // Pipeline window.print() : le navigateur fait une vraie pagination texte
  // (pas de rastérisation comme html2pdf) → coupures de page propres et
  // qualité d'impression nette. Même approche que le Bilan semaine et le
  // Compte rendu client.
  const buildRapportHTML = () => {
    const esc = (s) => (s || "").toString().replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
    const logoUrl = `${window.location.origin}${LOGO_RENO_H}`;
    const dateGen = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
    const titre = chantier?.nom || chantierId;

    // ── Bandeau en-tête (table-layout pour rendu prévisible)
    const kpiCell = (val, label, color) => `
      <td style="padding:10pt 12pt;vertical-align:middle;text-align:center;border-left:1pt solid rgba(255,255,255,.12);white-space:nowrap;">
        <div style="color:${color};font-size:13pt;font-weight:800;line-height:1;">${val}</div>
        <div style="color:rgba(255,255,255,.55);font-size:7pt;letter-spacing:.08em;text-transform:uppercase;margin-top:3pt;">${label}</div>
      </td>`;

    // ── Carte ouvrage
    const ouvrageHTML = (o, lotColor) => {
      const taches = o.taches || [];
      const av = avancementOuvrage(o);
      const avColor = av >= 100 ? "#22c55e" : lotColor;
      const ouvragesInfos = [];
      if (o.heures_devis) ouvragesInfos.push(`${o.heures_devis}h`);
      if (o.quantite)     ouvragesInfos.push(`${o.quantite} ${o.unite || ""}`);
      if (o.prix_ht)      ouvragesInfos.push(`${o.prix_ht.toLocaleString("fr-FR")} €`);
      const tachesHTML = taches.length === 0 ? "" : `
        <ul style="margin:4pt 0 0;padding:0 0 0 14pt;list-style:none;">
          ${taches.map(t => {
            const tav = parseInt(t.avancement) || 0;
            const tavColor = tav >= 100 ? "#22c55e" : "#666";
            const hr = tacheHeuresReelles(t);
            const he = parseFloat(t.heures_estimees);
            // Format heures explicite : "réel X h / est. Y h" (labels au lieu
            // de "(X/Y)" qui était ambigu quand plusieurs ouvriers).
            const heuresStr = (hr > 0 || (he != null && !isNaN(he)))
              ? ` <span style="color:#888;font-size:8.5pt;">· réel ${fmtH(hr) || 0}h / est. ${he != null && !isNaN(he) ? `${fmtH(he)}h` : "—"}</span>`
              : "";
            // Heures par ouvrier : on additionne les pointages par ouvrier
            // pour éviter l'ambiguïté "(7h) Davy, Hamed" (chacun ? cumulé ?).
            const pts = tachePointages(t);
            let ouvriersStr = "";
            if (pts.length > 0) {
              const parOuv = {};
              pts.forEach(p => {
                const k = p.ouvrier || "—";
                parOuv[k] = (parOuv[k] || 0) + (parseFloat(p.heures) || 0);
              });
              const detail = Object.entries(parOuv)
                .sort((a, b) => b[1] - a[1])
                .map(([ouv, h]) => `${esc(ouv)} ${fmtH(h)}h`)
                .join(" · ");
              ouvriersStr = ` <span style="color:#5b8af5;font-size:8.5pt;font-weight:600;">${detail}</span>`;
            } else if (Array.isArray(t.ouvriers) && t.ouvriers.length > 0) {
              // Pas encore de pointages : on affiche les ouvriers assignés sans heures
              ouvriersStr = ` <span style="color:#5b8af5;font-size:8.5pt;font-weight:600;">${t.ouvriers.map(esc).join(", ")}</span>`;
            }
            const dateStr = t.date_prevue ? ` <span style="color:#999;font-size:8pt;">📅 ${new Date(t.date_prevue).toLocaleDateString("fr-FR",{day:"numeric",month:"short"})}</span>` : "";
            return `<li style="font-size:9pt;color:#222;padding:2pt 0;break-inside:avoid;page-break-inside:avoid;">
              <span style="color:${tavColor};font-weight:800;display:inline-block;width:32pt;">${tav}%</span>
              <span>${esc(nomTache(t) || "(sans nom)")}</span>${heuresStr}${ouvriersStr}${dateStr}
            </li>`;
          }).join("")}
        </ul>`;
      return `
        <div class="ouvrage" style="border:1pt solid #e0e0e0;border-left:4pt solid ${lotColor};margin:0 0 8pt;padding:8pt 12pt;break-inside:avoid;page-break-inside:avoid;">
          <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8pt;">
            <div style="flex:1;min-width:0;">
              <div style="font-weight:800;font-size:10pt;color:#1a1f2e;">${esc(libelleOuvrage(o) || "(sans libellé)")}</div>
              ${ouvragesInfos.length > 0 ? `<div style="font-size:8.5pt;color:#666;margin-top:2pt;">${ouvragesInfos.join(" · ")}</div>` : ""}
            </div>
            <div style="text-align:right;white-space:nowrap;">
              <span style="font-size:11pt;font-weight:800;color:${avColor};">${av}%</span>
            </div>
          </div>
          ${tachesHTML}
        </div>`;
    };

    // ── Sections par lot
    const lotsAvecOuvrages = lots
      .map(l => ({ ...l, _ouvrages: ouvragesDuLot(l.id) }))
      .filter(l => l._ouvrages.length > 0);
    const orphansList = ouvragesDuLot("_orphans");

    const lotSection = (lotLabel, lotColor, codePrefix, lotOuvrages, av) => `
      <section style="margin:0 0 14pt;">
        <div class="lot-header" style="background:color-mix(in srgb, ${lotColor} 18%, transparent);border-left:5pt solid ${lotColor};padding:8pt 12pt;margin:0 0 6pt;display:flex;align-items:center;justify-content:space-between;break-inside:avoid;page-break-inside:avoid;page-break-after:avoid;">
          <div style="display:flex;align-items:center;gap:10pt;">
            <span style="font-size:13pt;font-weight:800;color:#1a1f2e;letter-spacing:.3pt;text-transform:uppercase;">${esc(lotLabel)}</span>
            ${codePrefix ? `<span style="font-size:8pt;font-weight:700;letter-spacing:.5pt;color:#444;background:rgba(0,0,0,.06);padding:1pt 6pt;border-radius:3pt;">${esc(codePrefix)}</span>` : ""}
            <span style="font-size:8pt;color:#666;">${lotOuvrages.length} ouvrage${lotOuvrages.length>1?"s":""}</span>
          </div>
          <span style="font-size:12pt;font-weight:800;color:${av >= 100 ? "#22c55e" : lotColor};">${av}%</span>
        </div>
        ${lotOuvrages.map(o => ouvrageHTML(o, lotColor)).join("")}
      </section>`;

    const sectionsHTML = lotsAvecOuvrages.map(l =>
      lotSection(l.label, l.couleur, l.code_prefixe, l._ouvrages, avancementLot(l.id))
    ).join("");
    const orphansHTML = orphansList.length > 0
      ? lotSection("Sans lot", "#888888", "", orphansList, avancementLot("_orphans"))
      : "";

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Phasage ${esc(titre)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:Arial,Helvetica,sans-serif;background:#fff;color:#1a1f2e;font-size:10pt;line-height:1.4;}
  .page{max-width:780pt;margin:0 auto;}
  .ouvrage, .lot-header, ul, li { break-inside: avoid; page-break-inside: avoid; }
  .lot-header { page-break-after: avoid; }
  @page{margin:14mm 12mm 16mm;size:A4;}
  @page {
    @bottom-left   { content: "Profero Rénovation"; font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
    @bottom-center { content: "${esc(titre)}"; font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
    @bottom-right  { content: "Page " counter(page) " / " counter(pages); font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
  }
  @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}
</style></head><body><div class="page">
  <table style="width:100%;border-collapse:collapse;background:#0a0a0a;margin:0 0 14pt;">
    <tr>
      <td style="padding:12pt 16pt;vertical-align:middle;width:80pt;">
        <img src="${logoUrl}" alt="Profero" style="height:30pt;object-fit:contain;display:block;"/>
      </td>
      <td style="padding:12pt 8pt;vertical-align:middle;white-space:nowrap;">
        <div style="color:#f5c400;font-size:7pt;font-weight:700;letter-spacing:1.4pt;text-transform:uppercase;">Phasage chantier</div>
        <div style="color:#fff;font-size:15pt;font-weight:800;margin-top:2pt;line-height:1.1;">${esc(titre)}</div>
        <div style="color:rgba(255,255,255,.5);font-size:8pt;margin-top:3pt;">Édité le ${dateGen}</div>
      </td>
      ${kpiCell(`${avancementChantier}%`, "Avancement", avancementChantier >= 100 ? "#50c878" : "#f5c400")}
      ${kpiCell(`${heuresReellesTotalChantier.toFixed(0)}h / ${heuresVenduesChantier.toFixed(0)}h`, "Heures", "#5b9cf6")}
      ${kpiCell(`${Math.round(prixHTChantier).toLocaleString("fr-FR")} €`, "Vendu", "#f5c400")}
      ${kpiCell(`${Math.round(coutMOTotalChantier).toLocaleString("fr-FR")} €`, "Coût MO", "#60a5fa")}
      ${kpiCell(`${Math.round(coutMatChantier).toLocaleString("fr-FR")} €`, "Matériaux", "#f97316")}
      ${kpiCell(`${Math.round(fgChantier).toLocaleString("fr-FR")} €`, "Frais généraux", "#a78bfa")}
      ${kpiCell(`${fin.brut.margeAvancement >= 0 ? "+" : ""}${Math.round(fin.brut.margeAvancement).toLocaleString("fr-FR")} €`,
        "Marge à l'avancement",
        fin.brut.margeAvancement >= 0 ? "#50c878" : "#ff6b6b")}
      ${kpiCell(`${fin.brut.margeProbable >= 0 ? "+" : ""}${Math.round(fin.brut.margeProbable).toLocaleString("fr-FR")} €`,
        "Marge probable",
        fin.brut.margeProbable >= 0 ? "#50c878" : "#ff6b6b")}
    </tr>
  </table>
  ${sectionsHTML || `<div style="text-align:center;padding:40pt;color:#999;">Aucun ouvrage dans ce phasage.</div>`}
  ${orphansHTML}
</div></body></html>`;
  };

  const exportRapportPDF = () => {
    try {
      const html = buildRapportHTML();
      const w = window.open("", "_blank", "width=900,height=700");
      if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
      w.document.title = `Phasage-${chantier?.nom || chantierId}`;
      w.document.write(html);
      w.document.close();
      w.onload = () => setTimeout(() => { w.focus(); w.print(); }, 350);
    } catch (e) {
      alert("Erreur génération PDF : " + (e.message || e));
    }
  };

  // ─── EXPORT PDF DU PRÉVISIONNEL CLIENT ──────────────────────────────────
  // Gabarit PROFERO partagé (previsionnelDoc) — le même document sert au
  // Chemin de fer pour le prévisionnel global d'une opération.
  const buildPrevisionnelHTML = () => {
    // Vue d'ensemble : une ligne par groupe daté, barre à la couleur du groupe.
    const dates = groupesPourPrevisionnel().filter(g => g.debut);
    return buildPrevisionnelDocHTML({
      titre: chantier?.nom || chantierId,
      cardLabel: "Chantier",
      logoUrl: `${window.location.origin}${LOGO_RENO_H}`,
      previsionnel: prev,
      frise: { rows: dates.map(g => ({ label: g.nom, bars: [g] })) },
      chips: dates.length ? [`${dates.length} étape${dates.length > 1 ? "s" : ""} planifiée${dates.length > 1 ? "s" : ""}`] : [],
    });
  };

  const exportPrevisionnelPDF = () => {
    try {
      const html = buildPrevisionnelHTML();
      const w = window.open("", "_blank", "width=900,height=700");
      if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
      w.document.title = `Previsionnel-${chantier?.nom || chantierId}`;
      w.document.write(html);
      w.document.close();
      // Le gabarit charge Barlow depuis Google Fonts : on attend les polices
      // avant d'imprimer (sinon l'aperçu part avec le repli Arial).
      w.onload = () => {
        const go = () => setTimeout(() => { w.focus(); w.print(); }, 150);
        (w.document.fonts?.ready || Promise.resolve()).then(go, go);
      };
    } catch (e) {
      alert("Erreur génération PDF : " + (e.message || e));
    }
  };

  // ─── EXPORT PDF DU PLANNING CHRONOLOGIQUE ───────────────────────────────
  // Feuille de route interne : une section par groupe (dans l'ordre chrono),
  // chaque tâche datée avec heures/avancement, jalons intercalés, retards
  // signalés. Reflète la vue Chronologique. Non destiné au client (≠ Prévi).
  const buildChronoHTML = () => {
    const esc = (s) => (s || "").toString().replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
    const logoUrl = `${window.location.origin}${LOGO_RENO_H}`;
    const dateLongue = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const dateCourte = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
    const titre = chantier?.nom || chantierId;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const parseD = (s) => { if (!s) return null; const d = new Date(s); if (isNaN(d.getTime())) return null; d.setHours(0, 0, 0, 0); return d; };
    const fmtD = (d) => d ? d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) : "—";
    const grs = chronoGroupes.slice().sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
    const groupeIds = new Set(grs.map(g => g.id));
    const tItems = [];
    ouvrages.forEach(o => { const lot = lots.find(l => l.id === o.lot_id) || null; (o.taches || []).forEach(t => tItems.push({ o, lot, t })); });

    const entriesFor = (gid) => {
      const es = [];
      tItems.forEach(({ o, lot, t }) => { if (t.chrono_groupe_id === gid) es.push({ kind: "tache", ordre: t.chrono_ordre ?? 1e9, o, lot, t }); });
      chronoJalons.forEach(j => { if ((j.groupe_id ?? null) === gid) es.push({ kind: "jalon", ordre: j.ordre ?? 1e9, j }); });
      // Même règle de tri que entriesOfGroup (vue chrono) : le jalon de
      // CONTRÔLE reste toujours en fin de groupe, quel que soit son ordre.
      es.sort((a, b) => {
        const ca = a.kind === "jalon" && estJalonControle(a.j) ? 1 : 0;
        const cb = b.kind === "jalon" && estJalonControle(b.j) ? 1 : 0;
        if (ca !== cb) return ca - cb;
        return (a.ordre - b.ordre) || (a.kind === b.kind ? 0 : a.kind === "tache" ? -1 : 1);
      });
      return es;
    };
    const rowTache = ({ o, lot, t }) => {
      const d = parseD(t.date_prevue);
      const av = Math.max(0, Math.min(100, parseInt(t.avancement) || 0));
      const late = d && d < today && av < 100;
      const hv = parseFloat(t.heures_vendues) || 0;
      const ctx = (lot?.label ? esc(lot.label) + " · " : "") + esc(libelleOuvrage(o) || "—");
      return `<tr>
        <td style="padding:5pt 8pt;white-space:nowrap;color:${late ? "#c0392b" : "#333"};font-weight:${late ? 700 : 400};border-bottom:0.5pt solid #eee;vertical-align:top;">${late ? "⚠ " : ""}${fmtD(d)}</td>
        <td style="padding:5pt 8pt;border-bottom:0.5pt solid #eee;"><strong>${esc(nomTache(t) || "(sans nom)")}</strong><div style="color:#999;font-size:8pt;">${ctx}</div></td>
        <td style="padding:5pt 8pt;text-align:right;white-space:nowrap;color:#555;border-bottom:0.5pt solid #eee;vertical-align:top;">${hv > 0 ? `${Math.round(hv * 10) / 10} h` : ""}</td>
        <td style="padding:5pt 8pt;text-align:right;white-space:nowrap;font-weight:700;color:${av >= 100 ? "#1e8e3e" : "#555"};border-bottom:0.5pt solid #eee;vertical-align:top;">${av}%</td>
      </tr>`;
    };
    const rowJalon = ({ j }) => `<tr>
        <td style="padding:5pt 8pt;white-space:nowrap;color:#8a6d00;font-weight:700;border-bottom:0.5pt solid #eee;vertical-align:top;">${fmtD(parseD(j.date))}</td>
        <td colspan="3" style="padding:5pt 8pt;border-bottom:0.5pt solid #eee;background:#fdf6df;"><span style="color:#8a6d00;font-weight:800;">⚑ ${esc(j.nom || "Jalon")}</span></td>
      </tr>`;

    const groupHTML = grs.map(g => {
      const es = entriesFor(g.id);
      // Un groupe « vide » contient désormais toujours son jalon de contrôle :
      // on l'ignore dans le PDF comme avant s'il n'a rien d'autre.
      if (!es.some(e => e.kind === "tache" || !estJalonControle(e.j))) return "";
      const couleur = g.couleur || "#5b8af5";
      let dmin = null, dmax = null, hv = 0, wsum = 0, wtot = 0, nbT = 0;
      es.forEach(e => {
        if (e.kind === "tache") {
          nbT++;
          const d = parseD(e.t.date_prevue); if (d) { if (!dmin || d < dmin) dmin = d; if (!dmax || d > dmax) dmax = d; }
          const h = parseFloat(e.t.heures_vendues) || 0, av = parseInt(e.t.avancement) || 0; hv += h; if (h > 0) { wsum += h * av; wtot += h; }
        } else { const d = parseD(e.j.date); if (d) { if (!dmin || d < dmin) dmin = d; if (!dmax || d > dmax) dmax = d; } }
      });
      const avg = wtot > 0 ? Math.round(wsum / wtot) : 0;
      const range = dmin ? (dmax && +dmax !== +dmin ? `${fmtD(dmin)} → ${fmtD(dmax)}` : fmtD(dmin)) : "";
      return `<section style="margin:0 0 14pt;break-inside:avoid;page-break-inside:avoid;">
        <table style="width:100%;border-collapse:collapse;border-left:5pt solid ${couleur};background:color-mix(in srgb, ${couleur} 15%, #ffffff);border-radius:0 4pt 4pt 0;margin-bottom:3pt;">
          <tr><td style="padding:6pt 12pt;font-weight:800;font-size:11pt;color:#1a1f2e;">${esc(g.nom || "Groupe")}</td>
          <td style="padding:6pt 12pt;text-align:right;font-size:8.5pt;color:#555;white-space:nowrap;">${nbT} tâche${nbT > 1 ? "s" : ""}${range ? ` · ${range}` : ""}${hv > 0 ? ` · ${Math.round(hv * 10) / 10} h` : ""} · ${avg}%</td></tr>
        </table>
        <table style="width:100%;border-collapse:collapse;font-size:9pt;">${es.map(e => e.kind === "tache" ? rowTache(e) : rowJalon(e)).join("")}</table>
      </section>`;
    }).join("");

    const unassigned = tItems.filter(({ t }) => !t.chrono_groupe_id || !groupeIds.has(t.chrono_groupe_id));
    const unHTML = unassigned.length ? `<section style="margin:0 0 14pt;break-inside:avoid;">
        <div style="background:#f3f4f6;border-left:5pt solid #999;padding:6pt 12pt;border-radius:0 4pt 4pt 0;font-weight:800;font-size:11pt;color:#555;margin-bottom:3pt;">Non classées <span style="font-weight:400;font-size:8.5pt;">(${unassigned.length})</span></div>
        <table style="width:100%;border-collapse:collapse;font-size:9pt;">${unassigned.map(rowTache).join("")}</table>
      </section>` : "";

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Planning ${esc(titre)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:Arial,Helvetica,sans-serif;background:#fff;color:#1a1f2e;font-size:10pt;line-height:1.4;}
  .page{max-width:720pt;margin:0 auto;}
  @page{margin:14mm 12mm 14mm;size:A4;}
  @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}
</style></head><body><div class="page">
  <table style="width:100%;border-collapse:collapse;background:#0a0a0a;border-radius:10pt;overflow:hidden;margin:0 0 16pt;">
    <tr>
      <td style="padding:14pt 16pt;vertical-align:middle;width:150pt;"><img src="${logoUrl}" alt="Profero" style="height:34pt;object-fit:contain;display:block;"/></td>
      <td style="padding:14pt 8pt;vertical-align:middle;text-align:center;"><div style="color:#cfcfcf;font-size:15pt;font-weight:800;">Planning chantier</div></td>
      <td style="padding:14pt 16pt;vertical-align:middle;text-align:right;white-space:nowrap;">
        <div style="color:#fff;font-size:11pt;font-weight:800;">${esc(titre)}</div>
        <div style="color:rgba(255,255,255,.55);font-size:8.5pt;margin-top:2pt;text-transform:capitalize;">${dateLongue}</div>
      </td>
    </tr>
  </table>
  ${groupHTML || `<div style="text-align:center;padding:30pt;color:#999;">Aucun groupe. Créez des groupes dans la vue Chronologique.</div>`}
  ${unHTML}
  <table style="width:100%;border-collapse:collapse;background:#0a0a0a;border-radius:8pt;overflow:hidden;margin-top:16pt;">
    <tr>
      <td style="padding:8pt 14pt;color:rgba(255,255,255,.7);font-size:8pt;">PROFERO — Planning interne</td>
      <td style="padding:8pt 14pt;text-align:right;color:rgba(255,255,255,.7);font-size:8pt;">${dateCourte}</td>
    </tr>
  </table>
</div></body></html>`;
  };

  const exportChronoPDF = () => {
    try {
      const html = buildChronoHTML();
      const w = window.open("", "_blank", "width=900,height=700");
      if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
      w.document.title = `Planning-${chantier?.nom || chantierId}`;
      w.document.write(html);
      w.document.close();
      w.onload = () => setTimeout(() => { w.focus(); w.print(); }, 350);
    } catch (e) {
      alert("Erreur génération PDF : " + (e.message || e));
    }
  };

  // ─── EXPORT PDF DE LA VUE GANTT ─────────────────────────────────────────
  // Landscape A4 avec table : 1 colonne label + 1fr × N jours. Pour chaque
  // tâche, on colore les cellules de date_prevue jusqu'à +durée jours
  // ouvrés. Le label de la tâche se met dans la 1re cellule colorée.
  const buildGanttHTML = () => {
    const esc = (s) => (s || "").toString().replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
    const logoUrl = `${window.location.origin}${LOGO_RENO_H}`;
    const dateGen = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
    const titre = chantier?.nom || chantierId;

    // Helpers dates (mêmes règles que GanttV2)
    const startOfDay = (d) => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
    const addDays    = (d, n) => { const x = startOfDay(d); x.setDate(x.getDate() + n); return x; };
    const isWeekend  = (d) => { const w = d.getDay(); return w === 0 || w === 6; };
    const parseDate  = (s) => { if (!s) return null; const d = new Date(s); return isNaN(d.getTime()) ? null : startOfDay(d); };
    const isoDay     = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    const todayISO   = isoDay(startOfDay(new Date()));

    // Construit les rows. Tâches jamais datées mais avec des comptes rendus
    // liés : placées sur leur fenêtre réelle premier → dernier CR (fromCR),
    // comme dans l'écran Gantt.
    const rows = [];
    const orphans = [];
    ouvrages.forEach(o => {
      const lot = lots.find(l => l.id === o.lot_id) || { id: "_x", label: "Sans lot", couleur: "#888" };
      (o.taches || []).forEach(t => {
        const d = parseDate(t.date_prevue);
        if (d) { rows.push({ lot, ouvrage: o, tache: t, date: d }); return; }
        const win = crWindowPourTache(t);
        if (win) rows.push({ lot, ouvrage: o, tache: t, date: win.debut, dateFin: win.fin, fromCR: true });
        else orphans.push({ lot, ouvrage: o, tache: t });
      });
    });

    if (rows.length === 0) {
      return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Gantt ${esc(titre)}</title></head><body style="font-family:Arial;padding:40pt;text-align:center;color:#666;">Aucune tâche planifiée pour ce chantier.</body></html>`;
    }

    // Plage de dates
    const dates = rows.flatMap(r => r.dateFin ? [r.date, r.dateFin] : [r.date]);
    let dateMin = new Date(Math.min(...dates.map(d => d.getTime())));
    let dateMax = new Date(Math.max(...dates.map(d => d.getTime())));
    dateMin = addDays(dateMin, -2);
    dateMax = addDays(dateMax, 10);
    const days = [];
    for (let d = startOfDay(dateMin); d <= dateMax; d = addDays(d, 1)) {
      if (!isWeekend(d)) days.push(new Date(d));
    }
    const dayIndex = (d) => {
      const target = isoDay(d);
      return days.findIndex(x => isoDay(x) === target);
    };
    const dureeJours = (t) => {
      const h = parseFloat(t.heures_estimees);
      if (!h || isNaN(h) || h <= 0) return 1;
      return Math.max(1, Math.ceil(h / 7));
    };

    // Mois pour l'en-tête (rowspans en colspan ici)
    const monthsHeader = [];
    let lastMonthKey = "";
    days.forEach((d) => {
      const k = `${d.getFullYear()}-${d.getMonth()}`;
      if (k !== lastMonthKey) {
        monthsHeader.push({ label: d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }), span: 1 });
        lastMonthKey = k;
      } else {
        monthsHeader[monthsHeader.length - 1].span += 1;
      }
    });

    // Tri des rows
    rows.sort((a, b) => {
      if (a.lot.id !== b.lot.id) return a.lot.id.localeCompare(b.lot.id);
      if (a.ouvrage.id !== b.ouvrage.id) return (libelleOuvrage(a.ouvrage) || "").localeCompare(libelleOuvrage(b.ouvrage) || "");
      return a.date.getTime() - b.date.getTime();
    });
    // Non planifiées : ordre chrono métier (même règle que l'écran Gantt).
    sortByChrono(orphans, chronoGroupes);

    // Build les lignes regroupées par lot
    let html = "";
    let lastLotId = null;
    rows.forEach((r) => {
      if (r.lot.id !== lastLotId) {
        html += `<tr class="lot-row" style="background:color-mix(in srgb, ${r.lot.couleur} 18%, #fff);">
          <td colspan="${days.length + 1}" style="padding:5pt 8pt;font-size:8pt;font-weight:800;letter-spacing:.5pt;text-transform:uppercase;color:#1a1f2e;border-top:1pt solid #ccc;border-bottom:1pt solid #ccc;">
            <span style="display:inline-block;width:9pt;height:9pt;background:${r.lot.couleur};border-radius:2pt;vertical-align:middle;margin-right:6pt;"></span>
            ${esc(r.lot.label)}
          </td>
        </tr>`;
        lastLotId = r.lot.id;
      }
      // fromCR : la barre couvre la fenêtre réelle premier → dernier CR
      // (mêmes règles que l'écran Gantt) ; sinon date_prevue + durée estimée.
      let startIdx = dayIndex(r.date);
      if (startIdx < 0 && r.fromCR) startIdx = days.findIndex(x => x.getTime() >= r.date.getTime());
      let spanDays;
      if (r.fromCR) {
        let end = days.length - 1;
        while (end > startIdx && days[end].getTime() > r.dateFin.getTime()) end--;
        spanDays = Math.max(1, end - startIdx + 1);
      } else {
        spanDays = Math.min(days.length - Math.max(0, startIdx), dureeJours(r.tache));
      }
      const av = Math.max(0, Math.min(100, parseInt(r.tache.avancement) || 0));
      const barColor = av >= 100 ? "#22c55e" : r.lot.couleur;
      const cells = days.map((d, i) => {
        const inBar = startIdx >= 0 && i >= startIdx && i < startIdx + spanDays;
        const isFirst = inBar && i === startIdx;
        const today = isoDay(d) === todayISO;
        const bg = inBar
          ? `color-mix(in srgb, ${barColor} 70%, transparent)`
          : (today ? "#fff4b8" : "transparent");
        return `<td style="border-right:0.5pt solid #eee;padding:0;height:18pt;background:${bg};font-size:7pt;color:#000;overflow:hidden;white-space:nowrap;">
          ${isFirst ? `<div style="padding:0 4pt;font-weight:700;overflow:hidden;text-overflow:ellipsis;">${esc((nomTache(r.tache) || "").slice(0, 40))}${av > 0 ? ` · ${av}%` : ""}</div>` : ""}
        </td>`;
      }).join("");
      html += `<tr style="break-inside:avoid;page-break-inside:avoid;">
        <td style="padding:4pt 8pt;border-right:1pt solid #ccc;border-bottom:0.5pt solid #eee;font-size:8pt;color:#1a1f2e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:140pt;">
          <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;">${esc(nomTache(r.tache) || "(sans nom)")}</div>
          <div style="font-size:7pt;color:#888;overflow:hidden;text-overflow:ellipsis;">${esc(libelleOuvrage(r.ouvrage) || "")}${r.fromCR ? " · d'après CR" : ""}</div>
        </td>
        ${cells}
      </tr>`;
    });

    // En-têtes : mois + jours
    const monthHeaders = monthsHeader.map(m =>
      `<th colspan="${m.span}" style="border-right:1pt solid #ccc;border-bottom:0.5pt solid #ccc;padding:3pt 5pt;font-size:7.5pt;font-weight:700;text-transform:capitalize;color:#444;background:#fafafa;">${esc(m.label)}</th>`
    ).join("");
    const dayHeaders = days.map(d => {
      const today = isoDay(d) === todayISO;
      return `<th style="border-right:0.5pt solid #eee;padding:2pt 0;font-size:6.5pt;font-weight:${today ? 800 : 600};color:${today ? "#9a7a00" : "#666"};background:${today ? "#fff4b8" : "#fafafa"};text-align:center;">${d.getDate()}</th>`;
    }).join("");

    const orphansHTML = orphans.length === 0 ? "" : `
      <div style="margin-top:14pt;padding:8pt 12pt;background:#fff8dc;border:1pt dashed #d4a017;border-radius:4pt;break-inside:avoid;">
        <div style="font-size:8pt;font-weight:700;color:#9a7a00;letter-spacing:.4pt;text-transform:uppercase;margin-bottom:6pt;">Tâches non planifiées (${orphans.length})</div>
        <ul style="margin:0;padding:0 0 0 14pt;font-size:8pt;color:#333;">
          ${orphans.map(r => `<li style="margin-bottom:2pt;">${esc(nomTache(r.tache) || "(sans nom)")} <span style="color:#888;">— ${esc(libelleOuvrage(r.ouvrage) || "")}</span></li>`).join("")}
        </ul>
      </div>`;

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Gantt ${esc(titre)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:Arial,Helvetica,sans-serif;color:#1a1f2e;font-size:9pt;}
  table{border-collapse:collapse;table-layout:fixed;width:100%;}
  th,td{vertical-align:middle;}
  thead{display:table-header-group;}
  tbody{display:table-row-group;}
  @page{size:A4 landscape;margin:8mm;}
  @page {
    @bottom-left   { content: "Profero Rénovation — Gantt"; font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
    @bottom-center { content: "${esc(titre)}"; font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
    @bottom-right  { content: "Page " counter(page) " / " counter(pages); font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
  }
  @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}
</style></head><body>
  <table style="margin-bottom:10pt;width:100%;border-collapse:collapse;background:#0a0a0a;">
    <tr>
      <td style="padding:8pt 12pt;vertical-align:middle;width:60pt;">
        <img src="${logoUrl}" alt="Profero" style="height:24pt;object-fit:contain;display:block;"/>
      </td>
      <td style="padding:8pt 6pt;vertical-align:middle;white-space:nowrap;">
        <div style="color:#f5c400;font-size:6.5pt;font-weight:700;letter-spacing:1.2pt;text-transform:uppercase;">Gantt chantier</div>
        <div style="color:#fff;font-size:12pt;font-weight:800;line-height:1.1;margin-top:1pt;">${esc(titre)}</div>
      </td>
      <td style="padding:8pt 10pt;vertical-align:middle;text-align:right;color:rgba(255,255,255,.7);font-size:8pt;white-space:nowrap;">
        ${rows.length} tâche${rows.length>1?"s":""} planifiée${rows.length>1?"s":""} · Édité le ${dateGen}
      </td>
    </tr>
  </table>
  <table>
    <colgroup>
      <col style="width:140pt;"/>
      ${days.map(() => `<col/>`).join("")}
    </colgroup>
    <thead>
      <tr>
        <th rowspan="2" style="border-right:1pt solid #ccc;border-bottom:1pt solid #ccc;background:#fafafa;padding:4pt 8pt;font-size:7.5pt;font-weight:800;letter-spacing:.4pt;text-transform:uppercase;color:#444;text-align:left;">Tâche / Ouvrage</th>
        ${monthHeaders}
      </tr>
      <tr>${dayHeaders}</tr>
    </thead>
    <tbody>
      ${html}
    </tbody>
  </table>
  ${orphansHTML}
</body></html>`;
  };

  const exportGanttPDF = () => {
    try {
      const html = buildGanttHTML();
      const w = window.open("", "_blank", "width=1100,height=700");
      if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
      w.document.title = `Gantt-${chantier?.nom || chantierId}`;
      w.document.write(html);
      w.document.close();
      w.onload = () => setTimeout(() => { w.focus(); w.print(); }, 350);
    } catch (e) {
      alert("Erreur génération PDF Gantt : " + (e.message || e));
    }
  };

  // ── Export PDF Rang (Point 4a) — l'ordre logique par rangs ──────────────────
  // Même patron que les autres exports : HTML → fenêtre → print. Portrait A4.
  const buildRangHTML = () => {
    const esc = (s) => (s || "").toString().replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const logoUrl = `${window.location.origin}${LOGO_RENO_H}`;
    const dateGen = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
    const titre = chantier?.nom || chantierId;

    const { parRang, sources, incoherences } = calculerRangs(ouvrages, chronoGroupes);
    const effectifs = predecesseursEffectifs(ouvrages, chronoGroupes);
    const index = new Map();
    ouvrages.forEach(o => (o.taches || []).forEach(t => { if (t?.id != null) index.set(String(t.id), t); }));
    const gById = new Map((chronoGroupes || []).map(g => [g.id, g]));
    const nomDe = (id) => { const x = index.get(String(id)); return x ? (nomTache(x) || "(sans nom)") : "(tâche supprimée)"; };

    if (parRang.length === 0) {
      return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Rang ${esc(titre)}</title></head><body style="font-family:Arial;padding:40pt;text-align:center;color:#666;">Aucune tâche à ranger — organise d'abord la vue Chronologique.</body></html>`;
    }

    const bandes = parRang.map((ids, i) => {
      const visibles = ids.filter(id => sources.get(id) !== "hors_chaine");
      if (visibles.length === 0) return "";
      const lignes = visibles.map(id => {
        const t = index.get(id);
        const g = gById.get(t?.chrono_groupe_id);
        const preds = effectifs.get(id)?.ids || [];
        const src = sources.get(id);
        const h = parseFloat(t?.heures_vendues) || parseFloat(t?.heures_estimees) || 0;
        return `<tr style="break-inside:avoid;">
          <td style="padding:3pt 8pt;border-bottom:0.5pt solid #eee;font-size:8pt;white-space:nowrap;">
            <span style="display:inline-block;width:8pt;height:8pt;background:${g?.couleur || "#888"};border-radius:2pt;vertical-align:middle;margin-right:5pt;"></span>
            <strong>${esc(nomTache(t) || "(sans nom)")}</strong>
          </td>
          <td style="padding:3pt 8pt;border-bottom:0.5pt solid #eee;font-size:7.5pt;color:#666;white-space:nowrap;">${esc(g?.nom || "à classer")}</td>
          <td style="padding:3pt 8pt;border-bottom:0.5pt solid #eee;font-size:7.5pt;color:#666;text-align:right;white-space:nowrap;">${h ? `${h} h` : "—"}</td>
          <td style="padding:3pt 8pt;border-bottom:0.5pt solid #eee;font-size:7.5pt;color:#666;">
            ${preds.length === 0 ? "<em>aucun prédécesseur</em>" : `← ${preds.map(nomDe).map(esc).join(", ")}`}
            <span style="color:#999;"> (${src === "explicite" ? "saisi" : "auto"})</span>
          </td>
        </tr>`;
      }).join("");
      return `<div style="break-inside:avoid;margin-bottom:8pt;">
        <div style="padding:4pt 8pt;background:#f3f4f6;border-left:3pt solid #1a1f2e;font-size:8.5pt;font-weight:800;color:#1a1f2e;">
          Rang ${i + 1}${visibles.length > 1 ? ` — ${visibles.length} tâches en parallèle` : ""}
        </div>
        <table style="width:100%;border-collapse:collapse;">${lignes}</table>
      </div>`;
    }).join("");

    const { cycles, bloquees, ordresContradictoires, introuvables } = incoherences;
    const incoHTML = (cycles.length + bloquees.length + ordresContradictoires.length + introuvables.length) === 0 ? "" : `
      <div style="margin-top:10pt;padding:8pt 12pt;background:#fdf0f0;border:1pt dashed #e15a5a;border-radius:4pt;break-inside:avoid;">
        <div style="font-size:8pt;font-weight:700;color:#b34040;letter-spacing:.4pt;text-transform:uppercase;margin-bottom:6pt;">Incohérences détectées</div>
        <ul style="margin:0;padding:0 0 0 14pt;font-size:8pt;color:#333;">
          ${cycles.map(c => `<li>Cycle : ${c.map(nomDe).map(esc).join(" → ")} → ${esc(nomDe(c[0]))}</li>`).join("")}
          ${bloquees.map(id => `<li>« ${esc(nomDe(id))} » : bloquée par un cycle en amont</li>`).join("")}
          ${ordresContradictoires.map(x => `<li>« ${esc(nomDe(x.tacheId))} » est placée avant son prédécesseur « ${esc(nomDe(x.predId))} »</li>`).join("")}
          ${introuvables.map(x => `<li>« ${esc(nomDe(x.tacheId))} » référence une tâche supprimée (ignorée)</li>`).join("")}
        </ul>
      </div>`;

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Rang ${esc(titre)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:Arial,Helvetica,sans-serif;color:#1a1f2e;font-size:9pt;}
  @page{size:A4;margin:12mm;}
  @page {
    @bottom-left   { content: "Profero Rénovation — Ordre logique (rangs)"; font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
    @bottom-center { content: "${esc(titre)}"; font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
    @bottom-right  { content: "Page " counter(page) " / " counter(pages); font-size: 8pt; color: #999; font-family: Arial, sans-serif; }
  }
  @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}
</style></head><body>
  <table style="margin-bottom:10pt;width:100%;border-collapse:collapse;background:#0a0a0a;">
    <tr>
      <td style="padding:8pt 12pt;vertical-align:middle;width:60pt;">
        <img src="${logoUrl}" alt="Profero" style="height:24pt;object-fit:contain;display:block;"/>
      </td>
      <td style="padding:8pt 6pt;vertical-align:middle;white-space:nowrap;">
        <div style="color:#f5c400;font-size:6.5pt;font-weight:700;letter-spacing:1.2pt;text-transform:uppercase;">Ordre logique — méthode des rangs</div>
        <div style="color:#fff;font-size:12pt;font-weight:800;line-height:1.1;margin-top:1pt;">${esc(titre)}</div>
      </td>
      <td style="padding:8pt 10pt;vertical-align:middle;text-align:right;color:rgba(255,255,255,.7);font-size:8pt;white-space:nowrap;">
        Les tâches d'un même rang peuvent se faire en même temps · Édité le ${dateGen}
      </td>
    </tr>
  </table>
  ${bandes}
  ${incoHTML}
</body></html>`;
  };

  const exportRangPDF = () => {
    try {
      const html = buildRangHTML();
      const w = window.open("", "_blank", "width=900,height=700");
      if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
      w.document.title = `Rang-${chantier?.nom || chantierId}`;
      w.document.write(html);
      w.document.close();
      w.onload = () => setTimeout(() => { w.focus(); w.print(); }, 350);
    } catch (e) {
      alert("Erreur génération PDF Rang : " + (e.message || e));
    }
  };

  // ── Statut sauvegarde ──
  const statusColor = autoSaveStatus === "saved"   ? "#22c55e"
                    : autoSaveStatus === "saving"  ? acc.accent
                    : autoSaveStatus === "error"   ? "#e15a5a"
                    : autoSaveStatus === "conflit" ? "#e15a5a"
                    : "#f5a623";
  const statusLbl = autoSaveStatus === "saved"   ? "Sauvegardé"
                  : autoSaveStatus === "saving"  ? "Sauvegarde…"
                  : autoSaveStatus === "error"   ? "Erreur"
                  : autoSaveStatus === "conflit" ? "Sauvegarde suspendue"
                  : "Modif en cours";

  // Recharge la version récente. Remplace l'état local : la dernière
  // modification non enregistrée est perdue, et on le dit AVANT.
  const rechargerVersionRecente = async () => {
    if (rechargeEnCours) return;
    const ok = window.confirm(
      "Votre dernière modification non enregistrée sera perdue et devra être refaite.\n\n"
      + "Recharger la version récente du phasage ?");
    if (!ok) return;
    setRechargeEnCours(true);
    try {
      const { data: lignes, error } = await supabase.from("phasages")
        .select("*").eq("chantier_id", chantierId).limit(5);
      const data = choisirPhasage(lignes);
      if (error || !data) {
        console.warn("rechargement phasage:", error?.message || "introuvable");
        window.alert("Le rechargement n'a pas abouti. Vérifiez votre connexion et réessayez.");
        return;
      }
      setPhasage(data);
      phasageIdRef.current = data.id;
      fileRef.current = apresRechargement(fileRef.current, data.revision ?? 0);
      setConflitInfo(null);
      setBandeauReduit(false);
      setAutoSaveStatus("saved");
    } finally {
      setRechargeEnCours(false);
    }
  };

  // Sortie protégée tant qu'une modification n'est pas enregistrée — en
  // attente, en vol, ou bloquée par un conflit.
  const nonEnregistre = autoSaveStatus === "pending"
    || autoSaveStatus === "saving"
    || autoSaveStatus === "error"
    || autoSaveStatus === "conflit";
  useDirtyGuard("phasage-v2", nonEnregistre);
  useEffect(() => {
    if (!nonEnregistre) return undefined;
    const avantFermeture = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avantFermeture);
    return () => window.removeEventListener("beforeunload", avantFermeture);
  }, [nonEnregistre]);

  // ── Actions de l'en-tête : un seul gestionnaire par action, appelé par le
  // bandeau ordinateur ET par le menu « ⋯ » du téléphone (aucune logique
  // dupliquée entre les deux affichages).
  const chantierOuvertEntete = chantierId ? chantiers.find(c => String(c.id) === String(chantierId)) : null;
  // Retour à la fiche du chantier : absent si le rôle n'a pas la fiche chantier.
  const peutOuvrirFicheChantier = !!(onOuvrirChantier && chantierId && chantierOuvertEntete);
  // Retour à l'opération : absent sans opération ou sans la page Opérations.
  const operationIdEntete = onOuvrirOperation && chantierId ? chantierOuvertEntete?.operation_id : null;
  // Modification non enregistrée : on demande confirmation avant de quitter.
  const quitterPhasageConfirme = () =>
    !nonEnregistre || window.confirm("Une modification du phasage n'est pas encore enregistrée. Quitter quand même ?");
  const allerFicheChantier = () => {
    if (!quitterPhasageConfirme()) return;
    onOuvrirChantier(chantierId);
  };
  const allerOperation = () => {
    if (!quitterPhasageConfirme()) return;
    onOuvrirOperation(operationIdEntete);
  };
  // PDF de la vue affichée (même export qu'avant, selon la vue).
  const exporterPdfVue = viewMode === "gantt" ? exportGanttPDF : viewMode === "previsionnel" ? exportPrevisionnelPDF : viewMode === "chrono" ? exportChronoPDF : viewMode === "rang" ? exportRangPDF : exportRapportPDF;
  const titrePdfVue = viewMode === "gantt" ? "Exporter le Gantt en PDF (paysage)" : viewMode === "previsionnel" ? "Exporter le prévisionnel client en PDF" : viewMode === "chrono" ? "Exporter le planning chantier en PDF (par groupe)" : viewMode === "rang" ? "Exporter l'ordre logique par rangs en PDF" : "Exporter le phasage en PDF";
  const suffixePdfVue = viewMode === "gantt" ? "Gantt" : viewMode === "previsionnel" ? "Prévisionnel" : viewMode === "chrono" ? "Planning" : viewMode === "rang" ? "Rang" : "";
  // Vues du phasage (pastilles sur ordinateur, liste dans le menu « ⋯ »).
  const VUES_PHASAGE = [
    { id: "list",         icon: LayoutGrid,        label: "Liste" },
    { id: "chrono",       icon: ListOrdered,       label: "Chronologique" },
    { id: "rang",         icon: Network,           label: "Rang" },
    { id: "gantt",        icon: GanttChartSquare,  label: "Gantt" },
    { id: "previsionnel", icon: Calendar,          label: "Prévisionnel" },
  ];
  const optionsChantiers = (
    <>
      <option value="">— Sélectionner un chantier —</option>
      {chantiers.map(c => <option key={c.id} value={c.id}>{c.nom}</option>)}
    </>
  );

  const noChantier = !chantierId;

  return (
    <div className="p2-root" style={{ flex: 1, display: "flex", flexDirection: "column", background: T.bg, overflow: "hidden" }}>
      {/* ── Conflit : le phasage a changé ailleurs ──────────────────────────
          Bandeau bloquant. Aucune réécriture automatique, aucun « forcer » :
          la seule issue est de recharger la version récente. */}
      {conflitInfo && !bandeauReduit && (
        <div className="fenetre-mobile-fond p2-fenetre-fond" style={{
          position: "fixed", inset: 0, zIndex: 950,
          background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        }}>
          <div className="fenetre-mobile p2-fenetre p2-fenetre-padde" style={{
            width: "min(520px, 100%)", background: T.modal || T.surface,
            border: `1px solid ${T.border}`, borderRadius: RADIUS.xl,
            boxShadow: "0 24px 60px rgba(0,0,0,0.45)", padding: 20,
          }}>
            <div className="p2-fenetre-entete" style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <Icon as={AlertTriangle} size={19} style={{ color: "#e15a5a" }}/>
              <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>
                Sauvegarde suspendue
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: FONT.sm.size, color: T.text, lineHeight: 1.55 }}>
              Le phasage a été modifié ailleurs. Votre dernière modification n'a pas été
              enregistrée afin de protéger les nouvelles données.
            </div>
            <div style={{ marginTop: 8, fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.55 }}>
              Cela peut notamment arriver lorsqu'un matériau suggéré vient d'être accepté.
            </div>
            <div className="p2-fenetre-actions" style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 18, flexWrap: "wrap" }}>
              <button onClick={() => setBandeauReduit(true)} style={{
                padding: "9px 16px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
                background: "transparent", color: T.textSub, fontFamily: "inherit",
                fontSize: FONT.sm.size, cursor: "pointer",
              }}>Consulter l'écran</button>
              <button onClick={rechargerVersionRecente} disabled={rechargeEnCours} style={{
                padding: "9px 20px", borderRadius: RADIUS.md, border: "none",
                background: rechargeEnCours ? T.border : acc.accent,
                color: rechargeEnCours ? T.textMuted : acc.onAccent,
                fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                cursor: rechargeEnCours ? "default" : "pointer",
              }}>{rechargeEnCours ? "Rechargement…" : "Recharger la version récente"}</button>
            </div>
          </div>
        </div>
      )}

      {/* Indication PERSISTANTE tant que la sauvegarde est suspendue, même
          quand le bandeau a été réduit pour consulter l'écran. */}
      {conflitInfo && bandeauReduit && (
        <div style={{
          display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap",
          padding: "8px 14px", background: "#e15a5a18",
          borderBottom: "1px solid #e15a5a55", color: "#e15a5a",
          fontSize: FONT.sm.size, fontWeight: 700,
        }}>
          <Icon as={AlertTriangle} size={14}/>
          Sauvegarde suspendue : le phasage a été modifié ailleurs. Vos modifications ne sont plus enregistrées.
          <button onClick={() => setBandeauReduit(false)} style={{
            marginLeft: "auto", padding: "5px 12px", borderRadius: RADIUS.sm, border: "none",
            background: acc.accent, color: acc.onAccent, fontFamily: "inherit",
            fontSize: FONT.xs.size + 1, fontWeight: 800, cursor: "pointer",
          }}>Recharger</button>
        </div>
      )}
      {/* CSS bubbles — couleur de chaque bulle = --bubble-color (var inline). */}
      <style>{`
        /* Mobile : le scroll passe au niveau de la PAGE (sur desktop chaque
           vue scrolle en interne sous le bandeau KPI ; sur mobile ce bandeau
           empilé pouvait dépasser l'écran et rendre la vue inatteignable). */
        @media(max-width:767px) {
          .p2-root { overflow-y: auto !important; -webkit-overflow-scrolling: touch; }
          .p2-kpi-grid { grid-template-columns: 1fr 1fr !important; gap: 8px !important; }
          /* Téléphone (tâche 13e) : pas de survol au doigt → le bouton
             « comptes rendus » des bulles reste visible ; fenêtres de
             planification et d'import en lignes lisibles ; avis « plus
             confortable sur ordinateur » au-dessus du Gantt et des rangs. */
          .p2-root .p2-cr-btn { opacity: 1; }
          .p2-root .p2-mini-chip { font-size: 12px; }
          .p2-root .p2-planif-grille { grid-template-columns: 1fr 1fr !important; }
          .p2-root .p2-import-ligne { grid-template-columns: 28px repeat(4, minmax(0, 1fr)) !important; row-gap: 6px; }
          .p2-root .p2-import-ligne > :nth-child(2) { grid-column: 2 / -1; }
          .p2-root .p2-import-ligne > :nth-child(3) { grid-column-start: 2; }
          .p2-root .p2-avis-ordi { display: block !important; }
          /* Bandeau : le choix du chantier passe sous le titre (pleine
             largeur) au lieu d'écraser « Phasage » en « Ph… ». */
          .p2-root div:has(> .p2-hero-choix) { flex-wrap: wrap; }
          .p2-root .p2-hero-choix { min-width: 0 !important; flex: 1 1 100%; }
          .p2-root .p2-hero-choix select { padding-left: 32px !important; padding-right: 32px !important; }
          /* Carte de tâche (projet « Phasage sur téléphone », tâche 2).
             La grille « 1fr » d'App.jsx prenait la largeur MINIMALE de son
             contenu (en-tête des tâches non repliable) : la colonne Tâches
             mesurait ~700 px dans un écran de 390. minmax(0, 1fr) la tient
             dans l'écran ; l'en-tête passe à la ligne. */
          .p2-root .p2-cols { grid-template-columns: minmax(0, 1fr) !important; }
          .p2-root .p2-cols > .p2-pane { min-width: 0; }
          .p2-root .p2-pane-taches > .p2-col-entete-taches { flex-wrap: wrap; row-gap: 6px; }
          /* Projet v2, tâche 1 : ouvrage dense. Au niveau Tâches, c'est la
             page qui défile (et non plus la seule liste) : l'en-tête du
             Phasage et le bandeau d'avancement s'effacent en faisant défiler,
             le chemin (52 px + bordure) et les pastilles de filtre restent
             collés en haut, la liste prend tout le reste de l'écran. */
          .p2-root .p2-cols.show-taches { flex: 0 0 auto !important; }
          .p2-root .p2-cols.show-taches .p2-pane-taches > .p2-col-corps { overflow: visible !important; flex: none !important; padding-top: 0 !important; }
          .p2-root .p2-pane-taches > .p2-col-entete-taches { padding: 6px 10px !important; }
          .p2-root .p2-filtres-dense { position: sticky; top: 53px; z-index: 4; }
          .p2-root .p2-ligne-dense:focus-visible { outline: 2px solid ${acc.accent}; outline-offset: -2px; }
          /* Projet v2, tâche 3 : l'appui long choisit une tâche — ni menu du
             navigateur ni sélection de texte sous le doigt ; case de 22 px. */
          .p2-root .p2-ligne-dense { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
          .p2-root .p2-case-choix { width: 22px; height: 22px; accent-color: ${acc.accent}; }
          /* Tâche 4 : tâche ouverte depuis la recherche, soulignée quelques secondes. */
          .p2-root .p2-recherche-mobile input::-webkit-search-cancel-button { -webkit-appearance: none; display: none; }
          .p2-root .p2-ligne-dense[data-tache-trouvee="oui"] { outline: 3px solid ${acc.accent}; outline-offset: -3px; }
          /* Tâche 5 : la bulle ronde « Mes tâches » (48 px, posée à 82 px du
             bas, au-dessus de la barre du bas) cachait la dernière carte.
             Espace libre en fin de chaque colonne : la dernière carte remonte
             au-dessus de la bulle. Rien ne bouge sur les autres pages. */
          .p2-root .p2-col-corps::after { content: ""; display: block; height: 88px; }
          /* Tâche 5 : fenêtres du Phasage en plein écran. Zone visible de
             l'écran (clavier compris, variables écrites par useEcranVisible) ;
             en-tête (titre + Fermer) collé en haut, barre d'actions collée en
             bas, le contenu défile entre les deux. Ces classes complètent
             fenetre-mobile / fenetre-mobile-fond (règle commune d'App.jsx). */
          .p2-fenetre-fond, .p2-ecran-visible { top: var(--ecran-visible-haut, 0px) !important; bottom: auto !important;
            height: var(--ecran-visible-hauteur, 100dvh) !important; }
          .p2-ecran-visible > .fenetre-mobile { max-height: min(88dvh, var(--ecran-visible-hauteur, 100dvh)) !important; }
          .p2-fenetre-fond { align-items: stretch !important; justify-content: stretch !important; padding: 0 !important; }
          .p2-fenetre { width: 100% !important; max-width: 100% !important; height: 100% !important; max-height: 100% !important;
            margin: 0 !important; border-radius: 0 !important; box-shadow: none !important; box-sizing: border-box !important;
            display: flex !important; flex-direction: column !important; overflow-y: auto !important; overflow-x: hidden !important;
            overscroll-behavior: contain; }
          .p2-fenetre > * { flex-shrink: 0; min-width: 0; }
          .p2-fenetre > .p2-fenetre-corps { flex: 1 0 auto; }
          .p2-fenetre-entete { position: sticky !important; top: 0 !important; z-index: 3; background: inherit; }
          .p2-fenetre-actions { position: sticky !important; bottom: 0 !important; z-index: 3; background: inherit; margin-top: auto !important;
            flex-wrap: wrap; padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px)) !important; }
          .p2-fenetre-actions button { min-height: 44px !important; }
          .p2-fenetre-fermer { min-width: 44px !important; min-height: 44px !important; display: inline-flex !important;
            align-items: center; justify-content: center; }
          .p2-fenetre input:not([type="checkbox"]):not([type="radio"]), .p2-fenetre select, .p2-fenetre textarea { font-size: 16px !important; min-width: 0; }
          /* Fenêtres dont la boîte porte elle-même la marge intérieure : la
             marge passe sur ses enfants, pour que l'en-tête et la barre
             d'actions collent au bord de l'écran. */
          .p2-fenetre.p2-fenetre-padde { padding: 0 !important; }
          .p2-fenetre-padde > * { padding-left: 16px !important; padding-right: 16px !important; }
          .p2-fenetre-padde > :first-child { padding-top: 16px !important; }
          .p2-fenetre-padde > .p2-fenetre-entete { padding-bottom: 10px !important; margin-bottom: 0 !important; }
          .p2-fenetre-padde > .p2-fenetre-actions { padding-top: 12px !important; border-top: 1px solid rgba(127, 127, 127, 0.25); }
        }
        ${cssLisibiliteMobile("p2-root")}
        .p2-bubble {
          --c: var(--bubble-color, #888);
          /* --av : 0% par défaut. Surchargé inline sur les bulles tâches
             avec le % d'avancement. Le linear-gradient crée une vraie
             barre de progression à l'intérieur de la bulle : la partie
             gauche (jusqu'à --av) est saturée, la droite reste discrète. */
          background: linear-gradient(to right,
            color-mix(in srgb, var(--c) 45%, transparent) 0,
            color-mix(in srgb, var(--c) 45%, transparent) var(--av, 0%),
            color-mix(in srgb, var(--c) 10%, transparent) var(--av, 0%),
            color-mix(in srgb, var(--c) 10%, transparent) 100%
          );
          border: 1px solid color-mix(in srgb, var(--c) 25%, transparent);
          border-left: 4px solid var(--c);
          border-radius: 12px;
          padding: 11px 14px;
          margin: 8px 4px;
          cursor: pointer;
          color: ${T.text};
          font-size: ${FONT.sm.size}px;
          transition: transform .14s ease, border-color .14s ease, box-shadow .14s ease;
          will-change: transform;
        }
        .p2-bubble:hover {
          background: linear-gradient(to right,
            color-mix(in srgb, var(--c) 60%, transparent) 0,
            color-mix(in srgb, var(--c) 60%, transparent) var(--av, 0%),
            color-mix(in srgb, var(--c) 22%, transparent) var(--av, 0%),
            color-mix(in srgb, var(--c) 22%, transparent) 100%
          );
          border-color: color-mix(in srgb, var(--c) 55%, transparent);
          transform: scale(1.02);
          box-shadow: 0 6px 18px color-mix(in srgb, var(--c) 28%, transparent);
        }
        .p2-bubble.active {
          background: linear-gradient(to right,
            color-mix(in srgb, var(--c) 55%, transparent) 0,
            color-mix(in srgb, var(--c) 55%, transparent) var(--av, 0%),
            color-mix(in srgb, var(--c) 22%, transparent) var(--av, 0%),
            color-mix(in srgb, var(--c) 22%, transparent) 100%
          );
          border-color: var(--c);
          box-shadow: 0 0 0 2px color-mix(in srgb, var(--c) 32%, transparent);
        }
        .p2-bubble-form {
          background: color-mix(in srgb, var(--c) 14%, transparent);
          border: 1px solid color-mix(in srgb, var(--c) 45%, transparent);
          border-left: 4px solid var(--c);
          border-radius: 12px;
          padding: 14px 16px;
          margin: 8px 4px;
          box-shadow: 0 4px 16px color-mix(in srgb, var(--c) 18%, transparent);
        }
        .p2-edit-btn:hover {
          background: var(--c) !important;
          border-color: var(--c) !important;
          color: #000 !important;
        }
        /* Bouton "comptes rendus" : masqué, révélé au survol de la bulle. */
        .p2-cr-btn { opacity: 0; transition: opacity .12s, background .12s, color .12s; }
        .p2-bubble:hover .p2-cr-btn { opacity: 1; }
        .p2-cr-btn:hover {
          background: var(--c) !important;
          border-color: var(--c) !important;
          color: #000 !important;
        }
        .p2-kpi-clic { transition: border-color .12s, transform .12s, box-shadow .12s; }
        .p2-kpi-clic:hover {
          border-color: #f97316 !important;
          transform: translateY(-1px);
          box-shadow: 0 4px 14px rgba(249,115,22,0.18);
        }
        /* Bulle tâche : un panneau d'accès rapide se déplie au hover,
           permettant d'éditer heures réelles + ouvriers sans ouvrir la modale.
           Tout est en CSS pour rester fluide (pas de state React qui flicker). */
        .p2-tache-expand {
          max-height: 0;
          opacity: 0;
          overflow: hidden;
          transition: max-height .22s ease, opacity .15s ease, margin-top .22s ease, padding .22s ease;
          margin-top: 0;
          padding-top: 0;
        }
        .p2-bubble:hover .p2-tache-expand {
          max-height: 220px;
          opacity: 1;
          margin-top: 8px;
          padding-top: 8px;
          border-top: 1px solid color-mix(in srgb, var(--c) 45%, transparent);
        }
        .p2-mini-chip {
          padding: 3px 9px;
          border-radius: 99px;
          font-size: 10px;
          font-weight: 700;
          cursor: pointer;
          font-family: inherit;
          border: 1px solid ${T.border};
          background: rgba(255,255,255,0.04);
          color: ${T.textSub};
          transition: all .12s;
        }
        .p2-mini-chip.sel {
          background: color-mix(in srgb, var(--c) 30%, transparent);
          border-color: var(--c);
          color: ${T.text};
        }
        .p2-mini-chip:hover {
          background: color-mix(in srgb, var(--c) 20%, transparent);
        }
      `}</style>

      {/* ── Bandeau (demande de François du 05/12/2026) : même présentation
           que Banque / Bilan de semaine. Titre, sélecteur de chantier, état
           de la sauvegarde, vues en pastilles et boutons d'action (inchangés). ── */}
      {/* ── Téléphone : en-tête compact sur une ligne (projet « Phasage
           utilisable sur téléphone », tâche 1). Retour, nom du chantier (qui
           ouvre le même choix du chantier), état de la sauvegarde en
           pastille — erreurs et conflit compris, jamais masqués — et menu
           « ⋯ » qui range tout le reste du bandeau ordinateur. ── */}
      {isMobile && (
        <div className="p2-bandeau p2-entete-mobile" style={{
          flexShrink: 0, display: "flex", alignItems: "center", gap: 4,
          minHeight: 56, padding: "6px 6px 6px 4px",
          background: T.bg, borderBottom: `1px solid ${T.border}`,
        }}>
          {(peutOuvrirFicheChantier || operationIdEntete) && (
            <button type="button"
              data-entete-mobile="retour"
              onClick={peutOuvrirFicheChantier ? allerFicheChantier : allerOperation}
              aria-label={peutOuvrirFicheChantier ? "Retour à la fiche chantier" : "Retour à l'opération"}
              title={peutOuvrirFicheChantier ? "Retour à la fiche de ce chantier" : "Retour à la fiche de l'opération de ce chantier"}
              style={{
                flexShrink: 0, width: 44, height: 44, display: "inline-flex", alignItems: "center", justifyContent: "center",
                background: "transparent", border: "none", borderRadius: RADIUS.md, color: T.text, cursor: "pointer", padding: 0,
              }}>
              <Icon as={ArrowLeft} size={20}/>
            </button>
          )}
          <label data-entete-mobile="chantier" style={{
            position: "relative", flex: 1, minWidth: 0, minHeight: 44,
            display: "flex", flexDirection: "column", justifyContent: "center",
            paddingLeft: (peutOuvrirFicheChantier || operationIdEntete) ? 0 : 8, cursor: "pointer",
          }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, lineHeight: 1.2 }}>Phasage</span>
            <span style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0,
              fontSize: 16, fontWeight: 800, color: chantierId ? T.text : T.textMuted, lineHeight: 1.25 }}>
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>
                {chantierOuvertEntete?.nom || (chantierId ? "Chantier" : "Choisir un chantier")}
              </span>
              <Icon as={ChevronDown} size={16} color={T.textMuted} style={{ flexShrink: 0 }}/>
            </span>
            {/* Même liste et même choix que le sélecteur ordinateur : la
                liste native du téléphone s'ouvre au toucher du nom. */}
            <select
              aria-label="Choisir le chantier"
              value={chantierId}
              onChange={e => setChantierId(e.target.value)}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0,
                cursor: "pointer", fontSize: 16, border: "none", appearance: "none", WebkitAppearance: "none" }}>
              {optionsChantiers}
            </select>
          </label>
          {chantierId && (
            <span data-entete-mobile="sauvegarde" role="status" title={statusLbl} style={{
              flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 5,
              fontSize: 12, fontWeight: 700, whiteSpace: "nowrap",
              color: (autoSaveStatus === "error" || autoSaveStatus === "conflit") ? statusColor : T.text,
              background: T.card, border: `1px solid ${statusColor}88`,
              borderRadius: 99, padding: "3px 8px",
            }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: statusColor, flexShrink: 0 }}/>
              {statusLbl}
            </span>
          )}
          {chantierId && (
            <>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={onFilePicked} style={{ display: "none" }}/>
              <button type="button"
                data-entete-mobile="plus"
                onClick={() => setMenuMobileOuvert(true)}
                aria-label="Plus d'actions" aria-haspopup="dialog" aria-expanded={menuMobileOuvert}
                title="Plus d'actions"
                style={{
                  flexShrink: 0, width: 44, height: 44, display: "inline-flex", alignItems: "center", justifyContent: "center",
                  background: T.card, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, cursor: "pointer", padding: 0,
                }}>
                <Icon as={MoreHorizontal} size={22}/>
              </button>
            </>
          )}
        </div>
      )}

      {/* ── Téléphone : menu « ⋯ » en feuille du bas. Chaque entrée appelle
           le même gestionnaire que le bouton ordinateur correspondant, avec
           les mêmes conditions d'affichage, puis referme la feuille. ── */}
      {isMobile && menuMobileOuvert && chantierId && (() => {
        const agir = (fn) => () => { setMenuMobileOuvert(false); fn(); };
        const styleEntree = (actif = false, couleur = null) => ({
          display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 48,
          padding: "10px 14px", borderRadius: RADIUS.md, textAlign: "left",
          border: `1px solid ${actif ? acc.border : "transparent"}`,
          background: actif ? acc.bg10 : "transparent",
          color: couleur || (actif ? acc.accent : T.text),
          fontFamily: "inherit", fontSize: 16, fontWeight: actif ? 800 : 600, cursor: "pointer",
        });
        const titreSection = (txt) => (
          <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: .3, color: T.textMuted,
            textTransform: "uppercase", padding: "12px 14px 4px" }}>{txt}</div>
        );
        const horsDevisAArbitrer = resumeHorsDevis.aArbitrer.nb > 0;
        // Rendue dans document.body : la page est un contexte d'empilement
        // propre, la barre du bas et la bulle « Mes tâches » passeraient sinon
        // par-dessus la feuille.
        return createPortal(
          <div className="fenetre-mobile-fond p2-menu-mobile-fond"
            onClick={() => setMenuMobileOuvert(false)}
            style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.55)",
              display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
            <div className="fenetre-mobile p2-menu-mobile"
              role="dialog" aria-modal="true" aria-label="Plus d'actions"
              onClick={e => e.stopPropagation()}
              style={{ width: "100%", maxHeight: "85dvh", overflowY: "auto", background: T.modal || T.surface,
                borderRadius: "16px 16px 0 0", border: `1px solid ${T.border}`, borderBottom: "none",
                padding: "6px 8px calc(12px + env(safe-area-inset-bottom, 0px))" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 6px 0 14px" }}>
                <div style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 800, color: T.text,
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {chantierOuvertEntete?.nom || "Chantier"}
                </div>
                <button type="button" onClick={() => setMenuMobileOuvert(false)} aria-label="Fermer le menu"
                  style={{ flexShrink: 0, width: 44, height: 44, display: "inline-flex", alignItems: "center", justifyContent: "center",
                    background: "transparent", border: "none", color: T.textSub, cursor: "pointer", padding: 0 }}>
                  <Icon as={X} size={20}/>
                </button>
              </div>

              {/* Vues (chantier sous-traité : Liste seule, comme sur ordinateur). */}
              {!sousTraite && titreSection("Vue")}
              {!sousTraite && VUES_PHASAGE.map(v => (
                <button key={v.id} type="button" data-menu-mobile={`vue-${v.id}`}
                  aria-current={viewMode === v.id ? "true" : undefined}
                  onClick={agir(() => setViewMode(v.id))}
                  style={styleEntree(viewMode === v.id)}>
                  <Icon as={v.icon} size={18}/>
                  <span style={{ flex: 1 }}>{v.label}</span>
                  {viewMode === v.id && <Icon as={Check} size={18}/>}
                </button>
              ))}
              {sousTraite && (
                <div style={{ padding: "12px 14px 4px", fontSize: 15, fontWeight: 700, color: T.textSub }}>
                  Chantier sous-traité — avancement saisi par ouvrage
                </div>
              )}

              {titreSection("Actions")}
              <button type="button" data-menu-mobile="pdf" title={titrePdfVue}
                onClick={agir(exporterPdfVue)} style={styleEntree()}>
                <Icon as={FileDown} size={18}/>
                <span style={{ flex: 1 }}>PDF {suffixePdfVue}</span>
              </button>
              {!sousTraite && (
                <button type="button" data-menu-mobile="preparer"
                  onClick={agir(() => setPreparationOuverte(true))} style={styleEntree()}>
                  <Icon as={ClipboardCheck} size={18}/>
                  <span style={{ flex: 1 }}>Préparer le chantier</span>
                </button>
              )}
              {resumeHorsDevis.taches.length > 0 && (
                <button type="button" data-menu-mobile="hors-devis"
                  onClick={agir(() => setHorsDevisOuvert(true))}
                  style={styleEntree(false, horsDevisAArbitrer ? "#e05c5c" : null)}>
                  <Icon as={Receipt} size={18}/>
                  <span style={{ flex: 1 }}>
                    Hors devis · {resumeHorsDevis.taches.length}{horsDevisAArbitrer ? ` (${resumeHorsDevis.aArbitrer.nb} à arbitrer)` : ""}
                  </span>
                </button>
              )}
              <button type="button" data-menu-mobile="reglages-direction"
                onClick={agir(() => setShowSuiviDirection(true))} style={styleEntree()}>
                <Icon as={Settings} size={18}/>
                <span style={{ flex: 1 }}>Réglages direction (marge cible, prime)</span>
              </button>
              <button type="button" data-menu-mobile="importer-devis"
                onClick={agir(() => fileInputRef.current?.click())} style={styleEntree()}>
                <Icon as={FileSpreadsheet} size={18}/>
                <span style={{ flex: 1 }}>Importer un devis</span>
              </button>

              {(peutOuvrirFicheChantier || operationIdEntete) && titreSection("Aller à")}
              {peutOuvrirFicheChantier && (
                <button type="button" data-menu-mobile="fiche-chantier"
                  onClick={agir(allerFicheChantier)} style={styleEntree()}>
                  <Icon as={Building2} size={18}/>
                  <span style={{ flex: 1 }}>Fiche chantier</span>
                </button>
              )}
              {operationIdEntete && (
                <button type="button" data-menu-mobile="operation"
                  onClick={agir(allerOperation)} style={styleEntree()}>
                  <Icon as={ArrowLeft} size={18}/>
                  <span style={{ flex: 1 }}>Retour à l'opération</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Ordinateur : bandeau inchangé. */}
      {!isMobile && (
      <div className="p2-bandeau" style={{ flexShrink: 0, padding: "12px 16px 10px", background: T.bg }}>
        <MobileHero accent={acc.accent}
          eyebrow={<span style={{ textTransform: "none", display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {/* 12/12/2026 : le Phasage n'est plus dans le menu ; retour à
                l'opération du chantier ouvert (absent sans opération ou si le
                rôle n'a pas la page Opérations). Modification non enregistrée :
                on demande confirmation avant de quitter. */}
            {/* Retour à la fiche du chantier ouvert (absent si le rôle n'a pas
                la fiche chantier) ; même confirmation que le retour opération. */}
            {peutOuvrirFicheChantier && (
              <button type="button"
                onClick={allerFicheChantier}
                title="Retour à la fiche de ce chantier"
                style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "transparent", border: "none",
                  padding: 0, color: "inherit", fontFamily: "inherit", fontSize: "inherit", fontWeight: 800, cursor: "pointer" }}>
                <Icon as={ArrowLeft} size={13}/> Fiche chantier
              </button>
            )}
            {operationIdEntete && (
              <button type="button"
                onClick={allerOperation}
                title="Retour à la fiche de l'opération de ce chantier"
                style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "transparent", border: "none",
                  padding: 0, color: "inherit", fontFamily: "inherit", fontSize: "inherit", fontWeight: 800, cursor: "pointer" }}>
                <Icon as={ArrowLeft} size={13}/> Retour à l'opération
              </button>
            )}
            Phasage · {chantierId ? (chantiers.find(c => String(c.id) === String(chantierId))?.nom || "Chantier") : "Choisissez un chantier"}
            {/* Badge statut sauvegarde — visible seulement si on a un chantier ouvert */}
            {chantierId && (
              <span style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                fontSize: 11.5, fontWeight: 700, letterSpacing: .4, textTransform: "uppercase",
                color: couleurLisibleBandeau(statusColor), background: HERO.caseFond, border: `1px solid ${statusColor}88`,
                borderRadius: 99, padding: "2px 8px",
              }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor }}/>
                {statusLbl}
              </span>
            )}
          </span>}
          title="Phasage"
          right={
              <div className="p2-hero-choix" style={{ position: "relative", minWidth: 240, maxWidth: "100%" }}>
                <Icon as={Building2} size={13} color={T.textMuted}
                  style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}/>
                <select
                  value={chantierId}
                  onChange={e => setChantierId(e.target.value)}
                  style={{
                    width: "100%",
                    appearance: "none", WebkitAppearance: "none", MozAppearance: "none",
                    padding: "9px 32px 9px 32px",
                    borderRadius: RADIUS.md,
                    border: `1px solid ${T.border}`,
                    background: T.fieldBg || T.card,
                    color: chantierId ? T.text : T.textMuted,
                    fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 600,
                    outline: "none", cursor: "pointer",
                  }}>
                  {optionsChantiers}
                </select>
                <Icon as={ChevronDown} size={13} color={T.textMuted}
                  style={{ position: "absolute", right: 11, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}/>
              </div>
          }>
          {chantierId && (
            <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={onFilePicked} style={{ display: "none" }}/>
              {/* Vues : Liste / Chronologique / Rang / Gantt / Prévisionnel
                  (chantier sous-traité : Liste seule, pas de pastilles). */}
              {!sousTraite && <MobileTabs T={T} accent={acc.accent} onAccent={acc.onAccent}
                value={viewMode} onChange={setViewMode}
                tabs={VUES_PHASAGE}/>}
              {sousTraite && (
                <span title="Chantier sous-traité : l'avancement se saisit en % par ouvrage"
                  style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.textSub }}>
                  Chantier sous-traité — avancement saisi par ouvrage
                </span>
              )}
              <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button onClick={exporterPdfVue}
                  title={titrePdfVue}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "8px 14px", borderRadius: RADIUS.md,
                    border: `1px solid ${T.border}`, background: T.card, color: T.textSub,
                    fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
                    transition: "all .12s",
                  }}
                  onMouseEnter={e => { e.currentTarget.style.color = acc.accent; e.currentTarget.style.borderColor = acc.border; }}
                  onMouseLeave={e => { e.currentTarget.style.color = T.textSub; e.currentTarget.style.borderColor = T.border; }}>
                  <Icon as={FileDown} size={14}/>
                  PDF {suffixePdfVue}
                </button>
                {!sousTraite && <button onClick={() => setPreparationOuverte(true)}
                  title="Parcours guidé : pièces du logement, puis répartition des ouvrages par pièce"
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "8px 14px", borderRadius: RADIUS.md,
                    border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent,
                    fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
                  }}>
                  Préparer le chantier
                </button>}
                {resumeHorsDevis.taches.length > 0 && (
                  <button onClick={() => setHorsDevisOuvert(true)}
                    title="Tâches hors devis : réaffecter, intégrer, avenant ou geste commercial"
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 6,
                      padding: "8px 12px", borderRadius: RADIUS.md,
                      border: `1px solid ${resumeHorsDevis.aArbitrer.nb > 0 ? "#e05c5c" : T.border}`, background: T.card,
                      color: resumeHorsDevis.aArbitrer.nb > 0 ? "#e05c5c" : T.textSub,
                      fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
                    }}>
                    Hors devis · {resumeHorsDevis.taches.length}{resumeHorsDevis.aArbitrer.nb > 0 ? ` (${resumeHorsDevis.aArbitrer.nb} à arbitrer)` : ""}
                  </button>
                )}
                <button onClick={() => setShowSuiviDirection(true)} title="Suivi direction (marge cible, prime)"
                  style={{
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    width: 36, height: 36, borderRadius: RADIUS.md,
                    border: `1px solid ${T.border}`, background: T.card, color: T.textSub,
                    cursor: "pointer", transition: "all .12s",
                  }}
                  onMouseEnter={e => { e.currentTarget.style.color = acc.accent; e.currentTarget.style.borderColor = acc.border; }}
                  onMouseLeave={e => { e.currentTarget.style.color = T.textSub; e.currentTarget.style.borderColor = T.border; }}>
                  <Icon as={Settings} size={14}/>
                </button>
                <button onClick={() => fileInputRef.current?.click()} style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  padding: "8px 14px", borderRadius: RADIUS.md,
                  border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent,
                  fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
                }}>
                  <Icon as={FileSpreadsheet} size={14}/>
                  Importer un devis
                </button>
              </div>
            </div>
          )}
        </MobileHero>
      </div>
      )}

      {/* ── Sous-header chantier (KPI + barre d'avancement, persistant) ── */}
      {/* Téléphone, niveau Tâches (décision du 17/12/2026) : pas de bandeau
          d'avancement, la liste commence plus haut ; l'avancement de
          l'ouvrage est rappelé dans le chemin. Ordinateur : inchangé. */}
      {chantierId && !loadingPhasage && ouvrages.length > 0 && !(isMobile && niveauMobile === "taches") && (() => {
        const margeColor = couleurMarge(fin.brut.margeAvancement, fin.brut.productionCumulee > 0 ? fin.brut.margeAvancement / fin.brut.productionCumulee * 100 : 0);
        // Cartes de chiffres (tâche 9, 05/12/2026) : 4 cartes principales +
        // dépliant « Voir le détail des chiffres » rangé en familles
        // (src/Renovation/phasageKpi.mjs). Chaque carte du détail reprend
        // EXACTEMENT les props d'avant (valeur, sous-titre, clic) : aucun
        // montant n'est recalculé. Couleurs : neutres, sauf celles qui disent
        // la santé (marges, dérive des heures, dépassements).
        const icoNeutre = T.textMuted;
        const sousHeuresMois = moisCourant.heures > 0
          ? `${moisCourant.label} · voir le détail`
          : `${moisCourant.label} · aucun pointage`;
        const cartesKpi = {
          venduHT: (
            <KpiCard T={T} icon={Banknote} iconColor={icoNeutre} label={fin.venduHT.label}
              donnee={fin.venduHT} dateRef={todayRefISO}
              value={fin.venduHT.valeurTexte}
              sub={fin.venduHT.sousLabel}
              onClick={() => setKpiDetail("vendu")}/>
          ),
          moPrev: (
            <KpiCard T={T} icon={Target} iconColor={icoNeutre} label={fin.moPrev.label}
              donnee={fin.moPrev} dateRef={todayRefISO}
              value={fin.moPrev.valeurTexte}
              sub={fin.moPrev.sousLabel}
              onClick={() => setKpiDetail("mo_prev")}/>
          ),
          matPrev: (
            <KpiCard T={T} icon={Boxes} iconColor={icoNeutre} label={fin.matPrev.label}
              donnee={fin.matPrev} dateRef={todayRefISO}
              value={fin.matPrev.valeurTexte}
              sub={fin.matPrev.sousLabel}
              onClick={() => setKpiDetail("commandes_prev")}/>
          ),
          margePrev: (
            <KpiCard T={T}
              icon={margePrevChantier >= 0 ? TrendingUp : TrendingDown}
              iconColor={couleurMarge(margePrevChantier, margePrevPctChantier)} label={fin.margePrev.label}
              donnee={fin.margePrev} dateRef={todayRefISO}
              value={fin.margePrev.valeurTexte}
              sub={fin.margePrev.sousLabel}
              onClick={() => setKpiDetail("marge_prev")}/>
          ),
          heuresReelles: (
            <KpiCard T={T} icon={Clock} iconColor={icoNeutre} label={fin.heuresReelles.label}
              donnee={fin.heuresReelles} dateRef={todayRefISO}
              value={fin.heuresReelles.valeurTexte}
              sub={fin.heuresReelles.sousLabel}
              accent={couleurDerive(heuresComparablesChantier, heuresVenduesChantier)}
              onClick={() => setKpiDetail("heures")}/>
          ),
          heuresCeMois: (
            <KpiCard T={T} icon={Calendar} iconColor={icoNeutre} label="Heures ce mois"
              value={moisCourant.heures > 0 ? `${moisCourant.heures.toFixed(0)}h` : "—"}
              sub={sousHeuresMois}
              onClick={() => setMoisModal(true)}/>
          ),
          moReel: (
            <KpiCard T={T} icon={HardHat} iconColor={icoNeutre} label={fin.moReel.label}
              donnee={fin.moReel} dateRef={todayRefISO}
              value={fin.moReel.valeurTexte}
              sub={fin.moReel.sousLabel}
              accent={coutMOTotalChantier > prixHTChantier && prixHTChantier > 0 ? "#e15a5a" : null}
              onClick={() => setKpiDetail("mo")}/>
          ),
          trajets: (
            <KpiCard T={T} icon={Car} iconColor={icoNeutre} label={fin.trajets.label}
              donnee={fin.trajets} dateRef={todayRefISO}
              value={fin.trajets.valeurTexte}
              sub={fin.trajets.sousLabel}
              onClick={() => setKpiDetail("trajet")}/>
          ),
          indirect: (
            <KpiCard T={T} icon={Clock} iconColor={icoNeutre} label={fin.indirect.label}
              donnee={fin.indirect} dateRef={todayRefISO}
              value={fin.indirect.valeurTexte}
              sub={fin.indirect.sousLabel}
              onClick={() => setKpiDetail("indirect")}/>
          ),
          matReel: (
            <KpiCard T={T} icon={Receipt} iconColor={icoNeutre} label={fin.matReel.label}
              donnee={fin.matReel} dateRef={todayRefISO}
              value={fin.matReel.valeurTexte}
              sub={fin.matReel.sousLabel}
              onClick={() => { setMatKpiSearch(""); setMatKpiModal(true); }}/>
          ),
          fg: (
            <KpiCard T={T} icon={Percent} iconColor={icoNeutre} label={fin.fg.label}
              donnee={fin.fg} dateRef={todayRefISO}
              value={fin.fg.valeurTexte}
              sub={fin.fg.sousLabel}
              onClick={() => setKpiDetail("fg")}/>
          ),
          // Trois marges (étape 2) : le constat, si le reste suit le devis,
          // si on continue au rythme actuel. Puis le budget restant
          // (ancienne « marge nette », qui n'est pas une marge).
          margeAvancement: (
            <KpiCard T={T}
              icon={fin.brut.margeAvancement >= 0 ? TrendingUp : TrendingDown}
              iconColor={margeColor} label={fin.margeAvancement.label}
              donnee={fin.margeAvancement} dateRef={todayRefISO}
              value={fin.margeAvancement.valeurTexte}
              sub={fin.margeAvancement.sousLabel}
              accent={margeColor} bold={true}
              onClick={() => setKpiDetail("marge_avancement")}/>
          ),
          margeATerminaison: (
            <KpiCard T={T}
              icon={fin.brut.margeATerminaison >= 0 ? TrendingUp : TrendingDown}
              iconColor={icoNeutre} label={fin.margeATerminaison.label}
              donnee={fin.margeATerminaison} dateRef={todayRefISO}
              value={fin.margeATerminaison.valeurTexte}
              sub={fin.margeATerminaison.sousLabel}
              onClick={() => setKpiDetail("marge_terminaison")}/>
          ),
          margeProbable: (
            <KpiCard T={T}
              icon={fin.brut.margeProbable >= 0 ? TrendingUp : TrendingDown}
              iconColor={icoNeutre} label={fin.margeProbable.label}
              donnee={fin.margeProbable} dateRef={todayRefISO}
              value={fin.margeProbable.valeurTexte}
              sub={fin.margeProbable.sousLabel}
              accent={fin.brut.margeProbable < 0 ? "#e15a5a" : null}
              onClick={() => setMargesLotsOuvert(true)}/>
          ),
          // Affichée seulement quand il y a des matériaux en avance (comme avant).
          materiauxEnAvance: fin.brut.materiauxEnAvance > 0.5 ? (
            <KpiCard T={T} icon={Boxes} iconColor={icoNeutre} label={fin.materiauxEnAvance.label}
              donnee={fin.materiauxEnAvance} dateRef={todayRefISO}
              value={fin.materiauxEnAvance.valeurTexte}
              sub={fin.materiauxEnAvance.sousLabel}
              onClick={() => setKpiDetail("mat_avance")}/>
          ) : null,
          budgetRestant: (
            <KpiCard T={T} icon={Banknote} iconColor={icoNeutre} label={fin.budgetRestant.label}
              donnee={fin.budgetRestant} dateRef={todayRefISO}
              value={fin.budgetRestant.valeurTexte}
              sub={fin.budgetRestant.sousLabel}
              onClick={() => setKpiDetail("budget")}/>
          ),
        };
        const carteCibleEtPrime = (margeCible > 0 || primeChant > 0) ? (
          <KpiCibleEtPrime T={T}
            margeCible={margeCible} margePct={prixHTChantier > 0 ? fin.brut.margeProbable / prixHTChantier * 100 : 0}
            prime={primeChant} seuilPrime={seuilPrime}
            prixHT={prixHTChantier}/>
        ) : null;
        return (
          <div style={{
            flexShrink: 0,
            borderBottom: `1px solid ${T.border}`,
            background: T.surface,
            padding: "10px 22px 12px",
            display: "flex", flexDirection: "column", gap: 8,
          }}>
            {!kpiCollapsed && (
            <>
            {/* Rangée principale : 4 cartes */}
            <div className="p2-kpi-grid" style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: 10,
            }}>
              {cartesKpi.venduHT}
              {cartesKpi.budgetRestant}
              <KpiMargePrevueProbable T={T} dateRef={todayRefISO}
                couleurIcone={couleurMarge(margePrevChantier, margePrevPctChantier)}
                prevue={{ valeur: fin.brut.margePrevChantier, renseigne: fin.margePrev.renseigne !== false,
                  texte: fin.margePrev.valeurTexte, donnee: fin.margePrev, onClick: () => setKpiDetail("marge_prev") }}
                probable={{ valeur: fin.brut.margeProbable, renseigne: fin.margeProbable.renseigne !== false,
                  texte: fin.margeProbable.valeurTexte, donnee: fin.margeProbable, onClick: () => setMargesLotsOuvert(true) }}/>
              <KpiCard T={T} icon={Clock} iconColor={icoNeutre} label="Heures"
                donnee={fin.heuresReelles} dateRef={todayRefISO}
                value={fin.heuresReelles.valeurTexte}
                sub={`${fin.heuresReelles.sousLabel} · ce mois : ${moisCourant.heures > 0 ? `${moisCourant.heures.toFixed(0)}h` : "aucun pointage"}`}
                accent={couleurDerive(heuresComparablesChantier, heuresVenduesChantier)}
                onClick={() => setKpiDetail("heures")}/>
            </div>
            {/* Dépliant : toutes les cartes, rangées en familles */}
            <button onClick={toggleKpiDetailOuvert}
              aria-expanded={kpiDetailOuvert}
              style={{
                alignSelf: "flex-start",
                display: "inline-flex", alignItems: "center", gap: 6,
                padding: "4px 10px", borderRadius: RADIUS.sm,
                border: `1px solid ${T.border}`, background: T.card, color: T.textSub,
                fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer",
              }}>
              <Icon as={kpiDetailOuvert ? ChevronUp : ChevronDown} size={13}/>
              {kpiDetailOuvert ? "Masquer le détail des chiffres" : "Voir le détail des chiffres"}
            </button>
            {kpiDetailOuvert && (
              <div className="p2-kpi-detail" style={{
                display: "flex", flexDirection: "column", gap: 10,
                maxHeight: "45vh", overflowY: "auto", paddingRight: 2,
              }}>
                {FAMILLES_DETAIL_KPI.map(fam => {
                  const cartes = fam.cartes.map(c => cartesKpi[c]).filter(Boolean);
                  if (fam.cle === "marges" && carteCibleEtPrime) cartes.push(carteCibleEtPrime);
                  if (cartes.length === 0) return null;
                  return (
                    <div key={fam.cle}>
                      <div style={{
                        fontSize: FONT.xs.size, fontWeight: 800, color: T.textMuted,
                        letterSpacing: .6, textTransform: "uppercase", marginBottom: 6,
                      }}>
                        {fam.titre}
                      </div>
                      <div className="p2-kpi-grid" style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                        gap: 10,
                      }}>
                        {cartes.map((carte, i) => <React.Fragment key={i}>{carte}</React.Fragment>)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{
                fontSize: FONT.xs.size + 1, fontWeight: 800, color: T.textMuted,
                letterSpacing: .6, textTransform: "uppercase", whiteSpace: "nowrap",
              }}>
                Avancement
              </div>
              <InfoBulle contenu={avancementChantierDetail} T={T} style={{ flex: 1 }}>
                <div style={{
                  flex: 1, position: "relative", height: 18,
                  background: "rgba(255,255,255,0.06)", borderRadius: 9,
                  overflow: "hidden", cursor: "help",
                  border: `1px solid ${T.border}`,
                }}>
                  <div style={{
                    width: `${Math.min(100, avancementChantier)}%`, height: "100%",
                    background: avancementChantier >= 100
                      ? "linear-gradient(90deg, #16a34a, #22c55e)"
                      : `linear-gradient(90deg, color-mix(in srgb, ${acc.accent} 80%, transparent), ${acc.accent})`,
                    transition: "width .4s ease",
                    boxShadow: avancementChantier > 0 ? `0 0 8px color-mix(in srgb, ${acc.accent} 50%, transparent)` : "none",
                  }}/>
                </div>
              </InfoBulle>
              <div style={{
                fontSize: FONT.lg.size, fontWeight: 800,
                color: avancementChantier >= 100 ? "#22c55e" : T.text,
                minWidth: 54, textAlign: "right",
                letterSpacing: -.3,
              }}>
                {avancementChantier}%
              </div>
              <button onClick={toggleKpiCollapsed}
                title={kpiCollapsed ? "Afficher les indicateurs" : "Masquer les indicateurs (ne garder que la barre)"}
                style={{
                  flexShrink: 0, width: 28, height: 28, borderRadius: RADIUS.sm,
                  border: `1px solid ${T.border}`, background: T.card, color: T.textSub,
                  cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center",
                  transition: "all .12s",
                }}
                onMouseEnter={e => { e.currentTarget.style.color = acc.accent; e.currentTarget.style.borderColor = acc.border; }}
                onMouseLeave={e => { e.currentTarget.style.color = T.textSub; e.currentTarget.style.borderColor = T.border; }}>
                <Icon as={kpiCollapsed ? ChevronDown : ChevronUp} size={16}/>
              </button>
            </div>
          </div>
        );
      })()}

      {/* ── Body 3 colonnes ── */}
      {noChantier ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
          <div style={{
            background: T.card, border: `1px dashed ${T.border}`,
            borderRadius: RADIUS.xl, padding: "48px 32px", textAlign: "center",
            maxWidth: 460, color: T.textMuted,
          }}>
            <div style={{
              width: 56, height: 56, borderRadius: RADIUS.lg,
              background: acc.bg10, color: acc.accent,
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              marginBottom: 14,
            }}>
              <Icon as={Building2} size={26} strokeWidth={1.5}/>
            </div>
            <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.text, marginBottom: 6 }}>
              Choisis un chantier
            </div>
            {isMobile ? (
              <div data-chantier-vide="mobile" style={{ fontSize: 15, color: T.textSub, lineHeight: 1.6 }}>
                Touchez « Choisir un chantier » en haut pour commencer.
              </div>
            ) : (
            <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.6 }}>
              Sélectionne un chantier en haut à droite pour afficher ses lots, ouvrages et tâches.
            </div>
            )}
          </div>
        </div>
      ) : loadingPhasage ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: T.textMuted, fontSize: FONT.sm.size }}>
          Chargement du phasage…
        </div>
      ) : viewMode === "previsionnel" ? (
        <PrevisionnelEditor prev={prev} updatePrev={updatePrev} chantier={chantier} T={T} acc={acc} onGenerer={genererPrevisionnelAuto} />
      ) : viewMode === "chrono" ? (
        <ChronoView
          ouvrages={ouvrages} lots={lots} groupes={chronoGroupes} jalons={chronoJalons}
          acc={acc} T={T}
          applyChrono={applyChrono} patchTaches={patchTaches} setGroupes={setChronoGroupes} setJalons={setChronoJalons}
          setGroupesEtJalons={setChronoGroupesEtJalons}
          updateTache={updateTache}
          onInitGroupesTypes={groupesTypes.length > 0 ? initChronoDepuisGroupesTypes : null}
          chronoVierge={chronoVierge} nbGtManquants={gtManquants.length}
          onRattraperChrono={rattraperChrono} nbTachesARattraper={nbTachesARattraper}
          nbTachesNonClassables={nbTachesNonClassables}
          propositionPourGroupe={propositionPourGroupe} onAffecterOuvriers={affecterOuvriersAuGroupe}
          onMarquerExterne={marquerGroupeExterne}
          onClickTache={(ouvrageId, tacheId) => setEditingTache({ ouvrageId, tacheId })}
          rapportsPourTache={rapportsPourTache}
          onShowRapports={(tache, list) => setRapportsModal({ tacheNom: nomTache(tache), tacheId: tache.id, rapports: list })}
          controleCtx={{
            chantierId,
            chantierNom: chantiers.find(c => c.id === chantierId)?.nom || phasage?.chantier_nom || "",
            phasageId: phasage?.id || null,
            auteur: profil?.nom || profil?.email || "",
          }}
          controlesChantier={controlesChantier} reservesChantier={reservesChantier}
          onControleChange={() => setControleVersion(v => v + 1)}
        />
      ) : viewMode === "gantt" ? (
        <>
          <div className="p2-avis-ordi" style={{ display: "none", flexShrink: 0, margin: "8px 12px 0", padding: "8px 12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: T.surface, color: T.textSub, fontSize: 13, lineHeight: 1.4 }}>
            Gantt consultable ici ; le réglage fin est plus confortable sur ordinateur.
          </div>
        <GanttV2
          ouvrages={ouvrages} lots={lots} jalons={chronoJalons} groupes={chronoGroupes} acc={acc} T={T}
          avancementOuvrage={avancementOuvrage}
          tacheHeuresReelles={tacheHeuresReelles}
          crWindowPourTache={crWindowPourTache}
          onClickTache={(ouvrageId, tacheId) => setEditingTache({ ouvrageId, tacheId })}
        />
        </>
      ) : viewMode === "rang" ? (
        <>
          <div className="p2-avis-ordi" style={{ display: "none", flexShrink: 0, margin: "8px 12px 0", padding: "8px 12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: T.surface, color: T.textSub, fontSize: 13, lineHeight: 1.4 }}>
            Ordre par rangs consultable ici ; le réordonnancement est plus confortable sur ordinateur.
          </div>
        <RangView
          ouvrages={ouvrages} groupes={chronoGroupes} acc={acc} T={T}
          onClickTache={(ouvrageId, tacheId) => setEditingTache({ ouvrageId, tacheId })}
          appliquerPredecesseurs={appliquerPredecesseurs}
          applyChrono={applyChrono}
        />
        </>
      ) : (
        <>
        {/* Téléphone (tâche 4) : chemin collant Lots › lot › ouvrage, retour
            d'un niveau, recherche d'une tâche par son nom. Ordinateur : rien. */}
        {isMobile && barreCheminMobile()}
        {isMobile && niveauMobile !== "taches" && !sousTraite && blocRechercheMobile()}
        {rechercheMobileActive && resultatsRechercheMobile()}
        {feuilleActionsChantierMobile()}
        <div className={`p2-cols show-${niveauMobile}`}
          style={{ flex: 1, display: rechercheMobileActive ? "none" : "grid", gridTemplateColumns: sousTraite ? "260px minmax(0, 1fr)" : "260px minmax(0, 1fr) minmax(0, 1.2fr)", minHeight: 0 }}>
          {/* ── Colonne 1 : Lots ── */}
          <div className="p2-pane p2-pane-lots" style={{ display: "flex", flexDirection: "column", borderRight: `1px solid ${T.border}`, minHeight: 0 }}>
            {!isMobile && <div style={colHeader}><Icon as={Boxes} size={12}/> Lots</div>}
            <div className="p2-col-corps" style={colBody}>
              {/* Téléphone (v2, tâche 2) : tout le chantier sur un écran. */}
              {chantierSurUnEcran ? vueChantierMobileUI() : (<>
              {/* On masque les lots vides (aucun ouvrage, donc aucune tâche).
                  On garde le lot actuellement sélectionné même vide, pour
                  pouvoir y ajouter un premier ouvrage sans qu'il disparaisse.
                  Le bouton « lots vides » en bas les révèle tous au besoin. */}
              {lots.filter(l => showEmptyLots || (countByLot[l.id] || 0) > 0 || selectedLotId === l.id).map(l => {
                const active = selectedLotId === l.id;
                const count = countByLot[l.id] || 0;
                const av = count > 0 ? avancementLot(l.id) : 0;
                const bubbleColor = av >= 100 ? "#22c55e" : l.couleur;
                return (
                  <div key={l.id} className={`p2-bubble ${active ? "active" : ""}`}
                    style={{ "--bubble-color": bubbleColor, "--av": `${av}%`,
                      display: "flex", alignItems: "center", gap: 10,
                      outline: dragOverLotId === l.id ? `2px dashed ${l.couleur}` : "none",
                      outlineOffset: 2 }}
                    onClick={() => { setSelectedLotId(l.id); setSelectedOuvrageId(null); }}
                    onDragOver={draggedOuvrageId ? (e => { e.preventDefault(); if (dragOverLotId !== l.id) setDragOverLotId(l.id); }) : undefined}
                    onDragLeave={() => { if (dragOverLotId === l.id) setDragOverLotId(null); }}
                    onDrop={draggedOuvrageId ? (e => { e.preventDefault(); moveOuvrageToLot(draggedOuvrageId, l.id); setDraggedOuvrageId(null); setDragOverLotId(null); }) : undefined}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ fontWeight: 700, color: T.text }}>{l.label}</span>
                      {(() => {
                        const hr = heuresReellesLot(l.id);
                        const hv = heuresVenduesLot(l.id);
                        if (hr === 0 && hv === 0) return null;
                        const col = couleurDepassement(hr, hv);
                        return (
                          <InfoBulle contenu={hv > 0 ? `Réalisé ${fmtH(hr)}h sur ${fmtH(hv)}h prévues` : `${fmtH(hr)}h réelles`} T={T}>
                            <div style={{ fontSize: FONT.xs.size, color: col || T.textMuted, fontWeight: col ? 700 : 400, marginTop: 2, cursor: "help" }}>
                              {fmtH(hr)}h / {hv > 0 ? `${fmtH(hv)}h` : "—"}
                            </div>
                          </InfoBulle>
                        );
                      })()}
                    </div>
                    {l.code_prefixe && (
                      <span style={{
                        fontSize: 9, fontWeight: 800, letterSpacing: .5,
                        padding: "1px 6px", borderRadius: RADIUS.sm,
                        background: "rgba(255,255,255,0.10)", color: T.text, opacity: .65,
                      }}>{l.code_prefixe}</span>
                    )}
                    {count > 0 && (
                      <>
                        <span style={{
                          fontSize: 10, fontWeight: 800, padding: "2px 8px",
                          borderRadius: RADIUS.pill,
                          background: "rgba(0,0,0,0.18)", color: T.text,
                        }}>{count}</span>
                        <InfoBulle contenu={avancementLotDetail(l.id)} T={T}>
                          <span style={{ fontSize: FONT.xs.size, fontWeight: 800, color: av >= 100 ? "#22c55e" : T.text, minWidth: 34, textAlign: "right", cursor: "help" }}>
                            {av}%
                          </span>
                        </InfoBulle>
                      </>
                    )}
                    <button
                      className="p2-cr-btn"
                      onClick={e => { e.stopPropagation(); setMatPanel({ type: "lot", id: l.id }); }}
                      title="Matériaux & commandes de ce lot"
                      style={{
                        background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
                        color: T.text, borderRadius: RADIUS.sm,
                        width: 24, height: 24, padding: 0, cursor: "pointer",
                        display: "inline-flex", alignItems: "center", justifyContent: "center",
                        flexShrink: 0,
                      }}>
                      <Icon as={Receipt} size={11}/>
                    </button>
                  </div>
                );
              })}
              {orphans > 0 && (() => {
                const av = avancementLot("_orphans");
                const bubbleColor = av >= 100 ? "#22c55e" : T.textMuted;
                return (
                  <div className={`p2-bubble ${selectedLotId === "_orphans" ? "active" : ""}`}
                    style={{ "--bubble-color": bubbleColor, "--av": `${av}%`, marginTop: 14,
                      display: "flex", alignItems: "center", gap: 10, opacity: .85,
                      outline: dragOverLotId === "_orphans" ? "2px dashed #888888" : "none",
                      outlineOffset: 2 }}
                    onClick={() => { setSelectedLotId("_orphans"); setSelectedOuvrageId(null); }}
                    onDragOver={draggedOuvrageId ? (e => { e.preventDefault(); if (dragOverLotId !== "_orphans") setDragOverLotId("_orphans"); }) : undefined}
                    onDragLeave={() => { if (dragOverLotId === "_orphans") setDragOverLotId(null); }}
                    onDrop={draggedOuvrageId ? (e => { e.preventDefault(); moveOuvrageToLot(draggedOuvrageId, null); setDraggedOuvrageId(null); setDragOverLotId(null); }) : undefined}>
                    <span style={{ flex: 1, fontStyle: "italic", color: T.textMuted, fontWeight: 600 }}>Sans lot</span>
                    <span style={{
                      fontSize: 10, fontWeight: 800, padding: "2px 8px",
                      borderRadius: RADIUS.pill, background: "rgba(0,0,0,0.18)", color: T.text,
                    }}>{orphans}</span>
                    <InfoBulle contenu={avancementLotDetail("_orphans")} T={T}>
                      <span style={{ fontSize: FONT.xs.size, fontWeight: 800, color: av >= 100 ? "#22c55e" : T.text, minWidth: 34, textAlign: "right", cursor: "help" }}>
                        {av}%
                      </span>
                    </InfoBulle>
                  </div>
                );
              })()}
              {(() => {
                const nbVides = lots.filter(l => (countByLot[l.id] || 0) === 0 && selectedLotId !== l.id).length;
                if (nbVides === 0 && !showEmptyLots) return null;
                return (
                  <button onClick={() => setShowEmptyLots(v => !v)}
                    style={{
                      marginTop: 12, width: "100%", background: "transparent",
                      border: `1px dashed ${T.border}`, color: T.textMuted,
                      borderRadius: RADIUS.md, padding: "7px 10px", cursor: "pointer",
                      fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 700,
                    }}>
                    {showEmptyLots
                      ? "Masquer les lots vides"
                      : `+ ${nbVides} lot${nbVides > 1 ? "s" : ""} vide${nbVides > 1 ? "s" : ""}`}
                  </button>
                );
              })()}
              </>)}
            </div>
          </div>

          {/* ── Colonne 2 : Ouvrages ── */}
          <div className="p2-pane p2-pane-ouvrages" style={{ display: "flex", flexDirection: "column", borderRight: `1px solid ${T.border}`, minHeight: 0 }}>
            <div style={colHeader}>
              {/* « ‹ Lots » / « ‹ Ouvrages » : classe mobile-only, donc jamais
                  visibles sur ordinateur ; sur téléphone, la barre de chemin
                  (tâche 4) les remplace. Gardés hors téléphone pour que le
                  rendu ordinateur reste identique au pixel près. */}
              {!isMobile && (
              <button className="mobile-only" onClick={() => { setSelectedLotId(null); setSelectedOuvrageId(null); }}
                style={{ alignItems: "center", gap: 4, background: "transparent", border: `1px solid ${T.border}`, color: T.textSub, borderRadius: RADIUS.sm, padding: "3px 9px", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                ‹ Lots
              </button>
              )}
              <Icon as={Hammer} size={12}/> Ouvrages
              {selectedLotId && (
                <>
                  {ouvragesLot.length > 0 && (
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: "1px 7px",
                      borderRadius: RADIUS.pill, background: T.card, color: T.textMuted,
                    }}>{ouvragesLot.length}</span>
                  )}
                  <button onClick={() => createOuvrage(selectedLotId)} style={addBtn}>
                    <Icon as={Plus} size={11}/> Ouvrage
                  </button>
                </>
              )}
            </div>
            <div className="p2-col-corps" style={colBody}>
              {!selectedLotId
                ? emptyColMsg("Sélectionne un lot à gauche")
                : ouvragesLot.length === 0
                  ? emptyColMsg("Aucun ouvrage pour ce lot — clique « + Ouvrage »")
                  : ouvragesLot.map(o => {
                    const active = selectedOuvrageId === o.id;
                    const nbTaches = (o.taches || []).length;
                    const lotColor = lots.find(l => l.id === o.lot_id)?.couleur || acc.accent;
                    const av = nbTaches > 0 ? avancementOuvrage(o) : 0;
                    const bubbleColor = av >= 100 ? "#22c55e" : lotColor;
                    return (
                      <div key={o.id} className={`p2-bubble ${active ? "active" : ""}`}
                        draggable={!sousTraite}
                        title={sousTraite ? undefined : "Glisse cet ouvrage sur un lot à gauche pour le reclasser"}
                        style={{ "--bubble-color": bubbleColor, "--av": `${sousTraite ? avancementAfficheOuvrage(o) : av}%`,
                          display: "flex", alignItems: "center", gap: 10, flexWrap: sousTraite ? "wrap" : undefined,
                          cursor: sousTraite ? "default" : "grab",
                          opacity: draggedOuvrageId === o.id ? 0.4 : 1 }}
                        onClick={() => { if (!sousTraite) setSelectedOuvrageId(o.id); }}
                        onDragStart={e => { setDraggedOuvrageId(o.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", o.id); }}
                        onDragEnd={() => { setDraggedOuvrageId(null); setDragOverLotId(null); }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <LibelleEditable T={T} vide="(sans libellé)"
                            affiche={libelleOuvrage(o)} devis={libelleOuvrageDevis(o)} perso={aLibellePerso(o)}
                            onSave={v => updateOuvrage(o.id, patchLibelleOuvrage(o, v))}/>
                          {(() => {
                            const hr = heuresComparablesOuvrage(o);
                            const hd = heuresHorsDevisOuvrage(o);
                            const hv = heuresVenduesOuvrage(o);
                            const showH = hr > 0 || hv > 0 || hd > 0;
                            if (!showH && !o.quantite && !o.prix_ht) return null;
                            const col = couleurDepassement(hr, hv);
                            return (
                              <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 3 }}>
                                {showH && (
                                  <InfoBulle contenu={hv > 0 ? `Réalisé ${fmtH(hr)}h sur ${fmtH(hv)}h prévues` : `${fmtH(hr)}h réelles`} T={T}>
                                    <span style={{ color: col || T.textMuted, fontWeight: col ? 700 : 400, cursor: "help" }}>
                                      {fmtH(hr)}h / {hv > 0 ? `${fmtH(hv)}h` : "—"}
                                    </span>
                                  </InfoBulle>
                                )}
                                {hd > 0 && (
                                  <span title="Tâches hors devis : comptées dans le coût, pas comparées aux heures prévues" style={{ color: "#2563eb", fontWeight: 700 }}>
                                    {" "}+ {fmtH(hd)}h hors devis
                                  </span>
                                )}
                                {hv > 0 && mentionHeuresPrevues(o) && (
                                  <span title="Provenance des heures prévues : cadence × quantité de la bibliothèque, saisie à la main dans le phasage (jamais écrasée par la bibliothèque), ou devis faute de cadence. Les heures du devis sont indiquées pour information."
                                    style={{ fontStyle: "italic" }}>
                                    {" "}({mentionHeuresPrevues(o)})
                                  </span>
                                )}
                                {(() => {
                                  const er = etatRepartition(o);
                                  return er.applicable && !er.ok ? (
                                    <span title="Les % des tâches de cet ouvrage ne font pas 100 % : ouvrir l'ouvrage et cliquer sur le bouton % pour corriger"
                                      style={{ color: "#e15a5a", fontWeight: 800 }}>
                                      {" "}· % {String(er.total).replace(".", ",")} ≠ 100
                                    </span>
                                  ) : null;
                                })()}
                                {o.quantite ? `${showH ? " · " : ""}${o.quantite} ${o.unite || ""}` : ""}
                                {o.prix_ht ? `${(showH||o.quantite) ? " · " : ""}${o.prix_ht.toLocaleString("fr-FR")} €` : ""}
                              </div>
                            );
                          })()}
                        </div>
                        {sousTraite && (
                          <SaisieAvancementSousTraite T={T} accent={acc.accent}
                            valeur={avancementAfficheOuvrage(o)}
                            tachesManuelles={aDesTachesManuelles(o)}
                            date={dateOuvrageSousTraite(o.id)}
                            onDate={d => choisirDateOuvrageSousTraite(o.id, d)}
                            onSaisir={v => saisirAvancementSousTraite(o.id, v)}/>
                        )}
                        {!sousTraite && nbTaches > 0 && (
                          <>
                            <span style={{
                              fontSize: 10, fontWeight: 800, padding: "2px 8px",
                              borderRadius: RADIUS.pill,
                              background: "rgba(0,0,0,0.18)", color: T.text, flexShrink: 0,
                            }}>{nbTaches}</span>
                            <InfoBulle contenu={avancementOuvrageDetail(o)} T={T}>
                              <span style={{ fontSize: FONT.xs.size, fontWeight: 800, color: av >= 100 ? "#22c55e" : T.text, minWidth: 34, textAlign: "right", cursor: "help" }}>
                                {av}%
                              </span>
                            </InfoBulle>
                          </>
                        )}
                        <button
                          className="p2-cr-btn"
                          onClick={e => { e.stopPropagation(); setMatPanel({ type: "ouvrage", id: o.id }); }}
                          title="Matériaux & commandes de cet ouvrage"
                          style={{
                            background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
                            color: T.text, borderRadius: RADIUS.sm,
                            width: 26, height: 26, padding: 0, cursor: "pointer",
                            display: "inline-flex", alignItems: "center", justifyContent: "center",
                            flexShrink: 0,
                          }}>
                          <Icon as={Receipt} size={12}/>
                        </button>
                        <button
                          className="p2-edit-btn"
                          onClick={e => { e.stopPropagation(); setEditingOuvrageId(o.id); }}
                          title="Modifier l'ouvrage"
                          style={{
                            background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
                            color: T.text, borderRadius: RADIUS.sm,
                            width: 26, height: 26, padding: 0, cursor: "pointer",
                            display: "inline-flex", alignItems: "center", justifyContent: "center",
                            flexShrink: 0, transition: "all .12s",
                          }}>
                          <Icon as={Pencil} size={12}/>
                        </button>
                      </div>
                    );
                  })
              }
            </div>
          </div>

          {/* ── Colonne 3 : Tâches (absente pour un chantier sous-traité) ── */}
          {!sousTraite && <div className="p2-pane p2-pane-taches" style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div className="p2-col-entete-taches" style={colHeader}>
              {isMobile ? enteteTachesMobile() : (<>
              {!isMobile && (
              <button className="mobile-only" onClick={() => setSelectedOuvrageId(null)}
                style={{ alignItems: "center", gap: 4, background: "transparent", border: `1px solid ${T.border}`, color: T.textSub, borderRadius: RADIUS.sm, padding: "3px 9px", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                ‹ Ouvrages
              </button>
              )}
              <Icon as={ClipboardList} size={12}/> Tâches
              {selectedOuvrage && (
                <>
                  {taches.length > 0 && (
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: "1px 7px",
                      borderRadius: RADIUS.pill, background: T.card, color: T.textMuted,
                    }}>{taches.length}</span>
                  )}
                  <button onClick={() => createTache(selectedOuvrage.id)} style={addBtn}>
                    <Icon as={Plus} size={11}/> Tâche
                  </button>
                  {(() => {
                    const er = etatRepartition(selectedOuvrage);
                    if (!er.applicable) return null;
                    return (
                      <button onClick={() => setRepartitionOuvrageId(selectedOuvrage.id)}
                        title={er.ok ? "Répartition des heures prévues de l'ouvrage entre ses tâches : 100 %"
                          : `Les % des tâches font ${String(er.total).replace(".", ",")} % au lieu de 100 % : cliquer pour corriger`}
                        style={{ ...addBtn, ...(er.ok ? {} : { color: "#e15a5a", borderColor: "#e15a5a", fontWeight: 800 }) }}>
                        {er.ok ? "% : 100" : `% : ${String(er.total).replace(".", ",")} ≠ 100`}
                      </button>
                    );
                  })()}
                  <button onClick={() => setPiecesOuvert(true)} style={addBtn} title="Pièces du chantier">
                    Pièces{pieces.length ? ` · ${pieces.length}` : ""}
                  </button>
                  {pieces.length > 0 && (<>
                    <select value={pieceFiltre} onChange={e => setPieceFiltre(e.target.value)} title="Filtrer par pièce"
                      style={{ fontSize: 11, padding: "2px 4px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, background: T.fieldBg || T.card, color: T.text, fontFamily: "inherit", maxWidth: 130 }}>
                      <option value="">Toutes les pièces</option>
                      {pieces.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
                      <option value={SANS_PIECE}>Sans pièce</option>
                    </select>
                    <label title="Regrouper les tâches par pièce" style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: T.textSub, cursor: "pointer" }}>
                      <input type="checkbox" checked={grouperPieces} onChange={e => setGrouperPieces(e.target.checked)}/> par pièce
                    </label>
                    <button onClick={() => setSelectionTaches(s => (s ? null : new Set()))} style={addBtn}
                      title="Cocher plusieurs tâches pour les rattacher à une pièce">
                      {selectionTaches ? "Fin de sélection" : "Choisir plusieurs"}
                    </button>
                  </>)}
                </>
              )}
              </>)}
            </div>
            {isMobile && selectionTaches && selectedOuvrage && taches.length > 0 && bandeauSelectionMobile()}
            {isMobile && selectedOuvrage && taches.length > 0 && filtresDenseMobile()}
            <div className="p2-col-corps" style={colBody}>
              {!selectedOuvrage
                ? emptyColMsg("Sélectionne un ouvrage")
                : taches.length === 0
                  ? emptyColMsg("Aucune tâche — clique « + Tâche »")
                  : (() => {
                    const tacheColor = lots.find(l => l.id === selectedOuvrage.lot_id)?.couleur || acc.accent;
                    const heureCourte = (h) => fmtH(Math.round((parseFloat(h) || 0) * 10) / 10);
                    // Ligne des heures de la feuille « mise à jour rapide »
                    // (téléphone) : en clair, mêmes sources et même couleur
                    // que la ligne ordinateur. (Projet v2, tâche 1 : la carte
                    // qui la partageait est remplacée par la ligne dense.)
                    const ligneHeuresMobile = (t, taille = 14) => {
                      const hr = tacheHeuresReelles(t);
                      const hv = tacheHeuresVendues(t);
                      return tacheHorsDevis(t) ? (
                        <span data-carte-mobile="heures" style={{ fontSize: taille, color: "#2563eb", fontWeight: 700 }}>
                          {hr > 0 ? `${heureCourte(hr)} h faites · ` : ""}hors devis
                        </span>
                      ) : (hr > 0 || hv > 0) ? (() => {
                        const col = couleurDepassement(hr, hv);
                        return (
                          <InfoBulle contenu={hv > 0 ? `Réalisé ${fmtH(hr)}h sur ${fmtH(hv)}h prévues (${Math.round(hr/hv*100)}%)` : `${fmtH(hr)}h réelles`} T={T}>
                            <span data-carte-mobile="heures" style={{ fontSize: taille, color: col || T.textSub, fontWeight: col ? 700 : 500 }}>
                              {heureCourte(hr)} h faites / {hv > 0 ? `${heureCourte(hv)} h prévues` : "— h prévues"}
                            </span>
                          </InfoBulle>
                        );
                      })() : null;
                    };
                    const rendreTache = (t) => {
                      const av = Math.max(0, Math.min(100, parseInt(t.avancement) || 0));
                      const bubbleColor = av >= 100 ? "#22c55e" : tacheColor;
                      return (
                        <div key={t.id} className="p2-bubble"
                          style={{ "--bubble-color": bubbleColor, "--av": `${av}%`, display: "flex", flexDirection: "column", gap: 0 }}
                          onClick={() => (selectionTaches ? basculerSelection(t.id)
                            : setEditingTache({ ouvrageId: selectedOuvrage.id, tacheId: t.id }))}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                              {selectionTaches && (
                                <input type="checkbox" checked={selectionTaches.has(String(t.id))}
                                  onClick={e => e.stopPropagation()} onChange={() => basculerSelection(t.id)}
                                  aria-label="Choisir cette tâche"/>
                              )}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <LibelleEditable T={T}
                                  affiche={nomTache(t)} devis={nomTacheDevis(t)} perso={aNomPerso(t)}
                                  onSave={v => updateTache(selectedOuvrage.id, t.id, patchNomTache(t, v))}/>
                              </div>
                              <BadgePiece nom={t.piece_id ? nomPiece.get(t.piece_id) : null} T={T}/>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                              {(() => {
                                const hr = tacheHeuresReelles(t);
                                const hv = tacheHeuresVendues(t);
                                // Tâche hors devis : ses heures, sans comparaison ni couleur.
                                if (tacheHorsDevis(t)) {
                                  return (
                                    <span style={{ fontSize: FONT.xs.size, color: "#2563eb", fontWeight: 700, whiteSpace: "nowrap" }}>
                                      {hr > 0 ? `${fmtH(hr)}h · ` : ""}hors devis
                                    </span>
                                  );
                                }
                                if (hr > 0 || hv > 0) {
                                  const col = couleurDepassement(hr, hv);
                                  return (
                                    <InfoBulle contenu={hv > 0 ? `Réalisé ${fmtH(hr)}h sur ${fmtH(hv)}h prévues (${Math.round(hr/hv*100)}%)` : `${fmtH(hr)}h réelles`} T={T}>
                                      <span style={{ fontSize: FONT.xs.size, color: col || T.textMuted, fontWeight: col ? 700 : 400, whiteSpace: "nowrap", cursor: "help" }}>
                                        {fmtH(hr)}h / {hv > 0 ? `${fmtH(hv)}h` : "—"}
                                      </span>
                                    </InfoBulle>
                                  );
                                }
                                return null;
                              })()}
                              {t.date_prevue && (() => {
                                const d = new Date(t.date_prevue);
                                if (isNaN(d.getTime())) return null;
                                const lbl = d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
                                return (
                                  <span title={`Planifié le ${d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`}
                                    style={{
                                      display: "inline-flex", alignItems: "center", gap: 3,
                                      fontSize: 10, fontWeight: 700,
                                      padding: "1px 7px", borderRadius: RADIUS.sm,
                                      background: "rgba(91,138,245,0.16)", color: "#5b8af5",
                                      border: "1px solid rgba(91,138,245,0.35)",
                                    }}>
                                    📅 {lbl}
                                  </span>
                                );
                              })()}
                              {Array.isArray(t.ouvriers) && t.ouvriers.length > 0 && (
                                <div style={{ display: "inline-flex", alignItems: "center", gap: -4, marginLeft: 4 }}
                                  title={t.ouvriers.join(", ")}>
                                  {t.ouvriers.slice(0, 3).map((n, idx) => (
                                    <span key={n} style={{
                                      width: 18, height: 18, borderRadius: "50%",
                                      background: `color-mix(in srgb, ${tacheColor} 60%, transparent)`,
                                      border: `1.5px solid ${T.surface}`,
                                      color: T.text, fontSize: 9, fontWeight: 800,
                                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                                      marginLeft: idx === 0 ? 0 : -6, position: "relative", zIndex: 3 - idx,
                                    }}>{initiales(n)}</span>
                                  ))}
                                  {t.ouvriers.length > 3 && (
                                    <span style={{
                                      fontSize: 9, fontWeight: 800, color: T.textMuted,
                                      marginLeft: 4,
                                    }}>+{t.ouvriers.length - 3}</span>
                                  )}
                                </div>
                              )}
                              <InfoBulle contenu={avancementTacheDetail(t, selectedOuvrage)} T={T} style={{ marginLeft: "auto" }}>
                                <span style={{ fontSize: FONT.xs.size, color: av >= 100 ? "#22c55e" : T.textMuted, fontWeight: 800, cursor: "help" }}>
                                  {av}%
                                </span>
                              </InfoBulle>
                            </div>
                          </div>
                          {(() => {
                            const crs = rapportsPourTache(t);
                            if (!crs.length) return null;
                            const n = crs.length;
                            return (
                              <button
                                className="p2-cr-btn"
                                onClick={e => { e.stopPropagation(); setRapportsModal({ tacheNom: nomTache(t), tacheId: t.id, rapports: crs }); }}
                                title={`${n} compte${n > 1 ? "s" : ""} rendu${n > 1 ? "s" : ""} lié${n > 1 ? "s" : ""} à cette tâche`}
                                style={{
                                  background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
                                  color: T.text, borderRadius: RADIUS.sm,
                                  height: 26, padding: "0 7px", cursor: "pointer",
                                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4,
                                  fontFamily: "inherit", fontSize: 10, fontWeight: 800,
                                  flexShrink: 0,
                                }}>
                                <Icon as={FileText} size={12}/>{n > 1 && <span>{n}</span>}
                              </button>
                            );
                          })()}
                          <button
                            className="p2-edit-btn"
                            onClick={e => { e.stopPropagation(); setEditingTache({ ouvrageId: selectedOuvrage.id, tacheId: t.id }); }}
                            title="Modifier la tâche"
                            style={{
                              background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
                              color: T.text, borderRadius: RADIUS.sm,
                              width: 26, height: 26, padding: 0, cursor: "pointer",
                              display: "inline-flex", alignItems: "center", justifyContent: "center",
                              flexShrink: 0, transition: "all .12s",
                            }}>
                            <Icon as={Pencil} size={12}/>
                          </button>
                          </div>
                          {/* ── Panneau d'accès rapide (déplié au hover) — ordinateur
                               seulement : sur téléphone, la feuille « mise à
                               jour rapide » le remplace (tâche 3). ── */}
                          {!isMobile && (
                          <div className="p2-tache-expand" onClick={e => e.stopPropagation()}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: .5, textTransform: "uppercase", color: T.textMuted, minWidth: 70 }}>
                                Heures réelles
                              </span>
                              <InputNombre min="0" valeur={tacheHeuresReelles(t) || ""}
                                onClick={e => e.stopPropagation()}
                                readOnly={tachePointages(t).length > 0}
                                title={tachePointages(t).length > 0 ? "Heures issues du registre de pointage (validation de fin de journée) — non modifiable ici" : undefined}
                                onValeur={n => { if (tachePointages(t).length > 0) return; updateTache(selectedOuvrage.id, t.id, { heures_reelles: n }); }}
                                placeholder="0"
                                style={{
                                  width: 70, padding: "4px 8px", borderRadius: RADIUS.sm,
                                  border: `1px solid ${T.border}`, background: T.fieldBg || T.card,
                                  color: T.text, fontSize: FONT.xs.size + 1, fontFamily: "inherit",
                                  outline: "none", textAlign: "right",
                                  opacity: tachePointages(t).length > 0 ? 0.65 : 1,
                                  cursor: tachePointages(t).length > 0 ? "not-allowed" : "text",
                                }}/>
                              <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: .5, textTransform: "uppercase", color: T.textMuted, marginLeft: 8 }}>
                                Avanc.
                              </span>
                              {(() => {
                                const sq = suiviQte(t, selectedOuvrage);
                                return sq.mode === MODE_QUANTITE && sq.allumee ? (
                                  <span title="Avancement calculé depuis les quantités posées (cumul / quantité prévue)" style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: T.text, whiteSpace: "nowrap" }}>
                                    {libelleQuantite(sq.cumul, sq.quantite, sq.unite)} · {sq.avancement} %
                                  </span>
                                ) : null;
                              })()}
                              {!(suiviQte(t, selectedOuvrage).mode === MODE_QUANTITE && suiviQte(t, selectedOuvrage).allumee) && (<>
                              <InputNombre min="0" max="100" valeur={t.avancement ?? ""}
                                onClick={e => e.stopPropagation()}
                                entier onValeur={n => majAvancementTache(selectedOuvrage.id, t, n)} vide={0}
                                placeholder="0"
                                style={{
                                  width: 60, padding: "4px 8px", borderRadius: RADIUS.sm,
                                  border: `1px solid ${T.border}`, background: T.fieldBg || T.card,
                                  color: T.text, fontSize: FONT.xs.size + 1, fontFamily: "inherit",
                                  outline: "none", textAlign: "right",
                                }}/>
                              <span style={{ fontSize: 10, color: T.textMuted }}>%</span>
                              <span style={{ fontSize: 10, color: T.textMuted }}>réalisé le</span>
                              {champDateAvancement(t)}
                              </>)}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: .5, textTransform: "uppercase", color: T.textMuted, minWidth: 70 }}>
                                Ouvriers
                              </span>
                              {ouvriers.length === 0 ? (
                                <span style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>aucun configuré</span>
                              ) : ouvriers.map(nom => {
                                const sel = (t.ouvriers || []).includes(nom);
                                return (
                                  <button key={nom}
                                    className={`p2-mini-chip ${sel ? "sel" : ""}`}
                                    onClick={e => { e.stopPropagation(); toggleOuvrier(selectedOuvrage.id, t.id, nom); }}>
                                    {nom}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          )}
                        </div>
                      );
                    };
                    // ── Téléphone (tâche 3) : feuille du bas « mise à jour
                    // rapide ». Mêmes champs et MÊMES fonctions d'écriture que le
                    // panneau au survol ci-dessus (majAvancementTache, updateTache,
                    // toggleOuvrier, choisirDateAvancement via champDateAvancement) ;
                    // aucune règle nouvelle. La tâche est relue dans l'ouvrage à
                    // chaque rendu : la feuille montre toujours la valeur écrite.
                    const feuilleSaisieMobile = () => {
                      if (!isMobile || saisieMobileTacheId == null) return null;
                      const o = selectedOuvrage;
                      const t = (o.taches || []).find(x => String(x.id) === String(saisieMobileTacheId));
                      if (!t) return null;
                      const fermer = () => setSaisieMobileTacheId(null);
                      const av = Math.max(0, Math.min(100, parseInt(t.avancement) || 0));
                      const sq = suiviQte(t, o);
                      const enQuantite = sq.mode === MODE_QUANTITE && sq.allumee;
                      const pointee = tachePointages(t).length > 0;
                      const crs = rapportsPourTache(t);
                      const n = crs.length;
                      const titre = (txt) => (
                        <div style={{ fontSize: 15, fontWeight: 800, color: T.textSub, margin: "16px 0 8px" }}>{txt}</div>
                      );
                      const gros = (actif = false) => ({
                        minHeight: 48, minWidth: 48, padding: "0 12px", borderRadius: RADIUS.md,
                        border: `1.5px solid ${actif ? tacheColor : T.border}`,
                        background: actif ? `color-mix(in srgb, ${tacheColor} 35%, transparent)` : "rgba(255,255,255,0.04)",
                        color: T.text, fontFamily: "inherit", fontSize: 16, fontWeight: 800, cursor: "pointer",
                        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                      });
                      const champ = {
                        minHeight: 48, padding: "0 12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
                        background: T.fieldBg || T.card, color: T.text, fontSize: 16, fontFamily: "inherit",
                        outline: "none", boxSizing: "border-box",
                      };
                      return createPortal(
                        <div className="fenetre-mobile-fond p2-saisie-mobile-fond p2-ecran-visible" onClick={fermer}
                          style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.55)",
                            display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                          <div className="fenetre-mobile p2-saisie-mobile" data-saisie-mobile="feuille"
                            role="dialog" aria-modal="true" aria-label={`Mise à jour rapide : ${nomTache(t)}`}
                            onClick={e => e.stopPropagation()}
                            style={{ width: "100%", maxHeight: "88dvh", overflowY: "auto", background: T.modal || T.surface,
                              borderRadius: "16px 16px 0 0", border: `1px solid ${T.border}`, borderBottom: "none",
                              borderTop: `4px solid ${av >= 100 ? "#22c55e" : tacheColor}`,
                              padding: "0 16px calc(16px + env(safe-area-inset-bottom, 0px))", fontSize: 15, color: T.text }}>
                            {/* En-tête collant : le bouton Fermer reste visible quand la feuille défile. */}
                            <div style={{ position: "sticky", top: 0, zIndex: 1, background: T.modal || T.surface,
                              display: "flex", alignItems: "flex-start", gap: 8, padding: "12px 0 8px" }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.3, overflowWrap: "anywhere" }}>{nomTache(t)}</div>
                                <div style={{ marginTop: 4 }}>{ligneHeuresMobile(t, 15)}</div>
                              </div>
                              <span data-saisie-mobile="avancement" style={{ fontSize: 22, lineHeight: "44px", fontWeight: 800,
                                color: av >= 100 ? "#22c55e" : T.text, whiteSpace: "nowrap" }}>{av} %</span>
                              <button type="button" onClick={fermer} aria-label="Fermer" data-saisie-mobile="fermer"
                                style={{ flexShrink: 0, width: 44, height: 44, display: "inline-flex", alignItems: "center", justifyContent: "center",
                                  background: "transparent", border: "none", color: T.textSub, cursor: "pointer", padding: 0 }}>
                                <Icon as={X} size={22}/>
                              </button>
                            </div>

                            {titre("Avancement")}
                            {enQuantite ? (
                              <div title="Avancement calculé depuis les quantités posées (cumul / quantité prévue)"
                                data-saisie-mobile="quantite" style={{ fontSize: 16, fontWeight: 700 }}>
                                {libelleQuantite(sq.cumul, sq.quantite, sq.unite)} · {sq.avancement} %
                                <div style={{ fontSize: 15, fontWeight: 500, color: T.textSub, marginTop: 4 }}>
                                  Calculé depuis les quantités des comptes rendus — modifiable dans « Modifier tout ».
                                </div>
                              </div>
                            ) : (<>
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 8 }}>
                                {[0, 25, 50, 75, 100].map(p => (
                                  <button key={p} type="button" data-saisie-mobile={`pct-${p}`}
                                    aria-pressed={av === p ? "true" : "false"}
                                    onClick={() => majAvancementTache(o.id, t, p)}
                                    style={{ ...gros(av === p), padding: 0 }}>
                                    {p} %
                                  </button>
                                ))}
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 15, color: T.textSub }}>
                                  Autre
                                  <InputNombre min="0" max="100" valeur={t.avancement ?? ""} inputMode="numeric"
                                    entier onValeur={v => majAvancementTache(o.id, t, v)} vide={0}
                                    placeholder="0" aria-label="Avancement en %"
                                    style={{ ...champ, width: 80, textAlign: "right" }}/>
                                  %
                                </label>
                                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 15, color: T.textSub, flex: "1 1 180px", minWidth: 0 }}>
                                  réalisé le
                                  {champDateAvancement(t, { ...champ, color: T.text, minWidth: 0, flex: 1 })}
                                </label>
                              </div>
                            </>)}

                            {titre("Heures réelles")}
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <InputNombre min="0" valeur={tacheHeuresReelles(t) || ""} inputMode="decimal"
                                readOnly={pointee} aria-label="Heures réelles"
                                onValeur={v => { if (pointee) return; updateTache(o.id, t.id, { heures_reelles: v }); }}
                                placeholder="0"
                                style={{ ...champ, width: 110, textAlign: "right",
                                  opacity: pointee ? 0.65 : 1, cursor: pointee ? "not-allowed" : "text" }}/>
                              <span style={{ fontSize: 15, color: T.textSub }}>h</span>
                              {pointee && (
                                <span style={{ fontSize: 15, color: T.textSub, flex: "1 1 100%" }}>
                                  Heures issues du registre de pointage — non modifiables ici.
                                </span>
                              )}
                            </div>

                            {titre("Ouvriers")}
                            {ouvriers.length === 0 ? (
                              <span style={{ fontSize: 15, color: T.textMuted, fontStyle: "italic" }}>aucun configuré</span>
                            ) : (
                              <div data-saisie-mobile="ouvriers" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                {ouvriers.map(nom => {
                                  const sel = (t.ouvriers || []).includes(nom);
                                  return (
                                    <button key={nom} type="button" aria-pressed={sel ? "true" : "false"}
                                      onClick={() => toggleOuvrier(o.id, t.id, nom)}
                                      style={{ ...gros(sel), borderRadius: 99, fontWeight: sel ? 800 : 600, padding: "0 16px" }}>
                                      {sel && <Icon as={Check} size={18}/>}{nom}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 20 }}>
                              {n > 0 && (
                                <button type="button" data-saisie-mobile="comptes-rendus"
                                  onClick={() => { fermer(); setRapportsModal({ tacheNom: nomTache(t), tacheId: t.id, rapports: crs }); }}
                                  style={{ ...gros(), width: "100%" }}>
                                  <Icon as={FileText} size={18}/>Comptes rendus ({n})
                                </button>
                              )}
                              <button type="button" data-saisie-mobile="modifier-tout"
                                onClick={() => { fermer(); setEditingTache({ ouvrageId: o.id, tacheId: t.id }); }}
                                style={{ ...gros(), width: "100%" }}>
                                <Icon as={Pencil} size={18}/>Modifier tout
                              </button>
                              <button type="button" onClick={fermer}
                                style={{ ...gros(), width: "100%", background: "transparent", color: T.textSub }}>
                                Fermer
                              </button>
                            </div>
                          </div>
                        </div>,
                        document.body
                      );
                    };
                    // ── Téléphone, projet v2 tâche 1 : ouvrage dense. Une
                    // tâche = une ligne fine ; à faire en haut (≈ 50 px), finies
                    // en dessous (≈ 44 px), repliables. Rangement, compteurs et
                    // libellés : module pur ouvrageDenseMobile (vueDenseMobile).
                    // Toucher une ligne ouvre la feuille « mise à jour rapide »
                    // (qui donne accès aux comptes rendus et à « Modifier
                    // tout ») ; en « Choisir plusieurs », la ligne se coche.
                    // Projet v2, tâche 3 : un appui long sur une ligne entre
                    // dans ce mode (debutAppuiLigne) ; ligne choisie surlignée.
                    const cercleAvancement = (av) => {
                      const r = 11, c = 2 * Math.PI * r;
                      return (
                        <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" style={{ flexShrink: 0 }}>
                          <circle cx="14" cy="14" r={r} fill="none" stroke={T.border} strokeWidth="4"/>
                          {av > 0 && (
                            <circle cx="14" cy="14" r={r} fill="none" stroke={av >= 100 ? "#22c55e" : tacheColor} strokeWidth="4"
                              strokeLinecap="round" strokeDasharray={`${(c * av / 100).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 14 14)"/>
                          )}
                        </svg>
                      );
                    };
                    const toucherLigne = (t) => (selectionTaches ? basculerSelection(t.id) : setSaisieMobileTacheId(t.id));
                    const proprietesLigne = (l) => {
                      const t = l.tache;
                      const heures = libelleHeuresComplet(l);
                      const choisie = !!selectionTaches && selectionTaches.has(String(t.id));
                      return {
                        role: "button", tabIndex: 0, className: "p2-ligne-dense",
                        "data-tache-id": String(t.id),
                        "data-tache-trouvee": tacheTrouveeId != null && String(tacheTrouveeId) === String(t.id) ? "oui" : undefined,
                        "data-choisie": choisie ? "oui" : undefined,
                        "aria-label": `${nomTache(t)} — ${l.avancement} %${heures ? ` — ${heures}` : ""}`,
                        "aria-pressed": selectionTaches ? (choisie ? "true" : "false") : undefined,
                        onClick: () => toucherLigne(t),
                        onKeyDown: e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toucherLigne(t); } },
                        onPointerDown: e => debutAppuiLigne(e, t),
                        onPointerMove: suiviAppuiLigne,
                        onPointerUp: finAppuiLigne,
                        onPointerCancel: finAppuiLigne,
                        onPointerLeave: finAppuiLigne,
                        onContextMenu: e => e.preventDefault(),
                      };
                    };
                    const fondChoisie = (t) => (selectionTaches && selectionTaches.has(String(t.id))
                      ? { background: `color-mix(in srgb, ${acc.accent} 14%, transparent)` } : {});
                    const caseSelection = (t) => selectionTaches && (
                      <input type="checkbox" className="p2-case-choix" checked={selectionTaches.has(String(t.id))}
                        onClick={e => e.stopPropagation()} onChange={() => basculerSelection(t.id)}
                        aria-label="Choisir cette tâche" style={{ flexShrink: 0, margin: 0 }}/>
                    );
                    const styleHeures = (l) => ({
                      flexShrink: 0, whiteSpace: "nowrap",
                      color: l.heures.cas === "hors-devis" ? "#2563eb" : (l.heures.couleur || T.textSub),
                      fontWeight: l.heures.cas === "hors-devis" || l.heures.couleur ? 700 : 500,
                    });
                    const lignePleine = (l) => {
                      const t = l.tache;
                      const av = l.avancement;
                      const libH = libelleHeuresLigne(l);
                      const noms = Array.isArray(t.ouvriers) ? t.ouvriers : [];
                      const d = t.date_prevue ? new Date(t.date_prevue) : null;
                      const dateValide = d && !isNaN(d.getTime());
                      const piece = t.piece_id ? nomPiece.get(t.piece_id) : null;
                      return (
                        <div key={t.id} {...proprietesLigne(l)} data-ligne-dense="a-faire"
                          style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 50, padding: "3px 2px", boxSizing: "border-box",
                            borderBottom: `1px solid ${T.border}`, cursor: "pointer", minWidth: 0, ...fondChoisie(t) }}>
                          {caseSelection(t)}
                          {cercleAvancement(av)}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 16, lineHeight: "21px", fontWeight: 700, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {nomTache(t)}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, overflow: "hidden", whiteSpace: "nowrap",
                              fontSize: 13, lineHeight: "18px", color: T.textSub }}>
                              {libH && <span data-ligne-dense="heures" title={libelleHeuresComplet(l)} style={styleHeures(l)}>{libH}</span>}
                              {noms.length > 0 && (
                                <span data-ligne-dense="ouvriers" title={noms.join(", ")} style={{ flexShrink: 0 }}>
                                  {noms.slice(0, 3).map(initiales).join(" · ")}{noms.length > 3 ? ` +${noms.length - 3}` : ""}
                                </span>
                              )}
                              {dateValide && (
                                <span title={`Planifié le ${d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`}
                                  style={{ flexShrink: 0, color: "#5b8af5", fontWeight: 700 }}>
                                  {d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
                                </span>
                              )}
                              {piece && (
                                <span data-ligne-dense="piece" title={`Pièce : ${piece}`} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis",
                                  padding: "0 6px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, color: T.textSub }}>
                                  {piece}
                                </span>
                              )}
                            </div>
                          </div>
                          <span data-ligne-dense="avancement" style={{ flexShrink: 0, minWidth: 48, textAlign: "right", fontSize: 19, fontWeight: 800,
                            color: av >= 100 ? "#22c55e" : T.text, whiteSpace: "nowrap" }}>
                            {av} %
                          </span>
                        </div>
                      );
                    };
                    const ligneFinie = (l) => {
                      const t = l.tache;
                      const libH = libelleHeuresLigne(l);
                      return (
                        <div key={t.id} {...proprietesLigne(l)} data-ligne-dense="finie"
                          style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, padding: "0 2px 0 6px", boxSizing: "border-box",
                            borderBottom: `1px solid ${T.border}`, cursor: "pointer", minWidth: 0, ...fondChoisie(t) }}>
                          {caseSelection(t)}
                          <Icon as={Check} size={16} strokeWidth={3} color="#22c55e" aria-hidden="true" style={{ flexShrink: 0 }}/>
                          <span style={{ flex: 1, minWidth: 0, fontSize: 15, color: T.textSub, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {nomTache(t)}
                          </span>
                          {libH && <span data-ligne-dense="heures" title={libelleHeuresComplet(l)} style={{ ...styleHeures(l), fontSize: 13 }}>{libH}</span>}
                        </div>
                      );
                    };
                    // Regroupement par pièce (réglage « Grouper ») : mêmes groupes
                    // que l'ordinateur (grouperParPiece), dans chaque partie.
                    const parPiece = (lignes, rendre) => {
                      if (!grouperPieces || pieces.length === 0) return lignes.map(rendre);
                      const parId = new Map(lignes.map(l => [String(l.tache.id), l]));
                      return grouperParPiece(lignes.map(l => l.tache), pieces).map(g => (
                        <React.Fragment key={g.id}>
                          <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: .5, textTransform: "uppercase", color: T.textMuted, margin: "8px 2px 2px" }}>
                            {g.nom} · {g.taches.length}
                          </div>
                          {g.taches.map(t => rendre(parId.get(String(t.id))))}
                        </React.Fragment>
                      ));
                    };
                    const listeDenseMobile = () => {
                      const { visibles, vue } = vueDenseMobile();
                      if (visibles.length === 0) return emptyColMsg("Aucune tâche pour cette pièce");
                      return (
                        <div data-ouvrage-dense="" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                          {vue.vide && (
                            <div role="status" data-ouvrage-dense="vide" style={{ padding: "12px 4px", fontSize: 15, color: T.textSub }}>{vue.vide}</div>
                          )}
                          {parPiece(vue.pleines, lignePleine)}
                          {vue.repli && (
                            <button type="button" data-finies-repli="" aria-expanded={vue.repli.deplie ? "true" : "false"}
                              onClick={() => changerFiniesDepliees(!vue.repli.deplie)}
                              style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", minHeight: 44, marginTop: 4, padding: "0 10px",
                                border: "none", borderRadius: RADIUS.md, background: "rgba(34,197,94,0.12)", color: "#22c55e",
                                fontFamily: "inherit", fontSize: 15, fontWeight: 700, textAlign: "left", cursor: "pointer" }}>
                              <Icon as={Check} size={16} strokeWidth={3}/>
                              <span>Finies · {vue.repli.nombre} — {vue.repli.deplie ? "masquer" : "afficher"}</span>
                              <Icon as={vue.repli.deplie ? ChevronUp : ChevronDown} size={16} style={{ marginLeft: "auto" }}/>
                            </button>
                          )}
                          {parPiece(vue.finies, ligneFinie)}
                          {/* Sélection : la dernière ligne remonte au-dessus de la barre d'actions. */}
                          {selectionTaches && <div aria-hidden="true" data-selection-espace="" style={{ height: hauteurBarreSelection() }}/>}
                        </div>
                      );
                    };
                    return (<>
                      {isMobile ? listeDenseMobile() : blocTachesParPiece(taches, rendreTache)}
                      {feuilleSaisieMobile()}
                    </>);
                  })()
              }
            </div>
          </div>}
        </div>
        </>
      )}

      {/* ── Marge probable : lots, coefficients, neutralisation (étape 2) ── */}
      {margesLotsOuvert && (
        <MargesLotsModal T={T} fin={fin} chantierNom={chantier?.nom}
          onClose={() => setMargesLotsOuvert(false)}
          onNeutraliser={(lotId, commentaire) => {
            const actuelles = { ...(meta.neutralisations_derive || {}) };
            if (commentaire == null) delete actuelles[lotId];
            else actuelles[lotId] = { commentaire, par: profil?.nom || profil?.email || null, le: new Date().toISOString().slice(0, 10) };
            saveMeta({ neutralisations_derive: actuelles });
          }}/>
      )}

      {horsDevisOuvert && (
        <HorsDevisPhasage T={T} ouvrages={ouvrages} pointages={pointages} tauxFGALaDate={tauxFGJour}
          bibliotheque={bibliotheque} auteur={profil?.nom || profil?.email || null}
          aujourdHui={new Date().toISOString().slice(0, 10)}
          semainesRappel={reglagesMarges.seuilsMarges?.horsDevisRappelSemaines}
          lots={lots} repris={fin.repris || null}
          onRecalculer={(date) => demanderRecalculReleve({ chantierId, date })}
          onAppliquer={appliquerHorsDevis} onClose={() => setHorsDevisOuvert(false)}/>
      )}

      {/* ── Modale suivi direction ── */}
      {showSuiviDirection && (
        <ItemEditModal
          title="Suivi direction"
          color={acc.accent}
          T={T} accent={acc.accent}
          onClose={() => setShowSuiviDirection(false)}
          onDelete={null}
        >
          <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, lineHeight: 1.5, marginBottom: 4 }}>
            Objectifs RH / pilotage de ce chantier. Visible dans le footer et utilisé par Dashboard Analyse.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <ModalField label="Marge vendue cible (%)">
              <input type="number" step="1" min="0" max="100" value={champMeta("marge_vendue_cible")}
                onChange={e => majChampMeta("marge_vendue_cible", e.target.value)}
                placeholder="30" style={modalInp(T)}/>
            </ModalField>
            {/* Frais généraux : taux unique de l'entreprise, réglé dans Admin
                (onglet Taux horaires) — plus de saisie par chantier. */}
            <ModalField label="Frais généraux (taux du jour)">
              <div style={{ ...modalInp(T), display: "flex", alignItems: "center", color: T.textSub }}>
                {String(fin.brut.fgTauxHoraire).replace(".", ",")} €/h · réglé dans Admin
              </div>
            </ModalField>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <ModalField label="Seuil prime (%)">
              <input type="number" step="1" min="0" max="100" value={champMeta("seuil_prime")}
                onChange={e => majChampMeta("seuil_prime", e.target.value)}
                placeholder="25" style={modalInp(T)}/>
            </ModalField>
            <ModalField label="Prime chantier (€)">
              <input type="number" step="50" min="0" value={champMeta("prime")}
                onChange={e => majChampMeta("prime", e.target.value)}
                placeholder="300" style={modalInp(T)}/>
            </ModalField>
          </div>
          <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, lineHeight: 1.5, margin: "8px 0 4px", paddingTop: 8, borderTop: `1px solid ${T.border}` }}>
            <strong style={{ color: T.text }}>Reprise d'heures antérieures</strong> — chantier démarré avant l'application.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <ModalField label="Heures avant l'app (h)">
              <input type="number" step="1" min="0" value={repriseHInput}
                onChange={e => setRepriseHInput(e.target.value)}
                onBlur={saveReprise}
                placeholder="0" style={modalInp(T)}/>
            </ModalField>
            <ModalField label="Taux horaire moyen (€/h)">
              <input type="number" step="0.5" min="0" value={repriseTInput}
                onChange={e => setRepriseTInput(e.target.value)}
                onBlur={saveReprise}
                placeholder="21" style={modalInp(T)}/>
            </ModalField>
          </div>
          {repriseHeures > 0 && (
            <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, marginTop: 2 }}>
              Coût de reprise ajouté : <strong style={{ color: T.text }}>{fmtEur(repriseCout)}</strong> ({fmtH(repriseHeures)} h × {repriseTaux || 0} €/h).
            </div>
          )}
          {/* Chantier repris (étape 2) : exclu des dérives historiques, des
              statistiques de cadences et des alertes ; chiffres affichés avec
              la mention « chantier repris ». */}
          <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 6, cursor: "pointer",
            fontSize: FONT.xs.size + 1, color: T.text, lineHeight: 1.5 }}>
            <input type="checkbox" checked={!!fin.repris}
              onChange={e => saveMeta({ chantier_repris: e.target.checked
                ? { le: new Date().toISOString().slice(0, 10), par: profil?.nom || profil?.email || null }
                : null })}/>
            <span>
              <strong>Chantier repris</strong> — démarré avant l'application, ses données d'origine ne sont pas fiables.
              Il est exclu des dérives historiques, des statistiques de cadences et des alertes ; ses chiffres restent affichés.
              {fin.repris && (fin.repris.le || fin.repris.par) && (
                <span style={{ color: T.textSub }}> Coché{fin.repris.le ? ` le ${fin.repris.le.split("-").reverse().join("/")}` : ""}{fin.repris.par ? ` par ${fin.repris.par}` : ""}.</span>
              )}
            </span>
          </label>

          <div style={{
            marginTop: 4, padding: "10px 12px", borderRadius: RADIUS.md,
            background: T.card, border: `1px solid ${T.border}`,
            fontSize: FONT.xs.size + 1, color: T.textSub, lineHeight: 1.6,
          }}>
            <div><strong style={{ color: T.text }}>Marge cible</strong> : objectif de marge pour considérer le chantier rentable, comparé à la marge probable (la meilleure estimation de la marge finale).</div>
            <div style={{ marginTop: 4 }}><strong style={{ color: T.text }}>Frais généraux</strong> : chaque heure réelle du chantier (tâches + trajets + indirect) × le taux en vigueur à la date de cette heure. Le taux est le même pour tous les chantiers et se règle dans Admin → Taux horaires. Couvre admin, transport, etc. Déduit de la marge.</div>
            <div style={{ marginTop: 4 }}><strong style={{ color: T.text }}>Seuil prime</strong> : marge minimale à partir de laquelle l'équipe touche la prime.</div>
            <div style={{ marginTop: 4 }}><strong style={{ color: T.text }}>Prime chantier</strong> : montant attribué à l'équipe si le seuil est dépassé.</div>
            <div style={{ marginTop: 4 }}><strong style={{ color: T.text }}>Reprise d'heures</strong> : heures (et coût) déjà consommés avant l'app. Ajoutées aux « Heures totales », au « Coût MO » et à la marge, mais rangées à part (« avant l'application »), sans fausser la répartition par mois ni par ouvrier.</div>
          </div>
        </ItemEditModal>
      )}

      {/* ── Modale import devis ── */}
      {importState && (
        <ImportDevisModal
          state={importState}
          lots={lots}
          bibliotheque={bibliothequePourChoix}
          T={T} accent={acc.accent} accentBorder={acc.border} accentBg10={acc.bg10}
          onUpdateItem={updateImportItem}
          onToggleAll={toggleAllImport}
          onClose={() => setImportState(null)}
          onConfirm={confirmImport}
        />
      )}

      {/* ── Modale édition ouvrage ── */}
      {matKpiModal && (() => {
        // Mêmes lignes que le coût matériaux (bons de commande / accusés retirés).
        const lignes = lignesDeCout(commandeLignes);
        const nbEngagements = commandeLignes.length - lignes.length;
        const sansPrix = (l) => l.prix_total == null && l.prix_unitaire == null;
        const sansPrixCount = lignes.filter(sansPrix).length;
        const lotLabelOf = (id) => lots.find(l => l.id === id)?.label || (id || null);
        const ouvrageLabelOf = (id) => { const ov = ouvrages.find(o => o.id === id); return ov ? (libelleOuvrage(ov) || null) : null; };
        const q = matKpiSearch.trim().toLowerCase();
        const lignesAffichees = !q ? lignes : lignes.filter(l =>
          (l.libelle || "").toLowerCase().includes(q) ||
          (l.commande?.fournisseur_nom || "").toLowerCase().includes(q) ||
          (lotLabelOf(l.lot_id) || "").toLowerCase().includes(q) ||
          (ouvrageLabelOf(l.ouvrage_id) || "").toLowerCase().includes(q)
        );
        const total = totalLignes(lignesAffichees);
        return (
          <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={() => setMatKpiModal(false)}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 800,
              display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div className="fenetre-mobile p2-fenetre" onClick={e => e.stopPropagation()}
              style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14,
                width: "min(680px, 100%)", maxHeight: "85vh", overflow: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
              <div className="p2-fenetre-entete" style={{ padding: "16px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 10 }}>
                <Icon as={Receipt} size={18}/>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: 15, color: T.text }}>Commandes du chantier</div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>
                    {chantier?.nom || ""} · {lignes.length} ligne{lignes.length > 1 ? "s" : ""}
                    {sansPrixCount > 0 && <span style={{ color: "#f5a623", fontWeight: 700 }}> · {sansPrixCount} sans prix</span>}
                    {nbEngagements > 0 && <span> · {nbEngagements} ligne{nbEngagements > 1 ? "s" : ""} de bon de commande hors coût (comptées à l'arrivée du BL)</span>}
                  </div>
                </div>
                <button className="p2-fenetre-fermer" aria-label="Fermer" onClick={() => setMatKpiModal(false)} style={{ background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", flexShrink: 0 }}><Icon as={X} size={18}/></button>
              </div>
              {lignes.length > 0 && (
                <div style={{ position: "sticky", top: 0, zIndex: 1, padding: "10px 20px", background: T.surface, borderBottom: `1px solid ${T.border}` }}>
                  <input autoFocus value={matKpiSearch} onChange={e => setMatKpiSearch(e.target.value)}
                    placeholder="Rechercher une ligne, un fournisseur, un lot…"
                    style={{
                      width: "100%", padding: "7px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
                      background: T.fieldBg || T.card, color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1, outline: "none",
                    }}/>
                  {q && (
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 5 }}>
                      {lignesAffichees.length} ligne{lignesAffichees.length > 1 ? "s" : ""} sur {lignes.length}
                    </div>
                  )}
                </div>
              )}
              <div style={{ padding: "12px 20px" }}>
                {lignes.length === 0 ? (
                  <div style={{ fontSize: FONT.sm.size, color: T.textMuted, fontStyle: "italic" }}>Aucune commande liée à ce chantier pour l'instant.</div>
                ) : lignesAffichees.length === 0 ? (
                  <div style={{ fontSize: FONT.sm.size, color: T.textMuted, fontStyle: "italic" }}>Aucune ligne ne correspond à « {matKpiSearch.trim()} ».</div>
                ) : lignesAffichees.map(l => {
                  const st = statutLigne(l);
                  const lot = lotLabelOf(l.lot_id);
                  const ouv = ouvrageLabelOf(l.ouvrage_id);
                  const noPrix = sansPrix(l);
                  return (
                    <div key={l.id} style={{ padding: "9px 0 9px 10px", borderBottom: `1px solid ${T.border}`, borderLeft: noPrix ? "3px solid #f5a623" : "3px solid transparent", marginLeft: -10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ flex: 1, fontSize: FONT.sm.size, fontWeight: 600, color: T.text }}>{l.libelle || "(sans libellé)"}</span>
                        <span style={{ fontSize: FONT.xs.size, color: noPrix ? "#f5a623" : T.textMuted, fontWeight: noPrix ? 700 : 400, whiteSpace: "nowrap" }}>
                          {l.quantite != null ? `${l.quantite}${l.unite ? " " + l.unite : ""}` : ""}
                          {l.prix_total != null ? ` · ${fmtEur(l.prix_total)} €` : (l.prix_unitaire != null ? ` · ${fmtEur(l.prix_unitaire)} €` : " · ⚠ prix manquant")}
                        </span>
                        <span style={{ fontSize: 10, fontWeight: 800, color: st.color, flexShrink: 0, minWidth: 70, textAlign: "right" }}>{st.label}</span>
                      </div>
                      <div style={{ display: "flex", gap: 8, marginTop: 3, fontSize: 10, color: T.textMuted, flexWrap: "wrap" }}>
                        {l.commande?.fournisseur_nom && <span>🏷️ {l.commande.fournisseur_nom}</span>}
                        {lot && <span>📦 {lot}</span>}
                        {ouv && <span>↳ {ouv}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="p2-fenetre-actions" style={{ padding: "12px 20px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", background: T.card }}>
                <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.textMuted }}>{q ? "Total (résultats filtrés)" : "Total"}</span>
                <span style={{ fontSize: 16, fontWeight: 900, color: "#50c878" }}>{fmtEur(total)} € HT</span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Détail générique d'un KPI (Vendu / Heures / Coût MO / FG / Marge) ── */}
      {kpiDetail && (() => {
        // Tout le CONTENU (titres, sous-titres, lignes, totaux, messages vides)
        // vient des objets Donnee du module. Ne restent ici que la présentation :
        // icône et couleurs par KPI.
        const margeColor = couleurMarge(fin.brut.margeAvancement, fin.brut.productionCumulee > 0 ? fin.brut.margeAvancement / fin.brut.productionCumulee * 100 : 0);
        const PRESENTATION = {
          vendu:          { d: fin.venduHT,      icon: Banknote, color: "#f5c400" },
          heures:         { d: fin.heuresReelles, icon: Clock,   color: "#5b9cf6",
                            totalColor: couleurDepassement(heuresComparablesChantier, heuresVenduesChantier) || "#5b9cf6" },
          mo:             { d: fin.moReel,       icon: HardHat,  color: "#60a5fa" },
          fg:             { d: fin.fg,           icon: Percent,  color: "#a78bfa" },
          marge_avancement: { d: fin.margeAvancement, icon: fin.brut.margeAvancement >= 0 ? TrendingUp : TrendingDown, color: margeColor },
          marge_terminaison: { d: fin.margeATerminaison, icon: TrendingDown, color: "#8b5cf6" },
          mat_avance:     { d: fin.materiauxEnAvance, icon: Boxes, color: "#fb923c" },
          budget:         { d: fin.budgetRestant, icon: Banknote, color: "#9ca3af" },
          mo_prev:        { d: fin.moPrev,       icon: Target,   color: "#818cf8" },
          commandes_prev: { d: fin.matPrev,      icon: Boxes,    color: "#fb923c" },
          marge_prev:     { d: fin.margePrev,    icon: margePrevChantier >= 0 ? TrendingUp : TrendingDown,
                            color: couleurMarge(margePrevChantier, margePrevPctChantier) },
          trajet:         { d: fin.trajets,      icon: Car,      color: "#f59e0b" },
          indirect:       { d: fin.indirect,     icon: Clock,    color: "#f59e0b" },
        };
        const pres = PRESENTATION[kpiDetail];
        if (!pres) return null;
        const cfg = {
          icon: pres.icon, color: pres.color,
          title: pres.d.titre, subtitle: pres.d.sousTitre, empty: pres.d.vide,
          rows: pres.d.ventilation,
          total: pres.d.totalTexte != null ? pres.d.totalTexte : pres.d.valeur,
          totalLabel: pres.d.totalLabel,
          totalColor: pres.totalColor || pres.color,
          totalIsText: pres.d.totalTexte != null,
        };

        return <KpiDetailModal cfg={cfg} sousTitrePrefixe={chantier?.nom} T={T} onClose={() => setKpiDetail(null)}/>;
      })()}

      {moisModal && (
        <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={() => setMoisModal(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 800,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div className="fenetre-mobile p2-fenetre" onClick={e => e.stopPropagation()}
            style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14,
              width: "min(560px, 100%)", maxHeight: "85vh", overflow: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
            <div className="p2-fenetre-entete" style={{ padding: "16px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 30, height: 30, borderRadius: RADIUS.md, flexShrink: 0,
                background: "color-mix(in srgb, #5b9cf6 20%, transparent)", color: "#5b9cf6",
                display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <Icon as={Calendar} size={16}/>
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 15, color: T.text }}>Heures par mois</div>
                <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>
                  {chantier?.nom ? `${chantier.nom} · ` : ""}temps réel passé (tâches + trajets + indirect)
                </div>
              </div>
              <button className="p2-fenetre-fermer" aria-label="Fermer" onClick={() => setMoisModal(false)} style={{ background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", flexShrink: 0 }}><Icon as={X} size={18}/></button>
            </div>
            <div style={{ padding: "8px 12px" }}>
              {repriseHeures > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 14px", marginBottom: 6,
                  border: `1px dashed ${T.border}`, borderRadius: RADIUS.md, background: T.card }}>
                  <Icon as={Clock} size={15} color={T.textMuted} style={{ flexShrink: 0 }}/>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text }}>Avant l'application</div>
                    <div style={{ fontSize: 10, color: T.textMuted }}>reprise d'antériorité{repriseCout > 0 ? ` · ${fmtEur(repriseCout)}` : ""}</div>
                  </div>
                  <span style={{ fontSize: FONT.sm.size, fontWeight: 900, color: T.textMuted, whiteSpace: "nowrap" }}>{fmtH(repriseHeures)} h</span>
                </div>
              )}
              {heuresParMois.length === 0 && repriseHeures === 0 ? (
                <div style={{ padding: "16px 8px", fontSize: FONT.sm.size, color: T.textMuted, fontStyle: "italic" }}>
                  Aucune heure pointée sur ce chantier.
                </div>
              ) : heuresParMois.map(m => {
                const ouvert = !!moisOuvert[m.mois];
                return (
                  <div key={m.mois} style={{ marginBottom: 6, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, overflow: "hidden" }}>
                    <button onClick={() => setMoisOuvert(prev => ({ ...prev, [m.mois]: !prev[m.mois] }))}
                      style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "11px 14px",
                        background: ouvert ? T.card : "transparent", border: "none", cursor: "pointer",
                        fontFamily: "inherit", textAlign: "left" }}>
                      <Icon as={ChevronDown} size={15} color={T.textMuted}
                        style={{ transform: ouvert ? "none" : "rotate(-90deg)", transition: "transform .15s", flexShrink: 0 }}/>
                      <span style={{ flex: 1, fontSize: FONT.sm.size, fontWeight: 700, color: T.text, textTransform: "capitalize" }}>{m.label}</span>
                      <span style={{ fontSize: 11, color: T.textMuted }}>{m.ouvriers.length} ouvrier{m.ouvriers.length > 1 ? "s" : ""}</span>
                      <span style={{ fontSize: FONT.sm.size, fontWeight: 900, color: "#5b9cf6", whiteSpace: "nowrap", minWidth: 54, textAlign: "right" }}>{fmtH(m.heures)} h</span>
                    </button>
                    {ouvert && (
                      <div style={{ padding: "2px 14px 8px 39px" }}>
                        {m.ouvriers.map(o => (
                          <div key={o.nom} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderTop: `1px solid ${T.border}` }}>
                            <Icon as={User} size={13} color={T.textMuted} style={{ flexShrink: 0 }}/>
                            <span style={{ flex: 1, fontSize: FONT.sm.size, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.nom}</span>
                            <span style={{ fontSize: 10, color: T.textMuted, whiteSpace: "nowrap" }}>{fmtEur(o.cout)}</span>
                            <span style={{ fontSize: FONT.sm.size, fontWeight: 800, color: T.text, whiteSpace: "nowrap", minWidth: 48, textAlign: "right" }}>{fmtH(o.heures)} h</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="p2-fenetre-actions" style={{ padding: "12px 20px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", background: T.card }}>
              <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.textMuted }}>Total{repriseHeures > 0 ? " (reprise incluse)" : " pointé"}</span>
              <span style={{ fontSize: 16, fontWeight: 900, color: "#5b9cf6" }}>{fmtH(heuresTotalTousMois + repriseHeures)} h</span>
            </div>
          </div>
        </div>
      )}

      {matPanel && (() => {
        const isLot = matPanel.type === "lot";
        const lot = isLot ? lots.find(l => l.id === matPanel.id) : null;
        const ouvrage = !isLot ? ouvrages.find(o => o.id === matPanel.id) : null;
        if (!isLot && !ouvrage) return null;
        const scopeLotId = isLot ? matPanel.id : (ouvrage?.lot_id || null);
        const titre = isLot ? (lot?.label || "Lot") : (ouvrage?.libelle || "Ouvrage");
        const ouvragesDuLot = ouvrages.filter(o => isLot ? (o.lot_id === matPanel.id) : (o.lot_id === ouvrage?.lot_id));
        const lignes = isLot ? lignesDuLot(matPanel.id) : lignesDeLOuvrage(ouvrage);
        const prevus = isLot
          ? ouvragesDuLot.flatMap(o => prevusOuvrage(o).map(p => ({ ...p, ouvrageLibelle: libelleOuvrage(o) })))
          : prevusOuvrage(ouvrage);
        const close = () => { setMatPanel(null); setRefForm({ materiau_id: "", libelle: "", quantite: "", prix: "", unite: "U" }); };
        const fmtEur = (n) => (parseFloat(n) || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2 });
        return (
          <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={close}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 800,
              display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div className="fenetre-mobile p2-fenetre" onClick={e => e.stopPropagation()}
              style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14,
                width: "min(640px, 100%)", maxHeight: "88vh", overflow: "auto",
                boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
              <div className="p2-fenetre-entete" style={{ padding: "16px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 10 }}>
                <Icon as={Receipt} size={18}/>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: 15, color: T.text, overflow: "hidden", textOverflow: "ellipsis" }}>Matériaux & commandes</div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>{isLot ? "Lot" : "Ouvrage"} · {titre}</div>
                </div>
                <button className="p2-fenetre-fermer" aria-label="Fermer" onClick={close} style={{ background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", flexShrink: 0 }}><Icon as={X} size={18}/></button>
              </div>

              {/* ── Enveloppe matériaux du lot (même calcul que la page
                  Commandes à passer et la marge à terminaison) ── */}
              {isLot && (() => {
                const env = fin.resteACommander.enveloppes?.lots.find(x => x.lotId === matPanel.id) || null;
                if (!env) return null;
                const marquer = async () => {
                  const r = env.achatsTermines
                    ? await annulerAchatsTermines({ chantierId, lotId: matPanel.id })
                    : await marquerAchatsTermines({ chantierId, lotId: matPanel.id, auteur: profil?.nom || profil?.email || null });
                  if (!r.ok) { window.alert("Enregistrement impossible : " + r.error); return; }
                  await loadAchatsTermines();
                };
                return (
                  <div style={{ padding: "12px 20px", borderBottom: `1px solid ${T.border}` }}>
                    <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: .6, color: T.textMuted, marginBottom: 8 }}>
                      Enveloppe matériaux du lot
                    </div>
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: FONT.sm.size, color: T.text }}>
                      <span>Prévu <strong>{fmtEur(env.enveloppe)} €</strong></span>
                      <span>Commandé <strong>{fmtEur(env.commandes)} €</strong></span>
                      {env.declares > 0.005 && <span>Déclaré commandé (à saisir) <strong>{fmtEur(env.declares)} €</strong></span>}
                      {env.plusNecessaire > 0.005 && <span title="Ouvrages dont toutes les tâches sont à 100 % : plus rien à acheter pour eux">Ouvrages terminés <strong>−{fmtEur(env.plusNecessaire)} €</strong></span>}
                      <span>Reste à commander <strong style={{ color: env.achatsTermines ? "#22c55e" : T.text }}>{fmtEur(env.reste)} €</strong></span>
                    </div>
                    {env.depassement && (
                      <div style={{ marginTop: 6, fontSize: FONT.xs.size, color: "#e15a5a", fontWeight: 700 }}>
                        Dépassement de l'enveloppe : +{fmtEur(env.depassement.euros)} €{env.depassement.pct != null ? ` (+${env.depassement.pct.toFixed(0)} %)` : " (aucun matériau prévu sur ce lot)"}
                      </div>
                    )}
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                      <button onClick={marquer}
                        style={{ padding: "7px 12px", borderRadius: RADIUS.sm, border: `1px solid ${env.achatsTermines ? T.border : "#22c55e"}`,
                          background: env.achatsTermines ? "transparent" : "#22c55e22", color: env.achatsTermines ? T.textSub : "#22c55e",
                          fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 800, cursor: "pointer" }}>
                        {env.achatsTermines ? "Rouvrir les achats de ce lot" : "Achats terminés pour ce lot"}
                      </button>
                      {env.achatsTermines && (
                        <span style={{ fontSize: FONT.xs.size, color: T.textMuted }}>
                          Marqué terminé{env.achatsTermines.le ? ` le ${new Date(env.achatsTermines.le).toLocaleDateString("fr-FR")}` : ""}{env.achatsTermines.par ? ` par ${env.achatsTermines.par}` : ""} : reste à commander à 0.
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* ── Matériaux prévus de base ── */}
              <div style={{ padding: "12px 20px" }}>
                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: .6, color: T.textMuted, marginBottom: 8 }}>
                  Matériaux prévus {prevus.length > 0 ? `(${prevus.length})` : ""}
                </div>
                {prevus.length === 0 ? (
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>Aucun matériau lié aux ouvrages.</div>
                ) : prevus.map((p, i) => {
                  const ok = estCommande(p.materiau_id, lignes);
                  return (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
                      <span style={{ flex: 1, fontSize: FONT.sm.size, color: T.text }}>
                        {p.nom}
                        {p.quantite != null && <span style={{ color: T.textMuted }}> · {p.quantite} {p.unite}</span>}
                        {isLot && p.ouvrageLibelle && <span style={{ color: T.textMuted, fontSize: FONT.xs.size }}> — {p.ouvrageLibelle}</span>}
                      </span>
                      {ok
                        ? <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: FONT.xs.size, fontWeight: 800, color: "#22c55e" }}><Icon as={Check} size={12}/> commandé</span>
                        : <span style={{ fontSize: FONT.xs.size, color: T.textMuted }}>○ non commandé</span>}
                    </div>
                  );
                })}
              </div>

              {/* ── Références commandées & liées ── */}
              <div style={{ padding: "4px 20px 12px" }}>
                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: .6, color: T.textMuted, margin: "6px 0 8px" }}>
                  Références commandées {lignes.length > 0 ? `(${lignes.length})` : ""}
                </div>
                {lignes.length === 0 ? (
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>Aucune commande liée pour l'instant.</div>
                ) : lignes.map(l => {
                  const st = statutLigne(l);
                  return (
                    <div key={l.id} style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ flex: 1, fontSize: FONT.sm.size, fontWeight: 600, color: T.text }}>{l.libelle || "(sans libellé)"}</span>
                        <span style={{ fontSize: FONT.xs.size, color: T.textMuted }}>
                          {l.quantite != null ? `${l.quantite}${l.unite ? " " + l.unite : ""}` : ""}
                          {l.prix_total != null ? ` · ${fmtEur(l.prix_total)} €` : (l.prix_unitaire != null ? ` · ${fmtEur(l.prix_unitaire)} €` : "")}
                        </span>
                        <span style={{ fontSize: 10, fontWeight: 800, color: st.color, flexShrink: 0 }}>{st.label}</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                        <span style={{ fontSize: 9, color: T.textMuted, textTransform: "uppercase", letterSpacing: .5 }}>Ouvrage</span>
                        <select value={l.ouvrage_id || ""} onChange={e => affecterLigneOuvrage(l.id, e.target.value)}
                          style={{ flex: 1, padding: "4px 8px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
                            background: T.fieldBg || T.card, color: T.text, fontSize: FONT.xs.size, fontFamily: "inherit", outline: "none" }}>
                          <option value="">— Lot uniquement —</option>
                          {ouvragesDuLot.map(o => <option key={o.id} value={o.id}>{libelleOuvrage(o) || "(sans libellé)"}</option>)}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* ── Ajouter une référence ── */}
              <div style={{ padding: "12px 20px 18px", borderTop: `1px solid ${T.border}`, background: T.card }}>
                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: .6, color: T.textMuted, marginBottom: 8 }}>
                  Ajouter une référence {!isLot && <span style={{ color: T.textMuted, fontWeight: 600, textTransform: "none" }}>· liée à cet ouvrage</span>}
                </div>
                {/* Recherche plutôt que liste déroulante : la bibliothèque
                    dépasse 23 000 articles (ChoixMateriau.jsx). */}
                <ChoixMateriau materiaux={materiauxBiblio} value={refForm.materiau_id} T={T}
                  onChange={id => {
                    const m = matBiblioById[String(id)];
                    setRefForm(f => ({ ...f, materiau_id: id,
                      libelle: m ? (m.nom || "") : f.libelle,
                      unite: m?.unite || f.unite || "U",
                      prix: m?.prix_unitaire != null ? String(m.prix_unitaire) : f.prix }));
                  }}/>
                <div style={{ display: "flex", gap: 8 }}>
                  <input value={refForm.libelle} onChange={e => setRefForm(f => ({ ...f, libelle: e.target.value }))}
                    placeholder="Libellé (ou saisie libre)"
                    style={{ flex: 1, padding: "8px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
                      background: T.fieldBg || T.surface, color: T.text, fontSize: FONT.sm.size, fontFamily: "inherit", outline: "none" }}/>
                  <input type="number" step="0.5" min="0" value={refForm.quantite} onChange={e => setRefForm(f => ({ ...f, quantite: e.target.value }))}
                    placeholder="Qté"
                    style={{ width: 70, padding: "8px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
                      background: T.fieldBg || T.surface, color: T.text, fontSize: FONT.sm.size, fontFamily: "inherit", outline: "none" }}/>
                  <input type="number" step="0.01" min="0" value={refForm.prix} onChange={e => setRefForm(f => ({ ...f, prix: e.target.value }))}
                    placeholder="PU €"
                    style={{ width: 80, padding: "8px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
                      background: T.fieldBg || T.surface, color: "#50c878", fontSize: FONT.sm.size, fontFamily: "inherit", outline: "none" }}/>
                </div>
                <button disabled={refSaving || !(refForm.libelle.trim() || refForm.materiau_id)}
                  onClick={() => ajouterReference(scopeLotId, isLot ? null : ouvrage.id)}
                  style={{ marginTop: 10, width: "100%", padding: "9px 14px", borderRadius: RADIUS.md, border: "none",
                    background: (refSaving || !(refForm.libelle.trim() || refForm.materiau_id)) ? T.border : acc.accent,
                    color: "#fff", fontWeight: 800, fontSize: FONT.sm.size, fontFamily: "inherit",
                    cursor: (refSaving || !(refForm.libelle.trim() || refForm.materiau_id)) ? "not-allowed" : "pointer",
                    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                  <Icon as={Plus} size={14}/> {refSaving ? "Ajout…" : "Ajouter (statut à compléter)"}
                </button>
                <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 6, fontStyle: "italic" }}>
                  La référence apparaîtra dans la page Commandes (à compléter) et basculera en « passée » une fois complétée/facturée.
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Modale : TOUS les comptes rendus liés à une tâche (vues Liste et Chronologique) ── */}
      {rapportsModal && (() => {
        const cibleNom = (rapportsModal.tacheNom || "").trim().toLowerCase();
        const cibleId = rapportsModal.tacheId;
        const list = rapportsModal.rapports || [];
        const statutColor = (s) => s === "faite" ? "#22c55e" : s === "en_cours" ? "#eab308" : s === "non_faite" ? "#e05c5c" : T.textMuted;
        const statutLbl = (s) => s === "faite" ? "Faite" : s === "en_cours" ? "En cours" : s === "non_faite" ? "Non faite" : (s || "—");
        // Entrées de tâche d'un rapport qui correspondent à la tâche ciblée
        // (par tache_id pour les tâches V2, sinon par nom pour les migrées V1).
        const entriesCible = (r) => (Array.isArray(r.taches) ? r.taches : []).filter(x =>
          (cibleId != null && x.tache_id != null && String(x.tache_id) === String(cibleId)) ||
          (cibleNom && (x.planifie || x.nom || "").trim().toLowerCase() === cibleNom));
        return (
          <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={() => setRapportsModal(null)}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 800,
              display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div className="fenetre-mobile p2-fenetre" onClick={e => e.stopPropagation()}
              style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14,
                width: "min(600px, 100%)", maxHeight: "85vh", overflow: "auto",
                boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
              <div className="p2-fenetre-entete" style={{ padding: "16px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 10, position: "sticky", top: 0, background: T.surface, zIndex: 1 }}>
                <Icon as={FileText} size={18}/>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: 15, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    Comptes rendus — {rapportsModal.tacheNom || "tâche"}
                  </div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 2 }}>
                    {list.length} compte{list.length > 1 ? "s" : ""} rendu{list.length > 1 ? "s" : ""} lié{list.length > 1 ? "s" : ""}
                  </div>
                </div>
                <button className="p2-fenetre-fermer" aria-label="Fermer" onClick={() => setRapportsModal(null)}
                  style={{ background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", flexShrink: 0 }}>
                  <Icon as={X} size={18}/>
                </button>
              </div>
              <div style={{ padding: "12px 20px" }}>
                {list.length === 0 ? (
                  <div style={{ color: T.textMuted, fontStyle: "italic", fontSize: FONT.sm.size }}>Aucun compte rendu lié à cette tâche.</div>
                ) : list.map((r, ri) => {
                  const entries = entriesCible(r);
                  return (
                    <div key={r.id || ri} style={{
                      marginBottom: 12, borderRadius: 12,
                      border: `1px solid ${T.border}`, background: T.card, overflow: "hidden",
                    }}>
                      <div style={{ padding: "10px 12px", borderBottom: `1px solid ${T.border}`, display: "flex", gap: 12, flexWrap: "wrap", fontSize: FONT.xs.size, color: T.textMuted }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 700, color: T.textSub }}><Icon as={Calendar} size={12}/> {r.date_rapport || "—"}</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Icon as={User} size={12}/> {r.ouvrier || "—"}</span>
                        {r.chantier_nom && <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Icon as={Building2} size={12}/> {r.chantier_nom}</span>}
                      </div>
                      <div style={{ padding: "10px 12px" }}>
                        {(entries.length ? entries : []).map((x, i) => (
                          <div key={i} style={{ padding: "8px 10px", marginBottom: entries.length > 1 ? 6 : 0, borderRadius: 8, background: T.surface, border: `1px solid ${T.border}` }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <span style={{ flex: 1, fontWeight: 700, fontSize: FONT.sm.size, color: T.text }}>{x.planifie || x.nom || "(sans nom)"}</span>
                              <span style={{ fontSize: 10, fontWeight: 800, color: statutColor(x.statut) }}>{statutLbl(x.statut)}</span>
                            </div>
                            <div style={{ display: "flex", gap: 12, marginTop: 4, fontSize: FONT.xs.size, color: T.textMuted }}>
                              {x.heures_reelles != null && x.heures_reelles !== "" && <span>{x.heures_reelles}h réelles</span>}
                              {x.avancement != null && x.avancement !== "" && <span>{x.avancement}%</span>}
                            </div>
                            {explicationLigne(x) && <div style={{ marginTop: 6, fontSize: FONT.xs.size, color: T.textSub, fontStyle: "italic" }}>« {explicationLigne(x)} »</div>}
                          </div>
                        ))}
                        {r.remarque && (
                          <div style={{ marginTop: entries.length ? 8 : 0, fontSize: FONT.xs.size, color: T.textSub }}>
                            <span style={{ fontSize: 9, fontWeight: 800, textTransform: "uppercase", letterSpacing: .5, color: T.textMuted }}>Remarque générale : </span>
                            {r.remarque}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {editingOuvrageId && (() => {
        const o = ouvrages.find(x => x.id === editingOuvrageId);
        if (!o) return null;
        const lotColor = lots.find(l => l.id === o.lot_id)?.couleur || acc.accent;
        return (
          <ItemEditModal
            title="Modifier l'ouvrage"
            color={lotColor}
            T={T} accent={acc.accent}
            onClose={() => setEditingOuvrageId(null)}
            onDelete={() => { deleteOuvrage(o.id); setEditingOuvrageId(null); }}
          >
            <ModalField label="Libellé du devis">
              <input autoFocus value={o.libelle || ""}
                onChange={e => updateOuvrage(o.id, { libelle: e.target.value })}
                placeholder="Nom de l'ouvrage" style={{ ...modalInp(T), fontWeight: 600 }}/>
            </ModalField>
            <ModalField label="Nom sur le chantier (facultatif — documents client et ProGBat gardent le libellé du devis)">
              <input value={o.libelle_perso || ""}
                onChange={e => updateOuvrage(o.id, { libelle_perso: e.target.value || null })}
                placeholder={libelleOuvrageDevis(o) || "Nom court, lisible sur un téléphone"} style={modalInp(T)}/>
            </ModalField>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <ModalField label="Heures prévues">
                <InputNombre min="0" valeur={o.heures_devis ?? ""}
                  onValeur={n => setOuvrageHeuresDevis(o.id, n)}
                  placeholder="0" style={modalInp(T)}/>
                {mentionHeuresPrevues(o) && (
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 3, fontStyle: "italic" }}>{mentionHeuresPrevues(o)}</div>
                )}
              </ModalField>
              <ModalField label="Quantité">
                <div style={{ display: "flex", gap: 4 }}>
                  <InputNombre min="0" valeur={o.quantite ?? ""}
                    onValeur={n => updateOuvrage(o.id, { quantite: n })}
                    placeholder="0" style={{ ...modalInp(T), flex: 1 }}/>
                  <input value={o.unite || ""}
                    onChange={e => updateOuvrage(o.id, { unite: e.target.value })}
                    placeholder="U" style={{ ...modalInp(T), width: 56, textAlign: "center" }}/>
                </div>
              </ModalField>
              <ModalField label="Prix HT (€)">
                <InputNombre min="0" valeur={o.prix_ht ?? ""}
                  onValeur={n => updateOuvrage(o.id, { prix_ht: n })}
                  placeholder="0" style={modalInp(T)}/>
              </ModalField>
            </div>
            <ModalField label="Coût matériaux (€)">
              <InputNombre min="0" valeur={o.cout_materiaux ?? ""}
                onValeur={n => updateOuvrage(o.id, { cout_materiaux: n })}
                placeholder="0" style={modalInp(T)}/>
            </ModalField>

            {/* ── Matériaux de l'ouvrage (éditables) ────────────────────── */}
            <ModalField label={`Matériaux de l'ouvrage (${(o.materiaux_liens || []).length})`}>
              <MateriauxOuvrage
                ouvrage={o}
                materiaux={materiauxBiblio}
                onChangeLiens={liens => updateOuvrage(o.id, { materiaux_liens: liens })}
                onRecalculerCout={cout => updateOuvrage(o.id, { cout_materiaux: cout })}
                T={T} accent={acc.accent} onAccent={acc.onAccent}/>
            </ModalField>

            <ModalField label="Lot">
              <select value={o.lot_id || ""}
                onChange={e => updateOuvrage(o.id, { lot_id: e.target.value || null })}
                style={{ ...modalInp(T), cursor: "pointer" }}>
                <option value="">— Sans lot —</option>
                {lots.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </ModalField>
          </ItemEditModal>
        );
      })()}

      {/* ── Parcours « Préparer le chantier » (plein écran) ── */}
      {preparationOuverte && !sousTraite && (
        <PreparationChantier chantierNom={chantier?.nom || ""} chantierId={chantierId} meta={phasage?.plan_travaux?.meta || {}}
          logementsOperation={chantier?.operation_id ? chantiers.filter(c => c.operation_id === chantier.operation_id && c.id !== chantierId) : []}
          ouvrages={ouvrages} auteur={profil?.nom || profil?.email || null}
          heuresPointees={pointagesParTache} conflit={!!conflitInfo} etatSauvegarde={autoSaveStatus}
          onSaveMeta={saveMeta} onOuvragesChange={updateOuvrages}
          onFermer={() => setPreparationOuverte(false)} T={T}/>
      )}
      {/* ── Modale édition tâche ── */}
      {piecesOuvert && (
        <PiecesPanel pieces={pieces} onChange={setPieces} onSupprimer={supprimerPieceChantier}
          onClose={() => setPiecesOuvert(false)} T={T} accent={acc.accent}/>
      )}
      {duplication && (() => {
        const o = ouvrages.find(x => x.id === duplication.ouvrageId);
        const t = o?.taches?.find(x => x.id === duplication.tacheId);
        if (!t) return null;
        return (
          <DuplicationPieces tache={t} nomAffiche={nomTache(t) || "tâche"} pieces={pieces}
            onValider={(nouvelles) => appliquerDuplication(o.id, t.id, nouvelles)}
            onClose={() => setDuplication(null)} T={T} accent={acc.accent}/>
        );
      })()}
      {repartitionOuvrageId && (() => {
        const o = ouvrages.find(x => x.id === repartitionOuvrageId);
        if (!o) return null;
        return (
          <RepartitionPourcentages ouvrage={o} nomOuvrage={libelleOuvrage(o) || "ouvrage"}
            onEnregistrer={(lignes) => enregistrerRepartition(o.id, lignes)}
            onClose={() => setRepartitionOuvrageId(null)} T={T} accent={acc.accent}/>
        );
      })()}
      {selectionTaches && !isMobile && (
        <BarreSelectionPieces nb={selectionTaches.size} pieces={pieces}
          onRattacher={rattacherSelection} onAnnuler={() => setSelectionTaches(null)} T={T} accent={acc.accent}/>
      )}
      {/* Téléphone (projet v2, tâche 3) : barre d'actions groupées (elle
          reprend « Rattacher à une pièce »), ses feuilles et le message. */}
      {isMobile && selectionTaches && viewMode === "list" && niveauMobile === "taches" && barreSelectionMobile()}
      {isMobile && feuilleSelectionMobile()}
      {isMobile && messageSelectionMobile()}
      {editingTache && (() => {
        const o = ouvrages.find(x => x.id === editingTache.ouvrageId);
        const t = o?.taches?.find(x => x.id === editingTache.tacheId);
        if (!t) return null;
        const lotColor = lots.find(l => l.id === o.lot_id)?.couleur || acc.accent;
        return (
          <ItemEditModal
            title="Modifier la tâche"
            color={lotColor}
            T={T} accent={acc.accent}
            onClose={() => setEditingTache(null)}
            onDelete={() => { deleteTache(o.id, t.id); setEditingTache(null); }}
          >
            <ModalField label="Libellé du devis">
              <textarea autoFocus value={t.nom || ""}
                onChange={e => updateTache(o.id, t.id, { nom: e.target.value })}
                placeholder="Description de la tâche" rows={2}
                style={{ ...modalInp(T), fontWeight: 600, resize: "vertical", minHeight: 60 }}/>
            </ModalField>
            <ModalField label="Nom sur le chantier (facultatif — affiché aux ouvriers, en validation et au planning)">
              <input value={t.nom_perso || ""}
                onChange={e => updateTache(o.id, t.id, { nom_perso: e.target.value || null })}
                placeholder={nomTacheDevis(t) || "Nom court, lisible sur un téléphone"} style={modalInp(T)}/>
            </ModalField>
            <ModalField label="Pièce (facultatif)">
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <select value={t.piece_id && nomPiece.has(t.piece_id) ? t.piece_id : ""}
                  onChange={e => updateTache(o.id, t.id, { piece_id: e.target.value || null })}
                  style={{ ...modalInp(T), flex: 1 }}>
                  <option value="">Sans pièce</option>
                  {pieces.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
                </select>
                <button type="button" onClick={() => { setPiecesOuvert(pieces.length === 0); if (pieces.length > 0) { setDuplication({ ouvrageId: o.id, tacheId: t.id }); setEditingTache(null); } }}
                  style={{ ...modalInp(T), width: "auto", cursor: "pointer", fontWeight: 700, whiteSpace: "nowrap" }}
                  title="Une tâche par pièce, heures estimées réparties (total conservé)">
                  {pieces.length === 0 ? "Créer des pièces…" : "Dupliquer par pièce…"}
                </button>
              </div>
            </ModalField>
            {/* Rattachement : permet de reclasser une tâche vers le bon ouvrage
                (ex. tâches atterries dans « Divers / hors devis »). La tâche
                garde son id, ses pointages la suivent. */}
            <ModalField label="Ouvrage">
              <select value={o.id}
                onChange={e => {
                  const toId = e.target.value;
                  if (moveTacheToOuvrage(o.id, t.id, toId)) setEditingTache({ ouvrageId: toId, tacheId: t.id });
                }}
                style={{ ...modalInp(T), cursor: "pointer" }}>
                {ouvrages.map(ov => {
                  const lotLabel = ov.lot_id ? lots.find(l => l.id === ov.lot_id)?.label : null;
                  return (
                    <option key={ov.id} value={ov.id}>
                      {(libelleOuvrage(ov) || "(sans libellé)") + (lotLabel ? ` — ${lotLabel}` : "")}
                    </option>
                  );
                })}
              </select>
            </ModalField>
            {/* Nature et « Hors devis » (étape 3b) : choisir une nature préremplit
                la case selon sa règle (demande du client, imprévu → hors devis) ;
                la case reste modifiable. Une tâche hors devis ne consomme pas
                les heures prévues de l'ouvrage : ses heures comptent dans le
                coût, jamais dans les comparaisons au vendu ni l'avancement. */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "end" }}>
              <ModalField label="Nature de la tâche">
                <select value={t.nature || ""}
                  onChange={e => {
                    const code = e.target.value || null;
                    const defaut = horsDevisParDefaut(code);
                    updateTache(o.id, t.id, { nature: code, ...(defaut === null ? {} : { hors_devis: defaut }) });
                  }}
                  style={{ ...modalInp(T), cursor: "pointer" }}>
                  <option value="">Non renseignée</option>
                  {NATURES_TACHE.map(n => <option key={n.code} value={n.code}>{n.label} — {n.description}</option>)}
                </select>
              </ModalField>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: FONT.sm.size, color: T.text, cursor: "pointer", paddingBottom: 10 }}>
                <input type="checkbox" checked={tacheHorsDevis(t)}
                  onChange={e => updateTache(o.id, t.id, { hors_devis: e.target.checked })}
                  style={{ width: 16, height: 16, accentColor: "#2563eb" }}/>
                <span><strong>Hors devis</strong> : ne consomme pas les heures prévues de l'ouvrage</span>
              </label>
            </div>
            {/* Suivi en quantité (étape 4) : automatique selon l'unité et la
                quantité de l'ouvrage ; « Suivi en % » le force en pourcentage ;
                « Quantité de la tâche » remplace celle de l'ouvrage pour cette
                tâche. Une fois la première quantité validée (tâche « allumée »),
                l'avancement est calculé : cumul / quantité prévue. */}
            {(() => {
              const sq = suiviQte(t, o);
              return (
                <>
                  {/* 30/11/2026 : plus de suivi en surface (« Quantité de la
                      tâche » et « Suivi en % » retirés) : tout se suit en %. */}
                  {sq.mode === MODE_QUANTITE && (
                    <div style={{ background: T.fieldBg || T.card, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "10px 12px" }}>
                      <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: T.textMuted, marginBottom: 6 }}>
                        Suivi en quantité
                      </div>
                      {sq.allumee ? (
                        <>
                          <div style={{ fontSize: FONT.sm.size, color: T.text }}>
                            Posé : <strong>{libelleQuantite(sq.cumul, sq.quantite, sq.unite)}</strong> → <strong>{sq.avancement} %</strong>
                            {sq.ecart ? <span style={{ color: T.textSub }}> · {sq.ecart}</span> : null}
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "end", marginTop: 8 }}>
                            <ModalField label={`Correction hors comptes rendus (${sq.unite})`}>
                              <InputNombre valeur={t.quantite_reprise ?? 0}
                                onValeur={n => updateTacheQte(o, t, { quantite_reprise: quantiteReprise(n) })}
                                title="Positif : déjà posé avant les comptes rendus. Négatif : quantité trop déclarée dans les comptes rendus, à retirer."
                                style={modalInp(T)}/>
                            </ModalField>
                            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: FONT.sm.size, color: T.text, cursor: "pointer", paddingBottom: 10 }}>
                              <input type="checkbox" checked={!!t.quantite_terminee}
                                onChange={e => updateTacheQte(o, t, { quantite_terminee: e.target.checked ? true : null })}
                                style={{ width: 16, height: 16, accentColor: "#166534" }}/>
                              <span><strong>Tâche terminée</strong> (100 %)</span>
                            </label>
                          </div>
                          <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 4 }}>
                            Dont {fmtQuantite(sq.validee)} {sq.unite} validés dans les comptes rendus.
                            {sq.depart < 0 ? <> Correction : {fmtQuantite(sq.depart)} {sq.unite} retirés.</> : null}
                            {" "}Si l'avancement réel est différent, corrigez-le dans « Avancement (%) » ci-dessous
                            (ou saisissez une correction négative ici) : les comptes rendus suivants continueront de s'ajouter.
                          </div>
                        </>
                      ) : (
                        <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub }}>
                          Prévu : {fmtQuantite(sq.quantite)} {sq.unite}. Aucune quantité validée encore : l'avancement se saisit en %.
                          À la première quantité validée, le point de départ sera fixé à {fmtQuantite(sq.depart)} {sq.unite} (avancement actuel × quantité).
                        </div>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              {(() => {
                // Tâche d'origine devis : ses heures prévues sont une part des
                // heures de l'ouvrage (son %) — elles ne se saisissent pas ici.
                const base = baseHeuresOuvrage(o);
                const parPart = base.active && tacheDansRepartition(t) && (parseFloat(t.ratio) || 0) > 0;
                if (!parPart) {
                  return (
                    <ModalField label="Heures estimées">
                      <InputNombre min="0" valeur={t.heures_estimees ?? ""}
                        onValeur={n => updateTache(o.id, t.id, { heures_estimees: n })}
                        placeholder="0" style={modalInp(T)}/>
                    </ModalField>
                  );
                }
                const h = heuresPrevuesTache(t, o, base);
                return (
                  <ModalField label="Heures prévues">
                    <div title="Part des heures prévues de l'ouvrage, selon le % de la tâche (les % sont ramenés à 100 %)"
                      style={{ ...modalInp(T), opacity: 0.8, cursor: "default" }}>
                      {fmtH(h)} h · {String(Math.round((parseFloat(t.ratio) || 0) * 100) / 100).replace(".", ",")} %
                    </div>
                    <button type="button" onClick={() => setRepartitionOuvrageId(o.id)}
                      style={{ marginTop: 4, background: "transparent", border: "none", padding: 0, color: acc.accent, fontSize: FONT.xs.size, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                      Modifier la répartition en %
                    </button>
                  </ModalField>
                );
              })()}
              <ModalField label="Heures réelles">
                <InputNombre min="0" valeur={tacheHeuresReelles(t) || ""}
                  readOnly={tachePointages(t).length > 0}
                  title={tachePointages(t).length > 0 ? "Heures issues du registre de pointage (validation de fin de journée) — non modifiable ici" : undefined}
                  onValeur={n => { if (tachePointages(t).length > 0) return; updateTache(o.id, t.id, { heures_reelles: n }); }}
                  placeholder="0"
                  style={{ ...modalInp(T), opacity: tachePointages(t).length > 0 ? 0.65 : 1, cursor: tachePointages(t).length > 0 ? "not-allowed" : "text" }}/>
                {tachePointages(t).length > 0 && (
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 4, fontStyle: "italic" }}>
                    Depuis le registre de pointage ({tachePointages(t).length} pointage{tachePointages(t).length > 1 ? "s" : ""})
                  </div>
                )}
              </ModalField>
              <ModalField label="Avancement (%)">
                {suiviQte(t, o).mode === MODE_QUANTITE && suiviQte(t, o).allumee ? (
                <>
                  <InputNombre min="0" max="100" valeur={suiviQte(t, o).avancement}
                    entier onValeur={n => corrigerAvancementQte(o, t, n)} vide={0}
                    title="Calculé depuis les quantités posées. Saisir un autre % corrige l'avancement : la différence est enregistrée comme correction hors comptes rendus."
                    style={modalInp(T)}/>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 4, minWidth: 0 }}>
                    <span style={{ fontSize: FONT.xs.size, color: T.textMuted, whiteSpace: "nowrap" }}>réalisé le</span>
                    {champDateAvancement(t, { minWidth: 0, flex: 1 })}
                  </div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 4, fontStyle: "italic" }}>
                    {suiviQte(t, o).depart < 0 ? "Corrigé à la main (comptes rendus surestimés)" : "Calculé depuis les comptes rendus — modifiable"}
                  </div>
                </>
                ) : (
                <>
                  <InputNombre min="0" max="100" valeur={t.avancement ?? ""}
                    entier onValeur={n => majAvancementTache(o.id, t, n)} vide={0}
                    placeholder="0" style={modalInp(T)}/>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 4, minWidth: 0 }}>
                    <span style={{ fontSize: FONT.xs.size, color: T.textMuted, whiteSpace: "nowrap" }}>réalisé le</span>
                    {champDateAvancement(t, { minWidth: 0, flex: 1 })}
                  </div>
                </>
                )}
              </ModalField>
            </div>
            {/* Ventilation du coût MO réel depuis le registre de pointage :
                qui a réellement travaillé, combien d'heures et à quel taux. */}
            {tachePointages(t).length > 0 && (() => {
              const detail = tachePointagesParOuvrier(t);
              const total = detail.reduce((s, d) => s + d.cout, 0);
              return (
                <div style={{
                  background: T.fieldBg || T.card, border: `1px solid ${T.border}`,
                  borderRadius: RADIUS.md, padding: "10px 12px",
                }}>
                  <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: T.textMuted, marginBottom: 8 }}>
                    Réalisé par (registre de pointage)
                  </div>
                  {detail.map(d => (
                    <div key={d.ouvrier} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: FONT.xs.size + 1, color: T.text, marginBottom: 4 }}>
                      <span style={{ flex: 1, fontWeight: 700 }}>{d.ouvrier}</span>
                      <span style={{ color: T.textSub }}>{fmtH(d.heures)}h × {d.taux.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €</span>
                      <span style={{ fontWeight: 800, minWidth: 64, textAlign: "right" }}>{fmtEur(d.cout)}</span>
                    </div>
                  ))}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, paddingTop: 6, borderTop: `1px dashed ${T.border}`, fontSize: FONT.sm.size }}>
                    <span style={{ flex: 1, fontWeight: 800, color: T.textSub }}>Coût MO total</span>
                    <span style={{ fontWeight: 800, color: acc.accent }}>{fmtEur(total)}</span>
                  </div>
                </div>
              );
            })()}
            <ModalField label={`Ouvriers assignés${(t.ouvriers||[]).length > 0 ? ` (${t.ouvriers.length})` : ""}`}>
              {ouvriers.length === 0 ? (
                <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, fontStyle: "italic" }}>
                  Aucun ouvrier configuré — ajoute-en dans Réglages → Ouvriers.
                </div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {ouvriers.map(nom => {
                    const selected = (t.ouvriers || []).includes(nom);
                    return (
                      <button key={nom}
                        onClick={() => toggleOuvrier(o.id, t.id, nom)}
                        style={{
                          padding: "5px 12px", borderRadius: RADIUS.pill,
                          border: `1px solid ${selected ? acc.accent : T.border}`,
                          background: selected ? acc.bg10 : "transparent",
                          color: selected ? acc.accent : T.textSub,
                          fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700,
                          cursor: "pointer", transition: "all .12s",
                        }}>
                        {nom}
                      </button>
                    );
                  })}
                </div>
              )}
            </ModalField>

            {/* ── Prédécesseurs (ordre logique — vue Rang, Point 4a) ── */}
            <ModalField label="Prédécesseurs (ordre logique — vue Rang)">
              <PredsEditor key={t.id}
                ouvrages={ouvrages} groupes={chronoGroupes} tacheId={t.id}
                T={T} acc={acc} appliquerPredecesseurs={appliquerPredecesseurs}/>
            </ModalField>

            {/* ── Section Planification ── */}
            <div style={{
              marginTop: 6, paddingTop: 14,
              borderTop: `1px dashed ${T.border}`,
            }}>
              <div style={{
                fontSize: 10, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase",
                color: T.textMuted, marginBottom: 10,
              }}>
                Envoyer dans le planning semaine
              </div>
              {t.date_prevue && (
                <div style={{
                  fontSize: FONT.xs.size + 1, color: T.textSub, marginBottom: 10,
                  display: "flex", alignItems: "center", gap: 8,
                }}>
                  <Icon as={Check} size={11} color="#22c55e"/>
                  <span>Déjà planifié le <strong style={{ color: T.text }}>{new Date(t.date_prevue).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</strong></span>
                  <button onClick={() => updateTache(o.id, t.id, { date_prevue: "" })}
                    style={{
                      marginLeft: "auto", background: "transparent", border: `1px solid ${T.border}`,
                      color: T.textMuted, borderRadius: RADIUS.sm, padding: "2px 8px",
                      fontFamily: "inherit", fontSize: FONT.xs.size, cursor: "pointer",
                    }}>
                    Effacer la date
                  </button>
                </div>
              )}
              <div className="p2-planif-grille" style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 0.8fr auto", gap: 8, alignItems: "flex-end" }}>
                <ModalField label="Semaine">
                  <select value={planifSemaine} onChange={e => setPlanifSemaine(e.target.value)}
                    style={{ ...modalInp(T), cursor: "pointer" }}>
                    {semainesFutures.map(w => <option key={w} value={w}>{w}</option>)}
                  </select>
                </ModalField>
                <ModalField label="Jour">
                  <select value={planifJour} onChange={e => setPlanifJour(e.target.value)}
                    style={{ ...modalInp(T), cursor: "pointer" }}>
                    {JOURS_SEM.map(j => <option key={j} value={j}>{j}</option>)}
                  </select>
                </ModalField>
                <ModalField label="Durée (h)">
                  <input type="number" step="0.25" min="0" value={planifDuree}
                    onChange={e => setPlanifDuree(e.target.value)}
                    placeholder="0" style={modalInp(T)}/>
                </ModalField>
                <button onClick={() => envoyerDansPlanning(o.id, t)}
                  disabled={planifSaving}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "9px 16px", borderRadius: RADIUS.md, border: "none",
                    background: planifSaving ? T.border : acc.accent,
                    color: planifSaving ? T.textMuted : "#000",
                    fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                    cursor: planifSaving ? "default" : "pointer",
                    whiteSpace: "nowrap",
                  }}>
                  <Icon as={Check} size={13}/>
                  {planifSaving ? "Envoi…" : "Envoyer"}
                </button>
              </div>
              {planifMsg && (
                <div style={{
                  marginTop: 8, padding: "6px 10px", borderRadius: RADIUS.sm,
                  fontSize: FONT.xs.size + 1, fontWeight: 700,
                  background: planifMsg.ok ? "rgba(34,197,94,0.10)" : "rgba(225,90,90,0.10)",
                  border: `1px solid ${planifMsg.ok ? "rgba(34,197,94,0.30)" : "rgba(225,90,90,0.30)"}`,
                  color: planifMsg.ok ? "#22c55e" : "#e15a5a",
                }}>
                  {planifMsg.txt}
                </div>
              )}
            </div>
          </ItemEditModal>
        );
      })()}
    </div>
  );
}

// ─── VUE CHRONOLOGIQUE ────────────────────────────────────────────────────────
// Reprend TOUTES les tâches créées (tous ouvrages) et permet de :
//  • créer des groupes de tâches libres (nom + couleur),
//  • ranger/ordonner tâches ET jalons par glisser-déposer (dans/entre groupes),
//  • intercaler des jalons (repères datés : livraison, réception…),
//  • dater chaque tâche (écrit date_prevue, partagé avec le Gantt),
//  • ouvrir tous les comptes rendus liés à une tâche.
// Persistance : groupes → meta.chrono_groupes ; jalons → meta.chrono_jalons ;
// affectation + ordre des tâches → sur la tâche (chrono_groupe_id /
// chrono_ordre) via applyChrono ; date → updateTache.
const CHRONO_PALETTE = ["#5b8af5", "#22c55e", "#f5a623", "#e15a5a", "#a855f7", "#14b8a6", "#ec4899", "#f97316"];

// ─── ÉDITEUR DE PRÉDÉCESSEURS (Point 4a) ─────────────────────────────────────
// Partagé entre la modale de tâche et la vue Rang. Application IMMÉDIATE à
// chaque geste via appliquerPredecesseurs (garde anti-cycle + un seul
// patchTaches) — comme les autres champs de la modale. Le défaut n'est jamais
// écrit : « Revenir au défaut » remet le champ à null.
function PredsEditor({ ouvrages, groupes, tacheId, T, acc, appliquerPredecesseurs }) {
  const [search, setSearch] = useState("");
  const id = String(tacheId);
  const tache = useMemo(() => {
    for (const o of ouvrages || []) { const t = (o.taches || []).find(x => String(x.id) === id); if (t) return t; }
    return null;
  }, [ouvrages, id]);
  const effectifs = useMemo(() => predecesseursEffectifs(ouvrages, groupes), [ouvrages, groupes]);
  const { groupesTries, parGroupe, horsGroupe } = useMemo(
    () => organiserTaches(ouvrages, groupes), [ouvrages, groupes]);

  if (!tache) return null;
  const explicite = Array.isArray(tache.predecesseurs);
  const courants = new Set((effectifs.get(id)?.ids || []).map(String));

  const basculer = (predId) => {
    const next = new Set(courants);
    if (next.has(predId)) next.delete(predId); else next.add(predId);
    appliquerPredecesseurs({ [id]: [...next] });
  };

  const norm = (s) => (s || "").toString().toLowerCase();
  const filtre = norm(search);
  const sections = [
    ...groupesTries.map(g => ({ g, taches: (parGroupe.get(g.id) || []) })),
    { g: { id: "__hors__", nom: "À classer", couleur: "#888" }, taches: horsGroupe },
  ].map(s => ({
    ...s,
    taches: s.taches.filter(t => String(t.id) !== id && (!filtre || textesTache(t).some(x => norm(x).includes(filtre)))),
  })).filter(s => s.taches.length > 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{
          padding: "1px 8px", borderRadius: 999, fontWeight: 800, fontSize: FONT.xs.size - 1,
          background: explicite ? acc.bg10 : "transparent",
          color: explicite ? acc.accent : T.textMuted,
          border: `1px solid ${explicite ? acc.border : T.border}`,
        }}>{explicite ? "saisi" : "auto (chaînage par défaut)"}</span>
        <button onClick={() => appliquerPredecesseurs({ [id]: [] })}
          title="Aucun prédécesseur : la tâche peut se faire dès le départ"
          style={{ padding: "3px 10px", borderRadius: 999, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 700, cursor: "pointer" }}>
          Parallèle libre
        </button>
        {explicite && (
          <button onClick={() => appliquerPredecesseurs({ [id]: null })}
            title="Efface la saisie : le chaînage par défaut (déduit de la Chrono) reprend la main"
            style={{ padding: "3px 10px", borderRadius: 999, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 700, cursor: "pointer" }}>
            Revenir au défaut
          </button>
        )}
      </div>
      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher une tâche…"
        style={{
          width: "100%", padding: "6px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
          background: T.fieldBg || T.card, color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1, outline: "none",
        }}/>
      <div style={{ maxHeight: 180, overflow: "auto", border: `1px solid ${T.border}`, borderRadius: RADIUS.sm, padding: "6px 8px" }}>
        {sections.length === 0 && (
          <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, fontStyle: "italic" }}>Aucune tâche ne correspond.</div>
        )}
        {sections.map(({ g, taches }) => (
          <div key={g.id} style={{ marginBottom: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size - 1, fontWeight: 800, letterSpacing: .4, textTransform: "uppercase", color: T.textMuted, margin: "3px 0" }}>
              <span style={{ width: 7, height: 7, borderRadius: 2, background: g.couleur || "#888", display: "inline-block" }}/>
              {g.nom}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {taches.map(t => {
                const sel = courants.has(String(t.id));
                return (
                  <button key={t.id} onClick={() => basculer(String(t.id))}
                    style={{
                      padding: "2px 9px", borderRadius: 999, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      border: `1px solid ${sel ? acc.accent : T.border}`,
                      background: sel ? acc.bg10 : "transparent",
                      color: sel ? acc.accent : T.textSub,
                      fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: sel ? 800 : 600, cursor: "pointer",
                    }}>
                    {nomTache(t) || "(sans nom)"}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>
        Cocher/décocher enregistre aussitôt. Une saisie qui créerait une boucle est refusée.
      </div>
    </div>
  );
}

// ─── VUE RANG (Point 4a) — l'ordre logique déduit des prédécesseurs ──────────
// Une bande par rang : les tâches d'une même bande peuvent se faire EN MÊME
// TEMPS. Le chaînage vient du calcul pur de rang.js (défaut déduit de la
// Chrono, exceptions via tache.predecesseurs). Le clic sur une carte ouvre la
// modale de la tâche (qui contient l'éditeur de prédécesseurs) ; la case de
// sélection permet les actions groupées : parallèles libres, retour au
// défaut, même prédécesseur, chaîner la sélection — chacune en UN SEUL
// patchTaches gardé anti-cycle (appliquerPredecesseurs).
function RangView({ ouvrages, groupes, acc, T, onClickTache, appliquerPredecesseurs, applyChrono }) {
  const calc = useMemo(() => calculerRangs(ouvrages, groupes), [ouvrages, groupes]);
  const effectifs = useMemo(() => predecesseursEffectifs(ouvrages, groupes), [ouvrages, groupes]);
  const [selection, setSelection] = useState(() => new Set());
  const [picker, setPicker] = useState(false);       // choix du prédécesseur commun
  const [pickerSearch, setPickerSearch] = useState("");
  const [apercu, setApercu] = useState(false);       // aperçu du réordonnancement
  // Réordonnancement proposé (Prompt 5) : jamais appliqué sans confirmation.
  const proposition = useMemo(() => reordonnancementPropose(ouvrages, groupes), [ouvrages, groupes]);
  const nbDeplacements = proposition.changements.reduce((s, c) => s + c.deplacements.length, 0);
  const confirmerReordonnancement = () => {
    applyChrono(proposition.assignments);
    setApercu(false);
  };
  const index = useMemo(() => {
    const m = new Map();
    (ouvrages || []).forEach(o => (o.taches || []).forEach(t => { if (t?.id != null) m.set(String(t.id), { tache: t, ouvrageId: o.id }); }));
    return m;
  }, [ouvrages]);
  const gById = useMemo(() => new Map((groupes || []).map(g => [g.id, g])), [groupes]);

  const basculerSelection = (id) => setSelection(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const patchSelection = (valeur) => {
    if (selection.size === 0) return;
    appliquerPredecesseurs(Object.fromEntries([...selection].map(id => [id, valeur])));
  };
  // Chaîner la sélection dans l'ordre manuel : la 2e suit la 1re, etc.
  // La première garde ses prédécesseurs actuels (on ne chaîne QUE la suite).
  const chainerSelection = () => {
    if (selection.size < 2) return;
    const pos = positionsManuelles(ouvrages, groupes);
    const ordonnes = [...selection].sort((a, b) => (pos.get(a) ?? Infinity) - (pos.get(b) ?? Infinity));
    const patch = {};
    for (let i = 1; i < ordonnes.length; i++) patch[ordonnes[i]] = [ordonnes[i - 1]];
    appliquerPredecesseurs(patch);
  };
  const memePredecesseur = (predId) => {
    setPicker(false); setPickerSearch("");
    appliquerPredecesseurs(Object.fromEntries([...selection].map(id => [id, [String(predId)]])));
  };

  const { parRang, sources, incoherences } = calc;
  const { cycles, bloquees, ordresContradictoires, introuvables } = incoherences;
  const nbInco = cycles.length + bloquees.length + ordresContradictoires.length + introuvables.length;
  const horsChaine = [...sources.entries()].filter(([, s]) => s === "hors_chaine").map(([id]) => id);

  const nomDe = (id) => index.get(String(id))?.tache?.nom || "(tâche supprimée)";
  const clic = (id) => { const e = index.get(String(id)); if (e) onClickTache(e.ouvrageId, e.tache.id); };

  // Puce cliquable vers une tâche (bandeau d'incohérences).
  const puce = (id) => (
    <button key={id} onClick={() => clic(id)} title="Ouvrir la tâche"
      style={{
        display: "inline-flex", alignItems: "center", padding: "1px 8px", borderRadius: 999,
        border: `1px solid ${T.border}`, background: T.surface, color: T.text,
        fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 700, cursor: "pointer",
      }}>{nomDe(id)}</button>
  );

  // Carte d'une tâche dans sa bande de rang.
  const carte = (id) => {
    const e = index.get(String(id));
    if (!e) return null;
    const t = e.tache;
    const g = gById.get(t.chrono_groupe_id);
    const src = sources.get(String(id));
    const preds = effectifs.get(String(id))?.ids || [];
    const h = parseFloat(t.heures_vendues) || parseFloat(t.heures_estimees) || 0;
    return (
      <div key={id} onClick={() => clic(id)}
        title={preds.length ? `Après : ${preds.map(nomDe).join(", ")}` : "Aucun prédécesseur"}
        style={{
          borderLeft: `4px solid ${g?.couleur || "#888"}`, border: `1px solid ${T.border}`,
          borderLeftWidth: 4, borderLeftColor: g?.couleur || "#888",
          borderRadius: RADIUS.sm, background: T.surface, padding: "7px 10px",
          minWidth: 180, maxWidth: 280, cursor: "pointer",
        }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          <input type="checkbox" checked={selection.has(String(id))}
            onClick={e => e.stopPropagation()}
            onChange={() => basculerSelection(String(id))}
            title="Sélectionner pour une action groupée"
            style={{ margin: 0, cursor: "pointer", flexShrink: 0 }}/>
          <div style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
            {nomTache(t) || "(sans nom)"}
          </div>
        </div>
        <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {g?.nom || "à classer"}{h ? ` · ${fmtH(h)}` : ""}
        </div>
        <div style={{ fontSize: FONT.xs.size, marginTop: 4, display: "flex", alignItems: "baseline", gap: 5, minWidth: 0 }}>
          <span style={{
            flexShrink: 0, padding: "0 6px", borderRadius: 999, fontWeight: 800, fontSize: FONT.xs.size - 1,
            background: src === "explicite" ? acc.bg10 : "transparent",
            color: src === "explicite" ? acc.accent : T.textMuted,
            border: `1px solid ${src === "explicite" ? acc.border : T.border}`,
          }} title={src === "explicite" ? "Prédécesseurs saisis sur la tâche" : "Chaînage par défaut, déduit de l'ordre de la Chronologique"}>
            {src === "explicite" ? "saisi" : "auto"}
          </span>
          <span style={{ color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {preds.length === 0 ? "aucun prédécesseur" : `← ${preds.map(nomDe).join(", ")}`}
          </span>
        </div>
      </div>
    );
  };

  if (parRang.length === 0 && horsChaine.length === 0) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 30 }}>
        <div style={{ textAlign: "center", color: T.textSub, fontSize: FONT.sm.size, lineHeight: 1.7 }}>
          <Icon as={Network} size={30} style={{ color: T.textMuted }} /><br />
          Aucune tâche à ranger.<br />
          Organise d'abord la vue <strong>Chronologique</strong> (groupes + ordre) : le chaînage par défaut s'en déduit tout seul.
        </div>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, overflow: "auto", padding: "14px 18px", minHeight: 0 }}>
      {/* Message d'intention + légende des badges */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12, fontSize: FONT.xs.size + 1, color: T.textSub }}>
        <span><strong style={{ color: T.text }}>Les tâches d'un même rang peuvent se faire en même temps.</strong></span>
        <span><span style={{ padding: "0 6px", borderRadius: 999, border: `1px solid ${T.border}`, color: T.textMuted, fontWeight: 800, fontSize: FONT.xs.size - 1 }}>auto</span> = déduit de l'ordre de la Chrono</span>
        <span><span style={{ padding: "0 6px", borderRadius: 999, border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent, fontWeight: 800, fontSize: FONT.xs.size - 1 }}>saisi</span> = prédécesseurs renseignés</span>
        {proposition.changements.length > 0 && (
          <button onClick={() => setApercu(true)}
            title="L'ordre manuel de la Chrono contredit les rangs : voir ce qui bougerait, puis confirmer (ou non)"
            style={{
              marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6,
              padding: "6px 14px", borderRadius: RADIUS.md,
              border: "1px solid #d4a017", background: "rgba(212,160,23,0.1)", color: "#b8860b",
              fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 800, cursor: "pointer",
            }}>
            <Icon as={ListOrdered} size={13}/>
            Réordonner selon les rangs ({nbDeplacements} tâche{nbDeplacements > 1 ? "s" : ""})
          </button>
        )}
      </div>

      {/* Aperçu du réordonnancement : rien ne bouge sans confirmation */}
      {apercu && (
        <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={() => setApercu(false)} style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.72)", zIndex: 1000,
          display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(3px)",
        }}>
          <div className="fenetre-mobile p2-fenetre p2-fenetre-padde" onClick={e => e.stopPropagation()} style={{
            background: T.modal || T.surface, borderRadius: RADIUS.xl, padding: 22,
            width: "100%", maxWidth: 620, maxHeight: "82vh", overflow: "auto",
            border: `1px solid ${T.border}`, boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
          }}>
            <div className="p2-fenetre-entete" style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text, marginBottom: 6 }}>
              Réordonner selon les rangs
            </div>
            <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, lineHeight: 1.6, marginBottom: 14 }}>
              Aperçu : {nbDeplacements} tâche{nbDeplacements > 1 ? "s" : ""} changerai{nbDeplacements > 1 ? "en" : ""}t de place, <strong>à l'intérieur de leur groupe</strong> uniquement.
              Aucune date ne bouge, aucune tâche ne change de groupe, l'ordre des groupes est inchangé.
            </div>
            {proposition.changements.map(ch => {
              const bouge = new Set(ch.deplacements.map(d => d.tacheId));
              return (
                <div key={ch.groupe.id} style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .4, textTransform: "uppercase", color: T.textSub, marginBottom: 6 }}>
                    <span style={{ width: 9, height: 9, borderRadius: 2, background: ch.groupe.couleur || "#888", display: "inline-block" }}/>
                    {ch.groupe.nom}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {ch.apres.map((id, i) => {
                      const aBouge = bouge.has(id);
                      const avantIdx = ch.avant.indexOf(id);
                      return (
                        <div key={id} style={{
                          display: "flex", alignItems: "center", gap: 8, padding: "4px 10px",
                          borderRadius: RADIUS.sm, fontSize: FONT.xs.size + 1,
                          background: aBouge ? acc.bg10 : "transparent",
                          border: `1px solid ${aBouge ? acc.border : "transparent"}`,
                          color: T.text,
                        }}>
                          <span style={{ width: 20, textAlign: "right", fontWeight: 800, color: aBouge ? acc.accent : T.textMuted }}>{i + 1}.</span>
                          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: aBouge ? 700 : 500 }}>{nomDe(id)}</span>
                          {aBouge && (
                            <span style={{ fontSize: FONT.xs.size, color: T.textMuted, whiteSpace: "nowrap" }}>était n° {avantIdx + 1}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {proposition.nonReordonnables.length > 0 && (
              <div style={{ fontSize: FONT.xs.size + 1, color: "#b8860b", marginBottom: 12 }}>
                ⚠ Non réordonné{proposition.nonReordonnables.length > 1 ? "s" : ""} : {proposition.nonReordonnables.map(g => g.nom).join(", ")} — résous d'abord le cycle signalé dans les incohérences.
              </div>
            )}
            <div className="p2-fenetre-actions" style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 6 }}>
              <button onClick={() => setApercu(false)} style={{
                background: "transparent", border: `1px solid ${T.border}`,
                borderRadius: RADIUS.md, padding: "9px 18px", color: T.textSub,
                fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer",
              }}>Annuler</button>
              <button onClick={confirmerReordonnancement} style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                background: acc.accent, color: acc.onAccent || "#000", border: "none",
                borderRadius: RADIUS.md, padding: "9px 18px",
                fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
              }}>
                <Icon as={Check} size={13}/>
                Confirmer le réordonnancement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barre d'actions groupées (dès qu'une tâche est cochée) */}
      {selection.size > 0 && (
        <div style={{
          display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap",
          border: `1px solid ${acc.border}`, background: acc.bg10,
          borderRadius: RADIUS.md, padding: "8px 12px", marginBottom: 12,
        }}>
          <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 800, color: acc.accent }}>
            {selection.size} tâche{selection.size > 1 ? "s" : ""} sélectionnée{selection.size > 1 ? "s" : ""}
          </span>
          {[
            ["Parallèles libres", () => patchSelection([]), "Aucun prédécesseur pour la sélection : ces tâches peuvent démarrer librement", true],
            ["Même prédécesseur…", () => setPicker(p => !p), "Donner LE MÊME prédécesseur à toute la sélection (= parallèles entre elles)", true],
            ["Chaîner dans l'ordre", chainerSelection, "La 2e suit la 1re, la 3e suit la 2e… (ordre de la Chrono)", selection.size >= 2],
            ["Revenir au défaut", () => patchSelection(null), "Efface les saisies : le chaînage par défaut reprend la main", true],
          ].map(([label, fn, title, enabled]) => (
            <button key={label} onClick={enabled ? fn : undefined} disabled={!enabled} title={title}
              style={{
                padding: "4px 12px", borderRadius: 999, border: `1px solid ${T.border}`,
                background: T.surface, color: enabled ? T.text : T.textMuted,
                fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700,
                cursor: enabled ? "pointer" : "not-allowed", opacity: enabled ? 1 : .55,
              }}>{label}</button>
          ))}
          <button onClick={() => { setSelection(new Set()); setPicker(false); }}
            title="Tout désélectionner"
            style={{ marginLeft: "auto", padding: "4px 10px", borderRadius: 999, border: "none", background: "transparent", color: T.textSub, fontFamily: "inherit", fontSize: FONT.xs.size + 1, cursor: "pointer" }}>
            <Icon as={X} size={12}/>
          </button>
          {/* Choix du prédécesseur commun */}
          {picker && (
            <div style={{ flexBasis: "100%", marginTop: 6 }}>
              <input autoFocus value={pickerSearch} onChange={e => setPickerSearch(e.target.value)}
                placeholder="Choisir le prédécesseur commun — rechercher une tâche…"
                style={{
                  width: "100%", padding: "6px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
                  background: T.surface, color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1, outline: "none", marginBottom: 6,
                }}/>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxHeight: 120, overflow: "auto" }}>
                {[...index.entries()]
                  .filter(([tid]) => !selection.has(tid))
                  .filter(([, e]) => tacheCorrespond(e.tache, pickerSearch))
                  .map(([tid, e]) => {
                    const g = gById.get(e.tache.chrono_groupe_id);
                    return (
                      <button key={tid} onClick={() => memePredecesseur(tid)}
                        style={{
                          display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 9px", borderRadius: 999,
                          maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                          border: `1px solid ${T.border}`, background: T.surface, color: T.textSub,
                          fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 600, cursor: "pointer",
                        }}>
                        <span style={{ width: 7, height: 7, borderRadius: 2, background: g?.couleur || "#888", flexShrink: 0 }}/>
                        {nomTache(e.tache) || "(sans nom)"}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bandeau d'incohérences */}
      {nbInco > 0 && (
        <div style={{
          border: "1px dashed #e15a5a", background: "rgba(225,90,90,0.06)",
          borderRadius: RADIUS.md, padding: "10px 14px", marginBottom: 14,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .5, textTransform: "uppercase", color: "#c04747", marginBottom: 8 }}>
            <Icon as={AlertTriangle} size={13} />
            {nbInco} incohérence{nbInco > 1 ? "s" : ""} détectée{nbInco > 1 ? "s" : ""}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: FONT.xs.size + 1, color: T.textSub }}>
            {cycles.map((c, i) => (
              <div key={`cy${i}`} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <strong style={{ color: "#c04747" }}>Cycle :</strong>
                {c.map((id, j) => <React.Fragment key={id}>{j > 0 && <span>→</span>}{puce(id)}</React.Fragment>)}
                <span>→ {nomDe(c[0])}</span>
              </div>
            ))}
            {ordresContradictoires.map((x, i) => (
              <div key={`oc${i}`} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <strong style={{ color: "#b8860b" }}>Ordre contradictoire :</strong>
                {puce(x.tacheId)} <span>est placée avant son prédécesseur</span> {puce(x.predId)}
              </div>
            ))}
            {bloquees.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <strong>Bloquées par un cycle :</strong>
                {bloquees.map(puce)}
              </div>
            )}
            {introuvables.map((x, i) => (
              <div key={`in${i}`} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <strong>Prédécesseur supprimé :</strong>
                {puce(x.tacheId)} <span>référence une tâche qui n'existe plus (ignorée)</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Les bandes de rangs */}
      {parRang.map((ids, i) => {
        const visibles = ids.filter(id => sources.get(id) !== "hors_chaine");
        if (visibles.length === 0) return null;
        return (
          <div key={i} style={{ display: "flex", gap: 12, marginBottom: 10, alignItems: "flex-start" }}>
            <div style={{
              flexShrink: 0, width: 64, textAlign: "center", padding: "7px 0",
              borderRadius: RADIUS.sm, background: acc.bg10, color: acc.accent,
              fontWeight: 800, fontSize: FONT.xs.size + 1,
            }}>
              Rang {i + 1}
              {visibles.length > 1 && (
                <div style={{ fontSize: FONT.xs.size - 1, fontWeight: 700, color: T.textSub, marginTop: 1 }}>
                  ×{visibles.length} en //
                </div>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, flex: 1, minWidth: 0 }}>
              {visibles.map(carte)}
            </div>
          </div>
        );
      })}

      {/* Tâches à classer : hors chaîne, jamais chaînées de force */}
      {horsChaine.length > 0 && (
        <div style={{
          marginTop: 14, padding: "10px 14px", borderRadius: RADIUS.md,
          border: `1px dashed ${T.border}`, background: "transparent",
        }}>
          <div style={{ fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .5, textTransform: "uppercase", color: T.textMuted, marginBottom: 8 }}>
            À classer ({horsChaine.length}) — hors chaînage tant qu'elles ne sont pas dans un groupe
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {horsChaine.map(carte)}
          </div>
        </div>
      )}
    </div>
  );
}

function ChronoView({ ouvrages, lots, groupes, jalons, acc, T, applyChrono, patchTaches, setGroupes, setJalons, setGroupesEtJalons, updateTache, onClickTache, rapportsPourTache, onShowRapports, onInitGroupesTypes, chronoVierge, nbGtManquants, onRattraperChrono, nbTachesARattraper = 0, nbTachesNonClassables = 0, propositionPourGroupe, onAffecterOuvriers, onMarquerExterne, controleCtx, controlesChantier = [], reservesChantier = [], onControleChange }) {
  const [drag, setDrag] = useState(null);        // { kind: 'tache'|'jalon', id, ouvrageId? }
  const [controleOuvert, setControleOuvert] = useState(null); // groupe dont le contrôle est ouvert
  const todayISO = new Date().toISOString().slice(0, 10);     // ancienneté des réserves (badge)
  const [overKey, setOverKey] = useState(null);  // clé de la zone/ligne survolée
  // Tout est REPLIÉ par défaut : on mémorise les groupes DÉPLIÉS (local à la
  // vue) — un nouveau groupe ou un autre chantier arrive donc toujours replié.
  const [deplies, setDeplies] = useState(() => new Set());      // ids de groupes dépliés
  const [unassignedCollapsed, setUnassignedCollapsed] = useState(true); // repli de « À classer »
  const [focusOpen, setFocusOpen] = useState(true);             // encart « Où en est-on ? »
  const [selected, setSelected] = useState(() => new Set());    // ids de tâches sélectionnées (multi)
  const [hideDone, setHideDone] = useState(false);              // masquer les tâches à 100 %
  const [onlyTodo, setOnlyTodo] = useState(false);              // n'afficher que « À classer »
  const [filterLot, setFilterLot] = useState("");               // filtrer par lot
  // Édition nom + couleur des groupes : brouillon local, persisté au blur pour
  // éviter un aller-retour DB (saveMeta) à chaque frappe.
  const [drafts, setDrafts] = useState({});      // { [id]: { nom?, couleur? } }
  const gVal = (g, key) => (drafts[g.id]?.[key] ?? g[key] ?? "");
  const setDraft = (id, key, v) => setDrafts(d => ({ ...d, [id]: { ...d[id], [key]: v } }));
  const commit = (g, key) => {
    const v = drafts[g.id]?.[key];
    if (v == null || v === g[key]) return;
    const nextGroupes = groupes.map(x => x.id === g.id ? { ...x, [key]: v } : x);
    // Renommage : le jalon de contrôle suit le nom de son groupe, dans la
    // MÊME écriture (deux saveMeta successifs se perdraient un patch).
    if (key === "nom") {
      const nextJalons = jalons.map(j =>
        ((j.groupe_id ?? null) === g.id && estJalonControle(j)) ? { ...j, nom: `Contrôle — ${v}` } : j);
      if (nextJalons.some((j, i) => j !== jalons[i])) {
        setGroupesEtJalons(nextGroupes, nextJalons);
        return;
      }
    }
    setGroupes(nextGroupes);
  };
  // Confirmation avant de semer un chantier qui a DÉJÀ des groupes
  // (ajouter les manquants vs tout remplacer).
  const [initConfirm, setInitConfirm] = useState(false);
  // Confirmation avant d'affecter une équipe à un groupe dont des tâches ont
  // déjà des ouvriers saisis (ajouter aux existants vs remplacer).
  // { groupeId, equipe, nbAvecOuvriers } ou null.
  const [affectConfirm, setAffectConfirm] = useState(null);
  // Nom des jalons : brouillon local, persisté au blur (même logique).
  const [jNameDraft, setJNameDraft] = useState({});
  const jNom = (j) => jNameDraft[j.id] ?? j.nom ?? "";
  const commitJNom = (j) => {
    const v = jNameDraft[j.id];
    if (v != null && v !== j.nom) setJalons(jalons.map(x => x.id === j.id ? { ...x, nom: v } : x));
  };

  // ── Auto-scroll pendant le glisser-déposer ──
  // Le drag & drop HTML5 ne fait pas défiler le conteneur : sans ça,
  // impossible d'atteindre un groupe situé plus bas. On fait défiler quand
  // le curseur entre dans la zone haute/basse du conteneur scrollable.
  const scrollRef = useRef(null);
  const scrollVel = useRef(0);
  const rafRef = useRef(0);
  const runAutoScroll = () => {
    const el = scrollRef.current;
    if (el && scrollVel.current !== 0) {
      el.scrollTop += scrollVel.current;
      rafRef.current = requestAnimationFrame(runAutoScroll);
    } else {
      rafRef.current = 0;
    }
  };
  const stopAutoScroll = () => {
    scrollVel.current = 0;
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = 0; }
  };
  const onRootDragOver = (e) => {
    const el = scrollRef.current;
    if (!el || !drag) return;
    const rect = el.getBoundingClientRect();
    const EDGE = 70;   // hauteur de la zone sensible (px)
    const MAX = 20;    // vitesse max (px/frame)
    const y = e.clientY;
    let v = 0;
    if (y < rect.top + EDGE) v = -Math.ceil(MAX * Math.min(1, (rect.top + EDGE - y) / EDGE));
    else if (y > rect.bottom - EDGE) v = Math.ceil(MAX * Math.min(1, (y - (rect.bottom - EDGE)) / EDGE));
    scrollVel.current = v;
    if (v !== 0 && !rafRef.current) rafRef.current = requestAnimationFrame(runAutoScroll);
  };
  // Arrête l'auto-scroll dès que le drag se termine (drop, dragend, annulation).
  useEffect(() => { if (!drag) stopAutoScroll(); }, [drag]);

  const isoDay = (s) => {
    if (!s) return "";
    const d = new Date(s);
    return isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  // Liste plate de toutes les tâches du chantier.
  const items = [];
  ouvrages.forEach(o => {
    const lot = lots.find(l => l.id === o.lot_id) || null;
    (o.taches || []).forEach(t => items.push({ ouvrageId: o.id, ouvrage: o, lot, tache: t }));
  });

  const groupesTries = [...groupes].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  const groupeIds = new Set(groupesTries.map(g => g.id));
  const itemsOfGroup = (gid) => items
    .filter(it => it.tache.chrono_groupe_id === gid)
    .sort((a, b) => {
      const oa = a.tache.chrono_ordre ?? 1e9, ob = b.tache.chrono_ordre ?? 1e9;
      if (oa !== ob) return oa - ob;
      return (nomTache(a.tache) || "").localeCompare(nomTache(b.tache) || "");
    });
  const unassigned = items
    .filter(it => !it.tache.chrono_groupe_id || !groupeIds.has(it.tache.chrono_groupe_id))
    .sort((a, b) => (nomTache(a.tache) || "").localeCompare(nomTache(b.tache) || ""));

  // Entrées ordonnées d'un groupe = tâches + jalons fusionnés par `ordre`.
  // À égalité d'ordre, la tâche passe avant le jalon (stable).
  const entriesOfGroup = (gid) => {
    const es = [];
    items.forEach(it => {
      if (it.tache.chrono_groupe_id === gid)
        es.push({ kind: "tache", id: it.tache.id, ordre: it.tache.chrono_ordre ?? 1e9, it });
    });
    jalons.forEach(j => {
      if ((j.groupe_id ?? null) === gid)
        es.push({ kind: "jalon", id: j.id, ordre: j.ordre ?? 1e9, jalon: j });
    });
    // Invariant Point 2 b : le jalon de CONTRÔLE reste TOUJOURS en fin de
    // groupe, quel que soit son ordre stocké. Cette règle de tri est le point
    // unique qui tient l'invariant face à tous les chemins qui posent une
    // entrée « en fin de groupe » (drag & drop, moveTacheToGroup, bulkAssign,
    // addJalon) — pas besoin de normaliser les ordres après coup.
    es.sort((a, b) => {
      const ca = a.kind === "jalon" && estJalonControle(a.jalon) ? 1 : 0;
      const cb = b.kind === "jalon" && estJalonControle(b.jalon) ? 1 : 0;
      if (ca !== cb) return ca - cb;
      return (a.ordre - b.ordre) || (a.kind === b.kind ? 0 : a.kind === "tache" ? -1 : 1);
    });
    return es;
  };

  // ── Groupes : CRUD ──
  const addGroupe = () => {
    const ordre = groupes.reduce((m, g) => Math.max(m, g.ordre ?? 0), 0) + 1;
    const couleur = CHRONO_PALETTE[groupes.length % CHRONO_PALETTE.length];
    const g = { id: rid(), nom: "Nouveau groupe", couleur, ordre };
    // Chaque groupe naît avec son jalon de contrôle, en UNE écriture.
    setGroupesEtJalons([...groupes, g], [...jalons, buildJalonControle(g, rid)]);
  };
  const deleteGroupe = (g) => {
    // Détache les tâches du groupe supprimé (retour à « À classer »)…
    const toDetach = itemsOfGroup(g.id);
    if (toDetach.length) {
      const assignments = {};
      toDetach.forEach(it => { assignments[it.tache.id] = { groupe_id: null, ordre: 0 }; });
      applyChrono(assignments);
    }
    // … et supprime ses jalons (repères ET contrôle : le contrôle suit son
    // groupe). UNE seule écriture groupes+jalons — l'ancien enchaînement
    // setJalons puis setGroupes se perdait un patch (race saveMeta).
    const nextJalons = jalons.filter(j => (j.groupe_id ?? null) !== g.id);
    const nextGroupes = groupes.filter(x => x.id !== g.id);
    if (nextJalons.length !== jalons.length) setGroupesEtJalons(nextGroupes, nextJalons);
    else setGroupes(nextGroupes);
  };

  // ── Jalons : CRUD ──
  // Le bouton « Jalon » crée toujours un REPÈRE manuel (type explicite ; les
  // jalons historiques sans type restent des repères — cf. chronoTemplate).
  const addJalon = (groupeId) => {
    const ordre = entriesOfGroup(groupeId).reduce((m, e) => Math.max(m, e.ordre ?? 0), -1) + 1;
    setJalons([...jalons, { id: rid(), nom: "Jalon", date: null, groupe_id: groupeId, ordre, type: JALON_TYPE_REPERE }]);
  };
  const setJalonDate = (j, date) => setJalons(jalons.map(x => x.id === j.id ? { ...x, date: date || null } : x));
  // Un jalon de contrôle est obligatoire : jamais supprimable à la main
  // (garde au niveau fonction, pas seulement au niveau bouton).
  const deleteJalon = (j) => {
    if (estJalonControle(j)) return;
    setJalons(jalons.filter(x => x.id !== j.id));
  };

  // ── Glisser-déposer ──
  // Dépose l'entrée traînée (tâche OU jalon) dans `groupeId` à la position
  // `index` (null → à la fin). Renumérote le groupe cible : les tâches via
  // applyChrono, les jalons via setJalons, dans le même espace d'ordre.
  const handleDrop = (groupeId, index) => {
    if (!drag) return;
    // Garde-fou : un jalon de CONTRÔLE ne se déplace jamais (ni dans son
    // groupe, ni vers un autre). Il n'est pas draggable côté rendu, mais on
    // protège aussi ici (le drop est le seul endroit qui réécrit groupe_id).
    if (drag.kind === "jalon") {
      const jDrag = jalons.find(x => x.id === drag.id);
      if (jDrag && estJalonControle(jDrag)) { setDrag(null); setOverKey(null); return; }
    }
    const entries = entriesOfGroup(groupeId).filter(e => !(e.kind === drag.kind && e.id === drag.id));
    const pos = index == null ? entries.length : Math.min(index, entries.length);
    entries.splice(pos, 0, { kind: drag.kind, id: drag.id });
    const tacheAssign = {};
    const jalonOrdre = {};
    entries.forEach((e, i) => {
      if (e.kind === "tache") tacheAssign[e.id] = { groupe_id: groupeId, ordre: i };
      else jalonOrdre[e.id] = i;
    });
    if (Object.keys(tacheAssign).length) applyChrono(tacheAssign);
    if (Object.keys(jalonOrdre).length) {
      setJalons(jalons.map(j => jalonOrdre[j.id] != null ? { ...j, groupe_id: groupeId, ordre: jalonOrdre[j.id] } : j));
    }
    setDrag(null); setOverKey(null);
  };
  const handleDropUnassigned = () => {
    if (!drag) return;
    // Les jalons appartiennent toujours à un groupe : on ignore leur dépôt ici.
    if (drag.kind === "tache") applyChrono({ [drag.id]: { groupe_id: null, ordre: 0 } });
    setDrag(null); setOverKey(null);
  };
  // Affecte une tâche à un groupe (ou à « À classer » si groupeId null) via la
  // liste déroulante : elle se place en fin du groupe cible. No-op si elle y est
  // déjà, pour éviter un ré-ordonnancement inutile.
  const moveTacheToGroup = (tacheId, currentGroupeId, groupeId) => {
    if ((currentGroupeId ?? null) === (groupeId ?? null)) return;
    if (groupeId == null) { applyChrono({ [tacheId]: { groupe_id: null, ordre: 0 } }); return; }
    const ordre = entriesOfGroup(groupeId).reduce((m, e) => Math.max(m, e.ordre ?? -1), -1) + 1;
    applyChrono({ [tacheId]: { groupe_id: groupeId, ordre } });
  };

  // ── Dates (règles jours ouvrés, cohérentes avec le Gantt) ──
  const H_PER_DAY = 7;
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const addDays = (d, n) => { const x = startOfDay(d); x.setDate(x.getDate() + n); return x; };
  const isWeekend = (d) => { const w = d.getDay(); return w === 0 || w === 6; };
  const nextWorkDay = (d) => { let x = startOfDay(d); while (isWeekend(x)) x = addDays(x, 1); return x; };
  const addWorkDays = (start, n) => { let x = startOfDay(start), r = Math.max(0, n); while (r > 0) { x = addDays(x, 1); if (!isWeekend(x)) r--; } return x; };
  const parseD = (s) => { if (!s) return null; const d = new Date(s); return isNaN(d.getTime()) ? null : startOfDay(d); };
  const today = startOfDay(new Date());
  const todayLbl = today.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const fmtShort = (d) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  // Tâche en retard : datée dans le passé et pas terminée.
  const overdueT = (t) => { const d = parseD(t.date_prevue); return !!d && d < today && (parseInt(t.avancement) || 0) < 100; };

  // ── Synthèse d'un groupe (fenêtre de dates, heures vendues, avancement pondéré, retards) ──
  const groupStats = (gid) => {
    const its = itemsOfGroup(gid);
    let hv = 0, wsum = 0, wtot = 0, dmin = null, dmax = null, nbLate = 0;
    its.forEach(({ tache: t }) => {
      const h = parseFloat(t.heures_vendues) || 0;
      const av = Math.max(0, Math.min(100, parseInt(t.avancement) || 0));
      hv += h;
      if (h > 0) { wsum += h * av; wtot += h; }
      const d = parseD(t.date_prevue);
      if (d) { if (!dmin || d < dmin) dmin = d; if (!dmax || d > dmax) dmax = d; }
      if (overdueT(t)) nbLate++;
    });
    jalons.forEach(j => { if ((j.groupe_id ?? null) === gid) { const d = parseD(j.date); if (d) { if (!dmin || d < dmin) dmin = d; if (!dmax || d > dmax) dmax = d; } } });
    const avg = wtot > 0 ? Math.round(wsum / wtot)
      : (its.length ? Math.round(its.reduce((s, { tache: t }) => s + (parseInt(t.avancement) || 0), 0) / its.length) : 0);
    return { count: its.length, hv, avg, dmin, dmax, nbLate };
  };

  // ── Réordonner les groupes (flèches ↑/↓) : renumérote tout le monde ──
  const reorderGroupe = (idx, dir) => {
    const arr = [...groupesTries];
    const j = idx + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[idx], arr[j]] = [arr[j], arr[idx]];
    const ordreById = {}; arr.forEach((g, i) => { ordreById[g.id] = i; });
    setGroupes(groupes.map(g => ({ ...g, ordre: ordreById[g.id] ?? g.ordre })));
  };

  // ── Dater tout un groupe : répartit les dates en jours ouvrés depuis `startStr`,
  //    chaque tâche durant ⌈heures/7⌉ jours (comme le Gantt). ──
  const planGroupe = (gid, startStr) => {
    const start = parseD(startStr);
    if (!start) return;
    let cur = nextWorkDay(start);
    const patch = {};
    itemsOfGroup(gid).forEach(({ tache: t }) => {
      patch[t.id] = { date_prevue: isoDay(cur) };
      const h = parseFloat(t.heures_vendues) || parseFloat(t.heures_estimees) || H_PER_DAY;
      const dur = Math.max(1, Math.ceil(h / H_PER_DAY));
      cur = nextWorkDay(addWorkDays(cur, dur));
    });
    if (Object.keys(patch).length) patchTaches(patch);
  };
  // ── Décaler tout un groupe (tâches datées + jalons) de `days` jours calendaires. ──
  const shiftGroupe = (gid, days) => {
    const patch = {};
    itemsOfGroup(gid).forEach(({ tache: t }) => { const d = parseD(t.date_prevue); if (d) patch[t.id] = { date_prevue: isoDay(addDays(d, days)) }; });
    if (Object.keys(patch).length) patchTaches(patch);
    if (jalons.some(j => (j.groupe_id ?? null) === gid && j.date)) {
      setJalons(jalons.map(j => (j.groupe_id ?? null) === gid && j.date ? { ...j, date: isoDay(addDays(parseD(j.date), days)) } : j));
    }
  };

  // ── Multi-sélection + affectation en masse ──
  const toggleSelect = (id) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const clearSelect = () => setSelected(new Set());
  const bulkAssign = (groupeId) => {
    const ids = [...selected];
    if (!ids.length) return;
    const a = {};
    if (groupeId == null) { ids.forEach(id => { a[id] = { groupe_id: null, ordre: 0 }; }); }
    else { let base = entriesOfGroup(groupeId).reduce((m, e) => Math.max(m, e.ordre ?? -1), -1); ids.forEach(id => { base += 1; a[id] = { groupe_id: groupeId, ordre: base }; }); }
    applyChrono(a);
    clearSelect();
  };

  // ── Filtres d'affichage (n'altèrent pas les données ni les synthèses) ──
  const passFilters = (it) => {
    const t = it.tache;
    if (hideDone && (parseInt(t.avancement) || 0) >= 100) return false;
    if (filterLot && (it.lot?.id || "") !== filterLot) return false;
    return true;
  };
  // Lots réellement présents parmi les tâches (pour le filtre).
  const lotsPresent = lots.filter(l => items.some(it => it.lot?.id === l.id));

  // ── Rendu d'une ligne tâche (fonction, PAS un composant, pour ne pas
  //    remonter les <input> à chaque frappe et perdre le focus). ──
  const renderRow = (it, color, groupeId, index) => {
    const t = it.tache;
    const av = Math.max(0, Math.min(100, parseInt(t.avancement) || 0));
    const c = av >= 100 ? "#22c55e" : color;
    const dragging = drag?.kind === "tache" && drag?.id === t.id;
    const rowKey = `row:${groupeId || "_u"}:${index}`;
    const isOver = overKey === rowKey && !dragging;
    const crs = rapportsPourTache(t);
    const late = overdueT(t);
    const sel = selected.has(t.id);
    return (
      <div key={t.id} className="chrono-row"
        onDragStart={e => { setDrag({ kind: "tache", id: t.id, ouvrageId: it.ouvrageId }); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.id); }}
        onDragEnd={e => { e.currentTarget.draggable = false; setDrag(null); setOverKey(null); }}
        onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (drag && overKey !== rowKey) setOverKey(rowKey); }}
        onDrop={e => { e.preventDefault(); e.stopPropagation(); groupeId ? handleDrop(groupeId, index) : handleDropUnassigned(); }}
        onClick={() => onClickTache(it.ouvrageId, t.id)}
        style={{
          "--c": c,
          display: "flex", alignItems: "center", gap: 10,
          padding: "9px 12px", margin: "6px 0",
          borderRadius: RADIUS.md,
          border: `1px solid ${sel ? acc.accent : T.border}`,
          borderLeft: `4px solid ${late ? "#e15a5a" : c}`,
          borderTop: isOver ? `2px solid ${color}` : `1px solid ${sel ? acc.accent : T.border}`,
          background: sel ? acc.bg10 : T.card, cursor: "pointer",
          opacity: dragging ? 0.4 : 1,
          transition: "border-color .12s, box-shadow .12s",
        }}>
        <input type="checkbox" checked={sel}
          onClick={e => e.stopPropagation()}
          onChange={() => toggleSelect(t.id)}
          title="Sélectionner pour une action groupée"
          style={{ flexShrink: 0, cursor: "pointer", width: 15, height: 15, accentColor: acc.accent }} />
        <span
          onMouseDown={e => { const row = e.currentTarget.parentElement; if (row) row.draggable = true; }}
          onMouseUp={e => { const row = e.currentTarget.parentElement; if (row) row.draggable = false; }}
          onClick={e => e.stopPropagation()}
          title="Glisser pour déplacer / ordonner"
          style={{ display: "inline-flex", flexShrink: 0, cursor: "grab" }}>
          <Icon as={GripVertical} size={14} color={T.textMuted} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: FONT.sm.size, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {tacheHorsDevis(t) && (
              <span title="Hors devis : travail non vendu — ses heures comptent dans le coût, pas dans les heures prévues de l'ouvrage"
                style={{
                  display: "inline-block", verticalAlign: "middle", marginRight: 6,
                  padding: "0 5px", borderRadius: 4, border: "1px solid #2563eb",
                  color: "#2563eb", fontSize: 9, fontWeight: 800, letterSpacing: .4, lineHeight: "14px",
                }}>HORS DEVIS</span>
            )}
            {t.externe && (
              <span title="Réalisée par un prestataire externe — aucune heure interne"
                style={{
                  display: "inline-block", verticalAlign: "middle", marginRight: 6,
                  padding: "0 5px", borderRadius: 4, border: "1px solid #f5a623",
                  color: "#f5a623", fontSize: 9, fontWeight: 800, letterSpacing: .4, lineHeight: "14px",
                }}>EXT</span>
            )}
            {nomTache(t) || <span style={{ fontStyle: "italic", color: T.textMuted }}>(sans nom)</span>}
          </div>
          <div style={{ fontSize: FONT.xs.size, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {(it.lot?.label ? it.lot.label + " · " : "") + (libelleOuvrage(it.ouvrage) || "—")}
          </div>
        </div>
        {groupesTries.length > 0 && (
          <select
            value={t.chrono_groupe_id && groupeIds.has(t.chrono_groupe_id) ? t.chrono_groupe_id : ""}
            onClick={e => e.stopPropagation()}
            onMouseDown={e => e.stopPropagation()}
            onChange={e => { e.stopPropagation(); moveTacheToGroup(t.id, t.chrono_groupe_id, e.target.value || null); }}
            title="Attribuer à un groupe"
            style={{
              maxWidth: 150, flexShrink: 0, padding: "5px 8px", borderRadius: RADIUS.sm,
              border: `1px solid ${T.border}`, background: T.fieldBg || T.card,
              color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 600,
              outline: "none", cursor: "pointer",
            }}>
            <option value="">À classer</option>
            {groupesTries.map(g => <option key={g.id} value={g.id}>{g.nom || "(groupe)"}</option>)}
          </select>
        )}
        {crs.length > 0 && (
          <button className="chrono-cr-btn"
            onClick={e => { e.stopPropagation(); onShowRapports(t, crs); }}
            title={`${crs.length} compte${crs.length > 1 ? "s" : ""} rendu${crs.length > 1 ? "s" : ""} lié${crs.length > 1 ? "s" : ""} à cette tâche`}
            style={{
              display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0,
              padding: "4px 8px", borderRadius: RADIUS.sm,
              border: `1px solid ${T.border}`, background: T.card, color: T.textSub,
              fontFamily: "inherit", fontSize: 10, fontWeight: 800, cursor: "pointer",
            }}>
            <Icon as={FileText} size={12} />
            {crs.length}
          </button>
        )}
        {late && <Icon as={AlertTriangle} size={13} color="#e15a5a" title="En retard : date passée et tâche non terminée" style={{ flexShrink: 0 }} />}
        <input type="date" value={isoDay(t.date_prevue)}
          onClick={e => e.stopPropagation()}
          onChange={e => updateTache(it.ouvrageId, t.id, { date_prevue: e.target.value || null })}
          title="Date prévue (partagée avec le Gantt)"
          style={{
            padding: "5px 8px", borderRadius: RADIUS.sm,
            border: `1px solid ${late ? "#e15a5a" : T.border}`, background: T.fieldBg || T.card,
            color: late ? "#e15a5a" : (t.date_prevue ? T.text : T.textMuted),
            fontFamily: "inherit", fontSize: FONT.xs.size + 1, outline: "none", flexShrink: 0,
            fontWeight: late ? 700 : 400,
          }} />
        <InfoBulle contenu={`${av}% réalisé`} T={T}>
          <span style={{ fontSize: FONT.xs.size, fontWeight: 800, color: av >= 100 ? "#22c55e" : T.textMuted, minWidth: 34, textAlign: "right", flexShrink: 0 }}>
            {av}%
          </span>
        </InfoBulle>
      </div>
    );
  };

  // ── Rendu d'un jalon. Deux natures (cf. chronoTemplate) :
  //  - repère (défaut, jalons historiques inclus) : comportement inchangé —
  //    renommable, datable, supprimable, glissable ;
  //  - contrôle : géré automatiquement (Point 2 b) — figé : ni drag, ni
  //    renommage, ni date, ni suppression. On garde onDragOver/onDrop sur sa
  //    ligne pour pouvoir déposer une tâche/un repère À SA POSITION.
  const renderJalon = (j, color, groupeId, index) => {
    const rowKey = `row:${groupeId || "_u"}:${index}`;
    if (estJalonControle(j)) {
      const isOverC = overKey === rowKey;
      return (
        <div key={"j" + j.id} className="chrono-jalon chrono-jalon-controle"
          title="Jalon de contrôle de fin de groupe — créé automatiquement, non déplaçable (Point 2 b)"
          onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (drag && overKey !== rowKey) setOverKey(rowKey); }}
          onDrop={e => { e.preventDefault(); e.stopPropagation(); groupeId ? handleDrop(groupeId, index) : handleDropUnassigned(); }}
          style={{
            "--c": color,
            display: "flex", alignItems: "center", gap: 9,
            padding: "7px 12px", margin: "6px 0",
            borderRadius: RADIUS.md,
            border: `1.5px solid ${color}`,
            borderTop: isOverC ? `2px solid ${color}` : `1.5px solid ${color}`,
            background: `color-mix(in srgb, ${color} 8%, transparent)`,
          }}>
          <Icon as={ClipboardCheck} size={14} color={color} style={{ flexShrink: 0 }} />
          <span style={{
            flex: 1, minWidth: 0, color: T.text, fontSize: FONT.sm.size, fontWeight: 800,
            letterSpacing: .2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>{j.nom || "Contrôle"}</span>
          <span style={{
            flexShrink: 0, fontSize: 9.5, fontWeight: 800, letterSpacing: .6, textTransform: "uppercase",
            color, border: `1px solid color-mix(in srgb, ${color} 45%, transparent)`,
            borderRadius: 999, padding: "2px 8px",
          }}>contrôle</span>
          {/* Ouvre l'écran de contrôle du groupe (audit par exception) */}
          <button onClick={() => { const g = groupes.find(x => x.id === (j.groupe_id ?? groupeId)); if (g) setControleOuvert(g); }}
            title="Contrôler ce groupe (audit par exception : tout conforme par défaut)"
            style={{
              flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 5,
              padding: "5px 12px", borderRadius: 999,
              border: "none", background: color, color: "#fff",
              fontSize: FONT.xs.size + 1, fontWeight: 800, cursor: "pointer", fontFamily: "inherit",
            }}>
            <Icon as={ClipboardCheck} size={12}/> Contrôler
          </button>
        </div>
      );
    }
    const dragging = drag?.kind === "jalon" && drag?.id === j.id;
    const isOver = overKey === rowKey && !dragging;
    const dateLbl = j.date ? new Date(j.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "";
    return (
      <div key={"j" + j.id} className="chrono-jalon" draggable
        onDragStart={e => { setDrag({ kind: "jalon", id: j.id }); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", j.id); }}
        onDragEnd={() => { setDrag(null); setOverKey(null); }}
        onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (drag && overKey !== rowKey) setOverKey(rowKey); }}
        onDrop={e => { e.preventDefault(); e.stopPropagation(); groupeId ? handleDrop(groupeId, index) : handleDropUnassigned(); }}
        style={{
          "--c": color,
          display: "flex", alignItems: "center", gap: 9,
          padding: "7px 12px", margin: "6px 0",
          borderRadius: RADIUS.md,
          border: `1.5px dashed ${color}`,
          borderTop: isOver ? `2px solid ${color}` : `1.5px dashed ${color}`,
          background: `color-mix(in srgb, ${color} 12%, transparent)`,
          opacity: dragging ? 0.4 : 1,
          transition: "border-color .12s, box-shadow .12s",
        }}>
        <Icon as={GripVertical} size={14} color={T.textMuted} style={{ flexShrink: 0, cursor: "grab" }} />
        <Icon as={Flag} size={13} color={color} style={{ flexShrink: 0 }} />
        <input value={jNom(j)}
          onChange={e => setJNameDraft(d => ({ ...d, [j.id]: e.target.value }))}
          onBlur={() => commitJNom(j)}
          placeholder="Nom du jalon"
          style={{
            flex: 1, minWidth: 0, background: "transparent", border: "none",
            borderBottom: "1px solid transparent",
            color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
            letterSpacing: .2, outline: "none",
          }}
          onFocus={e => { e.target.style.borderBottomColor = `color-mix(in srgb, ${color} 60%, transparent)`; }}
          onMouseLeave={e => { if (document.activeElement !== e.target) e.target.style.borderBottomColor = "transparent"; }} />
        <input type="date" value={isoDay(j.date)}
          onChange={e => setJalonDate(j, e.target.value)}
          title={dateLbl ? `Jalon prévu le ${dateLbl}` : "Dater le jalon"}
          style={{
            padding: "5px 8px", borderRadius: RADIUS.sm,
            border: `1px solid ${T.border}`, background: T.fieldBg || T.card,
            color: j.date ? T.text : T.textMuted,
            fontFamily: "inherit", fontSize: FONT.xs.size + 1, outline: "none", flexShrink: 0,
          }} />
        <button onClick={() => deleteJalon(j)} title="Supprimer le jalon"
          style={{
            width: 26, height: 26, borderRadius: RADIUS.sm, flexShrink: 0,
            border: `1px solid ${T.border}`, background: "transparent", color: T.textMuted,
            cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center",
          }}>
          <Icon as={Trash2} size={12} />
        </button>
      </div>
    );
  };

  const iconBtn = (extra) => ({
    width: 26, height: 26, borderRadius: RADIUS.sm, flexShrink: 0,
    border: `1px solid ${T.border}`, background: "transparent", color: T.textMuted,
    cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center",
    fontFamily: "inherit", ...extra,
  });

  const renderGroup = (g, gIndex) => {
    const allEntries = entriesOfGroup(g.id);
    const entries = allEntries.filter(e => e.kind !== "tache" || passFilters(e.it));
    const couleur = gVal(g, "couleur") || "#5b8af5";
    const emptyOver = overKey === `group:${g.id}`;
    const isCollapsed = !deplies.has(g.id);
    const st = groupStats(g.id);
    // État de contrôle (Point 2 b) : « terminé » = TOUTES les tâches à 100 %
    // (définition canonique, cf. statsGroupeChrono) — pas l'avancement pondéré.
    const tachesG = itemsOfGroup(g.id);
    const termine = tachesG.length > 0 && tachesG.every(({ tache: t }) => (parseInt(t.avancement) || 0) >= 100);
    const etatCtrl = etatControleGroupe(g.id, { reserves: reservesChantier, controles: controlesChantier, termine, todayISO });
    const rangeLbl = st.dmin ? (st.dmax && +st.dmax !== +st.dmin ? `${fmtShort(st.dmin)} – ${fmtShort(st.dmax)}` : fmtShort(st.dmin)) : null;
    const hvLbl = st.hv > 0 ? `${Math.round(st.hv * 10) / 10} h prévues` : null;
    return (
      <div key={g.id} style={{ marginBottom: 18 }}>
        {/* Ligne titre */}
        <div className="chrono-group-title" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <button onClick={() => setDeplies(s => { const n = new Set(s); n.has(g.id) ? n.delete(g.id) : n.add(g.id); return n; })}
            title={isCollapsed ? "Déplier" : "Replier"}
            style={{ ...iconBtn({ border: "none", width: 22 }) }}>
            <Icon as={isCollapsed ? ChevronRight : ChevronDown} size={16} />
          </button>
          <input type="color" value={couleur}
            onChange={e => setDraft(g.id, "couleur", e.target.value)}
            onBlur={() => commit(g, "couleur")}
            title="Couleur du groupe"
            style={{ width: 24, height: 24, padding: 0, border: "none", background: "none", cursor: "pointer", flexShrink: 0 }} />
          <input value={gVal(g, "nom")}
            onChange={e => setDraft(g.id, "nom", e.target.value)}
            onBlur={() => commit(g, "nom")}
            placeholder="Nom du groupe"
            style={{
              flex: 1, minWidth: 0, background: "transparent", border: "none",
              borderBottom: "1px solid transparent",
              color: T.text, fontFamily: "inherit", fontSize: FONT.md.size, fontWeight: 800, outline: "none",
            }}
            onFocus={e => { e.target.style.borderBottomColor = T.border; }}
            onMouseLeave={e => { if (document.activeElement !== e.target) e.target.style.borderBottomColor = "transparent"; }} />
          <span style={{ fontSize: 11, fontWeight: 800, color: T.textMuted, background: T.card, borderRadius: RADIUS.pill, padding: "2px 9px", flexShrink: 0 }}>
            {st.count}
          </span>
          {st.nbLate > 0 && (
            <span title={`${st.nbLate} tâche(s) en retard`}
              style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 10, fontWeight: 800, color: "#e15a5a", background: "rgba(225,90,90,0.12)", border: "1px solid rgba(225,90,90,0.35)", borderRadius: RADIUS.pill, padding: "2px 8px", flexShrink: 0 }}>
              <Icon as={AlertTriangle} size={11} /> {st.nbLate}
            </span>
          )}
          {/* État de contrôle du groupe (Point 2 b) : signalé, JAMAIS bloquant.
              Rouge « Contrôle à faire » quand le groupe est terminé sans
              contrôle ; vert/orange/rouge selon les réserves une fois
              contrôlé. Clic = accès direct à l'écran de contrôle. Visible
              groupe replié (les groupes le sont par défaut). */}
          {etatCtrl?.couleur && (
            <button onClick={() => setControleOuvert(g)}
              title={`${etatCtrl.raison} Ouvrir le contrôle.`}
              style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                fontSize: 10, fontWeight: 800, color: etatCtrl.couleur,
                background: `color-mix(in srgb, ${etatCtrl.couleur} 12%, transparent)`,
                border: `1px solid color-mix(in srgb, ${etatCtrl.couleur} 40%, transparent)`,
                borderRadius: RADIUS.pill, padding: "2px 8px", flexShrink: 0,
                cursor: "pointer", fontFamily: "inherit",
              }}>
              <Icon as={ClipboardCheck} size={11} /> {etatCtrl.etat === "a_controler" ? "Contrôle à faire" : etatCtrl.label}
            </button>
          )}
          <div style={{ display: "inline-flex", gap: 2, flexShrink: 0 }}>
            <button onClick={() => reorderGroupe(gIndex, -1)} disabled={gIndex === 0} title="Monter le groupe"
              style={iconBtn({ width: 22, opacity: gIndex === 0 ? 0.35 : 1, cursor: gIndex === 0 ? "default" : "pointer" })}>
              <Icon as={ChevronUp} size={13} />
            </button>
            <button onClick={() => reorderGroupe(gIndex, +1)} disabled={gIndex === groupesTries.length - 1} title="Descendre le groupe"
              style={iconBtn({ width: 22, opacity: gIndex === groupesTries.length - 1 ? 0.35 : 1, cursor: gIndex === groupesTries.length - 1 ? "default" : "pointer" })}>
              <Icon as={ChevronDown} size={13} />
            </button>
          </div>
          <button onClick={() => addJalon(g.id)} title="Ajouter un jalon dans ce groupe"
            style={{
              display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0,
              padding: "5px 9px", borderRadius: RADIUS.sm,
              border: `1px solid ${T.border}`, background: "transparent", color: T.textSub,
              fontFamily: "inherit", fontSize: 11, fontWeight: 700, cursor: "pointer",
            }}>
            <Icon as={Flag} size={12} /> Jalon
          </button>
          <button onClick={() => deleteGroupe(g)} title="Supprimer le groupe (les tâches repassent « à classer »)"
            style={iconBtn({ width: 28, height: 28 })}>
            <Icon as={Trash2} size={13} />
          </button>
        </div>

        {/* Ligne synthèse + planification */}
        {!isCollapsed && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "0 0 8px 30px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: FONT.xs.size, color: T.textMuted, flexWrap: "wrap" }}>
              {rangeLbl && <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Icon as={Calendar} size={12} /> {rangeLbl}</span>}
              {hvLbl && <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Icon as={Clock} size={12} /> {hvLbl}</span>}
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 72, height: 6, borderRadius: 99, background: T.border, overflow: "hidden", display: "inline-block" }}>
                  <span style={{ display: "block", height: "100%", width: `${st.avg}%`, background: st.avg >= 100 ? "#22c55e" : couleur, transition: "width .2s" }} />
                </span>
                <strong style={{ color: st.avg >= 100 ? "#22c55e" : T.textSub }}>{st.avg}%</strong>
              </span>
            </div>
            {/* Équipe par défaut (groupe type → équipe) : proposée, jamais imposée.
                `noms` = ouvriers prioritaires du groupe type si définis, sinon
                toute l'équipe disponible. */}
            {(() => {
              const prop = propositionPourGroupe?.(g);
              if (!prop) return null;
              const eq = prop.equipe;
              const noms = prop.noms;
              const tachesGroupe = itemsOfGroup(g.id).map(it => it.tache);
              if (eq.externe) {
                // Prestataire externe : pas d'ouvriers internes à pré-remplir.
                // Le bouton marque les tâches du groupe `externe: true` — un
                // repère (groupe + planning) qui n'ajoute aucune heure interne.
                const marquees = tachesGroupe.filter(t => t.externe).length;
                const toutesMarquees = tachesGroupe.length > 0 && marquees === tachesGroupe.length;
                return (
                  <button
                    disabled={tachesGroupe.length === 0}
                    onClick={() => onMarquerExterne?.(g.id, !toutesMarquees)}
                    title={tachesGroupe.length === 0
                      ? "Aucune tâche dans ce groupe"
                      : toutesMarquees
                        ? `Tâches marquées « ${eq.nom} » (prestataire) — cliquer pour retirer le marquage`
                        : `Marquer les ${tachesGroupe.length} tâche(s) du groupe comme réalisées par le prestataire externe — aucun ouvrier interne, aucune heure interne`}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 5,
                      padding: "3px 9px", borderRadius: 999,
                      border: `1px solid ${toutesMarquees ? "#f5a623" : T.border}`,
                      background: toutesMarquees ? "rgba(245,166,35,0.12)" : "transparent",
                      color: toutesMarquees ? "#f5a623" : T.textSub,
                      fontFamily: "inherit", fontSize: 10, fontWeight: 700,
                      cursor: tachesGroupe.length === 0 ? "default" : "pointer",
                      opacity: tachesGroupe.length === 0 ? .55 : 1,
                    }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: eq.couleur || "#888" }} />
                    {toutesMarquees ? `${eq.nom} (externe) ✓` : `Marquer externe · ${eq.nom}`}
                  </button>
                );
              }
              if (noms.length === 0) {
                // Équipe interne sans membre disponible (tous « à venir »,
                // ou équipe vide) : simple repère visuel.
                return (
                  <span title="Aucun membre disponible aujourd'hui — se règle dans Admin → Équipes"
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 5,
                      padding: "3px 9px", borderRadius: 999, border: `1px solid ${T.border}`,
                      fontSize: 10, fontWeight: 700, color: T.textSub,
                    }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: eq.couleur || "#888" }} />
                    {eq.nom}
                  </span>
                );
              }
              const nbAvecOuvriers = tachesGroupe.filter(t => (t.ouvriers || []).length > 0).length;
              const dejaTous = tachesGroupe.length > 0 &&
                tachesGroupe.every(t => noms.every(n => (t.ouvriers || []).includes(n)));
              return (
                <button
                  disabled={tachesGroupe.length === 0 || dejaTous}
                  onClick={() => nbAvecOuvriers > 0
                    ? setAffectConfirm({ groupeId: g.id, equipe: eq, noms, nbAvecOuvriers })
                    : onAffecterOuvriers(g.id, noms, "ajouter")}
                  title={tachesGroupe.length === 0
                    ? "Aucune tâche dans ce groupe"
                    : dejaTous
                      ? `${noms.join(", ")} — déjà affectés à toutes les tâches du groupe`
                      : `Pré-remplir les ouvriers des ${tachesGroupe.length} tâche(s) du groupe avec ${noms.join(", ")}${prop.prioritaires ? " (prioritaires sur ce groupe)" : " (toute l'équipe)"} — proposé, jamais imposé`}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5,
                    padding: "3px 9px", borderRadius: 999,
                    border: `1px solid color-mix(in srgb, ${eq.couleur || "#888"} 55%, transparent)`,
                    background: `color-mix(in srgb, ${eq.couleur || "#888"} 10%, transparent)`,
                    color: T.text, fontFamily: "inherit", fontSize: 10, fontWeight: 700,
                    cursor: (tachesGroupe.length === 0 || dejaTous) ? "default" : "pointer",
                    opacity: (tachesGroupe.length === 0 || dejaTous) ? .55 : 1,
                  }}>
                  <Icon as={HardHat} size={11} />
                  {dejaTous
                    ? (prop.prioritaires ? `${noms.join(" + ")} affecté${noms.length > 1 ? "s" : ""}` : `Équipe ${eq.nom} affectée`)
                    : (prop.prioritaires ? `Affecter ${noms.join(" + ")} (${eq.nom})` : `Affecter l'équipe ${eq.nom}`)}
                </button>
              );
            })()}
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: .3, color: T.textMuted, display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Icon as={CalendarClock} size={12} /> Dater dès le
              </span>
              <input type="date"
                onChange={e => { if (e.target.value) { planGroupe(g.id, e.target.value); e.target.value = ""; } }}
                title="Répartir automatiquement les dates des tâches en jours ouvrés à partir de cette date"
                style={{ padding: "4px 8px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, background: T.fieldBg || T.card, color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1, outline: "none" }} />
              {[["−1 j", -1], ["+1 j", 1], ["+1 sem.", 7]].map(([lbl, d]) => (
                <button key={lbl} onClick={() => shiftGroupe(g.id, d)} title={`Décaler tout le groupe de ${d > 0 ? "+" : ""}${d} jour(s)`}
                  style={{ padding: "4px 8px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, fontFamily: "inherit", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Corps */}
        {!isCollapsed && (
          <div
            onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (drag && overKey !== `group:${g.id}`) setOverKey(`group:${g.id}`); }}
            onDrop={e => { e.preventDefault(); handleDrop(g.id, null); }}
            style={{
              borderRadius: RADIUS.lg,
              border: `1.5px dashed ${emptyOver ? couleur : T.border}`,
              background: emptyOver ? `color-mix(in srgb, ${couleur} 8%, transparent)` : "transparent",
              padding: "4px 10px", minHeight: 52, transition: "border-color .12s, background .12s",
            }}>
            {/* Le jalon de contrôle étant toujours présent, « liste vide » ne
                signifie plus « groupe vide » : on teste l'absence de tâches. */}
            {!allEntries.some(e => e.kind === "tache") ? (
              <div style={{ textAlign: "center", color: T.textMuted, fontSize: FONT.xs.size, padding: "14px 0 4px", fontStyle: "italic" }}>
                Glissez des tâches ici, ajoutez un jalon…
              </div>
            ) : !entries.some(e => e.kind === "tache") ? (
              <div style={{ textAlign: "center", color: T.textMuted, fontSize: FONT.xs.size, padding: "14px 0 4px", fontStyle: "italic" }}>
                Aucune tâche ne correspond au filtre.
              </div>
            ) : null}
            {entries.map(e => {
              const ui = allEntries.findIndex(x => x.kind === e.kind && x.id === e.id);
              return e.kind === "tache"
                ? renderRow(e.it, couleur, g.id, ui)
                : renderJalon(e.jalon, couleur, g.id, ui);
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div ref={scrollRef} onDragOver={onRootDragOver} onDrop={stopAutoScroll} className="chrono-root"
      style={{ flex: 1, overflowY: "auto", padding: "18px 22px", minHeight: 0 }}>
      <style>{`
        .chrono-row:hover {
          border-color: color-mix(in srgb, var(--c) 55%, transparent) !important;
          box-shadow: 0 3px 12px color-mix(in srgb, var(--c) 20%, transparent);
        }
        /* Bouton "comptes rendus" : masqué, révélé au survol de la ligne. */
        .chrono-cr-btn { opacity: 0; transition: opacity .12s, color .12s, border-color .12s; }
        .chrono-row:hover .chrono-cr-btn { opacity: 1; }
        .chrono-cr-btn:hover {
          border-color: color-mix(in srgb, var(--c) 60%, transparent) !important;
          color: var(--c) !important;
        }
        /* ── Mobile : la ligne de tâche (8 éléments en ligne sur desktop)
           passe sur DEUX lignes — nom + % en haut, groupe + date en bas —
           au lieu de déborder de l'écran. Desktop inchangé. ── */
        @media(max-width:767px) {
          .chrono-root { padding: 12px 10px !important; }
          .chrono-row { flex-wrap: wrap; row-gap: 8px; }
          .chrono-row > *:last-child { order: 4; margin-left: auto; } /* le % reste en 1re ligne, calé à droite */
          .chrono-row > select {
            order: 5; flex: 1 1 48%; min-width: 0; max-width: none !important;
            font-size: 16px !important; /* anti-zoom iOS */
          }
          .chrono-row > input[type=date] {
            order: 6; flex: 1 1 36%; min-width: 0;
            font-size: 16px !important;
          }
          .chrono-row .chrono-cr-btn { order: 7; opacity: 1; } /* pas de survol au doigt */
          .chrono-jalon { flex-wrap: wrap; row-gap: 6px; }
          .chrono-jalon > input[type=date] { font-size: 16px !important; }
          /* Ligne titre du groupe : le nom garde une largeur lisible, les
             badges/boutons passent à la ligne si besoin. */
          .chrono-group-title { flex-wrap: wrap; row-gap: 6px; }
          .chrono-group-title > input:not([type=color]) { flex: 1 1 140px !important; }
        }
      `}</style>

      {/* Barre d'action */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>Vue chronologique</div>
          <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>
            Regroupez, ordonnez (glisser-déposer), datez les tâches et intercalez des jalons.
          </div>
        </div>
        <span style={{
          marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5,
          fontSize: FONT.xs.size, fontWeight: 700, color: T.textSub,
          background: T.card, border: `1px solid ${T.border}`, borderRadius: RADIUS.pill, padding: "4px 10px",
        }}>
          <Icon as={CalendarClock} size={12} /> Aujourd'hui · {todayLbl}
        </span>
        {/* Semis depuis les groupes types (référentiel Admin). Sur un phasage
            vierge : application directe. Sinon : confirmation (ajouter les
            manquants — défaut — ou tout remplacer). */}
        {onInitGroupesTypes && (
          <button onClick={() => chronoVierge ? onInitGroupesTypes("init") : setInitConfirm(true)}
            title="Créer les groupes du chantier depuis le référentiel des groupes types (Admin) et classer les tâches par lot"
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "8px 14px", borderRadius: RADIUS.md,
              border: `1px dashed ${T.border}`, background: "transparent", color: T.textSub,
              fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
            }}>
            <Icon as={Sparkles} size={14} /> Initialiser depuis les groupes types
          </button>
        )}
        {/* Rattrapage : tâches ajoutées APRÈS le semis chrono (souvent
            remontées par un compte rendu). Sans groupe chrono elles sont
            invisibles au moteur de planification. Le bouton n'applique que la
            règle du lot, jamais un groupe deviné, et ne touche aucune tâche
            déjà classée. */}
        {onRattraperChrono && nbTachesARattraper > 0 && (
          <button onClick={onRattraperChrono}
            title={`Classer ${nbTachesARattraper} tâche(s) ajoutée(s) après l'initialisation, d'après le lot de leur ouvrage. Aucune tâche déjà classée ne sera modifiée.`}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "8px 14px", borderRadius: RADIUS.md,
              border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent,
              fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
            }}>
            <Icon as={Sparkles} size={14} /> Classer {nbTachesARattraper} tâche{nbTachesARattraper > 1 ? "s" : ""} ajoutée{nbTachesARattraper > 1 ? "s" : ""}
          </button>
        )}
        {/* Sur un phasage dont la vue Chrono n'a jamais été initialisée, TOUTES
            les tâches sont sans groupe : le bon geste est le semis ci-dessus,
            pas ce signalement. On ne l'affiche donc que sur un phasage déjà semé. */}
        {!chronoVierge && nbTachesNonClassables > 0 && (
          <span title="Ces tâches n'ont aucun groupe chrono et leur lot n'est rattaché à aucun groupe type : rattachez le lot dans l'Admin, ou classez-les à la main. Elles ne sont pas planifiables par le moteur."
            style={{
              display: "inline-flex", alignItems: "center", gap: 5,
              fontSize: FONT.xs.size, fontWeight: 700, color: T.textSub,
              background: T.card, border: `1px dashed ${T.border}`, borderRadius: RADIUS.pill, padding: "4px 10px",
            }}>
            <Icon as={AlertTriangle} size={12} /> {nbTachesNonClassables} non classable{nbTachesNonClassables > 1 ? "s" : ""}
          </span>
        )}
        <button onClick={addGroupe}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            padding: "8px 14px", borderRadius: RADIUS.md,
            border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent,
            fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
          }}>
          <Icon as={FolderPlus} size={14} /> Nouveau groupe
        </button>
      </div>

      {/* Confirmation : le chantier a déjà des groupes — rien ne bouge sans choix explicite. */}
      {initConfirm && (
        <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={() => setInitConfirm(false)} style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 1000,
          display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(4px)",
        }}>
          <div className="fenetre-mobile p2-fenetre p2-fenetre-padde" onClick={e => e.stopPropagation()} style={{
            background: T.modal || T.surface, borderRadius: RADIUS.xl, padding: 24,
            width: "100%", maxWidth: 500, border: `1px solid ${T.border}`,
          }}>
            <div className="p2-fenetre-entete" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
              <div style={{ width: 40, height: 40, borderRadius: RADIUS.md, flexShrink: 0, background: acc.bg10, color: acc.accent, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon as={Sparkles} size={20} />
              </div>
              <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text }}>Initialiser depuis les groupes types</div>
            </div>
            <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.6, marginBottom: 18 }}>
              Ce chantier a déjà <strong style={{ color: T.text }}>{groupes.length} groupe{groupes.length > 1 ? "s" : ""}</strong>.
              {nbGtManquants > 0
                ? <> Tu peux <strong style={{ color: T.text }}>ajouter les {nbGtManquants} groupe{nbGtManquants > 1 ? "s" : ""} type{nbGtManquants > 1 ? "s" : ""} manquant{nbGtManquants > 1 ? "s" : ""}</strong> sans rien toucher à l'existant (recommandé), ou tout remplacer.</>
                : <> Tous les groupes types y sont déjà. Tu peux tout remplacer pour repartir du référentiel.</>}
              <br /><span style={{ color: "#e15a5a", fontSize: FONT.xs.size + 1 }}>« Tout remplacer » supprime les groupes et jalons actuels, reclasse les tâches par lot et perd l'ordre manuel.</span>
            </div>
            <div className="p2-fenetre-actions" style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button onClick={() => setInitConfirm(false)} style={{
                background: "transparent", border: `1px solid ${T.border}`,
                borderRadius: RADIUS.md, padding: "9px 16px", color: T.textSub,
                fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer",
              }}>Annuler</button>
              <button onClick={() => { onInitGroupesTypes("remplacer"); setInitConfirm(false); }} style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                background: "transparent", color: "#e15a5a", border: "1px solid #e15a5a",
                borderRadius: RADIUS.md, padding: "9px 16px",
                fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
              }}>
                <Icon as={AlertTriangle} size={13} />
                Tout remplacer
              </button>
              {nbGtManquants > 0 && (
                <button onClick={() => { onInitGroupesTypes("ajouter"); setInitConfirm(false); }} style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  background: acc.accent, color: acc.onAccent, border: "none",
                  borderRadius: RADIUS.md, padding: "9px 16px",
                  fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
                }}>
                  <Icon as={Plus} size={13} />
                  Ajouter les manquants ({nbGtManquants})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation : des tâches du groupe ont déjà des ouvriers saisis. */}
      {affectConfirm && (() => {
        const { groupeId, equipe, noms, nbAvecOuvriers } = affectConfirm;
        return (
          <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={() => setAffectConfirm(null)} style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 1000,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(4px)",
          }}>
            <div className="fenetre-mobile p2-fenetre p2-fenetre-padde" onClick={e => e.stopPropagation()} style={{
              background: T.modal || T.surface, borderRadius: RADIUS.xl, padding: 24,
              width: "100%", maxWidth: 500, border: `1px solid ${T.border}`,
            }}>
              <div className="p2-fenetre-entete" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                <div style={{ width: 40, height: 40, borderRadius: RADIUS.md, flexShrink: 0, background: `color-mix(in srgb, ${equipe.couleur || "#888"} 14%, transparent)`, color: equipe.couleur || T.text, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon as={HardHat} size={20} />
                </div>
                <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text }}>Affecter l'équipe {equipe.nom}&nbsp;?</div>
              </div>
              <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.6, marginBottom: 18 }}>
                Ouvriers proposés : <strong style={{ color: T.text }}>{noms.join(", ")}</strong>.
                <br />{nbAvecOuvriers} tâche{nbAvecOuvriers > 1 ? "s" : ""} de ce groupe {nbAvecOuvriers > 1 ? "ont" : "a"} déjà des ouvriers saisis.
                Tu peux <strong style={{ color: T.text }}>ajouter l'équipe aux ouvriers existants</strong> (recommandé) ou les remplacer.
              </div>
              <div className="p2-fenetre-actions" style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
                <button onClick={() => setAffectConfirm(null)} style={{
                  background: "transparent", border: `1px solid ${T.border}`,
                  borderRadius: RADIUS.md, padding: "9px 16px", color: T.textSub,
                  fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer",
                }}>Annuler</button>
                <button onClick={() => { onAffecterOuvriers(groupeId, noms, "remplacer"); setAffectConfirm(null); }} style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  background: "transparent", color: "#e15a5a", border: "1px solid #e15a5a",
                  borderRadius: RADIUS.md, padding: "9px 16px",
                  fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
                }}>
                  <Icon as={AlertTriangle} size={13} />
                  Remplacer les ouvriers
                </button>
                <button onClick={() => { onAffecterOuvriers(groupeId, noms, "ajouter"); setAffectConfirm(null); }} style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  background: acc.accent, color: acc.onAccent, border: "none",
                  borderRadius: RADIUS.md, padding: "9px 16px",
                  fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
                }}>
                  <Icon as={Plus} size={13} />
                  Ajouter aux existants
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {items.length === 0 && groupesTries.length === 0 ? (
        <div style={{ textAlign: "center", padding: 40, color: T.textMuted, border: `1px dashed ${T.border}`, borderRadius: RADIUS.xl }}>
          Aucune tâche pour ce chantier.
        </div>
      ) : (
        <>
          {/* Encart « Où en est-on ? » : synthèse d'avancement + prochaines tâches
              (exploite l'ordre défini : groupes triés → tâches triées). */}
          {(() => {
            const plan = groupesTries.flatMap(g => itemsOfGroup(g.id).map(it => ({ it, g })));
            const total = plan.length;
            if (total === 0) return null;
            const avOf = (t) => Math.max(0, Math.min(100, parseInt(t.avancement) || 0));
            const done = plan.filter(x => avOf(x.it.tache) >= 100).length;
            const enCours = plan.filter(x => { const a = avOf(x.it.tache); return a > 0 && a < 100; }).length;
            const pct = Math.round((done / total) * 100);
            // Ordre des « prochaines tâches » : la DATE prime (croissante) ;
            // à défaut de date (ou à date égale), on suit l'ordre manuel.
            const idxOf = new Map(plan.map((x, i) => [x.it.tache.id, i]));
            const incomplete = plan.filter(x => avOf(x.it.tache) < 100).sort((a, b) => {
              const da = parseD(a.it.tache.date_prevue), db = parseD(b.it.tache.date_prevue);
              const ka = da ? da.getTime() : Infinity, kb = db ? db.getTime() : Infinity;
              if (ka !== kb) return ka - kb;
              return idxOf.get(a.it.tache.id) - idxOf.get(b.it.tache.id);
            });
            const nextTasks = incomplete.slice(0, 6);
            const currentGroup = incomplete[0]?.g || null;
            // « Prochain jalon » = repères datés uniquement (les jalons de
            // contrôle, non datés, vivent dans l'ordre du groupe — Point 2 b).
            const upJalons = jalons.filter(j => { if (estJalonControle(j)) return false; const d = parseD(j.date); return d && d >= today; }).sort((a, b) => parseD(a.date) - parseD(b.date));
            const nextJalon = upJalons[0] || null;
            const daysTo = nextJalon ? Math.round((parseD(nextJalon.date) - today) / 86400000) : null;
            const nbLate = plan.filter(x => overdueT(x.it.tache)).length;
            const nbUnassigned = unassigned.length;
            return (
              <div style={{ marginBottom: 18, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, background: T.card, overflow: "hidden" }}>
                <div onClick={() => setFocusOpen(o => !o)}
                  style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: focusOpen ? `1px solid ${T.border}` : "none" }}>
                  <Icon as={focusOpen ? ChevronDown : ChevronRight} size={16} color={T.textMuted} />
                  <span style={{ fontSize: FONT.sm.size, fontWeight: 800, color: T.text }}>Où en est-on ?</span>
                  <span style={{ marginLeft: "auto", fontSize: FONT.xs.size + 1, fontWeight: 800, color: pct >= 100 ? "#22c55e" : acc.accent }}>{done}/{total} tâches · {pct}%</span>
                </div>
                {focusOpen && (
                  <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <div style={{ flex: 1, minWidth: 160, height: 10, borderRadius: 99, background: T.border, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${pct}%`, background: pct >= 100 ? "#22c55e" : acc.accent, transition: "width .3s" }} />
                      </div>
                      <div style={{ display: "flex", gap: 12, fontSize: FONT.xs.size, color: T.textSub, flexWrap: "wrap" }}>
                        <span><strong style={{ color: "#22c55e" }}>{done}</strong> terminées</span>
                        <span><strong style={{ color: acc.accent }}>{enCours}</strong> en cours</span>
                        <span><strong>{total - done - enCours}</strong> à faire</span>
                        {nbLate > 0 && <span style={{ color: "#e15a5a", fontWeight: 700 }}>⚠ {nbLate} en retard</span>}
                        {nbUnassigned > 0 && <span style={{ color: T.textMuted }}>{nbUnassigned} non classée{nbUnassigned > 1 ? "s" : ""}</span>}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: FONT.xs.size }}>
                      {currentGroup && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: T.textSub }}>
                          <span style={{ fontSize: 9, fontWeight: 800, textTransform: "uppercase", letterSpacing: .5, color: T.textMuted }}>Étape en cours</span>
                          <span style={{ width: 9, height: 9, borderRadius: 3, background: currentGroup.couleur || acc.accent }} />
                          <strong style={{ color: T.text }}>{currentGroup.nom || "(groupe)"}</strong>
                        </span>
                      )}
                      {nextJalon && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: T.textSub }}>
                          <span style={{ fontSize: 9, fontWeight: 800, textTransform: "uppercase", letterSpacing: .5, color: T.textMuted }}>Prochain jalon</span>
                          <Icon as={Flag} size={12} color="#f5a623" />
                          <strong style={{ color: T.text }}>{nextJalon.nom || "Jalon"}</strong>
                          <span style={{ color: T.textMuted }}>· {daysTo === 0 ? "aujourd'hui" : daysTo === 1 ? "demain" : `dans ${daysTo} j`} ({fmtShort(parseD(nextJalon.date))})</span>
                        </span>
                      )}
                    </div>
                    <div>
                      <div style={{ fontSize: 9, fontWeight: 800, textTransform: "uppercase", letterSpacing: .6, color: T.textMuted, marginBottom: 6 }}>Prochaines tâches</div>
                      {nextTasks.length === 0 ? (
                        <div style={{ fontSize: FONT.sm.size, color: "#22c55e", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <Icon as={Check} size={14} /> Tout est terminé 🎉
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                          {nextTasks.map(({ it, g }, idx) => {
                            const t = it.tache; const a = avOf(t); const late = overdueT(t); const d = parseD(t.date_prevue);
                            return (
                              <div key={t.id} onClick={() => onClickTache(it.ouvrageId, t.id)}
                                style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 10px", borderRadius: RADIUS.sm, background: T.surface, border: `1px solid ${idx === 0 ? acc.border : T.border}`, cursor: "pointer" }}>
                                <span style={{ width: 20, height: 20, borderRadius: "50%", flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 800, background: idx === 0 ? acc.accent : T.card, color: idx === 0 ? (acc.onAccent || "#000") : T.textMuted, border: `1px solid ${idx === 0 ? acc.accent : T.border}` }}>{idx + 1}</span>
                                <span style={{ width: 8, height: 8, borderRadius: 2, background: g.couleur || acc.accent, flexShrink: 0 }} />
                                <span style={{ flex: 1, minWidth: 0, fontSize: FONT.sm.size, fontWeight: idx === 0 ? 800 : 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomTache(t) || "(sans nom)"}</span>
                                {a > 0 && <span style={{ fontSize: 10, fontWeight: 800, color: acc.accent, flexShrink: 0 }}>en cours {a}%</span>}
                                <span style={{ fontSize: FONT.xs.size, color: T.textMuted, flexShrink: 0, maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.nom || ""}</span>
                                {d && <span style={{ fontSize: FONT.xs.size, fontWeight: late ? 800 : 600, color: late ? "#e15a5a" : T.textSub, flexShrink: 0, whiteSpace: "nowrap" }}>{late ? "⚠ " : ""}{fmtShort(d)}</span>}
                              </div>
                            );
                          })}
                          {incomplete.length > nextTasks.length && (
                            <div style={{ fontSize: FONT.xs.size, color: T.textMuted, paddingLeft: 2 }}>+ {incomplete.length - nextTasks.length} autre{incomplete.length - nextTasks.length > 1 ? "s" : ""} à venir</div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Barre de filtres */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap", fontSize: FONT.xs.size }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: T.textMuted, fontWeight: 700 }}>
              <Icon as={Filter} size={13} /> Filtres
            </span>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, color: T.textSub, cursor: "pointer" }}>
              <input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} style={{ cursor: "pointer", accentColor: acc.accent }} />
              Masquer les terminées
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, color: T.textSub, cursor: "pointer" }}>
              <input type="checkbox" checked={onlyTodo} onChange={e => setOnlyTodo(e.target.checked)} style={{ cursor: "pointer", accentColor: acc.accent }} />
              Seulement « À classer »
            </label>
            {lotsPresent.length > 0 && (
              <select value={filterLot} onChange={e => setFilterLot(e.target.value)}
                style={{ padding: "4px 8px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, background: T.fieldBg || T.card, color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1, cursor: "pointer" }}>
                <option value="">Tous les lots</option>
                {lotsPresent.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            )}
            {(hideDone || onlyTodo || filterLot) && (
              <button onClick={() => { setHideDone(false); setOnlyTodo(false); setFilterLot(""); }}
                style={{ padding: "4px 8px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, background: "transparent", color: T.textMuted, fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 700, cursor: "pointer" }}>
                Réinitialiser
              </button>
            )}
          </div>

          {/* Barre d'action groupée (sélection multiple) */}
          {selected.size > 0 && (
            <div style={{
              position: "sticky", top: 0, zIndex: 5,
              display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
              marginBottom: 14, padding: "8px 12px", borderRadius: RADIUS.md,
              background: acc.bg10, border: `1px solid ${acc.border}`,
            }}>
              <span style={{ fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent }}>
                {selected.size} tâche{selected.size > 1 ? "s" : ""} sélectionnée{selected.size > 1 ? "s" : ""}
              </span>
              <span style={{ fontSize: FONT.xs.size, color: T.textSub }}>Envoyer vers :</span>
              <select value="" onChange={e => { if (e.target.value !== "") bulkAssign(e.target.value === "_unassigned" ? null : e.target.value); }}
                style={{ padding: "5px 9px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, background: T.fieldBg || T.card, color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 600, cursor: "pointer" }}>
                <option value="">— choisir un groupe —</option>
                {groupesTries.map(g => <option key={g.id} value={g.id}>{g.nom || "(groupe)"}</option>)}
                <option value="_unassigned">À classer</option>
              </select>
              <button onClick={clearSelect}
                style={{ marginLeft: "auto", padding: "5px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 700, cursor: "pointer" }}>
                Effacer la sélection
              </button>
            </div>
          )}

          {/* À classer */}
          {(() => {
            const shown = unassigned.filter(passFilters);
            if (shown.length === 0) return null;
            return (
              <div style={{ marginBottom: 22 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <button onClick={() => setUnassignedCollapsed(v => !v)}
                    title={unassignedCollapsed ? "Déplier" : "Replier"}
                    style={{ width: 22, height: 22, borderRadius: RADIUS.sm, border: "none", background: "transparent", color: T.textMuted, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon as={unassignedCollapsed ? ChevronRight : ChevronDown} size={15} />
                  </button>
                  <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: .6, textTransform: "uppercase", color: T.textMuted }}>À classer</span>
                  <span style={{ fontSize: 11, fontWeight: 800, color: T.textMuted, background: T.card, borderRadius: RADIUS.pill, padding: "2px 9px" }}>{shown.length}</span>
                </div>
                {!unassignedCollapsed && (
                  <div
                    onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (drag && overKey !== "unassigned") setOverKey("unassigned"); }}
                    onDrop={e => { e.preventDefault(); handleDropUnassigned(); }}
                    style={{
                      borderRadius: RADIUS.lg,
                      border: `1.5px dashed ${overKey === "unassigned" ? acc.accent : T.border}`,
                      background: overKey === "unassigned" ? acc.bg10 : "transparent",
                      padding: "4px 10px",
                    }}>
                    {shown.map((it, i) => renderRow(it, T.textMuted, null, i))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Groupes */}
          {onlyTodo ? null : groupesTries.length === 0 ? (
            <div style={{ textAlign: "center", padding: "40px 20px", color: T.textMuted, border: `1px dashed ${T.border}`, borderRadius: RADIUS.xl }}>
              <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.text, marginBottom: 6 }}>Aucun groupe</div>
              <div style={{ fontSize: FONT.sm.size }}>Créez un premier groupe, puis glissez-y les tâches « à classer ».</div>
            </div>
          ) : (
            groupesTries.map((g, i) => renderGroup(g, i))
          )}
        </>
      )}

      {/* ── Écran de contrôle de fin de groupe (Point 2 b) : overlay plein
          écran, tâches lues DIRECTEMENT du phasage (aucune copie). ── */}
      {controleOuvert && (
        <ControleGroupe
          chantierId={controleCtx?.chantierId}
          chantierNom={controleCtx?.chantierNom}
          phasageId={controleCtx?.phasageId}
          auteur={controleCtx?.auteur || ""}
          groupe={controleOuvert}
          taches={itemsOfGroup(controleOuvert.id).map(it => ({
            id: it.tache.id, nom: nomTache(it.tache) || "", ouvrage: libelleOuvrage(it.ouvrage) || "",
          }))}
          onClose={() => { setControleOuvert(null); onControleChange?.(); }}
        />
      )}
    </div>
  );
}

function GanttV2({ ouvrages, lots, jalons, groupes, acc, T, avancementOuvrage, tacheHeuresReelles, crWindowPourTache, onClickTache }) {
  const DAY_PX = 28, ROW_H = 30, LABEL_W = 280, HEADER_H = 56;
  // Lots repliés (local à la vue, non persisté).
  const [collapsedLots, setCollapsedLots] = useState(() => new Set());
  const toggleLot = (lotId) => setCollapsedLots(s => {
    const n = new Set(s);
    n.has(lotId) ? n.delete(lotId) : n.add(lotId);
    return n;
  });
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
  const addDays    = (d, n) => { const x = startOfDay(d); x.setDate(x.getDate() + n); return x; };
  const isWeekend  = (d) => { const w = d.getDay(); return w === 0 || w === 6; };
  const parseDate  = (s) => { if (!s) return null; const d = new Date(s); return isNaN(d.getTime()) ? null : startOfDay(d); };
  const fmtDay     = (d) => d.toLocaleDateString("fr-FR", { day: "numeric" });
  const fmtMonth   = (d) => d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const isoDay     = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  const todayISO   = isoDay(startOfDay(new Date()));

  // ── Construit la liste plate { lot, ouvrage, tache } pour les tâches qui
  //    ont une date_prevue. Les tâches jamais datées mais déjà travaillées
  //    (au moins un compte rendu lié) sont placées sur leur fenêtre
  //    d'exécution réelle (premier → dernier CR), marquées fromCR. Les
  //    autres vont dans le bloc « Non planifiées ».
  const rows = [];
  const orphans = [];
  ouvrages.forEach(o => {
    const lot = lots.find(l => l.id === o.lot_id) || { id: "_x", label: "Sans lot", couleur: "#888" };
    (o.taches || []).forEach(t => {
      const d = parseDate(t.date_prevue);
      if (d) { rows.push({ lot, ouvrage: o, tache: t, date: d }); return; }
      const win = crWindowPourTache(t);
      if (win) rows.push({ lot, ouvrage: o, tache: t, date: win.debut, dateFin: win.fin, fromCR: true });
      else orphans.push({ lot, ouvrage: o, tache: t });
    });
  });

  // ── Plage de dates : du min des date_prevue à +35 jours après le max.
  //    Si rien de planifié, on affiche aujourd'hui + 30 jours.
  const dates = rows.flatMap(r => r.dateFin ? [r.date, r.dateFin] : [r.date]);
  let dateMin = dates.length > 0 ? new Date(Math.min(...dates.map(d => d.getTime()))) : startOfDay(new Date());
  let dateMax = dates.length > 0 ? new Date(Math.max(...dates.map(d => d.getTime()))) : addDays(new Date(), 30);
  // 3 jours de marge avant, 14 jours après le max (ou heures longues).
  dateMin = addDays(dateMin, -3);
  dateMax = addDays(dateMax, 14);

  // Liste des jours affichés (skip weekends)
  const days = [];
  for (let d = startOfDay(dateMin); d <= dateMax; d = addDays(d, 1)) {
    if (!isWeekend(d)) days.push(new Date(d));
  }
  const dayIndex = (d) => {
    const target = isoDay(d);
    return days.findIndex(x => isoDay(x) === target);
  };
  const totalWidth = days.length * DAY_PX;

  // Groupes pour entêtes de mois
  const monthsHeader = [];
  let lastMonthKey = "";
  days.forEach((d, i) => {
    const k = `${d.getFullYear()}-${d.getMonth()}`;
    if (k !== lastMonthKey) {
      monthsHeader.push({ label: fmtMonth(d), startIdx: i, span: 1 });
      lastMonthKey = k;
    } else {
      monthsHeader[monthsHeader.length - 1].span += 1;
    }
  });

  // Tri des rows : par lot.id puis par ouvrage puis par date
  rows.sort((a, b) => {
    if (a.lot.id !== b.lot.id) return a.lot.id.localeCompare(b.lot.id);
    if (a.ouvrage.id !== b.ouvrage.id) return (libelleOuvrage(a.ouvrage) || "").localeCompare(libelleOuvrage(b.ouvrage) || "");
    return a.date.getTime() - b.date.getTime();
  });

  // Tri des non planifiées : ordre chrono métier (groupes de la vue
  // Chronologique), plus dans l'ordre de saisie du devis.
  sortByChrono(orphans, groupes);

  // ── Sections par lot : tâches datées + non planifiées du même lot sous un
  //    seul en-tête repliable. Ordre des sections = ordre d'apparition dans
  //    les rows triées, puis les lots qui n'ont que du non-planifié.
  const lotSections = [];
  const sectionByLot = new Map();
  const sectionFor = (lot) => {
    let s = sectionByLot.get(lot.id);
    if (!s) { s = { lot, dated: [], unplanned: [] }; sectionByLot.set(lot.id, s); lotSections.push(s); }
    return s;
  };
  rows.forEach(r => sectionFor(r.lot).dated.push(r));
  orphans.forEach(r => sectionFor(r.lot).unplanned.push(r));
  // Avancement d'un lot : pondéré par les heures vendues quand elles existent,
  // sinon moyenne simple des tâches.
  const avancementSection = (s) => {
    const ts = [...s.dated, ...s.unplanned].map(r => r.tache);
    if (!ts.length) return 0;
    let wsum = 0, wtot = 0, sum = 0;
    ts.forEach(t => {
      const av = Math.max(0, Math.min(100, parseInt(t.avancement) || 0));
      const h = parseFloat(t.heures_vendues) || 0;
      sum += av;
      if (h > 0) { wsum += h * av; wtot += h; }
    });
    return Math.round(wtot > 0 ? wsum / wtot : sum / ts.length);
  };

  // Longueur en jours (skip weekends) à partir des heures estimées (~ 7h/jour)
  const dureeJours = (t) => {
    const h = parseFloat(t.heures_estimees);
    if (!h || isNaN(h) || h <= 0) return 1;
    return Math.max(1, Math.ceil(h / 7));
  };

  if (rows.length === 0 && orphans.length === 0) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
        <div style={{
          background: T.card, border: `1px dashed ${T.border}`,
          borderRadius: RADIUS.xl, padding: "48px 32px", textAlign: "center",
          maxWidth: 460, color: T.textMuted,
        }}>
          <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.text, marginBottom: 6 }}>
            Aucune tâche à afficher
          </div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.6 }}>
            Ajoute des tâches et planifie-les (modale tâche → "Envoyer dans le planning") pour les voir sur le Gantt.
          </div>
        </div>
      </div>
    );
  }

  // ── Rendu
  return (
    <div style={{ flex: 1, overflow: "auto", background: T.bg, padding: 0 }}>
      <div style={{ position: "relative", width: LABEL_W + totalWidth, minWidth: "100%" }}>
        {/* Header dates (sticky) */}
        <div style={{
          position: "sticky", top: 0, zIndex: 10,
          background: T.surface, borderBottom: `1px solid ${T.border}`,
          height: HEADER_H,
          display: "grid", gridTemplateColumns: `${LABEL_W}px 1fr`,
        }}>
          <div style={{
            borderRight: `1px solid ${T.border}`,
            padding: "10px 14px", display: "flex", alignItems: "center",
            fontSize: FONT.xs.size, fontWeight: 800, color: T.textMuted, letterSpacing: .8, textTransform: "uppercase",
          }}>
            Tâche / Ouvrage
          </div>
          <div style={{ position: "relative", height: HEADER_H }}>
            {/* Ligne mois */}
            <div style={{ display: "flex", height: HEADER_H / 2, borderBottom: `1px solid ${T.border}` }}>
              {monthsHeader.map((m, i) => (
                <div key={i} style={{
                  width: m.span * DAY_PX, padding: "0 8px",
                  display: "flex", alignItems: "center",
                  fontSize: FONT.xs.size, fontWeight: 700, color: T.text,
                  borderRight: `1px solid ${T.border}`,
                }}>
                  {m.label}
                </div>
              ))}
            </div>
            {/* Ligne jours */}
            <div style={{ display: "flex", height: HEADER_H / 2 }}>
              {days.map((d, i) => {
                const today = isoDay(d) === todayISO;
                return (
                  <div key={i} style={{
                    width: DAY_PX, display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 9, fontWeight: today ? 800 : 600,
                    color: today ? acc.accent : T.textMuted,
                    background: today ? acc.bg10 : "transparent",
                    borderRight: `1px solid ${T.border}`,
                  }}>
                    {fmtDay(d)}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sections par lot : en-tête repliable, tâches datées puis non
            planifiées du lot (celles-ci sans barre, ordre chrono métier). */}
        {(() => {
          const els = [];
          let stripe = 0;
          // Cellule label commune (nom + ouvrage + avancement à droite).
          const labelCell = (r, note, clickable) => {
            const av = Math.max(0, Math.min(100, parseInt(r.tache.avancement) || 0));
            return (
              <div onClick={clickable ? () => onClickTache(r.ouvrage.id, r.tache.id) : undefined}
                style={{ padding: "0 10px 0 14px", borderRight: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 8, minWidth: 0, cursor: clickable ? "pointer" : "default" }}>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 1 }}>
                  <div style={{ fontSize: FONT.sm.size, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {nomTache(r.tache) || "(sans nom)"}
                  </div>
                  <div style={{ fontSize: 9, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {libelleOuvrage(r.ouvrage) || "(sans libellé)"}{note || ""}
                  </div>
                </div>
                <InfoBulle contenu={`${av}% réalisé`} T={T}>
                  <span style={{
                    flexShrink: 0, fontSize: 10, fontWeight: 800, minWidth: 32, textAlign: "right",
                    color: av >= 100 ? "#22c55e" : av > 0 ? acc.accent : T.textMuted,
                  }}>
                    {av}%
                  </span>
                </InfoBulle>
              </div>
            );
          };
          const dayGrid = () => days.map((d, i) => {
            const today = isoDay(d) === todayISO;
            return (
              <div key={i} style={{
                position: "absolute", left: i * DAY_PX, top: 0, width: DAY_PX, height: "100%",
                borderRight: `1px solid ${T.border}`,
                background: today ? `color-mix(in srgb, ${acc.accent} 8%, transparent)` : "transparent",
              }}/>
            );
          });
          lotSections.forEach(sec => {
            const lot = sec.lot;
            const isCollapsed = collapsedLots.has(lot.id);
            const total = sec.dated.length + sec.unplanned.length;
            const avLot = avancementSection(sec);
            // En-tête de lot (clic = replier/déplier)
            els.push(
              <div key={`lot-${lot.id}`} onClick={() => toggleLot(lot.id)}
                title={isCollapsed ? "Déplier le lot" : "Replier le lot"}
                style={{
                  display: "grid", gridTemplateColumns: `${LABEL_W}px 1fr`,
                  background: `color-mix(in srgb, ${lot.couleur} 14%, transparent)`,
                  borderTop: `1px solid ${T.border}`,
                  borderBottom: `1px solid ${T.border}`,
                  height: 26, alignItems: "center", cursor: "pointer",
                }}>
                <div style={{ padding: "0 10px 0 14px", borderRight: `1px solid ${T.border}`, height: "100%", display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                  <Icon as={isCollapsed ? ChevronRight : ChevronDown} size={13} color={T.textMuted} style={{ flexShrink: 0 }} />
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: lot.couleur, flexShrink: 0 }}/>
                  <span style={{ fontSize: FONT.xs.size, fontWeight: 800, color: T.text, textTransform: "uppercase", letterSpacing: .5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lot.label}</span>
                  <span style={{ marginLeft: "auto", flexShrink: 0, fontSize: 10, fontWeight: 800, color: avLot >= 100 ? "#22c55e" : T.textSub }}>
                    {avLot}%
                  </span>
                </div>
                <div style={{ padding: "0 10px", fontSize: 10, fontWeight: 700, color: T.textMuted }}>
                  {total} tâche{total > 1 ? "s" : ""}
                  {sec.unplanned.length > 0 ? ` · ${sec.unplanned.length} non planifiée${sec.unplanned.length > 1 ? "s" : ""}` : ""}
                </div>
              </div>
            );
            if (isCollapsed) return;
            // Tâches datées (ou placées d'après les CR)
            sec.dated.forEach(r => {
              // fromCR : la barre couvre la fenêtre réelle premier → dernier
              // CR (jours ouvrés affichés, en glissant au jour ouvré suivant
              // si un CR tombe un week-end) ; sinon date_prevue + durée.
              let startIdx = dayIndex(r.date);
              if (startIdx < 0 && r.fromCR) startIdx = days.findIndex(x => x.getTime() >= r.date.getTime());
              let spanDays;
              if (r.fromCR) {
                let end = days.length - 1;
                while (end > startIdx && days[end].getTime() > r.dateFin.getTime()) end--;
                spanDays = Math.max(1, end - startIdx + 1);
              } else {
                spanDays = Math.min(days.length - Math.max(0, startIdx), dureeJours(r.tache));
              }
              const left = startIdx >= 0 ? startIdx * DAY_PX : 0;
              const widthBar = spanDays * DAY_PX - 4;
              const av = Math.max(0, Math.min(100, parseInt(r.tache.avancement) || 0));
              const barColor = av >= 100 ? "#22c55e" : r.lot.couleur;
              const hr = tacheHeuresReelles(r.tache);
              const dateLbl = r.fromCR
                ? `${r.date.toLocaleDateString("fr-FR")} → ${r.dateFin.toLocaleDateString("fr-FR")} (d'après les comptes rendus — pas de date prévue)`
                : r.date.toLocaleDateString("fr-FR");
              const tooltip = `${nomTache(r.tache) || "(sans nom)"} — ${dateLbl} — ${av}%${r.tache.heures_estimees ? ` — ${hr || 0}h/${r.tache.heures_estimees}h` : ""}`;
              stripe += 1;
              els.push(
                <div key={`row-${r.tache.id}`} style={{
                  display: "grid", gridTemplateColumns: `${LABEL_W}px 1fr`,
                  height: ROW_H, borderBottom: `1px solid ${T.border}`,
                  background: stripe % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)",
                }}>
                  {labelCell(r, r.fromCR ? " · d'après CR" : "", true)}
                  <div style={{ position: "relative", height: ROW_H }}>
                    {dayGrid()}
                    {/* Barre tâche */}
                    {startIdx >= 0 && (
                      <div onClick={() => onClickTache(r.ouvrage.id, r.tache.id)}
                        title={tooltip}
                        style={{
                          position: "absolute", left: left + 2, top: 4, width: Math.max(20, widthBar),
                          height: ROW_H - 8, borderRadius: 5,
                          background: `linear-gradient(to right,
                            color-mix(in srgb, ${barColor} 80%, transparent) 0,
                            color-mix(in srgb, ${barColor} 80%, transparent) ${av}%,
                            color-mix(in srgb, ${barColor} 30%, transparent) ${av}%,
                            color-mix(in srgb, ${barColor} 30%, transparent) 100%)`,
                          border: r.fromCR ? `1.5px dashed ${barColor}` : `1px solid ${barColor}`,
                          color: "#000", fontSize: 10, fontWeight: 800,
                          display: "flex", alignItems: "center", padding: "0 8px",
                          cursor: "pointer", overflow: "hidden",
                          boxShadow: `0 2px 4px color-mix(in srgb, ${barColor} 30%, transparent)`,
                        }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {nomTache(r.tache) || ""} {av > 0 ? `· ${av}%` : ""}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            });
            // Tâches non planifiées du lot (pas de date, pas de CR)
            sec.unplanned.forEach(r => {
              stripe += 1;
              els.push(
                <div key={`unp-${r.tache.id}`} style={{
                  display: "grid", gridTemplateColumns: `${LABEL_W}px 1fr`,
                  height: ROW_H, borderBottom: `1px solid ${T.border}`,
                  background: stripe % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)",
                  opacity: .6,
                }}>
                  {labelCell(r, " · non planifiée", true)}
                  <div onClick={() => onClickTache(r.ouvrage.id, r.tache.id)}
                    style={{ position: "relative", height: ROW_H, cursor: "pointer" }}>
                    {dayGrid()}
                    <div style={{ position: "sticky", left: LABEL_W + 14, display: "inline-flex", alignItems: "center", height: "100%", paddingLeft: 14, fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic", whiteSpace: "nowrap" }}>
                      Non planifiée — clique pour planifier
                    </div>
                  </div>
                </div>
              );
            });
          });
          return els;
        })()}

        {/* Jalons : repères verticaux datés (issus de la vue Chronologique) */}
        {(jalons || []).some(j => j.date) && (() => {
          const xForDate = (d) => {
            if (!d) return null;
            let idx = dayIndex(d);
            if (idx < 0) idx = days.findIndex(x => x.getTime() >= d.getTime());
            return idx < 0 ? null : idx * DAY_PX;
          };
          const col = "#f5a623";
          return (
            <div style={{ position: "absolute", left: LABEL_W, top: HEADER_H, width: totalWidth, bottom: 0, pointerEvents: "none", zIndex: 6 }}>
              {jalons.filter(j => j.date).map((j, i) => {
                const x = xForDate(parseDate(j.date));
                if (x == null) return null;
                return (
                  <div key={j.id} style={{ position: "absolute", left: x, top: 0, bottom: 0 }}>
                    <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, borderLeft: `2px dashed ${col}` }} />
                    <div style={{
                      position: "absolute", left: 3, top: 2 + (i % 4) * 16, whiteSpace: "nowrap",
                      display: "inline-flex", alignItems: "center", gap: 3,
                      background: col, color: "#000", fontSize: 9, fontWeight: 800,
                      padding: "1px 6px", borderRadius: 4, boxShadow: "0 1px 3px rgba(0,0,0,.3)",
                    }}>
                      ⚑ {j.nom || "Jalon"}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    </div>
  );
}

// ─── KPI compact (footer phasage v2) ──────────────────────────────────────────
// Chantier sous-traité (tâche 4) : saisie du % d'un ouvrage — curseur et
// champ chiffré. Le curseur enregistre en continu (la sauvegarde du phasage
// regroupe les mouvements) ; le champ chiffré à la sortie ou sur Entrée.
// La valeur affichée est l'avancement actuel de l'ouvrage (module de calcul).
function SaisieAvancementSousTraite({ T, accent, valeur, tachesManuelles, date, onDate, onSaisir }) {
  const auj = new Date().toISOString().slice(0, 10);
  const [texte, setTexte] = useState(String(valeur));
  useEffect(() => { setTexte(String(valeur)); }, [valeur]);
  const valider = () => {
    const n = Number(String(texte).replace(",", ".").replace(/[\s%]/g, ""));
    if (texte === "" || !Number.isFinite(n)) { setTexte(String(valeur)); return; }
    onSaisir(n);
  };
  return (
    <div onClick={e => e.stopPropagation()}
      title={tachesManuelles
        ? "Cet ouvrage a des tâches créées à la main : le % saisi leur est appliqué à toutes (rien n'est supprimé)."
        : "Avancement réalisé par le sous-traitant sur cet ouvrage"}
      style={{ display: "flex", alignItems: "center", gap: 8, flexBasis: "100%", order: 10, minWidth: 0 }}>
      <input type="date" value={date || auj} max={auj}
        aria-label="Date de l'avancement"
        title="Date à laquelle cet avancement a été réalisé (journal d'avancement). Choisissez-la avant de bouger le %."
        onChange={e => { if (e.target.value) onDate?.(e.target.value); }}
        style={{ padding: "3px 6px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
          background: T.fieldBg || T.card, color: T.textSub, fontSize: FONT.xs.size, fontFamily: "inherit", outline: "none" }}/>
      <input type="range" min={0} max={100} step={5} value={Math.max(0, Math.min(100, valeur || 0))}
        aria-label="Avancement de l'ouvrage (%)"
        onChange={e => onSaisir(Number(e.target.value))}
        style={{ flex: 1, minWidth: 80, accentColor: accent }}/>
      <input type="number" min={0} max={100} step={1} inputMode="numeric" value={texte}
        aria-label="Avancement de l'ouvrage, en %"
        onChange={e => setTexte(e.target.value)}
        onBlur={valider}
        onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
        style={{ width: 58, padding: "3px 6px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
          background: T.fieldBg || T.card, color: T.text, fontSize: FONT.xs.size, fontWeight: 800,
          fontFamily: "inherit", textAlign: "right", outline: "none" }}/>
      <span style={{ fontSize: FONT.xs.size, fontWeight: 800, color: valeur >= 100 ? "#22c55e" : T.text }}>%</span>
    </div>
  );
}

function KpiBlock({ T, label, value, sub, accent }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
      <div style={{
        fontSize: 9, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase",
        color: T.textMuted,
      }}>
        {label}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
        <span style={{
          fontSize: FONT.sm.size + 2, fontWeight: 800, letterSpacing: -.2,
          color: accent || T.text,
        }}>
          {value}
        </span>
        {sub && (
          <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: accent || T.textMuted }}>
            {sub}
          </span>
        )}
      </div>
    </div>
  );
}

// ─── KPI fusionné : Marge cible + Prime équipe ────────────────────────────────
// ─── Marge probable, lot par lot (étape 2 de la refonte des marges) ─────────
// Tout le contenu vient du module (fin.lots, fin.margeProbable) : coefficient
// appliqué aux heures restantes et sa provenance, dérive en heures et en
// euros. Le conducteur peut neutraliser la dérive d'un lot (×1) avec un
// commentaire obligatoire ; c'est réversible.
function MargesLotsModal({ T, fin, chantierNom, onClose, onNeutraliser }) {
  const [edition, setEdition] = useState(null); // { lotId, texte }
  const lots = fin.lots.filter(l => !l.vide);
  const n1 = (v) => (Math.round((v || 0) * 100) / 100).toLocaleString("fr-FR");
  const signe = (v) => `${v > 0.5 ? "+" : v < -0.5 ? "−" : ""}${eur(Math.abs(v || 0))}`;
  const cell = { padding: "7px 8px", borderBottom: `1px solid ${T.border}`, fontSize: FONT.xs.size + 1, color: T.text, verticalAlign: "top" };
  const th = { ...cell, fontWeight: 800, color: T.textMuted, fontSize: 10, textTransform: "uppercase", letterSpacing: .5, textAlign: "left" };
  return (
    <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 800,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="fenetre-mobile p2-fenetre" onClick={e => e.stopPropagation()}
        style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14,
          width: "min(980px, 100%)", maxHeight: "88vh", overflow: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
        <div className="p2-fenetre-entete" style={{ padding: "16px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 15, color: T.text }}>Marge probable : {fin.margeProbable.valeurTexte}</div>
            <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>
              {chantierNom ? `${chantierNom} · ` : ""}marge à terminaison {fin.margeATerminaison.valeurTexte}, corrigée de la dérive de chaque lot
              {fin.repris ? " · chantier repris" : ""}
            </div>
          </div>
          <button className="p2-fenetre-fermer" aria-label="Fermer" onClick={onClose} style={{ background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", flexShrink: 0 }}><Icon as={X} size={18}/></button>
        </div>
        <div style={{ padding: "8px 20px 16px", overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={th}>Lot</th>
                <th style={th}>Avancement</th>
                <th style={th}>Heures réelles / attendues</th>
                <th style={th}>Dérive</th>
                <th style={th}>Heures restantes prévues → probables</th>
                <th style={th}>Coefficient</th>
                <th style={{ ...th, textAlign: "right" }}>Effet sur la marge</th>
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {lots.map(l => (
                <tr key={l.id}>
                  <td style={{ ...cell, fontWeight: 700 }}>{l.label}</td>
                  <td style={cell}>{n1(l.avancementExact)} %</td>
                  <td style={cell}>{fmtH(l.heuresReelles)} h / {fmtH(l.heuresAttendues)} h</td>
                  <td style={{ ...cell, color: l.ecartHeures > 0.5 ? "#e15a5a" : l.ecartHeures < -0.5 ? "#22c55e" : T.text }}>
                    {l.ecartHeures > 0 ? "+" : ""}{fmtH(l.ecartHeures)} h · {signe(l.ecartEuros)}
                    {l.ratioDeriveExact != null && <span style={{ color: T.textMuted }}> (×{n1(l.ratioDeriveExact)})</span>}
                  </td>
                  <td style={cell}>{fmtH(l.heuresRestantesPrevues)} h → {fmtH(l.heuresRestantesProbables)} h</td>
                  <td style={cell}>
                    <strong>×{n1(l.coefficient)}</strong>
                    <div style={{ color: T.textMuted, fontSize: 10 }}>
                      {LIBELLES_PROVENANCE_COEF[l.provenanceCoefficient]}
                      {l.coefficientPlafonne ? " (plafonnée)" : ""}
                      {l.coefficientPlancher ? ` (×${n1(l.coefficientBrut)} ramenée à ×1)` : ""}
                      {l.nbChantiersHistorique ? ` · ${l.nbChantiersHistorique} chantiers` : ""}
                    </div>
                    {l.neutralisation && (
                      <div style={{ color: T.textSub, fontSize: 10, marginTop: 2 }}>
                        « {l.neutralisation.commentaire} »{l.neutralisation.par ? ` — ${l.neutralisation.par}` : ""}{l.neutralisation.le ? `, ${l.neutralisation.le.split("-").reverse().join("/")}` : ""}
                      </div>
                    )}
                  </td>
                  <td style={{ ...cell, textAlign: "right", fontWeight: 800,
                    color: l.ecartProbableEuros > 0.5 ? "#e15a5a" : l.ecartProbableEuros < -0.5 ? "#22c55e" : T.text }}>
                    {l.ecartProbableEuros > 0.5 ? "− " : l.ecartProbableEuros < -0.5 ? "+ " : ""}{eur(Math.abs(l.ecartProbableEuros))}
                  </td>
                  <td style={{ ...cell, whiteSpace: "nowrap" }}>
                    {l.id === "_orphans" ? null : l.neutralisation ? (
                      <button onClick={() => onNeutraliser(l.id, null)}
                        style={{ fontSize: 11, padding: "4px 8px", borderRadius: 6, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, cursor: "pointer" }}>
                        Rétablir la dérive
                      </button>
                    ) : edition?.lotId === l.id ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 200 }}>
                        <input autoFocus value={edition.texte} placeholder="Pourquoi ? (obligatoire)"
                          onChange={e => setEdition({ lotId: l.id, texte: e.target.value })}
                          style={{ fontSize: 11, padding: "4px 6px", borderRadius: 6, border: `1px solid ${T.border}`, background: T.card, color: T.text }}/>
                        <div style={{ display: "flex", gap: 4 }}>
                          <button disabled={!edition.texte.trim()}
                            onClick={() => { onNeutraliser(l.id, edition.texte.trim()); setEdition(null); }}
                            style={{ fontSize: 11, padding: "4px 8px", borderRadius: 6, border: "none", background: edition.texte.trim() ? "#8b5cf6" : T.border, color: "#fff", cursor: edition.texte.trim() ? "pointer" : "not-allowed" }}>
                            Neutraliser
                          </button>
                          <button onClick={() => setEdition(null)}
                            style={{ fontSize: 11, padding: "4px 8px", borderRadius: 6, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, cursor: "pointer" }}>
                            Annuler
                          </button>
                        </div>
                      </div>
                    ) : (l.provenanceCoefficient !== "aucune" || Math.abs(l.coefficient - 1) > 1e-9) ? (
                      <button onClick={() => setEdition({ lotId: l.id, texte: "" })}
                        title="Ne pas appliquer la dérive de ce lot aux heures restantes (×1), avec un commentaire"
                        style={{ fontSize: 11, padding: "4px 8px", borderRadius: 6, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, cursor: "pointer" }}>
                        Neutraliser…
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 10, fontSize: 10.5, color: T.textMuted, lineHeight: 1.5 }}>
            {fin.margeProbable.formule}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCibleEtPrime({ T, margeCible, margePct, prime, seuilPrime, prixHT }) {
  const cibleAtteinte = margeCible > 0 && prixHT > 0 && margePct >= margeCible;
  const primeAcquise  = prime > 0 && seuilPrime > 0 && prixHT > 0 && margePct >= seuilPrime;
  const line = (label, value, sub, ok) => (
    <div style={{ display: "flex", alignItems: "baseline", gap: 6, justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
        <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: .6, textTransform: "uppercase", color: T.textMuted, minWidth: 38 }}>{label}</span>
        <span style={{ fontSize: FONT.sm.size + 1, fontWeight: 800, color: ok ? "#22c55e" : T.text, letterSpacing: -.2 }}>{value}</span>
      </div>
      {sub && (
        <span style={{ fontSize: 9, fontWeight: 700, color: ok ? "#22c55e" : T.textMuted, whiteSpace: "nowrap" }}>
          {sub}
        </span>
      )}
    </div>
  );
  return (
    <div style={{
      background: T.card, border: `1px solid ${T.border}`,
      borderRadius: RADIUS.md, padding: "10px 12px",
      display: "flex", flexDirection: "column", gap: 6, minWidth: 0,
    }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 6,
        fontSize: 9, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: T.textMuted,
      }}>
        <span style={{
          width: 18, height: 18, borderRadius: 5, flexShrink: 0,
          background: "color-mix(in srgb, #ec4899 18%, transparent)",
          color: "#ec4899",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
        }}>
          <Icon as={Target} size={11} strokeWidth={2.4}/>
        </span>
        Objectifs
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {margeCible > 0 && line(
          "Cible",
          `${margeCible}%`,
          prixHT > 0 ? (cibleAtteinte ? "✓ atteinte" : `+${(margeCible - margePct).toFixed(1)}% à faire`) : null,
          cibleAtteinte,
        )}
        {prime > 0 && line(
          "Prime",
          `${Math.round(prime).toLocaleString("fr-FR")} €`,
          seuilPrime > 0 ? (primeAcquise ? "✓ acquise" : `seuil ${seuilPrime}%`) : null,
          primeAcquise,
        )}
      </div>
    </div>
  );
}

// ─── Répartition en % des tâches d'un ouvrage (29/10/2026) ────────────────────
// Les % des tâches d'origine devis se partagent les heures prévues de
// l'ouvrage : ils doivent faire exactement 100 %. « Enregistrer » ne s'active
// qu'à 100 % ; deux corrections d'un clic. Les tâches hors devis, ajoutées en
// cours de chantier et de reprise sont hors de ce total (non listées).
function RepartitionPourcentages({ ouvrage, nomOuvrage, onEnregistrer, onClose, T, accent }) {
  // Téléphone (tâche 5) : bouton Fermer dans l'en-tête, comme les autres
  // fenêtres ; même action que « Annuler ». Ordinateur inchangé.
  const isMobile = useIsMobile();
  const [lignes, setLignes] = useState(() => lignesRepartition(ouvrage));
  const v = verifierRepartition(lignes);
  const H = parseFloat(ouvrage?.heures_devis) || 0;
  const fmtP = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
  const btn = { padding: "7px 12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: "transparent",
    color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer" };
  return (
    <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 710,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(4px)" }}>
      <div className="fenetre-mobile p2-fenetre" onClick={e => e.stopPropagation()} style={{ background: T.modal || T.surface, borderRadius: RADIUS.xl,
        border: `1px solid ${T.border}`, width: "100%", maxWidth: 560, boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
        display: "flex", flexDirection: "column", maxHeight: "90vh" }}>
        <div className="p2-fenetre-entete" style={{ padding: "14px 20px", borderBottom: `1px solid ${T.border}` }}>
          {isMobile ? (
            <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0, fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>Répartition en % — {nomOuvrage}</div>
              <button type="button" onClick={onClose} aria-label="Fermer" className="p2-fenetre-fermer"
                style={{ background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", padding: 0, flexShrink: 0 }}>
                <Icon as={X} size={20}/>
              </button>
            </div>
          ) : (
          <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>Répartition en % — {nomOuvrage}</div>
          )}
          <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 3 }}>
            Les heures prévues de l'ouvrage{H > 0 ? ` (${fmtP(H)} h)` : ""} se partagent entre ses tâches selon ces %. Le total doit faire exactement 100 %.
            Les tâches hors devis, ajoutées en cours de chantier ou de reprise n'en font pas partie.
          </div>
        </div>
        <div className="p2-fenetre-corps" style={{ padding: "14px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
          {lignes.map((l, i) => (
            <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0, fontSize: FONT.sm.size, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={l.nom}>{l.nom}</div>
              <InputNombre min="0" max="100" valeur={l.ratio ?? ""}
                onValeur={n => setLignes(ls => ls.map((x, k) => (k === i ? { ...x, ratio: n > 0 ? n : null } : x)))}
                placeholder="—" style={{ ...modalInp(T), width: 90, textAlign: "right" }}/>
              <span style={{ fontSize: FONT.xs.size, color: T.textMuted, width: 70, textAlign: "right" }}>
                {H > 0 && l.ratio ? `${fmtP(H * l.ratio / 100)} h` : ""}
              </span>
            </div>
          ))}
          <div style={{ marginTop: 6, fontSize: FONT.sm.size, fontWeight: 800, color: v.ok ? "#22c55e" : "#e15a5a" }}>
            Total : {fmtP(v.total)} %{v.ok ? "" : v.ecart > 0 ? ` — il manque ${fmtP(v.ecart)} %` : ` — ${fmtP(-v.ecart)} % de trop`}
          </div>
        </div>
        <div className="p2-fenetre-actions" style={{ padding: "12px 20px", borderTop: `1px solid ${T.border}`, display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" style={btn} disabled={v.ok} onClick={() => setLignes(ajusterDerniere)}
            title="La dernière tâche qui a un % absorbe l'écart">Ajuster la dernière tâche</button>
          <button type="button" style={btn} disabled={v.ok} onClick={() => setLignes(repartirEcart)}
            title="L'écart est réparti entre toutes les tâches au prorata de leur %">Répartir l'écart</button>
          <button type="button" style={btn} onClick={onClose}>Annuler</button>
          <button type="button" disabled={!v.ok} onClick={() => { if (onEnregistrer(lignes)) onClose(); }}
            title={v.ok ? "" : "Le total doit faire exactement 100 %"}
            style={{ ...btn, border: "none", background: v.ok ? accent : T.border, color: "#000", fontWeight: 800, cursor: v.ok ? "pointer" : "not-allowed", opacity: v.ok ? 1 : 0.6 }}>
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── KPI Card (variante visuelle avec icône) ──────────────────────────────────
// ─── Composants modale d'édition ───────────────────────────────────────────────
const modalInp = (T) => ({
  width: "100%", boxSizing: "border-box", padding: "9px 12px", borderRadius: RADIUS.md,
  border: `1px solid ${T.border}`, background: T.fieldBg || T.card,
  color: T.text, fontSize: FONT.sm.size, fontFamily: "inherit", outline: "none",
});
function ModalField({ label, children }) {
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: .8, textTransform: "uppercase", marginBottom: 5, opacity: .65 }}>{label}</div>
      {children}
    </div>
  );
}
function ItemEditModal({ title, color, T, accent, onClose, onDelete, children }) {
  return (
    <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={onClose} style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 700,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      backdropFilter: "blur(4px)",
    }}>
      <div className="fenetre-mobile p2-fenetre" onClick={e => e.stopPropagation()} style={{
        background: T.modal || T.surface, borderRadius: RADIUS.xl,
        border: `1px solid ${T.border}`, borderLeft: `5px solid ${color}`,
        width: "100%", maxWidth: 560,
        boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
        display: "flex", flexDirection: "column", maxHeight: "90vh",
      }}>
        <div className="p2-fenetre-entete" style={{ padding: "14px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 30, height: 30, borderRadius: RADIUS.md, flexShrink: 0,
            background: `color-mix(in srgb, ${color} 20%, transparent)`,
            color: color, display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <Icon as={Pencil} size={14}/>
          </div>
          <div style={{ flex: 1, fontSize: FONT.md.size, fontWeight: 800, color: T.text, letterSpacing: -.2 }}>{title}</div>
          <button className="p2-fenetre-fermer" onClick={onClose} title="Fermer" style={{
            background: "transparent", border: "none", color: T.textMuted, cursor: "pointer",
            padding: 6, borderRadius: RADIUS.sm, display: "inline-flex", alignItems: "center",
          }}><Icon as={X} size={18}/></button>
        </div>
        <div className="p2-fenetre-corps" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12, overflowY: "auto" }}>
          {children}
        </div>
        <div className="p2-fenetre-actions" style={{ padding: "12px 20px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: onDelete ? "space-between" : "flex-end", gap: 10 }}>
          {onDelete && (
            <button onClick={onDelete} style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "8px 14px", borderRadius: RADIUS.md,
              border: "1px solid rgba(225,90,90,0.3)", background: "transparent", color: "#e15a5a",
              fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
            }}>
              <Icon as={Trash2} size={13}/>
              Supprimer
            </button>
          )}
          <button onClick={onClose} style={{
            padding: "8px 18px", borderRadius: RADIUS.md, border: "none",
            background: accent, color: "#000",
            fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
          }}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modale d'import devis ────────────────────────────────────────────────────
function ImportDevisModal({ state, lots, bibliotheque = [], T, accent, accentBorder, accentBg10, onUpdateItem, onToggleAll, onClose, onConfirm }) {
  const { items, unknownLotHeaders, parsing, error } = state;
  // Groupe les items par lot pour l'affichage
  const groups = (() => {
    const map = new Map();
    items.forEach(it => {
      const k = it.lot_id || "_orphans";
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(it);
    });
    return Array.from(map.entries());
  })();
  const nbSel       = items.filter(i => i.selectionne).length;
  const nbMatchCode = items.filter(i => i.matchBy === "code").length;
  const nbMatchLbl  = items.filter(i => i.matchBy === "libelle").length;
  const nbMatchMan  = items.filter(i => i.matchBy === "manuel").length;
  // Lignes reconnues comme appartenant à un ouvrage ARCHIVÉ : rattachées
  // quand même, mais à vérifier avant import.
  const nbMatchArchive = items.filter(i => i.matchArchive).length;

  // Bibliothèque triée par libellé pour le sélecteur de liaison manuelle
  const biblioSorted = [...bibliotheque].sort((a, b) =>
    (a.libelle || "").localeCompare(b.libelle || "", "fr"));

  // Lie (ou délie) manuellement un ouvrage importé à une fiche biblio.
  // Tout le reste (tâches, matériaux, cadence) est recalculé depuis it.match
  // au moment de la confirmation → il suffit de mettre à jour match/unite.
  const linkBiblio = (key, bid, prevUnite) => {
    if (!bid) { onUpdateItem(key, { match: null, matchBy: null, score: 0 }); return; }
    const b = biblioSorted.find(x => String(x.id) === String(bid));
    if (!b) return;
    onUpdateItem(key, { match: b, matchBy: "manuel", score: 1, unite: b.unite || prevUnite || "U" });
  };

  const lotLabel = (id) => id === "_orphans" ? "Sans lot" : (lots.find(l => l.id === id)?.label || id);
  const lotCouleur = (id) => id === "_orphans" ? T.textMuted : (lots.find(l => l.id === id)?.couleur || T.textMuted);

  const inp = {
    padding: "5px 8px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
    background: T.fieldBg || T.card, color: T.text, fontSize: FONT.xs.size + 1,
    fontFamily: "inherit", outline: "none",
  };

  return (
    <div className="fenetre-mobile-fond p2-fenetre-fond" onClick={onClose} style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 600,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      backdropFilter: "blur(4px)",
    }}>
      <div className="fenetre-mobile p2-fenetre" onClick={e => e.stopPropagation()} style={{
        background: T.modal || T.surface, borderRadius: RADIUS.xl, border: `1px solid ${T.border}`,
        width: "100%", maxWidth: 980, maxHeight: "92vh",
        display: "flex", flexDirection: "column", boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
      }}>
        {/* Header */}
        <div className="p2-fenetre-entete" style={{ padding: "16px 22px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          <div style={{ width: 34, height: 34, borderRadius: RADIUS.md, background: accentBg10, color: accent, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon as={FileSpreadsheet} size={17}/>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: FONT.md.size + 1, fontWeight: 800, color: T.text, letterSpacing: -.2 }}>Importer un devis</div>
            <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, marginTop: 2 }}>
              {parsing ? "Analyse en cours…"
                : error ? "Erreur"
                : `${items.length} ouvrage${items.length > 1 ? "s" : ""} détecté${items.length > 1 ? "s" : ""} · ${nbMatchCode} par code · ${nbMatchLbl} par similarité${nbMatchMan > 0 ? ` · ${nbMatchMan} manuel${nbMatchMan > 1 ? "s" : ""}` : ""}${nbMatchArchive > 0 ? ` · ${nbMatchArchive} sur ouvrage archivé` : ""}${state.erreurChiffrage ? ` · chiffrage du chantier illisible (${state.erreurChiffrage}) : ajustements non repris` : ""} · ${nbSel} sélectionné${nbSel > 1 ? "s" : ""}`}
            </div>
          </div>
          <button className="p2-fenetre-fermer" onClick={onClose} title="Fermer" style={{
            background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", padding: 6,
            borderRadius: RADIUS.sm, display: "inline-flex", alignItems: "center",
          }}><Icon as={X} size={18}/></button>
        </div>

        {/* Body */}
        <div className="p2-fenetre-corps" style={{ flex: 1, overflowY: "auto", padding: "16px 22px" }}>
          {parsing ? (
            <div style={{ padding: 60, textAlign: "center", color: T.textMuted }}>Lecture du fichier…</div>
          ) : error ? (
            <div style={{ padding: 16, borderRadius: RADIUS.md, background: "rgba(225,90,90,0.10)", border: "1px solid rgba(225,90,90,0.3)", color: "#e15a5a", fontSize: FONT.sm.size }}>
              <Icon as={AlertTriangle} size={14} style={{ verticalAlign: "middle", marginRight: 6 }}/>
              {error}
            </div>
          ) : items.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: T.textMuted, fontSize: FONT.sm.size }}>
              Aucun ouvrage détecté dans ce fichier.
              {unknownLotHeaders.length > 0 && (
                <div style={{ marginTop: 12, fontSize: FONT.xs.size + 1, color: T.textSub }}>
                  En-têtes potentiels trouvés : {unknownLotHeaders.slice(0, 5).join(" · ")}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Actions globales */}
              <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
                <button onClick={() => onToggleAll(true)} style={{
                  padding: "5px 12px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
                  background: "transparent", color: T.textSub, fontSize: FONT.xs.size + 1, cursor: "pointer", fontFamily: "inherit",
                }}>Tout cocher</button>
                <button onClick={() => onToggleAll(false)} style={{
                  padding: "5px 12px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
                  background: "transparent", color: T.textSub, fontSize: FONT.xs.size + 1, cursor: "pointer", fontFamily: "inherit",
                }}>Tout décocher</button>
                {unknownLotHeaders.length > 0 && (
                  <span style={{ marginLeft: "auto", fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>
                    {unknownLotHeaders.length} en-tête{unknownLotHeaders.length > 1 ? "s" : ""} non reconnu{unknownLotHeaders.length > 1 ? "s" : ""}
                  </span>
                )}
              </div>

              {/* Liste groupée par lot */}
              {groups.map(([lotId, lotItems]) => (
                <div key={lotId} style={{ marginBottom: 16 }}>
                  <div style={{
                    display: "flex", alignItems: "center", gap: 8,
                    padding: "6px 10px", marginBottom: 4,
                    background: T.card, borderRadius: RADIUS.sm,
                  }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: lotCouleur(lotId), flexShrink: 0 }}/>
                    <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: T.text, letterSpacing: .5, textTransform: "uppercase" }}>
                      {lotLabel(lotId)}
                    </span>
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: "1px 7px",
                      borderRadius: RADIUS.pill, background: T.surface, color: T.textMuted,
                    }}>{lotItems.length}</span>
                  </div>
                  {lotItems.map(it => (
                    <div key={it._key} className="p2-import-ligne" style={{
                      display: "grid",
                      gridTemplateColumns: "24px minmax(0, 1fr) 70px 70px 80px 110px",
                      gap: 8, alignItems: "center",
                      padding: "8px 10px",
                      borderBottom: `1px solid ${T.border}`,
                      opacity: it.selectionne ? 1 : .45,
                    }}>
                      <input type="checkbox" checked={it.selectionne}
                        onChange={e => onUpdateItem(it._key, { selectionne: e.target.checked })}
                        style={{ cursor: "pointer", accentColor: accent }}/>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: FONT.sm.size, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {it.libelle}
                        </div>
                        <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 2, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          {it.match ? (
                            <>
                              <Icon as={it.matchBy === "manuel" ? Link2 : Check} size={10}
                                color={it.matchBy === "code" ? "#22c55e" : it.matchBy === "manuel" ? accent : "#5b8af5"}/>
                              <span>
                                {it.matchBy === "code"
                                  ? <>Match par <strong>code</strong> ({it.code})</>
                                  : it.matchBy === "manuel"
                                    ? <>Lié <strong>manuellement</strong></>
                                    : <>Match par similarité ({Math.round(it.score * 100)}%)</>}
                                {" · "}{(it.match.sous_taches || []).length} sous-tâche{(it.match.sous_taches || []).length > 1 ? "s" : ""}
                              </span>
                              {/* L'ouvrage reconnu est archivé : la ligne reste
                                  rattachée à LUI (c'est le bon ouvrage), mais on
                                  le dit — c'est l'utilisateur qui tranche. */}
                              {it.matchArchive && (
                                <span title="Cet ouvrage a été archivé : il n'est plus proposé à l'ajout, mais la ligne a bien été reconnue comme étant la sienne. Vérifiez que c'est ce que vous voulez avant d'importer."
                                  style={{ display: "inline-flex", alignItems: "center", gap: 4,
                                    fontSize: FONT.xs.size, fontWeight: 700, color: "#f5a623",
                                    background: "rgba(245,166,35,.10)", border: "1px solid rgba(245,166,35,.32)",
                                    padding: "1px 7px", borderRadius: RADIUS.pill }}>
                                  <Icon as={AlertTriangle} size={9}/>
                                  Ouvrage archivé — vérifiez avant d'importer
                                </span>
                              )}
                              {/* Ligne ajustée dans le Chiffrage (heures, matériaux) :
                                  ses valeurs remplacent celles de la bibliothèque. */}
                              {(() => {
                                const aj = ajustementPourImport({ bibliothequeId: it.match.id, libelle: it.libelle, quantite: it.quantite }, state.lignesChiffrage || []);
                                if (aj.statut === "ajustee") return (
                                  <span title={`Cette ligne a été ajustée dans le Chiffrage : ses heures et ses matériaux sont repris à la place de ceux de la bibliothèque.\n${(aj.resume || []).join("\n")}`}
                                    style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size, fontWeight: 700, color: "#4db8ff",
                                      background: "rgba(77,184,255,.10)", border: "1px solid rgba(77,184,255,.32)", padding: "1px 7px", borderRadius: RADIUS.pill }}>
                                    <Icon as={Check} size={9}/> Ajusté au chiffrage : {String(aj.heuresUnitaires).replace(".", ",")} h / unité
                                  </span>
                                );
                                if (aj.statut === "ambigu") return (
                                  <span title={`${aj.nb} lignes du chiffrage correspondent à cet ouvrage avec des ajustements différents, et le texte ou la quantité ne permettent pas de savoir laquelle est la bonne. Les heures et matériaux de la bibliothèque sont utilisés.`}
                                    style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size, fontWeight: 700, color: "#f5a623",
                                      background: "rgba(245,166,35,.10)", border: "1px solid rgba(245,166,35,.32)", padding: "1px 7px", borderRadius: RADIUS.pill }}>
                                    <Icon as={AlertTriangle} size={9}/> Ajustement du chiffrage non repris (plusieurs lignes possibles) — bibliothèque utilisée
                                  </span>
                                );
                                return null;
                              })()}
                            </>
                          ) : (
                            <span style={{ fontStyle: "italic" }}>
                              {it.code ? `Code ${it.code} inconnu en biblio — créé sans tâches` : "Pas de match biblio — créé sans tâches"}
                            </span>
                          )}
                          {/* Liaison manuelle à une fiche de la bibliothèque */}
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Icon as={Link2} size={10} color={T.textMuted}/>
                            <select value={it.match?.id ?? ""}
                              onChange={e => linkBiblio(it._key, e.target.value, it.unite)}
                              title="Lier manuellement cet ouvrage à une fiche de la bibliothèque"
                              style={{
                                ...inp, padding: "2px 4px", fontSize: FONT.xs.size,
                                cursor: "pointer", maxWidth: 220,
                                borderColor: it.matchBy === "manuel" ? accent : T.border,
                              }}>
                              <option value="">{it.match ? "— Délier —" : "Lier à la biblio…"}</option>
                              {biblioSorted.map(b => (
                                <option key={b.id} value={b.id}>{b.libelle}</option>
                              ))}
                            </select>
                          </span>
                        </div>
                      </div>
                      <InputNombre valeur={it.heures ?? ""}
                        onValeur={n => onUpdateItem(it._key, { heures: n })}
                        placeholder="h" style={{ ...inp, textAlign: "right" }}/>
                      <InputNombre valeur={it.quantite ?? ""}
                        onValeur={n => onUpdateItem(it._key, { quantite: n })}
                        placeholder="qté" style={{ ...inp, textAlign: "right" }}/>
                      <InputNombre valeur={it.prix_ht ?? ""}
                        onValeur={n => onUpdateItem(it._key, { prix_ht: n })}
                        placeholder="€ HT" style={{ ...inp, textAlign: "right" }}/>
                      <select value={it.lot_id || ""}
                        onChange={e => onUpdateItem(it._key, { lot_id: e.target.value || null })}
                        style={{ ...inp, cursor: "pointer" }}>
                        <option value="">Sans lot</option>
                        {lots.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p2-fenetre-actions" style={{ padding: "14px 22px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}>
            {!parsing && !error && items.length > 0 && `${nbSel} ouvrage${nbSel > 1 ? "s" : ""} à importer`}
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={onClose} style={{
              padding: "9px 18px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
              background: "transparent", color: T.textSub, fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer",
            }}>Annuler</button>
            <button onClick={onConfirm} disabled={parsing || !!error || nbSel === 0}
              style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                padding: "9px 18px", borderRadius: RADIUS.md, border: "none",
                background: (parsing || !!error || nbSel === 0) ? T.border : accent,
                color: (parsing || !!error || nbSel === 0) ? T.textMuted : "#000",
                fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                cursor: (parsing || !!error || nbSel === 0) ? "default" : "pointer",
              }}>
              <Icon as={Check} size={13}/>
              Importer {nbSel > 0 ? `(${nbSel})` : ""}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default PagePhasageV2;
