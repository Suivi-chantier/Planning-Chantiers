// src/Invest/opportunites/supports/presentation.mjs — configuration de
// présentation d'une opportunité (éditeur de supports, tâche 10).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `presentation.js`.
//
// La configuration du consultant vit dans `invest_opportunites.selection`,
// clé `presentation` (brouillon). À la validation, elle est FIGÉE dans la
// version (`donnees.presentation`, clé facultative du format n°1, avec un
// instantané `modele` des réglages admin : variante, mentions par défaut,
// coordonnées, durée de validité). Un support déjà diffusé ne change donc jamais.
//
//   presentation: {
//     titre, accroche, description,        // textes commerciaux
//     points_forts: [texte],               // 3 à 6
//     mentions: [texte],                   // mentions complémentaires (la mention prévisionnelle n'en fait pas partie)
//     photos: [chemin],                    // choix ET ordre, parmi la sélection de photos
//     indicateurs: [cle],                  // 4 à 6, parmi ceux proposés par `indicateursParStrategie`
//     blocs: { financement, lots, risques, localisation }  // booléens
//     environnement, programme, hypotheses, // textes facultatifs du mémorandum (tâche 11)
//     format: "fiche" | "image" | "memorandum" | "texte",
//     modele: { ... }                      // seulement dans la version validée
//   }
//
// Les consultants ne changent NI les couleurs, NI la typographie, NI la
// structure : aucune clé de style n'existe ici.

import { normaliserReglages, mentionsPropres } from "./reglagesModeles.mjs";
import { indicateursProposes, cleIndicateurPublique } from "./indicateursPublics.mjs";
import { normaliser as normaliserPhotos } from "../photosOpportunite.mjs";

export const FORMATS = Object.freeze([
  { id: "fiche", libelle: "Fiche commerciale", rendu: true },
  { id: "image", libelle: "Image de diffusion (1080 × 1350)", rendu: true },
  { id: "memorandum", libelle: "Mémorandum d'investissement", rendu: true },
  { id: "texte", libelle: "Texte de publication", rendu: true },
]);
export const BLOCS = Object.freeze([
  { cle: "financement", libelle: "Financement et investissement" },
  { cle: "lots", libelle: "Les logements" },
  { cle: "risques", libelle: "Risques identifiés" },
  { cle: "localisation", libelle: "Localisation (ville ou secteur)" },
]);
export const POINTS_FORTS_MIN = 3;
export const POINTS_FORTS_MAX = 6;
export const INDICATEURS_MIN = 4;
export const INDICATEURS_MAX = 6;
export const PHOTOS_MAX = 6;
export const TEXTE_MEMO_MAX = 900;

const texte = (v) => (typeof v === "string" ? v.trim() : "");
const listeTextes = (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/\r?\n/) : [])
  .map((l) => String(l ?? "").replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter(Boolean);
const texteLong = (v) => (typeof v === "string" ? v.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join("\n") : "");
const unique = (xs) => [...new Set(xs)];

export const formatPrevu = (id) => FORMATS.find((f) => f.id === id) || FORMATS[0];

/** Message d'aperçu d'un format qui n'a pas encore de rendu. */
export const messageFormatAVenir = (id) => {
  const f = formatPrevu(id);
  return f.rendu ? null : `Le rendu « ${f.libelle} » arrive en tâche ${f.tache}. Votre configuration est déjà enregistrée et sera reprise.`;
};

/**
 * Configuration propre. `brut` : la valeur enregistrée (ou absente).
 * `contexte` : { opportunite, donnees, photos } où `photos` = photos source
 * (selection courante, ou photos figées de la version validée).
 * Une clé ABSENTE reçoit sa valeur par défaut ; une clé présente est respectée
 * (une accroche vidée reste vide).
 */
export function normaliserPresentation(brut, { opportunite = {}, donnees = {}, photos = [] } = {}) {
  const b = brut && typeof brut === "object" && !Array.isArray(brut) ? brut : {};
  const source = normaliserPhotos(photos);
  const chemins = source.map((p) => p.chemin);
  const proposes = indicateursProposes(donnees);
  const choisissables = proposes.filter((i) => i.selectionnable).map((i) => i.cle);

  const photosChoisies = "photos" in b
    ? unique((Array.isArray(b.photos) ? b.photos : []).filter((c) => chemins.includes(c)))
    : chemins;
  const indicateurs = "indicateurs" in b
    ? unique((Array.isArray(b.indicateurs) ? b.indicateurs : []).map(cleIndicateurPublique).filter((c) => choisissables.includes(c)))
    : choisissables.slice(0, INDICATEURS_MIN);
  return {
    titre: "titre" in b ? texte(b.titre) : texte(opportunite.titre),
    accroche: "accroche" in b ? texte(b.accroche) : texte(opportunite.accroche),
    description: "description" in b ? texte(b.description) : texte(opportunite.description),
    points_forts: ("points_forts" in b ? listeTextes(b.points_forts) : listeTextes(opportunite.points_forts)).slice(0, POINTS_FORTS_MAX),
    mentions: mentionsPropres(b.mentions),
    photos: photosChoisies.slice(0, PHOTOS_MAX),
    indicateurs: indicateurs.slice(0, INDICATEURS_MAX),
    blocs: Object.fromEntries(BLOCS.map(({ cle }) => [cle, typeof b.blocs?.[cle] === "boolean" ? b.blocs[cle] : true])),
    environnement: "environnement" in b ? texteLong(b.environnement) : "",
    programme: "programme" in b ? texteLong(b.programme) : "",
    hypotheses: "hypotheses" in b ? texteLong(b.hypotheses) : "",
    format: FORMATS.some((f) => f.id === b.format) ? b.format : "fiche",
  };
}

/** Ce qu'il reste à corriger avant un rendu définitif : { complete, problemes: [texte] }. */
export function controlerPresentation(conf, { donnees = {} } = {}) {
  const p = [];
  if (!texte(conf?.titre)) p.push("Le titre commercial est obligatoire.");
  const nf = (conf?.points_forts || []).length;
  if (nf < POINTS_FORTS_MIN || nf > POINTS_FORTS_MAX) p.push(`Entre ${POINTS_FORTS_MIN} et ${POINTS_FORTS_MAX} points forts (actuellement ${nf}).`);
  const ni = (conf?.indicateurs || []).length;
  if (ni < INDICATEURS_MIN || ni > INDICATEURS_MAX) p.push(`Entre ${INDICATEURS_MIN} et ${INDICATEURS_MAX} indicateurs (actuellement ${ni}).`);
  const choisissables = indicateursProposes(donnees).filter((i) => i.selectionnable).length;
  if (choisissables < INDICATEURS_MIN) p.push(`Seulement ${choisissables} indicateur(s) évaluable(s) : complétez les postes « à confirmer » de la version.`);
  return { complete: p.length === 0, problemes: p };
}

/**
 * Configuration à figer dans la version à la validation : la configuration
 * propre (valeurs par défaut résolues) + instantané des réglages admin.
 */
export function figerPresentation({ opportunite, donnees, photos, reglages }) {
  const conf = normaliserPresentation(opportunite?.selection?.presentation, { opportunite, donnees, photos });
  return { ...conf, modele: normaliserReglages(reglages) };
}

/** Écrit la configuration dans `selection` en conservant les autres clés (photos…). */
export const selectionAvecPresentation = (selection, conf) => ({
  ...(selection && typeof selection === "object" ? selection : {}),
  presentation: conf,
});

/** Un point fort par ligne : aide de l'éditeur. */
export const pointsFortsEnTexte = (liste) => (liste || []).join("\n");
export const pointsFortsDepuisTexte = (t) => listeTextes(t).slice(0, POINTS_FORTS_MAX + 4);
