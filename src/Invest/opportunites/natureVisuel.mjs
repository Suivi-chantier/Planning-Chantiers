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
//  - tâche P2b (décision de Matthieu du 10/12/2026) : un rendu PEUT être la
//    photo principale (opportunité, support, page publique, aperçu de lien) ;
//    l'ordre choisi est respecté, aucune photo réelle n'est remontée d'office.
//    Chaque opportunité garde au moins une photo réelle dans sa sélection
//    (point bloquant de la checklist, photosOpportunite.mjs) ;
//  - tout support qui affiche un rendu y incruste MENTION_PROJECTION, en grand
//    comme en vignette. La mention dépend uniquement de la nature : aucun
//    réglage ne la retire.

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
 * Photos choisies pour un support, dans l'ordre d'affichage choisi : la première
 * est la photo principale du support, réelle OU visuel de projection (tâche P2b :
 * plus de remontée automatique de la première photo réelle). Un rendu, même seul,
 * s'affiche avec sa mention incrustée.
 */
export function ordonnerPhotosSupport(choisies) {
  return (Array.isArray(choisies) ? choisies : []).filter(Boolean);
}

/** Photos de la page publique : la principale figée (réelle ou rendu, tâche P2b), sinon la première ; puis les autres dans l'ordre. */
export function photosPagePublique(photos) {
  const liste = (Array.isArray(photos) ? photos : []).filter((p) => p && typeof p.url === "string" && p.url);
  const principale = liste.find((p) => p.principale === true) || liste[0] || null;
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

/**
 * Mention posée sur une image plein cadre (fond d'une image de diffusion, photo principale d'une fiche), si c'est un rendu.
 * Tâche 3n réseaux (retour de Matthieu du 15/12/2026, la mention recouvrait le logo) : elle est
 * posée JUSTE AU-DESSUS DU BLOC TITRE (sur-titre, titre, accroche), à droite — dans ce bloc ou
 * juste avant lui dans la colonne, jamais à une position fixe du cadre (voir EMPLACEMENT_MENTION).
 */
export const htmlMentionPleinCadre = (photo) => (photo?.projection ? `<b class="pj-m pj-plein" data-nature="projection">${esc(MENTION_PROJECTION)}</b>` : "");

// ─── Emplacement de la mention (tâche 3n réseaux) ────────────────────────────
/**
 * Règle unique, sur tous les supports : la mention est en BAS À DROITE de la partie libre de la
 * photo. Photo sans texte posé dessus (galeries, mémorandum, fiche C, page publique, vignettes) :
 * coin bas-droit de la photo. Photo portant le logo, la ville et le bloc titre (fiche A, images de
 * diffusion, carrousel) : à droite, juste au-dessus du bloc titre, dans le flux de la mise en page ;
 * elle ne peut donc chevaucher ni le titre (elle le précède) ni le logo ou la ville (le bloc titre
 * ne les chevauche pas). Elle reste sur une ligne tant que la largeur le permet.
 */
export const EMPLACEMENT_MENTION = "en bas à droite de la partie libre de la photo, juste au-dessus du titre";
/** Mention dans le flux, juste avant le bloc titre (colonne flex ou bloc ancré en bas) : alignée à droite. */
export const pleinDansLeFlux = (ecart = 0) => `position:relative;left:auto;top:auto;right:auto;bottom:auto;display:block;width:max-content;max-width:100%;margin:0 0 ${ecart}px auto;align-self:flex-end;flex-shrink:0`;
/** Mention posée au-dessus d'un bloc titre ancré en haut (positionné) : alignée à droite, `ecart` px au-dessus. */
export const pleinAuDessusDuTitre = (ecart) => `left:auto;top:auto;right:0;bottom:calc(100% + ${ecart}px);white-space:nowrap`;

/**
 * Feuille de style de la mention, portée par `R`. `taille` : taille du texte (px) ;
 * `plein` : position CSS de la mention sur une image plein cadre (défaut : dans le flux, juste au-dessus
 *   du bloc titre, à droite — `pleinDansLeFlux` ; tâche 3n réseaux) ;
 * `taillePlein` : taille du texte sur cette grande image (photo principale), plus lisible (tâche P2b).
 * `galerie` : sélecteur du conteneur de galerie dont la règle « première image
 * seule sur sa ligne » doit aussi viser le cadre `.pj`.
 */
export const cssVisuel = (R, { taille = 9, galerie = null, hauteurSeule = null, plein = null, taillePlein = null } = {}) => `
${R} .pj{position:relative;display:block;min-width:0}
${R} .pj>img{display:block}
${R} .pj-m{position:absolute;right:4px;bottom:4px;max-width:calc(100% - 8px);background:rgba(7,20,38,.84);color:#fff;font:600 ${taille}px/1.2 Inter,Arial,sans-serif;padding:${Math.round(taille / 3)}px ${Math.round(taille / 1.8)}px;border-radius:${Math.round(taille / 2.5)}px;border:1px solid rgba(214,168,76,.75);white-space:normal;overflow-wrap:anywhere;z-index:2;pointer-events:none}
${R} .pj-plein{${plein || pleinDansLeFlux(Math.round(taille * 0.8))}${taillePlein ? `;font-size:${taillePlein}px;padding:${Math.round(taillePlein / 3)}px ${Math.round(taillePlein / 1.8)}px` : ""}}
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

// ─── Bande rognée à l'affichage, page publique seulement (tâche 3o réseaux) ──
/**
 * Retour de Matthieu du 15/12/2026 : sur la page publique, la bande dessinée dans le fichier
 * (`bandeauIncruste`) apparaissait coupée sous la photo, alors que la page pose déjà sa propre
 * mention. La page publique cache donc le bas de l'image, À L'AFFICHAGE seulement : le fichier,
 * l'aperçu de lien et les supports gardent leur bande.
 *
 * Fraction de la HAUTEUR NATURELLE du fichier à cacher : hauteur de la bande + une marge de
 * sécurité (le filet doré déborde de 1 à 2 px à la compression JPEG). Renvoie 0 — on ne rogne
 * rien, la mention de la page reste — quand ce n'est pas un visuel de projection, quand les
 * dimensions sont inconnues ou invalides, ou quand la bande occuperait plus du quart de l'image
 * (image minuscule : mieux vaut la montrer entière).
 */
export const MARGE_BANDE_ROGNEE = (hauteur) => Math.max(2, Math.round(hauteur * 0.004));
export function fractionBandeRognee(largeur, hauteur, photo) {
  if (photo?.projection !== true) return 0;
  const b = bandeauIncruste(largeur, hauteur);
  if (!b) return 0;
  const h = Number(hauteur);
  const cache = b.hauteur + MARGE_BANDE_ROGNEE(h);
  return cache > h / 4 ? 0 : cache / h;
}
/**
 * Rapport largeur / hauteur de la partie montrée (image sans sa bande), ou null s'il n'y a rien
 * à rogner. Sert de `aspect-ratio` au cadre intérieur de la page publique.
 */
export function rapportSansBande(largeur, hauteur, photo) {
  const f = fractionBandeRognee(largeur, hauteur, photo);
  return f > 0 ? Number(largeur) / (Number(hauteur) * (1 - f)) : null;
}
