// api/_lib/opportuniteInteretRoute.js — gestionnaire du formulaire « Je suis intéressé »
// de la page publique d'une opportunité (tâche 18). Dossier _lib : non déployé en
// fonction. Branché dans api/opportunite-publique.js PAR MÉTHODE HTTP (le plan Vercel
// Hobby limite à 12 fonctions dans api/ ; le dépôt en réserve une libre — voir
// scripts/verif-send-email.mjs) :
//   GET  /api/opportunite-publique?jeton=…&formulaire=1  → { t, consentement } : horodatage
//        signé du moment où le formulaire est affiché, et le texte de consentement à montrer ;
//   POST /api/opportunite-publique                       → enregistre une demande d'intérêt
//        dans la table d'attente. Corps JSON : jeton, t, nom, prenom, email, telephone,
//        budget, message, consentement (true), site_web (champ piège, doit rester vide),
//        canal (facultatif, tâche 7 réseaux : linkedin | facebook | instagram | whatsapp | email ;
//        revalidé côté serveur, inconnu ou absent → « page », jamais une erreur).
//
// Le jeton suit le MÊME contrôle que la lecture publique (lirePagePublique) : même 404 dans
// tous les cas de refus. Rien n'entre dans le CRM : la demande attend un collaborateur
// (« Rapprocher » ou « Ignorer »). Règles et anti-spam : ./opportuniteInteret.js.
//
// Variables d'environnement (Vercel, serveur uniquement) :
//   SUPABASE_URL (ou VITE_SUPABASE_URL) — adresse du projet
//   SUPABASE_SERVICE_ROLE_KEY            — clé de service (la seule à pouvoir écrire dans la table)
//   OPPORTUNITE_HMAC_SECRET              — clé de signature de l'horodatage du formulaire
//   OPPORTUNITE_IP_SEL                   — sel secret de l'empreinte d'adresse IP
// Absentes : la route répond 503 (jamais de valeur par défaut).
// E-mails de la demande (tâche 3k réseaux, facultatifs : absents, la demande est
// enregistrée et l'échec d'envoi est écrit sur la ligne) : RESEND_KEY, RESEND_FROM,
// APP_BASE_URL — voir ./opportuniteEmails.js.

const { createClient } = require("@supabase/supabase-js");
const { lirePagePublique } = require("./opportunitePublique");
const { creerLimiteur, ipDe } = require("./limiteDebit");
const { signerHorodatage, creerDepot, traiterEnvoi } = require("./opportuniteInteret");
const { configurationParDefaut: configurationEmails } = require("./opportuniteEmails");

const limiteurParDefaut = creerLimiteur({ max: 20, fenetreMs: 60_000 });

const ENTETES = {
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};
const TAILLE_MAX_CORPS = 20_000;

function repondre(res, statut, corps, extra = {}) {
  for (const [k, v] of Object.entries({ ...ENTETES, ...extra })) res.setHeader(k, v);
  return res.status(statut).send(JSON.stringify(corps));
}
// Identique, octet pour octet, au 404 de la lecture publique.
const introuvable = (res) => repondre(res, 404, { erreur: "introuvable" });

function dependancesParDefaut() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const hmac = process.env.OPPORTUNITE_HMAC_SECRET;
  const sel = process.env.OPPORTUNITE_IP_SEL;
  let admin = null;
  return {
    configure: !!(url && cle && hmac && sel),
    cles: { hmac, sel },
    admin: () => (admin ||= createClient(url, cle, { auth: { persistSession: false } })),
    depot: () => creerDepot((admin ||= createClient(url, cle, { auth: { persistSession: false } }))),
    limiteur: limiteurParDefaut,
    maintenant: () => new Date(),
    // Tâche 3k réseaux : e-mails après l'enregistrement (RESEND_KEY, RESEND_FROM, APP_BASE_URL).
    emails: configurationEmails(),
  };
}

function lireCorps(req) {
  let b = req.body;
  if (typeof b === "string") { if (b.length > TAILLE_MAX_CORPS) return null; try { b = JSON.parse(b); } catch { return null; } }
  if (!b || typeof b !== "object" || Array.isArray(b)) return null;
  if (JSON.stringify(b).length > TAILLE_MAX_CORPS) return null;
  return b;
}

/** @returns {(req, res) => Promise<any>} traite un GET `formulaire=1` ou un POST. */
function creerGestionnaireInteret(surcharges = {}) {
  return async function gerer(req, res) {
    const deps = { ...dependancesParDefaut(), ...surcharges };
    if (!deps.limiteur.autoriser(ipDe(req))) return repondre(res, 429, { erreur: "trop_de_requetes" }, { "Retry-After": "60" });
    if (!deps.configure) return repondre(res, 503, { erreur: "indisponible" });

    const corps = req.method === "POST" ? lireCorps(req) : null;
    const brut = req.method === "POST" ? corps && corps.jeton : (req.query && req.query.jeton);
    const jeton = Array.isArray(brut) ? brut[0] : brut;

    // Même contrôle que la lecture publique : jeton, page activée, commercialisée, version valable.
    const mod = { pagePublique: await import("../../src/Invest/opportunites/pagePublique.mjs"), demande: await import("../../src/Invest/opportunites/demandePublique.mjs"), emails: await import("../../src/Invest/opportunites/emailsDemande.mjs") };
    let lecture;
    try { lecture = await lirePagePublique({ jeton, admin: deps.admin(), aujourdhui: deps.maintenant().toISOString().slice(0, 10), mod: mod.pagePublique, sansPhotos: true, avecContactInterne: req.method === "POST" }); }
    catch { lecture = { ok: false, code: "erreur" }; }
    if (!lecture.ok && lecture.code === "erreur") return repondre(res, 503, { erreur: "indisponible" });
    if (!lecture.ok) return introuvable(res);

    if (req.method === "GET") {
      const texte = mod.demande.texteConsentement(lecture.reponse.coordonnees && lecture.reponse.coordonnees.email);
      if (!texte) return repondre(res, 503, { erreur: "indisponible" }); // pas d'e-mail de contact : le formulaire n'est pas proposé
      return repondre(res, 200, { t: signerHorodatage(deps.cles.hmac, jeton, deps.maintenant().getTime()), consentement: texte });
    }

    if (!corps) return repondre(res, 400, { erreur: "invalide", champs: [] });
    const r = await traiterEnvoi({
      corps, jeton, lecture, mod, depot: deps.depot(), cles: deps.cles, maintenantMs: deps.maintenant().getTime(),
      ip: ipDe(req), userAgent: req.headers && req.headers["user-agent"], emails: deps.emails,
    });
    return repondre(res, r.statut, r.corps);
  };
}

module.exports = { creerGestionnaireInteret };
