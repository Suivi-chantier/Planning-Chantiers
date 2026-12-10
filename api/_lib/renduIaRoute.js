// api/_lib/renduIaRoute.js — essai de rendu « après travaux » par Google Gemini
// (projet « Opportunités — réseaux sociaux », tâche P3, décision de Matthieu du
// 10/12/2026).
//
// Dossier api/_lib/ : préfixé « _ », donc NON déployé en fonction Vercel. La
// demande passe par la route existante /api/ai (réserve de 12 fonctions
// Vercel) : api/ai.js aiguille ici quand `tache` vaut TACHE_RENDU_IA, AVANT ses
// propres contrôles propres à Anthropic.
//
//   POST /api/ai  { tache: "invest_rendu_apres_travaux",
//                   entree: { opportunite_id, chemin, style, consigne, confirmation, image_base64 } }
//                 + Authorization: Bearer <jwt Supabase>
//   → 200 { ok:true, job_id, resultat:{ image_base64, mime_type, modele, style }, meta:{ modele, cout_usd } }
//   → 4xx/5xx { ok:false, job_id, erreur:{ code, message } }
//
// Contrôles, dans l'ordre (aucun appel à Gemini tant que l'un échoue) :
//   1. jeton Supabase valide (même mécanisme que api/ai.js : auth.getUser puis
//      ligne `utilisateurs` par e-mail) ; compte actif ; branche Invest ;
//      rôle admin ou super_admin (renduIa.mjs) ;
//   2. clé GEMINI_API_KEY présente, sinon « Clé Gemini non configurée » ;
//   3. demande valide (confirmation cochée, style de la liste, consigne courte,
//      image JPEG raisonnable) ;
//   4. la photo désignée est une photo RÉELLE de la sélection de l'opportunité
//      (jamais un visuel de projection) ;
//   5. coupe-circuit IA (planning_config.ia_config.active) et plafond de
//      rendus par personne sur 24 h.
// Chaque demande est journalisée dans ia_jobs (sans l'image).
//
// Variables d'environnement (Vercel, serveur uniquement — jamais VITE_) :
//   GEMINI_API_KEY       — clé Google ; jamais écrite dans le code, jamais renvoyée
//   GEMINI_IMAGE_MODEL   — modèle (défaut gemini-nano-banana-3)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

const { estBrancheInvest } = require("../_ia/invest/portee");

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAFOND_RENDUS_24H = 20;
const USD_VERS_EUR = 0.92;

async function chargerModules() {
  const [regles, gemini, nature] = await Promise.all([
    import("../../src/Invest/opportunites/renduIa.mjs"),
    import("../../src/Invest/opportunites/renduIaGemini.mjs"),
    import("../../src/Invest/opportunites/natureVisuel.mjs"),
  ]);
  return { regles, gemini, nature };
}

/**
 * Crée le gestionnaire. Dépendances injectables (contrôles) :
 *   env, creerAdmin() → client Supabase service, fetch, chargerConfigIA(admin), maintenant() → ms.
 */
function creerGestionnaireRenduIa(deps = {}) {
  const env = deps.env || process.env;
  const faireFetch = deps.fetch || ((...a) => fetch(...a));
  const maintenant = deps.maintenant || (() => Date.now());

  return async function traiterRenduIa(req, res) {
    const { regles, gemini, nature } = await chargerModules();
    const debut = maintenant();
    const entree = (req.body && typeof req.body.entree === "object" && req.body.entree) || {};
    const modele = String(env.GEMINI_IMAGE_MODEL || "").trim() || regles.MODELE_RENDU_IA_DEFAUT;
    let admin = null;
    const job = {
      tache: regles.TACHE_RENDU_IA, utilisateur_id: null, utilisateur_email: null, role: null, branche: "invest",
      entite_type: "invest_opportunite", entite_id: typeof entree.opportunite_id === "string" ? entree.opportunite_id.slice(0, 64) : null,
      // L'image n'est JAMAIS journalisée : seulement ce qui permet de retrouver la demande.
      entree: { chemin: typeof entree.chemin === "string" ? entree.chemin.slice(0, 200) : null, style: typeof entree.style === "string" ? entree.style.slice(0, 40) : null, consigne: typeof entree.consigne === "string" ? entree.consigne.slice(0, 400) : null },
      sortie_brute: null, statut: "echec", erreur_code: null, erreur_message: null, modele, cout_eur: null, duree_ms: null,
    };
    async function journaliser() {
      if (!admin) return null;
      job.duree_ms = maintenant() - debut;
      try {
        const { data, error } = await admin.from("ia_jobs").insert(job).select("id").single();
        if (error) { console.error("ia_jobs insert (rendu IA):", error.message); return null; }
        return data?.id || null;
      } catch (e) { console.error("ia_jobs insert (rendu IA):", e.message); return null; }
    }
    async function echouer(status, code, message) {
      job.erreur_code = code; job.erreur_message = message;
      const jobId = await journaliser();
      return res.status(status).json({ ok: false, job_id: jobId, erreur: { code, message } });
    }

    try {
      admin = deps.creerAdmin ? deps.creerAdmin() : null;
      if (!admin) return res.status(500).json({ ok: false, job_id: null, erreur: { code: "erreur_interne", message: "Variables d'environnement Supabase manquantes côté serveur" } });

      // 1) Authentifier puis autoriser : admin / super_admin de la branche Invest.
      const authHeader = (req.headers && (req.headers.authorization || req.headers.Authorization)) || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
      if (!token) return echouer(401, "non_authentifie", "Jeton d'authentification manquant");
      const { data: authData, error: authErr } = await admin.auth.getUser(token);
      if (authErr || !authData?.user?.email) return echouer(401, "non_authentifie", "Jeton invalide ou expiré");
      job.utilisateur_id = authData.user.id; job.utilisateur_email = authData.user.email;
      const { data: profil, error: profilErr } = await admin.from("utilisateurs")
        .select("id, email, nom, role, actif, branches").eq("email", authData.user.email).single();
      if (profilErr || !profil) return echouer(401, "non_authentifie", "Profil utilisateur introuvable");
      job.role = profil.role;
      if (profil.actif === false) return echouer(403, "non_autorise", "Compte désactivé");
      if (!estBrancheInvest(profil.branches)) return echouer(403, "non_autorise", "Ce compte n'a pas accès à la branche Profero Invest.");
      if (!regles.peutGenererRendu(profil.role)) return echouer(403, "non_autorise", `Rendu IA réservé à l'administrateur (rôle « ${profil.role} »).`);

      // 2) Clé absente : impossibilité visible, aucun appel.
      const cle = String(env.GEMINI_API_KEY || "").trim();
      if (!cle) return echouer(503, "cle_absente", regles.MESSAGE_CLE_ABSENTE);

      // 3) Demande valide.
      const v = regles.verifierDemandeRendu({ ...entree, exigerImage: true });
      if (!RE_UUID.test(String(entree.opportunite_id || ""))) v.erreurs.push("Opportunité invalide.");
      if (v.erreurs.length) return echouer(400, "entree_invalide", v.erreurs.join(" "));

      // 4) Photo réelle de la sélection de l'opportunité.
      const { data: opp, error: oppErr } = await admin.from("invest_opportunites").select("id, selection").eq("id", entree.opportunite_id).maybeSingle();
      if (oppErr) return echouer(500, "erreur_interne", `Lecture de l'opportunité : ${oppErr.message}`);
      if (!opp) return echouer(404, "entree_invalide", "Opportunité introuvable.");
      const photos = Array.isArray(opp.selection?.photos) ? opp.selection.photos : [];
      const photo = photos.find((p) => p && p.chemin === entree.chemin);
      if (!photo) return echouer(400, "entree_invalide", "La photo n'appartient pas à la sélection de cette opportunité.");
      if (nature.estProjection(photo)) return echouer(400, "entree_invalide", "Un rendu se génère à partir d'une photo réelle, jamais d'un visuel de projection.");

      // 5) Coupe-circuit IA et plafond par personne.
      if (deps.chargerConfigIA) {
        const cfg = await deps.chargerConfigIA(admin);
        if (cfg && cfg.active === false) return echouer(503, "modele_indisponible", "Fonctions IA désactivées par l'administrateur (coupe-circuit)");
      }
      const depuis = new Date(maintenant() - 24 * 3600 * 1000).toISOString();
      const { count, error: cErr } = await admin.from("ia_jobs").select("id", { count: "exact", head: true })
        .eq("tache", regles.TACHE_RENDU_IA).eq("utilisateur_email", profil.email).eq("statut", "succes").gte("cree_le", depuis);
      if (cErr) return echouer(500, "erreur_interne", `Contrôle du plafond : ${cErr.message}`);
      if ((count || 0) >= PLAFOND_RENDUS_24H) return echouer(429, "quota_depasse", `Plafond de ${PLAFOND_RENDUS_24H} rendus IA par 24 h atteint`);

      // 6) Appel à Gemini, avec délai maximal.
      const prompt = regles.construirePromptRendu(v.valeurs);
      const { url, init } = gemini.construireRequeteGemini({ cle, modele, prompt, imageBase64: entree.image_base64, mimeType: regles.MIME_ENVOI });
      const controle = new AbortController();
      const minuterie = setTimeout(() => controle.abort(), gemini.DELAI_MAX_MS);
      let status, json = null;
      try {
        const r = await faireFetch(url, { ...init, signal: controle.signal });
        status = r.status;
        try { json = await r.json(); } catch { json = null; }
      } catch (e) {
        const delai = e && (e.name === "AbortError" || controle.signal.aborted);
        return echouer(504, "modele_indisponible", delai ? `Gemini n'a pas répondu en ${Math.round(gemini.DELAI_MAX_MS / 1000)} secondes. Réessayez.` : "Gemini injoignable. Réessayez plus tard.");
      } finally { clearTimeout(minuterie); }

      const lu = gemini.lireReponseGemini(status, json, cle);
      if (!lu.ok) {
        const http = lu.code === "quota" ? 429 : lu.code === "indisponible" ? 503 : 502;
        return echouer(http, lu.code === "refus" ? "refus_gemini" : lu.code, lu.message);
      }
      const coutUsd = regles.TARIF_RENDU_IA.usd_par_image;
      job.statut = "succes";
      job.cout_eur = Math.round(coutUsd * USD_VERS_EUR * 10000) / 10000;
      job.sortie_brute = { image: "(non journalisée)", mime_type: lu.mimeType, taille_base64: lu.imageBase64.length };
      const jobId = await journaliser();
      return res.status(200).json({
        ok: true, job_id: jobId,
        resultat: { image_base64: lu.imageBase64, mime_type: lu.mimeType, modele, style: v.valeurs.style },
        meta: { modele, cout_usd: coutUsd, duree_ms: job.duree_ms },
      });
    } catch (e) {
      return echouer(500, "erreur_interne", e?.message || "Erreur inconnue");
    }
  };
}

module.exports = { creerGestionnaireRenduIa, PLAFOND_RENDUS_24H };
