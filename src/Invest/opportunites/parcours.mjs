// src/Invest/opportunites/parcours.mjs — parcours guidé d'une opportunité
// (tâche 12b) : six étapes, de la source aux supports.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre. Façade front : `parcours.js`.
//
// Il LIT la checklist existante (`evaluerChecklist`, checklist.mjs) sans la
// modifier : le parcours n'ajoute aucune règle de validation, il ordonne et
// explique ce qui manque. Une étape ne peut être « faite » que si la précédente
// l'est ; la première étape non faite est « en cours », les suivantes « à faire »
// (leurs manquants restent affichés).

import { lotsOuLoyersManquants } from "./repriseSource.mjs";

export const ETAPES = Object.freeze([
  { numero: 1, cle: "source", libelle: "Source", cible: "source" },
  { numero: 2, cle: "chiffres", libelle: "Chiffres", cible: "chiffres" },
  { numero: 3, cle: "photos", libelle: "Photos", cible: "photos" },
  { numero: 4, cle: "textes", libelle: "Textes et checklist", cible: "textes" },
  { numero: 5, cle: "validation", libelle: "Validation", cible: "validation" },
  { numero: 6, cle: "supports", libelle: "Supports et diffusion", cible: "supports" },
]);

export const LIBELLE_ETAPE_SUIVANTE = "Étape suivante";
export const ETATS = Object.freeze({ faite: "faite", en_cours: "en_cours", a_faire: "a_faire" });
export const LIBELLES_ETATS = Object.freeze({ faite: "Faite", en_cours: "En cours", a_faire: "À faire" });

const STATUTS_VALIDES = ["validee", "en_commercialisation", "reservee", "convertie"];
const STATUTS_DIFFUSES = ["en_commercialisation", "reservee", "convertie"];

const plein = (s) => typeof s === "string" && s.trim() !== "";
const liste = (v) => (Array.isArray(v) ? v.filter(plein) : []);
const item = (checklist, cle) => (checklist?.items || []).find((i) => i.cle === cle) || null;
const manque = (checklist, cle, libelleParDefaut) => {
  const i = item(checklist, cle);
  if (!i) return [];
  if (i.applicable === false) return [];
  return i.ok ? [] : [i.detail ? `${libelleParDefaut} : ${i.detail}` : libelleParDefaut];
};

/**
 * Évalue les six étapes.
 * `opportunite` : ligne de l'opportunité ; `donnees` : données de la version de
 * travail (ou courante) ; `checklist` : résultat de `evaluerChecklist` (ou null).
 */
export function evaluerParcours({ opportunite = {}, donnees = null, checklist = null } = {}) {
  const statut = opportunite.statut;
  const m = {};

  // 1 Source : bien + simulation, logements et loyers présents.
  m.source = [];
  if (!donnees) m.source.push("Aucune version : la source n'est pas reprise");
  else {
    if (!donnees.source?.bien_id && !opportunite.bien_id) m.source.push("Aucun bien rattaché");
    if (!donnees.source?.simulation_id && !opportunite.simulation_id) m.source.push("Aucune simulation rattachée");
    if (lotsOuLoyersManquants(donnees)) m.source.push("Logements ou loyers manquants (à saisir dans le Simulateur)");
  }

  // 2 Chiffres : postes manquants.
  m.chiffres = [];
  if (!donnees) m.chiffres.push("Aucun calcul");
  else {
    const manquants = Array.isArray(donnees.manquants) ? donnees.manquants : [];
    for (const x of manquants) m.chiffres.push(`Poste à compléter : ${x.libelle}`);
    if (!manquants.length) m.chiffres.push(...manque(checklist, "donnees_financieres", "Données financières à confirmer"));
    m.chiffres.push(...manque(checklist, "postes_optionnels", "Postes optionnels à renseigner"));
    m.chiffres.push(...manque(checklist, "hypotheses_locatives", "Hypothèses locatives absentes"));
  }

  // 3 Photos : sélection, principale, droits, aucune adresse reconnaissable.
  // Depuis le 09/12/2026 : case cochée à la main « aucune photo ne permet de retrouver l'adresse ».
  m.photos = [...manque(checklist, "photos_selectionnees", "Photos à sélectionner"), ...manque(checklist, "droits_photos", "Droits des photos à vérifier"),
    ...manque(checklist, "photo_reelle", "Au moins une photo réelle à ajouter à la sélection (les visuels de projection ne suffisent pas, même en photo principale)"),
    ...manque(checklist, "photos_sans_adresse", "Adresse à vérifier sur les photos")];
  if (!checklist) m.photos.push("Photos non évaluées");

  // 4 Textes et checklist.
  m.textes = [];
  if (!plein(opportunite.titre)) m.textes.push("Titre manquant");
  if (!plein(opportunite.accroche)) m.textes.push("Accroche manquante");
  if (liste(opportunite.points_forts).length === 0) m.textes.push("Points forts manquants");
  if (!checklist) m.textes.push("Checklist non évaluée");
  else {
    m.textes.push(...manque(checklist, "risques", "Risques à saisir"));
    m.textes.push(...manque(checklist, "disponibilite_verifiee", "Disponibilité à vérifier"));
    m.textes.push(...manque(checklist, "confidentialite", "Confidentialité à corriger"));
  }

  // 5 Validation (statut).
  m.validation = [];
  if (!STATUTS_VALIDES.includes(statut)) {
    m.validation.push(statut === "en_attente_validation" ? "En attente de validation par l'administrateur ou la direction" : "Pas encore envoyée en validation");
  } else if (opportunite.a_actualiser) m.validation.push("Version à actualiser : nouvelle validation nécessaire");

  // 6 Supports et diffusion.
  m.supports = [];
  if (!STATUTS_DIFFUSES.includes(statut)) {
    m.supports.push(STATUTS_VALIDES.includes(statut) ? "Supports à préparer, puis passer en commercialisation" : "Disponible après validation");
  } else if (opportunite.a_actualiser) m.supports.push("Diffusion bloquée : version à actualiser");

  const complet = (cle) => m[cle].length === 0;
  let precedenteFaite = true;
  let enCoursPris = false;
  const etapes = ETAPES.map((e) => {
    const faite = precedenteFaite && complet(e.cle);
    let etat = ETATS.a_faire;
    if (faite) etat = ETATS.faite;
    else if (!enCoursPris && precedenteFaite) { etat = ETATS.en_cours; enCoursPris = true; }
    precedenteFaite = faite;
    return { ...e, etat, manquants: m[e.cle] };
  });
  const suivante = etapes.find((e) => e.etat !== ETATS.faite) || null;
  return { etapes, suivante, terminee: suivante === null };
}

/** Une étape ne peut être marquée faite que si toutes les précédentes le sont et qu'elle ne manque de rien. */
export function peutMarquerFaite(parcours, numero) {
  const etapes = parcours?.etapes || [];
  const e = etapes.find((x) => x.numero === numero);
  if (!e) return false;
  return e.manquants.length === 0 && etapes.filter((x) => x.numero < numero).every((x) => x.etat === ETATS.faite);
}

/** Résumé court : « 3 étapes sur 6 faites ». */
export function resumeParcours(parcours) {
  const n = (parcours?.etapes || []).filter((e) => e.etat === ETATS.faite).length;
  return `${n} étape${n > 1 ? "s" : ""} sur ${ETAPES.length} faite${n > 1 ? "s" : ""}`;
}
