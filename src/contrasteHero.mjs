// ════════════════════════════════════════════════════════════════════════════
// Contraste du bandeau sombre (MobileHero) — module pur, sans effet de bord.
//
// Demande de François du 05/12/2026 (tâche 14 du projet refonte Opération) :
// les petits textes des cases du bandeau étaient trop pâles (4,7 à 5,1:1 mesurés
// sur sa capture). Ce module :
//   - calcule le ratio de contraste WCAG 2.x entre deux couleurs, avec la
//     composition des couleurs semi-transparentes (rgba) sur le fond réel ;
//   - porte les couleurs RETENUES pour le bandeau, ses cases et ses pastilles
//     (src/mobileUI.jsx les lit ; scripts/verif-contraste-bandeau.mjs vérifie
//     leurs ratios sur le fond le plus clair du dégradé, halo compris).
// Cibles : sous-textes et libellés ≥ 7:1, valeurs ≥ 10:1.
// ════════════════════════════════════════════════════════════════════════════

// ── Couleurs ────────────────────────────────────────────────────────────────
// Renvoie { r, g, b, a } (r, g, b de 0 à 255, a de 0 à 1) ou null si illisible.
export function lireCouleur(c) {
  if (typeof c !== "string") return null;
  const s = c.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) {
    const [r, g, b] = m[1].split("").map((x) => parseInt(x + x, 16));
    return { r, g, b, a: 1 };
  }
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) {
    return {
      r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16),
      a: m[2] ? parseInt(m[2], 16) / 255 : 1,
    };
  }
  m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] };
  return null;
}

// Pose `dessus` (éventuellement transparent) sur `dessous` (opaque) : couleur vue.
export function composer(dessus, dessous) {
  const h = typeof dessus === "string" ? lireCouleur(dessus) : dessus;
  const b = typeof dessous === "string" ? lireCouleur(dessous) : dessous;
  if (!h || !b) return null;
  const a = h.a;
  return { r: h.r * a + b.r * (1 - a), g: h.g * a + b.g * (1 - a), b: h.b * a + b.b * (1 - a), a: 1 };
}

// Compose une pile de calques, du fond (premier, opaque) vers le dessus.
export function empiler(...calques) {
  let fond = typeof calques[0] === "string" ? lireCouleur(calques[0]) : calques[0];
  for (const c of calques.slice(1)) fond = composer(c, fond);
  return fond;
}

// Luminance relative WCAG 2.x.
export function luminance(c) {
  const k = typeof c === "string" ? lireCouleur(c) : c;
  if (!k) return null;
  const lin = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin(k.r) + 0.7152 * lin(k.g) + 0.0722 * lin(k.b);
}

// Ratio de contraste WCAG entre un texte (éventuellement transparent) et un fond opaque.
export function ratioContraste(texte, fond) {
  const f = typeof fond === "string" ? lireCouleur(fond) : fond;
  const t = composer(texte, f);
  if (!t || !f) return null;
  const l1 = luminance(t), l2 = luminance(f);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export const arrondiRatio = (x) => (x == null ? null : Math.round(x * 100) / 100);

// ── Couleurs retenues pour le bandeau ───────────────────────────────────────
// Dégradé du bandeau (inchangé) : #1c2536 → #2f3a52 → #3a3050. Les deux tons
// les plus clairs sont ceux sur lesquels on mesure.
export const FONDS_CLAIRS_BANDEAU = ["#3a3050", "#2f3a52"];

// Halos : atténués (avant : accent à 0x50 = 31 % et bleu à 25 %) pour ne plus
// éclaircir le fond sous les textes.
export const HALO_ACCENT_ALPHA_HEX = "22"; // 0x22 / 255 ≈ 13 %
export const HALO_BLEU = "rgba(91,138,245,0.12)";

export const HERO = {
  // Cases et pastilles : PLUS SOMBRES que le fond (avant rgba(255,255,255,0.07)).
  caseFond: "rgba(0,0,0,0.24)",
  caseFondActif: "rgba(0,0,0,0.34)",
  caseFondSurvol: "rgba(0,0,0,0.32)",
  caseBordure: "rgba(255,255,255,0.14)",
  // Textes
  valeur: "#ffffff",
  libelle: "rgba(255,255,255,0.86)",   // avant 0.65 (titres des cases)
  sous: "rgba(255,255,255,0.9)",       // avant 0.6 (petits textes gris)
  eyebrow: "rgba(255,255,255,0.86)",   // avant 0.6
  // Tons pour fond sombre (éclaircis) : sous-texte ou valeur colorés.
  tons: {
    neutre: "rgba(255,255,255,0.9)",
    vert: "#86efac",
    orange: "#fcd34d",
    rouge: "#fecaca",
    bleu: "#c7d7fe",
  },
  // Tailles minimales
  taillesMin: { libelle: 11.5, sous: 12.5, valeur: 18 },
};

// Anciennes couleurs (avant le 06/12/2026), pour le tableau avant / après.
export const HERO_AVANT = {
  caseFond: "rgba(255,255,255,0.07)",
  haloAccentAlpha: 0x50 / 255,
  haloBleu: "rgba(91,138,245,0.25)",
  valeur: "#ffffff",
  libelle: "rgba(255,255,255,0.65)",
  sous: "rgba(255,255,255,0.6)",
  tons: { vert: "#4ade80", orange: "#fbbf24", rouge: "#f87171" },
};

// Accent par défaut du bandeau (jaune Profero) : couleur du halo principal.
export const ACCENT_DEFAUT = "#FFC200";

// Fond effectif le plus défavorable d'une case : fond clair du dégradé
// + halo d'accent pris en son centre (opacité maximale) + halo bleu pris en
// son centre + fond de la case. Les deux halos sont superposés, ce qui n'arrive
// jamais à l'écran (ils sont dans deux coins opposés) : la mesure est prudente.
export function fondCasePireCas({ fond, haloAccentAlpha, haloBleu, caseFond, accent = ACCENT_DEFAUT }) {
  const a = lireCouleur(accent) || { r: 255, g: 255, b: 255 };
  return empiler(fond, `rgba(${a.r},${a.g},${a.b},${haloAccentAlpha})`, haloBleu, caseFond);
}

export function ratiosBandeau(jeu, fond, accent = ACCENT_DEFAUT) {
  const f = fondCasePireCas({
    fond, accent,
    haloAccentAlpha: jeu.haloAccentAlpha,
    haloBleu: jeu.haloBleu,
    caseFond: jeu.caseFond,
  });
  const r = (c) => arrondiRatio(ratioContraste(c, f));
  return {
    valeur: r(jeu.valeur),
    libelle: r(jeu.libelle),
    sous: r(jeu.sous),
    sousVert: r(jeu.tons.vert),
    sousOrange: r(jeu.tons.orange),
    sousRouge: r(jeu.tons.rouge),
  };
}

export const JEU_APRES = {
  ...HERO,
  haloAccentAlpha: parseInt(HALO_ACCENT_ALPHA_HEX, 16) / 255,
  haloBleu: HALO_BLEU,
};
export const JEU_AVANT = HERO_AVANT;

// Anciennes couleurs vives utilisées pour les chiffres et petits textes du
// bandeau → version éclaircie lisible sur fond sombre (≥ 7:1). Les icônes
// gardent leur couleur vive (ce ne sont pas des textes).
export const COULEURS_LISIBLES_BANDEAU = {
  "#fbbf24": HERO.tons.orange, "#f59e0b": HERO.tons.orange, "#fcd34d": HERO.tons.orange,
  "#f87171": HERO.tons.rouge, "#ef4444": HERO.tons.rouge, "#fca5a5": HERO.tons.rouge, "#fecaca": HERO.tons.rouge,
  "#4ade80": HERO.tons.vert, "#22c55e": HERO.tons.vert, "#86efac": HERO.tons.vert,
  "#8ab0ff": HERO.tons.bleu, "#5b8af5": HERO.tons.bleu, "#c7d7fe": HERO.tons.bleu,
  "#f5a623": HERO.tons.orange, "#e15a5a": HERO.tons.rouge, "#94a3b8": HERO.tons.neutre,
  "rgba(255,255,255,0.6)": HERO.sous, "rgba(255,255,255,0.65)": HERO.sous, "rgba(255,255,255,0.7)": HERO.sous, "rgba(255,255,255,0.75)": HERO.sous,
  "#fff": HERO.valeur, "#ffffff": HERO.valeur,
};
export function couleurLisibleBandeau(c) {
  if (typeof c !== "string") return c;
  return COULEURS_LISIBLES_BANDEAU[c.trim().toLowerCase()] || c;
}

// Couleur de ton → couleur lisible sur le bandeau. Accepte les noms (neutre,
// vert, orange, rouge, bleu) ; toute autre valeur → neutre.
export function couleurTonHero(ton) {
  return HERO.tons[ton] || HERO.tons.neutre;
}
