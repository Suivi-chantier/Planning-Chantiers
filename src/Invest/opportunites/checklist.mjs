// src/Invest/opportunites/checklist.mjs — checklist de validation d'une
// opportunité (tâche 8).
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour arrive en
// paramètre), aucun effet de bord. Façade front : `checklist.js`.
//
// Neuf points. Huit se contrôlent seuls : données financières, postes
// optionnels, hypothèses locatives, risques, confidentialité et, depuis la
// tâche 9, « photos sélectionnées » et « droits vérifiés », et depuis le
// correctif du 01/12/2026 « textes rédigés pour l'investisseur », lus dans
// `invest_opportunites.selection.photos` (photosOpportunite.mjs). Un seul reste
// une case cochée à la main : disponibilité vérifiée, avec sa date (valable
// moins de 7 jours).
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
]);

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

function itemManuel(def, manuel, aujourdhui) {
  const saisie = (manuel || []).find((m) => m?.cle === def.cle);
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
 * `manuel` (cases cochées), `aujourdhui` (AAAA-MM-JJ).
 * Sortie : { items: [{ cle, libelle, mode, ok, detail }], complete, manquants: [libellés] }.
 */
export function evaluerChecklist({ donnees, opportunite, bien, simulation = null, manuel = [], aujourdhui } = {}) {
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
  items.push({ cle: "droits_photos", libelle: "Droits de diffusion vérifiés, origine notée, pour chaque photo", mode: "auto", ok: photos.droits.ok, detail: photos.droits.detail });
  for (const def of ITEMS_MANUELS) items.push(itemManuel(def, manuel, aujourdhui));
  const manquants = items.filter((i) => !i.ok).map((i) => i.libelle);
  return { items, complete: manquants.length === 0, manquants };
}

/** Mise à jour d'une case manuelle (la date n'est posée que pour la disponibilité). */
export function majCaseManuelle(manuel, cle, coche, aujourdhui) {
  const def = ITEMS_MANUELS.find((d) => d.cle === cle);
  if (!def) return manuel || [];
  const reste = (manuel || []).filter((m) => m?.cle !== cle);
  const entree = { cle, coche: !!coche };
  if (def.datee) entree.date = coche ? String(aujourdhui).slice(0, 10) : null;
  return [...reste, entree];
}
