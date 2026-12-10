// src/Invest/opportunites/natureVisuel.mjs — nature d'un visuel d'opportunité :
// photo réelle ou visuel de projection (projet « Opportunités — réseaux
// sociaux », tâche P2, décision de Matthieu du 09/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `natureVisuel.js`.
//
// Règles :
//  - la nature est choisie À L'IMPORT et ne change plus : « reelle » (défaut)
//    ou « projection » (rendu 3D d'architecte, home staging virtuel, croquis,
//    perspective « après travaux ») ;
//  - stockage : clé `nature: "projection"` d'une photo de
//    `invest_opportunites.selection.photos` (et donc de `donnees.photos`, figée
//    à la validation). Clé ABSENTE = photo réelle : les sélections et les
//    versions validées avant la tâche P2 restent exactement identiques ;
//  - un rendu importé est rangé dans `biens/{id}/projections/` (bucket
//    `invest-documents`, déjà utilisé) : un fichier de ce dossier est TOUJOURS
//    une projection, quel que soit le chemin par lequel on le choisit ;
//  - un rendu n'est jamais la photo principale (ni de l'opportunité, ni d'un
//    support, ni de la page publique, ni de l'aperçu de lien) ;
//  - tout support qui affiche un rendu y incruste MENTION_PROJECTION. La
//    mention dépend uniquement de la nature : aucun réglage ne la retire.

export const NATURE_REELLE = "reelle";
export const NATURE_PROJECTION = "projection";
export const NATURE_DEFAUT = NATURE_REELLE;
export const NATURES = Object.freeze([
  Object.freeze({ valeur: NATURE_REELLE, libelle: "Photo réelle", aide: "Photo prise sur place du bien tel qu'il est." }),
  Object.freeze({ valeur: NATURE_PROJECTION, libelle: "Visuel de projection", aide: "Rendu 3D d'architecte, home staging virtuel, croquis, perspective « après travaux »." }),
]);
export const MENTION_PROJECTION = "Visuel de projection, non contractuel";
export const BADGE_PROJECTION = "Projection";
export const DOSSIER_PROJECTIONS = "projections";

/** Nature d'une photo (sélection, version figée, candidate) : tout ce qui n'est pas explicitement une projection est réel. */
export const natureDe = (p) => (p && typeof p === "object" && p.nature === NATURE_PROJECTION ? NATURE_PROJECTION : NATURE_REELLE);
export const estProjection = (p) => natureDe(p) === NATURE_PROJECTION;
/** Nature choisie à l'import : seule la valeur exacte « projection » donne une projection. */
export const natureImport = (v) => (v === NATURE_PROJECTION ? NATURE_PROJECTION : NATURE_REELLE);
/** Un fichier du dossier du bien (`categorie/nom`) rangé dans `projections/` est une projection. */
export const natureFichierBien = (nom) => (typeof nom === "string" && nom.startsWith(`${DOSSIER_PROJECTIONS}/`) ? NATURE_PROJECTION : NATURE_REELLE);

/** Ajoute la clé `nature` seulement pour une projection (clé absente = réelle). */
export const avecNature = (objet, nature) => (nature === NATURE_PROJECTION ? { ...objet, nature: NATURE_PROJECTION } : objet);

// ─── Photos d'un support ─────────────────────────────────────────────────────
/**
 * Photos choisies pour un support, dans l'ordre d'affichage : la première est la
 * photo principale du support et doit être RÉELLE.
 *  - la première photo réelle choisie passe en tête, les autres gardent leur ordre ;
 *  - aucune photo réelle choisie : aucune photo (un rendu ne s'affiche jamais seul,
 *    ni en grand à la place d'une photo réelle).
 */
export function ordonnerPhotosSupport(choisies) {
  const liste = (Array.isArray(choisies) ? choisies : []).filter(Boolean);
  const i = liste.findIndex((p) => !estProjection(p));
  if (i < 0) return [];
  return [liste[i], ...liste.filter((_, k) => k !== i)];
}

/** Photos de la page publique : principale réelle (jamais un rendu), puis les autres dans l'ordre. */
export function photosPagePublique(photos) {
  const liste = (Array.isArray(photos) ? photos : []).filter((p) => p && typeof p.url === "string" && p.url);
  const principale = liste.find((p) => p.principale && !p.projection) || liste.find((p) => !p.projection) || null;
  return { principale, autres: liste.filter((p) => p !== principale) };
}

// ─── Rendus HTML (supports) ──────────────────────────────────────────────────
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * Image d'une galerie de support. Photo réelle : `<img>` exactement comme avant.
 * Projection : l'image dans un cadre `.pj` avec la mention incrustée par-dessus.
 */
export function htmlImageVisuel(url, photo, { classe = "" } = {}) {
  const img = `<img${classe ? ` class="${classe}"` : ""} src="${esc(url)}" alt="">`;
  if (!photo?.projection) return img;
  return `<span class="pj" data-nature="projection">${img}<b class="pj-m">${esc(MENTION_PROJECTION)}</b></span>`;
}

/** Mention posée sur une image plein cadre (fond d'une image de diffusion, photo principale), si c'est un rendu. */
export const htmlMentionPleinCadre = (photo) => (photo?.projection ? `<b class="pj-m pj-plein" data-nature="projection">${esc(MENTION_PROJECTION)}</b>` : "");

/**
 * Feuille de style de la mention, portée par `R`. `taille` : taille du texte (px) ;
 * `plein` : position CSS de la mention sur une image plein cadre (sous le logo et la ville).
 * `galerie` : sélecteur du conteneur de galerie dont la règle « première image
 * seule sur sa ligne » doit aussi viser le cadre `.pj`.
 */
export const cssVisuel = (R, { taille = 9, galerie = null, hauteurSeule = null, plein = null } = {}) => `
${R} .pj{position:relative;display:block;min-width:0}
${R} .pj>img{display:block}
${R} .pj-m{position:absolute;left:4px;bottom:4px;max-width:calc(100% - 8px);background:rgba(7,20,38,.84);color:#fff;font:600 ${taille}px/1.2 Inter,Arial,sans-serif;padding:${Math.round(taille / 3)}px ${Math.round(taille / 1.8)}px;border-radius:${Math.round(taille / 2.5)}px;border:1px solid rgba(214,168,76,.75);white-space:normal;overflow-wrap:anywhere;z-index:2;pointer-events:none}
${R} .pj-plein{left:auto;bottom:auto;${plein || `right:${taille * 2}px;top:${taille * 2}px`}}
${galerie ? `${R} ${galerie} .pj:first-child:nth-last-child(odd){grid-column:1/-1}${hauteurSeule ? `\n${R} ${galerie} .pj:first-child:nth-last-child(odd)>img{height:${hauteurSeule}px}` : ""}` : ""}
`;

/** Les données publiques d'un support contiennent-elles un visuel de projection ? */
export const aProjection = (pub) => (Array.isArray(pub?.photos) ? pub.photos : []).some((p) => p?.projection === true);

/** Le HTML d'un support affiche-t-il au moins un rendu ? (contrôles) */
export const contientProjection = (html) => /data-nature="projection"/.test(String(html || ""));

// ─── Mention incrustée dans le fichier (copie de l'opportunité) ──────────────
/**
 * Géométrie du bandeau dessiné DANS le fichier JPEG copié pour l'opportunité
 * (photosSupabase.js) : bande sombre en bas de l'image avec la mention, pour
 * qu'une image téléchargée depuis la page publique la porte aussi.
 * Sortie : { y, hauteur, taillePolice, marge, texte } ou null si dimensions invalides.
 */
export function bandeauIncruste(largeur, hauteur) {
  const l = Number(largeur), h = Number(hauteur);
  if (!Number.isFinite(l) || !Number.isFinite(h) || l <= 0 || h <= 0) return null;
  // Police : 3,2 % du plus petit côté, au moins 12 px ; et le texte (≈ 0,55 em par caractère) doit tenir dans la largeur.
  const parLargeur = (l * 0.9) / (MENTION_PROJECTION.length * 0.55);
  const taillePolice = Math.max(12, Math.round(Math.min(Math.min(l, h) * 0.032, parLargeur)));
  const hb = Math.round(taillePolice * 2);
  return { y: h - hb, hauteur: hb, taillePolice, marge: Math.round(taillePolice * 0.8), texte: MENTION_PROJECTION };
}
