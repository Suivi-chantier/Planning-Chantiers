// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — avancement d'une étude et « Étape suivante » (projet
// design-profero-plan, tâche 4, constat A1 de l'audit).
// Module pur : aucune base, aucune horloge, aucun effet de bord. Tout arrive en
// paramètre, déjà lu et déjà calculé par les services existants :
//   - niveaux de l'étude, versions courantes des plans (importDonnees) ;
//   - statut de chaque niveau (niveaux/validationNiveau.mjs, statutNiveau :
//     géométrie et validation technique) ;
//   - bilan de préparation du relevé (releve/bilan.mjs, via calculerBilan de
//     l'onglet Relevé technique : aptitude à la découpe et ses blocages) ;
//   - scénario retenu, recherches et variantes (scenariosDonnees) ;
//   - saisie des usages de la dernière variante (usages/catalogue.mjs,
//     bilanSaisie, le compteur de l'onglet Usages).
// Rien n'est recalculé ici : on LIT ces statuts et on les range en étapes.
//
// Blocages actionnables (projet plan-decoupe-premiers-retours, tâche 1) : chaque
// blocage de l'étape « Contraintes » porte, quand on sait quoi faire, un bouton
// (blocagesActions.mjs) ; « Étape suivante » devient l'action du premier blocage
// (« Placer l'entrée », « Voir les pièces qui se recouvrent ») au lieu de « Lever
// le blocage ». La lecture d'un niveau peut fournir `preparation` (rapport de
// préparation) et `plan` (état du plan) pour nommer les pièces en cause.
//
// Correctif du 18/12/2026 (« Étape suivante » sans effet visible) : chaque
// destination nomme aussi l'élément d'action à atteindre (`cible.action`,
// ciblesAction.mjs) ; l'étape 3 dit ce qui manque (`manque`, lu dans le statut
// de la validation technique) : jamais faite → « Valider techniquement le niveau ».
//
// Une impossibilité reste visible : un état qu'on ne peut pas lire est « non
// lu » (jamais « fait » ni « à faire ») ; un blocage est « bloqué : raison ».
// L'export n'est jamais « fait » (aucune trace d'export n'est enregistrée) et
// l'étude, au mieux, est « préfaisable à confirmer » — jamais présentée comme achevée.
// ─────────────────────────────────────────────────────────────────────────────
import { etatDepuisBase } from "../../redecoupage/etatBase.mjs";
import { bilanSaisie } from "../../usages/catalogue.mjs";
import { actionsBlocages } from "./blocagesActions.mjs";
import { ciblesEtape } from "./ciblesAction.mjs";

// Étapes du parcours. cible : onglet de l'étude (et sous-onglet du plan) où agir.
export const ETAPES_AVANCEMENT = Object.freeze([
  Object.freeze({ cle: "plan", numero: 1, libelle: "Niveaux et plan importé", court: "Plan", cible: { onglet: "plan", vuePlan: "plan" } }),
  Object.freeze({ cle: "geometrie", numero: 2, libelle: "Géométrie validée", court: "Géométrie", cible: { onglet: "plan", vuePlan: "plan" } }),
  Object.freeze({ cle: "releve", numero: 3, libelle: "Contraintes et relevé technique", court: "Contraintes", cible: { onglet: "plan", vuePlan: "contraintes" } }),
  Object.freeze({ cle: "decoupe", numero: 4, libelle: "Découpe (scénario retenu)", court: "Découpe", cible: { onglet: "decoupes", vuePlan: null } }),
  Object.freeze({ cle: "usages", numero: 5, libelle: "Usages des pièces", court: "Usages", cible: { onglet: "usages", vuePlan: null } }),
  Object.freeze({ cle: "export", numero: 6, libelle: "Export", court: "Export", cible: { onglet: "exports", vuePlan: null } }),
]);

// États d'une étape → libellé affiché et ton de couleur (couleursPlan.mjs).
export const ETATS_ETAPE = Object.freeze({
  fait: Object.freeze({ libelle: "fait", ton: "succes" }),
  en_cours: Object.freeze({ libelle: "en cours", ton: "reserve" }),
  a_faire: Object.freeze({ libelle: "à faire", ton: "info" }),
  bloque: Object.freeze({ libelle: "bloqué", ton: "bloquant" }),
  inconnu: Object.freeze({ libelle: "non lu", ton: "inconnu" }),
});

export const ACCUEIL_ETUDE_VIDE = "Pour commencer : 1. Ajoutez le bâtiment et ses niveaux, puis importez le relevé iMapper de chaque niveau.";
export const MEILLEUR_STATUT = "préfaisable à confirmer";
// Blocages du bilan qui relèvent des étapes 1 et 2 (déjà affichés là) : bilan.mjs, genBlock.
const PREREQUIS_BILAN = new Set(["Plan importé", "Géométrie validée sur la version courante"]);
const GEOMETRIE_OK = new Set(["VALIDATED", "VALIDATED_WITH_RESERVES"]);

const e = (etat, detail = "", manque = null) => ({ etat, detail, manque });
const attente = (n) => e("a_faire", `après l'étape ${n}`);
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Lecture des données d'un niveau (scénarios, variantes, bilan) : null si lisible, sinon l'état « non lu ». */
function nonLu(l) {
  if (!l || !l.charge) return e("inconnu", "lecture en cours");
  if (l.erreur) return e("inconnu", `lecture impossible (${l.erreur})`);
  return null;
}

/** Saisie des usages de la variante lue (dernière variante du niveau) → compteurs, ou { erreur }. */
export function saisieUsages(usages) {
  if (!usages?.variante) return null;
  if (!usages.revision) return { erreur: "révision courante de la variante introuvable" };
  try {
    const st = etatDepuisBase(usages.revision.etat ?? null);
    if (!st?.spaces) return { erreur: "état de la variante illisible" };
    return bilanSaisie(st);
  } catch (x) {
    return { erreur: String(x?.message ?? x) };
  }
}

/**
 * États des 6 étapes pour UN niveau.
 *  plan : true / false / null (inconnu) ; statut : statutNiveau (null = inconnu) ;
 *  lecture : { charge, erreur, bilan, erreurPreparation, selection, generations, variantes, usages: { variante, revision } }.
 */
export function etapesNiveau({ plan = null, statut = null, lecture = null } = {}) {
  const r = {};
  r.plan = plan === null ? e("inconnu", "état du plan non lu") : plan ? e("fait", "plan importé") : e("a_faire", "aucun plan importé");
  // 2. Géométrie
  if (r.plan.etat !== "fait") r.geometrie = r.plan.etat === "inconnu" ? e("inconnu", "état du plan non lu") : attente(1);
  else if (!statut?.geometry) r.geometrie = e("inconnu", "statut de la géométrie non lu");
  else {
    const g = statut.geometry.status;
    r.geometrie = g === "VALIDATED" ? e("fait", "géométrie validée")
      : g === "VALIDATED_WITH_RESERVES" ? e("fait", "géométrie validée avec réserves")
        : g === "REFUSED" ? e("bloque", "validation de la géométrie refusée : corrigez le plan puis validez de nouveau")
          : g === "STALE" ? e("a_faire", "géométrie à revalider (plan modifié)")
            : g === "NONE" ? e("a_faire", "géométrie à valider") : e("inconnu", `statut de la géométrie inconnu (${g})`);
  }
  const geoOk = r.geometrie.etat === "fait";
  const lu = nonLu(lecture);
  // 3. Contraintes et relevé technique : blocages du bilan (aptitude à la découpe), puis validation technique.
  if (!geoOk) r.releve = r.geometrie.etat === "inconnu" ? e("inconnu", "géométrie non lue") : attente(2);
  else if (lu) r.releve = lu;
  else if (lecture.erreurPreparation || !lecture.bilan?.aptitude?.["3A"]) {
    r.releve = e("inconnu", `bilan de préparation non calculable${lecture.erreurPreparation ? ` (${lecture.erreurPreparation})` : ""}`);
  } else {
    const blocages = actionsBlocages({ blocages: (lecture.bilan.aptitude["3A"].blockers || []).filter((b) => !PREREQUIS_BILAN.has(b)),
      preparation: lecture.preparation ?? null, plan: lecture.plan ?? null, noms: lecture.noms ?? null });
    const t = statut.technical?.status;
    r.releve = blocages.length ? { ...e("bloque", blocages.map((b) => b.texte).join(" ; ")), blocages }
      : t === "VALIDATED" || t === "VALIDATED_WITH_RESERVES" ? e("fait", t === "VALIDATED" ? "niveau validé techniquement" : "niveau validé techniquement avec réserves")
        : t === "REFUSED" ? e("bloque", "validation technique refusée : voir les blocages dans l'onglet Plan › Contraintes", "validation_refusee")
          : t === "STALE" ? e("en_cours", "validation technique à refaire (plan modifié) ; sans elle, résultats provisoires", "validation_a_refaire")
            : e("en_cours", "découpe possible ; validation technique à faire (sans elle, résultats provisoires)", t === "NONE" ? "validation_jamais_faite" : null);
  }
  // 4. Découpe : scénario retenu (ou découpe enregistrée par redécoupage).
  const variantesDecoupe = (lecture?.variantes || []).filter((v) => v.origine !== "USAGES");
  if (!geoOk) r.decoupe = r.geometrie.etat === "inconnu" ? e("inconnu", "géométrie non lue") : attente(2);
  else if (lu) r.decoupe = lu;
  else if (lecture.selection) r.decoupe = e("fait", "scénario retenu");
  else if (variantesDecoupe.length) r.decoupe = e("fait", "découpe enregistrée (redécoupage)");
  else if (r.releve.etat === "bloque" && lecture.bilan) r.decoupe = { ...e("bloque", r.releve.detail), blocages: r.releve.blocages || [] };
  else if (r.releve.etat === "inconnu") r.decoupe = e("inconnu", r.releve.detail);
  else {
    const gens = lecture.generations || [];
    const refus = gens[0]?.statut === "REFUSED" ? (gens[0].diagnostics?.reasons || []).join(" ; ") : null;
    r.decoupe = refus !== null ? e("bloque", `dernière recherche refusée${refus ? ` : ${refus}` : ""}`)
      : gens.length ? e("en_cours", "recherche faite, aucun scénario retenu") : e("a_faire", "aucune recherche lancée");
  }
  // 5. Usages : saisie de la dernière variante du niveau.
  if (r.decoupe.etat !== "fait") r.usages = r.decoupe.etat === "inconnu" ? e("inconnu", "découpe non lue") : attente(4);
  else {
    const s = saisieUsages(lecture.usages);
    if (!s) r.usages = e("a_faire", "aucune variante : créez une copie de travail du scénario retenu", "sans_variante");
    else if (s.erreur) r.usages = e("inconnu", `usages non lus (${s.erreur})`);
    else if (!s.total) r.usages = e("a_faire", "aucune pièce dans la variante");
    else {
      const reste = [s.inconnus && `${pluriel(s.inconnus, "pièce")} sans usage`, s.proposes && `${pluriel(s.proposes, "usage")} proposé(s) à confirmer`,
        s.a_revoir && `${pluriel(s.a_revoir, "usage")} à revoir`].filter(Boolean);
      r.usages = reste.length ? e(s.inconnus === s.total ? "a_faire" : "en_cours", reste.join(", ")) : e("fait", `${pluriel(s.total, "pièce")}, usages confirmés`);
    }
  }
  // 6. Export : jamais « fait » (aucun export n'est enregistré).
  r.export = r.usages.etat === "fait" ? e("a_faire", "export disponible") : r.usages.etat === "inconnu" ? e("inconnu", "usages non lus") : attente(5);
  return r;
}

// État d'une étape sur l'ensemble des niveaux.
function regrouper(parNiveau, cle, multi) {
  const liste = parNiveau.map(({ niveau, etapes }) => ({ niveau, ...etapes[cle] }));
  const faits = liste.filter((x) => x.etat === "fait").length;
  const premier = (etat) => liste.find((x) => x.etat === etat);
  const avec = (x) => (multi ? `${x.niveau.libelle} : ${x.detail}` : x.detail);
  const compte = multi ? `${faits} niveau${faits > 1 ? "x" : ""} sur ${liste.length}` : "";
  let etat; let detail;
  if (faits === liste.length) { etat = "fait"; detail = multi ? `${compte}` : liste[0].detail; }
  else if (premier("bloque")) { etat = "bloque"; detail = avec(premier("bloque")); }
  else if (premier("inconnu")) { etat = "inconnu"; detail = avec(premier("inconnu")); }
  else if (faits || premier("en_cours")) { etat = "en_cours"; detail = avec(liste.find((x) => x.etat !== "fait")); }
  else { etat = "a_faire"; detail = avec(liste[0]); }
  // Niveau où agir : le premier en retard (bloqué, non lu, puis l'ordre des niveaux).
  const retard = premier("bloque") || premier("inconnu") || liste.find((x) => x.etat !== "fait") || null;
  return { etat, detail, compte, faits, total: liste.length, niveauId: retard ? retard.niveau.id : null, niveauLibelle: retard ? retard.niveau.libelle : null,
    manque: retard?.manque ?? null,
    blocages: etat === "bloque" ? premier("bloque").blocages || [] : [],
    niveaux: liste.map((x) => ({ id: x.niveau.id, libelle: x.niveau.libelle, etat: x.etat, detail: x.detail })) };
}

// Texte du bouton « Étape suivante » selon l'étape, son état et ce qui manque.
const ACTION = {
  plan: () => "Importer le relevé", geometrie: () => "Valider la géométrie",
  releve: (etat, manque) => (manque === "validation_jamais_faite" ? "Valider techniquement le niveau"
    : manque === "validation_refusee" ? "Voir le refus de la validation technique"
      : etat === "bloque" ? "Lever le blocage" : "Compléter et valider les contraintes"),
  decoupe: (etat) => (etat === "en_cours" ? "Retenir un scénario" : etat === "bloque" ? "Revoir les paramètres et relancer la recherche" : "Lancer la recherche de découpe"),
  usages: () => "Affecter les usages des pièces", export: () => "Exporter l'étude",
};

/**
 * Avancement d'une étude.
 *  niveaux : { charge, liste, erreur } ; plans : { charge, parNiveau, erreur } ; statuts : { charge, parNiveau, erreur } ;
 *  lectures : { [niveauId]: lecture } (voir etapesNiveau).
 * → { vide, accueil, etapes: [{ cle, numero, libelle, court, etat, libelleEtat, ton, detail, compte, niveauId, niveaux, cible,
 *       blocages: [{ texte, action: { cle, libelle, aide, cible, demande } | null }] }],
 *     suivante: { cle, numero, libelle, etat, manque, texte, detail, cible: { onglet, vuePlan, niveauId, action, demande? } } | null, synthese }.
 *  cible.action : élément(s) d'action à atteindre à l'arrivée (ciblesAction.mjs).
 */
export function avancementEtude({ niveaux = {}, plans = {}, statuts = {}, lectures = {} } = {}) {
  const habiller = (et, x) => ({ ...et, ...x, libelleEtat: ETATS_ETAPE[x.etat].libelle, ton: ETATS_ETAPE[x.etat].ton,
    cible: { ...et.cible, niveauId: x.niveauId ?? null, action: ciblesEtape(et.cible.onglet === "niveaux" ? "niveaux" : et.cle, x.etat, x.manque ?? null) } });
  if (!niveaux.charge || niveaux.erreur) {
    const detail = niveaux.erreur ? `niveaux illisibles (${niveaux.erreur})` : "lecture des niveaux en cours";
    const etapes = ETAPES_AVANCEMENT.map((et) => habiller(et, { etat: "inconnu", detail, compte: "", niveauId: null, niveaux: [] }));
    return { vide: false, accueil: null, etapes, suivante: null, synthese: "avancement non lu" };
  }
  const liste = niveaux.liste || [];
  if (!liste.length) {
    const etapes = ETAPES_AVANCEMENT.map((et, i) => habiller(i === 0 ? { ...et, cible: { onglet: "niveaux", vuePlan: null } } : et,
      { etat: "a_faire", detail: i === 0 ? "aucun niveau dans l'étude" : `après l'étape ${i}`, compte: "", niveauId: null, niveaux: [] }));
    return { vide: true, accueil: ACCUEIL_ETUDE_VIDE, etapes, synthese: "étude vide",
      suivante: { cle: "plan", numero: 1, libelle: etapes[0].libelle, etat: "a_faire", texte: "Ajouter le bâtiment et ses niveaux", detail: etapes[0].detail,
        cible: { onglet: "niveaux", vuePlan: null, niveauId: null, action: ciblesEtape("niveaux") } } };
  }
  const plansLus = plans.charge && !plans.erreur;
  const statutsLus = statuts.charge && !statuts.erreur;
  const parNiveau = liste.map((n) => ({
    niveau: n,
    etapes: etapesNiveau({ plan: plansLus ? !!plans.parNiveau?.[n.id] : null, statut: statutsLus ? statuts.parNiveau?.[n.id] ?? null : null, lecture: lectures[n.id] ?? null }),
  }));
  const multi = liste.length > 1;
  const etapes = ETAPES_AVANCEMENT.map((et) => habiller(et, regrouper(parNiveau, et.cle, multi)));
  const s = etapes.find((x) => x.etat !== "fait") || null;
  // Étape bloquée avec une action connue : le bouton mène à l'action du premier blocage.
  const action = s?.etat === "bloque" ? (s.blocages || []).find((b) => b.action)?.action ?? null : null;
  const suivante = s && { cle: s.cle, numero: s.numero, libelle: s.libelle, etat: s.etat, detail: s.detail, manque: s.manque ?? null,
    cible: action ? { ...action.cible, niveauId: s.niveauId, demande: action.demande } : s.cible,
    texte: s.etat === "inconnu" ? `Vérifier : ${s.libelle}` : `${action ? action.libelle : ACTION[s.cle](s.etat, s.manque)}${multi && s.niveauLibelle ? ` (${s.niveauLibelle})` : ""}` };
  const avantExport = etapes.filter((x) => x.cle !== "export");
  const synthese = avantExport.every((x) => x.etat === "fait") ? `au mieux ${MEILLEUR_STATUT}` : `étape ${s.numero} sur ${etapes.length}`;
  return { vide: false, accueil: null, etapes, suivante, synthese };
}
