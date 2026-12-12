// Pages Invest autorisées pour un rôle — module pur (aucun accès Supabase).
//
// Règle : refus par défaut. Un rôle absent ou inconnu n'obtient AUCUNE page.
// Avant, il recevait la navigation administrateur : un profil sans rôle (ou avec
// une faute de frappe dans le rôle) voyait donc tout Invest.
//
// Alias reconnus : les mêmes que `canAccess` dans src/access.js
// (Admin, Super Admin, administrateur → admin).

const ALIAS_ADMIN = ["admin", "super_admin", "administrateur"];

export function idRole(role) {
  return String(role || "").trim().replace(/\s+/g, "_").toLowerCase();
}

function liste(v) { return Array.isArray(v) ? v : null; }

/**
 * @param {object} p
 * @param {object|null} p.rolePages       configuration enregistrée en base (par rôle)
 * @param {object}      p.defauts         matrice par défaut (ROLE_PAGES_DEFAULT_INVEST)
 * @param {string[]}    p.toutesLesPages  liste de référence, réservée à l'admin
 * @param {string|null} p.role
 * @returns {string[]} identifiants de pages, [] si le rôle est vide ou inconnu
 */
export function pagesInvestAutorisees({ rolePages, defauts, toutesLesPages, role }) {
  if (!role || !String(role).trim()) return [];
  const id = idRole(role);
  const estAdmin = ALIAS_ADMIN.includes(id);

  const cles = [role, id, id.charAt(0).toUpperCase() + id.slice(1)];
  let base = null;
  for (const c of cles) { base = liste(rolePages?.[c]); if (base) break; }
  if (!base) for (const c of cles) { base = liste(defauts?.[c]); if (base) break; }
  if (!base && estAdmin) base = liste(rolePages?.admin) || liste(defauts?.admin);
  if (!base) return [];

  const pages = Array.from(new Set(base.filter(Boolean)));
  if (estAdmin) {
    // L'admin reçoit toujours la liste de référence complète (une page ajoutée
    // au code lui parvient seule) ; on rétablit l'ordre de référence.
    for (const p of toutesLesPages || []) if (!pages.includes(p)) pages.push(p);
    const rang = (x) => { const i = (toutesLesPages || []).indexOf(x); return i === -1 ? 999 : i; };
    pages.sort((a, b) => rang(a) - rang(b));
  }
  return pages;
}
