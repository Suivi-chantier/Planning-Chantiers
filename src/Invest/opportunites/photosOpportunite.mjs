// src/Invest/opportunites/photosOpportunite.mjs — photos retenues d'une
// opportunité (tâche 9).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun hasard (l'identifiant
// du fichier arrive en paramètre), aucun effet de bord. Façade front :
// `photosOpportunite.js`.
//
// La sélection vit dans `invest_opportunites.selection.photos` :
//   [{ chemin, ordre, principale, droits_verifies, origine, source }]
//   - chemin   : chemin dans le bucket privé `invest-opportunites`
//                (`{opportunite_id}/{uuid}.jpg`), la copie redimensionnée ;
//   - ordre    : 1, 2, 3… (sans trou) ;
//   - principale : une seule photo, la première si aucune n'est désignée ;
//   - droits_verifies : case cochée à la main, photo par photo (jamais déduite) ;
//   - origine  : « propre », « agence » ou « autre » ; null tant qu'elle n'est
//                pas notée (aucune origine n'est inventée) ;
//   - source   : clé de la photo d'origine dans le bien (sert à ne pas la copier
//                deux fois ; aucune adresse ni nom d'agence) ;
//   - nature   : « projection » pour un visuel de projection (tâche P2 réseaux
//                sociaux, natureVisuel.mjs) ; clé ABSENTE = photo réelle. Fixée à
//                l'ajout, jamais modifiable ensuite ; un rendu n'est jamais la
//                photo principale.
//   - generation : note de traçabilité d'un rendu généré par IA et gardé (tâche
//                P3 réseaux sociaux, renduIa.mjs) : { service, modele, style, le }.
//                Seulement sur un visuel de projection ; clé ABSENTE sinon. Jamais
//                publiée (les données publiques sont une liste blanche).

import { estProjection, avecNature, natureDe, natureFichierBien, NATURE_PROJECTION } from "./natureVisuel.mjs";
import { normaliserGeneration } from "./renduIa.mjs";

export const BUCKET_OPPORTUNITES = "invest-opportunites";
export const DIMENSION_MAX = 2000;
export const QUALITE_JPEG = 0.85;
export const MAX_PHOTOS = 20;
export const ORIGINES = Object.freeze([
  { valeur: "propre", libelle: "Propre (prise par Profero)" },
  { valeur: "agence", libelle: "Agence" },
  { valeur: "autre", libelle: "Autre" },
]);
const VALEURS_ORIGINE = ORIGINES.map((o) => o.valeur);
const EXTENSIONS_IMAGE = /\.(jpe?g|png|webp|gif|heic|avif)$/i;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const estOrigineValide = (o) => VALEURS_ORIGINE.includes(o);
const estTexte = (v) => typeof v === "string" && v.trim() !== "";
const estImageUrl = (u) => estTexte(u) && (/^data:image\//i.test(u) || /^https?:\/\//i.test(u));

// ─── Chemins ─────────────────────────────────────────────────────────────────
/** Chemin d'une copie : `{opportunite_id}/{uuid}.jpg`. null si un identifiant est invalide. */
export function cheminCopie(opportuniteId, uuid) {
  if (!RE_UUID.test(String(opportuniteId ?? "")) || !RE_UUID.test(String(uuid ?? ""))) return null;
  return `${String(opportuniteId).toLowerCase()}/${String(uuid).toLowerCase()}.jpg`;
}
/** Un chemin de sélection doit appartenir à l'opportunité et finir en .jpg. */
export const cheminValide = (opportuniteId, chemin) =>
  RE_UUID.test(String(opportuniteId ?? "")) && typeof chemin === "string"
  && new RegExp(`^${String(opportuniteId).toLowerCase()}/[0-9a-f-]{36}\\.jpg$`).test(chemin);

/** Dimensions de la copie : côté le plus long ≤ max, jamais d'agrandissement. */
export function dimensionsCopie(largeur, hauteur, max = DIMENSION_MAX) {
  const l = Number(largeur), h = Number(hauteur);
  if (!Number.isFinite(l) || !Number.isFinite(h) || l <= 0 || h <= 0) return null;
  const ratio = Math.min(max / l, max / h, 1);
  return { largeur: Math.max(1, Math.round(l * ratio)), hauteur: Math.max(1, Math.round(h * ratio)) };
}

// ─── Photos candidates (ce que le bien propose) ──────────────────────────────
/**
 * Liste les photos du bien parmi lesquelles choisir.
 * `bien` : ligne invest_biens ; `fichiers` : noms des fichiers du dossier
 * `invest-documents/biens/{id}` (liste déjà lue : chemins relatifs au dossier du bien,
 * « categorie/nom.jpg », en texte ou [{ name }]).
 * Sortie : [{ cle, origine_bien: 'dossier'|'fichier', type: 'photo'|'plan'|'principale', libelle, url?, fichier?, nature? }]
 * (url = data URL ou lien ; fichier = nom dans le dossier du bien ; nature « projection »
 * pour un fichier du dossier `projections/` du bien, tâche P2).
 */
export function photosCandidates({ bien, fichiers = [] } = {}) {
  const dossier = bien?.visite_data?.dossier_presentation || {};
  const sortie = [];
  const vues = new Set();
  const ajoute = (c) => { if (!vues.has(c.cle)) { vues.add(c.cle); sortie.push(c); } };

  const principale = [dossier.photo_url, bien?.visite_data?.photo_principale_url].find(estImageUrl);
  if (principale) ajoute({ cle: "dossier:principale", origine_bien: "dossier", type: "principale", libelle: "Photo principale du dossier", url: principale });
  const media = (liste, type, prefixe) => (Array.isArray(liste) ? liste : []).forEach((m, i) => {
    if (!estImageUrl(m?.url)) return;
    const id = estTexte(m.id) ? m.id : `n${i + 1}`;
    ajoute({ cle: `dossier:${type}:${id}`, origine_bien: "dossier", type, libelle: estTexte(m.titre) ? m.titre.trim() : `${prefixe} ${i + 1}`, url: m.url });
  });
  media(dossier.photos, "photo", "Photo");
  media(dossier.plans, "plan", "Plan");
  for (const f of Array.isArray(fichiers) ? fichiers : []) {
    const nom = typeof f === "string" ? f : f?.name;
    if (!estTexte(nom) || !EXTENSIONS_IMAGE.test(nom)) continue;
    ajoute(avecNature({ cle: `fichier:${nom}`, origine_bien: "fichier", type: "photo", libelle: nom.split("/").pop().replace(/_\d{13}(\.\w+)$/, "$1"), fichier: nom }, natureFichierBien(nom)));
  }
  return sortie;
}

// ─── Sélection ───────────────────────────────────────────────────────────────
/** Lit `selection.photos` ; tolère l'absence (liste vide). */
export const photosDeSelection = (selection) => (Array.isArray(selection?.photos) ? selection.photos : []);

/**
 * Remet la sélection en ordre : ordre 1..n sans trou, exactement une principale
 * s'il y a au moins une photo RÉELLE (tâche P2 : un visuel de projection n'est
 * jamais principal ; la principale désignée si elle est réelle, sinon la première
 * photo réelle ; que des rendus → aucune principale). La nature est conservée.
 */
export function normaliser(photos) {
  const liste = (Array.isArray(photos) ? photos : [])
    .filter((p) => p && estTexte(p.chemin))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (Number.isFinite(a.p.ordre) ? a.p.ordre : 1e9) - (Number.isFinite(b.p.ordre) ? b.p.ordre : 1e9) || a.i - b.i)
    .map(({ p }) => p);
  const designee = liste.findIndex((p) => p.principale === true && !estProjection(p));
  const rangPrincipale = designee >= 0 ? designee : liste.findIndex((p) => !estProjection(p));
  return liste.map((p, i) => avecGeneration(avecNature({
    chemin: p.chemin, ordre: i + 1,
    principale: i === rangPrincipale,
    droits_verifies: p.droits_verifies === true,
    origine: estOrigineValide(p.origine) ? p.origine : null,
    source: estTexte(p.source) ? p.source : null,
  }, natureDe(p)), p.generation));
}

/** Ajoute la note `generation` (tâche P3) seulement à un visuel de projection et si elle est valide. */
function avecGeneration(photo, generation) {
  const g = estProjection(photo) ? normaliserGeneration(generation) : null;
  return g ? { ...photo, generation: g } : photo;
}

/**
 * Ajoute une photo copiée (en dernière position) ; la première photo réelle devient principale.
 * Refuse au-delà de MAX_PHOTOS. `nature` : « projection » pour un rendu (tâche P2), sinon réelle.
 * `generation` : note d'un rendu IA gardé (tâche P3), conservée seulement sur un visuel de projection.
 */
export function ajouterPhoto(photos, { chemin, source = null, nature = null, generation = null }) {
  const liste = normaliser(photos);
  if (!estTexte(chemin) || liste.some((p) => p.chemin === chemin)) return liste;
  if (liste.length >= MAX_PHOTOS) return liste;
  const nouvelle = avecNature({ chemin, ordre: liste.length + 1, principale: false, droits_verifies: false, origine: null, source }, nature === NATURE_PROJECTION ? NATURE_PROJECTION : null);
  return normaliser([...liste, generation ? { ...nouvelle, generation } : nouvelle]);
}
export const peutAjouter = (photos) => normaliser(photos).length < MAX_PHOTOS;

/** Retire une photo ; si c'était la principale, la première restante le devient. */
export const retirerPhoto = (photos, chemin) => normaliser(normaliser(photos).filter((p) => p.chemin !== chemin));

/** Décale une photo (-1 = plus haut, +1 = plus bas). */
export function deplacerPhoto(photos, chemin, sens) {
  const liste = normaliser(photos);
  const i = liste.findIndex((p) => p.chemin === chemin);
  const j = i + (sens < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= liste.length) return liste;
  [liste[i], liste[j]] = [liste[j], liste[i]];
  return normaliser(liste.map((p, k) => ({ ...p, ordre: k + 1 })));
}

/** Désigne la principale (une seule). Chemin inconnu ou visuel de projection : rien ne change. */
export function designerPrincipale(photos, chemin) {
  const liste = normaliser(photos);
  if (!liste.some((p) => p.chemin === chemin && !estProjection(p))) return liste;
  return liste.map((p) => ({ ...p, principale: p.chemin === chemin }));
}

/** Droits et origine d'une photo. `origine` invalide : refusée (reste inchangée). La nature ne se modifie jamais ici. */
export function majPhoto(photos, chemin, { droits_verifies, origine } = {}) {
  return normaliser(photos).map((p) => {
    if (p.chemin !== chemin) return p;
    const suite = { ...p };
    if (typeof droits_verifies === "boolean") suite.droits_verifies = droits_verifies;
    if (origine === null || estOrigineValide(origine)) suite.origine = origine;
    return suite;
  });
}

export const photoPrincipale = (selection) => normaliser(photosDeSelection(selection)).find((p) => p.principale) || null;

// ─── Règles de la checklist ──────────────────────────────────────────────────
/**
 * Deux points de la checklist, lus dans la sélection :
 *  - « photos sélectionnées » : au moins une photo et une principale ;
 *  - « droits vérifiés » : TOUTES les photos ont la case cochée ET une origine notée.
 * Sortie : { selectionnees: { ok, detail }, droits: { ok, detail } }.
 */
export function evaluerPhotos(selection) {
  const liste = normaliser(photosDeSelection(selection));
  const selectionnees = liste.length === 0
    ? { ok: false, detail: "aucune photo sélectionnée" }
    : liste.some((p) => p.principale) ? { ok: true, detail: null }
      : { ok: false, detail: liste.every(estProjection) ? "aucune photo réelle pour la photo principale" : "aucune photo principale" };
  let droits;
  if (liste.length === 0) droits = { ok: false, detail: "aucune photo sélectionnée" };
  else {
    const sansDroits = liste.filter((p) => !p.droits_verifies).length;
    const sansOrigine = liste.filter((p) => !p.origine).length;
    const morceaux = [sansDroits ? `${sansDroits} photo(s) sans droits vérifiés` : null, sansOrigine ? `${sansOrigine} photo(s) sans origine` : null].filter(Boolean);
    droits = morceaux.length ? { ok: false, detail: morceaux.join(" ; ") } : { ok: true, detail: null };
  }
  return { selectionnees, droits, reelle: evaluerPhotoReelle(liste) };
}

/**
 * Point de checklist « au moins une photo réelle » (tâche P2, bloquant comme les
 * autres points automatiques) : une opportunité ne se diffuse jamais avec
 * uniquement des visuels de projection, et sa photo principale est réelle.
 * Sans aucune photo : le point « photos sélectionnées » le dit déjà.
 */
export function evaluerPhotoReelle(photos) {
  const liste = normaliser(photos);
  const reelles = liste.filter((p) => !estProjection(p)).length;
  const rendus = liste.length - reelles;
  if (liste.length === 0) return { ok: false, detail: "aucune photo sélectionnée", reelles, rendus };
  if (reelles === 0) return { ok: false, detail: `uniquement ${rendus} visuel(s) de projection : ajoutez au moins une photo réelle`, reelles, rendus };
  const principale = liste.find((p) => p.principale);
  if (!principale || estProjection(principale)) return { ok: false, detail: "la photo principale doit être une photo réelle", reelles, rendus };
  return { ok: true, detail: null, reelles, rendus };
}

/** Données à écrire dans `selection` : les autres clés sont conservées. */
export const selectionAvecPhotos = (selection, photos) => ({ ...(selection && typeof selection === "object" ? selection : {}), photos: normaliser(photos) });

/** Chemins de la sélection retirés entre deux états (retirés de la sélection COURANTE ; voir `cheminsASupprimer`). */
export const cheminsRetires = (avant, apres) => {
  const reste = new Set(normaliser(photosDeSelection(apres)).map((p) => p.chemin));
  return normaliser(photosDeSelection(avant)).map((p) => p.chemin).filter((c) => !reste.has(c));
};

// ─── Photos figées dans une version validée (tâche 10) ───────────────────────
// Décision de Matthieu du 30/11/2026 : la sélection de photos est FIGÉE dans la
// version au moment de la validation. À la validation, `selection.photos` est
// copiée dans `invest_opportunite_versions.donnees.photos` (clé facultative du
// format n°1, même forme que la sélection). Les supports et la liste lisent
// ces photos en priorité ; le fichier d'une photo d'une version validée n'est
// JAMAIS supprimé du bucket : la retirer de la sélection ne la retire que de
// la sélection courante.

/** Photos à figer dans la version : la sélection courante, remise en ordre. */
export const photosAFiger = (selection) => normaliser(photosDeSelection(selection));

/** Une version validée porte-t-elle ses photos figées ? (versions anciennes : non) */
export const aPhotosFigees = (version) => !!(version && version.validee_le && Array.isArray(version.donnees?.photos));

/**
 * Photos à lire pour un support ou une liste : celles figées dans la version
 * validée en priorité ; sinon (brouillon, ou version validée avant la tâche 10)
 * la sélection courante.
 */
export const photosDeVersion = (version, selection) => (aPhotosFigees(version) ? normaliser(version.donnees.photos) : normaliser(photosDeSelection(selection)));

/** Photo principale à afficher (liste, supports), version validée d'abord. */
export const photoPrincipaleAffichee = (selection, version) => photosDeVersion(version, selection).find((p) => p.principale) || null;

/** Chemins protégés : tous ceux figés dans une version validée (courante ou remplacée). */
export const cheminsProteges = (versions) => new Set(
  (Array.isArray(versions) ? versions : []).filter((v) => v && v.validee_le && Array.isArray(v.donnees?.photos))
    .flatMap((v) => normaliser(v.donnees.photos).map((p) => p.chemin)),
);

/**
 * Fichiers à supprimer du bucket quand la sélection passe de `avant` à `apres` :
 * les chemins retirés, SAUF ceux figés dans une version validée.
 */
export const cheminsASupprimer = (avant, apres, versions) => {
  const proteges = cheminsProteges(versions);
  // Les fichiers figés des supports (`{opportunite}/supports/…`, tâche 13b) ne sont jamais supprimés.
  return cheminsRetires(avant, apres).filter((c) => !proteges.has(c) && !/\/supports\//.test(c));
};
