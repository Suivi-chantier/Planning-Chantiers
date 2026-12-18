// ─────────────────────────────────────────────────────────────────────────────
// src/espacesPortail.mjs — Espaces du portail du groupe ouverts à un profil.
// Module pur : aucune base, aucune horloge, aucun effet de bord. Réexporté par
// src/constants.js (le front l'importe de là) ; contrôlé par
// scripts/verif-division-page.mjs.
// ─────────────────────────────────────────────────────────────────────────────

// utilisateurs.branches doit être un tableau, mais une ligne saisie à la main
// (SQL, import) peut contenir une chaîne : "renovation", '["renovation"]' ou
// '{renovation,invest}'. On tolère ces formats pour ne jamais planter l'UI.
export function normalizeBranches(v) {
  if (Array.isArray(v)) return v.length ? v : ["renovation"];
  if (typeof v === "string") {
    const s = v.trim();
    if (s.startsWith("[")) {
      try {
        const arr = JSON.parse(s);
        if (Array.isArray(arr) && arr.length) return arr;
      } catch { /* format inattendu → fallback ci-dessous */ }
    }
    const parts = s.replace(/[{}[\]"']/g, "").split(",").map(x => x.trim()).filter(Boolean);
    if (parts.length) return parts;
  }
  return ["renovation"];
}

// ─── ESPACE « PROFERO PLAN » ─────────────────────────────────────────────────
// Décision de François du 10/12/2026 : Profero Plan (étude de division de
// bâtiments) est un espace du portail, comme Profero Invest, ouvert à tous les
// collaborateurs du bureau. L'accès se décide ICI, à partir du rôle, sans rien
// écrire dans utilisateurs.branches : la branche « plan » est ajoutée en code.
export const BRANCHE_PLAN = "plan";
export const ROLES_PROFERO_PLAN = [
  "admin",
  "conducteur",
  "commercial",
  "comptable",
  "charge_affaires",
  // "super_admin",  // décision antérieure de François : « pas besoin ».
  //                 // Pour l'ouvrir, décommenter cette ligne (rien d'autre).
];
// Jamais d'accès pour ces rôles, même si la ligne ci-dessus changeait.
const ROLES_SANS_PROFERO_PLAN = ["ouvrier"];

export const normaliserRole = (r) => String(r || "").trim().replace(/\s+/g, "_").toLowerCase();

/** Vrai si le profil peut ouvrir l'espace Profero Plan (décidé par le rôle seul). */
export function aAccesProferoPlan(profil) {
  const role = normaliserRole(profil?.role);
  if (!role || ROLES_SANS_PROFERO_PLAN.includes(role)) return false;
  return ROLES_PROFERO_PLAN.includes(role);
}

// ─── ESPACE « PROFERO ÉNERGIE » ──────────────────────────────────────────────
// Projet profero-energie, tâche 2. Décision de François du 16/12/2026 : seul
// l'administrateur peut entrer dans Profero Énergie pour l'instant ; les autres
// rôles voient la carte « Bientôt disponible », non cliquable.
// Projet Pôle Énergie, tâche A.1. Décision de François du 17/12/2026 : « Les
// conducteurs aussi » — l'espace est ouvert à l'administrateur ET au
// conducteur. Commercial, comptable, chargé d'affaires et ouvrier restent sans
// accès (carte « Bientôt disponible »).
// Même principe que Profero Plan : l'accès se décide ICI, à partir du rôle,
// sans rien écrire dans utilisateurs.branches (la branche « energie » est
// ajoutée en code). Les pages propres à Énergie ont en plus leur propre liste
// de rôles (src/Energie/pagesEnergie.mjs).
export const BRANCHE_ENERGIE = "energie";
export const ROLES_PROFERO_ENERGIE = [
  "admin",       // décision de François du 16/12/2026
  "conducteur",  // décision de François du 17/12/2026 : « Les conducteurs aussi »
];
// Jamais d'accès pour ces rôles, même si la ligne ci-dessus changeait.
const ROLES_SANS_PROFERO_ENERGIE = ["ouvrier"];

/** Vrai si le profil peut ouvrir l'espace Profero Énergie (décidé par le rôle seul). */
export function aAccesProferoEnergie(profil) {
  const role = normaliserRole(profil?.role);
  if (!role || ROLES_SANS_PROFERO_ENERGIE.includes(role)) return false;
  return ROLES_PROFERO_ENERGIE.includes(role);
}

/**
 * Branches réellement ouvertes au profil : celles de utilisateurs.branches
 * (normalisées), plus « plan » et « energie » si le rôle y donne droit. Une
 * branche « plan » ou « energie » saisie en base pour un rôle non autorisé est
 * ignorée : le rôle décide. Fonction pure (aucun accès à la base), contrôlée
 * par scripts/verif-division-page.mjs et scripts/verif-energie-acces.mjs.
 */
export function branchesEffectives(profil) {
  const base = normalizeBranches(profil?.branches).filter((b) => b !== BRANCHE_PLAN && b !== BRANCHE_ENERGIE);
  const ajoutees = [
    ...(aAccesProferoPlan(profil) ? [BRANCHE_PLAN] : []),
    ...(aAccesProferoEnergie(profil) ? [BRANCHE_ENERGIE] : []),
  ];
  if (ajoutees.length) return [...base, ...ajoutees];
  return base.length ? base : ["renovation"]; // même repli que normalizeBranches
}

// ─── OUVRIR PROFERO PLAN SUR UN BIEN (avant l'achat) ─────────────────────────
// Projet visite-terrain-plan-decoupe, tâche 5 : depuis la fiche d'un bien
// (onglet Visite terrain), « Étudier la découpe dans Profero Plan » range
// l'identifiant du bien dans sessionStorage sous CLE_PLAN_BIEN puis émet
// l'événement EVT_OUVRIR_PLAN_BIEN ; App.jsx ouvre l'espace Profero Plan si
// aAccesProferoPlan(profil), et la page lit (puis efface) l'identifiant.
export const EVT_OUVRIR_PLAN_BIEN = "profero:ouvrir-plan-bien";
export const CLE_PLAN_BIEN = "profero-plan-bien";
const RE_UUID_BIEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Range la demande d'ouverture (stockage fourni par l'appelant : sessionStorage). Faux si l'identifiant est invalide. */
export function demanderPlanPourBien(stockage, bienId) {
  if (!stockage || !RE_UUID_BIEN.test(String(bienId ?? ""))) return false;
  try { stockage.setItem(CLE_PLAN_BIEN, String(bienId)); return true; } catch { return false; }
}

/** Lit la demande (sans l'effacer) → identifiant du bien ou null. */
export function lireDemandePlanBien(stockage) {
  if (!stockage) return null;
  try {
    const v = stockage.getItem(CLE_PLAN_BIEN);
    return RE_UUID_BIEN.test(String(v ?? "")) ? String(v) : null;
  } catch { return null; }
}

/** Efface la demande une fois lue (une seule ouverture sur ce bien). */
export function effacerDemandePlanBien(stockage) {
  try { stockage?.removeItem(CLE_PLAN_BIEN); } catch { /* rien à effacer */ }
}
