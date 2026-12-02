// supabase/functions/qonto-justificatif/qontoJustificatif.mjs
//
// Règles PURES de l'affichage des justificatifs déjà déposés dans Qonto
// (projet « Banque connectée et toutes les factures », tâche 10). Aucun accès
// Supabase, aucun réseau, aucune horloge, aucun effet de bord : index.ts
// fournit le mouvement lu en base, les réponses de Qonto et l'heure ; ce
// module tranche et met en forme.
// Importé tel quel par Deno (index.ts), par le navigateur via la façade
// qontoJustificatif.js (page Banque) et par Node
// (scripts/verif-qonto-justificatif.mjs).
//
// Affichage à la demande : rien n'est enregistré. Qonto fournit pour chaque
// pièce une adresse de téléchargement TEMPORAIRE ; on la renvoie telle quelle
// et l'écran la considère expirée passé un délai (lu dans l'adresse quand elle
// le dit, sinon DUREE_LIEN_DEFAUT_MIN) : « lien expiré, recharger ».
//
// Invariant « une impossibilité doit rester visible » : une pièce que Qonto ne
// renvoie pas, ou renvoie sans adresse de téléchargement, porte une erreur
// lisible — jamais un faux succès, jamais une liste vide présentée comme
// « aucun justificatif ».

/** Nombre maximal de pièces lues pour un mouvement (garde-fou). */
export const PIECES_MAX = 10;
/** Durée de validité supposée d'une adresse Qonto quand elle ne dit rien (prudente). */
export const DUREE_LIEN_DEFAUT_MIN = 20;
/** Marge retirée à une expiration lue dans l'adresse (horloges décalées). */
export const MARGE_EXPIRATION_S = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Vrai si la valeur ressemble à un identifiant (uuid). */
export function estIdentifiant(v) {
  return typeof v === "string" && UUID.test(v.trim());
}

// ── Demande ─────────────────────────────────────────────────────────────────

/**
 * Valide le corps envoyé par l'écran : { mouvement_id, piece_id? }.
 * `mouvement_id` = identifiant du mouvement dans NOTRE base
 * (transactions_bancaires.id) ; `piece_id` facultatif = une seule pièce.
 * @returns {{ ok: true, mouvementId: string, pieceId: string|null }
 *         | { ok: false, statut: 400, erreur: string }}
 */
export function validerDemande(corps) {
  const mouvementId = typeof corps?.mouvement_id === "string" ? corps.mouvement_id.trim().toLowerCase() : "";
  if (!estIdentifiant(mouvementId)) return { ok: false, statut: 400, erreur: "Mouvement non précisé ou identifiant invalide." };
  const brut = corps?.piece_id;
  if (brut == null || brut === "") return { ok: true, mouvementId, pieceId: null };
  if (!estIdentifiant(brut)) return { ok: false, statut: 400, erreur: "Identifiant de pièce invalide." };
  return { ok: true, mouvementId, pieceId: brut.trim().toLowerCase() };
}

/** Identifiants de pièces d'un mouvement (colonne attachment_ids), nettoyés et dédoublonnés. */
export function piecesDuMouvement(mouvement) {
  const liste = Array.isArray(mouvement?.attachment_ids) ? mouvement.attachment_ids : [];
  const vus = new Set();
  const ids = [];
  for (const v of liste) {
    if (!estIdentifiant(v)) continue;
    const id = v.trim().toLowerCase();
    if (vus.has(id)) continue;
    vus.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Pièces à demander à Qonto. Seules celles enregistrées sur le mouvement en
 * base peuvent l'être : un identifiant inventé ou pris sur un autre mouvement
 * est refusé (403), sans appel à Qonto.
 * @returns {{ ok: true, ids: string[], tronque: boolean }
 *         | { ok: false, statut: 403|404|409, erreur: string }}
 */
export function piecesAutorisees(mouvement, pieceId = null) {
  if (!mouvement) return { ok: false, statut: 404, erreur: "Mouvement introuvable dans l'application." };
  const ids = piecesDuMouvement(mouvement);
  if (!ids.length) return { ok: false, statut: 409, erreur: "Ce mouvement n'a aucun justificatif enregistré dans Qonto." };
  if (pieceId) {
    const id = String(pieceId).trim().toLowerCase();
    if (!ids.includes(id)) return { ok: false, statut: 403, erreur: "Cette pièce n'appartient pas à ce mouvement." };
    return { ok: true, ids: [id], tronque: false };
  }
  return { ok: true, ids: ids.slice(0, PIECES_MAX), tronque: ids.length > PIECES_MAX };
}

/** Chemin de l'API Qonto pour une pièce (lecture seule). */
export function cheminPiece(id) {
  if (!estIdentifiant(id)) throw new Error("Identifiant de pièce invalide.");
  return `/attachments/${encodeURIComponent(id.trim().toLowerCase())}`;
}

// ── Réponse de Qonto ────────────────────────────────────────────────────────

const texte = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
const entier = (v) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

/** Seules les adresses https sont acceptées (pas de javascript:, data:, http:). */
export function adresseSure(v) {
  const s = texte(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Expiration lue dans une adresse signée (S3 : X-Amz-Date + X-Amz-Expires ;
 * ou paramètre Expires en secondes depuis 1970). null si l'adresse ne dit rien.
 */
export function expirationDansAdresse(url) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  const p = u.searchParams;
  const date = p.get("X-Amz-Date") || p.get("x-amz-date");
  const duree = Number(p.get("X-Amz-Expires") || p.get("x-amz-expires"));
  if (date && Number.isFinite(duree) && duree > 0) {
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(date);
    if (m) {
      const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
      if (Number.isFinite(t)) return new Date(t + duree * 1000).toISOString();
    }
  }
  const exp = Number(p.get("Expires"));
  if (Number.isFinite(exp) && exp > 1_000_000_000 && exp < 100_000_000_000) return new Date(exp * 1000).toISOString();
  return null;
}

/**
 * Met en forme la réponse de GET /v2/attachments/{id}. Défensif : la pièce
 * peut être sous `attachment` ou à la racine ; le nom sous file_name /
 * filename / name ; l'adresse sous url / temporary_url / file_url /
 * download_url. Sans adresse https → { ok: false } avec une erreur lisible.
 * La pièce « probante » (probative_attachment), si Qonto en fournit une
 * utilisable, est renvoyée à part.
 * @param {string} id  identifiant demandé
 * @param {unknown} reponse  corps JSON renvoyé par Qonto
 * @param {string} obtenuLe  heure (ISO) de la réponse, fournie par index.ts
 */
export function miseEnFormePiece(id, reponse, obtenuLe) {
  const a = reponse && typeof reponse === "object" ? (reponse.attachment && typeof reponse.attachment === "object" ? reponse.attachment : reponse) : null;
  if (!a) return { id, ok: false, erreur: "Réponse de Qonto illisible pour cette pièce." };
  const url = adresseSure(a.url) || adresseSure(a.temporary_url) || adresseSure(a.file_url) || adresseSure(a.download_url);
  const nom = texte(a.file_name) || texte(a.filename) || texte(a.name) || "justificatif";
  if (!url) {
    return { id, ok: false, nom, erreur: "Qonto a répondu sans adresse de téléchargement pour cette pièce : impossible de l'ouvrir d'ici. Elle reste consultable dans Qonto." };
  }
  const t = Date.parse(obtenuLe);
  const lue = expirationDansAdresse(url);
  let expireLe;
  if (lue) expireLe = new Date(Date.parse(lue) - MARGE_EXPIRATION_S * 1000).toISOString();
  else if (Number.isFinite(t)) expireLe = new Date(t + DUREE_LIEN_DEFAUT_MIN * 60_000).toISOString();
  else expireLe = null;
  const prob = a.probative_attachment && typeof a.probative_attachment === "object" ? a.probative_attachment : null;
  const urlProbante = prob ? adresseSure(prob.url) || adresseSure(prob.temporary_url) : null;
  return {
    id,
    ok: true,
    nom,
    type: texte(a.file_content_type) || texte(a.content_type) || texte(a.mime_type) || null,
    taille: entier(a.file_size) ?? entier(a.size),
    depose_le: texte(a.created_at),
    url,
    expire_le: expireLe,
    expiration_lue: !!lue,
    probante: urlProbante ? { url: urlProbante, nom: texte(prob.file_name) || nom, statut: texte(prob.status) } : null,
  };
}

/** Pièce en erreur (Qonto a refusé ou n'a pas répondu). */
export function pieceEnErreur(id, message) {
  return { id, ok: false, erreur: String(message || "Pièce non lue (raison inconnue).") };
}

/** Réponse complète renvoyée à l'écran. */
export function reponseJustificatifs(pieces, { tronque = false, obtenuLe = null } = {}) {
  const liste = Array.isArray(pieces) ? pieces : [];
  const lisibles = liste.filter((p) => p.ok).length;
  return {
    ok: lisibles > 0,
    pieces: liste,
    lisibles,
    illisibles: liste.length - lisibles,
    tronque: tronque === true,
    obtenu_le: obtenuLe,
    // Message global quand aucune pièce n'est lisible : jamais un faux succès.
    error: lisibles > 0 ? null : (liste.find((p) => !p.ok)?.erreur || "Aucun justificatif n'a pu être lu chez Qonto."),
  };
}

// ── Écran ───────────────────────────────────────────────────────────────────

/** Vrai si le lien d'une pièce est expiré (ou n'a pas de date d'expiration connue et l'heure est invalide). */
export function lienExpire(piece, maintenantIso) {
  if (!piece?.ok || !piece.url) return true;
  const fin = Date.parse(piece.expire_le);
  const t = Date.parse(maintenantIso);
  if (!Number.isFinite(fin) || !Number.isFinite(t)) return true;
  return t >= fin;
}

/** Taille lisible : « 245 ko », « 1,2 Mo » ; null si inconnue. */
export function tailleLisible(octets) {
  if (!Number.isFinite(octets) || octets < 0) return null;
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} ko`;
  return `${(octets / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

/** Type lisible à partir du type MIME. */
export function typeLisible(mime) {
  const s = String(mime || "").toLowerCase();
  if (!s) return null;
  if (s === "application/pdf") return "PDF";
  if (s.startsWith("image/")) return `image ${s.slice(6).toUpperCase().replace("JPEG", "JPG")}`;
  return s;
}

/** Nombre de pièces Qonto d'un mouvement (pour le bouton et la liaison). */
export function nbPiecesQonto(mouvement) {
  return piecesDuMouvement(mouvement).length;
}
