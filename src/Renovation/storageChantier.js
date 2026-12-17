// ─────────────────────────────────────────────────────────────────────────────
// Documents de chantier — bucket Supabase PRIVÉ "chantier-documents".
// (Créé via sql/202607_bucket_chantier_documents.sql.)
//
// Contrairement au bucket public "photos" (images de terrain), ce bucket
// stocke des DOCUMENTS sensibles (devis, devis signé, plans, PV de réception,
// DOE, pièces jointes du cycle de vie) : l'accès passe par des URLs SIGNÉES,
// jamais par getPublicUrl. C'est le helper d'upload UNIQUE côté Rénovation
// pour les documents — ne pas dupliquer (le repo compte déjà 6 copies de
// l'upload photos, n'en ajoutons pas une 7ᵉ).
//
// Les métadonnées (nom, chemin, taille, type, date, auteur) sont stockées par
// l'appelant à côté de la donnée métier (ex. plan_travaux.meta.cycle_vie_etapes
// [etapeId].pieces_jointes) — on stocke le PATH, pas l'URL signée (périssable).
//
// JETON D'ACCÈS — les policies du bucket sont réservées au rôle "authenticated".
// Or le client storage résout le jeton de session au moment de la requête, et
// on a observé en production des envois partis en rôle "anon" (rejet RLS
// « new row violates row-level security policy ») alors que la session était
// valide au même instant côté PostgREST. On épingle donc l'en-tête
// Authorization nous-mêmes à partir de la session courante, avec un
// rafraîchissement + une seconde tentative si le serveur refuse quand même.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";

export const BUCKET_CHANTIER_DOCS = "chantier-documents";
const MAX_OCTETS = 50 * 1024 * 1024; // 50 Mo, comme invest-documents

// Types acceptés par défaut pour les inputs fichier (documents + photos).
export const ACCEPT_DOCS = "image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt";

const MSG_SESSION = "Session expirée : reconnectez-vous puis réessayez.";

// Dernier motif d'échec, pour que l'appelant affiche une vraie raison plutôt
// qu'un message générique ("le bucket n'existe pas") qui envoie sur une fausse
// piste. Remis à zéro au début de chaque opération.
let derniereErreur = "";
export const derniereErreurDocument = () => derniereErreur;

const safeName = (name) => String(name || "fichier")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-zA-Z0-9._-]+/g, "_")
  .slice(-80);

// Dossier de dépôt → chemin accepté par le stockage. Supabase refuse toute clé
// contenant un caractère hors de sa liste (accents, tiret long « — »…) avec une
// erreur 400 « Invalid key » : c'est ce qui bloquait l'import du devis signé
// sur les chantiers dont l'identifiant porte le nom (« giquello-—-rénovation-
// modifié-… »). On retire les accents et on remplace le reste par « - ».
// Un dossier déjà en ASCII simple ressort inchangé (chemins existants intacts).
export const dossierStockage = (prefix) => String(prefix || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^\w/!.*'() &$@=;:+,?-]/g, "-");

// Clé refusée par le stockage (caractère interdit) : ce n'est PAS une session
// expirée, inutile de rafraîchir le jeton ni de l'annoncer comme tel.
const cleInvalide = (error) => /invalid ?key/i.test(String(error?.error || error?.message || ""));

// Jeton d'accès de la session courante (null si déconnecté). forcer=true passe
// par un rafraîchissement explicite — utilisé pour la 2ᵉ tentative.
async function jetonSession(forcer = false) {
  try {
    if (!forcer) {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.access_token) return data.session.access_token;
    }
    const { data } = await supabase.auth.refreshSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

// Erreur qui peut venir d'un jeton absent/périmé → une 2ᵉ tentative après
// rafraîchissement a des chances d'aboutir (le rejet RLS remonte en 400).
const erreurDeJeton = (error) => {
  if (cleInvalide(error)) return false;
  const code = Number(error?.statusCode ?? error?.status ?? 0);
  const msg = String(error?.message || "").toLowerCase();
  return code === 400 || code === 401 || code === 403
    || msg.includes("row-level security") || msg.includes("unauthorized") || msg.includes("jwt");
};

// Upload → { path, nom, taille, type } ou null (l'appelant affiche l'erreur,
// via derniereErreurDocument() pour la raison exacte).
export async function uploadDocumentChantier(file, pathPrefix) {
  derniereErreur = "";
  if (!file || !pathPrefix) { derniereErreur = "Aucun fichier sélectionné."; return null; }
  if (file.size > MAX_OCTETS) {
    derniereErreur = "Fichier trop volumineux (maximum 50 Mo).";
    alert(derniereErreur);
    return null;
  }
  const path = `${dossierStockage(pathPrefix)}/${Date.now()}_${safeName(file.name)}`;
  const envoyer = (token) => supabase.storage.from(BUCKET_CHANTIER_DOCS)
    .upload(path, file, {
      upsert: false,
      contentType: file.type || undefined,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });

  let token = await jetonSession();
  if (!token) { derniereErreur = MSG_SESSION; return null; }
  let { error } = await envoyer(token);
  if (error && erreurDeJeton(error)) {
    const frais = await jetonSession(true);
    if (!frais) { derniereErreur = MSG_SESSION; return null; }
    ({ error } = await envoyer(frais));
  }
  if (error) {
    console.error("upload document chantier:", error);
    derniereErreur = erreurDeJeton(error) ? MSG_SESSION : `Envoi refusé : ${error.message}`;
    return null;
  }
  return { path, nom: file.name, taille: file.size, type: file.type || "" };
}

// URL signée temporaire pour ouvrir/télécharger un document (bucket privé).
export async function urlDocumentChantier(path, expiresIn = 600) {
  derniereErreur = "";
  if (!path) { derniereErreur = "Document introuvable."; return null; }
  const signer = () => supabase.storage.from(BUCKET_CHANTIER_DOCS).createSignedUrl(path, expiresIn);

  let { data, error } = await signer();
  if (error && erreurDeJeton(error)) {
    const frais = await jetonSession(true);
    if (!frais) { derniereErreur = MSG_SESSION; return null; }
    ({ data, error } = await signer());
  }
  if (error) {
    console.error("URL signée document chantier:", error);
    derniereErreur = erreurDeJeton(error) ? MSG_SESSION : `Lecture refusée : ${error.message}`;
    return null;
  }
  return data?.signedUrl || null;
}

// Suppression best-effort (la métadonnée est retirée par l'appelant même si
// la suppression physique échoue).
export async function supprimerDocumentChantier(path) {
  if (!path) return false;
  let { error } = await supabase.storage.from(BUCKET_CHANTIER_DOCS).remove([path]);
  if (error && erreurDeJeton(error)) {
    const frais = await jetonSession(true);
    if (frais) ({ error } = await supabase.storage.from(BUCKET_CHANTIER_DOCS).remove([path]));
  }
  if (error) {
    console.warn("suppression document chantier:", error.message);
    return false;
  }
  return true;
}

// Liste d'un dossier du bucket privé (noms seulement, du plus récent au plus
// ancien) → { fichiers: [{ nom, chemin }], erreur }. Ajouté pour Profero Plan
// (PDF iMapper d'un niveau, projet plan-decoupe-premiers-retours, tâche 2).
export async function listerDocumentsChantier(dossier) {
  const d = dossierStockage(dossier).replace(/\/+$/, "");
  const { data, error } = await supabase.storage.from(BUCKET_CHANTIER_DOCS)
    .list(d, { limit: 1000, sortBy: { column: "name", order: "desc" } });
  if (error) return { fichiers: [], erreur: error.message || String(error) };
  return { fichiers: (data || []).filter((f) => f?.id && f.name).map((f) => ({ nom: f.name, chemin: `${d}/${f.name}` })), erreur: null };
}

// Contenu d'un fichier du bucket privé (Blob) → { blob, erreur }.
export async function telechargerDocumentChantier(path) {
  if (!path) return { blob: null, erreur: "Document introuvable." };
  const { data, error } = await supabase.storage.from(BUCKET_CHANTIER_DOCS).download(path);
  if (error) return { blob: null, erreur: error.message || String(error) };
  return { blob: data, erreur: null };
}

// ─── Fiche sécurité : preuves (tâche 4 du projet fiche-securite-chantier) ────
// Bucket privé "securite-preuves" : images de signature (et, tâche 5, PDF de
// version). Rien ne s'y efface ni ne s'y remplace (aucune règle de
// modification ni de suppression) : chaque dépôt prend un chemin NOUVEAU,
// fourni par l'appelant (securiteVersion.mjs, cheminSignature). Même
// épinglage du jeton que pour chantier-documents.
export const BUCKET_PREUVES_SECURITE = "securite-preuves";

// Envoi → { path } ou null (raison : derniereErreurDocument()).
export async function deposerPreuveSecurite(blob, path, contentType = "image/png") {
  derniereErreur = "";
  if (!blob || !path) { derniereErreur = "Rien à enregistrer."; return null; }
  const envoyer = (token) => supabase.storage.from(BUCKET_PREUVES_SECURITE)
    .upload(path, blob, {
      upsert: false,
      contentType,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });
  let token = await jetonSession();
  if (!token) { derniereErreur = MSG_SESSION; return null; }
  let { error } = await envoyer(token);
  if (error && erreurDeJeton(error) && !/exists|duplicate/i.test(String(error.message || ""))) {
    const frais = await jetonSession(true);
    if (!frais) { derniereErreur = MSG_SESSION; return null; }
    ({ error } = await envoyer(frais));
  }
  if (error) {
    console.error("dépôt preuve sécurité:", error);
    derniereErreur = `Envoi refusé : ${error.message}`;
    return null;
  }
  return { path };
}

// URL signée temporaire d'une preuve (image de signature, PDF de version).
// `download` (facultatif) : nom de fichier proposé au téléchargement.
export async function urlPreuveSecurite(path, expiresIn = 600, { download = null } = {}) {
  derniereErreur = "";
  if (!path) { derniereErreur = "Fichier introuvable."; return null; }
  const signer = () => supabase.storage.from(BUCKET_PREUVES_SECURITE)
    .createSignedUrl(path, expiresIn, download ? { download } : undefined);
  let { data, error } = await signer();
  if (error && erreurDeJeton(error)) {
    const frais = await jetonSession(true);
    if (!frais) { derniereErreur = MSG_SESSION; return null; }
    ({ data, error } = await signer());
  }
  if (error) {
    derniereErreur = erreurDeJeton(error) ? MSG_SESSION : `Lecture refusée : ${error.message}`;
    return null;
  }
  return data?.signedUrl || null;
}

// Lecture d'une preuve (image de signature) → Blob, ou null (raison :
// derniereErreurDocument()). Sert à intégrer les signatures au PDF de la
// fiche sans dépendre d'une URL externe au moment du rendu.
export async function lirePreuveSecurite(path) {
  derniereErreur = "";
  if (!path) { derniereErreur = "Fichier introuvable."; return null; }
  const lire = () => supabase.storage.from(BUCKET_PREUVES_SECURITE).download(path);
  let { data, error } = await lire();
  if (error && erreurDeJeton(error)) {
    const frais = await jetonSession(true);
    if (!frais) { derniereErreur = MSG_SESSION; return null; }
    ({ data, error } = await lire());
  }
  if (error || !data) {
    derniereErreur = error && erreurDeJeton(error) ? MSG_SESSION : `Lecture refusée : ${error?.message || "fichier vide"}`;
    return null;
  }
  return data;
}

// ─── Fiche sécurité, tâche 9 : documents confidentiels ──────────────────────
// Bucket privé "securite-confidentiel" (aptitudes médicales) : lecture et
// dépôt réservés aux administrateurs (is_admin()), aucune règle de
// modification ni de suppression. Un dépôt prend un chemin nouveau
// (horodatage), jamais de remplacement. Même épinglage du jeton.
export const BUCKET_CONFIDENTIEL_SECURITE = "securite-confidentiel";

// Envoi → { path, nom, taille, type } ou null (raison : derniereErreurDocument()).
export async function deposerDocumentConfidentiel(file, pathPrefix) {
  derniereErreur = "";
  if (!file || !pathPrefix) { derniereErreur = "Aucun fichier sélectionné."; return null; }
  if (file.size > MAX_OCTETS) { derniereErreur = "Fichier trop volumineux (maximum 50 Mo)."; return null; }
  const path = `${dossierStockage(pathPrefix)}/${Date.now()}_${safeName(file.name)}`;
  const envoyer = (token) => supabase.storage.from(BUCKET_CONFIDENTIEL_SECURITE)
    .upload(path, file, {
      upsert: false,
      contentType: file.type || undefined,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });
  let token = await jetonSession();
  if (!token) { derniereErreur = MSG_SESSION; return null; }
  let { error } = await envoyer(token);
  if (error && erreurDeJeton(error) && !/exists|duplicate/i.test(String(error.message || ""))) {
    const frais = await jetonSession(true);
    if (!frais) { derniereErreur = MSG_SESSION; return null; }
    ({ error } = await envoyer(frais));
  }
  if (error) {
    console.error("dépôt document confidentiel:", error);
    derniereErreur = `Envoi refusé : ${error.message}`;
    return null;
  }
  return { path, nom: file.name, taille: file.size, type: file.type || "" };
}

// URL signée temporaire d'un document confidentiel (admins seulement).
export async function urlDocumentConfidentiel(path, expiresIn = 600) {
  derniereErreur = "";
  if (!path) { derniereErreur = "Document introuvable."; return null; }
  const signer = () => supabase.storage.from(BUCKET_CONFIDENTIEL_SECURITE).createSignedUrl(path, expiresIn);
  let { data, error } = await signer();
  if (error && erreurDeJeton(error)) {
    const frais = await jetonSession(true);
    if (!frais) { derniereErreur = MSG_SESSION; return null; }
    ({ data, error } = await signer());
  }
  if (error) {
    derniereErreur = erreurDeJeton(error) ? MSG_SESSION : `Lecture refusée : ${error.message}`;
    return null;
  }
  return data?.signedUrl || null;
}

// ─── Fiche sécurité, tâche 9b : lecture d'un fichier pour le « Dossier de contrôle » ──
// Lit un fichier d'un des trois buckets privés concernés → Blob, ou null
// (raison : derniereErreurDocument()). Les règles de la base décident : un
// non-admin ne peut rien lire dans securite-confidentiel.
const BUCKETS_DOSSIER = [BUCKET_CHANTIER_DOCS, BUCKET_PREUVES_SECURITE, BUCKET_CONFIDENTIEL_SECURITE];
export async function lireFichierDossier(bucket, path) {
  derniereErreur = "";
  if (!BUCKETS_DOSSIER.includes(bucket)) { derniereErreur = "Espace de stockage inconnu."; return null; }
  if (!path) { derniereErreur = "Fichier introuvable."; return null; }
  const lire = () => supabase.storage.from(bucket).download(path);
  let { data, error } = await lire();
  if (error && erreurDeJeton(error)) {
    const frais = await jetonSession(true);
    if (!frais) { derniereErreur = MSG_SESSION; return null; }
    ({ data, error } = await lire());
  }
  if (error || !data) {
    // Message réel (un fichier absent remonte aussi en 400 : pas « session expirée »).
    derniereErreur = `Lecture refusée : ${error?.message || "fichier vide"}`;
    return null;
  }
  return data;
}
