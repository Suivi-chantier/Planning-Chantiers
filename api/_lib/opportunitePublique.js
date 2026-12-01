// api/_lib/opportunitePublique.js — lecture de la page publique d'une
// opportunité (tâche 17). Dossier _lib : non déployé en fonction.
//
// Lit UNIQUEMENT le contenu public figé dans la version validée courante
// (`donnees_publiques`) ; aucune autre donnée de l'opportunité, du bien ou du
// CRM n'est lue. La réponse est reconstruite par la liste blanche
// `reponsePublique` (src/Invest/opportunites/pagePublique.mjs).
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
 * @returns {Promise<{ok:true, reponse:object, opportuniteId:string} | {ok:false, code:"introuvable"|"erreur"}>}
 */
async function lirePagePublique({ jeton, admin, aujourdhui, mod, sansPhotos = false }) {
  if (!mod.jetonValide(jeton)) return INTROUVABLE;

  const { data: opp, error } = await admin.from("invest_opportunites")
    .select("id,statut,page_active,a_actualiser,ecarts,version_courante_id")
    .eq("page_jeton", jeton).maybeSingle();
  if (error) return { ok: false, code: "erreur" };
  if (!opp || opp.page_active !== true || opp.statut !== "en_commercialisation") return INTROUVABLE;
  if (opp.a_actualiser === true || (Array.isArray(opp.ecarts) && opp.ecarts.length > 0)) return INTROUVABLE;
  if (!opp.version_courante_id) return INTROUVABLE;

  const { data: ver, error: e2 } = await admin.from("invest_opportunite_versions")
    .select("donnees_publiques,validee_le,valide_jusquau")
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
  return { ok: true, reponse, opportuniteId: opp.id };
}

module.exports = { lirePagePublique, BUCKET_PHOTOS };
