// src/Invest/opportunites/renduIaGemini.mjs — format d'échange avec Google
// Gemini pour l'essai de rendu « après travaux » (tâche P3 réseaux sociaux).
//
// SEUL endroit qui connaît le format de l'API Gemini (Interactions API,
// documentation Google relevée le 10/12/2026) : si l'essai réel montre un
// écart, on ajuste ce fichier et ses contrôles, rien d'autre.
//
// Module PUR : aucune requête réseau, aucune horloge, aucune variable
// d'environnement. La route serveur (api/_lib/renduIaRoute.js) lui passe la
// clé, le modèle, la consigne et l'image ; elle fait l'appel elle-même.
// Ce module n'est jamais importé par le navigateur (la clé n'y existe pas).
//
// Requête : POST {URL_INTERACTIONS}
//   en-têtes : x-goog-api-key, Content-Type: application/json, Api-Revision
//   corps : { model, input: [{type:"text",text}, {type:"image",mime_type,data}],
//             response_format: {type:"image",mime_type:"image/jpeg",image_size:"1K"} }
// Réponse : steps[] → élément type "model_output" → content[] → élément
//   type "image" → data (base64).

export const URL_INTERACTIONS = "https://generativelanguage.googleapis.com/v1beta/interactions";
export const API_REVISION = "2026-05-20";
export const TAILLE_IMAGE = "1K";
export const MIME_SORTIE = "image/jpeg";
/** Délai maximal d'attente de Gemini côté serveur (ms). */
export const DELAI_MAX_MS = 55_000;

/**
 * Construit la requête HTTP. Entrée : { cle, modele, prompt, imageBase64, mimeType }.
 * Sortie : { url, init: { method, headers, body } } — à passer tel quel à fetch.
 */
export function construireRequeteGemini({ cle, modele, prompt, imageBase64, mimeType = "image/jpeg" }) {
  const corps = {
    model: modele,
    input: [
      { type: "text", text: String(prompt || "") },
      { type: "image", mime_type: mimeType, data: imageBase64 },
    ],
    response_format: { type: "image", mime_type: MIME_SORTIE, image_size: TAILLE_IMAGE },
  };
  return {
    url: URL_INTERACTIONS,
    init: {
      method: "POST",
      headers: { "x-goog-api-key": String(cle || ""), "Content-Type": "application/json", "Api-Revision": API_REVISION },
      body: JSON.stringify(corps),
    },
  };
}

const court = (t, n = 300) => {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
/** Retire de tout message une éventuelle clé (par sécurité, jamais renvoyée). */
const sansCle = (t, cle) => (cle ? String(t).split(String(cle)).join("[clé masquée]") : String(t));

/**
 * Crédit prépayé épuisé (tâche P2b, essai réel du 10/12/2026 : refus « 402 … prepayment
 * credits depleted »). Message fixe, en français, sans l'adresse brute renvoyée par Google.
 */
export const MESSAGE_CREDIT_EPUISE = "Crédit Gemini épuisé : alimentez le prépaiement du projet Profero Invest App dans Google AI Studio (Clés API → Configurer le prépaiement), puis réessayez.";
const texteErreur = (json) => String(json?.error?.message || json?.message || json?.error?.status || "");
/** Le refus vient-il d'un crédit prépayé épuisé ? (code 402, ou message citant « prepayment » / « credits ») */
export const estCreditEpuise = (status, json) => Number(status) === 402 || /prepayment|credits/i.test(texteErreur(json));

/** Message lisible d'une réponse HTTP en échec. */
function messageHttp(status, json) {
  const detail = court(json?.error?.message || json?.message || "");
  if (status === 400) return `Gemini a refusé la demande (${detail || "requête invalide"}).`;
  if (status === 401 || status === 403) return `Clé Gemini refusée par Google (${detail || `code ${status}`}). Vérifiez la clé et la facturation du projet Google.`;
  if (status === 404) return `Modèle Gemini introuvable (${detail || "vérifiez GEMINI_IMAGE_MODEL"}).`;
  if (status === 429) return `Quota Gemini atteint, réessayez plus tard (${detail || "trop de demandes"}).`;
  if (status >= 500) return `Service Gemini indisponible (code ${status}). Réessayez plus tard.`;
  return `Réponse inattendue de Gemini (code ${status}${detail ? ` : ${detail}` : ""}).`;
}

/**
 * Lit la réponse de Gemini.
 * Entrée : status HTTP, corps JSON (ou null si illisible), clé (pour la masquer de tout message).
 * Sortie : { ok: true, imageBase64, mimeType } ou { ok: false, code, message }.
 *   codes : refus (400, contenu bloqué, pas d'image), cle_refusee, quota, credit_epuise (402 ou
 *   message « prepayment » / « credits », tâche P2b), indisponible, reponse_invalide.
 */
export function lireReponseGemini(status, json, cle = null) {
  const s = Number(status);
  if (!(s >= 200 && s < 300)) {
    if (estCreditEpuise(s, json)) return { ok: false, code: "credit_epuise", message: MESSAGE_CREDIT_EPUISE };
    const code = s === 401 || s === 403 ? "cle_refusee" : s === 429 ? "quota" : s >= 500 ? "indisponible" : "refus";
    return { ok: false, code, message: sansCle(messageHttp(s, json), cle) };
  }
  if (!json || typeof json !== "object") return { ok: false, code: "reponse_invalide", message: "Réponse de Gemini illisible." };
  if (json.error && estCreditEpuise(s, json)) return { ok: false, code: "credit_epuise", message: MESSAGE_CREDIT_EPUISE };
  if (json.error) return { ok: false, code: "refus", message: sansCle(`Gemini a renvoyé une erreur : ${court(json.error.message || "inconnue")}.`, cle) };
  const etapes = Array.isArray(json.steps) ? json.steps : [];
  const sorties = etapes.filter((e) => e && e.type === "model_output");
  const contenus = sorties.flatMap((e) => (Array.isArray(e.content) ? e.content : []));
  const image = contenus.find((c) => c && c.type === "image" && typeof c.data === "string" && c.data.length > 0);
  if (image) {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image.data)) return { ok: false, code: "reponse_invalide", message: "Image renvoyée par Gemini illisible." };
    return { ok: true, imageBase64: image.data, mimeType: image.mime_type || image.mimeType || MIME_SORTIE };
  }
  // Pas d'image : refus de contenu, texte seul, ou format inattendu.
  const texte = contenus.filter((c) => c && c.type === "text" && c.text).map((c) => c.text).join(" ");
  const raison = json.status === "failed" || json.status === "blocked" || etapes.some((e) => /block|safety|refus/i.test(String(e?.finish_reason || e?.status || "")));
  if (raison || texte) {
    return { ok: false, code: "refus", message: sansCle(`Gemini n'a pas produit d'image${texte ? ` : « ${court(texte, 240)} »` : " (contenu refusé par le service)"}. Essayez une autre photo ou une autre consigne.`, cle) };
  }
  if (!etapes.length) return { ok: false, code: "reponse_invalide", message: "Réponse de Gemini sans résultat (format inattendu : aucune étape « steps »)." };
  return { ok: false, code: "reponse_invalide", message: "Réponse de Gemini sans image." };
}
