// api/_lib/opportunitePublique.js — lecture de la page publique d'une
// opportunité (tâche 17). Dossier _lib : non déployé en fonction.
//
// Lit UNIQUEMENT le contenu public figé dans la version validée courante
// (`donnees_publiques`) ; aucune autre donnée de l'opportunité, du bien ou du
// CRM n'est lue. La réponse est reconstruite par la liste blanche
// `reponsePublique` (src/Invest/opportunites/pagePublique.mjs), qui réapplique
// aussi les informations publiées figées (tâche 3l réseaux) : un bloc retiré de
// l'opportunité n'est jamais renvoyé, et l'e-mail de confirmation (qui lit cette
// même réponse) montre les coordonnées générales si la carte du conseiller est retirée.
//
// Toutes les causes de refus (jeton inconnu, page désactivée, non
// commercialisée, à actualiser, version absente, expirée ou vide) donnent la
// MÊME issue « introuvable » : la réponse ne dit jamais pourquoi.

const BUCKET_PHOTOS = "invest-opportunites";

const INTROUVABLE = Object.freeze({ ok: false, code: "introuvable" });

/**
 * @param {object} p
 * @param {string} p.jeton
 * @param {object} p.admin       client Supabase (clé de service, serveur seulement)
 * @param {string} p.aujourdhui  date du jour AAAA-MM-JJ
 * @param {object} p.mod         module `pagePublique.mjs`
 * @param {boolean} [p.sansPhotos] ne signe aucune photo (tâche 18 : le formulaire n'en a pas besoin)
 * @param {boolean} [p.avecApercu] cherche aussi l'image d'aperçu paysage (réseaux sociaux, tâche 2)
 * @param {boolean} [p.avecContactInterne] lit aussi `donnees.contact_interne` (tâche 3l réseaux) : adresse
 *   de routage de la demande interne, usage SERVEUR uniquement, jamais dans `reponse`.
 * @returns {Promise<{ok:true, reponse:object, opportuniteId:string, contactInterne?:{email:string}|null, apercu?:object|null, apercuErreur?:boolean} | {ok:false, code:"introuvable"|"erreur"}>}
 *   `apercu` : ligne du registre { id, chemin } — usage SERVEUR uniquement, jamais renvoyée au visiteur.
 */
async function lirePagePublique({ jeton, admin, aujourdhui, mod, sansPhotos = false, avecApercu = false, avecContactInterne = false }) {
  if (!mod.jetonValide(jeton)) return INTROUVABLE;

  const { data: opp, error } = await admin.from("invest_opportunites")
    .select("id,statut,page_active,a_actualiser,ecarts,version_courante_id")
    .eq("page_jeton", jeton).maybeSingle();
  if (error) return { ok: false, code: "erreur" };
  if (!opp || opp.page_active !== true || opp.statut !== "en_commercialisation") return INTROUVABLE;
  if (opp.a_actualiser === true || (Array.isArray(opp.ecarts) && opp.ecarts.length > 0)) return INTROUVABLE;
  if (!opp.version_courante_id) return INTROUVABLE;

  const { data: ver, error: e2 } = await admin.from("invest_opportunite_versions")
    // Même requête, même client ; la clé `contact_interne` de `donnees` seulement pour le formulaire (tâche 3l).
    .select(avecContactInterne ? "donnees_publiques,validee_le,valide_jusquau,contact_interne:donnees->contact_interne" : "donnees_publiques,validee_le,valide_jusquau")
    .eq("id", opp.version_courante_id).eq("opportunite_id", opp.id).maybeSingle();
  if (e2) return { ok: false, code: "erreur" };
  if (!ver || !ver.validee_le) return INTROUVABLE;
  const jusquau = String(ver.valide_jusquau || "").slice(0, 10);
  if (!jusquau || jusquau < aujourdhui) return INTROUVABLE; // expirée (ou sans date de validité)
  const col = ver.donnees_publiques;
  if (!col || typeof col !== "object" || Object.keys(col).length === 0) return INTROUVABLE;
  if (Array.isArray(col.alertes) && col.alertes.length > 0) return INTROUVABLE; // donnée confidentielle détectée à la validation

  // Photos : uniquement les chemins figés dans la version ET appartenant à cette opportunité.
  const chemins = sansPhotos ? [] : mod.cheminsPhotosPubliques(col, opp.id);
  let urlsParChemin = {};
  if (chemins.length) {
    const { data, error: e3 } = await admin.storage.from(BUCKET_PHOTOS).createSignedUrls(chemins, mod.DUREE_URL_PHOTO_SECONDES);
    if (e3 || !data) return { ok: false, code: "erreur" };
    urlsParChemin = Object.fromEntries(data.filter((d) => d && d.signedUrl && d.path).map((d) => [d.path, d.signedUrl]));
  }
  // La validité est celle de la ligne de version (pas celle recopiée dans la colonne).
  const reponse = mod.reponsePublique({ ...col, validite: { jusquau } }, { urlsParChemin, opportuniteId: opp.id });
  // Adresse interne (serveur seulement) : jamais recopiée dans `reponse`.
  const ci = ver.contact_interne;
  const contactInterne = avecContactInterne && ci && typeof ci === "object" && typeof ci.email === "string" ? { email: ci.email.trim().slice(0, 160) } : null;
  if (!avecApercu) return { ok: true, reponse, opportuniteId: opp.id, ...(avecContactInterne ? { contactInterne } : {}) };
  // Aperçu de lien : APRÈS toutes les conditions ci-dessus (aucun chemin parallèle).
  const a = await lireSupportApercu({ admin, mod, opportuniteId: opp.id, versionCouranteId: opp.version_courante_id });
  return { ok: true, reponse, opportuniteId: opp.id, apercu: a.support, apercuErreur: a.erreur };
}

/**
 * Support d'aperçu paysage de la version courante (registre des supports).
 * Colonnes nommées (jamais select *) ; le choix final et la vérification du
 * chemin sont faits par le module pur (`choisirSupportApercu`).
 */
async function lireSupportApercu({ admin, mod, opportuniteId, versionCouranteId }) {
  try {
    const { data, error } = await admin.from("invest_opportunite_supports")
      .select("id,opportunite_id,version_id,type,variante,diffusable,chemin,genere_le")
      .eq("opportunite_id", opportuniteId).eq("version_id", versionCouranteId)
      .eq("type", "image").eq("variante", mod.VARIANTE_APERCU).eq("diffusable", true)
      .order("genere_le", { ascending: false }).limit(10);
    if (error) return { support: null, erreur: true };
    return { support: mod.choisirSupportApercu(data, { opportuniteId, versionCouranteId }), erreur: false };
  } catch { return { support: null, erreur: true }; }
}

const TAILLE_MAX_APERCU = 15 * 1024 * 1024; // limite du bucket

/**
 * Octets PNG de l'image d'aperçu. Le chemin vient du registre (jamais de la requête)
 * et a déjà été vérifié par `choisirSupportApercu`.
 * @returns {Promise<{ok:true, octets:Buffer} | {ok:false, code:"introuvable"|"erreur"}>}
 */
async function lireImageApercu({ admin, mod, support }) {
  if (!support || typeof support.chemin !== "string") return INTROUVABLE;
  const { data, error } = await admin.storage.from(BUCKET_PHOTOS).download(support.chemin);
  if (error || !data) return { ok: false, code: "erreur" };
  const octets = Buffer.from(await data.arrayBuffer());
  if (octets.length > TAILLE_MAX_APERCU || !mod.estPng(octets)) return INTROUVABLE; // on ne sert rien d'autre qu'un PNG
  return { ok: true, octets };
}

module.exports = { lirePagePublique, lireImageApercu, BUCKET_PHOTOS };
