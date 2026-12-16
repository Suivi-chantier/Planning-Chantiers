// src/Invest/pretPlanDecoupe.mjs — indicateur « Prêt pour Plan et Découpe » de
// la visite terrain d'un bien (projet docs/projets/visite-terrain-plan-decoupe.md,
// tâche 4).
//
// Question posée : la visite a-t-elle recueilli ce dont Profero Plan a besoin
// pour lancer une découpe, et que manque-t-il encore ? Réponse calculée avec
// LES MÊMES CRITÈRES que le bilan de préparation de Profero Plan
// (src/Division/releve/bilan.mjs, bilanPreparation) et le rapport de préparation
// du générateur (src/Division/generateur/preparation.mjs, preparer).
//
// COMMENT
//  • bilanPreparation est appelé TEL QUEL, une fois par niveau du relevé laser,
//    avec les fiches du relevé technique de la visite (fichesProferoPlan : même
//    forme { code: { value, status } } que les fiches de Profero Plan), la
//    hauteur sous plafond MESURÉE du niveau (null sinon, jamais la valeur par
//    défaut d'iMapper) et `plan: null` : la visite n'a pas de plan géométrique
//    validé, et on n'en fabrique pas.
//  • Les champs A–F indispensables (essential_for) et leur état viennent
//    directement de la sortie du bilan : aucune copie de la liste ici.
//      KNOWN → acquis ; TO_CONFIRM → réserve ; UNKNOWN → manque.
//  • Les contrôles « plan » du bilan (items kind:"plan") portent sur des
//    éléments que Profero Plan lit sur son plan. Ici, chacun est relié
//    explicitement à ce que la visite peut fournir (table CONTROLES_VISITE
//    ci-dessous, avec la ligne correspondante de bilan.mjs / preparation.mjs) :
//      - plan importé          → relevé laser : niveau avec DXF iMapper lu et pièces ;
//      - hauteur sous plafond  → relevé laser : HSP mesurée par niveau ;
//      - entrée, chutes EU/EV, fenêtres, arrivée d'eau, tableau électrique,
//        ventilation → photo technique (`tech_*`). Une photo est une
//        OBSERVATION, pas une confirmation : l'élément reste à placer et à
//        confirmer sur le plan dans Profero Plan.
//    Un contrôle indispensable du bilan (essential_for non vide) sans preuve
//    dans la visite → manque ; un contrôle non indispensable → réserve.
//  • Les contrôles qui ne relèvent que de Profero Plan (géométrie validée,
//    passages intérieurs, altitude, épaisseur de plancher, rattachement des
//    niveaux, nature des murs sur le plan, et le placement / la confirmation
//    des éléments photographiés) sont listés « à faire dans Profero Plan » :
//    ils ne sont PAS des manques de la visite et ne bloquent jamais
//    « Prêt côté visite ». Tout contrôle « plan » que le bilan ajouterait un
//    jour, non relié ici, tombe automatiquement dans cette liste.
//
// NIVEAUX (du plus bas au plus haut)
//  • pas_pret            : un manque BLOQUANT au sens de Profero Plan (aptitude
//                          NOT_READY) : aucun plan iMapper avec pièces (« Plan
//                          importé », NO_ROOMS) ou aucune entrée photographiée
//                          (NO_ENTRANCE_MSG : aucune découpe ne peut aboutir) ;
//  • partiel             : d'autres manques (champ indispensable inconnu,
//                          hauteur non mesurée, niveau sans DXF, photo
//                          indispensable absente) ;
//  • pret_avec_reserves  : aucun manque, mais des réserves (champ indispensable
//                          « à confirmer », élément utile non photographié) ;
//  • pret                : « prêt côté visite » — la visite a tout ce qu'il
//                          faut ; la liste « à faire dans Profero Plan » reste
//                          affichée (entrée à confirmer sur le plan en tête).
//  Une impossibilité reste visible : jamais « prêt » si un élément
//  indispensable est inconnu.
//
// Affichage seulement : rien n'est enregistré en base. Recalculé à chaque
// changement de l'écran.
//
// Module PUR : aucun accès Supabase, aucun React, aucune horloge, aucun effet
// de bord. Façade : pretPlanDecoupe.js. Couvert par
// scripts/verif-invest-pret-plan-decoupe.mjs.

import { bilanPreparation, NO_ENTRANCE_MSG } from "../Division/releve/bilan.mjs";
import { GENERATION_LIBELLE } from "../Division/ecrans/releve/ecranReleve.mjs";
import { normaliserReleveTechnique, fichesProferoPlan, NIVEAU_TOUS } from "./releveTechniqueVisite.mjs";
import { normaliserReleveLaser, HSP_MESUREE } from "./releveLaserVisite.mjs";
import { comptePhotosParPoint, POINTS_PHOTO_TECHNIQUES } from "./visiteTerrainPhotos.mjs";

export { NO_ENTRANCE_MSG };

export const NIVEAUX_PRET = Object.freeze(["pas_pret", "partiel", "pret_avec_reserves", "pret"]);
export const LIBELLE_PRET = Object.freeze({
  pas_pret: "Pas prêt",
  partiel: "Partiel",
  pret_avec_reserves: "Prêt avec réserves",
  pret: "Prêt côté visite",
});
export const MODES_DECOUPE = Object.freeze(["3A", "3B", "USAGES"]);

/**
 * Contrôles « plan » du bilan reliés à une photo technique de la visite.
 * cle = clé du contrôle dans bilanPreparation (checks, bilan.mjs l. 60-78) ;
 * photo = point photo (POINTS_PHOTO_TECHNIQUES, même type de contrainte Profero Plan).
 */
export const CONTROLES_PHOTO = Object.freeze([
  // bilan.mjs l. 69 « Entrée du niveau confirmée » [3A, 3B] ; preparation.mjs l. 248 NO_ENTRANCE ;
  // bilan.mjs l. 114 genBlock NO_ENTRANCE_MSG → bloquant.
  Object.freeze({ cle: "entrance", photo: "tech_entree", contrainte: "ENTRANCE", bloquant: true,
    a_faire: `Entrée photographiée, à confirmer sur le plan dans Profero Plan : tant qu'elle ne l'est pas, Profero Plan indique « ${NO_ENTRANCE_MSG} »` }),
  // bilan.mjs l. 72 « Chute EU/EV confirmée » [PRO-002] ; preparation.mjs l. 253 NO_SOIL_STACK.
  Object.freeze({ cle: "stacks", photo: "tech_chutes_eu_ev", contrainte: "SOIL_STACK", bloquant: false,
    a_faire: "Chutes EU/EV photographiées : à placer et confirmer sur le plan" }),
  // bilan.mjs l. 71 « Fenêtres confirmées » [PRO-003] ; preparation.mjs l. 254 NO_WINDOW.
  Object.freeze({ cle: "windows", photo: "tech_facades_fenetres", contrainte: "WINDOW", bloquant: false,
    a_faire: "Fenêtres photographiées : à placer et confirmer sur le plan" }),
  // bilan.mjs l. 73 « Arrivée générale EF confirmée » [] (utile, non indispensable).
  Object.freeze({ cle: "water_main", photo: "tech_arrivee_eau", contrainte: "WATER_SUPPLY", bloquant: false,
    a_faire: "Arrivée d'eau photographiée : à placer sur le plan" }),
  // bilan.mjs l. 76 « Tableau électrique localisé » [] (utile, non indispensable).
  Object.freeze({ cle: "panel", photo: "tech_tableau_electrique", contrainte: "ELECTRICAL", bloquant: false,
    a_faire: "Tableau électrique photographié : à placer sur le plan" }),
  // bilan.mjs l. 77 « Ventilation localisée » [] (utile, non indispensable).
  Object.freeze({ cle: "ventilation", photo: "tech_ventilation", contrainte: "VENTILATION", bloquant: false,
    a_faire: "Ventilation photographiée : à placer sur le plan" }),
]);

/** Contrôles « plan » du bilan traités côté visite (le reste = à faire dans Profero Plan). */
export const CONTROLES_VISITE = Object.freeze([
  "plan",    // bilan.mjs l. 61 « Plan importé » ; preparation.mjs l. 109 NO_ROOMS → relevé laser
  "ceiling", // bilan.mjs l. 64 « Hauteur sous plafond du niveau » ; preparation.mjs l. 256 HEIGHTS_UNKNOWN → HSP mesurée
  ...CONTROLES_PHOTO.map((c) => c.cle),
]);

// bilan.mjs l. 67 (« Nature structurelle des murs », calculé seulement quand un plan existe) et
// l. 117 (« Aucun mur qualifié » : limite du redécoupage) ; preparation.mjs l. 260 WALLS_UNKNOWN.
const A_FAIRE_MURS = Object.freeze({ code: "plan_walls",
  texte: "Qualifier les murs sur le plan (porteur / non porteur) : sans cela, toute ouverture ou suppression de mur sera bloquée" });

const estObjet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const libelleStatutChamp = (s) => (s === "TO_CONFIRM" ? "à confirmer" : "inconnu");
const libellePhoto = (cle) => POINTS_PHOTO_TECHNIQUES.find((p) => p.cle === cle)?.libelle ?? cle;
const nomNiveau = (n, i) => (n.libelle && n.libelle.trim()) || `niveau ${i + 1}`;
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/**
 * Indicateur « Prêt pour Plan et Découpe » d'une visite.
 * @param {object} modeVisite visite_data.mode_visite_terrain (ou l'état de l'écran) ; absent = visite vide
 * @returns {{ niveau, libelle, phrase, manques, reserves, acquis, a_faire_plan, par_mode }}
 *   manques / reserves : [{ code, texte, ou, pour, bloquant? }] ; acquis : [{ code, texte }] ;
 *   a_faire_plan : [{ code, texte }] ; par_mode : { 3A|3B|USAGES: { libelle, manques, reserves } }.
 */
export function pretPourPlanDecoupe(modeVisite) {
  const mv = estObjet(modeVisite) ? modeVisite : {};
  const releve = normaliserReleveTechnique(mv.releve_technique);
  const laser = normaliserReleveLaser(mv.releve_laser);
  const photos = comptePhotosParPoint(mv.photos);
  const fiches = fichesProferoPlan(releve, NIVEAU_TOUS);
  const ficheBatiment = { data: fiches.batiment };
  const ficheNiveau = { data: fiches.niveau };

  // Un bilan Profero Plan par niveau relevé ; sans niveau, un bilan « bien entier ».
  const niveaux = laser.niveaux.length ? laser.niveaux : [null];
  const bilans = niveaux.map((n, i) => bilanPreparation({
    niveau: {
      id: n ? n.id : "visite", label: n ? nomNiveau(n, i) : "bien",
      elevation_m: null, floor_thickness_m: null,
      // HSP : seulement une mesure. Jamais HSP_DEFAUT (bilan.mjs l. 64 : null = inconnue).
      ceiling_height_m: n && n.hsp_statut === HSP_MESUREE ? n.hsp_m : null,
    },
    nbNiveaux: niveaux.length,
    ficheNiveau, ficheBatiment,
    plan: null, // aucun plan géométrique dans la visite : on n'en fabrique pas
  }));
  const items = (b) => b.sections.flatMap((s) => s.items.map((it) => ({ ...it, section: s.key, titre: s.title })));
  const items0 = items(bilans[0]);
  const controle = (cle) => items0.find((it) => it.kind === "plan" && it.key === cle) || null;

  const manques = [];
  const reserves = [];
  const acquis = [];
  const aFaire = [];

  // ── 1. Plan importé (bilan.mjs l. 61 ; preparation.mjs l. 109 NO_ROOMS) ─────────────────
  const essPlan = [...(controle("plan")?.essential_for || [])];
  const avecPieces = laser.niveaux.filter((n) => n.synthese && n.synthese.nb_pieces > 0);
  if (!laser.niveaux.length) {
    manques.push({ code: "plan", texte: "Aucun plan iMapper déposé", ou: "Relevé laser → Ajouter un niveau, puis déposer le DXF", pour: essPlan, bloquant: true });
  } else {
    laser.niveaux.forEach((n, i) => {
      const nom = nomNiveau(n, i);
      if (n.synthese && n.synthese.nb_pieces > 0) {
        acquis.push({ code: `plan_${n.id}`, texte: `Plan iMapper du niveau ${nom} : ${pluriel(n.synthese.nb_pieces, "pièce")}` });
      } else if (n.fichiers.dxf) {
        manques.push({ code: `plan_${n.id}`, texte: "Plan DXF sans pièce lisible", ou: `Relevé laser → niveau ${nom} : réexporter le DXF depuis iMapper`, pour: essPlan, bloquant: !avecPieces.length });
      } else {
        manques.push({ code: `plan_${n.id}`, texte: "Plan DXF non déposé", ou: `Relevé laser → niveau ${nom}`, pour: essPlan, bloquant: !avecPieces.length });
      }
    });
  }

  // ── 2. Hauteur sous plafond par niveau (bilan.mjs l. 64 ; preparation.mjs l. 256) ───────
  if (!laser.niveaux.length) {
    manques.push({ code: "ceiling", texte: "Hauteur sous plafond : aucun niveau relevé", ou: "Relevé laser → Ajouter un niveau, puis saisir la hauteur mesurée",
      pour: [...(controle("ceiling")?.essential_for || [])] });
  } else {
    laser.niveaux.forEach((n, i) => {
      const it = items(bilans[i]).find((x) => x.kind === "plan" && x.key === "ceiling");
      const nom = nomNiveau(n, i);
      if (it && it.status === "KNOWN") acquis.push({ code: `ceiling_${n.id}`, texte: `Hauteur sous plafond du niveau ${nom} mesurée` });
      else manques.push({ code: `ceiling_${n.id}`, texte: "Hauteur sous plafond non mesurée", ou: `Relevé laser → niveau ${nom}`, pour: [...(it?.essential_for || [])] });
    });
  }

  // ── 3. Champs A–F indispensables (bilan.mjs l. 83-87 et 96-98 : essential_for du catalogue) ──
  for (const it of items0) {
    if (it.kind !== "field" || !it.essential_for.length) continue;
    const ligne = { code: `champ_${it.key}`, texte: `${it.label} : ${libelleStatutChamp(it.status)}`, ou: `Relevé technique → Rubrique ${it.section}`, pour: [...it.essential_for] };
    if (it.status === "KNOWN") acquis.push({ code: ligne.code, texte: it.label });
    else if (it.status === "TO_CONFIRM") reserves.push(ligne);
    else manques.push(ligne);
  }

  // ── 4. Éléments localisés : photo technique = observation (bilan.mjs l. 69-77) ──────────
  for (const c of CONTROLES_PHOTO) {
    const it = controle(c.cle);
    if (!it) continue; // contrôle retiré du bilan : rien à exiger
    const ess = [...it.essential_for];
    const ou = `Photos techniques → ${libellePhoto(c.photo)}`;
    if (photos[c.photo] > 0) {
      acquis.push({ code: `photo_${c.cle}`, texte: `${libellePhoto(c.photo)} : photographié(e)` });
      aFaire.push({ code: `plan_${c.cle}`, texte: c.a_faire });
    } else if (ess.length) {
      manques.push({ code: `photo_${c.cle}`, texte: `${libellePhoto(c.photo)} : pas de photo`, ou, pour: ess, bloquant: c.bloquant });
      aFaire.push({ code: `plan_${c.cle}`, texte: `${libellePhoto(c.photo)} : à placer et confirmer sur le plan` });
    } else {
      reserves.push({ code: `photo_${c.cle}`, texte: `${libellePhoto(c.photo)} : pas de photo (utile, non indispensable pour Profero Plan)`, ou, pour: ess });
      aFaire.push({ code: `plan_${c.cle}`, texte: `${libellePhoto(c.photo)} : à placer sur le plan` });
    }
  }

  // ── 5. Ce que seul Profero Plan peut faire (autres contrôles « plan » du bilan) ──────────
  const vus = new Set();
  for (const b of bilans) {
    for (const it of items(b)) {
      if (it.kind !== "plan" || CONTROLES_VISITE.includes(it.key) || vus.has(it.key)) continue;
      vus.add(it.key);
      aFaire.push({ code: `plan_${it.key}`, texte: it.label });
    }
  }
  aFaire.push({ ...A_FAIRE_MURS });

  // ── Niveau ────────────────────────────────────────────────────────────────────────────
  const bloquants = manques.filter((m) => m.bloquant);
  const niveau = bloquants.length ? "pas_pret" : manques.length ? "partiel" : reserves.length ? "pret_avec_reserves" : "pret";
  // Résumé court de ce qui restera à faire dans Profero Plan (l'entrée d'abord : sans elle, rien n'aboutit).
  const courts = ["confirmer l'entrée sur le plan", "placer les éléments techniques sur le plan",
    ...aFaire.filter((a) => !a.code.startsWith("plan_") || !CONTROLES_PHOTO.some((c) => a.code === `plan_${c.cle}`))
      .filter((a) => a.code !== A_FAIRE_MURS.code).map((a) => a.texte.charAt(0).toLowerCase() + a.texte.slice(1)),
    "qualifier les murs porteurs"];
  const resteAFaire = courts.join(", ");
  const autres = manques.length - bloquants.length;
  const phrase = {
    pas_pret: `Profero Plan ne pourra pas lancer de découpe : ${bloquants.map((m) => m.texte).join(" ; ")}.`
      + (autres === 1 ? " Un autre élément manque aussi." : autres > 1 ? ` ${autres} autres éléments manquent aussi.` : ""),
    partiel: `Il manque encore ${pluriel(manques.length, "élément")} avant de pouvoir lancer une découpe.`,
    pret_avec_reserves: `La visite a l'essentiel ; ${pluriel(reserves.length, "point")} à confirmer. Restera à valider dans Profero Plan : ${resteAFaire}.`,
    pret: `La visite a tout ce qu'il faut ; restera à valider dans Profero Plan : ${resteAFaire}.`,
  }[niveau];

  const par_mode = Object.fromEntries(MODES_DECOUPE.map((m) => [m, {
    libelle: GENERATION_LIBELLE[m] || m,
    manques: manques.filter((x) => x.pour.includes(m)).length,
    reserves: reserves.filter((x) => x.pour.includes(m)).length,
  }]));

  return { niveau, libelle: LIBELLE_PRET[niveau], phrase, manques, reserves, acquis, a_faire_plan: aFaire, par_mode };
}
