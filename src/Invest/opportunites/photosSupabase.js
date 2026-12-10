// src/Invest/opportunites/photosSupabase.js — lectures, copie et écritures en
// base des photos d'une opportunité (tâche 9). Les règles (sélection, ordre,
// principale, droits) sont dans photosOpportunite.mjs ; ici, uniquement le
// stockage, le navigateur (image, canvas) et Supabase.
import {
  BUCKET_OPPORTUNITES, DIMENSION_MAX, QUALITE_JPEG, cheminCopie, dimensionsCopie, selectionAvecPhotos, cheminsASupprimer, photosDeSelection,
} from "./photosOpportunite.js";
import { bandeauIncruste, estProjection, DOSSIER_PROJECTIONS } from "./natureVisuel.js";

const BUCKET_BIENS = "invest-documents";
// Sous-dossiers de biens/{id} susceptibles de contenir des images ; `projections` : visuels de projection (tâche P2).
const DOSSIERS_IMAGES = ["photos", "plans", DOSSIER_PROJECTIONS];
const msg = (e) => e?.message || "Erreur inconnue";

/** Noms des fichiers du dossier du bien (racine + photos + plans), relatifs à `biens/{id}`. */
export async function chargerFichiersBien(supabase, bienId) {
  const noms = [];
  for (const sous of ["", ...DOSSIERS_IMAGES]) {
    const dossier = sous ? `biens/${bienId}/${sous}` : `biens/${bienId}`;
    const { data, error } = await supabase.storage.from(BUCKET_BIENS).list(dossier, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
    if (error || !data) continue;
    for (const f of data) if (f?.name && f.id) noms.push(sous ? `${sous}/${f.name}` : f.name); // f.id absent = sous-dossier
  }
  return noms;
}

/** Signe les chemins de la sélection : { chemin: url } (lien temporaire, une heure). */
export async function urlsSignees(supabase, chemins) {
  const liste = [...new Set(chemins.filter(Boolean))];
  if (!liste.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET_OPPORTUNITES).createSignedUrls(liste, 3600);
  if (error || !data) return {};
  return Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
}

async function blobSource(supabase, bienId, candidate) {
  if (candidate.fichier) {
    const { data, error } = await supabase.storage.from(BUCKET_BIENS).download(`biens/${bienId}/${candidate.fichier}`);
    if (error || !data) throw new Error(`Fichier du bien illisible : ${msg(error)}`);
    return data;
  }
  const r = await fetch(candidate.url);
  if (!r.ok) throw new Error("Photo d'origine illisible.");
  return r.blob();
}

async function imageDepuis(blob) {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Format d'image non pris en charge par le navigateur."));
      img.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}

/**
 * Redimensionne (côté le plus long ≤ 2000 px) et encode en JPEG (0,85). Fond blanc pour les images transparentes.
 * `projection` (tâche P2) : la mention « Visuel de projection, non contractuel » est dessinée DANS l'image
 * (bandeau en bas, géométrie `bandeauIncruste`), elle suit donc le fichier partout où il est servi.
 */
export async function redimensionnerEnJpeg(blob, { projection = false } = {}) {
  const img = await imageDepuis(blob);
  const d = dimensionsCopie(img.naturalWidth || img.width, img.naturalHeight || img.height, DIMENSION_MAX);
  if (!d) throw new Error("Dimensions de l'image illisibles.");
  const canvas = document.createElement("canvas");
  canvas.width = d.largeur; canvas.height = d.hauteur;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Redimensionnement impossible dans ce navigateur.");
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, d.largeur, d.hauteur);
  ctx.drawImage(img, 0, 0, d.largeur, d.hauteur);
  if (projection) dessinerMention(ctx, d.largeur, d.hauteur);
  const sortie = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITE_JPEG));
  if (!sortie) throw new Error("Encodage JPEG impossible.");
  return sortie;
}

function dessinerMention(ctx, largeur, hauteur) {
  const b = bandeauIncruste(largeur, hauteur);
  if (!b) return;
  ctx.fillStyle = "rgba(7,20,38,0.82)"; ctx.fillRect(0, b.y, largeur, b.hauteur);
  ctx.fillStyle = "#d6a84c"; ctx.fillRect(0, b.y, largeur, Math.max(2, Math.round(b.taillePolice / 8)));
  ctx.fillStyle = "#ffffff"; ctx.font = `600 ${b.taillePolice}px Inter, Arial, sans-serif`; ctx.textBaseline = "middle";
  ctx.fillText(b.texte, b.marge, b.y + b.hauteur / 2, largeur - 2 * b.marge);
}

/**
 * Copie une photo du bien dans `invest-opportunites/{opportunite_id}/{uuid}.jpg`. Renvoie { chemin } ou { erreur }.
 * Visuel de projection (tâche P2) : mention incrustée dans la copie.
 */
export async function copierPhoto(supabase, { opportuniteId, bienId, candidate }) {
  try {
    const chemin = cheminCopie(opportuniteId, crypto.randomUUID());
    if (!chemin) return { erreur: "Identifiant d'opportunité invalide." };
    const jpeg = await redimensionnerEnJpeg(await blobSource(supabase, bienId, candidate), { projection: estProjection(candidate) });
    const { error } = await supabase.storage.from(BUCKET_OPPORTUNITES).upload(chemin, jpeg, { contentType: "image/jpeg", upsert: false });
    if (error) return { erreur: `Copie refusée : ${msg(error)}` };
    return { chemin };
  } catch (e) { return { erreur: msg(e) }; }
}

/** Écrit la sélection (autres clés conservées), supprime du bucket les copies retirées et non figées, note l'événement. */
export async function enregistrerPhotos(supabase, opp, photos, auteurId) {
  const selection = selectionAvecPhotos(opp.selection, photos);
  const { error } = await supabase.from("invest_opportunites").update({ selection }).eq("id", opp.id);
  if (error) return { ok: false, erreur: msg(error) };
  // Un fichier figé dans une version validée n'est jamais supprimé (décision du 30/11/2026).
  // Si les versions ne peuvent pas être lues, on ne supprime rien (prudence).
  const { data: versions, error: errVersions } = await supabase.from("invest_opportunite_versions")
    .select("donnees,validee_le").eq("opportunite_id", opp.id).not("validee_le", "is", null);
  const retires = errVersions ? [] : cheminsASupprimer(opp.selection, selection, versions || []);
  if (retires.length) await supabase.storage.from(BUCKET_OPPORTUNITES).remove(retires);
  await supabase.from("invest_opportunite_evenements").insert({
    opportunite_id: opp.id, type: "photos", detail: { nombre: photosDeSelection(selection).length }, auteur: auteurId || null,
  });
  return { ok: true, selection };
}

/** Supprime du bucket une copie faite mais jamais enregistrée dans la sélection. */
export async function supprimerCopie(supabase, chemin) {
  await supabase.storage.from(BUCKET_OPPORTUNITES).remove([chemin]);
}

/** Liens temporaires (10 minutes) pour prévisualiser les fichiers du bien : { nom: url }. */
export async function urlsFichiersBien(supabase, bienId, noms) {
  if (!noms.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET_BIENS).createSignedUrls(noms.map((n) => `biens/${bienId}/${n}`), 600);
  if (error || !data) return {};
  const prefixe = `biens/${bienId}/`;
  return Object.fromEntries(data.filter((d) => d.signedUrl && d.path).map((d) => [String(d.path).slice(prefixe.length), d.signedUrl]));
}
