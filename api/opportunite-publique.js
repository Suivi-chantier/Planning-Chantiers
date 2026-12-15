// api/opportunite-publique.js — Vercel serverless function (tâche 17).
//
// Surface PUBLIQUE d'Profero Invest : sans connexion.
//   GET /api/opportunite-publique?jeton=…            → JSON de la page publique
//   GET /api/opportunite-publique?jeton=…&format=html → HTML de l'application avec les
//        balises d'aperçu de lien (WhatsApp…). vercel.json y envoie les robots
//        d'aperçu qui demandent /o/:jeton ; les navigateurs reçoivent l'app normale.
//
// Réseaux sociaux, tâche 2, même fonction :
//   GET /api/opportunite-publique?jeton=…&image=apercu → PNG de l'image de diffusion
//        PAYSAGE (1200 × 627) figée pour la version courante, utilisée comme
//        og:image de l'aperçu de lien. Mêmes conditions que la lecture publique
//        (même fonction `lirePagePublique`), chemin relu au registre (jamais pris
//        de la requête), tout refus = le même 404 que le JSON.
//
// Tâche 18, même fonction, par méthode HTTP (réserve de 12 fonctions Vercel) — formulaire
// « Je suis intéressé », voir api/_lib/opportuniteInteretRoute.js :
//   GET  /api/opportunite-publique?jeton=…&formulaire=1 → horodatage signé + texte de consentement
//   POST /api/opportunite-publique                      → demande d'intérêt (table d'attente)
//
// Tâche 17b du projet portail-client-invest, même fonction (même réserve) — « Actualités » du site
// www.groupe-profero.com, voir api/_lib/actualitesPubliquesRoute.js :
//   GET  /api/opportunite-publique?actualites=1 → articles du quotidien au statut « valide » seulement,
//        et seulement si planning_config « site_actualites_public » vaut {"visible_public": true} (absent = fermé :
//        { ouvert: false, articles: [] }). Lecture seule, aucun autre paramètre lu.
//
// Ce qui devient public : uniquement la liste blanche `reponsePublique`
// (src/Invest/opportunites/pagePublique.mjs), lue dans `donnees_publiques` de la
// version validée courante, non expirée, d'une opportunité en commercialisation
// dont la page est activée. Tout refus = le même 404.
//
// Variables d'environnement (Vercel, serveur uniquement) :
//   SUPABASE_URL (ou VITE_SUPABASE_URL) — adresse du projet
//   SUPABASE_SERVICE_ROLE_KEY            — clé de service (lecture, côté serveur)

const { createClient } = require("@supabase/supabase-js");
const { lirePagePublique, lireImageApercu } = require("./_lib/opportunitePublique");
const { creerLimiteur, ipDe } = require("./_lib/limiteDebit");
const { creerGestionnaireInteret } = require("./_lib/opportuniteInteretRoute");
const { creerGestionnaireActualites } = require("./_lib/actualitesPubliquesRoute");

const limiteurParDefaut = creerLimiteur({ max: 60, fenetreMs: 60_000 });

const ENTETES_COMMUNS = {
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const CACHE_OK = "public, max-age=30, s-maxage=30"; // court : une page désactivée disparaît en moins d'une minute
const CACHE_NON = "no-store";

function poser(res, entetes) { for (const [k, v] of Object.entries(entetes)) res.setHeader(k, v); }

function introuvableJson(res) {
  poser(res, { ...ENTETES_COMMUNS, "Cache-Control": CACHE_NON, "Content-Type": "application/json; charset=utf-8" });
  return res.status(404).send(JSON.stringify({ erreur: "introuvable" }));
}

const PAGE_INTROUVABLE = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Page introuvable</title></head><body style="font-family:system-ui,sans-serif;text-align:center;padding:48px 16px;color:#111827"><h1 style="font-size:20px">Cette page n'est pas disponible.</h1></body></html>`;

function introuvableHtml(res) {
  poser(res, { ...ENTETES_COMMUNS, "Cache-Control": CACHE_NON, "Content-Type": "text/html; charset=utf-8" });
  return res.status(404).send(PAGE_INTROUVABLE);
}

function indisponible(res) {
  poser(res, { ...ENTETES_COMMUNS, "Cache-Control": CACHE_NON, "Content-Type": "application/json; charset=utf-8" });
  return res.status(503).send(JSON.stringify({ erreur: "indisponible" }));
}

function dependancesParDefaut() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let admin = null;
  return {
    configure: !!(url && cle),
    admin: () => (admin ||= createClient(url, cle, { auth: { persistSession: false } })),
    limiteur: limiteurParDefaut,
    maintenant: () => new Date(),
    // HTML de l'application (index.html du même déploiement), pour y ajouter les balises d'aperçu.
    chargerApp: async (req) => {
      const hote = String((req.headers && req.headers.host) || "");
      if (!/^[a-z0-9.-]+(:\d+)?$/i.test(hote)) return null;
      const proto = String((req.headers && req.headers["x-forwarded-proto"]) || "https").split(",")[0] === "http" ? "http" : "https";
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      try {
        const r = await fetch(`${proto}://${hote}/index.html`, { signal: ctrl.signal });
        const html = r.ok ? await r.text() : "";
        return /id=["']root["']/.test(html) ? html : null; // pas la page de l'application (ex. mur d'authentification) : on ne s'en sert pas
      } catch { return null; } finally { clearTimeout(t); }
    },
  };
}

function creerHandler(surcharges = {}) {
  const gererInteret = creerGestionnaireInteret(surcharges);
  return async function handler(req, res) {
    // Formulaire d'intérêt (tâche 18) : POST, ou GET avec formulaire=1.
    if (req.method === "POST" || (req.method === "GET" && String((req.query && req.query.formulaire) || "") === "1")) return gererInteret(req, res);
    const deps = { ...dependancesParDefaut(), ...surcharges };
    // Actualités du site public (tâche 17b) : lecture seule, aucun jeton, aucun autre paramètre.
    if (String((req.query && req.query.actualites) || "") === "1") return creerGestionnaireActualites({ ...deps, ipDe })(req, res, ENTETES_COMMUNS);
    const html = String((req.query && req.query.format) || "") === "html";
    const image = String((req.query && req.query.image) || "") === "apercu"; // = PARAM_IMAGE_APERCU (pagePublique.mjs)

    if (req.method !== "GET" && req.method !== "HEAD") {
      poser(res, { ...ENTETES_COMMUNS, Allow: "GET, HEAD, POST", "Cache-Control": CACHE_NON });
      return res.status(405).end();
    }
    if (!deps.limiteur.autoriser(ipDe(req))) {
      poser(res, { ...ENTETES_COMMUNS, "Cache-Control": CACHE_NON, "Retry-After": "60", "Content-Type": "application/json; charset=utf-8" });
      return res.status(429).send(JSON.stringify({ erreur: "trop_de_requetes" }));
    }
    if (!deps.configure) {
      poser(res, { ...ENTETES_COMMUNS, "Cache-Control": CACHE_NON, "Content-Type": "application/json; charset=utf-8" });
      return res.status(503).send(JSON.stringify({ erreur: "indisponible" }));
    }

    const jeton = Array.isArray(req.query && req.query.jeton) ? req.query.jeton[0] : (req.query && req.query.jeton);
    const mod = await import("../src/Invest/opportunites/pagePublique.mjs");
    const aujourdhui = deps.maintenant().toISOString().slice(0, 10);
    let r;
    try { r = await lirePagePublique({ jeton, admin: deps.admin(), aujourdhui, mod, sansPhotos: image, avecApercu: html || image }); }
    catch { r = { ok: false, code: "erreur" }; }

    if (!r.ok && r.code === "erreur") return indisponible(res);
    if (!r.ok) return html ? introuvableHtml(res) : introuvableJson(res);

    if (image) {
      if (r.apercuErreur) return indisponible(res);
      if (!r.apercu) return introuvableJson(res); // pas d'image paysage diffusable pour la version courante
      let f;
      try { f = await lireImageApercu({ admin: deps.admin(), mod, support: r.apercu }); }
      catch { f = { ok: false, code: "erreur" }; }
      if (!f.ok) return f.code === "erreur" ? indisponible(res) : introuvableJson(res);
      poser(res, { ...ENTETES_COMMUNS, "Cache-Control": CACHE_OK, "Content-Type": "image/png", "Content-Length": String(f.octets.length) });
      return req.method === "HEAD" ? res.status(200).end() : res.status(200).send(f.octets);
    }

    if (!html) {
      poser(res, { ...ENTETES_COMMUNS, "Cache-Control": CACHE_OK, "Content-Type": "application/json; charset=utf-8" });
      return res.status(200).send(JSON.stringify(r.reponse));
    }
    const hote = String((req.headers && req.headers.host) || "");
    const urlPage = /^[a-z0-9.-]+(:\d+)?$/i.test(hote) ? `https://${hote}/o/${jeton}` : "";
    // Image paysage figée si elle existe ; sinon (ou registre illisible) : photo principale, comme avant.
    const urlApercu = r.apercu && urlPage ? mod.urlImageApercu(`https://${hote}`, jeton, r.apercu) : "";
    const balises = mod.balisesOpenGraph(r.reponse, { urlPage, urlApercu });
    const app = await deps.chargerApp(req);
    poser(res, { ...ENTETES_COMMUNS, "Cache-Control": CACHE_OK, "Content-Type": "text/html; charset=utf-8" });
    return res.status(200).send(mod.injecterBalises(app, balises));
  };
}

module.exports = creerHandler();
module.exports.creerHandler = creerHandler;
