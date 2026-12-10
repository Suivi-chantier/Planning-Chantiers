// src/Invest/opportunites/importPhotosSupabase.js — ajout de photos à une
// opportunité depuis l'ordinateur / le téléphone ou depuis Google Drive
// (tâche 3b du projet « Opportunités — réseaux sociaux »).
//
// Le fichier est d'abord DÉPOSÉ dans le dossier Photos du bien
// (`invest-documents/biens/{bienId}/photos/…`, comme l'écran Documents du bien),
// puis copié dans l'opportunité par le mécanisme existant (`copierPhoto`, puis
// `enregistrerPhotos`). Les règles (type, signature, taille, nommage, verrou)
// sont dans importPhotos.mjs ; ici, uniquement Supabase et Google Drive.
import {
  BUCKET_BIENS, OCTETS_SIGNATURE, TAILLE_MAX_IMPORT, verifierImage, nomSurPhoto, cheminPhotoBien, candidateImportee, importPossible, horodatages,
} from "./importPhotos.js";
import { ajouterPhoto, normaliser, photosDeSelection } from "./photosOpportunite.js";
import { copierPhoto, enregistrerPhotos, supprimerCopie } from "./photosSupabase.js";
import { telechargerFichierDrive } from "../googleDrive.js";
import { natureImport, natureDe } from "./natureVisuel.js";

const msg = (e) => e?.message || "Erreur inconnue";

async function premiersOctets(blob) {
  return new Uint8Array(await blob.slice(0, OCTETS_SIGNATURE).arrayBuffer());
}

/**
 * Ajoute des photos à l'opportunité.
 * `fichiers` : [{ nom, type, taille, blob }] (File de l'ordinateur ou Blob téléchargé de Drive),
 * ou { nom, erreur } pour un fichier déjà refusé en amont.
 * `maintenant` : horodatage en millisecondes (nommage des fichiers déposés).
 * Sortie : { ajoutees, deposees, erreurs: [texte] }.
 * Sélection verrouillée : rien n'est lu ni écrit.
 * `generation` (tâche P3) : note d'un rendu IA gardé, posée sur les visuels de projection ajoutés.
 */
export async function importerPhotos(supabase, { opp, bien, modifiable, fichiers, auteurId, maintenant, nature = null, generation = null, copier = copierPhoto }) {
  // Tâche P2 : nature choisie à l'import (réelle par défaut) — dossier du bien, sélection et mention incrustée en dépendent.
  const natureChoisie = natureImport(nature);
  const photos = normaliser(photosDeSelection(opp?.selection));
  const possible = importPossible({ modifiable, photos });
  if (!possible.ok) return { ajoutees: 0, deposees: 0, erreurs: [possible.raison] };
  const liste = Array.isArray(fichiers) ? fichiers : [];
  const erreurs = [];
  const retenus = liste.slice(0, possible.places);
  if (liste.length > retenus.length) erreurs.push(`${liste.length - retenus.length} photo(s) non ajoutée(s) : au plus ${photos.length + possible.places} photos.`);

  // 1. Contrôle puis dépôt dans le dossier Photos du bien.
  const deposes = [];
  const heures = horodatages(maintenant, retenus.length);
  for (let i = 0; i < retenus.length; i++) {
    const f = retenus[i];
    if (f?.erreur) { erreurs.push(f.erreur); continue; }
    try {
      const verif = verifierImage({ nom: f.nom, type: f.type, taille: f.taille, octets: f.blob ? await premiersOctets(f.blob) : null });
      if (!verif.ok) { erreurs.push(verif.erreur); continue; }
      const nom = nomSurPhoto(f.nom, verif.format, heures[i]);
      const chemin = cheminPhotoBien(bien?.id, nom, natureChoisie);
      if (!chemin) { erreurs.push(`${f.nom} : destination invalide.`); continue; }
      const { error } = await supabase.storage.from(BUCKET_BIENS).upload(chemin, f.blob, { contentType: verif.mime, upsert: false });
      if (error) { erreurs.push(`${f.nom} : dépôt dans le dossier du bien refusé (${msg(error)}).`); continue; }
      deposes.push(nom);
    } catch (e) { erreurs.push(`${f?.nom || "fichier"} : ${msg(e)}`); }
  }

  // 2. Copie dans l'opportunité (mécanisme existant) puis enregistrement de la sélection.
  let suite = photos;
  const copies = [];
  for (const nom of deposes) {
    const candidate = candidateImportee(nom, natureChoisie);
    const copie = await copier(supabase, { opportuniteId: opp.id, bienId: bien.id, candidate });
    if (copie.erreur) { erreurs.push(`${candidate.libelle} : déposée dans le dossier du bien mais non copiée (${copie.erreur}).`); continue; }
    // Tâche P3 : note `generation` d'un rendu IA gardé (ignorée sur une photo réelle, voir photosOpportunite.mjs).
    suite = ajouterPhoto(suite, { chemin: copie.chemin, source: candidate.cle, nature: natureDe(candidate), generation });
    copies.push(copie.chemin);
  }
  if (!copies.length) return { ajoutees: 0, deposees: deposes.length, erreurs };
  const r = await enregistrerPhotos(supabase, opp, suite, auteurId);
  if (!r.ok) {
    for (const c of copies) await supprimerCopie(supabase, c);
    erreurs.push(`Sélection non enregistrée : ${r.erreur}`);
    return { ajoutees: 0, deposees: deposes.length, erreurs };
  }
  return { ajoutees: copies.length, deposees: deposes.length, erreurs };
}

/**
 * Télécharge le contenu des images choisies dans Google Drive (`alt=media`,
 * jeton `drive.readonly` de l'utilisateur). Une image trop lourde n'est pas
 * téléchargée. Sortie : la liste attendue par `importerPhotos`.
 */
export async function fichiersDepuisDrive(docs, jeton) {
  const sortie = [];
  for (const d of Array.isArray(docs) ? docs : []) {
    const nom = d?.name || d?.title || "photo-drive";
    const id = d?.id;
    if (!id) { sortie.push({ nom, erreur: `${nom} : identifiant Drive absent.` }); continue; }
    const tailleAnnoncee = Number(d?.sizeBytes ?? d?.size);
    if (Number.isFinite(tailleAnnoncee) && tailleAnnoncee > TAILLE_MAX_IMPORT) {
      sortie.push({ nom, erreur: `${nom} : ${Math.round(tailleAnnoncee / 1024 / 1024)} Mo, au-delà de la limite de 20 Mo par photo.` });
      continue;
    }
    try {
      const blob = await telechargerFichierDrive(id, jeton);
      sortie.push({ nom, type: d?.mimeType || blob.type, taille: blob.size, blob });
    } catch (e) { sortie.push({ nom, erreur: `${nom} : téléchargement depuis Google Drive impossible (${msg(e)}).` }); }
  }
  return sortie;
}

/** Fichiers choisis sur l'ordinateur / le téléphone (FileList) → liste attendue par `importerPhotos`. */
export const fichiersDepuisOrdinateur = (fileList) =>
  Array.from(fileList || []).map((f) => ({ nom: f.name, type: f.type, taille: f.size, blob: f }));
