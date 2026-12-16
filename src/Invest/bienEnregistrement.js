// src/Invest/bienEnregistrement.js — L'enregistrement d'un bien, à UN seul endroit.
//
// Projet invest-mobile, lot 3 (tâches 5c et 9a). Ce code était enfermé dans la
// fenêtre « Nouveau bien / Modifier le bien » de Biens.jsx ; il en est sorti À
// L'IDENTIQUE pour que trois gestes écrivent exactement la même chose :
//   • « Nouveau bien » et « Modifier le bien » (page Biens) ;
//   • le changement de statut depuis la carte d'un bien (téléphone) ;
//   • « Bien repéré » du bouton « + » (téléphone).
// Aucun autre chemin d'écriture : ces trois gestes appellent enregistrerBien.
//
// Les données et les outils arrivent en paramètre :
//   ctx = { supabase, geocodage }
//   geocodage = { adresseDuBien, coordonneesDepuisAdresse, resoudreCoordonnees }
//   (les fonctions de la carte de Biens.jsx : GEOCODAGE_BIEN).
import { AVIS_PAR_DEFAUT, avisDuBien, offreDepuisAncienStatut, statutOffreDuBien } from "./statutBien.mjs";

/**
 * Valeurs du formulaire telles que chargées (bien existant) ou vides (nouveau).
 * Coût total, rendement brut et cash-flow : jamais dans ce formulaire, c'est le
 * Simulateur qui les écrit (règle : calcul/ecritureChiffresBien.mjs).
 */
export function formulaireDepuisBien(bien = null) {
  return {
    adresse: bien?.adresse||"", ville: bien?.ville||"", code_postal: bien?.code_postal||"",
    latitude: bien?.latitude||"", longitude: bien?.longitude||"",
    commentaire: bien?.commentaire||"", interlocuteur: bien?.interlocuteur||"",
    telephone_interlocuteur: bien?.telephone_interlocuteur||"", agence: bien?.agence||"",
    lien_annonce: bien?.lien_annonce||"", lien_drive: bien?.lien_drive||"", lien_rentabilite: bien?.lien_rentabilite||"",
    // Avis du conseiller : un bien pas encore repris arrive avec la traduction
    // de son ancien statut ; un nouveau bien est « À qualifier ».
    statut: bien ? avisDuBien(bien.statut) : AVIS_PAR_DEFAUT, prix_vente: bien?.prix_vente||0,
    date_relance: bien?.date_relance||"", statut_relance: bien?.statut_relance||"",
    date_visite: bien?.date_visite||"",
    reference_interne: bien?.reference_interne||"", conseiller_profero: bien?.conseiller_profero||"", source_bien: bien?.source_bien||"",
  };
}

// Bien pas encore repris dont l'ancien statut portait une étape d'offre : rend
// la visite relue en base, complétée de cette étape, quand la carte « Offre
// d'achat » est vide. Rend {} quand il n'y a rien à garder.
async function etapeOffreAGarder(supabase, bien) {
  const offreAncienne = offreDepuisAncienStatut(bien.statut);
  if (!offreAncienne) return {};
  const { data: frais, error: errLecture } = await supabase.from("invest_biens").select("visite_data").eq("id", bien.id).single();
  if (errLecture) return { erreur: errLecture.message || "erreur inconnue" };
  const vd = frais?.visite_data && typeof frais.visite_data === "object" ? frais.visite_data : {};
  if (statutOffreDuBien({ visite_data: vd })) return {};
  return { visite_data: { ...vd, offre_achat: { ...(vd.offre_achat || {}), statut: offreAncienne } } };
}

/**
 * Statut changé depuis la carte d'un bien (téléphone) : n'écrit QUE le statut
 * (et, comme le formulaire, l'étape d'offre d'un ancien statut à garder).
 * L'adresse, le prix, les notes et la position ne sont ni relus ni réécrits :
 * la carte peut dater de quelques minutes, elle n'écrase pas une modification
 * faite entre-temps par un collègue.
 * → mêmes retours que enregistrerBien.
 */
export async function changerStatutBien({ supabase }, { bien, statut }) {
  const payload = { statut: avisDuBien(statut) };
  const garde = await etapeOffreAGarder(supabase, bien);
  if (garde.erreur) return { erreur: garde.erreur, etape: "lecture" };
  if (garde.visite_data) payload.visite_data = garde.visite_data;
  const { error } = await supabase.from("invest_biens").update(payload).eq("id", bien.id);
  if (error) { console.error("Erreur statut du bien:", error); return { erreur: error.message || "erreur inconnue", etape: "ecriture" }; }
  return { erreur: null, payload };
}

/**
 * Crée le bien (bien = null) ou le modifie (bien = la fiche chargée).
 * → { erreur: null, payload }            : enregistré ;
 * → { erreur, etape: "lecture" }         : la fiche n'a pas pu être relue, RIEN n'a été modifié ;
 * → { erreur, etape: "ecriture" }        : l'écriture a été refusée.
 */
export async function enregistrerBien({ supabase, geocodage }, { bien = null, form }) {
  const isEdit = !!bien;
  const fullAddress = [form.adresse, form.code_postal, form.ville].filter(Boolean).join(", ").trim();
  const previousAddress = geocodage.adresseDuBien(bien || {});
  const geocoded = fullAddress ? await geocodage.coordonneesDepuisAdresse(fullAddress) : null;
  const coords = geocodage.resoudreCoordonnees(geocoded, bien, fullAddress, previousAddress);

  const payload = {
    adresse:                 form.adresse?.trim() || null,
    ville:                   form.ville?.trim() || null,
    code_postal:             form.code_postal?.trim() || null,
    latitude:                coords.lat,
    longitude:               coords.lng,
    commentaire:             form.commentaire?.trim() || null,
    interlocuteur:           form.interlocuteur?.trim() || null,
    telephone_interlocuteur: form.telephone_interlocuteur?.trim() || null,
    agence:                  form.agence?.trim() || null,
    lien_annonce:            form.lien_annonce?.trim() || null,
    lien_drive:              form.lien_drive?.trim() || null,
    lien_rentabilite:        form.lien_rentabilite?.trim() || null,
    statut_relance:          form.statut_relance?.trim() || null,
    statut:                  avisDuBien(form.statut),
    prix_vente:              parseFloat(form.prix_vente) || 0,
    // Travaux estimés et offre cible : retirés du formulaire (décision du
    // 15/12/2026). Ils sont écrits par le Simulateur et la carte « Offre
    // d'achat » ; les renvoyer ici écraserait leurs chiffres.
    // Coût total, rendement brut, cash-flow : volontairement absents. Le
    // formulaire n'a aucun champ pour les saisir ; les renvoyer écrasait les
    // chiffres du Simulateur (règle doitEcrireCoutTotal, source "formulaire",
    // sans saisie manuelle → jamais).
    date_relance:            form.date_relance || null,
    date_visite:             form.date_visite || null,
    reference_interne:       form.reference_interne?.trim() || null,
    conseiller_profero:      form.conseiller_profero?.trim() || null,
    source_bien:             form.source_bien || null,
  };
  // Bien pas encore repris dont l'ancien statut portait une étape d'offre
  // (ex. « En cours d'acquisition ») : l'avis le remplace, donc l'étape est
  // gardée dans la carte « Offre d'achat » si celle-ci est vide. visite_data
  // est relu en base juste avant (jamais écrasé par un objet partiel).
  if (isEdit) {
    const garde = await etapeOffreAGarder(supabase, bien);
    if (garde.erreur) return { erreur: garde.erreur, etape: "lecture" };
    if (garde.visite_data) payload.visite_data = garde.visite_data;
  }
  const write = async (p) => isEdit
    ? await supabase.from("invest_biens").update(p).eq("id", bien.id)
    : await supabase.from("invest_biens").insert(p);
  let ecrit = payload;
  let { error } = await write(payload);
  if (error && (error.code === "42703" || error.code === "PGRST204" || String(error.message||"").includes("latitude") || String(error.message||"").includes("longitude"))) {
    const { latitude, longitude, ...fallbackPayload } = payload;
    const retry = await write(fallbackPayload);
    error = retry.error;
    ecrit = fallbackPayload;
    if (!error) console.warn("Colonnes latitude/longitude absentes. Lancez la migration SQL pour activer la carte.");
  }
  if (error) { console.error("Erreur bien:", error); return { erreur: error.message || "erreur inconnue", etape: "ecriture" }; }
  return { erreur: null, payload: ecrit };
}
