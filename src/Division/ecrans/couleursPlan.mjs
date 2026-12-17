// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — couleurs des écrans (projet design-profero-plan, tâche 2).
// Module PUR (aucun accès Supabase, aucune horloge) ; façade : couleursPlan.js.
//
// Un seul endroit pour les couleurs des écrans de src/Division/ecrans :
//   - ACCENT_PLAN : le gris de Profero Plan (BRANCH_ACCENTS.plan de
//     src/constants.js) décliné pour le thème clair et le thème sombre. Le
//     bouton principal est plein : gris foncé #4B5563 et texte blanc en clair,
//     gris clair #C4C9D0 et texte foncé en sombre (le gris #5F6670 serait trop
//     proche du fond sombre et ressemblerait à un bouton désactivé) ;
//   - ETATS : les couleurs d'état, une variante par thème —
//       succes   : identifié, confirmé, conforme, possible, validé ;
//       reserve  : réserve, limité, observé, conditionnel ;
//       bloquant : bloquant, impossible, refusé, erreur ;
//       inconnu  : inconnu, proposé à confirmer, non calculable ;
//       info     : information (gris de Profero Plan, plus de bleu vif) ;
//     le texte de chaque état atteint un contraste d'au moins 4,5:1 sur sa
//     pastille, sur les cartes et sur le fond de page (contrôlé par
//     scripts/verif-plan-design-couleurs.mjs) ;
//   - DESSIN : les couleurs de dessin du plan (types d'éléments, lots,
//     sélection, grille, étiquettes). Ces couleurs ne dépendent pas du thème
//     et gardent le sens qu'elles avaient avant la tâche 2 (mêmes valeurs) ;
//   - PLAN_THEME (tâche 8) : en thème sombre, le cadre du plan et les
//     miniatures passent sur fond sombre par un filtre d'affichage (inversion
//     des clartés, teinte conservée) : un trait foncé devient clair, un bleu
//     reste bleu, un orange reste orange. Les valeurs de DESSIN ne changent
//     pas ; couleurAffichee() donne la couleur réellement vue, et le
//     contraste traits / textes sur le fond sombre est contrôlé par
//     scripts/verif-plan-design-plan.mjs.
// ─────────────────────────────────────────────────────────────────────────────

// ── Thème : déduit du fond de page (THEMES.dark.bg / THEMES.light.bg) ───────
function canaux(couleur) {
  const s = String(couleur || "").trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}
export function luminance(couleur) {
  const c = canaux(couleur);
  if (!c) return null;
  const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Thème des écrans : « sombre » si le fond de page est foncé, sinon « clair ». */
export function themePlan(T) {
  const l = luminance(T?.bg);
  return l !== null && l < 0.4 ? "sombre" : "clair";
}

// ── Accent gris de Profero Plan ──────────────────────────────────────────────
export const ACCENT_PLAN = Object.freeze({
  clair: Object.freeze({
    texte: "#4B5563",            // liens, onglet actif, contours (accentDark)
    principalFond: "#4B5563",    // bouton principal plein
    principalTexte: "#ffffff",
    principalSurvol: "#374151",
    bord: "#6B7280",             // contour du bouton secondaire
    fond10: "rgba(95,102,112,0.10)",
    fond20: "rgba(95,102,112,0.20)",
    barre: "#5F6670",            // barres de complétude
  }),
  sombre: Object.freeze({
    texte: "#C4C9D0",            // accentLight
    principalFond: "#C4C9D0",
    principalTexte: "#1a1f2e",
    principalSurvol: "#D9DDE2",
    bord: "#9CA3AF",
    fond10: "rgba(196,201,208,0.10)",
    fond20: "rgba(196,201,208,0.20)",
    barre: "#C4C9D0",
  }),
});
export const accentPlan = (T) => ACCENT_PLAN[themePlan(T)];

// ── Couleurs d'état ──────────────────────────────────────────────────────────
export const ETATS = Object.freeze({
  clair: Object.freeze({
    succes: Object.freeze({ texte: "#166534", fond: "rgba(22,163,74,0.12)", bord: "#16a34a" }),
    reserve: Object.freeze({ texte: "#92400e", fond: "rgba(217,119,6,0.12)", bord: "#d97706" }),
    bloquant: Object.freeze({ texte: "#b42323", fond: "rgba(225,90,90,0.12)", bord: "#e15a5a" }),
    inconnu: Object.freeze({ texte: "#475569", fond: "rgba(100,116,139,0.14)", bord: "#94a3b8" }),
    info: Object.freeze({ texte: "#374151", fond: "rgba(95,102,112,0.12)", bord: "#5F6670" }),
  }),
  sombre: Object.freeze({
    succes: Object.freeze({ texte: "#86efac", fond: "rgba(34,197,94,0.16)", bord: "#22c55e" }),
    reserve: Object.freeze({ texte: "#fcd34d", fond: "rgba(245,158,11,0.16)", bord: "#f59e0b" }),
    bloquant: Object.freeze({ texte: "#fca5a5", fond: "rgba(239,68,68,0.16)", bord: "#ef4444" }),
    inconnu: Object.freeze({ texte: "#cbd5e1", fond: "rgba(148,163,184,0.16)", bord: "#94a3b8" }),
    info: Object.freeze({ texte: "#C4C9D0", fond: "rgba(196,201,208,0.12)", bord: "#9CA3AF" }),
  }),
});
export const TONS = Object.freeze(["succes", "reserve", "bloquant", "inconnu", "info"]);

/** Couleurs d'état du thème courant : { succes, reserve, bloquant, inconnu, info }. */
export const couleursEtat = (T) => ETATS[themePlan(T)];
/** Couleurs d'un état (ton inconnu → « inconnu », jamais une couleur de succès par défaut). */
export const etat = (T, ton) => couleursEtat(T)[ton] || couleursEtat(T).inconnu;

// Statuts du moteur → ton d'état (affichage seulement ; les statuts ne changent pas).
export const TON_STATUT = Object.freeze({
  // validation de la géométrie
  VALIDATED: "succes", VALIDATED_WITH_RESERVES: "reserve", REFUSED: "bloquant", STALE: "inconnu", NONE: "inconnu",
  // bilan du relevé
  READY: "succes", READY_WITH_RESERVES: "reserve", LIMITED: "reserve", NOT_READY: "bloquant", NON_CALCULABLE: "inconnu",
  // confirmation des équipements
  CONFIRMED: "succes", OBSERVED: "reserve", PROPOSED: "inconnu",
  // verdicts des règles
  validated: "succes", conditional: "reserve", blocking: "bloquant", unknown: "inconnu", info: "info", neutral: "inconnu",
});
export const tonStatut = (statut) => TON_STATUT[statut] || "inconnu";

// ── Variables CSS : posées sur la page (stylesPlanV2 → page), elles portent le
// thème jusqu'aux petits éléments qui ne reçoivent pas T (pastilles, alertes,
// liens). VAR.etat.succes.texte → "var(--pp-succes-texte)", etc.
const nomVar = (...p) => `--pp-${p.join("-")}`;
export function variablesCss(T) {
  const out = {};
  const e = couleursEtat(T);
  for (const ton of TONS) for (const k of ["texte", "fond", "bord"]) out[nomVar(ton, k)] = e[ton][k];
  const a = accentPlan(T);
  for (const k of Object.keys(a)) out[nomVar("accent", k)] = a[k];
  const p = fondPlan(T);
  out[nomVar("plan", "fond")] = p.fond;
  out[nomVar("plan", "apercu")] = p.apercu;
  out[nomVar("plan", "filtre")] = p.filtre;
  return out;
}
export const VAR = Object.freeze({
  // Fond des miniatures du plan (tâche 8) ; hors de la page (variables absentes) : rendu du thème clair (DESSIN.fond, DESSIN.fondApercu).
  plan: Object.freeze({ fond: "var(--pp-plan-fond, #ffffff)", apercu: "var(--pp-plan-apercu, #f8fafc)", filtre: "var(--pp-plan-filtre, none)" }),
  etat: Object.freeze(Object.fromEntries(TONS.map((ton) => [ton,
    Object.freeze(Object.fromEntries(["texte", "fond", "bord"].map((k) => [k, `var(${nomVar(ton, k)})`])))]))),
  accent: Object.freeze(Object.fromEntries(Object.keys(ACCENT_PLAN.clair).map((k) => [k, `var(${nomVar("accent", k)})`]))),
});
/** Style d'un lien d'action (« Localiser », « Comparer les versions ») : gris de Profero Plan, souligné. */
export const LIEN = Object.freeze({ border: 0, background: "none", padding: 0, color: VAR.accent.texte, cursor: "pointer", fontFamily: "inherit",
  fontSize: "inherit", fontWeight: 700, textDecoration: "underline" });

// ── Fenêtres par-dessus la page ──────────────────────────────────────────────
export const VOILE_MODALE = "rgba(15,23,42,0.45)";
export const OMBRE_MODALE = "0 20px 50px rgba(0,0,0,0.25)";

// ── Couleurs de dessin du plan (indépendantes du thème, sens inchangé) ──────
export const DESSIN = Object.freeze({
  fond: "#ffffff",
  fondApercu: "#f8fafc",
  grille: "#eef0f4",
  axe: "#c7cdd8",
  etiquette: "#172033",
  etiquetteSecondaire: "#556074",
  echelle: "#10213f",
  mesure: "#0f172a",
  selection: "#d6246e",
  selectionFond: "rgba(214,36,110,0.08)",
  apercuFond: "rgba(214,36,110,0.15)",
  nuageReleve: "#64748b",
  stations: "#be185d",
  empreinteDefaut: "rgba(107,114,128,0.45)",
  contrainteTrait: "#111827",
  contrainteFond: "#ffffff",
  pieceContour: "#1d4ed8",
  equipementFond: "rgba(255,255,255,0.6)",
  etiquetteFond: "#ffffff",
  etiquetteLot: "#0f172a",
  etiquetteHorsLot: "#475569",
  // aperçu d'une correction de pièces qui se recouvrent (plan-decoupe-premiers-retours, tâche 4) : trait et fond par rôle
  correction: Object.freeze({
    nouvelle: Object.freeze({ trait: "#15803d", fond: "rgba(21,128,61,0.15)" }),
    agrandie: Object.freeze({ trait: "#0369a1", fond: "rgba(3,105,161,0.15)" }),
    reduite: Object.freeze({ trait: "#b45309", fond: "rgba(180,83,9,0.15)" }),
    inchangee: Object.freeze({ trait: "#475569", fond: "rgba(71,85,105,0.08)" }),
  }),
  // confirmation des équipements dessinés sur le plan
  confirmation: Object.freeze({ CONFIRMED: "#15803d", OBSERVED: "#b45309", PROPOSED: "#64748b" }),
  // types d'éléments (affichagePlan.mjs)
  element: Object.freeze({
    WALL: "#1f2937", DOOR: "#c2410c", WINDOW: "#0369a1", OPENING: "#ea580c", ROOM: "#1d4ed8", ENVELOPE: "#0f766e", AUTRE: "#6b7280",
  }),
  remplissage: Object.freeze({
    murIdentifie: "rgba(31,41,55,0.35)", mur: "rgba(107,114,128,0.12)", piece: "rgba(59,130,246,0.08)",
    enveloppe: "rgba(15,118,110,0.04)", autre: "rgba(148,163,184,0.06)",
  }),
  // lots des scénarios de découpe (decoupes.mjs)
  lots: Object.freeze(["#2563eb", "#16a34a", "#d97706", "#9333ea", "#dc2626", "#0891b2", "#65a30d", "#db2777"]),
  commun: Object.freeze({ fond: "#64748b", trait: "#334155" }),
  communCree: Object.freeze({ fond: "#94a3b8", trait: "#1e293b" }),
  nonAffecte: Object.freeze({ fond: "#ffffff", trait: "#9ca3af" }),
  // redécoupage (modeB.mjs)
  cloison: "#b91c1c",
  cloisonTrait: "#7f1d1d",
  cloisonFond: "rgba(185,28,28,0.07)",
  porteMurExistant: "#f59e0b",
  porteNeuve: "#ffffff",
  porteTrait: "#0f172a",
  // usages (usagesEcran.mjs) : couleur par classe d'usage, espace choisi
  usage: Object.freeze({ L: "#2563eb", LK: "#2563eb", B: "#16a34a", K: "#d97706", W: "#0891b2", T: "#0891b2", U: "#0891b2",
    E: "#9333ea", D: "#9333ea", S: "#64748b" }),
  usageDefaut: "#64748b",
  usageVide: "#ffffff",
  usageSansUsage: "#9ca3af",
  usageChoisi: "#dc2626",
  usageChoisiFond: "rgba(220,38,38,0.06)",
});

// ── Fond du plan selon le thème (tâche 8, constat D4 de l'audit) ────────────
// Thème clair : feuille blanche, couleurs de DESSIN telles quelles.
// Thème sombre : filtre d'affichage FILTRE_PLAN_SOMBRE posé sur le cadre du plan
// (et sur les miniatures) ; fond, grille et axes sont donnés AVANT filtre (gris
// clairs qui deviennent des gris foncés). Rien n'est recalculé : seul l'affichage
// du cadre change, les données et les couleurs de DESSIN restent les mêmes.
export const FILTRE_PLAN_SOMBRE = "invert(1) hue-rotate(180deg)";
export const PLAN_THEME = Object.freeze({
  clair: Object.freeze({ fond: DESSIN.fond, apercu: DESSIN.fondApercu, grille: DESSIN.grille, axe: DESSIN.axe, filtre: "none" }),
  sombre: Object.freeze({ fond: "#e5e5e5", apercu: "#e1e1e1", grille: "#d2d2d2", axe: "#b2b2b2", filtre: FILTRE_PLAN_SOMBRE }),
});
/** Fond, grille, axes et filtre du cadre du plan pour le thème courant. */
export const fondPlan = (T) => PLAN_THEME[themePlan(T)];

// Matrice de « hue-rotate(180deg) » (Filter Effects, W3C) appliquée après « invert(1) ».
const ROTATION_180 = [[-0.574, 1.43, 0.144], [0.426, 0.43, 0.144], [0.426, 1.43, -0.856]];
const hex2 = (v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
/**
 * Couleur réellement vue à l'écran pour une couleur de dessin (opaque) :
 * telle quelle en clair, après FILTRE_PLAN_SOMBRE en sombre. null si illisible.
 */
export function couleurAffichee(couleur, theme = "clair") {
  const c = canaux(couleur);
  if (!c) return null;
  if (theme !== "sombre") return `#${c.map(hex2).join("")}`;
  const inv = c.map((v) => (255 - v) / 255);
  return `#${ROTATION_180.map((l) => hex2(255 * Math.min(1, Math.max(0, l[0] * inv[0] + l[1] * inv[1] + l[2] * inv[2])))).join("")}`;
}
/** Rapport de contraste (WCAG) entre deux couleurs ; null si l'une est illisible. */
export function contraste(a, b) {
  const la = luminance(a), lb = luminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
