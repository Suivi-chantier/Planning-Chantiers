// src/Invest/opportunites/renduIaSupabase.js — essai de rendu « après travaux »
// par IA (tâche P3 réseaux sociaux) : préparation de l'image dans le
// navigateur, demande à la route serveur, et enregistrement du rendu gardé.
//
// La clé Gemini n'existe QUE côté serveur (api/_lib/renduIaRoute.js, via
// /api/ai) : ce fichier n'envoie que le jeton Supabase de la session.
// Règles (style, coût, confirmation, note de traçabilité) : renduIa.mjs.
// Le rendu gardé suit EXACTEMENT le chemin d'un import de « Visuel de
// projection » (importerPhotos, nature « projection ») : dossier `projections/`
// du bien, mention incrustée dans le fichier (photo principale possible, tâche P2b).
import { supabase } from "../../supabase";
import { TACHE_RENDU_IA, MIME_ENVOI, dimensionsEnvoi, noteGeneration, nomFichierRendu } from "./renduIa.js";
import { detecterFormat, FORMATS_ACCEPTES } from "./importPhotos.js";
import { NATURE_PROJECTION } from "./natureVisuel.js";
import { importerPhotos } from "./importPhotosSupabase.js";

const QUALITE_ENVOI = 0.85;

async function blobVersBase64(blob) {
  const octets = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64VersOctets(b64) {
  const bin = atob(String(b64 || ""));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

/** Réduit la photo (lien signé de la copie) à 1600 px au plus, en JPEG, et renvoie son base64. */
export async function preparerImageEnvoi(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`photo illisible (${r.status})`);
  const source = await createImageBitmap(await r.blob());
  const d = dimensionsEnvoi(source.width, source.height);
  if (!d) throw new Error("dimensions de la photo invalides");
  const canvas = document.createElement("canvas");
  canvas.width = d.largeur; canvas.height = d.hauteur;
  canvas.getContext("2d").drawImage(source, 0, 0, d.largeur, d.hauteur);
  const jpeg = await new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error("réencodage JPEG impossible"))), MIME_ENVOI, QUALITE_ENVOI));
  return blobVersBase64(jpeg);
}

/**
 * Demande le rendu au serveur. Sortie : { ok:true, imageBase64, mimeType, modele, style, coutUsd }
 * ou { ok:false, code, message }.
 */
export async function demanderRendu({ opportuniteId, chemin, style, consigne, confirmation, imageBase64 }) {
  const { data: session } = await supabase.auth.getSession();
  const jeton = session?.session?.access_token;
  if (!jeton) return { ok: false, code: "non_authentifie", message: "Votre session a expiré. Reconnectez-vous." };
  let r, json = null;
  try {
    r = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jeton}` },
      body: JSON.stringify({ tache: TACHE_RENDU_IA, entree: { opportunite_id: opportuniteId, chemin, style, consigne, confirmation, image_base64: imageBase64 }, contexte: { branche: "invest", entite_type: "invest_opportunite", entite_id: opportuniteId } }),
    });
    try { json = await r.json(); } catch { json = null; }
  } catch (e) {
    return { ok: false, code: "reseau", message: `Serveur injoignable (${e?.message || "erreur réseau"}).` };
  }
  if (!json?.ok) return { ok: false, code: json?.erreur?.code || "erreur", message: json?.erreur?.message || `Réponse inattendue du serveur (code ${r?.status}).` };
  return { ok: true, imageBase64: json.resultat.image_base64, mimeType: json.resultat.mime_type, modele: json.resultat.modele, style: json.resultat.style, coutUsd: json.meta?.cout_usd ?? null };
}

/**
 * Garde le rendu : import d'un « Visuel de projection », avec la note `generation`.
 * `le` : date du jour (AAAA-MM-JJ) ; `maintenant` : horodatage (ms) du nom de fichier.
 */
export async function garderRendu({ opp, bien, modifiable, auteurId, imageBase64, style, modele, le, maintenant }) {
  const octets = base64VersOctets(imageBase64);
  const format = detecterFormat(octets.slice(0, 16));
  if (!format || !FORMATS_ACCEPTES[format]) return { ajoutees: 0, deposees: 0, erreurs: ["Image renvoyée par le service illisible (ni JPEG, ni PNG, ni WebP)."] };
  const type = FORMATS_ACCEPTES[format].mimes[0];
  const blob = new Blob([octets], { type });
  const nom = nomFichierRendu(style).replace(/\.jpg$/, `.${FORMATS_ACCEPTES[format].extension}`);
  return importerPhotos(supabase, {
    opp, bien, modifiable, auteurId, maintenant,
    fichiers: [{ nom, type, taille: blob.size, blob }],
    nature: NATURE_PROJECTION,
    generation: noteGeneration({ modele, style, le }),
  });
}
