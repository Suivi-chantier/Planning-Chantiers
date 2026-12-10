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
//     blocs: { financement, lots, risques, localisation }  // booléens — HÉRITÉS : lus seulement pour une version validée avant la tâche 3l
//     informations: { financement, logements, carte_ville, points_forts, projet, conseiller } // tâche 3l réseaux (informationsPubliees.mjs)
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
import { normaliserInformations } from "./informationsPubliees.mjs";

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
export function normaliserPresentation(brut, { opportunite = {}, donnees = {}, photos = [], historique = false } = {}) {
  const b = brut && typeof brut === "object" && !Array.isArray(brut) ? brut : {};
  const source = normaliserPhotos(photos);
  const chemins = source.map((p) => p.chemin);
  // `historique` : version validée selon les règles d'avant la tâche 3c réseaux → clés figées telles quelles.
  const proposes = indicateursProposes(donnees, { historique });
  const choisissables = proposes.filter((i) => i.selectionnable).map((i) => i.cle);

  const photosChoisies = "photos" in b
    ? unique((Array.isArray(b.photos) ? b.photos : []).filter((c) => chemins.includes(c)))
    : chemins;
  const indicateurs = "indicateurs" in b
    ? unique((Array.isArray(b.indicateurs) ? b.indicateurs : []).map((c) => (historique ? c : cleIndicateurPublique(c))).filter((c) => choisissables.includes(c)))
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
    // Informations publiées (tâche 3l réseaux) : tout par défaut ; un bloc obligatoire n'est jamais retirable.
    informations: normaliserInformations(b.informations),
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
  // Points forts retirés des informations publiées (tâche 3l réseaux) : leur nombre n'est plus contrôlé.
  if (conf?.informations?.points_forts !== false && (nf < POINTS_FORTS_MIN || nf > POINTS_FORTS_MAX)) p.push(`Entre ${POINTS_FORTS_MIN} et ${POINTS_FORTS_MAX} points forts (actuellement ${nf}).`);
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
export function figerPresentation({ opportunite, donnees, photos, reglages, bien = null }) {
  const conf = normaliserPresentation(opportunite?.selection?.presentation, { opportunite, donnees, photos });
  const ref = typeof bien?.reference_interne === "string" ? bien.reference_interne.trim().slice(0, 40) : "";
  // Règles des supports figées avec la version (tâche 3c réseaux) + référence du bien figée à la validation.
  return { ...conf, modele: normaliserReglages(reglages), regles_supports: REGLES_SUPPORTS, reference_bien: ref };
}

/**
 * Règles des supports (tâche 3c réseaux, 09/12/2026) : 2 = référence du bien
 * dans le bandeau, « Logements après travaux », carte de la ville. Une version
 * VALIDÉE avant (sans `regles_supports` figé) garde exactement son contenu :
 * « Lots créés », aucune référence du bien, aucune carte. Un brouillon suit
 * toujours les règles actuelles.
 */
export const REGLES_SUPPORTS = 2;
export function reglesActuelles(version) {
  if (!version?.validee_le) return true;
  const p = version?.donnees?.presentation;
  return !!p && typeof p === "object" && Number(p.regles_supports) >= REGLES_SUPPORTS;
}

/** Écrit la configuration dans `selection` en conservant les autres clés (photos…). */
export const selectionAvecPresentation = (selection, conf) => ({
  ...(selection && typeof selection === "object" ? selection : {}),
  presentation: conf,
});

/** Un point fort par ligne : aide de l'éditeur. */
export const pointsFortsEnTexte = (liste) => (liste || []).join("\n");
export const pointsFortsDepuisTexte = (t) => listeTextes(t).slice(0, POINTS_FORTS_MAX + 4);
