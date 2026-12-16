// Visite terrain d'un bien — relevé technique du bâtiment (rubriques A à F).
//
// Mêmes questions que la fiche de relevé de Profero Plan : la liste des champs,
// leurs choix, leurs libellés et leur état viennent de src/Division/releve/
// (catalogue.mjs, fiches.mjs) et de l'écran de Profero Plan
// (src/Division/ecrans/releve/ecranReleve.mjs). Aucune liste parallèle ici.
//
// Données enregistrées dans invest_biens.visite_data.mode_visite_terrain.releve_technique :
//
//   {
//     version: 1,                       // version de cette structure
//     catalogue: "1.0.0",               // SURVEY_VERSION du catalogue A–F utilisé
//     batiment: { <code>: { value, status } },            // champs de portée BUILDING
//     niveaux: { tous: { <code>: { value, status } } },   // champs de portée LEVEL
//   }
//
// - `{ value, status }` est EXACTEMENT la forme d'une saisie de la fiche de Profero Plan
//   (`donnees` de division_fiches_releve, contrôlée par verifierValeur / preparerEnregistrement) :
//   `batiment` se recopie tel quel dans la fiche du bâtiment, `niveaux.<id>` dans la fiche d'un niveau.
// - `niveaux.tous` : réponses données une fois pour tout le bien (« tous niveaux »). La structure
//   peut accueillir plus tard des réponses par niveau (`niveaux.<id du niveau>`), conservées telles quelles.
// - Fiche creuse, comme dans Profero Plan : un champ absent est INCONNU (UNKNOWN). Rien n'est
//   rempli par défaut ; aucune valeur n'est présentée comme constatée sans saisie.
//
// Module pur : aucun accès à la base, aucune horloge, aucun effet de bord. Façade : releveTechniqueVisite.js.

import { SECTIONS, FIELDS, SURVEY_VERSION, estChamp } from "../Division/releve/catalogue.mjs";
import { verifierValeur } from "../Division/releve/fiches.mjs";
import { STATUT_LIBELLE, libelleOption, saisirValeur, lireNombre } from "../Division/ecrans/releve/ecranReleve.mjs";

// Libellés et saisie : ceux de Profero Plan, ré-exportés pour l'écran de la visite.
export { SECTIONS, FIELDS, SURVEY_VERSION, STATUT_LIBELLE, libelleOption, saisirValeur, lireNombre };

export const VERSION_RELEVE_VISITE = 1;
export const NIVEAU_TOUS = "tous";
export const ETATS = Object.freeze(["KNOWN", "TO_CONFIRM", "UNKNOWN"]);
const INCONNU = Object.freeze({ value: null, status: "UNKNOWN" });

const estObjet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Relevé vide : tout est inconnu. */
export function releveVide() {
  return { version: VERSION_RELEVE_VISITE, catalogue: SURVEY_VERSION, batiment: {}, niveaux: { [NIVEAU_TOUS]: {} } };
}

// Fiche d'une portée : seuls les champs du catalogue, de la bonne portée, à valeur valide.
// Une saisie « inconnue sans valeur » n'est pas gardée (fiche creuse).
function normaliserFiche(brut, portee) {
  const out = {};
  if (!estObjet(brut)) return out;
  for (const [code, entree] of Object.entries(brut)) {
    if (!estChamp(code) || FIELDS[code].scope !== portee || !estObjet(entree)) continue;
    const r = verifierValeur(code, entree);
    if (r.erreur) continue;
    if (r.valeur.value === null && r.valeur.status === "UNKNOWN") continue;
    out[code] = r.valeur;
  }
  return out;
}

/**
 * Relevé lu dans la visite → relevé propre. Tolère l'absence (37 visites enregistrées avant
 * cette fonctionnalité n'ont pas ce relevé) et toute donnée abîmée. Ne modifie pas `brut`.
 * Les réponses par niveau (`niveaux.<id>`) autres que « tous » sont conservées.
 */
export function normaliserReleveTechnique(brut) {
  const r = releveVide();
  if (!estObjet(brut)) return r;
  r.batiment = normaliserFiche(brut.batiment, "BUILDING");
  const niveaux = estObjet(brut.niveaux) ? brut.niveaux : {};
  for (const [id, fiche] of Object.entries(niveaux)) {
    if (!id) continue;
    r.niveaux[id] = normaliserFiche(fiche, "LEVEL");
  }
  if (!r.niveaux[NIVEAU_TOUS]) r.niveaux[NIVEAU_TOUS] = {};
  return r;
}

const ficheDe = (releve, portee, niveau) => (portee === "BUILDING" ? releve.batiment : releve.niveaux[niveau] || {});

/** Saisie d'un champ { value, status } ; un champ jamais renseigné est inconnu. */
export function champReleve(releve, code, niveau = NIVEAU_TOUS) {
  if (!estChamp(code)) return INCONNU;
  const r = normaliserReleveTechnique(releve);
  return ficheDe(r, FIELDS[code].scope, niveau)[code] || INCONNU;
}

/**
 * Nouvelle réponse pour un champ → nouveau relevé (l'ancien n'est pas modifié).
 * `entree` : { value, status } (forme de Profero Plan). Statut absent : connu si une valeur est
 * donnée, sinon inconnu (règle de verifierValeur). Saisie refusée (champ inconnu, mauvaise portée,
 * valeur invalide) → relevé inchangé. « Inconnu » sans valeur → le champ est retiré (fiche creuse).
 */
export function majChamp(releve, portee, code, entree, niveau = NIVEAU_TOUS) {
  const r = normaliserReleveTechnique(releve);
  if (!estChamp(code) || FIELDS[code].scope !== portee) return r;
  const v = verifierValeur(code, entree || {});
  if (v.erreur) return r;
  const cle = portee === "BUILDING" ? null : (niveau || NIVEAU_TOUS);
  const fiche = { ...(cle ? r.niveaux[cle] || {} : r.batiment) };
  if (v.valeur.value === null && v.valeur.status === "UNKNOWN") delete fiche[code];
  else fiche[code] = v.valeur;
  if (cle) r.niveaux = { ...r.niveaux, [cle]: fiche };
  else r.batiment = fiche;
  return r;
}

/**
 * Comptes du relevé (fiche du bâtiment + réponses « tous niveaux ») :
 * { connus, aConfirmer, inconnus, total, essentielsInconnus: [{ code, label }] }.
 * Essentiels : champs dont une génération ou une règle de Profero Plan a besoin (essential_for).
 */
export function progressionReleve(releve, niveau = NIVEAU_TOUS) {
  const r = normaliserReleveTechnique(releve);
  const out = { connus: 0, aConfirmer: 0, inconnus: 0, total: 0, essentielsInconnus: [] };
  for (const s of SECTIONS) {
    for (const f of s.fields) {
      const st = (ficheDe(r, f.scope, niveau)[f.key] || INCONNU).status;
      out.total++;
      if (st === "KNOWN") out.connus++;
      else if (st === "TO_CONFIRM") out.aConfirmer++;
      else {
        out.inconnus++;
        if (f.essential_for.length) out.essentielsInconnus.push({ code: f.key, label: f.label });
      }
    }
  }
  return out;
}

/** Ligne de progression affichée à l'écran. */
export function texteProgression(p) {
  const pl = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const base = `${pl(p.connus, "renseigné")} · ${p.aConfirmer} à confirmer · ${pl(p.inconnus, "inconnu")}`;
  return p.essentielsInconnus.length
    ? `${base} · essentiels manquants : ${p.essentielsInconnus.map((e) => e.label).join(", ")}`
    : base;
}

/** Comptes d'une rubrique (A à F), pour son en-tête repliable. */
export function progressionRubrique(releve, cleRubrique, niveau = NIVEAU_TOUS) {
  const r = normaliserReleveTechnique(releve);
  const s = SECTIONS.find((x) => x.key === cleRubrique);
  const out = { connus: 0, aConfirmer: 0, inconnus: 0, total: 0 };
  if (!s) return out;
  for (const f of s.fields) {
    const st = (ficheDe(r, f.scope, niveau)[f.key] || INCONNU).status;
    out.total++;
    if (st === "KNOWN") out.connus++;
    else if (st === "TO_CONFIRM") out.aConfirmer++;
    else out.inconnus++;
  }
  return out;
}

// ── Lien avec la checklist de la visite (pas de doublon) ─────────────────────
// Les points de checklist existants restent la réponse « état / problème » ; le relevé donne la
// réponse technique. Le relevé affiche, à côté du champ, le rappel du point correspondant.
export const LIENS_CHECKLIST = Object.freeze({
  heating: Object.freeze(["chauffage"]),
  ventilation: Object.freeze(["vmc"]),
  individual_meters_possible: Object.freeze(["compteurs"]),
  ownership: Object.freeze(["copro"]),
  heritage_protection: Object.freeze(["urbanisme"]),
  copro_constraints: Object.freeze(["copro", "urbanisme"]),
});
// Champs de la visite (hors checklist) rappelés à côté d'un champ du relevé.
export const LIENS_CHAMPS_VISITE = Object.freeze({
  target_units: Object.freeze([["nombre_lots_possible", "Lots possibles"], ["potentiel_decoupe", "Potentiel découpe"]]),
});

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());

/**
 * Rappels de la visite à afficher à côté des champs du relevé :
 * { <code>: [ « Checklist Chauffage : Problème — chaudière HS », « Lots possibles : 4 », … ] }.
 * Seuls les rappels renseignés sont donnés. `libellesPoints` : { cle: libellé } des points de checklist.
 */
export function rappelsChecklist(modeVisite, libellesPoints = {}) {
  const mv = estObjet(modeVisite) ? modeVisite : {};
  const points = estObjet(mv.points) ? mv.points : {};
  const out = {};
  const ajouter = (code, t) => { (out[code] = out[code] || []).push(t); };
  for (const [code, cles] of Object.entries(LIENS_CHECKLIST)) {
    for (const cle of cles) {
      const p = estObjet(points[cle]) ? points[cle] : {};
      const statut = texte(p.statut);
      const com = texte(p.commentaire);
      if (!statut && !com) continue;
      ajouter(code, `Checklist ${libellesPoints[cle] || cle} : ${statut || "non coché"}${com ? ` — ${com}` : ""}`);
    }
  }
  for (const [code, champs] of Object.entries(LIENS_CHAMPS_VISITE)) {
    for (const [cle, libelle] of champs) {
      const v = texte(mv[cle]);
      if (v) ajouter(code, `${libelle} : ${v}`);
    }
  }
  return out;
}

/**
 * Suggestion pour « Nombre de logements visé » à partir des « Lots possibles » de la visite :
 * un entier > 0, seulement si le relevé n'a encore ni valeur ni état pour ce champ. Sinon null.
 * L'écran la propose ; si le conseiller l'accepte, elle est enregistrée « à confirmer », jamais « renseignée ».
 */
export function suggestionNombreLogements(modeVisite, releve, niveau = NIVEAU_TOUS) {
  const mv = estObjet(modeVisite) ? modeVisite : {};
  const n = lireNombre(texte(mv.nombre_lots_possible));
  if (n === null || !Number.isInteger(n) || n <= 0) return null;
  const cur = champReleve(releve, "target_units", niveau);
  return cur.value === null && cur.status === "UNKNOWN" ? n : null;
}

/** Saisie à enregistrer quand le conseiller accepte la suggestion : toujours « à confirmer ». */
export const entreeSuggestion = (n) => ({ value: n, status: "TO_CONFIRM" });

/**
 * Fiches au format de Profero Plan (`data` de preparerEnregistrement) :
 * { batiment: { code: { value, status } }, niveau: { code: { value, status } } }.
 */
export function fichesProferoPlan(releve, niveau = NIVEAU_TOUS) {
  const r = normaliserReleveTechnique(releve);
  return { batiment: { ...r.batiment }, niveau: { ...(r.niveaux[niveau] || {}) } };
}
