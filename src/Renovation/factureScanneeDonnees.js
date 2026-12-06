// src/Renovation/factureScanneeDonnees.js — lecture et enregistrement d'une
// FACTURE DE CHANTIER scannée, communs à « Rapprochement factures » (ordinateur)
// et « Scanner un document » (téléphone, administrateurs). Projet « Scanner un
// document », tâche 2 : un seul circuit (même bucket privé, même lecture, même
// refus de doublon, même ligne `factures` « à rapprocher »).
//
// Aucun calcul ici : contrôle et ligne à insérer vivent dans factureScannee.mjs.
// Les écritures ne touchent que le bucket factures-privees et la table
// `factures` ; les liens BL (facture_bl) et les frais (facture_frais) restent
// faits par Rapprochement factures.
import { supabase } from "../supabase";
import { pdfFileToImages, pdfFileToTextItems } from "../pdfToImages";
import { lireFacturePdf, comparerLectures } from "./lecturePdfTexte.js";
import { reconnaitreFournisseur } from "../constants";
import { TOLERANCE_ECART, MESSAGE_FACTURE_EXISTANTE, ligneFactureARapprocher } from "./factureScannee.js";
import { refusEnregistrementAvoir } from "./detectionAvoir.js";
import { refusEnregistrementDevise, detecterDevise } from "./detectionDevise.js";

const EDGE_ANALYSE_FACTURE =
  "https://yooksnzhlffqgpzkcjhl.supabase.co/functions/v1/analyse-facture";

// Dépose une page de facture dans le bucket privé factures-privees (dossier
// `pathPrefix`, « factures » pour une facture de chantier). Rend { path } ou
// { error } (message réel renvoyé par Supabase).
export async function deposerFichierFacture(file, pathPrefix = "factures") {
  try {
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const safe = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const path = `${pathPrefix}/${safe}`;
    const { error } = await supabase.storage.from("factures-privees").upload(path, file, { upsert: false });
    if (error) return { error: error.message || "Erreur upload" };
    return { path };
  } catch (e) {
    return { error: e.message || "Erreur réseau" };
  }
}

function fileToBase64(file) {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(String(reader.result).split(",")[1]);
    reader.onerror = rej;
    reader.readAsDataURL(file);
  });
}

// `images` = [{ base64, mediaType }] (facture pouvant tenir sur plusieurs pages).
// `blCible` : si fourni, l'analyse ne renvoie que le détail de ce BL
// (lignes, date, n° de commande, référence client).
// `fournisseurId` : fournisseur déjà connu avant la lecture → la fonction relit
// ses consignes de lecture (fournisseurs.consignes_lecture) et les ajoute à la
// consigne de l'IA. Seul l'identifiant part, jamais le texte des consignes.
async function analyseFacture(images, blCible, fournisseurId) {
  const { data: { session } } = await supabase.auth.getSession();
  const response = await fetch(EDGE_ANALYSE_FACTURE, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${session?.access_token}`,
      "apikey": import.meta.env.VITE_SUPABASE_KEY,
    },
    body: JSON.stringify({
      images,
      ...(blCible ? { bl_cible: blCible } : {}),
      ...(fournisseurId ? { fournisseur_id: fournisseurId } : {}),
    }),
  });
  let data = {};
  try { data = (await response.json()) || {}; } catch { data = {}; }
  // `cause` porte le code du refus (DOCUMENT_REFUSE → nouvel essai en images).
  if (!response.ok) throw new Error(data.error?.message || `Le document n'a pas pu être lu par l'IA : erreur ${response.status}.`, { cause: data.error?.code || null });
  const anthropic = data.content ? data : (data.data || data);
  if (!anthropic.content && anthropic.error) {
    throw new Error(`Le document n'a pas pu être lu par l'IA : ${anthropic.error.message || anthropic.error.type || "erreur inconnue"}`);
  }
  if (anthropic.stop_reason === "max_tokens") {
    throw new Error("Le document n'a pas pu être lu par l'IA : réponse tronquée (document trop long). Essaie avec moins de pages.");
  }
  const textContent = anthropic.content?.find(c => c.type === "text")?.text || "";
  let clean = textContent.replace(/```json|```/g, "").trim();
  if (clean[0] !== "{") {
    const match = clean.match(/\{[\s\S]*\}/);
    if (match) clean = match[0];
  }
  if (!clean) throw new Error("Le document n'a pas pu être lu par l'IA : aucune réponse exploitable.");
  try {
    return JSON.parse(clean);
  } catch {
    throw new Error("Le document n'a pas pu être lu par l'IA : réponse illisible.");
  }
}

// Envoie la facture telle quelle (meilleure lecture des petits caractères) ;
// si l'IA refuse un PDF (cas des PDF « exotiques », ex. générés par
// Ghostscript), réessaie une fois avec chaque PDF converti en images de pages,
// comme la saisie commande. `fichiers` = [File | Blob].
// `options.fournisseurId` : fournisseur connu AVANT la lecture (choisi à la
// main, ou BL ciblé d'une facture dont le fournisseur est retenu ; tâche 13 :
// celui reconnu par la TVA lue dans la couche texte du PDF).
export async function analyserFactureAvecRepli(fichiers, blCible, { fournisseurId = "" } = {}) {
  const bruts = await Promise.all(fichiers.map(async f => ({
    base64: await fileToBase64(f), mediaType: f.type === "application/pdf" || /\.pdf$/i.test(f.name || "") ? "application/pdf" : (f.type || "image/jpeg"),
  })));
  try {
    return await analyseFacture(bruts, blCible, fournisseurId);
  } catch (e) {
    if (e?.cause !== "DOCUMENT_REFUSE" || !bruts.some(b => b.mediaType === "application/pdf")) throw e;
    const parPage = await Promise.all(fichiers.map(async (f, i) => {
      if (bruts[i].mediaType !== "application/pdf") return [bruts[i]];
      try { return await pdfFileToImages(f); } catch { return [bruts[i]]; }
    }));
    return analyseFacture(parPage.flat(), blCible, fournisseurId);
  }
}

// Lecture de la couche texte (cahier §4 P2, tâche 13). Uniquement si TOUS les
// fichiers sont des PDF (une page en photo manquerait au texte). Renvoie la
// lecture de lireFacturePdf ({ tva, cle, resultat, raison, active }), ou null
// si rien n'a pu être lu. `fournisseurs` sert à reprendre la tolérance du
// fournisseur reconnu par sa TVA pour le contrôle Σ BL + frais = total HT.
async function lireCoucheTexte(fichiers, fournisseurs) {
  const estPdf = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name || "");
  if (!fichiers.length || !fichiers.some(estPdf)) return null;
  try {
    const pages = (await Promise.all(fichiers.filter(estPdf).map(f => pdfFileToTextItems(f)))).flat();
    let lecture = lireFacturePdf(pages);
    const reco = lecture.tva ? reconnaitreFournisseur({ tva: lecture.tva }, fournisseurs) : null;
    const fournisseur = reco?.par === "tva" ? reco.fournisseur : null;
    const tolerance = Number(fournisseur?.tolerance_ht ?? TOLERANCE_ECART);
    if (fournisseur && tolerance !== TOLERANCE_ECART) lecture = lireFacturePdf(pages, { tolerance });
    if (!fichiers.every(estPdf)) lecture = { ...lecture, resultat: null, raison: "facture en partie en photo" };
    return { ...lecture, fournisseur };
  } catch {
    return null;
  }
}

// Lecture d'une facture scannée : couche texte d'abord, IA en repli.
// - lecture sans IA réussie et activée pour ce fournisseur → aucun appel IA ;
// - sinon l'IA lit la facture, avec les consignes du fournisseur reconnu par
//   la TVA du texte (tâche 12) ; en mode observation, l'écart entre les deux
//   lectures est journalisé (console + extraction.lecture_texte).
// Renvoie { p, texte } : p a la forme de la lecture IA.
export async function lireFacture(fichiers, fournisseurs) {
  const texte = await lireCoucheTexte(fichiers, fournisseurs);
  const trace = texte ? { lecteur: texte.cle, tva: texte.tva, raison: texte.raison || null } : null;
  if (texte?.resultat && texte.active) {
    return { p: { ...texte.resultat, lecture_texte: { ...trace, statut: "sans_ia" } }, texte };
  }
  const ia = await analyserFactureAvecRepli(fichiers, "", { fournisseurId: texte?.fournisseur?.id || "" });
  if (texte?.resultat) {
    const ecarts = comparerLectures(texte.resultat, ia);
    console.info(`[lecture sans IA, observation ${texte.cle}] ${ecarts.length ? ecarts.join(" ; ") : "identique à l'IA"}`);
    return { p: { ...ia, lecture_texte: { ...trace, statut: "observation", ecarts } }, texte };
  }
  return { p: trace ? { ...ia, lecture_texte: { ...trace, statut: "ia" } } : ia, texte };
}

/**
 * Enregistre une facture de chantier « à rapprocher » (table `factures`).
 * Refuse un doublon (même fournisseur, même n°) : rien n'est créé.
 * `p` : voir ligneFactureARapprocher (factureScannee.mjs).
 * @returns {Promise<{ id: string } | { erreur: string, doublon?: true }>}
 */
export async function enregistrerFactureARapprocher(p) {
  // Un avoir n'est JAMAIS enregistré comme facture (coût ajouté au lieu d'être
  // retiré) : même règle que l'import groupé (detectionAvoir.mjs).
  const refusAvoir = refusEnregistrementAvoir({ valeurs: { ...(p?.valeurs || {}), montant_ttc: p?.extraction?.montant_ttc }, extraction: p?.extraction, nomsFichiers: p?.nomsFichiers, pasUnAvoir: !!p?.pasUnAvoir });
  if (refusAvoir) return { erreur: refusAvoir, avoir: true };
  // Facture en devise étrangère (detectionDevise.mjs) : enregistrée seulement
  // si « J'ai saisi les montants en euros » est coché (jamais de conversion).
  const refusDevise = refusEnregistrementDevise({ extraction: p?.extraction, nomsFichiers: p?.nomsFichiers, montantsEnEuros: !!p?.montantsEnEuros });
  if (refusDevise) return { erreur: refusDevise, devise: true };
  let ligne;
  try { ligne = ligneFactureARapprocher(p); } catch (e) { return { erreur: e.message }; }
  // Devise étrangère : TVA et TTC viennent de la lecture (en dollars…) et ne se
  // saisissent pas sur cet écran → laissés vides plutôt qu'enregistrés comme
  // des euros (aucune conversion). Le HT saisi en euros fait foi.
  if (detecterDevise({ extraction: p?.extraction, nomsFichiers: p?.nomsFichiers }).etrangere) {
    ligne = { ...ligne, montant_tva: null, montant_ttc: null };
  }
  const { data: doublon, error: eD } = await supabase.from("factures").select("id")
    .eq("fournisseur_id", ligne.fournisseur_id).ilike("numero", String(p.valeurs.numero).trim()).limit(1);
  if (eD) return { erreur: "Contrôle des doublons impossible : " + eD.message };
  if (doublon?.length) return { erreur: MESSAGE_FACTURE_EXISTANTE, doublon: true };
  const { data: f, error } = await supabase.from("factures").insert(ligne).select("id").single();
  if (error || !f) return { erreur: "Erreur facture : " + (error?.message || "inconnue") };
  return { id: f.id };
}
