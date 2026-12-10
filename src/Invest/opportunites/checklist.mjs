// src/Invest/opportunites/checklist.mjs — checklist de validation d'une
// opportunité (tâche 8).
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour arrive en
// paramètre), aucun effet de bord. Façade front : `checklist.js`.
//
// Onze points. Neuf se contrôlent seuls : données financières, postes
// optionnels, hypothèses locatives, risques, confidentialité et, depuis la
// tâche 9, « photos sélectionnées » et « droits vérifiés », et depuis le
// correctif du 01/12/2026 « textes rédigés pour l'investisseur », et depuis la
// tâche P2 réseaux sociaux « au moins une photo réelle dans la sélection »
// (les visuels de projection ne suffisent pas ; tâche P2b : la photo principale
// peut être un visuel de projection), lus dans
// `invest_opportunites.selection.photos` (photosOpportunite.mjs). Deux restent
// des cases cochées à la main : disponibilité vérifiée, avec sa date (valable
// moins de 7 jours), et, depuis le 09/12/2026 (décision de Matthieu, photos de
// façade et de rue autorisées sur les réseaux), « aucune photo ne permet de
// retrouver l'adresse ». Cette coche garde l'empreinte des photos retenues au
// moment où elle est posée (`photos`) : si la sélection change ensuite, la case
// redevient décochée et doit être revérifiée.
// Version déjà validée (`versionValidee: true`) dont la checklist figée ne
// contient pas un point manuel ajouté depuis : le point est « non applicable »
// (aucune invalidation rétroactive) ; il s'applique à la prochaine version.
// Les cases manuelles sont gardées dans `invest_opportunite_versions.checklist`
// de la version brouillon : [{ cle, coche, date }]. À la validation, la
// checklist complète évaluée y est figée.
//
// Aucune donnée confidentielle n'est jamais recopiée dans le résultat : on
// indique OÙ elle a été trouvée et DE QUEL TYPE, pas sa valeur.

import { postesASaisir, texteVientDeLaSource } from "./sourceOpportunite.mjs";
import { POSTES_COMPLEMENTAIRES } from "../calcul/calculOpportunite.mjs";
import { joursEntre } from "./transitions.mjs";
import { evaluerPhotos } from "./photosOpportunite.mjs";

export const DELAI_DISPONIBILITE_JOURS = 7;

export const ITEMS_MANUELS = Object.freeze([
  { cle: "disponibilite_verifiee", libelle: `Disponibilité du bien vérifiée depuis moins de ${DELAI_DISPONIBILITE_JOURS} jours`, datee: true },
  {
    cle: "photos_sans_adresse", libelle: "Aucune photo ne permet de retrouver l'adresse", liePhotos: true,
    aide: "Vérifiez qu'aucune photo ne montre un numéro de rue, une plaque, une enseigne ou une vue qui permettrait de retrouver l'adresse.",
  },
]);

/** Empreinte des photos retenues (chemins triés) : sert à décocher un point lié aux photos quand la sélection change. */
export function empreintePhotosRetenues(selection) {
  const photos = Array.isArray(selection?.photos) ? selection.photos : [];
  return photos.map((p) => String(p?.chemin ?? "")).filter(Boolean).sort().join("|");
}

const estNombre = (v) => typeof v === "number" && Number.isFinite(v);
const sansAccent = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ─── Confidentialité ─────────────────────────────────────────────────────────
const RE_EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const RE_TEL = /(?:(?:\+|00)\s?33[\s.\-]?\(?0?\)?[\s.\-]?[1-9](?:[\s.\-]?\d{2}){4})|(?:\b0[1-9](?:[\s.\-]?\d{2}){4}\b)/;
const RE_LIEN = /(?:https?:\/\/|www\.)\S+/i;
const RE_NUM_RUE = /\b\d{1,4}\s?(?:bis|ter)?[\s,]+(?:rue|avenue|av\.?|boulevard|bd|chemin|impasse|all[ée]e|place|route|quai|cours|square|passage|r[ée]sidence|lotissement)\b/i;
const MOTS_NEUTRES = new Set(["rue", "avenue", "boulevard", "chemin", "impasse", "allee", "place", "route", "quai", "cours", "square", "passage", "de", "du", "des", "la", "le", "les", "sur", "sous", "saint", "sainte", "bis", "ter"]);

/** Textes à contrôler : [{ lieu, texte }]. */
export function textesAControler({ opportunite = {}, donnees = {} } = {}) {
  const liste = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const pres = opportunite.selection?.presentation && typeof opportunite.selection.presentation === "object" ? opportunite.selection.presentation : {};
  const t = [
    ["Titre", opportunite.titre], ["Accroche", opportunite.accroche], ["Description", opportunite.description],
    ["Mentions", opportunite.mentions], ["Secteur public", opportunite.secteur_public],
    ...liste(opportunite.points_forts).map((x) => ["Points forts", x]),
    ...liste(opportunite.risques).map((x) => ["Risques", x]),
    ["Description (version)", donnees?.textes?.description?.valeur],
    ["Points forts (version)", donnees?.textes?.points_forts?.valeur],
    ["Risques (version)", donnees?.textes?.risques?.valeur],
    // Textes de l'éditeur de supports (tâche 10), s'il a été utilisé.
    ["Titre (supports)", pres.titre], ["Accroche (supports)", pres.accroche], ["Description (supports)", pres.description],
    ...liste(pres.points_forts).map((x) => ["Points forts (supports)", x]),
    ...liste(pres.mentions).map((x) => ["Mentions (supports)", x]),
  ];
  return t.filter(([, x]) => typeof x === "string" && x.trim() !== "").map(([lieu, texte]) => ({ lieu, texte }));
}

/** Contrôle « aucune donnée confidentielle ». Renvoie [{ lieu, motif }] (vide = rien trouvé). */
export function controlerConfidentialite({ opportunite, donnees, bien } = {}) {
  const trouvees = [];
  const adresse = sansAccent(bien?.adresse).trim();
  const agence = sansAccent(bien?.agence).trim();
  const lienAnnonce = String(bien?.lien_annonce ?? "").trim().toLowerCase();
  const ville = new Set(sansAccent(bien?.ville).split(/[^a-z]+/).filter(Boolean));
  const jetons = adresse.split(/[^a-z]+/).filter((m) => m.length >= 4 && !MOTS_NEUTRES.has(m) && !ville.has(m));
  for (const { lieu, texte } of textesAControler({ opportunite, donnees })) {
    const s = sansAccent(texte);
    const mots = new Set(s.split(/[^a-z]+/).filter(Boolean));
    const ajoute = (motif) => trouvees.push({ lieu, motif });
    if (RE_EMAIL.test(texte)) ajoute("adresse e-mail");
    if (RE_TEL.test(texte)) ajoute("numéro de téléphone");
    if (RE_LIEN.test(texte) || (lienAnnonce.length >= 8 && s.includes(lienAnnonce))) ajoute("lien (annonce ou site)");
    if (RE_NUM_RUE.test(texte)) ajoute("numéro et nom de rue");
    if (adresse.length >= 6 && s.includes(adresse)) ajoute("adresse du bien");
    else if (jetons.some((j) => mots.has(j))) ajoute("mot de l'adresse du bien");
    if (agence.length >= 3 && s.includes(agence)) ajoute("nom de l'agence");
  }
  return trouvees;
}

// ─── Points automatiques ─────────────────────────────────────────────────────
const present = (entrees, cle) => {
  const c = entrees?.[cle];
  return !!c && c.nature !== "a_confirmer" && estNombre(typeof c.valeur === "string" && c.valeur.trim() !== "" ? Number(c.valeur) : c.valeur);
};

/** Postes optionnels à renseigner pour la stratégie (0 accepté), absents compris. */
export function postesOptionnelsManquants(donnees) {
  const strategie = donnees?.strategie;
  const attendus = postesASaisir(strategie).map((p) => p.cle).filter((c) => POSTES_COMPLEMENTAIRES.includes(c));
  return attendus.filter((cle) => !present(donnees?.entrees, cle));
}

function hypothesesLocatives(donnees) {
  const strategie = donnees?.strategie;
  if (strategie === "achat_revente") return { applicable: false, ok: true };
  const loyers = donnees?.resultat?.exploitation?.loyersAnnuels?.valeur;
  const revente = donnees?.resultat?.achatRevente?.prixRevente?.valeur;
  const loyersOk = estNombre(loyers);
  if (strategie === "division") return { applicable: true, ok: loyersOk || estNombre(revente) };
  return { applicable: true, ok: loyersOk };
}

function itemManuel(def, manuel, aujourdhui, { selection, versionValidee = false } = {}) {
  const saisie = (manuel || []).find((m) => m?.cle === def.cle);
  if (!saisie && versionValidee) {
    return { cle: def.cle, libelle: def.libelle, mode: "manuel", ok: true, applicable: false, coche: false, detail: "point ajouté après la validation de cette version : s'appliquera à la prochaine version", ...(def.aide ? { aide: def.aide } : {}) };
  }
  if (def.liePhotos) {
    const coche = saisie?.coche === true && !versionValidee ? String(saisie?.photos ?? "") === empreintePhotosRetenues(selection) : saisie?.coche === true;
    const changees = saisie?.coche === true && !coche;
    return { cle: def.cle, libelle: def.libelle, mode: "manuel", ok: coche, coche, aide: def.aide,
      detail: coche ? null : changees ? "les photos retenues ont changé depuis la coche : à revérifier" : "case à cocher" };
  }
  const coche = saisie?.coche === true;
  if (!def.datee) return { cle: def.cle, libelle: def.libelle, mode: "manuel", ok: coche, coche, detail: coche ? null : "case à cocher" };
  const date = saisie?.date ? String(saisie.date).slice(0, 10) : null;
  if (!coche || !date) return { cle: def.cle, libelle: def.libelle, mode: "manuel", ok: false, coche, date, detail: "case à cocher, avec sa date" };
  const age = joursEntre(date, aujourdhui);
  if (age < 0) return { cle: def.cle, libelle: def.libelle, mode: "manuel", ok: false, coche, date, detail: "date dans le futur" };
  if (age >= DELAI_DISPONIBILITE_JOURS) return { cle: def.cle, libelle: def.libelle, mode: "manuel", ok: false, coche, date, detail: `vérifiée il y a ${age} jours : à revérifier` };
  return { cle: def.cle, libelle: def.libelle, mode: "manuel", ok: true, coche, date, detail: null };
}

export const LONGUEUR_MIN_DESCRIPTION = 10;

/**
 * Point « Textes rédigés pour l'investisseur » : titre, accroche et description
 * renseignés, description d'au moins 10 caractères et différente de « TEST »,
 * aucun des trois identique à un texte de la simulation source ou du dossier.
 * Sans simulation fournie, la comparaison n'est pas possible : seules les
 * règles de contenu s'appliquent. Renvoie la liste des problèmes (vide = OK) ;
 * ne recopie jamais le texte lui-même.
 */
export function controlerTextesRediges({ opportunite, bien, simulation } = {}) {
  const pb = [];
  const titre = String(opportunite?.titre ?? "").trim();
  const accroche = String(opportunite?.accroche ?? "").trim();
  const description = String(opportunite?.description ?? "").trim();
  if (!titre) pb.push("titre vide");
  if (!accroche) pb.push("accroche vide");
  if (!description) pb.push("description vide");
  else if (description.length < LONGUEUR_MIN_DESCRIPTION || description.toUpperCase() === "TEST") pb.push("description trop courte ou factice");
  for (const [lib, t] of [["titre", titre], ["accroche", accroche], ["description", description]]) {
    if (t && texteVientDeLaSource(t, { bien, simulation })) pb.push(`${lib} identique à un texte du Simulateur`);
  }
  return pb;
}

/**
 * Évalue la checklist d'une version brouillon.
 * Entrées : `donnees` (version), `opportunite` (avec sa `selection` de photos), `bien` (pour la confidentialité), `simulation` (source, pour repérer les textes copiés),
 * `manuel` (cases cochées), `aujourdhui` (AAAA-MM-JJ), `versionValidee` (la
 * version évaluée est déjà validée : ses cases figées ne sont jamais rejugées
 * sur un point ajouté depuis).
 * Sortie : { items: [{ cle, libelle, mode, ok, detail }], complete, manquants: [libellés] }.
 */
export function evaluerChecklist({ donnees, opportunite, bien, simulation = null, manuel = [], aujourdhui, versionValidee = false } = {}) {
  const manuelDe = (cle) => itemManuel(ITEMS_MANUELS.find((d) => d.cle === cle), manuel, aujourdhui, { selection: opportunite?.selection, versionValidee });
  const items = [];
  const manquantsFin = Array.isArray(donnees?.manquants) ? donnees.manquants : [];
  items.push({
    cle: "donnees_financieres", libelle: "Données financières cohérentes (aucun indicateur mis en avant « à confirmer »)", mode: "auto",
    ok: !!donnees?.resultat && manquantsFin.length === 0,
    detail: !donnees?.resultat ? "aucun calcul dans la version" : manquantsFin.length ? `à confirmer : ${manquantsFin.map((m) => m.libelle).join(", ")}` : null,
  });
  const optManq = postesOptionnelsManquants(donnees);
  items.push({
    cle: "postes_optionnels", libelle: "Postes optionnels tous renseignés (0 accepté)", mode: "auto",
    ok: optManq.length === 0, detail: optManq.length ? `à renseigner : ${optManq.map((c) => postesASaisir(donnees?.strategie).find((p) => p.cle === c)?.libelle ?? c).join(", ")}` : null,
  });
  const hyp = hypothesesLocatives(donnees);
  items.push({
    cle: "hypotheses_locatives", libelle: "Hypothèses locatives présentes", mode: "auto",
    ok: hyp.ok, applicable: hyp.applicable, detail: hyp.applicable ? (hyp.ok ? null : "loyers non évaluables") : "non applicable à l'achat-revente",
  });
  const risques = (Array.isArray(opportunite?.risques) ? opportunite.risques : []).filter((r) => typeof r === "string" && r.trim() !== "");
  items.push({ cle: "risques", libelle: "Risques identifiés", mode: "auto", ok: risques.length > 0, detail: risques.length ? null : "aucun risque saisi" });
  const conf = controlerConfidentialite({ opportunite, donnees, bien });
  items.push({
    cle: "confidentialite", libelle: "Aucune donnée confidentielle dans les textes", mode: "auto",
    ok: conf.length === 0, detail: conf.length ? conf.map((c) => `${c.motif} (${c.lieu})`).join(" ; ") : null, trouvees: conf,
  });
  const redac = controlerTextesRediges({ opportunite, bien, simulation });
  items.push({
    cle: "textes_rediges", libelle: "Textes rédigés pour l'investisseur", mode: "auto",
    ok: redac.length === 0, detail: redac.length ? redac.join(" ; ") : null,
  });
  const photos = evaluerPhotos(opportunite?.selection);
  items.push({ cle: "photos_selectionnees", libelle: "Photos sélectionnées (au moins une, dont une principale)", mode: "auto", ok: photos.selectionnees.ok, detail: photos.selectionnees.detail });
  // Tâche P2 réseaux sociaux : jamais uniquement des visuels de projection (tâche P2b : la principale peut en être un).
  items.push({ cle: "photo_reelle", libelle: "Au moins une photo réelle dans la sélection (les visuels de projection ne suffisent pas)", mode: "auto", ok: photos.reelle.ok, detail: photos.reelle.detail });
  items.push({ cle: "droits_photos", libelle: "Droits de diffusion vérifiés, origine notée, pour chaque photo", mode: "auto", ok: photos.droits.ok, detail: photos.droits.detail });
  items.push(manuelDe("photos_sans_adresse"));
  items.push(manuelDe("disponibilite_verifiee"));
  const manquants = items.filter((i) => !i.ok).map((i) => i.libelle);
  return { items, complete: manquants.length === 0, manquants };
}

/**
 * Mise à jour d'une case manuelle (la date n'est posée que pour la disponibilité ;
 * l'empreinte des photos retenues, `selection`, seulement pour le point photos).
 */
export function majCaseManuelle(manuel, cle, coche, aujourdhui, selection = null) {
  const def = ITEMS_MANUELS.find((d) => d.cle === cle);
  if (!def) return manuel || [];
  const reste = (manuel || []).filter((m) => m?.cle !== cle);
  const entree = { cle, coche: !!coche };
  if (def.datee) entree.date = coche ? String(aujourdhui).slice(0, 10) : null;
  if (def.liePhotos) entree.photos = coche ? empreintePhotosRetenues(selection) : null;
  return [...reste, entree];
}
