// src/Invest/opportunites/supports/fichiersSupports.mjs — fichiers figés des
// supports diffusables (tâche 13b). Module PUR : aucun accès Supabase ni
// navigateur ; les actions (fabriquer, déposer, insérer) sont passées en
// paramètre. Façade front : `fichiersSupports.js`.
//
// Règles :
//  - seul un support DIFFUSABLE a un fichier ; un brouillon n'en a jamais ;
//  - chemin : `{opportunite_id}/supports/{support_id}.{pdf|png|txt}` dans le
//    bucket `invest-opportunites` ;
//  - ordre : fabriquer le fichier, le déposer, PUIS insérer la ligne du registre
//    avec le chemin (le registre est en ajout seul : pas de mise à jour après) ;
//  - dépôt échoué : la ligne est quand même enregistrée, `chemin` nul, avec un
//    avertissement visible ;
//  - un fichier figé n'est jamais supprimé (voir `estCheminSupport`).
import { ligneSupport } from "../registre.mjs";

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DOSSIER_SUPPORTS = "supports";
export const EXTENSIONS_SUPPORT = Object.freeze({ fiche: "pdf", memorandum: "pdf", image: "png", texte: "txt" });
export const MIMES_SUPPORT = Object.freeze({ pdf: "application/pdf", png: "image/png", txt: "text/plain" });
export const TAILLE_MAX_FICHIER = 15 * 1024 * 1024; // limite du bucket

/** Un support diffusable seulement est conservé en fichier. */
export const doitConserverFichier = (diffusable) => diffusable === true;

/** `{opportunite_id}/supports/{support_id}.{ext}` ; null si un identifiant est invalide ou le type inconnu. */
export function cheminSupport(opportuniteId, supportId, type) {
  const ext = EXTENSIONS_SUPPORT[type];
  if (!ext || !RE_UUID.test(String(opportuniteId ?? "")) || !RE_UUID.test(String(supportId ?? ""))) return null;
  return `${String(opportuniteId).toLowerCase()}/${DOSSIER_SUPPORTS}/${String(supportId).toLowerCase()}.${ext}`;
}

export const mimeSupport = (type) => MIMES_SUPPORT[EXTENSIONS_SUPPORT[type]] || null;

/** Le chemin désigne-t-il un fichier figé d'un support ? (jamais supprimé par le ménage des photos) */
export const estCheminSupport = (chemin) => typeof chemin === "string" && new RegExp(`^[0-9a-f-]{36}/${DOSSIER_SUPPORTS}/`, "i").test(chemin);

export const AVERTISSEMENT_SANS_FICHIER = "Le fichier n'a pas pu être conservé : seule la trace est enregistrée au registre (aucun fichier figé).";

/**
 * Enregistre un support : fichier d'abord (si diffusable), ligne du registre ensuite.
 * @param {object} p  { opportunite, version, type, variante, diffusable, auteurId, idSupport }
 * @param {object} a  { fabriquer: async () => Blob, deposer: async (chemin, blob, mime) => { ok, erreur? }, inserer: async (ligne) => { ok, id?, erreur? } }
 * @returns {Promise<{ ok: boolean, id?: string, chemin: string|null, avertissement?: string, erreur?: string }>}
 */
export async function conserverSupport(p, a) {
  const { fabriquer, deposer, inserer } = a;
  let chemin = null, avertissement = null;
  const base = ligneSupport({ ...p, id: p.idSupport || null });
  if (!base.ok) return { ok: false, chemin: null, erreur: base.raison };
  if (doitConserverFichier(p.diffusable)) {
    const cible = cheminSupport(p.opportunite.id, p.idSupport, p.type);
    if (!cible) avertissement = AVERTISSEMENT_SANS_FICHIER;
    else {
      try {
        const blob = await fabriquer();
        if (!blob || !(blob.size > 0)) avertissement = `${AVERTISSEMENT_SANS_FICHIER} (fichier vide)`;
        else if (blob.size > TAILLE_MAX_FICHIER) avertissement = `${AVERTISSEMENT_SANS_FICHIER} (fichier de plus de 15 Mo)`;
        else {
          const r = await deposer(cible, blob, mimeSupport(p.type));
          if (r?.ok) chemin = cible; else avertissement = `${AVERTISSEMENT_SANS_FICHIER} (${r?.erreur || "dépôt refusé"})`;
        }
      } catch (e) { avertissement = `${AVERTISSEMENT_SANS_FICHIER} (${e?.message || e})`; }
    }
  }
  const ligne = ligneSupport({ ...p, id: p.idSupport || null, chemin });
  const r = await inserer(ligne.ligne);
  if (!r.ok) return { ok: false, chemin: null, erreur: r.erreur, ...(chemin ? { avertissement: "Le fichier a été déposé mais la ligne du registre a été refusée." } : {}) };
  return { ok: true, id: r.id, chemin, ...(avertissement ? { avertissement } : {}) };
}
