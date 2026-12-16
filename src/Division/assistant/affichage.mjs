// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — assistant IA : règles d'affichage PURES (panneau de
// Profero Plan, AssistantPanel.tsx : Rich, usageLine, raccourcis).
// ─────────────────────────────────────────────────────────────────────────────

/** Raccourcis (SHORTCUTS) : ceux qui s'appuient sur des outils disponibles. */
export const RACCOURCIS = Object.freeze([
  { libelle: "Contraintes du niveau", texte: "Quelles contraintes sont connues sur ce niveau, et lesquelles manquent ?" },
  { libelle: "Données à renseigner", texte: "Quelles informations dois-je renseigner pour améliorer l'analyse ?" },
  { libelle: "Vue d'ensemble", texte: "Fais une analyse de l'étude : niveaux, plans et validations." },
  { libelle: "Découpe en T2 ?", texte: "Propose une recherche de découpes privilégiant les T2." },
]);

const GENRE_RUBRIQUE = { "faits vérifiés": "valide", "hypothèses": "inconnu", "recommandations": "info", "limites": "conditionnel" };

/**
 * Rendu minimal et sûr du texte (Rich) : aucune balise interprétée ; rubriques
 * « **Titre** suite », puces « - » (sous-puce si indentée), paragraphes.
 */
export function blocsTexte(texte) {
  const out = [];
  for (const ligne of String(texte || "").split("\n")) {
    const h = /^\*\*(.+?)\*\*(.*)$/.exec(ligne.trim());
    if (h) out.push({ genre: "rubrique", titre: h[1], suite: h[2], pastille: GENRE_RUBRIQUE[h[1].toLowerCase().trim()] || null });
    else if (/^\s*-\s/.test(ligne)) out.push({ genre: "puce", texte: ligne.replace(/^\s*-\s/, ""), sous: /^\s{2,}-/.test(ligne) });
    else if (ligne.trim()) out.push({ genre: "paragraphe", texte: ligne });
  }
  return out;
}

const nombreFr = (n, d) => Number(n).toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/ /g, " ");

/** Consommation d'une réponse (usageLine) : jamais de coût inventé. */
export function ligneUsage(m) {
  const u = m?.usage || {};
  const jetons = u.input_tokens == null || u.output_tokens == null ? "jetons non communiqués" : `${u.input_tokens} + ${u.output_tokens} jetons`;
  const cout = u.cost_estimate == null ? "coût non disponible" : `coût estimé ≈ ${nombreFr(u.cost_estimate, 4)} ${u.currency === "EUR" ? "€" : u.currency || ""}`.trim();
  return `${m?.model ?? m?.provider ?? ""} · ${u.calls ?? 0} appel(s) · ${u.tool_calls ?? 0} outil(s) · ${jetons} · ${cout}`;
}

/** Valeur d'un changement (fmtVal). */
export const texteChangement = (v) => (typeof v === "boolean" ? (v ? "oui" : "non") : v !== null && typeof v === "object" ? JSON.stringify(v) : String(v));
