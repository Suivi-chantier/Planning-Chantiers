// api/_lib/actualitesPubliquesRoute.js — source publique des « Actualités » de www.groupe-profero.com
// (tâche 17b du projet portail-client-invest). Dossier _lib : non déployé en fonction.
//
// Servie par la fonction publique existante (réserve de 12 fonctions Vercel) :
//   GET /api/opportunite-publique?actualites=1  → JSON { ouvert, articles }
// Appelée côté SERVEUR par la fonction du site (profero-site, api/actualites.js), qui en fait des pages HTML.
//
// Accès : clé de service, côté serveur seulement (comme les autres routes). AUCUN droit n'est accordé à anon
// en base ; aucune nouvelle policy, aucune fonction de base. Lecture seule : uniquement des select.
//   1. planning_config, clé « site_actualites_public » (interrupteur, fermé par défaut) ;
//   2. SEULEMENT si l'interrupteur est ouvert : invest_quotidien_articles, statut = 'valide',
//      colonnes COLONNES_LUES (jamais select *), 200 plus récentes.
// La réponse est reconstruite par la liste blanche reponsePublique (src/Invest/quotidien/actualitesPubliques.mjs).
// La bibliothèque ne voit jamais la requête : aucun paramètre du visiteur n'entre dans les lectures.

/**
 * @param {{ admin: object, mod: object }} p  admin = client Supabase (clé de service) ; mod = actualitesPubliques.mjs
 * @returns {Promise<{ ok: true, reponse: { ouvert: boolean, articles: object[] } } | { ok: false, code: "erreur" }>}
 */
async function lireActualitesPubliques({ admin, mod }) {
  const cfg = await admin.from("planning_config").select("value").eq("key", mod.CLE_INTERRUPTEUR_SITE).maybeSingle();
  if (cfg.error) return { ok: false, code: "erreur" };
  const reglage = cfg.data ? cfg.data.value : null;
  if (!mod.interrupteurSiteOuvert(reglage)) return { ok: true, reponse: mod.reponseFermee() };
  const art = await admin
    .from("invest_quotidien_articles")
    .select(mod.COLONNES_LUES)
    .eq("statut", "valide")
    .order("edition", { ascending: false })
    .order("decide_le", { ascending: false })
    .limit(mod.ARTICLES_PUBLICS_MAX);
  if (art.error || !Array.isArray(art.data)) return { ok: false, code: "erreur" };
  return { ok: true, reponse: mod.reponsePublique({ reglage, lignes: art.data }) };
}

// Cache : court, pour qu'une fermeture de l'interrupteur se propage vite (≈ 2 min ici, + le cache du site).
const CACHE_ACTUALITES = "public, max-age=0, s-maxage=60, stale-while-revalidate=60";

/**
 * Gestionnaire HTTP (GET / HEAD), branché par api/opportunite-publique.js quand actualites=1.
 * @param {object} deps  { configure, admin(), limiteur, ipDe }
 */
function creerGestionnaireActualites(deps) {
  return async function gererActualites(req, res, entetesCommuns) {
    const poser = (h) => { for (const [k, v] of Object.entries(h)) res.setHeader(k, v); };
    const json = { ...entetesCommuns, "Content-Type": "application/json; charset=utf-8" };
    if (req.method !== "GET" && req.method !== "HEAD") {
      poser({ ...entetesCommuns, Allow: "GET, HEAD", "Cache-Control": "no-store" });
      return res.status(405).end();
    }
    if (!deps.limiteur.autoriser(deps.ipDe(req))) {
      poser({ ...json, "Cache-Control": "no-store", "Retry-After": "60" });
      return res.status(429).send(JSON.stringify({ erreur: "trop_de_requetes" }));
    }
    if (!deps.configure) {
      poser({ ...json, "Cache-Control": "no-store" });
      return res.status(503).send(JSON.stringify({ erreur: "indisponible" }));
    }
    const mod = await import("../../src/Invest/quotidien/actualitesPubliques.mjs");
    let r;
    try { r = await lireActualitesPubliques({ admin: deps.admin(), mod }); }
    catch { r = { ok: false, code: "erreur" }; }
    if (!r.ok) {
      poser({ ...json, "Cache-Control": "no-store" });
      return res.status(503).send(JSON.stringify({ erreur: "indisponible" }));
    }
    poser({ ...json, "Cache-Control": CACHE_ACTUALITES });
    return req.method === "HEAD" ? res.status(200).end() : res.status(200).send(JSON.stringify(r.reponse));
  };
}

module.exports = { lireActualitesPubliques, creerGestionnaireActualites, CACHE_ACTUALITES };
