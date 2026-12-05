// src/Renovation/importFacturesGroupeDonnees.js — lectures et écritures de
// l'IMPORT GROUPÉ DE FACTURES (projet import-factures-groupe, tâche 1).
//
// Mêmes briques que la saisie unitaire de « Rapprochement factures » : même
// bucket privé (factures-privees, dossier « a_attribuer »), même lecture
// (lireFacture : couche texte puis IA), même reconnaissance du fournisseur
// (n° de TVA puis nom). Seule différence : la facture lue attend dans la table
// `factures_a_attribuer`, qu'AUCUN chiffre ne lit (coûts chantier, encours,
// frais généraux, tuiles). Rien n'est écrit dans `factures` ici.
//
// Règles (doublons, état, ligne à insérer, lots) : importFacturesGroupe.mjs.
import { supabase } from "../supabase";
import { reconnaitreFournisseur } from "../constants";
import { deposerFichierFacture, lireFacture } from "./factureScanneeDonnees";
import { tvaFournisseurLue } from "./factureScannee.js";
import {
  TABLE_A_ATTRIBUER, DOSSIER_A_ATTRIBUER, LECTURES_SIMULTANEES, ETAT_ILLISIBLE,
  trierFichiersDeposes, decouperEnLots, separerDoublonsFichier, chercherDoublonNumero,
  ligneAAttribuer, tableAbsente, erreurEmpreinteDejaPresente,
} from "./importFacturesGroupe.js";

const COLONNES = "id, fichiers, nom_fichier, empreinte_sha256, etat_lecture, raison_illisible, fournisseur_id, fournisseur_nom_lu, tva_lue, numero, date_facture, montant_ht, montant_tva, montant_ttc, doublon_facture_id, doublon_a_attribuer_id, saisi_par, created_at";

/**
 * Liste « À attribuer », relue depuis la base (survit au rechargement).
 * @returns {Promise<{ data: object[]|null, error: object|null, absente: boolean }>}
 * absente = la table n'existe pas encore (migration non appliquée).
 */
export async function lireFacturesAAttribuer() {
  try {
    const { data, error } = await supabase.from(TABLE_A_ATTRIBUER).select(COLONNES).order("created_at", { ascending: false });
    if (error) return { data: null, error, absente: tableAbsente(error) };
    return { data: data || [], error: null, absente: false };
  } catch (e) {
    return { data: null, error: { message: e?.message || String(e) }, absente: false };
  }
}

/** Empreinte SHA-256 (hexadécimal minuscule) du contenu du fichier. */
export async function empreinteFichier(file) {
  const tampon = await file.arrayBuffer();
  const h = await crypto.subtle.digest("SHA-256", tampon);
  return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, "0")).join("");
}

/** Aperçu d'un PDF archivé : URL signée de 15 minutes, comme les factures existantes. */
export async function urlApercu(chemin) {
  const { data, error } = await supabase.storage.from("factures-privees").createSignedUrl(chemin, 900);
  if (error || !data?.signedUrl) return { erreur: error?.message || "Aperçu impossible." };
  return { url: data.signedUrl };
}

// Factures (enregistrées ou à attribuer) du même fournisseur, pour le contrôle
// des doublons par n°. Lecture seule.
async function existantsFournisseur(fournisseurId) {
  const [f, a] = await Promise.all([
    supabase.from("factures").select("id, fournisseur_id, numero").eq("fournisseur_id", fournisseurId),
    supabase.from(TABLE_A_ATTRIBUER).select("id, fournisseur_id, numero").eq("fournisseur_id", fournisseurId),
  ]);
  if (f.error) throw new Error("Contrôle des doublons impossible : " + f.error.message);
  if (a.error) throw new Error("Contrôle des doublons impossible : " + a.error.message);
  return { factures: f.data || [], aAttribuer: a.data || [] };
}

// Un fichier : archivage, lecture, reconnaissance du fournisseur, doublon par
// n°, insertion. Ne lève jamais : rend { statut, ligne?, erreur? }.
//   statut : "lue" | "illisible" | "doublon_fichier" | "erreur"
async function importerUnFichier({ file, empreinte }, { fournisseurs, saisiPar, inserees }) {
  const nom = file.name || "sans nom.pdf";
  const archive = await deposerFichierFacture(file, DOSSIER_A_ATTRIBUER);
  if (!archive?.path) return { statut: "erreur", nom, erreur: `Archivage impossible : ${archive?.error || "erreur inconnue"}` };

  let lecture = null, erreurLecture = null, texte = null;
  try {
    const r = await lireFacture([file], fournisseurs);
    lecture = r?.p || null; texte = r?.texte || null;
    if (!lecture) erreurLecture = "Lecture impossible : aucune réponse exploitable.";
  } catch (e) {
    erreurLecture = e?.message || "Lecture impossible.";
  }

  let fournisseur = null, tvaLue = "", nomLu = "";
  if (lecture) {
    tvaLue = tvaFournisseurLue(lecture, texte);
    nomLu = lecture.fournisseur || "";
    fournisseur = reconnaitreFournisseur({ tva: tvaLue, nom: nomLu }, fournisseurs)?.fournisseur || null;
  }

  let ligne;
  try {
    ligne = ligneAAttribuer({ nomFichier: nom, empreinte, chemin: archive.path, lecture, erreurLecture, fournisseur, fournisseurNomLu: nomLu, tvaLue, saisiPar });
    if (ligne.fournisseur_id && ligne.numero) {
      const ex = await existantsFournisseur(ligne.fournisseur_id);
      ex.aAttribuer = [...ex.aAttribuer, ...inserees];
      Object.assign(ligne, chercherDoublonNumero(ligne, ex));
    }
  } catch (e) {
    return { statut: "erreur", nom, erreur: e?.message || "Erreur inconnue" };
  }

  const { data, error } = await supabase.from(TABLE_A_ATTRIBUER).insert(ligne).select(COLONNES).single();
  if (error || !data) {
    if (erreurEmpreinteDejaPresente(error)) return { statut: "doublon_fichier", nom };
    return { statut: "erreur", nom, erreur: "Enregistrement impossible : " + (error?.message || "erreur inconnue") };
  }
  inserees.push({ id: data.id, fournisseur_id: data.fournisseur_id, numero: data.numero });
  return { statut: data.etat_lecture === ETAT_ILLISIBLE ? "illisible" : "lue", nom, ligne: data };
}

/**
 * Import groupé : un PDF = une facture, 3 fichiers à la fois au maximum. Une
 * erreur sur un fichier n'arrête pas les autres.
 * @param {FileList|File[]} fichiersDeposes
 * @param {{ fournisseurs: object[], saisiPar?: string|null, empreintesConnues?: string[],
 *           onAvancement?: (a: { faits: number, total: number }) => void,
 *           onLigne?: (ligne: object) => void }} options
 * @returns {Promise<{ lues: number, illisibles: number, doublonsFichier: string[], erreurs: {nom, erreur}[], refuses: string[] }>}
 */
export async function importerFactures(fichiersDeposes, { fournisseurs = [], saisiPar = null, empreintesConnues = [], onAvancement, onLigne } = {}) {
  const bilan = { lues: 0, illisibles: 0, doublonsFichier: [], erreurs: [], refuses: [] };
  const { pdf, refuses } = trierFichiersDeposes(fichiersDeposes);
  bilan.refuses = refuses.map(f => f.name || "sans nom");

  // Empreintes d'abord (avant tout envoi) : un fichier déjà importé n'est pas renvoyé.
  const avecEmpreinte = [];
  for (const file of pdf) {
    try { avecEmpreinte.push({ file, empreinte: await empreinteFichier(file) }); }
    catch (e) { bilan.erreurs.push({ nom: file.name || "sans nom", erreur: "Empreinte impossible : " + (e?.message || "erreur inconnue") }); }
  }
  const { aEnvoyer, doublons } = separerDoublonsFichier(avecEmpreinte, empreintesConnues);
  bilan.doublonsFichier = doublons.map(d => d.fichier.file.name || "sans nom");

  const total = aEnvoyer.length;
  let faits = 0;
  onAvancement?.({ faits, total });
  const inserees = [];
  for (const lot of decouperEnLots(aEnvoyer, LECTURES_SIMULTANEES)) {
    await Promise.all(lot.map(async (f) => {
      const nom = f.file.name || "sans nom";
      let v;
      try { v = await importerUnFichier(f, { fournisseurs, saisiPar, inserees }); }
      catch (e) { v = { statut: "erreur", nom, erreur: e?.message || "Erreur inconnue" }; }
      if (v.statut === "lue") bilan.lues++;
      else if (v.statut === "illisible") bilan.illisibles++;
      else if (v.statut === "doublon_fichier") bilan.doublonsFichier.push(nom);
      else bilan.erreurs.push({ nom, erreur: v.erreur });
      if (v.ligne) onLigne?.(v.ligne);
      faits++;
      onAvancement?.({ faits, total });
    }));
  }
  return bilan;
}
