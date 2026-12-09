// src/Renovation/accueilJustificatifs.mjs — présentation de la page
// « Justificatifs entreprise » (PageJustificatifsEntreprise.jsx), demande de
// François du 05/12/2026 : même présentation que Banque / Bilan de semaine.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// ne calcule AUCUN chiffre : il range dans les cases du bandeau les comptes
// déjà faits par comptesParEtat (securiteEntreprise.mjs), avec les mêmes mots
// qu'avant.
//
// Règle (CLAUDE.md) : liste en chargement → « … » ; liste illisible → « — »,
// jamais 0 (une liste illisible n'est pas une liste vide).

export const TONS_JUSTIFICATIFS = Object.freeze({ NEUTRE: "neutre", ALERTE: "alerte", ATTENTION: "attention", OK: "ok" });

const s = (n) => (n > 1 ? "s" : "");

/**
 * @param {object} p
 * @param {boolean} p.charge  la liste a fini de charger
 * @param {string|null} p.erreur  liste illisible
 * @param {object} p.comptes  comptesParEtat(lignes)
 * @returns {Array<{cle, libelle, valeur, sous, ton}>}
 */
export function tuilesJustificatifsEntreprise({ charge = false, erreur = null, comptes = {} }) {
  const c = { valide: 0, expire_bientot: 0, expire: 0, sans_expiration: 0, inconnu: 0, ...(comptes || {}) };
  const inconnu = !charge ? "…" : erreur ? "—" : null;
  const sousInconnu = !charge ? "chargement…" : "liste illisible";
  const t = [
    { cle: "expire", libelle: "Expirés", valeur: inconnu ?? String(c.expire),
      sous: inconnu ? sousInconnu : `expiré${s(c.expire)}`,
      ton: !inconnu && c.expire > 0 ? TONS_JUSTIFICATIFS.ALERTE : TONS_JUSTIFICATIFS.NEUTRE },
    { cle: "expire_bientot", libelle: "Bientôt expirés", valeur: inconnu ?? String(c.expire_bientot),
      sous: inconnu ? sousInconnu : `expire${c.expire_bientot > 1 ? "nt" : ""} sous 30 jours`,
      ton: !inconnu && c.expire_bientot > 0 ? TONS_JUSTIFICATIFS.ATTENTION : TONS_JUSTIFICATIFS.NEUTRE },
    { cle: "valide", libelle: "Valides", valeur: inconnu ?? String(c.valide),
      sous: inconnu ? sousInconnu : `valide${s(c.valide)}`,
      ton: inconnu ? TONS_JUSTIFICATIFS.NEUTRE : TONS_JUSTIFICATIFS.OK },
    { cle: "sans_expiration", libelle: "Sans expiration", valeur: inconnu ?? String(c.sans_expiration),
      sous: inconnu ? sousInconnu : "sans date d'expiration", ton: TONS_JUSTIFICATIFS.NEUTRE },
  ];
  if (!inconnu && c.inconnu > 0) {
    t.push({ cle: "inconnu", libelle: "Statuts illisibles", valeur: String(c.inconnu),
      sous: `statut${s(c.inconnu)} illisible${s(c.inconnu)}`, ton: TONS_JUSTIFICATIFS.ALERTE });
  }
  return t;
}
