// src/Invest/opportunites/registre.mjs — registre des supports générés et des
// diffusions réelles (tâche 13). « Ne pas confondre génération et diffusion » :
// générer un support (PDF, image, texte) n'est pas le diffuser.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre. Façade front : `registre.js`.
//
// Fichiers (tâche 13b) : un support DIFFUSABLE est conservé en fichier dans le
// bucket `invest-opportunites` (voir fichiersSupports.mjs) ; `chemin` porte alors
// son emplacement. Un brouillon n'a jamais de fichier : `chemin` reste null. Le
// registre étant en ajout seul, la ligne est insérée APRÈS le dépôt du fichier,
// avec son chemin (l'identifiant est donc choisi avant l'insertion).

export const TYPES_SUPPORT = Object.freeze(["fiche", "image", "memorandum", "texte"]);
export const LIBELLES_TYPES = Object.freeze({ fiche: "Fiche", image: "Image de diffusion", memorandum: "Mémorandum", texte: "Texte de publication" });
// Canaux de diffusion : même liste que la contrainte en base
// invest_opportunite_diffusions_canal_check. Facebook et Instagram ajoutés à la
// tâche 6 du projet « réseaux sociaux » (migration 20261210230000) ; pas de
// TikTok (hors périmètre). Les identifiants « linkedin », « facebook »,
// « instagram » et « whatsapp » sont ceux des textes par réseau (textesReseaux.mjs).
export const CANAUX = Object.freeze(["whatsapp", "linkedin", "facebook", "instagram", "email", "groupe", "salon", "autre"]);
export const LIBELLES_CANAUX = Object.freeze({ whatsapp: "WhatsApp", linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram", email: "E-mail", groupe: "Groupe / communauté", salon: "Salon", autre: "Autre" });
export const MESSAGE_AUCUN_SUPPORT_DIFFUSABLE = "Aucun support diffusable n'a été généré pour la version en cours : générez-en un depuis « Préparer les supports » (version validée, sans écart).";
export const STATUTS_DIFFUSION_POSSIBLE = Object.freeze(["validee", "en_commercialisation"]);

const plein = (s) => typeof s === "string" && s.trim() !== "";

/** Ligne à enregistrer pour un support généré. Un brouillon est toujours diffusable = false. */
export function ligneSupport({ opportunite, version, type, variante, diffusable, auteurId, id = null, chemin = null }) {
  if (!opportunite?.id || !version?.id) return { ok: false, raison: "Opportunité ou version manquante." };
  if (!TYPES_SUPPORT.includes(type)) return { ok: false, raison: "Type de support inconnu." };
  if (!plein(variante)) return { ok: false, raison: "Variante manquante." };
  return {
    ok: true,
    ligne: {
      ...(id ? { id } : {}), opportunite_id: opportunite.id, version_id: version.id, type, variante: variante.trim(), diffusable: diffusable === true,
      chemin: diffusable === true && plein(chemin) ? chemin : null, // jamais de fichier pour un brouillon
      genere_par: auteurId || null,
    },
  };
}

/** Formats d'image et leur variante au registre (portrait : « A », inchangé). Même table que FORMATS_IMAGE (imageDiffusion.mjs). */
export const VARIANTES_IMAGE = Object.freeze({ portrait: "A", story: "A-story", carre: "A-carre", paysage: "A-paysage" });

/**
 * Plan de répartition des lots (réseaux sociaux, tâche P1) : une image (type « image », aucune
 * nouvelle valeur de type en base), reconnue au registre par sa variante.
 */
export const VARIANTES_PLAN_LOTS = Object.freeze({ portrait: "plan-lots", carre: "plan-lots-carre" });

/**
 * Carrousel (réseaux sociaux, tâche 4) : chaque visuel est une image (type « image »), le PDF
 * « document LinkedIn » un PDF (type « fiche », seul type PDF à variante libre) ; aucune nouvelle
 * valeur de type en base. Variante = position du visuel dans le carrousel (1 à 6), préfixe
 * selon le format : `carrousel-1`… (portrait), `carrousel-carre-1`… (carré) ; PDF :
 * `carrousel-pdf`, `carrousel-carre-pdf`.
 */
export const PREFIXES_CARROUSEL = Object.freeze({ portrait: "carrousel", carre: "carrousel-carre" });
export const CARROUSEL_MAX_VISUELS = 6;
/** Variante d'un visuel (rang 1 à 6) ou du PDF (`rang` = "pdf") ; null si le rang est hors limites. */
export function varianteCarrousel(format, rang) {
  const prefixe = PREFIXES_CARROUSEL[format] || PREFIXES_CARROUSEL.portrait;
  if (rang === "pdf") return `${prefixe}-pdf`;
  return Number.isInteger(rang) && rang >= 1 && rang <= CARROUSEL_MAX_VISUELS ? `${prefixe}-${rang}` : null;
}

/** Variante enregistrée selon le format de l'éditeur (fiche : variante des réglages ; texte : version choisie ; image : format choisi ; plan des lots : `planLots` ; carrousel : `carrousel` = rang ou "pdf"). */
export function varianteDe(type, { varianteFiche, formatTexte, formatImage, planLots = false, carrousel = null } = {}) {
  if (carrousel !== null && carrousel !== undefined && (type === "image" || (type === "fiche" && carrousel === "pdf"))) return varianteCarrousel(formatImage, carrousel);
  if (type === "fiche") return varianteFiche === "C" ? "C" : "A";
  if (type === "memorandum") return "C";
  if (type === "image" && planLots) return VARIANTES_PLAN_LOTS[formatImage] || VARIANTES_PLAN_LOTS.portrait;
  if (type === "image") return VARIANTES_IMAGE[formatImage] || "A";
  return plein(formatTexte) ? formatTexte : "whatsapp";
}

/** Supports diffusables de la version courante (les seuls proposés à la diffusion). */
export const supportsDiffusables = (supports, versionCouranteId) =>
  (supports || []).filter((s) => s.diffusable === true && versionCouranteId && s.version_id === versionCouranteId);

/** Peut-on déclarer une diffusion ? Une impossibilité reste visible avec sa raison. */
export function peutDiffuser({ opportunite, supports, aujourdhui, version }) {
  const raisons = [];
  if (!opportunite || !STATUTS_DIFFUSION_POSSIBLE.includes(opportunite.statut)) raisons.push("Seule une opportunité validée ou en commercialisation se diffuse.");
  if (opportunite?.a_actualiser || (opportunite?.ecarts || []).length > 0) raisons.push("Le bien a changé : validez d'abord une nouvelle version.");
  if (version?.valide_jusquau && aujourdhui && String(version.valide_jusquau).slice(0, 10) < String(aujourdhui).slice(0, 10)) raisons.push("La version validée a expiré.");
  if (supportsDiffusables(supports, opportunite?.version_courante_id).length === 0) raisons.push(MESSAGE_AUCUN_SUPPORT_DIFFUSABLE);
  return { ok: raisons.length === 0, raisons };
}

/** Contrôle de la saisie « J'ai diffusé » ; renvoie la ligne à enregistrer. */
export function ligneDiffusion({ opportunite, supports, version, saisie, auteurId, aujourdhui }) {
  const g = peutDiffuser({ opportunite, supports, version, aujourdhui });
  if (!g.ok) return { ok: false, raisons: g.raisons };
  const raisons = [];
  if (!CANAUX.includes(saisie?.canal)) raisons.push("Choisissez un canal.");
  if (!plein(saisie?.cible)) raisons.push("Indiquez le nom du groupe ou du destinataire.");
  const support = supportsDiffusables(supports, opportunite.version_courante_id).find((s) => s.id === saisie?.support_id);
  if (!support) raisons.push("Choisissez le support utilisé parmi les supports diffusables générés.");
  const date = saisie?.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) raisons.push("Indiquez la date de diffusion.");
  else if (aujourdhui && date > String(aujourdhui).slice(0, 10)) raisons.push("La date de diffusion ne peut pas être dans le futur.");
  if (raisons.length) return { ok: false, raisons };
  return {
    ok: true,
    ligne: {
      opportunite_id: opportunite.id, version_id: support.version_id, support_id: support.id, canal: saisie.canal, cible: saisie.cible.trim(),
      diffuse_par: auteurId || null, diffuse_le: `${date}T12:00:00.000Z`, commentaire: plein(saisie.commentaire) ? saisie.commentaire.trim() : null,
    },
  };
}

/** Compteurs séparés : supports générés / dont diffusables / diffusions réelles. */
export const compteurs = (supports, diffusions) => ({
  supportsGeneres: (supports || []).length,
  supportsDiffusables: (supports || []).filter((s) => s.diffusable === true).length,
  diffusionsReelles: (diffusions || []).length,
});

/** Liste chronologique (la plus récente d'abord). */
export const diffusionsChronologiques = (diffusions) =>
  [...(diffusions || [])].sort((a, b) => String(b.diffuse_le).localeCompare(String(a.diffuse_le)));

/** La première diffusion d'une opportunité « validée » propose le passage « en commercialisation ». */
export const proposerCommercialisation = (opportunite, diffusionsAvant) =>
  opportunite?.statut === "validee" && (diffusionsAvant || []).length === 0;
