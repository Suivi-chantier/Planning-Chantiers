// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — outils communs de la couche de données.
//
// Toutes les fonctions de src/Division/donnees/ prennent le client Supabase en
// premier paramètre (la page passe `supabase` de src/supabase.js) : la couche
// reste chargeable hors navigateur (scripts de vérification).
//
// Convention du dépôt (securiteDonnees.js) : chaque fonction renvoie
// { …, erreur } et ne lève pas. Une lecture en échec n'est jamais confondue
// avec « aucune donnée » : erreur non vide = l'écran affiche l'échec.
// ─────────────────────────────────────────────────────────────────────────────

export const message = (e) => e?.message || String(e);

// Exécute une requête Supabase ({ data, error }) → { data, erreur }.
export async function executer(requete) {
  try {
    const { data, error } = await requete;
    if (error) return { data: null, erreur: error.message || String(error), code: error.code || null };
    return { data, erreur: null, code: null };
  } catch (e) {
    return { data: null, erreur: message(e), code: null };
  }
}

// Violation d'unicité PostgreSQL (verrou optimiste par numéro de version).
export const estConflit = (code, erreur) => code === "23505" || code === "40001" || /VERSION_CONFLICT/.test(erreur || "");

export const MSG_CONFLIT = "Le plan a changé entre-temps : rechargez, aucune modification n'a été écrasée.";

// Empreinte SHA-256 en hexadécimal (navigateur et Node 20+).
export async function sha256Hex(octets) {
  const buf = octets instanceof ArrayBuffer ? octets : await octets.arrayBuffer?.() ?? octets;
  const h = await globalThis.crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
