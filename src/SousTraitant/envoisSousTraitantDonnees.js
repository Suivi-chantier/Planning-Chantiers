// src/SousTraitant/envoisSousTraitantDonnees.js — envois du sous-traitant (photos, compte rendu de
// journée, factures, documents ; projet « Chantiers sous-traités », tâche 13).
//
// Aucun accès direct au stockage ni aux tables (la base les refuse au sous-traitant) :
//   - un fichier passe par la fonction serveur « sous-traitant-depot » en trois temps
//     (préparer : la base choisit le chemin ; envoyer vers l'adresse à usage unique ; confirmer :
//     le serveur contrôle le fichier) ;
//   - le compte rendu et la liste des envois passent par les fonctions de la base
//     sous_traitant_envoyer_compte_rendu et sous_traitant_mes_envois.
// Règles et messages : envoisSousTraitantVue.mjs (module pur).
import { supabase } from "../supabase";
import { mimeAttendu, resultatFonctionDepot, NATURE_PHOTO, lectureEnvois, resultatCompteRendu } from "./envoisSousTraitantVue.js";

const FONCTION = "sous-traitant-depot";

/** Corps JSON d'une réponse en erreur de la fonction serveur (FunctionsHttpError), si lisible. */
async function corpsErreur(error) {
  try {
    const r = error?.context;
    if (r && typeof r.clone === "function") return await r.clone().json();
  } catch { /* corps illisible */ }
  return null;
}
async function appeler(body) {
  let r;
  try { r = await supabase.functions.invoke(FONCTION, { body }); } catch (e) { r = { data: null, error: e || { message: "réseau" } }; }
  return resultatFonctionDepot(r, r?.error ? await corpsErreur(r.error) : null);
}

// Photo recompressée à 1600 px / JPEG 0,8 (comme les notes des ouvriers) : lisible, légère
// à envoyer depuis le chantier. Format non décodable ici : envoyée telle quelle.
function recompresser(file, max = 1600, qualite = 0.8) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob((b) => (b ? resolve(b) : reject(new Error("Encodage impossible"))), "image/jpeg", qualite);
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image illisible")); };
    img.src = url;
  });
}

async function preparerFichier(nature, fichier) {
  if (nature !== NATURE_PHOTO) return fichier;
  try {
    const blob = await recompresser(fichier);
    const base = String(fichier.name || "photo").replace(/\.[a-z0-9]{1,5}$/i, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } catch {
    return fichier;
  }
}

/**
 * Envoie un fichier. Rend { ok: true, depotId } ou { ok: false, message, indisponible }.
 * @param {{ chantierId: string|null, nature: "photo"|"facture"|"document", typeDocument?: string|null, fichier: File }} p
 */
export async function envoyerFichier({ chantierId, nature, typeDocument = null, fichier }) {
  if (!fichier) return { ok: false, indisponible: false, message: "Aucun fichier choisi." };
  const f = await preparerFichier(nature, fichier);
  const mime = mimeAttendu(nature, f.name) || f.type || "";
  const prep = await appeler({ action: "preparer", chantierId, nature, typeDocument, nomFichier: f.name, mime, taille: f.size });
  if (!prep.ok) return prep;
  const { depotId, bucket, chemin, token } = prep.donnees;
  let envoi;
  try { envoi = await supabase.storage.from(bucket).uploadToSignedUrl(chemin, token, f, { contentType: mime }); }
  catch (e) { envoi = { error: e }; }
  if (envoi?.error) return { ok: false, indisponible: false, message: "Le fichier n'a pas pu être envoyé. Vérifiez votre connexion et réessayez." };
  const conf = await appeler({ action: "confirmer", depotId });
  if (!conf.ok) return conf;
  return { ok: true, depotId };
}

/** Compte rendu de journée (texte + photos déjà envoyées). Rend { ok, message, indisponible }. */
export async function envoyerCompteRendu({ chantierId, date, texte, photos = [] }) {
  let r;
  try {
    r = await supabase.rpc("sous_traitant_envoyer_compte_rendu", {
      p_chantier_id: chantierId, p_date_jour: date, p_texte: texte || null, p_photos: photos,
    });
  } catch { r = null; }
  return resultatCompteRendu(r);
}

/** Ce que le sous-traitant a envoyé sur ce chantier (et ses documents). */
export async function lireEnvois(chantierId) {
  let r;
  try { r = await supabase.rpc("sous_traitant_mes_envois", { p_chantier_id: chantierId }); } catch { r = null; }
  return lectureEnvois(r);
}
