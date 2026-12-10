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

const normaliserRole = (r) => String(r || "").trim().replace(/\s+/g, "_").toLowerCase();

/** Vrai si le profil peut ouvrir l'espace Profero Plan (décidé par le rôle seul). */
export function aAccesProferoPlan(profil) {
  const role = normaliserRole(profil?.role);
  if (!role || ROLES_SANS_PROFERO_PLAN.includes(role)) return false;
  return ROLES_PROFERO_PLAN.includes(role);
}

/**
 * Branches réellement ouvertes au profil : celles de utilisateurs.branches
 * (normalisées), plus « plan » si le rôle y donne droit. Une branche « plan »
 * saisie en base pour un rôle non autorisé est ignorée : le rôle décide.
 * Fonction pure (aucun accès à la base), contrôlée par
 * scripts/verif-division-page.mjs.
 */
export function branchesEffectives(profil) {
  const base = normalizeBranches(profil?.branches).filter((b) => b !== BRANCHE_PLAN);
  if (aAccesProferoPlan(profil)) return [...base, BRANCHE_PLAN];
  return base.length ? base : ["renovation"]; // même repli que normalizeBranches
}
