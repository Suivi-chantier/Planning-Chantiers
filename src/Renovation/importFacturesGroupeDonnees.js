// src/Renovation/importFacturesGroupeDonnees.js — lectures et écritures de
// l'IMPORT GROUPÉ DE FACTURES (projet import-factures-groupe, tâches 1 à 3).
//
// Mêmes briques que la saisie unitaire de « Rapprochement factures » : même
// bucket privé (factures-privees, dossier « a_attribuer »), même lecture
// (lireFacture : couche texte puis IA), même reconnaissance du fournisseur
// (n° de TVA puis nom). Seule différence : la facture lue attend dans la table
// `factures_a_attribuer`, qu'AUCUN chiffre ne lit (coûts chantier, encours,
// frais généraux, tuiles). Rien n'est écrit dans `factures` ici : à
// l'attribution (tâche 2), la facture est enregistrée par les fonctions
// existantes (enregistrerFactureARapprocher, enregistrerFactureFraisGeneraux),
// puis la ligne est seulement MARQUÉE attribuée (son empreinte reste).
//
// Règles (doublons, état, ligne à insérer, lots) : importFacturesGroupe.mjs.
import { supabase } from "../supabase";
import { reconnaitreFournisseur } from "../constants";
import { deposerFichierFacture, lireFacture } from "./factureScanneeDonnees";
import { tvaFournisseurLue } from "./factureScannee.js";
import {
  TABLE_A_ATTRIBUER, DOSSIER_A_ATTRIBUER, LECTURES_SIMULTANEES, ETAT_ILLISIBLE,
  trierFichiersDeposes, decouperEnLots, separerDoublonsFichier, chercherDoublonNumero,
  ligneAAttribuer, tableAbsente, erreurEmpreinteDejaPresente, colonneAttributionAbsente,
  detecterAvoir, texteBlocageAvoir, completerAvecLecture,
  RESULTAT_ENREGISTREE, RESULTAT_ENREGISTREE_NON_RETIREE, RESULTAT_REFUSEE,
  COLONNES_SOUS_TRAITANT, colonneSousTraitantAbsente, majLectureDepot, mimeFichierArchive, ETAT_EN_ATTENTE,
} from "./importFacturesGroupe.js";
import { enregistrerFactureFraisGeneraux } from "./facturesFraisGenerauxDonnees";

const COLONNES = "id, fichiers, nom_fichier, empreinte_sha256, etat_lecture, raison_illisible, fournisseur_id, fournisseur_nom_lu, tva_lue, numero, date_facture, montant_ht, montant_tva, montant_ttc, doublon_facture_id, doublon_a_attribuer_id, saisi_par, created_at, incertitudes:extraction->incertitudes";
// `incertitudes` (remarques de la lecture) : seul endroit où la lecture signale
// un AVOIR (montants recopiés en positif) → detecterAvoir dans la liste.
// Colonnes de la tâche 2 (migration 20261205150000) : absentes tant que la
// migration n'est pas appliquée → liste lue sans elles, attribution indisponible.
const COLONNES_ATTRIBUTION = "attribuee_facture_id, attribuee_le";

/**
 * Liste « À attribuer », relue depuis la base (survit au rechargement).
 * Rend TOUTES les lignes, attribuées comprises (leurs empreintes empêchent un
 * réimport) ; l'écran n'affiche que les lignes non attribuées.
 * @returns {Promise<{ data: object[]|null, error: object|null, absente: boolean, attributionDisponible: boolean }>}
 * absente = la table n'existe pas encore (migration non appliquée) ;
 * attributionDisponible = les colonnes d'attribution existent (tâche 2).
 */
export async function lireFacturesAAttribuer() {
  try {
    const lire = (colonnes) => supabase.from(TABLE_A_ATTRIBUER).select(colonnes).order("created_at", { ascending: false });
    let attributionDisponible = true;
    // Colonnes des factures déposées par un sous-traitant (chantiers sous-traités,
    // tâche 13) : absentes tant que la migration 20261212092942 n'est pas
    // appliquée → liste lue sans elles, exactement comme avant.
    let avecSousTraitant = true;
    const colonnes = () => [COLONNES, attributionDisponible ? COLONNES_ATTRIBUTION : null, avecSousTraitant ? COLONNES_SOUS_TRAITANT : null].filter(Boolean).join(", ");
    let { data, error } = await lire(colonnes());
    if (error && colonneSousTraitantAbsente(error)) {
      avecSousTraitant = false;
      ({ data, error } = await lire(colonnes()));
    }
    if (error && colonneAttributionAbsente(error)) {
      attributionDisponible = false;
      ({ data, error } = await lire(colonnes()));
    }
    if (error) return { data: null, error, absente: tableAbsente(error), attributionDisponible: false };
    return { data: data || [], error: null, absente: false, attributionDisponible };
  } catch (e) {
    return { data: null, error: { message: e?.message || String(e) }, absente: false, attributionDisponible: false };
  }
}

/**
 * Prépare l'attribution d'une ligne, SANS seconde lecture : lecture stockée
 * (`extraction`) et PDF archivés retéléchargés depuis le bucket privé (pour
 * les actions qui relisent la facture : « Saisir ce BL depuis la facture »,
 * « relire avec ses consignes »). Les chemins archivés sont réutilisés tels
 * quels comme fichiers de la facture : rien n'est redéposé.
 * @returns {Promise<{ extraction: object|null, fichiers: File[] } | { erreur: string }>}
 */
export async function preparerAttribution(ligne) {
  const chemins = Array.isArray(ligne?.fichiers) ? ligne.fichiers.filter(Boolean) : [];
  if (!chemins.length) return { erreur: "Aucun PDF archivé pour cette facture." };
  try {
    const { data: ext, error: eExt } = await supabase.from(TABLE_A_ATTRIBUER).select("extraction").eq("id", ligne.id).maybeSingle();
    if (eExt) return { erreur: "Lecture enregistrée illisible : " + eExt.message };
    if (!ext) return { erreur: "Cette facture n'est plus dans la liste (déjà attribuée ou supprimée) : rechargez la liste." };
    const fichiers = [];
    for (const [i, chemin] of chemins.entries()) {
      const { data: blob, error } = await supabase.storage.from("factures-privees").download(chemin);
      if (error || !blob) return { erreur: "Le PDF archivé n'a pas pu être téléchargé : " + (error?.message || "erreur inconnue") + ". Réessayez." };
      const nom = chemins.length > 1 ? `${i + 1}_${ligne.nom_fichier || "facture.pdf"}` : (ligne.nom_fichier || "facture.pdf");
      // Type d'après l'extension : une facture déposée par un sous-traitant peut être une photo.
      fichiers.push(new File([blob], nom, { type: mimeFichierArchive(chemin) }));
    }
    return { extraction: ext.extraction ?? null, fichiers };
  } catch (e) {
    return { erreur: "Préparation impossible : " + (e?.message || "erreur inconnue") };
  }
}

/**
 * Marque une ligne attribuée, APRÈS l'enregistrement réussi de la facture par
 * le circuit existant. La ligne reste en base (empreinte gardée).
 * @returns {Promise<{} | { erreur: string }>}
 */
export async function marquerFactureAttribuee(id, factureId) {
  try {
    const { data, error } = await supabase.from(TABLE_A_ATTRIBUER)
      .update({ attribuee_facture_id: factureId, attribuee_le: new Date().toISOString() })
      .eq("id", id).is("attribuee_le", null).select("id");
    if (error) return { erreur: colonneAttributionAbsente(error) ? "la base n'est pas encore à jour (marquage « attribuée » absent)" : error.message };
    if (!data?.length) return { erreur: "ligne introuvable ou déjà attribuée" };
    return {};
  } catch (e) {
    return { erreur: e?.message || "erreur réseau" };
  }
}

/**
 * Retire une ligne de la liste (doublon, fichier déposé par erreur). Le PDF
 * archivé reste dans le bucket. Une ligne déjà attribuée n'est jamais retirée
 * ici (elle n'est pas affichée).
 * @returns {Promise<{} | { erreur: string }>}
 */
export async function supprimerFactureAAttribuer(id) {
  try {
    const { data, error } = await supabase.from(TABLE_A_ATTRIBUER).delete().eq("id", id).select("id");
    if (error) return { erreur: error.message };
    if (!data?.length) return { erreur: "ligne introuvable (déjà retirée ?)" };
    return {};
  } catch (e) {
    return { erreur: e?.message || "erreur réseau" };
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

// ── Tâche 3 : attribution rapide ────────────────────────────────────────────

/**
 * Factures déjà enregistrées des fournisseurs reconnus de la liste, pour la
 * proposition d'attribution (nature, catégorie de la dernière). Lecture seule.
 * @param {string[]} fournisseurIds
 * @returns {Promise<{ data: object[]|null, erreur: string|null }>}
 */
export async function lireFacturesDesFournisseurs(fournisseurIds = []) {
  const ids = [...new Set((fournisseurIds || []).filter(Boolean))];
  if (!ids.length) return { data: [], erreur: null };
  try {
    const { data, error } = await supabase.from("factures")
      .select("id, fournisseur_id, nature, categorie_fg, type_document, numero, date_facture, created_at")
      .in("fournisseur_id", ids).limit(5000);
    if (error) return { data: null, erreur: error.message || "erreur inconnue" };
    return { data: data || [], erreur: null };
  } catch (e) {
    return { data: null, erreur: e?.message || "erreur réseau" };
  }
}

/**
 * Attribution groupée en FRAIS GÉNÉRAUX, une facture après l'autre (le refus
 * de doublon de l'une voit les précédentes). Pour chacune : lecture complète
 * stockée relue (un avoir repéré seulement là reste refusé), enregistrement
 * par la fonction EXISTANTE (enregistrerFactureFraisGeneraux : mêmes
 * contrôles, même refus de doublon), puis marquage « attribuée » comme en
 * attribution unitaire. Une erreur n'arrête pas les autres. Ne lève jamais.
 * @param {{ ligne: object, facture: object }[]} items  issus de construireAttributionGroupeeFg
 * @returns {Promise<{ ligne: object, statut: string, erreur: string|null, factureId?: string }[]>}
 */
export async function attribuerGroupeFraisGeneraux(items = [], { saisiPar = null, onAvancement } = {}) {
  const resultats = [];
  let faits = 0;
  onAvancement?.({ faits, total: items.length });
  for (const { ligne, facture } of items) {
    let r;
    try {
      const { data: ext, error: eExt } = await supabase.from(TABLE_A_ATTRIBUER).select("extraction").eq("id", ligne.id).maybeSingle();
      if (eExt) r = { ligne, statut: RESULTAT_REFUSEE, erreur: "lecture enregistrée illisible (" + eExt.message + ")" };
      else if (!ext) r = { ligne, statut: RESULTAT_REFUSEE, erreur: "n'est plus dans la liste (déjà attribuée ou supprimée)" };
      else {
        const av = detecterAvoir(ligne, ext.extraction);
        if (av.avoir) r = { ligne, statut: RESULTAT_REFUSEE, erreur: texteBlocageAvoir(av) };
        else {
          const enr = await enregistrerFactureFraisGeneraux(completerAvecLecture(facture, ext.extraction), { saisiPar, valider: false, nomsFichiers: [ligne.nom_fichier].filter(Boolean) });
          if (enr.erreur) r = { ligne, statut: RESULTAT_REFUSEE, erreur: enr.erreur };
          else {
            const m = await marquerFactureAttribuee(ligne.id, enr.id);
            r = m.erreur
              ? { ligne, statut: RESULTAT_ENREGISTREE_NON_RETIREE, erreur: m.erreur, factureId: enr.id }
              : { ligne, statut: RESULTAT_ENREGISTREE, erreur: null, factureId: enr.id };
          }
        }
      }
    } catch (e) {
      r = { ligne, statut: RESULTAT_REFUSEE, erreur: e?.message || "erreur inconnue" };
    }
    resultats.push(r);
    faits++;
    onAvancement?.({ faits, total: items.length });
  }
  return resultats;
}

// ── Factures déposées par un sous-traitant (chantiers sous-traités, tâche 13) ──

/**
 * « Lire la facture » : lit une facture déposée par un sous-traitant (même
 * lecture que l'import groupé : couche texte puis IA), contrôle les doublons
 * par n°, puis met la ligne à jour (lue ou illisible avec sa raison). Le
 * fournisseur reste le sous-traitant qui l'a déposée. Ne lève jamais.
 * @returns {Promise<{ ligne: object } | { erreur: string }>}
 */
export async function lireDepotSousTraitant(ligne, fournisseurs = []) {
  const chemin = Array.isArray(ligne?.fichiers) ? ligne.fichiers[0] : null;
  if (!chemin) return { erreur: "Aucun fichier archivé pour cette facture." };
  try {
    const { data: blob, error } = await supabase.storage.from("factures-privees").download(chemin);
    if (error || !blob) return { erreur: "Le fichier déposé n'a pas pu être téléchargé : " + (error?.message || "erreur inconnue") + ". Réessayez." };
    const file = new File([blob], ligne.nom_fichier || "facture", { type: mimeFichierArchive(chemin) });
    let lecture = null, erreurLecture = null, texte = null;
    try {
      const r = await lireFacture([file], fournisseurs);
      lecture = r?.p || null; texte = r?.texte || null;
      if (!lecture) erreurLecture = "Lecture impossible : aucune réponse exploitable.";
    } catch (e) {
      erreurLecture = e?.message || "Lecture impossible.";
    }
    const tvaLue = lecture ? tvaFournisseurLue(lecture, texte) : "";
    let maj = majLectureDepot({ ligne, lecture, erreurLecture, tvaLue, fournisseurNomLu: lecture?.fournisseur || "" });
    if (maj.numero && ligne.fournisseur_id) {
      const ex = await existantsFournisseur(ligne.fournisseur_id);
      ex.aAttribuer = ex.aAttribuer.filter((a) => a.id !== ligne.id);
      maj = { ...maj, ...chercherDoublonNumero({ ...ligne, ...maj }, ex) };
    }
    const { data, error: eMaj } = await supabase.from(TABLE_A_ATTRIBUER).update(maj)
      .eq("id", ligne.id).eq("etat_lecture", ETAT_EN_ATTENTE).select("id");
    if (eMaj) return { erreur: "Lecture faite mais non enregistrée : " + eMaj.message };
    if (!data?.length) return { erreur: "Cette facture a déjà été lue ou retirée : rechargez la liste." };
    return { ligne: { ...ligne, ...maj } };
  } catch (e) {
    return { erreur: "Lecture impossible : " + (e?.message || "erreur inconnue") };
  }
}
