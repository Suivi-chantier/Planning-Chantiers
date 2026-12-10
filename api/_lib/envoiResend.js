// api/_lib/envoiResend.js — un envoi d'e-mail par l'API Resend, côté serveur
// uniquement (tâche 3k réseaux). Dossier _lib : non déployé en fonction.
//
// Même appel que api/send-email.js (POST https://api.resend.com/emails, clé
// RESEND_KEY en Bearer), sans passer par cette route HTTP : /api/send-email
// n'est ni modifié ni appelé. Ici, aucune donnée du visiteur ne choisit
// l'expéditeur ni les destinataires : l'appelant les fixe.
//
// Jamais d'exception vers l'appelant ; le résultat ne contient jamais le corps
// brut de la réponse de Resend (seulement son code HTTP), pour qu'aucun texte
// extérieur ne soit enregistré tel quel.

const URL_RESEND = "https://api.resend.com/emails";
const DELAI_MS = 6000;

/**
 * @param {object} p
 * @param {string} p.cle          RESEND_KEY
 * @param {Function} p.fetch      fetch (simulé dans les tests)
 * @param {object} p.message      { from, to[], cc[], reply_to, subject, html, text }
 * @param {string} [p.idempotence] clé d'idempotence Resend (un même envoi n'est jamais doublé)
 * @returns {Promise<{ok:true, id:string|null} | {ok:false, code:"cle"|"injoignable"|"refus", statut?:number}>}
 */
async function envoyerResend({ cle, fetch: f, message, idempotence, delaiMs = DELAI_MS }) {
  if (!cle) return { ok: false, code: "cle" };
  const payload = { from: message.from, to: message.to, subject: message.subject, html: message.html };
  if (message.text) payload.text = message.text;
  if (Array.isArray(message.cc) && message.cc.length) payload.cc = message.cc;
  if (message.reply_to) payload.reply_to = message.reply_to;
  const entetes = { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" };
  if (idempotence) entetes["Idempotency-Key"] = String(idempotence).slice(0, 256);
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const minuterie = ctrl ? setTimeout(() => ctrl.abort(), delaiMs) : null;
  try {
    const r = await f(URL_RESEND, { method: "POST", headers: entetes, body: JSON.stringify(payload), signal: ctrl ? ctrl.signal : undefined });
    if (!r || !r.ok) return { ok: false, code: "refus", statut: r && typeof r.status === "number" ? r.status : 0 };
    let id = null;
    try { const j = await r.json(); id = j && typeof j.id === "string" ? j.id : null; } catch { /* corps illisible : l'envoi est accepté */ }
    return { ok: true, id };
  } catch {
    return { ok: false, code: "injoignable" };
  } finally { if (minuterie) clearTimeout(minuterie); }
}

module.exports = { envoyerResend, URL_RESEND };
