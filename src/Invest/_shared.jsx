import React, { useState, useEffect, useRef, useCallback, useImperativeHandle, useMemo } from "react";
import { supabase } from "../supabase";
import {
  ROLES_EXTERNES_INVEST, ANNUAIRE_VIDE, indexerAnnuaire, normaliserCleAnnuaire,
  emailPourResponsable, responsablesInvest, estUtilisateurCourant,
} from "./annuaire.mjs";
// Formateurs et petits utilitaires du tableau de bord : définis dans un module
// .mjs pour que la veille du matin (Node, CommonJS) les charge sans le build.
// Réexportés plus bas — l'interface continue de les importer depuis _shared.
import {
  isoDate, normTxt, fmtDashboardEur, fmtDashboardPct, safeDate, daysBetween,
  getClientName, getBienLabel, getBienScore,
} from "./tableauBord.mjs";
import { LOGO_GROUPE_SYMBOLE, LOGO_INVEST_H, LOGO_INVEST_V, FONT, RADIUS, SPACING, SEMANTIC, getBranchAccent, MARQUE } from "../constants";
import { Icon, InputNombre } from "../ui";
import { loadAccessConfig, canAccess as canAccessInvest, ROLE_PAGES_DEFAULT_INVEST, PAGES_INVEST } from "../access";
import { OngletAcces } from "../Renovation/Admin";
// Constantes et outils du Simulateur : déplacés tels quels dans un module pur
// (moteur de calcul unique, Opportunités investisseurs tâche 2), réexportés ici.
import { GESTION_PRICES, DEFAULT_LOTS, BUDGET_SECTIONS, pmt, actLots, initBudgetState } from "./calcul/calculOperation";
import { construireHtmlFicheClientInvestisseur } from "./ficheClientInvestisseur";
import {
  GOOGLE_DRIVE_API_KEY, GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_APP_ID, GOOGLE_DRIVE_SCOPE, getGoogleDriveConfig,
  GOOGLE_DRIVE_SCRIPT_PROMISES, loadExternalScriptOnce, ensureGoogleDriveLibrariesLoaded, demanderJetonGoogle, explicationDriveNonPret,
} from "./googleDrive";
import {
  LayoutDashboard, Users, Building2, BarChart3, Settings, Plus, Trash2,
  Pencil, ChevronRight, ChevronLeft, Search, RefreshCw, Save, Download,
  X, Check, Phone, Calendar, MessageSquare, FileText, Mail, Home,
  TrendingUp, Wallet, Euro, MapPin, ExternalLink, Filter, ArrowLeft,
  Lock, AlertTriangle, ChevronDown, ChevronUp, Eye, Image as ImageIcon,
  Upload, Copy, Sparkles, Sun, Moon, LogOut, LayoutGrid, Send, Phone as PhoneIcon,
  Handshake, Bell, Briefcase, Hammer,
} from "lucide-react";


// Accent officiel Profero Invest (bleu)
const INVEST_ACC = getBranchAccent("invest");

// Page ajoutée au contrôle d'accès Invest.
// On étend les constantes importées depuis ./access pour que la page
// “Dashboard Financier” apparaisse dans l'admin des accès et puisse être
// cochée/décochée par rôle comme les autres pages.
if (Array.isArray(PAGES_INVEST) && !PAGES_INVEST.some(p => p.id === "finance")) {
  const adminIndex = PAGES_INVEST.findIndex(p => p.id === "admin");
  const financePage = { id: "finance", label: "Dashboard Financier" };
  if (adminIndex >= 0) PAGES_INVEST.splice(adminIndex, 0, financePage);
  else PAGES_INVEST.push(financePage);
}
Object.keys(ROLE_PAGES_DEFAULT_INVEST || {}).forEach(roleKey => {
  const pages = ROLE_PAGES_DEFAULT_INVEST[roleKey];
  if (!Array.isArray(pages) || pages.includes("finance")) return;
  // Par défaut, on donne l'accès finance aux rôles qui avaient déjà accès
  // au pilotage global ou au simulateur. Ensuite l'admin peut l'ajuster.
  if (pages.includes("admin") || pages.includes("dashboard") || pages.includes("simulateur")) {
    const adminIndex = pages.indexOf("admin");
    if (adminIndex >= 0) pages.splice(adminIndex, 0, "finance");
    else pages.push("finance");
  }
});



if (Array.isArray(PAGES_INVEST) && !PAGES_INVEST.some(p => p.id === "suivi_financier")) {
  const financeIndex = PAGES_INVEST.findIndex(p => p.id === "finance");
  const adminIndex = PAGES_INVEST.findIndex(p => p.id === "admin");
  const suiviPage = { id: "suivi_financier", label: "Suivi Financier" };
  if (financeIndex >= 0) PAGES_INVEST.splice(financeIndex + 1, 0, suiviPage);
  else if (adminIndex >= 0) PAGES_INVEST.splice(adminIndex, 0, suiviPage);
  else PAGES_INVEST.push(suiviPage);
}
Object.keys(ROLE_PAGES_DEFAULT_INVEST || {}).forEach(roleKey => {
  const pages = ROLE_PAGES_DEFAULT_INVEST[roleKey];
  if (!Array.isArray(pages) || pages.includes("suivi_financier")) return;
  if (pages.includes("admin") || pages.includes("finance") || pages.includes("dashboard")) {
    const financeIndex = pages.indexOf("finance");
    const adminIndex = pages.indexOf("admin");
    if (financeIndex >= 0) pages.splice(financeIndex + 1, 0, "suivi_financier");
    else if (adminIndex >= 0) pages.splice(adminIndex, 0, "suivi_financier");
    else pages.push("suivi_financier");
  }
});

// Structuration : ce n'était plus une page du menu. C'est un onglet de la fiche client du CRM,
// visible pour les clients cochés « sujet de structuration ». "structuration" reste dans NAV_TABS
// uniquement pour que les anciens liens (tableau de bord, notifications) soient redirigés vers la fiche client.

// ─── CONSTANTES ───────────────────────────────────────────────────────────────
const LOT_TYPES  = ["Sélectionner","Studio","T1","T2","T3","T4","T5","T6","Commerce"];
const NIVEAUX    = ["RDC","R+1","R+2","R+3","R+4","Autre"];
const COMP_FISCA = [
  ["Taux imposition bénéfice","15% / 25%","TMI foyer","0% si amortissement"],
  ["Amortissement du bien","✅ Oui","❌ Non","✅ Oui"],
  ["Amortissement travaux","✅ Oui","❌ Non","✅ Oui"],
  ["Plus-value cession","IS sur +value","Exo 30 ans (IR)","IR / flat tax"],
  ["Déficit foncier","Non applicable","✅ 10 700 €/an","Reportable BIC"],
  ["Recommandé CF positif","✅ Oui","⚠️ Attention TMI","✅ Oui"],
];

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const fmt = (v) => (v===null||v===undefined||isNaN(v)) ? "—" : new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0}).format(v)+" €";
const fmtPct = (v) => isNaN(v) ? "—" : (v*100).toFixed(1)+" %";
const fmtMois = (v) => isNaN(v) ? "—" : v.toFixed(1)+" mois";


function openFicheClientInvestisseurPDF(data = {}) {
  const win = window.open("", "_blank", "width=980,height=780");
  if (!win) { alert("Autorisez les pop-ups."); return; }
  // HTML construit par un module pur (vérifié par verif-invest-correctifs-t4) ;
  // ici, seulement la date du jour et l'ouverture de la fenêtre.
  const dateEdition = data.dateEdition || new Date().toLocaleDateString("fr-FR", { day:"2-digit", month:"2-digit", year:"numeric" });
  // Logo en URL absolue : la fenêtre ouverte est vide (about:blank), un chemin
  // relatif n'y serait pas toujours résolu.
  const logoUrl = `${window.location.origin}${LOGO_GROUPE_SYMBOLE}`;
  win.document.write(construireHtmlFicheClientInvestisseur({ ...data, dateEdition, logoUrl }));
  win.document.close();
}


// ─── THÈMES INVEST ────────────────────────────────────────────────────────────
// Aligné sur Profero Rénovation (THEMES.dark / THEMES.light dans constants.js)
// pour cohérence visuelle, avec l'accent bleu Profero Invest comme différence.
// Thèmes Invest : direction artistique du groupe (www.groupe-profero.com) — bleu nuit et or.
// Sombre = fonds bleu nuit, texte crème, accents or. Clair = fonds crème/blanc, texte encre, menu bleu nuit.
const THEMES_INV = {
  dark: {
    bg:        MARQUE.marine900,
    surface:   MARQUE.marine850,
    card:      MARQUE.marine850,        // .inv-card et .inv-kpi utilisent T.card : visibles, jamais transparentes
    cardHover: "rgba(214,168,76,0.07)",
    cardActive:"rgba(214,168,76,0.12)",
    border:    "rgba(255,255,255,0.09)",
    borderHover: INVEST_ACC.border,
    rowBorder: "rgba(255,255,255,0.06)",
    text:      "#f7f1e5",
    textSub:   "rgba(247,241,229,0.74)",
    textMuted: "#8f9bb3",
    accent:       INVEST_ACC.accent,
    accentHover:  INVEST_ACC.accentLight,
    accentBg:     INVEST_ACC.bg10,
    accentBg20:   INVEST_ACC.bg20,
    accentBorder: INVEST_ACC.border,
    onAccent:     INVEST_ACC.onAccent,
    sidebar:   MARQUE.marine950,
    sidebarBorder: "rgba(214,168,76,0.16)",
    sectionHd: "rgba(255,255,255,0.03)",
    tabNav:    "#0a1a31",
    input:        "rgba(255,255,255,0.05)",
    inputBorder:  "rgba(255,255,255,0.12)",
    inputBorderHover: INVEST_ACC.border,
    scrollThumb: "#2a3f63",
    shadowSm:  "0 1px 2px rgba(0,0,0,0.35)",
    shadowMd:  "0 4px 12px rgba(0,0,0,0.30)",
  },
  light: {
    bg:        MARQUE.creme,
    surface:   "#ffffff",
    card:      "#ffffff",
    cardHover: "rgba(184,135,44,0.07)",
    cardActive:"rgba(184,135,44,0.12)",
    border:    "rgba(15,23,42,0.12)",
    borderHover: "rgba(184,135,44,0.45)",
    rowBorder: "rgba(15,23,42,0.07)",
    text:      MARQUE.encre,
    textSub:   "#475467",
    textMuted: MARQUE.discret,
    accent:       INVEST_ACC.accentDark,        // or foncé : lisible sur fond clair
    accentHover:  "#9a6f20",
    accentBg:     "rgba(184,135,44,0.10)",
    accentBg20:   "rgba(184,135,44,0.20)",
    accentBorder: "rgba(184,135,44,0.40)",
    onAccent:     MARQUE.marine900,
    sidebar:   MARQUE.marine900,
    sidebarBorder: "rgba(214,168,76,0.18)",
    sectionHd: "rgba(15,23,42,0.03)",
    tabNav:    "#ffffff",
    input:        "rgba(15,23,42,0.04)",
    inputBorder:  "rgba(15,23,42,0.14)",
    inputBorderHover: "rgba(184,135,44,0.45)",
    scrollThumb: "#c9bfa9",
    shadowSm:  "0 1px 2px rgba(15,23,42,0.07)",
    shadowMd:  "0 4px 12px rgba(15,23,42,0.10)",
  },
};

// ─── CSS INVEST — aligné sur le design system Profero ─────────────────────────
// Toutes les valeurs (rayons, fontes, spacings) viennent des constantes
// partagées FONT/RADIUS/SPACING/SEMANTIC pour rester cohérent avec le reste
// de l'appli. Les noms de classes (.inv-*) sont conservés pour ne pas casser
// la compatibilité du JSX existant.
const SU = SEMANTIC.success.color;     // vert
const WA = SEMANTIC.warning.color;     // orange
const DA = SEMANTIC.danger.color;      // rouge
const IN = SEMANTIC.info.color;        // bleu info (utilisé pour le régime IS)

const getCSS = (T) => `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=DM+Mono:wght@400;500&display=swap');

/* ─── BASE ─────────────────────────────────────────────────────────────── */
.inv{font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;background:${T.bg};color:${T.text};font-size:${FONT.base.size}px;max-width:100%;overflow-x:hidden;}
.inv *{box-sizing:border-box;margin:0;padding:0;}
.inv ::-webkit-scrollbar{width:6px;height:6px;}
.inv ::-webkit-scrollbar-thumb{background:${T.scrollThumb};border-radius:${RADIUS.sm}px;}
.inv ::-webkit-scrollbar-track{background:transparent;}

/* ─── CARDS ────────────────────────────────────────────────────────────── */
.inv-card{background:${T.card};border-radius:${RADIUS.xl}px;border:1px solid ${T.border};overflow:hidden;box-shadow:${T.shadowSm};transition:border-color .18s, box-shadow .18s;min-width:0;}
.inv-card:hover{border-color:${T.borderHover};}
.inv-card-hd{background:${T.sectionHd};color:${T.text};padding:${SPACING.md}px ${SPACING.lg}px;font-size:${FONT.xs.size}px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase;display:flex;align-items:center;justify-content:space-between;gap:${SPACING.sm}px;border-bottom:1px solid ${T.border};}
.inv-card-hd.accent{background:${T.accentBg};color:${T.accent};border-bottom-color:${T.accentBorder};}
.inv-card-hd.danger{background:${SEMANTIC.danger.bg};color:${DA};border-bottom-color:${SEMANTIC.danger.border};}
.inv-card-hd.green{background:${SEMANTIC.success.bg};color:${SU};border-bottom-color:${SEMANTIC.success.border};}
/* « blue » est l'en-tête de carte par défaut : il prend l'accent de la marque (or sur bleu nuit) ; le bleu « info » reste réservé aux statuts. */
.inv-card-hd.blue{background:${T.accentBg};color:${T.accent};border-bottom-color:${T.accentBorder};}
.inv-card-hd.info{background:${SEMANTIC.info.bg};color:${IN};border-bottom-color:${SEMANTIC.info.border};}
.inv-card-hd.mid{background:rgba(168,85,247,0.10);color:#c084fc;border-bottom-color:rgba(168,85,247,0.25);}
.inv-card-hd.gold{background:${T.accentBg};color:${T.accent};border-bottom-color:${T.accentBorder};}
.inv-card-bd{padding:${SPACING.md+2}px ${SPACING.lg}px;}

/* ─── ROWS ─────────────────────────────────────────────────────────────── */
.inv-row{display:grid;grid-template-columns:1fr auto;align-items:center;padding:${SPACING.sm-1}px 0;border-bottom:1px solid ${T.rowBorder};gap:${SPACING.md}px;}
.inv-row:last-child{border-bottom:none;}
.inv-row.total{border-top:2px solid ${T.accent};margin-top:${SPACING.xs}px;padding-top:${SPACING.sm}px;border-bottom:none;}
.inv-row.sub{background:${T.cardHover};margin:0 -${SPACING.lg}px;padding:${SPACING.sm-1}px ${SPACING.lg}px;}
.inv-lbl{font-size:${FONT.sm.size+1}px;color:${T.textSub};}
.inv-lbl.bold{font-weight:600;color:${T.text};}
.inv-val{font-family:'DM Mono',monospace;font-size:${FONT.sm.size+1}px;text-align:right;font-weight:500;white-space:nowrap;color:${T.textSub};}
.inv-val.calc{color:${T.accent};}
.inv-val.green{color:${SU};font-weight:600;}
.inv-val.orange{color:${WA};font-weight:600;}
.inv-val.red{color:${DA};font-weight:600;}

/* ─── INPUTS / SELECTS ─────────────────────────────────────────────────── */
.inv-inp{font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;font-variant-numeric:tabular-nums;font-size:${FONT.sm.size+1}px;font-weight:500;color:${T.accent};background:${T.input};border:1.5px solid ${T.inputBorder};border-radius:${RADIUS.md}px;padding:${SPACING.sm-1}px ${SPACING.md-2}px;text-align:right;outline:none;transition:all .18s;}
/* Champs de saisie : même police que le reste de l'appli (plus d'aspect machine à écrire). Portée .inv = Invest seul. */
.inv input,.inv textarea,.inv select{font-family:'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;}
.inv-inp:focus{border-color:${T.accent};box-shadow:0 0 0 3px ${T.accentBg};}
.inv-inp:hover:not(:focus){border-color:${T.inputBorderHover};}
.inv-sel{font-family:'Inter',sans-serif;font-size:${FONT.sm.size+1}px;color:${T.text};background:${T.input};border:1.5px solid ${T.inputBorder};border-radius:${RADIUS.md}px;padding:${SPACING.sm-1}px ${SPACING.md-2}px;outline:none;cursor:pointer;transition:all .18s;}
.inv-sel:focus{border-color:${T.accent};box-shadow:0 0 0 3px ${T.accentBg};}
.inv-sel:hover{border-color:${T.inputBorderHover};}
.inv-textarea{width:100%;font-family:'Inter',sans-serif;font-size:${FONT.sm.size+1}px;color:${T.text};background:${T.input};border:1.5px solid ${T.inputBorder};border-radius:${RADIUS.md}px;padding:${SPACING.sm}px ${SPACING.md-2}px;outline:none;resize:vertical;line-height:1.55;transition:all .18s;}
.inv-textarea:focus{border-color:${T.accent};box-shadow:0 0 0 3px ${T.accentBg};}

/* ─── KPI CARDS ────────────────────────────────────────────────────────── */
.inv-kpi{background:${T.card};border-radius:${RADIUS.xl}px;padding:${SPACING.lg}px ${SPACING.lg+2}px;border:1px solid ${T.border};display:flex;flex-direction:column;gap:${SPACING.xs+2}px;transition:all .18s;}
.inv-kpi:hover{border-color:${T.borderHover};box-shadow:${T.shadowMd};}
.inv-kpi-lbl{font-size:${FONT.xs.size-1}px;font-weight:600;text-transform:uppercase;letter-spacing:1.5px;color:${T.textMuted};}
.inv-kpi-val{font-family:'DM Mono',monospace;font-size:${FONT.h2.size}px;font-weight:600;color:${T.text};letter-spacing:-0.3px;line-height:1;}
.inv-kpi-val.green{color:${SU};}
.inv-kpi-val.orange{color:${WA};}
.inv-kpi-val.red{color:${DA};}
.inv-kpi-val.accent{color:${T.accent};}

/* ─── TABS ─────────────────────────────────────────────────────────────── */
.inv-tab-nav{background:${T.tabNav};display:flex;padding:0 ${SPACING.xl}px;gap:${SPACING.xs-2}px;border-bottom:1px solid ${T.border};flex-shrink:0;}
.inv-tab-btn{padding:${SPACING.md-2}px ${SPACING.lg+2}px;font-family:'Inter',sans-serif;font-size:${FONT.sm.size+1}px;font-weight:600;color:${T.textMuted};background:transparent;border:none;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;letter-spacing:0.5px;text-transform:uppercase;transition:all .15s;}
.inv-tab-btn:hover{color:${T.textSub};}
.inv-tab-btn.active{color:${T.accent};border-bottom-color:${T.accent};}

/* ─── BUTTONS ──────────────────────────────────────────────────────────── */
.inv-btn{display:inline-flex;align-items:center;gap:${SPACING.xs+2}px;padding:${SPACING.sm}px ${SPACING.lg}px;border-radius:${RADIUS.md}px;font-family:'Inter',sans-serif;font-size:${FONT.sm.size+1}px;font-weight:600;cursor:pointer;border:none;white-space:nowrap;letter-spacing:0.5px;transition:all .15s;}
.inv-btn:disabled{opacity:.5;cursor:not-allowed;}
.inv-btn-accent{background:${T.accent};color:#0f172a;}.inv-btn-accent:hover:not(:disabled){background:${T.accentHover};}
.inv-btn-blue{background:${T.accentBg};color:${T.accent};border:1px solid ${T.accentBorder};}.inv-btn-blue:hover:not(:disabled){background:${T.accentBg20};}
.inv-btn-gold{background:${T.accent};color:#0f172a;}.inv-btn-gold:hover:not(:disabled){background:${T.accentHover};}
.inv-btn-out{background:transparent;color:${T.textSub};border:1px solid ${T.border};}.inv-btn-out:hover:not(:disabled){background:${T.cardHover};color:${T.text};border-color:${T.borderHover};}
.inv-btn-danger{background:${SEMANTIC.danger.bg};color:${DA};border:1px solid ${SEMANTIC.danger.border};}.inv-btn-danger:hover:not(:disabled){background:rgba(225,90,90,0.20);}
.inv-btn-sm{font-size:${FONT.xs.size+1}px;padding:${SPACING.xs+1}px ${SPACING.md-1}px;}
.inv-card-hd .inv-btn{color:#0f172a !important;}
.inv-page-safe{max-width:100%;overflow-x:hidden;}
.inv-grid-safe{min-width:0;max-width:100%;}
.inv-rm{background:none;border:none;cursor:pointer;color:${T.textMuted};font-size:18px;padding:0 ${SPACING.xs-1}px;line-height:1;transition:color .15s;}
.inv-rm:hover{color:${DA};}

/* ─── SCÉNARIOS / FISCALITÉ ────────────────────────────────────────────── */
.inv-scen-hd{display:grid;grid-template-columns:1fr 110px 110px;padding:${SPACING.sm}px ${SPACING.lg}px;background:${T.sectionHd};font-size:${FONT.xs.size-1}px;font-weight:600;color:${T.textMuted};letter-spacing:1.2px;text-transform:uppercase;}
.inv-scen-row{display:grid;grid-template-columns:1fr 110px 110px;align-items:center;padding:${SPACING.sm-1}px ${SPACING.lg}px;border-bottom:1px solid ${T.rowBorder};gap:${SPACING.sm}px;}
.inv-scen-row:last-child{border-bottom:none;}
.inv-scen-row.hl{background:${SEMANTIC.success.bg};}
.inv-scen-row.warn{background:${SEMANTIC.warning.bg};}
.inv-s{font-family:'DM Mono',monospace;font-size:${FONT.sm.size+1}px;text-align:right;font-weight:500;color:${T.textSub};}
.inv-s.green{color:${SU};font-weight:600;}
.inv-s.orange{color:${WA};font-weight:600;}

/* ─── LOTS / BUDGET ────────────────────────────────────────────────────── */
.inv-lot-grid{display:grid;grid-template-columns:90px 75px 75px 95px 70px 65px 70px 1fr 55px;gap:${SPACING.xs+1}px;align-items:center;padding:${SPACING.xs+1}px 0;border-bottom:1px solid ${T.rowBorder};min-width:680px;}
.inv-lot-grid.hd{font-size:${FONT.xs.size-1}px;font-weight:600;color:${T.textMuted};letter-spacing:0.8px;text-transform:uppercase;padding-bottom:${SPACING.sm}px;border-bottom:1px solid ${T.border};}
.inv-lot-grid input,.inv-lot-grid select{width:100%;}
.inv-lot-val{font-family:'DM Mono',monospace;font-size:${FONT.sm.size}px;text-align:right;color:${T.textSub};}
.inv-add-lot{display:flex;align-items:center;justify-content:center;gap:${SPACING.xs+2}px;margin-top:${SPACING.sm}px;padding:${SPACING.sm-1}px;background:${T.cardHover};border:1.5px dashed ${T.border};border-radius:${RADIUS.md}px;cursor:pointer;font-family:'Inter',sans-serif;font-size:${FONT.sm.size+1}px;font-weight:600;color:${T.accent};width:100%;letter-spacing:0.5px;opacity:.8;transition:all .15s;}
.inv-add-lot:hover{opacity:1;border-color:${T.accent};background:${T.accentBg};}
.inv-brow{display:grid;grid-template-columns:1fr 60px 65px 75px 80px;padding:${SPACING.xs+1}px 0;border-bottom:1px solid ${T.rowBorder};align-items:center;gap:${SPACING.xs+1}px;}
.inv-brow.hd{font-size:${FONT.xs.size-1}px;font-weight:600;color:${T.textMuted};text-transform:uppercase;letter-spacing:0.8px;border-bottom:1px solid ${T.border};padding-bottom:${SPACING.sm}px;}
.inv-brow .bl{font-size:${FONT.sm.size}px;color:${T.textSub};}
.inv-brow .bn{font-family:'DM Mono',monospace;font-size:${FONT.sm.size}px;text-align:right;color:${T.textSub};}
.inv-brow input{width:100%;}
.inv-bsec{background:${T.sectionHd};color:${T.accent};padding:${SPACING.xs+1}px 0;font-size:${FONT.xs.size-1}px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;margin:${SPACING.sm}px 0 ${SPACING.xs-1}px;border-bottom:1px solid ${T.border};opacity:.9;}

/* ─── RÉGIMES FISCAUX ──────────────────────────────────────────────────── */
.inv-regime{background:${T.card};border-radius:${RADIUS.xl}px;border:1px solid ${T.border};overflow:hidden;}
.inv-regime-hd{padding:${SPACING.md-2}px ${SPACING.lg-2}px;font-size:${FONT.sm.size+1}px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;}
.inv-regime-hd.is{background:${SEMANTIC.info.bg};color:${IN};}
.inv-regime-hd.ir{background:rgba(168,85,247,0.10);color:#c084fc;}
.inv-regime-hd.lmnp{background:${SEMANTIC.success.bg};color:${SU};}
.inv-regime-row{display:flex;justify-content:space-between;align-items:center;padding:${SPACING.xs+2}px ${SPACING.lg-2}px;border-bottom:1px solid ${T.rowBorder};gap:${SPACING.sm}px;}
.inv-regime-row:last-child{border-bottom:none;}
.inv-regime-row .rl{font-size:${FONT.xs.size+1}px;color:${T.textSub};flex:1;}
.inv-regime-row .rv{font-family:'DM Mono',monospace;font-size:${FONT.sm.size}px;font-weight:600;text-align:right;color:${T.text};}
.inv-regime-row.hl{background:${SEMANTIC.success.bg};}
.inv-regime-row.warn{background:${SEMANTIC.warning.bg};}

/* ─── TOGGLE / PHOTOS ──────────────────────────────────────────────────── */
.inv-toggle-wrap{display:flex;align-items:center;gap:${SPACING.sm+2}px;padding:${SPACING.xs+2}px 0;}
.inv-toggle{position:relative;width:38px;height:20px;}
.inv-toggle input{opacity:0;width:0;height:0;}
.inv-toggle-sl{position:absolute;inset:0;background:${T.border};border-radius:20px;cursor:pointer;transition:.2s;}
.inv-toggle-sl:before{content:'';position:absolute;width:14px;height:14px;left:3px;top:3px;background:${T.textSub};border-radius:50%;transition:.2s;}
input:checked+.inv-toggle-sl{background:${T.accent};}
input:checked+.inv-toggle-sl:before{transform:translateX(18px);background:white;}
.inv-photo-zone{border:2px dashed ${T.border};border-radius:${RADIUS.lg}px;background:${T.input};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${SPACING.xs+2}px;cursor:pointer;transition:all .2s;min-height:100px;position:relative;overflow:hidden;}
.inv-photo-zone:hover{border-color:${T.accent};background:${T.accentBg};}
.inv-photo-zone.has-photo{border-style:solid;}
.inv-photo-zone img{width:100%;height:100%;object-fit:cover;display:block;}
.inv-photo-actions{position:absolute;top:${SPACING.xs+1}px;right:${SPACING.xs+1}px;}

/* ─── SCENARIO TOGGLE / BADGE ──────────────────────────────────────────── */
.inv-scen-toggle{display:flex;gap:${SPACING.xs}px;margin-top:${SPACING.xs+1}px;}
.inv-scen-btn{flex:1;padding:${SPACING.xs}px;border-radius:${RADIUS.sm+1}px;font-family:'Inter',sans-serif;font-size:${FONT.sm.size}px;font-weight:600;border:1px solid ${T.border};background:transparent;color:${T.textMuted};cursor:pointer;letter-spacing:0.5px;transition:all .15s;}
.inv-scen-btn:hover:not(.active){border-color:${T.borderHover};color:${T.textSub};}
.inv-scen-btn.active{background:${T.accent};color:${T.onAccent};border-color:${T.accent};}
.inv-badge{display:inline-block;padding:${SPACING.xs-2}px ${SPACING.sm+1}px;border-radius:${RADIUS.pill}px;font-size:${FONT.xs.size-1}px;font-weight:600;letter-spacing:0.5px;}

/* ─── MOBILE ───────────────────────────────────────────────────────────── */
@media(max-width:767px){
  /* La sidebar devient une barre horizontale en haut, le contenu prend le reste.
     Le ciblage se fait par CLASSE et non par position dans l'arbre : la version
     précédente utilisait « .inv > div:first-child », or le premier enfant de
     .inv est une balise <style>, pas un div. Le sélecteur ne correspondait donc
     à RIEN — toute cette section était morte.

     Effet observé sur téléphone : .inv passait bien en colonne, mais la sidebar
     conservait son height:100% en ligne. Elle occupait tout l'écran en hauteur,
     le contenu était poussé dessous, et overflow:hidden le masquait. On voyait
     les onglets, et rien d'autre. */
  .inv{flex-direction:column!important;overflow:hidden}

  .inv-sidebar{
    width:100%!important; height:auto!important; min-height:0!important;
    flex-direction:row!important; flex-shrink:0!important;
    border-right:none!important; border-bottom:1px solid ${T.sidebarBorder};
    align-items:center!important; overflow:visible!important;
  }
  /* minHeight:0 est indispensable : sans lui, un enfant flex refuse de
     rétrécir sous la taille de son contenu et le débordement ne défile pas. */
  .inv-content{flex:1 1 auto!important; min-height:0!important; overflow-y:auto!important; -webkit-overflow-scrolling:touch}

  .inv-sidebar-head{
    padding:6px 10px!important; border-bottom:none!important;
    border-right:none!important; flex:1 1 auto!important; align-self:stretch;
    display:flex!important; align-items:center!important;
  }
  .inv-sidebar-head{min-width:0; overflow:hidden}
  .inv-sidebar-head img{height:26px!important; width:auto!important; max-width:100%}
  .inv-sidebar-head button{display:none!important}

  /* La navigation est passée en bas (.inv-bottom-nav) : le bandeau de tête ne
     garde que le logo et les actions. La nav verticale n'est même plus rendue
     sur mobile, côté JSX. */

  /* Navigation du bas — convention iOS / Android : la nav principale à portée
     du pouce, pas en haut de l'écran. */
  .inv-bottom-nav{
    display:flex!important; position:fixed; bottom:0; left:0; right:0; z-index:200;
    background:${T.sidebar}; border-top:2px solid ${T.accent};
    align-items:stretch; padding-bottom:env(safe-area-inset-bottom);
  }
  /* Le contenu doit pouvoir défiler jusqu'au bout sans passer sous la barre :
     63 px de barre (libellés sur deux lignes) + un peu d'air, plus la zone
     sûre de l'indicateur d'accueil iPhone. Le dernier élément d'une page
     reste entièrement visible au-dessus de la barre (invest-mobile, 2a). */
  .inv-content{padding-bottom:calc(72px + env(safe-area-inset-bottom))!important}

  /* Barre d'actions : retour au portail, thème, déconnexion, notifications.
     Elle était purement masquée, ce qui privait l'utilisateur mobile de la
     déconnexion. On la replie à droite de la nav. */
  .inv-sidebar-actions{
    flex-direction:row!important; border-top:none!important;
    border-left:none!important;
    padding:4px 6px!important; gap:2px!important; flex-shrink:0;
    align-self:stretch; align-items:center!important; justify-content:flex-end!important;
  }
  /* Barre du haut : chaque icône offre 40 px au doigt — dont l'icône
     Profero AI, qui est sur téléphone le seul accès à Profero AI (le bouton
     rond flottant n'y est plus affiché). Les boutons de
     PageInvest le font eux-mêmes ; la cloche (notifications.jsx) est le
     bouton direct de son conteneur — on ne touche pas aux boutons de son
     panneau, plus profonds. */
  .inv-sidebar-actions > button{min-width:40px; min-height:40px}
  .inv-sidebar-actions > div > button{width:40px!important; height:40px!important}
  /* Indicateur de synchronisation et bloc profil : inutiles sur un écran
     étroit, et ils mangeaient la largeur de la nav. */
  .inv-sync-indicator, .inv-user-info{display:none!important}

  /* La cloche passe en haut à droite : son panneau s'ouvrirait hors écran s'il
     restait ancré à gauche et large de 320 px. */
  .inv-notif-panel{
    left:auto!important; right:0!important; top:100%!important; bottom:auto!important;
    width:min(320px, calc(100vw - 16px))!important; max-height:70vh!important;
    position:fixed!important; margin-top:4px;
  }

  /* Les pages ont des marges pensées pour un écran large. */
  .inv-content > div{padding-left:${SPACING.md}px!important; padding-right:${SPACING.md}px!important}

  .inv-card-bd{padding:${SPACING.sm+2}px ${SPACING.md}px!important}
  .inv-row{flex-wrap:wrap;grid-template-columns:1fr!important;gap:${SPACING.xs+2}px!important}
  .inv-kpi{padding:${SPACING.sm+2}px ${SPACING.md}px!important}
  .inv-kpi-val{font-size:${FONT.xl.size}px!important}
  .inv-scen-hd,.inv-scen-row{grid-template-columns:1fr 80px 80px!important;font-size:${FONT.xs.size}px!important}
  .inv-lot-grid{min-width:680px!important}
  .inv-brow{grid-template-columns:1fr 60px 65px 75px 80px!important}
  .inv-tab-nav{overflow-x:auto;-webkit-overflow-scrolling:touch;padding:0 ${SPACING.sm}px!important}
  .inv-tab-nav::-webkit-scrollbar{display:none}
  .inv-tab-btn{padding:${SPACING.sm}px ${SPACING.md}px!important;font-size:${FONT.xs.size}px!important;flex:0 0 auto}
  .inv-grid-2{grid-template-columns:1fr!important;}
  .inv-kpi-bar{grid-template-columns:1fr 1fr!important;}
  .inv-fisca-grid{grid-template-columns:1fr!important;}

  /* ── Base commune téléphone (projet invest-mobile, tâche 2a) ──────────── */
  /* Boutons de la base commune : 40 px de haut au moins, pour le doigt. Le
     « petit bouton » (.inv-btn-sm, 27 px sur ordinateur) est le plus utilisé. */
  .inv-btn,.inv-btn-sm,.inv-tab-btn,.inv-scen-btn,.inv-add-lot{min-height:40px}
  .inv-rm{min-width:40px;min-height:40px}
  /* Champs de la base commune : 40 px de haut au moins. */
  .inv-inp,.inv-sel{min-height:40px}
  /* Champs de saisie à 16 px : en dessous, l'iPhone agrandit tout l'écran dès
     qu'on touche un champ. Vaut pour tous les champs d'Invest (cases à cocher,
     curseurs et boutons exclus : la taille de police n'y change rien).
     max-width:100% : un champ plus gros ne doit pas élargir sa colonne et
     pousser son voisin hors de la fenêtre. */
  .inv input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="button"]):not([type="submit"]):not([type="color"]),
  .inv select,.inv textarea{font-size:16px!important;max-width:100%}
  /* Un champ date à 16 px a une largeur minimale (≈ 170 px) : dans un
     formulaire à deux colonnes il élargissait sa colonne et poussait la
     voisine hors de la fenêtre. Sa case peut maintenant rétrécir. */
  .inv :has(> input[type="date"]),.inv :has(> input[type="datetime-local"]),.inv :has(> input[type="month"]),.inv :has(> input[type="time"]){min-width:0}
  /* Tableaux de lots et de budget : colonnes étroites, on rend la place prise
     par la police plus grande. */
  .inv-lot-grid input,.inv-lot-grid select,.inv-brow input{padding-left:4px!important;padding-right:4px!important}

  /* Tuiles d'en-tête (TuileChiffre, styleRenovation.jsx) : compactes sur
     téléphone. Sur deux colonnes, l'icône de 46 px ne laissait qu'une
     soixantaine de pixels au texte, qui se cassait un mot par ligne. */
  .inv-tuile{padding:10px 12px!important;gap:10px!important;border-radius:12px!important}
  .inv-tuile-icone{width:30px!important;height:30px!important;border-radius:9px!important;box-shadow:none!important}
  .inv-tuile-icone svg{width:16px;height:16px}
  .inv-tuile:has(.inv-tuile-explication) .inv-tuile-icone{display:none!important}
  .inv-tuile-valeur{font-size:20px!important}
  .inv-tuile-indisponible{font-size:13px!important}
  .inv-tuile-libelle{letter-spacing:.4px!important;overflow-wrap:anywhere}

  /* ── Fenêtres plein écran sur téléphone (projet invest-mobile, tâche 2b) ──
     Règle UNIQUE pour toutes les fenêtres d'Invest (modales, tiroirs,
     panneaux). Deux classes, posées sur chaque fenêtre :
       • inv-fenetre-fond : le voile en position fixe qui couvre l'écran ;
       • inv-fenetre      : la boîte de la fenêtre, son enfant direct.
     Sur téléphone la boîte occupe tout l'écran (plus de marge de 18 px, plus
     de cadre arrondi, plus de largeur « 90 % ») et c'est elle qui défile : le
     titre est en haut, les boutons d'action au bout du contenu, rien n'est
     coupé à droite. Sur ordinateur ces classes ne font rien : elles ne sont
     définies que dans ce bloc. */
  /* Classe doublée exprès : elle doit l'emporter sur « .inv-content > div »
     (marges de page), qui s'applique à une fenêtre posée à la racine d'une page. */
  .inv-fenetre-fond.inv-fenetre-fond{
    display:flex!important; flex-direction:row!important;
    align-items:stretch!important; justify-content:flex-start!important;
    padding:0!important; overflow:hidden!important;
  }
  .inv-fenetre{
    flex:1 1 100%!important; align-self:stretch!important;
    width:100%!important; max-width:100%!important; min-width:0!important;
    height:auto!important; max-height:none!important; min-height:0!important;
    margin:0!important; border-radius:0!important; box-sizing:border-box!important;
    overflow-y:auto!important; -webkit-overflow-scrolling:touch; overscroll-behavior:contain;
  }
  /* Fin de fenêtre : la zone basse de l'iPhone (indicateur d'accueil) ne
     recouvre pas le dernier bouton. */
  .inv-fenetre::after{content:""; display:block; flex:0 0 auto; height:env(safe-area-inset-bottom)}
  /* Le bandeau de titre (et sa croix de fermeture) reste en haut pendant
     que le contenu défile. */
  .inv-fenetre > .inv-card-hd{position:sticky; top:0; z-index:5}
  /* Bandeau doré translucide : posé sur un fond plein, sinon le contenu qui
     défile se verrait au travers. */
  .inv-fenetre > .inv-card-hd.blue{background:linear-gradient(${T.accentBg},${T.accentBg}),${T.card}}
  /* Tiroirs et fenêtres rangés, sur ordinateur, sous le niveau de la barre du
     bas (200) : sur téléphone ils passent au-dessus d'elle, tout en restant
     sous les fenêtres qu'ils ouvrent (300 et plus). */
  .inv-fenetre-fond.inv-fenetre-sur-barre{z-index:250!important}
  /* CRM Clients (invest-mobile, tâche 8) : marges intérieures des fenêtres
     réduites, formulaire « Nouveau contact » sur une seule colonne. */
  .inv-fenetre.crm-fenetre-serree{padding:16px 14px!important}
  .crm-contact-grille{grid-template-columns:minmax(0,1fr)!important}
  /* Filet : une fenêtre ouverte n'a jamais la barre du bas par-dessus ses
     boutons, même si un parent l'enferme dans un autre plan d'empilement. */
  .inv:has(.inv-fenetre-fond) .inv-bottom-nav{display:none!important}
  /* Bouton « + » de saisie rapide (invest-mobile, 5b) : caché lui aussi dès
     qu'une fenêtre est ouverte. Tant qu'il est là, la fin de page réserve sa
     hauteur en plus de celle de la barre du bas (le dernier élément reste
     lisible). Sur Prospection (bouton relevé au-dessus de la barre des vues),
     c'est la page qui porte sa propre réserve. */
  .inv:has(.inv-fenetre-fond) .inv-saisie-rapide{display:none!important}
  .inv:has(.inv-saisie-rapide:not(.inv-saisie-rapide-haut)) .inv-content{padding-bottom:calc(140px + env(safe-area-inset-bottom))!important}

  /* ── Débordements sur téléphone (projet invest-mobile, tâche 2c) ─────────
     Plus rien ne sort de l'écran sur le côté. Toutes ces classes ne sont
     définies que dans ce bloc : sur ordinateur elles ne font rien. */
  /* Rangées d'onglets (Suivi financier, Simulateur) : les onglets passent à
     la ligne, tous restent visibles et atteignables. Le défilement de secours
     l'emporte sur un « overflow:hidden » posé en ligne (Suivi financier), qui
     rendait « Décaissements » et « Paramètres » inatteignables. */
  .inv-tab-nav{flex-wrap:wrap; overflow-x:auto!important; overflow-y:hidden!important}
  /* Grille à plusieurs colonnes : une seule colonne. */
  .inv-tel-1col{grid-template-columns:minmax(0,1fr)!important}
  /* ── Biens sur téléphone (projet invest-mobile, lot 3) ──────────────────
     Liste : la recherche prend toute la largeur, « Filtres (n) » et « Carte »
     se partagent la ligne suivante, les filtres ouverts s'empilent. */
  .inv-biens-filtres > *{flex:1 1 100%!important; width:auto!important; min-width:0}
  .inv-biens-filtres > button,.inv-biens-filtres > select{flex:1 1 44%!important}
  /* Visite terrain : une seule colonne, la saisie d'abord, le résumé
     (complétion, « À compléter ») ensuite et plus collé en haut. */
  /* Liste et fiche d'un bien : les marges d'ordinateur (24 à 28 px) mangeaient
     56 px de largeur sur un écran de 390. */
  .inv-biens-page{padding:10px 0!important}
  /* Boutons de saisie rapide de la visite (38 px sur ordinateur) : 40 px au doigt. */
  .inv-visite-saisie button{min-height:40px!important}
  .inv-visite-saisie{order:1; min-width:0}
  .inv-visite-resume{order:2; position:static!important; min-width:0}
  /* Rangée (titre + boutons, filtres) : ses éléments passent à la ligne. */
  .inv-tel-retour{flex-wrap:wrap!important}
  .inv-tel-retour > *{min-width:0; max-width:100%}
  /* Groupe de boutons en bout de rangée : il prend sa propre ligne, et ses
     boutons passent à la ligne au lieu de sortir de l'écran. */
  .inv-tel-large{flex:1 1 100%!important; min-width:0!important; flex-wrap:wrap!important}
  /* Bouton au libellé long : le texte passe à la ligne au lieu de couper le
     bouton au bord de la carte. */
  .inv-tel-btn-souple{white-space:normal!important; height:auto!important; max-width:100%; text-align:left}
  /* Bandeau de titre d'une carte : le sous-titre et les boutons passent sous
     le titre quand la place manque. */
  .inv-hd-souple{flex-wrap:wrap}
  .inv-hd-souple > :not(:first-child){flex-wrap:wrap; min-width:0; max-width:100%}
  /* Finance : barre de progression (libellé, barre, valeur) et ligne d'offre
     (nom en entier sur sa ligne, puis montant et probabilité). */
  .inv-fin-barre{grid-template-columns:minmax(0,40%) minmax(0,1fr) auto!important}
  .inv-fin-offre{grid-template-columns:minmax(0,1fr) auto!important}
  .inv-fin-offre > :first-child{grid-column:1 / -1}
  .inv-fin-offre > :first-child > :first-child{white-space:normal!important}
  /* Tableaux de chiffres plus larges que l'écran : ils défilent dans leur
     cadre (la page, elle, ne bouge pas). Sur téléphone la barre de défilement
     ne s'affiche pas d'elle-même : une ligne d'aide, qui reste en place
     pendant le glissement, dit qu'il y a une suite à droite. */
  .inv-defile-x,.inv .admin-matrice{overflow-x:auto!important; max-width:100%; -webkit-overflow-scrolling:touch}
  .inv-defile-x::before,.inv .admin-matrice::before{
    content:"↔ Tableau large : faites-le glisser vers la droite pour voir la suite";
    display:block; position:sticky; left:0; width:max-content; max-width:100%; box-sizing:border-box;
    padding:6px 10px; font-size:12px; line-height:1.35; font-weight:600; color:${T.textSub}; white-space:normal;
  }
  /* Admin, onglet Accès : la colonne des pages (figée à gauche) laisse de la
     place aux colonnes des rôles. Affichage seulement, aucun droit touché. */
  .inv .admin-matrice th:first-child,.inv .admin-matrice td:first-child{min-width:130px!important}
}
/* Blocs strictement internes : ne doivent jamais sortir sur une impression écran. */
@media print{
  .inv-no-print{display:none!important;}
}

/* ─── TYPOGRAPHIE : graisses allégées ─────────────────────────────────────
   Les graisses de certains composants sont posées en ligne (800-950) : on les
   ramène ici à une échelle unique, plus fluide (Inter 500/600 au plus). ─── */
.inv [style*="font-weight: 950"],.inv [style*="font-weight:950"]{font-weight:600!important}
.inv [style*="font-weight: 900"],.inv [style*="font-weight:900"]{font-weight:600!important}
.inv [style*="font-weight: 850"],.inv [style*="font-weight:850"]{font-weight:600!important}
.inv [style*="font-weight: 800"],.inv [style*="font-weight:800"]{font-weight:600!important}
.inv [style*="font-weight: 750"],.inv [style*="font-weight:750"]{font-weight:600!important}
.inv [style*="font-weight: 700"],.inv [style*="font-weight:700"]{font-weight:600!important}
.inv [style*="font-weight: 600"],.inv [style*="font-weight:600"]{font-weight:500!important}
`;
const CSS = getCSS(THEMES_INV.dark);
function NumInput({value,onChange,style,min,step}) {
  return (
    <InputNombre className="inv-inp" valeur={value} vide={0}
      onValeur={n=>{onChange(n||0);}}
      style={{width:120,...style}}/>
  );
}

// ─── LISTE DES PROJETS ────────────────────────────────────────────────────────

const ETAPES_CLIENT = [
  "1 Signature contrat",
  "2 Envoi des documents d'analyse",
  "3 Définition de la stratégie d'investissement",
  "4 Recherche du projet (visites et analyse)",
  "5 Présentation des projets",
  "6 Offre d'achat",
  "7 Réalisation des devis précis",
  "8 Signature du compromis",
  "9 Réalisation du dossier bancaire",
  "10 Obtention du financement",
  "11 Réalisation des dossiers d'urbanismes",
  "12 Validation des conditions suspensives d'achat",
  "13 Signature Notaire",
];

const TYPES_PLANNING_INVEST = [
  "Visite de bien",
  "RDV client",
  "Relance commerciale",
  "Point interne",
  "Signature",
  "Autre",
];

const getWeekRange = (base = new Date()) => {
  const d = new Date(base);
  d.setHours(12, 0, 0, 0);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { today: isoDate(d), startWeek: isoDate(monday), endWeek: isoDate(sunday) };
};

const isActionLateOrThisWeek = (item) => {
  const { today, endWeek } = getWeekRange();
  return !!(item?.prochaine_action && item?.date_prochaine_action && item.date_prochaine_action <= endWeek);
};


function compareValues(a, b, direction = "asc") {
  const mult = direction === "asc" ? 1 : -1;
  if (a === null || a === undefined || a === "") return 1;
  if (b === null || b === undefined || b === "") return -1;
  const na = Number(a), nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return (na - nb) * mult;
  return String(a).localeCompare(String(b), "fr", { numeric:true, sensitivity:"base" }) * mult;
}

function SortableHeader({ label, sortKey, sortConfig, onSort, T, align="left" }) {
  const active = sortConfig?.key === sortKey;
  return (
    <button
      onClick={() => onSort(sortKey)}
      style={{
        border:"none", background:"transparent", color:active ? T.accent : T.textMuted,
        fontFamily:"inherit", fontSize:"inherit", fontWeight:800, textTransform:"uppercase",
        letterSpacing:0.8, cursor:"pointer", textAlign:align, padding:0,
        display:"inline-flex", alignItems:"center", gap:4, justifyContent:align === "right" ? "flex-end" : "flex-start",
      }}
      title={`Trier par ${label}`}
    >
      {label}
      <span style={{fontSize:10, opacity:active ? 1 : .35}}>{active ? (sortConfig.direction === "asc" ? "↑" : "↓") : "↕"}</span>
    </button>
  );
}

function KPICard({ label, value, color, icon: IconComp, onClick, sub }) {
  const c = color || "#d6a84c";
  return (
    <div className="inv-kpi" onClick={onClick} style={{
      display:"flex", flexDirection:"row", alignItems:"center", gap:SPACING.md,
      borderLeft:`3px solid ${c}`, cursor:onClick ? "pointer" : "default",
    }}
      onMouseEnter={e=>{ if(onClick) e.currentTarget.style.transform="translateY(-1px)"; }}
      onMouseLeave={e=>{ if(onClick) e.currentTarget.style.transform="none"; }}>
      {IconComp && (
        <div style={{
          width:38, height:38, borderRadius:RADIUS.md, flexShrink:0,
          background:`${c}18`, color:c,
          display:"flex", alignItems:"center", justifyContent:"center",
        }}>
          <Icon as={IconComp} size={19} strokeWidth={2}/>
        </div>
      )}
      <div style={{minWidth:0, flex:1}}>
        <div className="inv-kpi-lbl">{label}</div>
        <div className="inv-kpi-val" style={{ color:c, fontSize:FONT.xl.size+2 }}>{value}</div>
        {sub && <div style={{fontSize:FONT.xs.size, color:"inherit", opacity:.65, marginTop:3}}>{sub}</div>}
      </div>
    </div>
  );
}



const DASH_STAGE_COLORS = ["#4db8ff", "#50c878", "#FFC200", "#c084fc", "#fb7185", "#38bdf8", "#f97316", "#a3e635", "#facc15", "#22c55e", "#60a5fa", "#e879f9", "#94a3b8"];

const isFilledDash = (v) => v !== null && v !== undefined && String(v).trim() !== "";
const isBienFicheComplete = (b) => {
  const v = b?.visite_data || {};
  return !!(
    isFilledDash(b?.adresse) &&
    isFilledDash(b?.ville) &&
    isFilledDash(v?.conclusion?.recommandation) &&
    isFilledDash(v?.finance?.budget_travaux_ttc || b?.prix_travaux) &&
    Array.isArray(v?.configuration?.lots) && v.configuration.lots.length > 0
  );
};
const hasSimulateurBien = (b) => !!(b?.visite_data?.simulateur || b?.visite_data?.simulateur_updated_at);
const isGeolocBien = (b) => Number.isFinite(parseFloat(b?.latitude)) && Number.isFinite(parseFloat(b?.longitude));


// ─── MODULES D’AIDE À LA DÉCISION — CLIENTS / BIENS ─────────────────────────
const CLIENT_STRATEGIES_INVEST = ["", "Cash-flow", "Patrimoine", "Fiscalité", "Revente à terme", "Diversification", "Premier investissement"];
const CLIENT_TRAVAUX_ACCEPTES = ["", "Léger", "Moyen", "Lourd", "Création de lots", "À éviter", "À préciser"];
const CLIENT_URGENCE_INVEST = ["", "Immédiate", "1 à 3 mois", "3 à 6 mois", "6 à 12 mois", "Veille opportuniste"];
const CLIENT_FISCALITES_INVEST = ["", "LMNP réel", "SCI IS", "SCI IR", "Location nue", "À arbitrer", "Non défini"];
const OFFRE_STATUTS_INVEST = ["", "À préparer", "À envoyer", "Envoyée", "Relance à faire", "Acceptée", "Refusée", "Abandonnée"];

const CLIENT_DOCUMENT_CHECKLIST = [
  ["identite", "Pièce d’identité"],
  ["solvabilite", "Dossier de solvabilité / banque"],
  ["strategie", "Stratégie d’investissement validée"],
  ["accord_mandat", "Contrat / mandat Profero signé"],
  ["simulation", "Simulation bancaire ou enveloppe validée"],
];
const BIEN_DOCUMENT_CHECKLIST = [
  ["diagnostics", "Diagnostics / DDT"],
  ["taxe_fonciere", "Taxe foncière"],
  ["plans", "Plans / croquis"],
  ["devis", "Devis travaux"],
  ["pv_ag", "PV d’AG / règlement copropriété"],
  ["urbanisme", "Documents urbanisme / PLU"],
  ["photos", "Photos du bien"],
  ["titre_baux", "Titre de propriété / baux existants"],
];

const emptyClientStrategy = (client = {}) => ({
  objectif: "", budget_max: client.budget || "", apport: "", zones: "", rendement_min: "", strategie: "",
  travaux_acceptes: "", urgence: "", fiscalite: "", remarques: "", documents_checklist: {},
});
const clientStrategy = (client = {}) => ({ ...emptyClientStrategy(client), ...(client?.strategie_data || {}) });
const checklistPct = (checklist = {}, items = []) => {
  if (!items.length) return 0;
  const done = items.filter(([k]) => checklist?.[k] === "recu" || checklist?.[k] === true).length;
  return Math.round((done / items.length) * 100);
};
const getNumberLoose = (v) => {
  const n = parseFloat(String(v ?? "").replace(/[^0-9,.-]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const bienTotalCost = (b = {}) => getNumberLoose(b.cout_total) || (getNumberLoose(b.prix_vente) + getNumberLoose(b.prix_travaux));
const bienLotsCount = (b = {}) => Array.isArray(b?.visite_data?.configuration?.lots) ? b.visite_data.configuration.lots.filter(l => l && (l.type || l.surface || l.loyer)).length : 0;
const computeAutoBienScore = (b = {}) => {
  const v = b.visite_data || {};
  const rendement = getNumberLoose(b.rendement_brut || v.finance?.rendement_brut || v.finance?.rendement_brut_calcule);
  const cashflow = getNumberLoose(b.cashflow_estime || v.finance?.cashflow_mensuel || v.finance?.cashflow_mensuel_estime);
  const note = getNumberLoose(v.conclusion?.note_globale);
  const reco = v.conclusion?.recommandation || "";
  const completion = isBienFicheComplete(b) ? 100 : 45;
  const riskItems = Object.values(v.risques?.controles || {});
  const problems = riskItems.filter(x => x?.statut === "Problème").length;
  const checks = riskItems.filter(x => x?.statut === "À vérifier").length;
  let score = 0;
  score += Math.min(30, rendement * 2.1);
  score += cashflow > 0 ? Math.min(20, cashflow / 25) : Math.max(-10, cashflow / 50);
  score += note > 0 ? Math.min(20, note * 2) : 0;
  score += completion >= 100 ? 10 : 3;
  score += reco === "Passer à l'offre" ? 12 : reco === "Approfondir" ? 6 : reco === "Abandonner" ? -18 : 0;
  score -= problems * 7 + checks * 2;
  return Math.max(0, Math.min(100, Math.round(score)));
};
const computeClientBienMatch = (client = {}, bien = {}) => {
  const strat = clientStrategy(client);
  const budget = getNumberLoose(strat.budget_max || client.budget);
  const total = bienTotalCost(bien);
  const rendement = getNumberLoose(bien.rendement_brut || bien.visite_data?.finance?.rendement_brut || bien.visite_data?.finance?.rendement_brut_calcule);
  const rendMin = getNumberLoose(strat.rendement_min);
  const zones = normTxt(strat.zones || "");
  const loc = normTxt(`${bien.ville || ""} ${bien.code_postal || ""} ${bien.adresse || ""}`);
  const travaux = getNumberLoose(bien.prix_travaux || bien.visite_data?.finance?.budget_travaux_ttc);
  const reasons = [];
  let score = 35;
  if (budget > 0 && total > 0) {
    const ratio = total / budget;
    if (ratio <= 1) { score += 25; reasons.push("budget compatible"); }
    else if (ratio <= 1.10) { score += 12; reasons.push("budget proche"); }
    else { score -= 22; reasons.push("hors budget"); }
  }
  if (rendMin > 0 && rendement > 0) {
    if (rendement >= rendMin) { score += 20; reasons.push("rendement cible atteint"); }
    else { score -= 10; reasons.push("rendement sous cible"); }
  } else if (rendement >= 8) { score += 10; reasons.push("rendement attractif"); }
  if (zones && loc && zones.split(/[;,]/).some(z => z.trim() && loc.includes(z.trim()))) { score += 15; reasons.push("zone recherchée"); }
  if (strat.travaux_acceptes === "Léger" && travaux > 60000) { score -= 10; reasons.push("travaux importants"); }
  if (strat.travaux_acceptes === "Lourd" && travaux > 0) { score += 6; reasons.push("travaux acceptés"); }
  if (strat.strategie && normTxt(strat.strategie).includes("cash") && getNumberLoose(bien.cashflow_estime) > 0) { score += 10; reasons.push("cash-flow positif"); }
  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons };
};


function DashboardPanel({ title, icon: IconComp, subtitle, children, T=THEMES_INV.dark, action }) {
  return (
    <div className="inv-card" style={{ marginBottom:SPACING.xxl-2 }}>
      <div className="inv-card-hd inv-hd-souple blue" style={{ alignItems:"center" }}>
        <span style={{ display:"inline-flex", alignItems:"center", gap:6 }}>
          {IconComp && <Icon as={IconComp} size={13} strokeWidth={2.2}/>}
          {title}
        </span>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          {subtitle && <span style={{ fontSize:FONT.xs.size, color:T.textMuted, textTransform:"none", letterSpacing:0, fontWeight:600 }}>{subtitle}</span>}
          {action}
        </div>
      </div>
      <div className="inv-card-bd">{children}</div>
    </div>
  );
}

function DashboardAlertList({ items=[], T=THEMES_INV.dark, empty="Aucune alerte" }) {
  return (
    <div style={{display:"flex", flexDirection:"column", gap:8}}>
      {items.length === 0 ? (
        <div style={{padding:SPACING.lg, border:`1px dashed ${T.border}`, borderRadius:RADIUS.md, color:T.textMuted, textAlign:"center", fontSize:FONT.sm.size+1, fontStyle:"italic"}}>{empty}</div>
      ) : items.map((it, idx) => (
        <button key={idx} type="button" onClick={it.onClick}
          style={{
            display:"flex", alignItems:"center", gap:SPACING.sm+2, textAlign:"left",
            background:T.input, border:`1px solid ${it.color || T.border}`, borderRadius:RADIUS.md,
            padding:`${SPACING.sm+2}px ${SPACING.md}px`, cursor:it.onClick ? "pointer" : "default",
            fontFamily:"inherit", transition:"all .12s",
          }}
          onMouseEnter={e=>{ if(it.onClick){ e.currentTarget.style.transform="translateY(-1px)"; e.currentTarget.style.background=T.cardHover; } }}
          onMouseLeave={e=>{ e.currentTarget.style.transform="none"; e.currentTarget.style.background=T.input; }}>
          <span style={{width:28,height:28,borderRadius:RADIUS.sm+1,background:`${it.color || T.accent}18`,color:it.color || T.accent,display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
            <Icon as={it.icon || AlertTriangle} size={14} strokeWidth={2.2}/>
          </span>
          <span style={{minWidth:0, flex:1}}>
            <span style={{display:"block",fontSize:FONT.sm.size+1,fontWeight:800,color:T.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{it.title}</span>
            <span style={{display:"block",fontSize:FONT.xs.size+1,color:T.textMuted,marginTop:2,lineHeight:1.35}}>{it.sub}</span>
          </span>
          {it.badge && <span style={{fontSize:FONT.xs.size,fontWeight:800,color:it.color || T.accent,background:`${it.color || T.accent}14`,border:`1px solid ${(it.color || T.accent)}33`,borderRadius:RADIUS.pill,padding:"3px 8px",whiteSpace:"nowrap"}}>{it.badge}</span>}
        </button>
      ))}
    </div>
  );
}


const FILE_ICONS = {
  pdf: "📄", doc: "📝", docx: "📝", xls: "📊", xlsx: "📊",
  jpg: "🖼️", jpeg: "🖼️", png: "🖼️", gif: "🖼️", webp: "🖼️",
  zip: "🗜️", rar: "🗜️", mp4: "🎥", mp3: "🎵", txt: "📃",
};

const DOCUMENT_CATEGORIES_BIEN = [
  { id:"photos", label:"Photos", icon:"🖼️" },
  { id:"devis", label:"Devis", icon:"📄" },
  { id:"plans", label:"Plans", icon:"📐" },
  { id:"autres", label:"Autres", icon:"📎" },
];


const GOOGLE_DRIVE_LINKS_TABLE = "invest_drive_links";

const GOOGLE_DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const GOOGLE_DRIVE_SHORTCUT_MIME = "application/vnd.google-apps.shortcut";

function isGoogleDriveFolderMime(mimeType) {
  return String(mimeType || "").toLowerCase() === GOOGLE_DRIVE_FOLDER_MIME;
}

function isGoogleDriveShortcutMime(mimeType) {
  return String(mimeType || "").toLowerCase() === GOOGLE_DRIVE_SHORTCUT_MIME;
}

function getDriveEffectiveId(doc) {
  return doc?.shortcutDetails?.targetId || doc?.shortcut_details?.targetId || doc?.targetId || doc?.id || doc?.fileId || doc?.file_id || doc?.[window.google?.picker?.Document?.ID] || "";
}

function getDriveEffectiveMimeType(doc) {
  return doc?.shortcutDetails?.targetMimeType || doc?.shortcut_details?.targetMimeType || doc?.targetMimeType || doc?.mimeType || doc?.mime_type || doc?.[window.google?.picker?.Document?.MIME_TYPE] || "";
}

function isGoogleDriveFolderItem(doc) {
  return isGoogleDriveFolderMime(getDriveEffectiveMimeType(doc));
}

function isGoogleDriveShortcutItem(doc) {
  return isGoogleDriveShortcutMime(doc?.mimeType || doc?.mime_type);
}

function getDriveUrlForDoc(id, mimeType, fallbackUrl = "") {
  if (fallbackUrl) return fallbackUrl;
  if (!id || String(id).startsWith("manual_")) return "";
  return isGoogleDriveFolderMime(mimeType)
    ? `https://drive.google.com/drive/folders/${id}`
    : `https://drive.google.com/open?id=${id}`;
}

function normalizeDriveDoc(doc) {
  const rawId = doc?.id || doc?.fileId || doc?.file_id || doc?.[window.google?.picker?.Document?.ID] || `manual_${Date.now()}`;
  const id = getDriveEffectiveId(doc) || rawId;
  const name = doc?.name || doc?.title || doc?.[window.google?.picker?.Document?.NAME] || "Document Google Drive";
  const mimeType = getDriveEffectiveMimeType(doc);
  const url = getDriveUrlForDoc(id, mimeType, doc?.url || doc?.webViewLink || doc?.[window.google?.picker?.Document?.URL] || "");
  const iconUrl = doc?.iconUrl || doc?.iconLink || doc?.[window.google?.picker?.Document?.ICON_URL] || "";
  const sizeBytes = Number(doc?.sizeBytes || doc?.size || 0) || null;
  return { id, name, mimeType, url, iconUrl, sizeBytes };
}

function getFileIcon(name) {
  const ext = (name || "").split(".").pop().toLowerCase();
  return FILE_ICONS[ext] || "📎";
}

function fmtSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return bytes + " o";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " Ko";
  return (bytes / (1024 * 1024)).toFixed(1) + " Mo";
}


function GoogleDriveLinksSection({ folder, T = THEMES_INV.dark, profil = null }) {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [err, setErr] = useState("");
  const [status, setStatus] = useState("");
  const [folderContents, setFolderContents] = useState({});
  const [folderLoadingId, setFolderLoadingId] = useState("");
  const [driveExplorerOpen, setDriveExplorerOpen] = useState(false);
  const [driveExplorerLoading, setDriveExplorerLoading] = useState(false);
  const [driveExplorerItems, setDriveExplorerItems] = useState([]);
  const [driveExplorerFolderId, setDriveExplorerFolderId] = useState("root");
  const [driveExplorerPath, setDriveExplorerPath] = useState([{ id:"root", name:"Mon Drive" }]);
  const tokenRef = useRef("");

  const cfg = getGoogleDriveConfig();
  const isConfigured = !!cfg.apiKey && !!cfg.clientId;

  useEffect(() => {
    let alive = true;
    if (!isConfigured) {
      setGoogleReady(false);
      setGoogleLoading(false);
      setStatus("");
      return () => { alive = false; };
    }
    setGoogleLoading(true);
    setStatus("Préparation Google Drive…");
    setErr(prev => prev && prev.includes("Google Drive") ? "" : prev);
    ensureGoogleDriveLibrariesLoaded()
      .then(() => {
        if (!alive) return;
        setGoogleReady(true);
        setGoogleLoading(false);
        setStatus("");
      })
      .catch((e) => {
        if (!alive) return;
        setGoogleReady(false);
        setGoogleLoading(false);
        setStatus("");
        setErr(e?.message || "Impossible de préparer Google Drive");
      });
    return () => { alive = false; };
  }, [isConfigured]);

  const charger = useCallback(async () => {
    if (!folder) return;
    setLoading(true);
    const { data, error } = await supabase
      .from(GOOGLE_DRIVE_LINKS_TABLE)
      .select("*")
      .eq("folder", folder)
      .order("created_at", { ascending:false });
    if (error) {
      setErr(error.code === "42P01" ? "Table invest_drive_links introuvable. Lancez la migration SQL Google Drive." : error.message);
      setLinks([]);
    } else {
      setLinks(data || []);
      setErr("");
    }
    setLoading(false);
  }, [folder]);

  useEffect(() => { charger(); }, [charger]);

  const enregistrerDriveDocs = async (docs, source = "google_drive") => {
    const cleanDocs = (docs || []).map(normalizeDriveDoc).filter(d => d.id && d.name);
    if (!cleanDocs.length) return;
    const rows = cleanDocs.map(d => ({
      folder,
      file_id: d.id,
      name: d.name,
      mime_type: d.mimeType || null,
      url: d.url || getDriveUrlForDoc(d.id, d.mimeType),
      icon_url: d.iconUrl || null,
      size_bytes: d.sizeBytes || null,
      created_by: profil?.email || profil?.nom || null,
      metadata: { source, kind: isGoogleDriveFolderMime(d.mimeType) ? "folder" : "file" },
    }));
    const { error } = await supabase
      .from(GOOGLE_DRIVE_LINKS_TABLE)
      .upsert(rows, { onConflict:"folder,file_id" });
    if (error) {
      const msg = String(error.message || "");
      setErr(msg.includes("row-level security")
        ? "Supabase bloque l’enregistrement Drive (RLS). Lancez le correctif SQL invest_drive_links_rls_fix_v2.sql, puis réessayez."
        : msg
      );
      return;
    }
    await charger();
  };

  const demanderTokenGoogle = () => demanderJetonGoogle({ clientId: cfg.clientId, consentement: !tokenRef.current });

  const obtenirToken = async () => {
    const token = tokenRef.current || await demanderTokenGoogle();
    tokenRef.current = token;
    return token;
  };

  const fetchDriveFolderItems = async (folderId = "root") => {
    const token = await obtenirToken();
    const safeFolderId = String(folderId || "root").replace(/'/g, "\\'");
    const params = new URLSearchParams({
      q: `'${safeFolderId}' in parents and trashed = false`,
      pageSize: "100",
      orderBy: "folder,name_natural",
      fields: "files(id,name,mimeType,webViewLink,iconLink,size,modifiedTime,shortcutDetails(targetId,targetMimeType))",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message || `Erreur Drive ${res.status}`);
    return json.files || [];
  };

  const openDriveExplorerAt = async (folderId = "root", path = [{ id:"root", name:"Mon Drive" }]) => {
    if (!checkReadyOrExplain()) return;
    setDriveExplorerOpen(true);
    setDriveExplorerLoading(true);
    setErr("");
    setStatus("Connexion à Google Drive…");
    try {
      const items = await fetchDriveFolderItems(folderId);
      setDriveExplorerFolderId(folderId);
      setDriveExplorerPath(path);
      setDriveExplorerItems(items);
      setStatus(items.length ? "" : "Dossier Drive ouvert : aucun fichier visible dans ce dossier.");
    } catch (e) {
      setErr(e?.message || "Impossible de lire Google Drive");
      setStatus("");
    } finally {
      setDriveExplorerLoading(false);
    }
  };

  const ouvrirExplorateurDrive = async (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    await openDriveExplorerAt("root", [{ id:"root", name:"Mon Drive" }]);
  };

  const ouvrirDossierExplorateur = async (item) => {
    const targetId = getDriveEffectiveId(item);
    if (!targetId) return;
    await openDriveExplorerAt(targetId, [...driveExplorerPath, { id:targetId, name:item.name || "Dossier" }]);
  };

  const allerBreadcrumbDrive = async (index) => {
    const path = driveExplorerPath.slice(0, index + 1);
    const target = path[path.length - 1] || { id:"root", name:"Mon Drive" };
    await openDriveExplorerAt(target.id, path);
  };

  const lierDossierExplorateur = async () => {
    const current = driveExplorerPath[driveExplorerPath.length - 1] || { id:"root", name:"Mon Drive" };
    if (!current?.id) return;
    setWorking(true);
    setStatus("Sauvegarde du dossier Drive sur cette fiche…");
    try {
      await enregistrerDriveDocs([{
        id: current.id,
        name: current.name || "Dossier Google Drive",
        mimeType: GOOGLE_DRIVE_FOLDER_MIME,
        webViewLink: getDriveUrlForDoc(current.id, GOOGLE_DRIVE_FOLDER_MIME),
      }], "google_drive_explorer_folder_saved_to_record");
      setStatus("Dossier Drive sauvegardé sur cette fiche. Il restera visible après rechargement.");
      window.setTimeout(() => setStatus(""), 4500);
    } finally {
      setWorking(false);
    }
  };

  const lierDossierDepuisItem = async (item, source = "google_drive_explorer_folder_item") => {
    const folderId = getDriveEffectiveId(item);
    const folderName = item?.name || "Dossier Google Drive";
    if (!folderId) return;
    setWorking(true);
    setStatus("Sauvegarde du dossier Drive sur cette fiche…");
    try {
      await enregistrerDriveDocs([{
        id: folderId,
        name: folderName,
        mimeType: GOOGLE_DRIVE_FOLDER_MIME,
        webViewLink: item?.webViewLink || getDriveUrlForDoc(folderId, GOOGLE_DRIVE_FOLDER_MIME),
        iconLink: item?.iconLink || null,
      }], source);
      setStatus("Dossier Drive sauvegardé sur cette fiche.");
      window.setTimeout(() => setStatus(""), 3500);
    } finally {
      setWorking(false);
    }
  };

  const lierTousLesFichiersExplorateur = async () => {
    const files = (driveExplorerItems || []).filter(f => !isGoogleDriveFolderItem(f));
    if (!files.length) {
      setErr("Aucun fichier à lier dans ce dossier. Ouvrez un autre dossier Drive.");
      return;
    }
    await lierFichiersDuDossier(files);
  };

  const checkReadyOrExplain = () => {
    const explication = explicationDriveNonPret({ configure: isConfigured, pret: googleReady });
    if (explication) { setErr(explication); return false; }
    return true;
  };

  const ouvrirPickerFichiersAvecToken = (accessToken) => {
    if (!window.google?.picker) throw new Error("Google Picker n'est pas disponible.");
    setStatus("Ouverture du sélecteur de fichiers Google Drive…");

    const view = new window.google.picker.DocsView(window.google.picker.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false);

    const builder = new window.google.picker.PickerBuilder()
      .addView(view)
      .enableFeature(window.google.picker.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(accessToken)
      .setDeveloperKey(cfg.apiKey)
      .setOrigin(window.location.origin)
      .setCallback(async (data) => {
        const action = data?.[window.google.picker.Response?.ACTION] || data?.action;
        const docs = data?.[window.google.picker.Response?.DOCUMENTS] || data?.docs || [];

        if (action === window.google.picker.Action.PICKED || action === "picked") {
          setWorking(true);
          setStatus("Enregistrement des liens Drive…");
          try {
            await enregistrerDriveDocs(docs, "google_picker_files");
            setStatus("");
          } finally {
            setWorking(false);
          }
          return;
        }

        if (action === window.google.picker.Action.CANCEL || action === "cancel") {
          setStatus("");
          setWorking(false);
        }
      });

    if (cfg.appId) builder.setAppId(cfg.appId);
    const picker = builder.build();
    picker.setVisible(true);
    setWorking(false);
    window.setTimeout(() => setStatus(prev => prev === "Ouverture du sélecteur de fichiers Google Drive…" ? "" : prev), 2500);
  };

  const ouvrirPickerDossiersAvecToken = (accessToken) => {
    if (!window.google?.picker) throw new Error("Google Picker n'est pas disponible.");
    setStatus("Ouverture du sélecteur de dossiers Google Drive…");

    const view = new window.google.picker.DocsView(window.google.picker.ViewId.FOLDERS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true);

    const builder = new window.google.picker.PickerBuilder()
      .addView(view)
      .enableFeature(window.google.picker.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(accessToken)
      .setDeveloperKey(cfg.apiKey)
      .setOrigin(window.location.origin)
      .setCallback(async (data) => {
        const action = data?.[window.google.picker.Response?.ACTION] || data?.action;
        const docs = data?.[window.google.picker.Response?.DOCUMENTS] || data?.docs || [];

        if (action === window.google.picker.Action.PICKED || action === "picked") {
          setWorking(true);
          setStatus("Liaison du dossier Drive…");
          try {
            const folders = (docs || []).map(d => ({ ...d, mimeType: d?.mimeType || GOOGLE_DRIVE_FOLDER_MIME }));
            await enregistrerDriveDocs(folders, "google_picker_folders");
            setStatus("Dossier Drive lié. Cliquez sur “Voir fichiers” pour afficher son contenu.");
            window.setTimeout(() => setStatus(""), 3500);
          } finally {
            setWorking(false);
          }
          return;
        }

        if (action === window.google.picker.Action.CANCEL || action === "cancel") {
          setStatus("");
          setWorking(false);
        }
      });

    if (cfg.appId) builder.setAppId(cfg.appId);
    const picker = builder.build();
    picker.setVisible(true);
    setWorking(false);
    window.setTimeout(() => setStatus(prev => prev === "Ouverture du sélecteur de dossiers Google Drive…" ? "" : prev), 2500);
  };

  const ouvrirPicker = async (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (!checkReadyOrExplain()) return;

    setWorking(true);
    setErr("");
    setStatus("Ouverture de l'autorisation Google…");

    try {
      const token = await obtenirToken();
      ouvrirPickerFichiersAvecToken(token);
    } catch (e) {
      setErr(e?.message || "Impossible d'ouvrir Google Drive");
      setStatus("");
      setWorking(false);
    }
  };

  const choisirDossierDrive = async (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (!checkReadyOrExplain()) return;

    setWorking(true);
    setErr("");
    setStatus("Ouverture de l'autorisation Google…");

    try {
      const token = await obtenirToken();
      ouvrirPickerDossiersAvecToken(token);
    } catch (e) {
      setErr(e?.message || "Impossible d'ouvrir les dossiers Google Drive");
      setStatus("");
      setWorking(false);
    }
  };

  const listerContenuDossier = async (driveFolder) => {
    if (!driveFolder?.file_id) return;
    setErr("");
    setStatus("Lecture du dossier Drive…");
    setFolderLoadingId(driveFolder.file_id);
    try {
      const token = await obtenirToken();
      const params = new URLSearchParams({
        q: `'${String(driveFolder.file_id).replace(/'/g, "\\'")}' in parents and trashed = false`,
        pageSize: "100",
        orderBy: "folder,name_natural",
        fields: "files(id,name,mimeType,webViewLink,iconLink,size,modifiedTime,shortcutDetails(targetId,targetMimeType))",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      });
      const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || `Erreur Drive ${res.status}`);
      setFolderContents(prev => ({ ...prev, [driveFolder.file_id]: json.files || [] }));
      setStatus("");
    } catch (e) {
      setErr(e?.message || "Impossible de lire le dossier Drive");
      setStatus("");
    } finally {
      setFolderLoadingId("");
    }
  };

  const lierFichiersDuDossier = async (files) => {
    const onlyFiles = (files || []).filter(f => !isGoogleDriveFolderItem(f));
    if (!onlyFiles.length) return;
    setWorking(true);
    setStatus("Liaison des fichiers du dossier…");
    try {
      await enregistrerDriveDocs(onlyFiles, "google_drive_folder_content");
      setStatus("");
    } finally {
      setWorking(false);
    }
  };

  const ajouterLienManuel = async (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const url = window.prompt("Collez le lien Google Drive du document ou du dossier :");
    if (!url) return;
    const isFolderUrl = /\/folders\//.test(String(url));
    const name = window.prompt("Nom du document ou du dossier :", isFolderUrl ? "Dossier Google Drive" : "Document Google Drive") || (isFolderUrl ? "Dossier Google Drive" : "Document Google Drive");
    const fileMatch = String(url).match(/\/folders\/([^/?#]+)|\/d\/([^/]+)|id=([^&]+)/);
    const fileId = fileMatch?.[1] || fileMatch?.[2] || fileMatch?.[3] || `manual_${Date.now()}`;
    const { error } = await supabase.from(GOOGLE_DRIVE_LINKS_TABLE).upsert([{
      folder,
      file_id: fileId,
      name,
      mime_type: isFolderUrl ? GOOGLE_DRIVE_FOLDER_MIME : null,
      url,
      icon_url: null,
      size_bytes: null,
      created_by: profil?.email || profil?.nom || null,
      metadata: { source:"manual_link", kind: isFolderUrl ? "folder" : "file" },
    }], { onConflict:"folder,file_id" });
    if (error) setErr(error.message);
    else charger();
  };

  const supprimerLien = async (id, name) => {
    if (!window.confirm(`Retirer le lien Drive « ${name} » de l'application ?\nLe fichier ne sera pas supprimé de Google Drive.`)) return;
    const { error } = await supabase.from(GOOGLE_DRIVE_LINKS_TABLE).delete().eq("id", id);
    if (error) setErr(error.message);
    else charger();
  };

  const linkedIds = useMemo(() => new Set((links || []).map(l => l.file_id)), [links]);
  const folders = links.filter(l => isGoogleDriveFolderMime(l.mime_type) || l.metadata?.kind === "folder");
  const files = links.filter(l => !(isGoogleDriveFolderMime(l.mime_type) || l.metadata?.kind === "folder"));

  const renderDriveFileRow = (file, idx, fromFolderId = "") => {
    const isFolder = isGoogleDriveFolderItem(file);
    const effectiveId = getDriveEffectiveId(file);
    const effectiveMimeType = getDriveEffectiveMimeType(file);
    const isShortcut = isGoogleDriveShortcutItem(file);
    const alreadyLinked = linkedIds.has(effectiveId || file.id);
    return (
      <div key={`${file.id || idx}-${fromFolderId}`} style={{ display:"flex", alignItems:"center", gap:8, padding:"7px 8px", borderRadius:RADIUS.md, background:T.input, border:`1px solid ${T.border}` }}>
        {file.iconLink ? <img src={file.iconLink} alt="" style={{ width:16, height:16 }} /> : <span>{isFolder ? "📁" : getFileIcon(file.name)}</span>}
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ color:T.text, fontSize:12, fontWeight:800, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{file.name}</div>
          <div style={{ color:T.textSub, fontSize:10 }}>{isFolder ? (isShortcut ? "Raccourci dossier" : "Dossier") : (isShortcut ? "Raccourci fichier" : (file.mimeType || "Fichier"))}{file.size ? ` · ${fmtSize(Number(file.size))}` : ""}</div>
        </div>
        <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.card, color:T.text, border:`1px solid ${T.border}` }} onClick={() => window.open(file.webViewLink || getDriveUrlForDoc(effectiveId || file.id, effectiveMimeType || file.mimeType), "_blank")}>Ouvrir</button>
        {isFolder ? (
          <button type="button" className="inv-btn inv-btn-sm inv-btn-blue" disabled={alreadyLinked || working} onClick={() => lierDossierDepuisItem(file, "google_drive_subfolder_from_linked_folder")}>
            {alreadyLinked ? "Dossier lié" : "Lier dossier"}
          </button>
        ) : (
          <button type="button" className="inv-btn inv-btn-sm inv-btn-blue" disabled={alreadyLinked || working} onClick={() => enregistrerDriveDocs([file], "google_drive_folder_content")}>
            {alreadyLinked ? "Déjà lié" : "Lier"}
          </button>
        )}
      </div>
    );
  };

  return (
    <div style={{ marginTop:18, borderTop:`1px solid ${T.border}`, paddingTop:14 }}>
      <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", gap:10, marginBottom:10 }}>
        <div>
          <div style={{ color:T.text, fontWeight:900, fontSize:FONT.sm.size }}>Google Drive</div>
          <div style={{ color:T.textSub, fontSize:FONT.xs.size+1 }}>Naviguez dans les dossiers Drive, ouvrez uniquement le dossier choisi, puis liez les fichiers utiles à cette fiche.</div>
        </div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap", justifyContent:"flex-end" }}>
          <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.input, color:T.text, border:`1px solid ${T.border}` }} onClick={ajouterLienManuel}>Coller un lien</button>
          <button type="button" className="inv-btn inv-btn-sm inv-btn-blue" onClick={ouvrirExplorateurDrive} disabled={working || googleLoading || driveExplorerLoading || (isConfigured && !googleReady)}>
            {driveExplorerLoading ? "Lecture Drive…" : working ? "Connexion…" : googleLoading ? "Préparation…" : "Explorer Google Drive"}
          </button>
        </div>
      </div>

      {!isConfigured && (
        <div style={{ fontSize:12, color:T.textSub, background:T.input, border:`1px solid ${T.border}`, borderRadius:RADIUS.md, padding:"8px 10px", marginBottom:10 }}>
          Configuration requise : <strong style={{ color:T.text }}>VITE_GOOGLE_DRIVE_API_KEY</strong> et <strong style={{ color:T.text }}>VITE_GOOGLE_DRIVE_CLIENT_ID</strong> dans Vercel / .env.
        </div>
      )}
      {status && <div style={{ fontSize:12, color:T.accent || "#2563eb", background:T.accentBg || "rgba(37,99,235,.08)", border:`1px solid ${T.accentBorder || "rgba(37,99,235,.22)"}`, borderRadius:RADIUS.md, padding:"8px 10px", marginBottom:10 }}>ℹ {status}</div>}
      {err && <div style={{ fontSize:12, color:"#e05c5c", background:"rgba(224,92,92,.08)", border:"1px solid rgba(224,92,92,.2)", borderRadius:RADIUS.md, padding:"8px 10px", marginBottom:10 }}>⚠ {err}</div>}

      {driveExplorerOpen && (
        <div style={{ border:`1px solid ${T.border}`, background:T.card, borderRadius:RADIUS.lg, padding:10, marginBottom:12 }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:10, marginBottom:8 }}>
            <div style={{ minWidth:0 }}>
              <div style={{ color:T.text, fontSize:12, fontWeight:900 }}>Explorateur Google Drive</div>
              <div style={{ display:"flex", alignItems:"center", gap:4, flexWrap:"wrap", marginTop:4 }}>
                {driveExplorerPath.map((p, idx) => (
                  <React.Fragment key={`${p.id}-${idx}`}>
                    {idx > 0 && <span style={{ color:T.textMuted, fontSize:11 }}>›</span>}
                    <button type="button" onClick={() => allerBreadcrumbDrive(idx)} style={{ border:"none", background:"transparent", padding:0, color:idx === driveExplorerPath.length - 1 ? T.text : T.accent, fontSize:11, fontWeight:800, cursor:"pointer" }}>
                      {p.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>
            <div style={{ display:"flex", gap:6, flexWrap:"wrap", justifyContent:"flex-end" }}>
              <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.input, color:T.text, border:`1px solid ${T.border}` }} onClick={() => openDriveExplorerAt(driveExplorerFolderId, driveExplorerPath)} disabled={driveExplorerLoading}>Actualiser</button>
              <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.accentBg, color:T.accent, border:`1px solid ${T.accentBorder}` }} onClick={lierDossierExplorateur} disabled={working || driveExplorerFolderId === "root"}>Lier ce dossier à la fiche</button>
              <button type="button" className="inv-btn inv-btn-sm inv-btn-blue" onClick={lierTousLesFichiersExplorateur} disabled={working || driveExplorerLoading}>Lier tous les fichiers</button>
              <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.input, color:T.text, border:`1px solid ${T.border}` }} onClick={() => setDriveExplorerOpen(false)}>Masquer</button>
            </div>
          </div>
          {driveExplorerLoading ? (
            <div style={{ color:T.textSub, fontSize:12, padding:"10px 0" }}>Lecture du dossier Google Drive…</div>
          ) : driveExplorerItems.length === 0 ? (
            <div style={{ color:T.textMuted, fontSize:12, padding:"10px 0", fontStyle:"italic" }}>Aucun fichier ou dossier visible ici.</div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:6, maxHeight:360, overflowY:"auto", paddingRight:4 }}>
              {driveExplorerItems.map((item, idx) => {
                const isFolder = isGoogleDriveFolderItem(item);
                const effectiveId = getDriveEffectiveId(item);
                const effectiveMimeType = getDriveEffectiveMimeType(item);
                const isShortcut = isGoogleDriveShortcutItem(item);
                const alreadyLinked = linkedIds.has(effectiveId || item.id);
                return (
                  <div key={`${item.id || idx}-explorer`} style={{ display:"flex", alignItems:"center", gap:8, padding:"8px 9px", borderRadius:RADIUS.md, background:T.input, border:`1px solid ${T.border}` }}>
                    {item.iconLink ? <img src={item.iconLink} alt="" style={{ width:16, height:16 }} /> : <span>{isFolder ? "📁" : getFileIcon(item.name)}</span>}
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ color:T.text, fontSize:12, fontWeight:900, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.name}</div>
                      <div style={{ color:T.textSub, fontSize:10 }}>{isFolder ? (isShortcut ? "Raccourci dossier" : "Dossier") : (isShortcut ? "Raccourci fichier" : (item.mimeType || "Fichier"))}{item.size ? ` · ${fmtSize(Number(item.size))}` : ""}</div>
                    </div>
                    {isFolder ? (
                      <>
                        <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.card, color:T.text, border:`1px solid ${T.border}` }} onClick={() => ouvrirDossierExplorateur(item)}>Ouvrir</button>
                        <button type="button" className="inv-btn inv-btn-sm inv-btn-blue" disabled={alreadyLinked || working} onClick={() => lierDossierDepuisItem(item, "google_drive_explorer_folder_item_saved_to_record")}>
                          {alreadyLinked ? "Dossier lié" : "Lier dossier"}
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.card, color:T.text, border:`1px solid ${T.border}` }} onClick={() => window.open(item.webViewLink || getDriveUrlForDoc(effectiveId || item.id, effectiveMimeType || item.mimeType), "_blank")}>Voir</button>
                        <button type="button" className="inv-btn inv-btn-sm inv-btn-blue" disabled={alreadyLinked || working} onClick={() => enregistrerDriveDocs([item], "google_drive_explorer_file")}>{alreadyLinked ? "Déjà lié" : "Lier"}</button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div style={{ color:T.textSub, fontSize:13, padding:"8px 0" }}>Chargement des liens Drive…</div>
      ) : links.length === 0 ? (
        <div style={{ color:T.textMuted, fontSize:13, padding:"8px 0", fontStyle:"italic" }}>
          Aucun document Google Drive lié. Cliquez sur <strong style={{ color:T.text }}>Explorer Google Drive</strong>, ouvrez ou sélectionnez le dossier client souhaité, puis cliquez sur <strong style={{ color:T.text }}>Lier dossier</strong> ou <strong style={{ color:T.text }}>Lier ce dossier à la fiche</strong>. Le dossier restera sauvegardé sur cette fiche.
        </div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
          {folders.length > 0 && (
            <div>
              <div style={{ color:T.text, fontSize:12, fontWeight:900, marginBottom:6 }}>Dossiers Drive liés</div>
              <div style={{ display:"flex", flexDirection:"column", gap:7 }}>
                {folders.map(link => {
                  const content = folderContents[link.file_id] || [];
                  const filesOnly = content.filter(f => !isGoogleDriveFolderItem(f));
                  return (
                    <div key={link.id} style={{ padding:10, borderRadius:RADIUS.md, background:T.card, border:`1px solid ${T.border}` }}>
                      <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                        {link.icon_url ? <img src={link.icon_url} alt="" style={{ width:18, height:18 }} /> : <span style={{ fontSize:18 }}>📁</span>}
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ color:T.text, fontSize:13, fontWeight:900, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{link.name}</div>
                          <div style={{ color:T.textSub, fontSize:11 }}>Dossier Drive · lié le {link.created_at ? new Date(link.created_at).toLocaleDateString("fr-FR") : "-"}</div>
                        </div>
                        <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.accentBg, color:T.accent, border:`1px solid ${T.accentBorder}` }} onClick={() => window.open(link.url, "_blank")}>Ouvrir</button>
                        <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.input, color:T.text, border:`1px solid ${T.border}` }} onClick={() => listerContenuDossier(link)} disabled={folderLoadingId === link.file_id}>
                          {folderLoadingId === link.file_id ? "Lecture…" : content.length ? "Actualiser" : "Voir fichiers"}
                        </button>
                        <button type="button" className="inv-btn inv-btn-sm" style={{ background:"rgba(225,90,90,.08)", color:"#e15a5a", border:"1px solid rgba(225,90,90,.25)" }} onClick={() => supprimerLien(link.id, link.name)}>Retirer</button>
                      </div>
                      {content.length > 0 && (
                        <div style={{ marginTop:10, display:"flex", flexDirection:"column", gap:6 }}>
                          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8 }}>
                            <div style={{ color:T.textSub, fontSize:11 }}>{content.length} élément(s) trouvé(s) dans ce dossier</div>
                            {filesOnly.length > 0 && <button type="button" className="inv-btn inv-btn-sm inv-btn-blue" onClick={() => lierFichiersDuDossier(filesOnly)}>Lier tous les fichiers</button>}
                          </div>
                          {content.map((file, idx) => renderDriveFileRow(file, idx, link.file_id))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {files.length > 0 && (
            <div>
              <div style={{ color:T.text, fontSize:12, fontWeight:900, marginBottom:6 }}>Documents Drive liés à la fiche</div>
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                {files.map(link => (
                  <div key={link.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 10px", borderRadius:RADIUS.md, background:T.card, border:`1px solid ${T.border}` }}>
                    {link.icon_url ? <img src={link.icon_url} alt="" style={{ width:18, height:18 }} /> : <span style={{ fontSize:18 }}>{getFileIcon(link.name)}</span>}
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ color:T.text, fontSize:13, fontWeight:800, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{link.name}</div>
                      <div style={{ color:T.textSub, fontSize:11 }}>{link.created_at ? new Date(link.created_at).toLocaleDateString("fr-FR") : "Drive"}{link.mime_type ? ` · ${link.mime_type}` : ""}{link.size_bytes ? ` · ${fmtSize(Number(link.size_bytes))}` : ""}</div>
                    </div>
                    <button type="button" className="inv-btn inv-btn-sm" style={{ background:T.accentBg, color:T.accent, border:`1px solid ${T.accentBorder}` }} onClick={() => window.open(link.url, "_blank")}>Ouvrir</button>
                    <button type="button" className="inv-btn inv-btn-sm" style={{ background:"rgba(225,90,90,.08)", color:"#e15a5a", border:"1px solid rgba(225,90,90,.25)" }} onClick={() => supprimerLien(link.id, link.name)}>Retirer</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DocumentsSection({ folder, T = THEMES_INV.dark, categories = null, lectureSeule = false }) {
  // folder = "clients/uuid" ou "biens/uuid"
  // lectureSeule : consultation et téléchargement uniquement (fiche Client V2).
  const [fichiers, setFichiers]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [uploading, setUploading]   = useState(false);
  const [uploadPct, setUploadPct]   = useState(0);
  const [erreur, setErreur]         = useState("");
  const [dragOver, setDragOver]     = useState(false);
  const fileRef                     = useRef();
  const hasCategories              = Array.isArray(categories) && categories.length > 0;
  const [activeCategory, setActiveCategory] = useState(hasCategories ? categories[0].id : "");
  const currentFolder              = hasCategories && activeCategory ? `${folder}/${activeCategory}` : folder;

  const BUCKET = "invest-documents";

  // Portail client : un document n'est visible par le client que si on l'a partagé ici.
  // Uniquement pour les dossiers « clients/<id> » (jamais les biens).
  const clientPartageId = String(folder || "").match(/^clients\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i)?.[1] || null;
  const [partages, setPartages] = useState({}); // chemin -> { id, statut }

  const charger = async () => {
    setLoading(true);
    const { data, error } = await supabase.storage.from(BUCKET).list(currentFolder, { sortBy: { column: "created_at", order: "desc" } });
    if (error) { setErreur("Bucket introuvable. Voir instructions ci-dessous."); setLoading(false); return; }
    setFichiers(data || []);
    if (clientPartageId) {
      const r = await supabase.from("invest_documents_partages").select("id,chemin,statut").eq("client_id", clientPartageId);
      setPartages(Object.fromEntries((r.data || []).map((x) => [x.chemin, { id: x.id, statut: x.statut }])));
    }
    setLoading(false);
    setErreur("");
  };

  const basculerPartage = async (nom) => {
    const chemin = `${currentFolder}/${nom}`;
    const libelle = nom.replace(/_\d{13}(\.\w+)$/, "$1");
    const existant = partages[chemin];
    const partageActif = existant?.statut === "partage";
    if (!partageActif && !window.confirm(`Partager « ${libelle} » avec le client ?\n\nIl pourra le télécharger depuis son espace client. Vous pourrez le retirer à tout moment.`)) return;
    setErreur("");
    let res;
    if (existant) {
      res = await supabase.from("invest_documents_partages")
        .update(partageActif ? { statut: "retire", retire_le: new Date().toISOString() } : { statut: "partage", retire_le: null, partage_le: new Date().toISOString() })
        .eq("id", existant.id).select("id");
    } else {
      const { data: u } = await supabase.auth.getUser();
      res = await supabase.from("invest_documents_partages")
        .insert({ client_id: clientPartageId, chemin, libelle, partage_par: u?.user?.email || null }).select("id");
    }
    if (res.error) { setErreur(`Partage : ${res.error.message}`); return; }
    if (!res.data?.length) { setErreur("Partage refusé : droits insuffisants."); return; }
    charger();
  };

  useEffect(() => { charger(); }, [currentFolder]);

  const uploader = async (files) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErreur("");
    for (const file of Array.from(files)) {
      if (file.size > 50 * 1024 * 1024) { setErreur(`${file.name} dépasse 50 Mo`); continue; }
      // Nom unique pour éviter les collisions
      const ext   = file.name.split(".").pop();
      const base  = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 40);
      const uname = `${base}_${Date.now()}.${ext}`;
      const path  = `${currentFolder}/${uname}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false });
      if (error) setErreur(`Erreur upload : ${error.message}`);
    }
    setUploading(false);
    charger();
  };

  const telecharger = async (nom) => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(`${currentFolder}/${nom}`, 300);
    if (error || !data?.signedUrl) { alert("Impossible de générer le lien."); return; }
    window.open(data.signedUrl, "_blank");
  };

  const supprimer = async (nom) => {
    if (!window.confirm(`Supprimer "${nom}" ?`)) return;
    await supabase.storage.from(BUCKET).remove([`${currentFolder}/${nom}`]);
    // Un fichier supprimé ne doit plus rester partagé avec le client.
    if (clientPartageId && partages[`${currentFolder}/${nom}`]?.statut === "partage") {
      await supabase.from("invest_documents_partages").update({ statut: "retire", retire_le: new Date().toISOString() }).eq("id", partages[`${currentFolder}/${nom}`].id);
    }
    charger();
  };

  const border  = T.border;
  const text    = T.text;
  const textSub = T.textSub;
  const accent  = T.accent;
  const card    = T.card;

  return (
    <div className="inv-card">
      <div className="inv-card-hd" style={{ justifyContent:"space-between" }}>
        <span>📎 Documents ({fichiers.length})</span>
        {!lectureSeule && <button
          className="inv-btn inv-btn-sm"
          style={{ background:"rgba(255,255,255,0.65)", color:"black", border:`1px solid ${T.border}` }}
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? "Upload…" : "＋ Ajouter"}
        </button>}
        <input
          ref={fileRef} type="file" multiple style={{ display:"none" }}
          onChange={e => uploader(e.target.files)}
        />
      </div>
      <div className="inv-card-bd">
        {hasCategories && (
          <div style={{display:"flex", gap:6, flexWrap:"wrap", marginBottom:12}}>
            {categories.map(cat => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className="inv-btn inv-btn-sm"
                  onClick={() => setActiveCategory(cat.id)}
                  style={{
                    background: active ? T.accentBg : T.input,
                    color: active ? T.accent : T.textSub,
                    border: `1px solid ${active ? T.accentBorder : T.border}`,
                  }}
                >
                  <span>{cat.icon}</span> {cat.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Zone drag & drop */}
        {!lectureSeule && <div
          style={{
            border: `2px dashed ${dragOver ? accent : border}`,
            borderRadius: 8, padding: "14px 12px", textAlign: "center",
            marginBottom: 12, cursor: "pointer", transition: "all .2s",
            background: dragOver ? `rgba(77,184,255,0.05)` : "transparent",
          }}
          onClick={() => fileRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); uploader(e.dataTransfer.files); }}
        >
          {uploading ? (
            <div style={{ fontSize: 13, color: accent }}>⏳ Upload en cours…</div>
          ) : (
            <div style={{ fontSize: 12, color: textSub }}>
              Glissez des fichiers ici ou <span style={{ color: accent, fontWeight: 700 }}>cliquez</span>
              <div style={{ fontSize: 11, marginTop: 4, opacity: .6 }}>PDF, images, Word, Excel… · max 50 Mo</div>
            </div>
          )}
        </div>}

        {/* Erreur */}
        {erreur && (
          <div style={{ fontSize: 12, color: "#e05c5c", marginBottom: 10, padding: "8px 10px", background: "rgba(224,92,92,0.08)", borderRadius: 6, border: "1px solid rgba(224,92,92,0.2)" }}>
            ⚠ {erreur}
            {erreur.includes("Bucket") && (
              <div style={{ marginTop: 6, lineHeight: 1.6, color: textSub }}>
                Créez le bucket dans Supabase :<br/>
                Storage → New bucket → Nom : <strong style={{color:text}}>invest-documents</strong> → Public : <strong style={{color:"#e05c5c"}}>OFF</strong> → Save<br/>
                Puis activez le RLS du bucket (voir documentation fournie).
              </div>
            )}
          </div>
        )}

        {/* Liste fichiers */}
        {loading ? (
          <div style={{ textAlign: "center", padding: "16px 0", color: textSub, fontSize: 13 }}>Chargement…</div>
        ) : fichiers.length === 0 ? (
          <div style={{ textAlign: "center", padding: "16px 0", color: textSub, fontSize: 13, fontStyle: "italic" }}>Aucun document</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {fichiers.map(f => (
              <div key={f.name} style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "8px 10px", borderRadius: 7,
                background: card, border: `1px solid ${border}`,
                transition: "background .12s",
              }}
                onMouseEnter={e => e.currentTarget.style.background = T.cardHover}
                onMouseLeave={e => e.currentTarget.style.background = card}
              >
                <span style={{ fontSize: 20, flexShrink: 0 }}>{getFileIcon(f.name)}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {/* Affiche le nom original sans le suffixe timestamp */}
                  <div style={{ fontSize: 13, fontWeight: 600, color: text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {f.name.replace(/_\d{13}(\.\w+)$/, "$1")}
                  </div>
                  <div style={{ fontSize: 11, color: textSub, marginTop: 1 }}>
                    {fmtSize(f.metadata?.size)}
                    {f.created_at && ` · ${new Date(f.created_at).toLocaleDateString("fr-FR", { day:"2-digit", month:"short", year:"numeric" })}`}
                  </div>
                </div>
                {clientPartageId && (() => { const actif = partages[`${currentFolder}/${f.name}`]?.statut === "partage"; return (
                  <button type="button" onClick={() => basculerPartage(f.name)} aria-pressed={actif}
                    title={actif ? "Partagé avec le client. Cliquer pour le retirer." : "Non partagé. Cliquer pour le partager avec le client."}
                    style={{ cursor: "pointer", fontSize: 11, fontWeight: 800, padding: "3px 8px", borderRadius: 999, whiteSpace: "nowrap",
                      border: `1px solid ${actif ? "#86efac" : border}`, background: actif ? "#dcfce7" : "transparent", color: actif ? "#166534" : textSub }}>
                    {actif ? "👁 Partagé client" : "Partager"}</button>); })()}
                <button
                  onClick={() => telecharger(f.name)}
                  style={{ background: "none", border: "none", cursor: "pointer", fontSize: 17, color: accent, padding: "2px 4px" }}
                  title="Télécharger / Ouvrir"
                >⬇️</button>
                {!lectureSeule && <button
                  onClick={() => supprimer(f.name)}
                  style={{ background: "none", border: "none", cursor: "pointer", fontSize: 17, color: "#e05c5c", padding: "2px 4px", opacity: .6 }}
                  title="Supprimer"
                  onMouseEnter={e => e.currentTarget.style.opacity = "1"}
                  onMouseLeave={e => e.currentTarget.style.opacity = ".6"}
                >🗑️</button>}
              </div>
            ))}
          </div>
        )}
        <GoogleDriveLinksSection folder={currentFolder} T={T} profil={null} />
      </div>
    </div>
  );
}

// Liste des collaborateurs Profero Invest utilisée par MissionParcoursClientCard
// (CRM.jsx) et MissionActionsCollaborateursDashboard (Dashboard.jsx).
const MISSION_COLLABORATEURS = [
  "Matthieu", "Tom", "Quentin", "Camille", "Loris", "François",
  "Client", "Courtier / Banque", "Notaire", "Agence", "Enedis", "Gestion locative",
];

// Honoraires de référence Profero Invest — utilisés par DirectionPilotageDashboard
// (Dashboard.jsx) et DashboardFinancier (Finance.jsx) pour les calculs prévisionnels.
const HONORAIRE_BASE_CONTRAT_HT = 1583;
const HONORAIRE_CONSEIL_MOYEN_HT = 7500;

// Statuts possibles d'une proposition (bien proposé à un client) — référencé par
// CRM.jsx (sélecteur dans FicheClient) et Biens.jsx (sélecteur dans FicheBien).
const STATUTS_PROP = ["proposé","intéressé","refusé","en analyse","offre en cours"];

// Barre de complétude réutilisable — utilisée par FicheClient (CRM.jsx) et
// FicheBien (Biens.jsx).
function CompletionBar({ label, value, color, T=THEMES_INV.dark }) {
  const pct = Math.max(0, Math.min(100, Number(value || 0)));
  return (
    <div style={{marginBottom:8}}>
      <div style={{display:"flex", justifyContent:"space-between", gap:8, marginBottom:4, fontSize:FONT.xs.size+1, color:T.textSub, fontWeight:700}}>
        <span>{label}</span><span style={{color}}>{pct}%</span>
      </div>
      <div style={{height:7, borderRadius:RADIUS.pill, background:T.input, border:`1px solid ${T.border}`, overflow:"hidden"}}>
        <div style={{height:"100%", width:`${pct}%`, background:color, borderRadius:RADIUS.pill}} />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ANNUAIRE INVEST
//
// L'implémentation vit dans ./annuaire.mjs : la MÊME règle d'appariement
// décide qui reçoit un e-mail côté serveur (veille quotidienne) et qui
// apparaît dans les sélecteurs côté interface. Deux copies auraient divergé.
// Ici, seulement le chargement Supabase et le hook React.
// ─────────────────────────────────────────────────────────────────────────────

async function chargerAnnuaireInvest() {
  const { data, error } = await supabase
    .from("utilisateurs").select("nom,email,role,actif").eq("actif", true).order("nom");
  if (error) {
    console.warn("[Invest] annuaire indisponible:", error.message);
    return ANNUAIRE_VIDE;
  }
  return indexerAnnuaire(data || []);
}

// Charge l'annuaire une fois par montage de composant.
function useAnnuaireInvest() {
  const [annuaire, setAnnuaire] = React.useState(ANNUAIRE_VIDE);
  React.useEffect(() => {
    let annule = false;
    chargerAnnuaireInvest().then(a => { if (!annule) setAnnuaire(a); });
    return () => { annule = true; };
  }, []);
  return annuaire;
}

// ─────────────────────────────────────────────────────────────────────────────
// CONTRAT DE NAVIGATION ENTRE ONGLETS
//
// Un seul vocabulaire pour tous les sauts d'un onglet à l'autre : l'émetteur
// (Dashboard, cloche de notifications, carte de fiche) décrit sa cible avec
// `NAV`, PageInvest la route, l'onglet destinataire la reçoit via sa prop
// `initialFilter`.
//
// Pourquoi un contrat et pas des appels au cas par cas : chaque onglet lisait
// jusqu'ici un `type` qui lui était propre. Le Dashboard envoyait
// `type:"fiche"` que ni le CRM ni Biens ne savaient interpréter, et le bouton
// « Ouvrir la fiche complète » atterrissait sur une liste non filtrée — sans
// erreur, donc sans que personne ne le remarque. Un vocabulaire unique rend
// ce genre de panne impossible : `normalizeNavTarget` refuse ce qu'elle ne
// sait pas router au lieu de l'ignorer.
//
// `normalizeNavTarget` traduit aussi l'ancien vocabulaire (type:"fiche",
// type:"open_bien", type:"statut"…) pour que les appels non encore migrés
// continuent de fonctionner pendant la transition.
// ─────────────────────────────────────────────────────────────────────────────

const NAV_TABS = [
  "dashboard", "prospection", "crm", "sourcing", "biens", "opportunites", "simulateur",
  "etat_des_lieux", "urbanisme", "structuration", "finance",
  "suivi_financier", "admin",
];

// Les trois seules intentions de navigation. `open` ouvre une fiche précise,
// `actions` ouvre une fiche sur son volet actions, `filter` filtre une liste.
const NAV_ACTIONS = ["open", "actions", "filter"];

const NAV = {
  ficheClient:   (id)               => ({ tab:"crm",         action:"open",    id }),
  ficheBien:     (id)               => ({ tab:"biens",       action:"open",    id }),
  ficheProspect: (id, sourceTable)  => ({ tab:"prospection", action:"open",    id, sourceTable }),
  ficheUrbanisme:(id)               => ({ tab:"urbanisme",   action:"open",    id }),
  ficheEDL:      (id)               => ({ tab:"etat_des_lieux", action:"open", id }),
  actionsClient: (id, actionId)     => ({ tab:"crm",         action:"actions", id, actionId }),
  filtre: (tab, key, value)         => ({ tab, action:"filter", key, value }),
};

// Ancien vocabulaire → nouveau. Chaque entrée correspond à un appel encore
// présent dans le code ; la table disparaîtra quand tous seront migrés.
const NAV_LEGACY = {
  fiche:      (f) => ({ action:"open",    id:f.id, sourceTable:f.sourceTable }),
  open_bien:  (f) => ({ action:"open",    id:f.bien_id || f.id }),
  actions:    (f) => ({ action:"actions", id:f.id, actionId:f.actionId }),
  statut:     (f) => ({ action:"filter",  key:"statut", value:f.value }),
  etape:      (f) => ({ action:"filter",  key:"etape",  value:f.value }),
};

// Renvoie une cible normalisée, ou `null` si elle n'est pas routable.
// Un `null` doit être signalé par l'appelant, jamais avalé : c'est le seul
// moyen de voir qu'un émetteur parle une langue que personne ne comprend.
function normalizeNavTarget(tab, filter) {
  if (!tab || !NAV_TABS.includes(tab)) return null;
  const f = filter && typeof filter === "object" ? filter : {};

  // Déjà au nouveau format.
  if (f.action && NAV_ACTIONS.includes(f.action)) {
    return { ...f, tab, _ts: f._ts || Date.now() };
  }

  // Ancien format nommé.
  const legacy = NAV_LEGACY[f.type];
  if (legacy) return { ...f, ...legacy(f), tab, _ts: Date.now() };

  // Filtres spéciaux historiques (sans_action, a_relancer, all…) : ils sont
  // propres à chaque onglet, on les laisse passer tels quels sous `filter`.
  if (f.type) return { ...f, action:"filter", key:f.type, value:f.value, tab, _ts: Date.now() };

  return { action:"filter", tab, _ts: Date.now() };
}

// Lecture d'une cible côté onglet destinataire : évite de répéter la même
// vérification défensive dans les cinq onglets qui la reçoivent.
function readNavTarget(initialFilter) {
  const t = initialFilter && typeof initialFilter === "object" ? initialFilter : null;
  if (!t) return { action:null, id:null, key:"", value:"" };
  return {
    action: t.action || (t.type ? "filter" : null),
    id:     t.id || t.bien_id || null,
    key:    t.key || t.type || "",
    value:  t.value ?? "",
    actionId: t.actionId || null,
    sourceTable: t.sourceTable || null,
  };
}

export {
  ROLES_EXTERNES_INVEST,
  chargerAnnuaireInvest,
  indexerAnnuaire,
  emailPourResponsable,
  responsablesInvest,
  estUtilisateurCourant,
  useAnnuaireInvest,
  NAV,
  NAV_TABS,
  NAV_ACTIONS,
  normalizeNavTarget,
  readNavTarget,
  MISSION_COLLABORATEURS,
  HONORAIRE_BASE_CONTRAT_HT,
  HONORAIRE_CONSEIL_MOYEN_HT,
  STATUTS_PROP,
  CompletionBar,
  INVEST_ACC,
  LOT_TYPES,
  NIVEAUX,
  GESTION_PRICES,
  DEFAULT_LOTS,
  BUDGET_SECTIONS,
  COMP_FISCA,
  pmt,
  fmt,
  fmtPct,
  fmtMois,
  actLots,
  initBudgetState,
  openFicheClientInvestisseurPDF,
  THEMES_INV,
  SU,
  WA,
  DA,
  IN,
  getCSS,
  CSS,
  NumInput,
  ETAPES_CLIENT,
  TYPES_PLANNING_INVEST,
  isoDate,
  getWeekRange,
  isActionLateOrThisWeek,
  normTxt,
  compareValues,
  SortableHeader,
  KPICard,
  DASH_STAGE_COLORS,
  fmtDashboardEur,
  fmtDashboardPct,
  safeDate,
  daysBetween,
  isFilledDash,
  getClientName,
  getBienLabel,
  getBienScore,
  isBienFicheComplete,
  hasSimulateurBien,
  isGeolocBien,
  CLIENT_STRATEGIES_INVEST,
  CLIENT_TRAVAUX_ACCEPTES,
  CLIENT_URGENCE_INVEST,
  CLIENT_FISCALITES_INVEST,
  OFFRE_STATUTS_INVEST,
  CLIENT_DOCUMENT_CHECKLIST,
  BIEN_DOCUMENT_CHECKLIST,
  emptyClientStrategy,
  clientStrategy,
  checklistPct,
  getNumberLoose,
  bienTotalCost,
  bienLotsCount,
  computeAutoBienScore,
  computeClientBienMatch,
  DashboardPanel,
  DashboardAlertList,
  FILE_ICONS,
  DOCUMENT_CATEGORIES_BIEN,
  GOOGLE_DRIVE_API_KEY,
  GOOGLE_DRIVE_CLIENT_ID,
  GOOGLE_DRIVE_APP_ID,
  GOOGLE_DRIVE_SCOPE,
  GOOGLE_DRIVE_LINKS_TABLE,
  getGoogleDriveConfig,
  GOOGLE_DRIVE_SCRIPT_PROMISES,
  loadExternalScriptOnce,
  GOOGLE_DRIVE_FOLDER_MIME,
  GOOGLE_DRIVE_SHORTCUT_MIME,
  isGoogleDriveFolderMime,
  isGoogleDriveShortcutMime,
  getDriveEffectiveId,
  getDriveEffectiveMimeType,
  isGoogleDriveFolderItem,
  isGoogleDriveShortcutItem,
  getDriveUrlForDoc,
  normalizeDriveDoc,
  getFileIcon,
  fmtSize,
  GoogleDriveLinksSection,
  DocumentsSection,
};
