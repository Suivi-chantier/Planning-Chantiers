// src/Invest/opportunites/pagePubliqueFigee.mjs — contenu figé dans
// `invest_opportunite_versions.donnees_publiques` à la validation (tâche 17).
//
// Module PUR. Façade front : `pagePubliqueFigee.js`.
//
// On fige la sortie de `construireDonneesPubliques` (liste blanche), avec les
// photos sous forme de CHEMINS du bucket (jamais de lien : un lien signé
// expire, et la route serveur en signe un neuf à chaque lecture). La colonne
// n'est lisible que par les collaborateurs ; la route publique la relit
// pourtant à travers `reponsePublique` (seconde liste blanche).

import { construireDonneesPubliques } from "./supports/donneesPubliques.mjs";
import { controlerDiffusabilite } from "./supports/diffusabilite.mjs";

/** Contenu de `donnees_publiques` pour la version qui vient d'être validée. */
export function donneesPubliquesAFiger({ opportunite, version, bien = null, reglages = null }) {
  const brut = construireDonneesPubliques({ opportunite, version, bien, reglages, urlsPhotos: new Proxy({}, { get: (_, chemin) => (typeof chemin === "string" ? chemin : undefined) }) });
  const { photos, ...reste } = brut;
  // `projection` (tâche P2 réseaux sociaux) suit l'image figée : la page publique incruste la mention.
  return { ...reste, photos: (photos || []).map((p) => ({ chemin: p.url, principale: p.principale, ...(p.projection === true ? { projection: true } : {}) })) };
}

/**
 * Peut-on activer la page publique ? Opportunité en commercialisation, version
 * courante validée, non expirée, sans écart, contenu diffusable, contenu public figé.
 * @returns {{ ok: boolean, raisons: string[] }}
 */
export function peutActiverPagePublique({ opportunite, version, aujourdhui }) {
  const raisons = [];
  if (opportunite?.statut !== "en_commercialisation") raisons.push("La page publique n'est possible que pour une opportunité en commercialisation.");
  const col = version?.donnees_publiques;
  const figee = col && typeof col === "object" && Object.keys(col).length > 0;
  if (!figee) {
    raisons.push("Cette version n'a pas de contenu public figé : préparez et validez une nouvelle version.");
  } else {
    const d = controlerDiffusabilite({ opportunite, version, pub: col, aujourdhui });
    raisons.push(...d.raisons);
    if ((col.photos || []).length === 0) raisons.push("Aucune photo n'est figée dans la version validée.");
  }
  return { ok: raisons.length === 0, raisons: [...new Set(raisons)] };
}
