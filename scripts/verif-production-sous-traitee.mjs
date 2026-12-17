// Vérification de la tâche 1 du projet « Production sous-traitée à part »
// (docs/projets/production-sous-traitee-a-part.md) : le module pur
// src/Renovation/productionSousTraiteeV1.mjs.
//
// Exemple issu des tests, données fictives : chantiers, relevés, montants et
// heures sont inventés pour le calcul.
//
//   - nos équipes + sous-traitance = total, au centime ;
//   - critère : la marque « chantier_sous_traite » du relevé de FIN, pas le
//     réglage actuel du chantier ;
//   - production inconnue → part inconnue (null), jamais 0 € ;
//   - chantier sans relevé de fin → nature inconnue, parts inconnues s'il a produit ;
//   - 0 € de sous-traitance seulement quand c'est vrai ;
//   - € par heure calculé sur nos équipes seulement ;
//   - le module ne recalcule rien : il range les montants reçus, et branché
//     sur productionSemaineV1 il redonne le même total au centime ;
//   - module pur (aucun Supabase, aucune horloge), façade .js, une seule explication ;
//   - tâche 2a — Validation fin de journée, tuile « Argent produit · semaine » :
//     total inchangé au centime, ligne « dont nos équipes / dont sous-traitance »
//     venue du module, explication unique en info-bulle, `warnings` chargé
//     avec les relevés de la semaine ; ligne absente seulement quand la
//     sous-traitance vaut 0 € avec certitude (aucun chantier sous-traité).
//   - tâche 2b — Validation fin de journée, la journée : case « Sous-traitance
//     du jour » à côté de l'argent produit du jour, qui reste celui de nos
//     équipes au centime ; chantiers sous-traités lus dans les relevés du jour
//     (marque du relevé), montant par productionJourneeV1 ; affichée seulement
//     si un sous-traité a avancé ; inconnu écrit « inconnue », jamais 0 € ;
//     premier relevé sans relevé de départ → « pas de relevé de départ ».
//   - tâche 3a — Bilan de période (écran) et bloc « Bilan de la semaine
//     passée » : tuile « Production de la période » = total du bandeau
//     inchangé au centime + ligne « dont » du module ; € produits / h de nos
//     équipes (même calcul que le bandeau, sans les sous-traités) ; tuiles
//     strictement identiques sans chantier sous-traité ; bandeau (PDF,
//     notification) non modifié ; relevé de fin sans `warnings` → inconnu ;
//     mention « sous-traité » sur la ligne du chantier.
//   - tâche 3b — PDF du Bilan (direction et détaillé) et notification
//     « Synthèse de la semaine » (D3) : même séparation (separerProductionBilanV1),
//     mêmes textes que l'écran (tuilesBandeauBilanV1, texteDont), € / h de nos
//     équipes ; PDF et notification identiques au caractère près sans chantier
//     sous-traité ; le cron lit `warnings` ; relevé sans `warnings` → inconnue.
//   - tâche 4a — Planning semaine : la case « Argent produit · semaine » et
//     celle de la Validation donnent le même chiffre, la même ligne « dont »
//     et la même explication pour les mêmes données (complementSemaineSousTraitanceV1) ;
//     pastille « Sous-traitance » du jour = textes de la case de la Validation ;
//     « Réel » du jour et « Argent prévu » inchangés ; `warnings` lu par le hook.
//
//   node scripts/verif-production-sous-traitee.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  separerProductionSousTraiteeV1, joindreRelevesFinV1, natureProductionReleveV1,
  EXPLICATION_PRODUCTION_SOUS_TRAITEE, NATURE_NOS_EQUIPES, NATURE_SOUS_TRAITANCE,
} from "../src/Renovation/productionSousTraiteeV1.mjs";
import { productionSemaineV1 } from "../src/Renovation/productionJourneeV1.mjs";
import { CODE_RELEVE_SOUS_TRAITE } from "../src/chantierFinance.mjs";
import { separerProductionSemaineV1, afficherLigneDontV1, arrondisRecomposesV1, sousTraitanceJourneeV1, EXPLICATION_SOUS_TRAITANCE_JOUR } from "../src/Renovation/productionSousTraiteeV1.mjs";
import { tuilesValidationJournee } from "../src/Renovation/accueilValidation.mjs";
import { EXPLICATION_PRODUCTION_SEMAINE, fmtEurJour, productionJourneeV1 } from "../src/Renovation/productionJourneeV1.mjs";

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; };
const egal = (a, b, msg) => { assert.equal(a, b, msg); nb++; };
const lire = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const MARQUE = [{ code: CODE_RELEVE_SOUS_TRAITE, gravite: "info", montant_sous_traite_ht: 9000 }];
const rel = (chantier_id, date_releve, production_cumulee, warnings = [], extra = {}) =>
  ({ chantier_id, date_releve, avancement: 50, production_cumulee, warnings, ...extra });

// ── 1. Nature d'un relevé ────────────────────────────────────────────────────
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, MARQUE)), NATURE_SOUS_TRAITANCE, "marque → sous-traitance");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, [])), NATURE_NOS_EQUIPES, "sans marque → nos équipes");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, null)), NATURE_NOS_EQUIPES, "warnings absent → nos équipes");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, [{ code: "autre" }])), NATURE_NOS_EQUIPES, "autre avertissement → nos équipes");
egal(natureProductionReleveV1(null), null, "pas de relevé → nature inconnue");

// ── 2. Séparation simple, somme au centime ──────────────────────────────────
{
  const r = separerProductionSousTraiteeV1({
    lignes: [
      { chantierId: "A", nom: "Chantier fictif A", montant: 1234.56, releveFin: rel("A", "2026-01-09", 0) },
      { chantierId: "B", nom: "Chantier fictif B", montant: 0.1, releveFin: rel("B", "2026-01-09", 0) },
      { chantierId: "S", nom: "Sous-traité fictif S", montant: 0.2, releveFin: rel("S", "2026-01-09", 0, MARQUE) },
      { chantierId: "T", nom: "Sous-traité fictif T", montant: 10404, releveFin: rel("T", "2026-01-09", 0, MARQUE) },
    ],
    heuresNosEquipes: 10,
  });
  egal(r.total.montant, 11638.86, "total");
  egal(r.nosEquipes.montant, 1234.66, "nos équipes");
  egal(r.sousTraitance.montant, 10404.2, "sous-traitance");
  egal(Math.round((r.nosEquipes.montant + r.sousTraitance.montant) * 100), Math.round(r.total.montant * 100), "équipes + sous-traitance = total au centime");
  egal(r.eurParHeureNosEquipes, 123.47, "€ / h sur nos équipes seulement (1 234,66 ÷ 10)");
  egal(r.sousTraitance.chantiers.map(c => c.chantierId).join(","), "S,T", "détail des chantiers sous-traités");
  egal(r.nosEquipes.nbChantiers, 2, "deux chantiers d'équipe");
  egal(r.explication, EXPLICATION_PRODUCTION_SOUS_TRAITEE, "même explication rendue");
  ok(/dont nos équipes 1 235 € · dont sous-traitance 10 404 €/.test(r.texteDont.replace(/\u202f|\u00a0/g, " ")), `texte « dont » : ${r.texteDont}`);
  ok(r.texteSousTraitanceChantiers.includes("Sous-traité fictif T"), "texte des chantiers sous-traités");
}

// ── 3. Critère = relevé de fin, pas le réglage du chantier ──────────────────
{
  // Un chantier passé en sous-traitance après la période : réglage actuel
  // « sous-traité » mais relevé de fin sans marque → reste à nos équipes.
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 500, sous_traite: true, mode_execution: "sous_traite", releveFin: rel("A", "2026-01-09", 0) },
  ] });
  egal(r.nosEquipes.montant, 500, "le réglage actuel ne réécrit pas le passé");
  egal(r.sousTraitance.montant, 0, "0 € de sous-traitance : vrai, tous les chantiers sont classés");
}

// ── 4. Production inconnue : jamais 0 € ─────────────────────────────────────
{
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "S", montant: null, releveFin: rel("S", "2026-01-09", null, MARQUE) },
  ], heuresNosEquipes: 3 });
  egal(r.sousTraitance.montant, null, "sous-traitance inconnue, pas 0 €");
  egal(r.total.montant, null, "total inconnu");
  egal(r.total.montantConnu, 300, "montant connu gardé pour « total incomplet »");
  egal(r.nosEquipes.montant, 300, "nos équipes reste connu (chantier classé)");
  egal(r.eurParHeureNosEquipes, 100, "€ / h équipes reste calculable");
  ok(r.texteDont.includes("dont sous-traitance inconnue"), `texte : ${r.texteDont}`);
  ok(r.texteSousTraitanceChantiers.includes("production inconnue"), "chantier inconnu nommé");
}

// ── 5. Chantier sans relevé de fin : nature inconnue ────────────────────────
{
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "X", montant: 50, releveFin: null },
  ], heuresNosEquipes: 3 });
  egal(r.total.montant, 350, "le total reste juste");
  egal(r.nosEquipes.montant, null, "nos équipes inconnu : X peut en faire partie");
  egal(r.sousTraitance.montant, null, "sous-traitance inconnue : X peut en faire partie");
  egal(r.eurParHeureNosEquipes, null, "€ / h équipes inconnu, jamais un ratio faux");
  egal(r.natureInconnue.nbChantiers, 1, "chantier rangé à part");
  ok(r.texteDont.includes("sans relevé"), "impossibilité visible dans le texte");
  const r0 = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "X", montant: 0, releveFin: null },
  ] });
  egal(r0.nosEquipes.montant, 300, "nature inconnue à 0 € : ne change rien");
  egal(r0.sousTraitance.montant, 0, "et la sous-traitance reste 0 €");
}

// ── 6. Cas limites ──────────────────────────────────────────────────────────
{
  const v = separerProductionSousTraiteeV1({ lignes: [] });
  egal(v.total.montant, 0, "aucune ligne → 0 €");
  egal(v.eurParHeureNosEquipes, null, "sans heures → pas de € / h");
  const h0 = separerProductionSousTraiteeV1({ lignes: [{ chantierId: "A", montant: 10, releveFin: rel("A", "2026-01-09", 0) }], heuresNosEquipes: 0 });
  egal(h0.eurParHeureNosEquipes, null, "0 heure → pas de € / h (jamais une division par zéro)");
  const neg = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "S", montant: -120.5, releveFin: rel("S", "2026-01-09", 0, MARQUE) },
    { chantierId: "A", montant: 20, releveFin: rel("A", "2026-01-09", 0) },
  ] });
  egal(neg.sousTraitance.montant, -120.5, "correction négative gardée telle quelle");
  egal(neg.total.montant, -100.5, "total avec correction");
  const sansId = separerProductionSousTraiteeV1({ lignes: [{ montant: 99 }, null] });
  egal(sansId.total.nbChantiers, 0, "ligne sans chantier ignorée");
}

// ── 7. Branché sur productionSemaineV1 : aucun recalcul, même total ─────────
{
  // Semaine fictive 2026-W02 (lundi 05/01 → vendredi 09/01), départ = dimanche 04/01.
  const chantiers = [{ id: "A", nom: "Chantier fictif A", statut: "en_cours" }, { id: "S", nom: "Sous-traité fictif S", statut: "en_cours" }];
  const releves = [
    rel("A", "2026-01-02", 1000), rel("A", "2026-01-09", 1850.35),
    rel("S", "2026-01-02", 0), rel("S", "2026-01-07", 5000.1, MARQUE), rel("S", "2026-01-09", 7200.4, MARQUE),
  ];
  const sem = productionSemaineV1({ date: "2026-01-09", releves, chantiers });
  const lignes = joindreRelevesFinV1({ lignes: Object.values(sem.parChantier), releves, dateFin: sem.dateFin });
  egal(lignes.find(l => l.chantierId === "S").releveFin.date_releve, "2026-01-09", "relevé de fin = dernier au plus tard à la fin de semaine");
  const r = separerProductionSousTraiteeV1({ lignes, heuresNosEquipes: 7 });
  egal(r.total.montant, sem.total, "total identique au centime à productionSemaineV1");
  egal(r.sousTraitance.montant, 7200.4, "part sous-traitée = production du chantier marqué");
  egal(r.nosEquipes.montant, 850.35, "nos équipes = total − sous-traitance");
  egal(r.eurParHeureNosEquipes, 121.48, "€ / h nos équipes");
  egal(lignes.find(l => l.chantierId === "A").montant, sem.parChantier.A.montant, "montant par chantier non modifié");
}

// ── 8. Module pur, façade, explication unique ───────────────────────────────
{
  const src = lire("src/Renovation/productionSousTraiteeV1.mjs");
  const code = src.split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  ok(!/supabase/i.test(code), "aucun accès Supabase");
  ok(!/new Date|Date\.now|performance\.now/.test(code), "aucune horloge");
  ok(!/production_cumulee|productionEntreRelevesV3/.test(code), "aucun recalcul de production dans le module");
  egal(lire("src/Renovation/productionSousTraiteeV1.js").trim().split("\n").pop(), 'export * from "./productionSousTraiteeV1.mjs";', "façade .js");
  ok(EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("relevé") && EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("nos équipes")
    && EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("jamais 0 €"), "explication complète");
  ok((src.match(/EXPLICATION_PRODUCTION_SOUS_TRAITEE =/g) || []).length === 1, "une seule explication définie");
}

// ── 9. Tâche 2a : Validation fin de journée, tuile « Argent produit · semaine » ──
{
  // Exemple issu des tests, données fictives (même semaine fictive que le §7).
  const chantiers = [{ id: "A", nom: "Chantier fictif A", statut: "en_cours" }, { id: "S", nom: "Sous-traité fictif S", statut: "en_cours" }];
  const releves = [
    rel("A", "2026-01-02", 1000), rel("A", "2026-01-09", 1850.35),
    rel("S", "2026-01-02", 0), rel("S", "2026-01-09", 7200.4, MARQUE),
  ];
  const RESUME = { aValider: 0, dontEcarts: 0, valides: 0, heuresValidees: 0, heuresDeclarees: 0, heuresAttendues: 0, nonEnvoyes: [] };
  const tuile = ps => tuilesValidationJournee({ resume: RESUME, productionSemaine: ps, nbValides: 0 }).find(t => t.cle === "production_semaine");
  const sem = productionSemaineV1({ date: "2026-01-09", releves, chantiers });
  const separation = separerProductionSemaineV1({ productionSemaine: sem, releves });
  egal(separation.total.montant, sem.total, "2a : total du module = total de la semaine, au centime");
  egal(separation.sousTraitance.montant, 7200.4, "2a : part sous-traitée");
  egal(separation.nosEquipes.montant, 850.35, "2a : part nos équipes");
  egal(afficherLigneDontV1(separation), true, "2a : chantier sous-traité dans la semaine → ligne affichée");

  const avant = tuile(sem), apres = tuile({ ...sem, separation });
  egal(apres.valeur, avant.valeur, "2a : chiffre principal de la tuile inchangé");
  egal(apres.valeur, fmtEurJour(8050.75), "2a : chiffre principal = total");
  ok(Array.isArray(apres.sous) && apres.sous[0] === avant.sous, "2a : première ligne (bornes de la semaine) inchangée");
  egal(apres.sous[1], separation.texteDont, "2a : ligne « dont » = texte du module, sans recalcul");
  ok(apres.info.includes(EXPLICATION_PRODUCTION_SEMAINE) && apres.info.includes(EXPLICATION_PRODUCTION_SOUS_TRAITEE),
    "2a : info-bulle = explication de la semaine + explication unique de la sous-traitance");
  ok(apres.info.includes("Sous-traité fictif S"), "2a : info-bulle nomme les chantiers sous-traités");

  // Semaine sans chantier sous-traité : 0 € certain → pas de ligne, tuile identique à avant.
  const semInterne = productionSemaineV1({ date: "2026-01-09", releves: releves.filter(r => r.chantier_id === "A"), chantiers });
  const sepInterne = separerProductionSemaineV1({ productionSemaine: semInterne, releves });
  egal(sepInterne.sousTraitance.montant, 0, "2a : sans sous-traité, 0 € (connu)");
  egal(afficherLigneDontV1(sepInterne), false, "2a : sans sous-traité, pas de ligne « dont »");
  assert.deepEqual(tuile({ ...semInterne, separation: sepInterne }), tuile(semInterne)); nb++;

  // Sous-traité à 0 € dans la semaine : ligne affichée, « 0 € » vrai.
  const releves0 = [rel("A", "2026-01-02", 1000), rel("A", "2026-01-09", 1100), rel("S", "2026-01-02", 500), rel("S", "2026-01-08", 500, MARQUE)];
  const sem0 = productionSemaineV1({ date: "2026-01-09", chantiers, releves: releves0 });
  const sep0 = separerProductionSemaineV1({ productionSemaine: sem0, releves: releves0 });
  egal(afficherLigneDontV1(sep0), true, "2a : sous-traité à 0 € → ligne affichée");
  ok(sep0.texteDont.replace(/\u202f|\u00a0/g, " ").includes("dont sous-traitance 0 €"), `2a : 0 € écrit quand c'est vrai : ${sep0.texteDont}`);

  // Production inconnue d'un sous-traité : jamais 0 €, l'inconnu s'écrit.
  const semInc = { ...sem, parChantier: { ...sem.parChantier, S: { ...sem.parChantier.S, montant: null } }, total: null, totalConnu: 850.35, nbInconnus: 1,
    texteInconnus: "1 chantier sans relevé exploitable (hors total)" };
  const sepInc = separerProductionSemaineV1({ productionSemaine: semInc, releves });
  egal(sepInc.sousTraitance.montant, null, "2a : part sous-traitée inconnue, pas 0 €");
  egal(afficherLigneDontV1(sepInc), true, "2a : part inconnue → ligne affichée");
  const tInc = tuile({ ...semInc, separation: sepInc });
  ok(tInc.sous[1].includes("dont sous-traitance inconnue"), `2a : inconnue écrite : ${tInc.sous[1]}`);
  egal(tInc.valeur, tuile(semInc).valeur, "2a : chiffre principal inchangé même avec un inconnu");

  // Chargement / erreur : pas de séparation, jamais un « 0 € » par défaut.
  egal(separerProductionSemaineV1({ productionSemaine: null, releves }), null, "2a : chargement → pas de séparation");
  egal(separerProductionSemaineV1({ productionSemaine: { erreur: true }, releves }), null, "2a : erreur → pas de séparation");
  egal(afficherLigneDontV1(null), false, "2a : pas de séparation → pas de ligne");
  egal(tuile({ erreur: true, separation: separation }).sous, "relevés illisibles : montant inconnu", "2a : erreur → texte d'erreur seul");

  // Branchement dans l'écran (lecture des sources).
  const sansCom = f => lire(f).split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  const v = sansCom("src/Renovation/Validation.jsx");
  const blocChargement = v.slice(v.indexOf("const chargerProductionSemaine"), v.indexOf("setDonneesSemaine({ date"));
  ok(/const col = "[^"]*\bwarnings\b[^"]*"/.test(blocChargement), "2a : relevés de la semaine chargés avec la colonne warnings");
  ok(/production_cumulee/.test(blocChargement), "2a : mêmes colonnes de production qu'avant");
  const blocMemo = v.slice(v.indexOf("const productionSemaine = useMemo"), v.indexOf("}, [donneesSemaine, chantiers, dateFilter]);"));
  ok(/productionSemaineV1\(\{ date: dateFilter, releves: donneesSemaine\.releves, chantiers, joursTravailles: donneesSemaine\.joursTravailles \}\)/.test(blocMemo),
    "2a : total de la semaine toujours calculé par productionSemaineV1, mêmes paramètres");
  ok(/separerProductionSemaineV1\(\{ productionSemaine: semaine, releves: donneesSemaine\.releves \}\)/.test(blocMemo),
    "2a : la tuile passe par le module productionSousTraiteeV1");
  ok(/\.\.\.semaine/.test(blocMemo), "2a : la semaine (total) est transmise telle quelle");
  ok(/title=\{t\.info \|\| INFOS\[t\.cle\]\}/.test(sansCom("src/Renovation/ValidationJournee.jsx")), "2a : info-bulle de la tuile = explication rendue par le module");
  const acc = sansCom("src/Renovation/accueilValidation.mjs");
  ok(/complementSemaineSousTraitanceV1/.test(acc) && /sep\.texteDont/.test(acc) && /sep\.info/.test(acc), "2a : textes de la tuile pris dans le module");
  ok(!/production_cumulee|productionEntreRelevesV3|montantConnu \+|nosEquipes\.montant \+/.test(acc), "2a : aucun recalcul dans la présentation");
}

// ── 10. Affichage : les arrondis à l'euro se recomposent ────────────────────
{
  // Exemple issu des tests, données fictives : 10 590,12 + 13 775,40 = 24 365,52
  // tombait mal (10 590 + 13 775 ≠ 24 366).
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 10590.12, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "S", montant: 13775.4, releveFin: rel("S", "2026-01-09", 0, MARQUE) },
  ] });
  egal(r.total.montant, 24365.52, "montants au centime inchangés (total)");
  egal(r.nosEquipes.montant, 10590.12, "montants au centime inchangés (nos équipes)");
  const a = arrondisRecomposesV1(r);
  egal(a.total, 24366, "total arrondi");
  egal(a.sousTraitance, 13775, "sous-traitance arrondie");
  egal(a.nosEquipes, 10591, "nos équipes = total arrondi − sous-traitance arrondie");
  egal(a.nosEquipes + a.sousTraitance, Math.round(r.total.montant), "les arrondis affichés se recomposent");
  const txt = r.texteDont.replace(/\u202f|\u00a0/g, " ");
  egal(txt, "dont nos équipes 10 591 € · dont sous-traitance 13 775 €", `texte « dont » recomposé : ${txt}`);
  egal(fmtEurJour(r.total.montant).replace(/\u202f|\u00a0/g, " "), "24 366 €", "chiffre principal de la case = 24 366 €");
  egal(arrondisRecomposesV1({ ...r, sousTraitance: { ...r.sousTraitance, montant: null } }), null, "part inconnue : pas de recomposition, l'inconnu reste écrit");
}

// ── 11. Tâche 2b : Validation fin de journée, sous-traitance du jour ─────────
{
  // Exemple issu des tests, données fictives : A = chantier de nos équipes
  // (compte rendu validé), S = sous-traité, N = sous-traité dont le premier
  // relevé porte déjà de la production (pas de relevé de départ).
  const sp = t => String(t).replace(/\u202f|\u00a0/g, " ");
  const chantiers = [{ id: "A", nom: "Chantier fictif A" }, { id: "S", nom: "Sous-traité fictif S" }, { id: "N", nom: "Sous-traité fictif N" }];
  const releves = [
    rel("A", "2026-01-07", 1000), rel("A", "2026-01-08", 1250.4),
    rel("S", "2026-01-06", 0), rel("S", "2026-01-07", 4000, MARQUE), rel("S", "2026-01-08", 6716.2, MARQUE),
    rel("N", "2026-01-08", 655.2, MARQUE),
  ];
  const rapportsValides = [{ chantier_id: "A", valide_le: null }];
  const RESUME = { aValider: 0, dontEcarts: 0, valides: 1, heuresValidees: 8, heuresDeclarees: 8, heuresAttendues: 8, nonEnvoyes: [] };
  const pj = productionJourneeV1({ date: "2026-01-08", releves, rapportsValides });
  const tuiles = stj => tuilesValidationJournee({ resume: RESUME, productionJour: pj, sousTraitanceJour: stj, nbValides: 1 });
  const caseJour = stj => tuiles(stj).find(t => t.cle === "production_jour");
  const caseST = stj => tuiles(stj).find(t => t.cle === "sous_traitance_jour");

  // Jour où S avance et N n'a pas de relevé de départ.
  const j8 = sousTraitanceJourneeV1({ date: "2026-01-08", releves, chantiers });
  egal(j8.afficher, true, "2b : un sous-traité a avancé → case affichée");
  egal(j8.nbChantiers, 2, "2b : S et N concernés");
  egal(j8.chantiers.find(c => c.chantierId === "S").montant, 2716.2, "2b : montant du jour = relevé du jour − relevé d'avant");
  egal(j8.chantiers.find(c => c.chantierId === "S").montant, productionJourneeV1({ date: "2026-01-08", releves, rapportsValides: [{ chantier_id: "S" }] }).parChantier.S.montant,
    "2b : même calcul que productionJourneeV1 (même service)");
  egal(j8.chantiers.find(c => c.chantierId === "N").montant, null, "2b : pas de relevé de départ → montant inconnu, jamais 0 €");
  egal(j8.chantiers.find(c => c.chantierId === "N").texte, "pas de relevé de départ", "2b : la raison est écrite");
  egal(j8.montant, null, "2b : total du jour inconnu tant qu'un chantier est inconnu");
  egal(j8.montantConnu, 2716.2, "2b : montant connu gardé");
  const c8 = caseST(j8);
  egal(c8.libelle, "Sous-traitance du jour", "2b : libellé de la case");
  egal(sp(c8.valeur), "2 716 € *", "2b : total incomplet signalé par *");
  ok(sp(c8.sous[0]).includes("Sous-traité fictif N pas de relevé de départ") && sp(c8.sous[0]).includes("Sous-traité fictif S 2 716 €"), `2b : chantiers listés : ${c8.sous[0]}`);
  ok(/total incomplet/.test(c8.sous[1]), "2b : total incomplet expliqué");
  ok(c8.info.includes(EXPLICATION_PRODUCTION_SOUS_TRAITEE) && c8.info.includes(EXPLICATION_SOUS_TRAITANCE_JOUR), "2b : explication unique en info-bulle");

  // Chiffre du jour de nos équipes : identique au centime, avec ou sans la case.
  assert.deepEqual(caseJour(j8), caseJour(null)); nb++;
  egal(pj.total, 250.4, "2b : argent produit du jour = nos équipes seulement (S et N n'y entrent pas)");
  const ordre = tuiles(j8).map(t => t.cle);
  egal(ordre.indexOf("sous_traitance_jour"), ordre.indexOf("production_jour") + 1, "2b : la case est à côté de l'argent produit du jour");
  assert.deepEqual(tuiles(j8).filter(t => t.cle !== "sous_traitance_jour"), tuiles(null)); nb++;

  // Jour où S avance seul : montant connu.
  const j7 = sousTraitanceJourneeV1({ date: "2026-01-07", releves, chantiers });
  egal(j7.montant, 4000, "2b : jour connu");
  egal(sp(caseST(j7).valeur), "4 000 €", "2b : montant affiché");

  // Seul N, inconnu : « inconnue », jamais 0 €.
  const jN = sousTraitanceJourneeV1({ date: "2026-01-08", releves: releves.filter(r => r.chantier_id === "N"), chantiers });
  egal(jN.texteValeur, "inconnue", "2b : part inconnue écrite « inconnue »");
  ok(!/0 €/.test(caseST(jN).valeur), "2b : jamais 0 € pour un inconnu");

  // Journée sans avancement sous-traité : pas de case (relevé sous-traité à 0 €, ou aucun relevé).
  const r0 = [...releves, rel("S", "2026-01-09", 6716.2, MARQUE), rel("A", "2026-01-09", 1300)];
  egal(sousTraitanceJourneeV1({ date: "2026-01-09", releves: r0, chantiers }).afficher, false, "2b : sous-traité sans avancement → pas de case");
  egal(sousTraitanceJourneeV1({ date: "2026-01-05", releves, chantiers }).afficher, false, "2b : aucun relevé sous-traité → pas de case");
  egal(caseST(sousTraitanceJourneeV1({ date: "2026-01-05", releves, chantiers })), undefined, "2b : case absente");
  // Relevé du jour sans marque : nos équipes, pas de case (critère = marque du relevé).
  egal(sousTraitanceJourneeV1({ date: "2026-01-08", releves: releves.map(r => ({ ...r, warnings: [] })), chantiers }).afficher, false, "2b : sans marque → pas sous-traité");

  // Relevés illisibles : « inconnue », la case reste (jamais absente comme un 0 €) ; chargement : pas de case.
  const jErr = sousTraitanceJourneeV1({ date: "2026-01-08", releves: null, chantiers });
  egal(jErr.afficher, true, "2b : relevés illisibles → case affichée");
  egal(caseST(jErr).valeur, "inconnue", "2b : relevés illisibles → « inconnue »");
  egal(caseST(null), undefined, "2b : chargement → pas de case");

  // Branchement (lecture des sources).
  const sansCom = f => lire(f).split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  const v = sansCom("src/Renovation/Validation.jsx");
  const memo = v.slice(v.indexOf("const sousTraitanceJour = useMemo"), v.indexOf("}, [donneesSemaine, chantiers, dateFilter]);", v.indexOf("const sousTraitanceJour = useMemo")));
  ok(/sousTraitanceJourneeV1\(\{ date: dateFilter, releves: donneesSemaine\.releves, chantiers \}\)/.test(memo), "2b : relevés déjà chargés (avec warnings) passés au module");
  ok(/sousTraitanceJour=\{sousTraitanceJour\}/.test(v), "2b : transmis à l'écran");
  const pjMemo = v.slice(v.indexOf("const productionJour = useMemo"), v.indexOf("}, [relevesProduction, rapports, dateFilter]);"));
  ok(/productionJourneeV1\(\{ date: dateFilter, releves: relevesProduction\.lignes, rapportsValides: rapports\.filter\(r => r\.statut === "valide"\) \}\)/.test(pjMemo),
    "2b : argent produit du jour inchangé (mêmes paramètres)");
  ok(/tuilesValidationJournee\(\{ resume, productionJour, productionSemaine, sousTraitanceJour, nbValides: valides\.length \}\)/.test(sansCom("src/Renovation/ValidationJournee.jsx")), "2b : case branchée dans le bandeau");
  const acc = sansCom("src/Renovation/accueilValidation.mjs");
  ok(/stj\.texteValeur/.test(acc) && /stj\.explication/.test(acc) && /stj\.texteChantiers/.test(acc), "2b : textes de la case pris dans le module");
}

// ── 12. Tâche 3a : Bilan de période et bloc « Bilan de la semaine passée » ──
// Exemple issu des tests, données fictives.
{
  const B3 = await import("../src/Renovation/bilanPeriodeV3.mjs");
  const S3 = await import("../src/Renovation/bilanSemaineChiffresV1.mjs");
  const { separerProductionBilanV1, MENTION_SOUS_TRAITE, EXPLICATION_EUR_PAR_HEURE_NOS_EQUIPES } = await import("../src/Renovation/productionSousTraiteeV1.mjs");
  const P = B3.periodeSemaineV3("2026-W02");
  const bornes = B3.bornesComparaisonV3(P, ["2026-01-02", "2026-01-09"]);
  const r = (id, d, prod, h, w = []) => ({ chantier_id: id, chantier_nom: id, date_releve: d, avancement: 50, vendu_ht: 20000,
    heures_vendues: 200, heures_reelles: h, production_cumulee: prod, marge_avancement: 0, marge_probable: 0, marge_terminaison: 0, warnings: w });
  const releves = [
    r("A", "2026-01-02", 1000, 10), r("A", "2026-01-09", 3000.40, 30),   // nos équipes : 2 000,40 € pour 20 h
    r("B", "2026-01-02", 500, 5), r("B", "2026-01-09", 1500.15, 15),     // nos équipes : 1 000,15 € pour 10 h
    r("S", "2026-01-02", 2000, 0, MARQUE), r("S", "2026-01-09", 6000.30, 0, MARQUE), // sous-traité : 4 000,30 €, 0 h
  ];
  const chantiers = [{ id: "A", nom: "A" }, { id: "B", nom: "B" }, { id: "S", nom: "SOUS-TRAITÉ" }];
  const synthese = B3.syntheseChantiersV3({ releves: B3.indexerRelevesV3(releves), chantiers, bornes, periode: P });
  const bandeau = B3.bandeauV3({ synthese });
  const avant = JSON.stringify(bandeau);
  const sep = separerProductionBilanV1({ synthese, releves, dateFin: bornes.dateFin });
  egal(JSON.stringify(bandeau), avant, "3a : le bandeau (PDF, notification) n'est pas modifié");
  egal(sep.total.montant, bandeau.production, "3a : total du module = production du bandeau, au centime");
  egal(sep.nosEquipes.montant, 3000.55, "3a : nos équipes = A + B");
  egal(sep.sousTraitance.montant, 4000.3, "3a : sous-traitance = S");
  egal(Math.round((sep.nosEquipes.montant + sep.sousTraitance.montant) * 100), Math.round(bandeau.production * 100), "3a : équipes + sous-traitance = total au centime");
  egal(sep.eurParHeureNosEquipes, B3.bandeauV3({ synthese: synthese.filter(x => x.chantierId !== "S") }).eurParHeure, "3a : € / h = celui du bandeau sans les sous-traités");
  egal(sep.eurParHeureNosEquipes, 100.02, "3a : 3 000,55 € ÷ 30 h");
  egal(bandeau.eurParHeure, 233.36, "3a : ancien € / h gonflé (7 000,85 € ÷ 30 h)");
  egal(sep.afficher, true, "3a : chantier sous-traité → ligne « dont »");
  ok(sep.idsSousTraites.length === 1 && sep.idsSousTraites[0] === "S", "3a : mention sur la seule ligne du sous-traité");
  egal(MENTION_SOUS_TRAITE, "sous-traité", "3a : texte de la mention");

  const t = Object.fromEntries(S3.tuilesBandeauBilanV1(bandeau, sep).map(x => [x.cle, x]));
  egal(t.production.valeur, S3.fmtEurBilan(bandeau.production), "3a : valeur de la tuile = total, inchangée");
  egal(t.production.sous[0].replace(/\s/g, " "), "dont nos équipes 3 001 € · dont sous-traitance 4 000 €",
    "3a : ligne « dont » (arrondis recomposés : 7 001 = 3 001 + 4 000)");
  ok(t.production.explication.startsWith(EXPLICATION_PRODUCTION_SOUS_TRAITEE) && t.production.explication.includes("SOUS-TRAITÉ"), "3a : explication unique + chantiers sous-traités");
  egal(t.heures.sous[0], `100 €/h produits par nos équipes · devis ${S3.fmtEurHBilan(bandeau.eurParHeureDevis)}`, "3a : € / h de nos équipes");
  ok(t.heures.explication.startsWith(EXPLICATION_EUR_PAR_HEURE_NOS_EQUIPES), "3a : explication du € / h");
  egal(t.heures.valeur, S3.fmtHBilan(bandeau.heuresValidees), "3a : heures validées inchangées");

  // Sans chantier sous-traité : tuiles strictement identiques à avant.
  const synSans = synthese.filter(x => x.chantierId !== "S");
  const bSans = B3.bandeauV3({ synthese: synSans });
  const sepSans = separerProductionBilanV1({ synthese: synSans, releves, dateFin: bornes.dateFin });
  egal(sepSans.afficher, false, "3a : sans sous-traité → pas de ligne");
  egal(sepSans.eurParHeureNosEquipes, bSans.eurParHeure, "3a : sans sous-traité → € / h identique");
  egal(JSON.stringify(S3.tuilesBandeauBilanV1(bSans, sepSans)), JSON.stringify(S3.tuilesBandeauBilanV1(bSans)), "3a : sans sous-traité → tuiles identiques");
  egal(JSON.stringify(S3.tuilesBandeauBilanV1(bandeau, null)), JSON.stringify(S3.tuilesBandeauBilanV1(bandeau)), "3a : séparation pas encore calculée → tuiles d'avant");

  // Relevé de fin lu sans la colonne warnings (relecture complète en échec) : inconnu, jamais « nos équipes ».
  const legers = releves.map(x => { if (x.chantier_id !== "S" || x.date_releve !== "2026-01-09") return x; const { warnings, ...y } = x; return y; });
  const sepInc = separerProductionBilanV1({ synthese, releves: legers, dateFin: bornes.dateFin });
  egal(sepInc.sousTraitance.montant, null, "3a : nature inconnue → sous-traitance inconnue");
  egal(sepInc.afficher, true, "3a : part inconnue → ligne affichée");
  ok(/dont sous-traitance inconnue/.test(sepInc.texteDont) && !/dont sous-traitance 0 €/.test(sepInc.texteDont), "3a : « inconnue », jamais 0 €");
  egal(separerProductionBilanV1({ synthese: null }), null, "3a : synthèse absente → rien (jamais 0 €)");

  // Bloc « Bilan de la semaine passée » : mêmes tuiles.
  const base = { synthese, bandeau };
  const etat = S3.etatBlocBilanSemaineV1({ weekId: "2026-W02", base, separation: sep });
  egal(JSON.stringify(etat.tuiles), JSON.stringify(S3.tuilesBandeauBilanV1(bandeau, sep)), "3a : bloc = mêmes tuiles que la page");

  // Branchement (lecture des sources).
  const sansCom = f => lire(f).split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  const page = sansCom("src/Renovation/BilanPeriode.jsx");
  ok(/separerProductionBilanV1\(\{ synthese, releves: donnees\.releves, dateFin: bornes\.dateFin \}\)/.test(page), "3a : page — module unique, relevés déjà chargés");
  ok(/tuilesBandeauBilanV1\(calcul\.bandeau, calcul\.separation\)/.test(page), "3a : page — tuiles avec la séparation");
  ok(/title=\{t\.explication \|\| t\.libelle\}/.test(page), "3a : page — explication en info-bulle");
  ok(/\{MENTION_SOUS_TRAITE\}/.test(page) && /calcul\?\.separation\?\.idsSousTraites/.test(page), "3a : page — mention sur la ligne");
  ok(/bandeau: calcul\.bandeau, synthese: calcul\.synthese/.test(page), "3a : PDF — même bandeau qu'avant (tâche 3b)");
  const bloc = sansCom("src/Renovation/blocsDuJour/BlocBilanSemainePassee.jsx");
  ok(/separerProductionBilanV1\(\{ synthese: base\.synthese, releves: donnees\.valeur\.releves, dateFin: donnees\.valeur\.bornes\.dateFin \}\)/.test(bloc), "3a : bloc — même module");
  ok(/etatBlocBilanSemaineV1\(\{[^)]*separation \}\)/.test(bloc), "3a : bloc — séparation transmise");
  ok(/COLONNES_RELEVES_ALERTES_V2/.test(lire("src/Renovation/bilanSemaineDonnees.js")) && /warnings/.test(lire("src/Renovation/pointsAttentionDonneesV1.mjs")),
    "3a : relevés complets du dernier jour lus avec warnings");
}

// ── 13. Tâche 3b : PDF du Bilan et notification « Synthèse de la semaine » ──
// Exemple issu des tests, données fictives.
{
  const B3 = await import("../src/Renovation/bilanPeriodeV3.mjs");
  const S3 = await import("../src/Renovation/bilanSemaineChiffresV1.mjs");
  const { documentBilanV3 } = await import("../src/Renovation/bilanPdfV3.mjs");
  const D = await import("../src/Renovation/notificationsDirectionV1.mjs");
  const { separerProductionBilanV1, EXPLICATION_EUR_PAR_HEURE_NOS_EQUIPES } = await import("../src/Renovation/productionSousTraiteeV1.mjs");
  const r = (id, d, prod, h, w = []) => ({ chantier_id: id, chantier_nom: id, date_releve: d, avancement: 50, vendu_ht: 20000,
    heures_vendues: 200, heures_reelles: h, production_cumulee: prod, marge_avancement: 0, marge_probable: 0, marge_terminaison: 0, warnings: w });
  const releves = [
    r("A", "2026-01-02", 1000, 10), r("A", "2026-01-09", 3000.40, 30),
    r("B", "2026-01-02", 500, 5), r("B", "2026-01-09", 1500.15, 15),
    r("S", "2026-01-02", 2000, 0, MARQUE), r("S", "2026-01-09", 6000.30, 0, MARQUE),
  ];
  const donneesD3 = rels => ({
    weekId: "2026-W02", releves: rels,
    chantiers: [{ id: "A", nom: "A" }, { id: "B", nom: "B" }, { id: "S", nom: "SOUS-TRAITÉ" }],
    pointages: [{ chantier_id: "A", date: "2026-01-02", heures: 7 }, { chantier_id: "A", date: "2026-01-09", heures: 7 }, { chantier_id: "B", date: "2026-01-08", heures: 7 }],
    rapports: [], commandes: [],
    journal: [{ chantier_id: "S", date_realisation: "2026-01-08", source: "manuel", avancement_avant: 10, avancement_apres: 30 }],
  });

  // D3 : même séparation que l'écran (même module, mêmes relevés, même synthèse).
  const s = D.syntheseSemaineD3V1(donneesD3(releves));
  egal(s.retenus, 3, "3b : D3 — trois chantiers retenus (S par son avancement)");
  egal(JSON.stringify(s.separation), JSON.stringify(separerProductionBilanV1({ synthese: s.synthese, releves, dateFin: s.bornes.dateFin })),
    "3b : D3 — séparation = separerProductionBilanV1 de l'écran");
  egal(s.separation.sousTraitance.montant, 4000.3, "3b : D3 — sous-traitance = S");
  egal(s.separation.eurParHeureNosEquipes, 100.02, "3b : D3 — € / h de nos équipes (3 000,55 € ÷ 30 h)");
  const n = D.contenuPushD3V1(s);
  const nt = n.texte.replace(/\s/g, " ");
  ok(nt.startsWith("Production de la période 7 001 € (dont nos équipes 3 001 € · dont sous-traitance 4 000 €) · "), `3b : D3 — total + ligne « dont » du module (${nt})`);
  ok(nt.includes(" validées (100 €/h produits par nos équipes), 3 chantiers."), "3b : D3 — € / h de nos équipes");
  ok(n.texte.includes(s.separation.texteDont), "3b : D3 — texte « dont » = texteDont du module, mot pour mot");
  ok(n.texte.length <= 1000, "3b : D3 — texte dans la limite de send-push");

  // D3 sans chantier sous-traité : texte identique à avant (aucune parenthèse ajoutée).
  const sansS = releves.filter(x => x.chantier_id !== "S");
  const s0 = D.syntheseSemaineD3V1({ ...donneesD3(sansS), chantiers: [{ id: "A", nom: "A" }, { id: "B", nom: "B" }], journal: [] });
  const t0 = D.contenuPushD3V1(s0).texte.replace(/\s/g, " ");
  egal(s0.separation.afficher, false, "3b : D3 — sans sous-traité, pas de ligne « dont »");
  egal(t0, "Production de la période 3 001 € · marge de la période 0 € (0 % de la production) · 30 h validées, 2 chantiers. Détail dans le Bilan semaine.",
    "3b : D3 — sans sous-traité, texte d'avant au caractère près");

  // D3 : relevé de fin lu sans `warnings` → sous-traitance inconnue, jamais 0 €.
  const sansW = releves.map(x => { const { warnings, ...y } = x; return y; });
  const tInc = D.contenuPushD3V1(D.syntheseSemaineD3V1(donneesD3(sansW))).texte;
  ok(/dont sous-traitance inconnue/.test(tInc) && !/dont sous-traitance 0\s€/.test(tInc), "3b : D3 — sans warnings : « inconnue », jamais 0 €");

  // PDF : mêmes textes que l'écran (tuiles), dans le héros, le bandeau et la note.
  const tuiles = Object.fromEntries(S3.tuilesBandeauBilanV1(s.bandeau, s.separation).map(x => [x.cle, x]));
  const esc = x => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const d = { periode: s.periode, bornes: s.bornes, bandeau: s.bandeau, synthese: s.synthese, alertes: [] };
  for (const detaillee of [false, true]) {
    const v = detaillee ? "détaillé" : "direction";
    const html = documentBilanV3({ ...d, separation: s.separation }, { detaillee });
    const heros = html.slice(html.indexOf('<div class="hero-kpi">'), html.indexOf('<div class="bandeau">'));
    ok(/<div class="dont"[^>]*>/.test(heros) && heros.includes(`>${esc(s.separation.texteDont)}</div>`), `3b : PDF ${v} — « Généré cette semaine » + ligne « dont »`);
    const band = html.slice(html.indexOf('<div class="bandeau">'), html.indexOf("<table"));
    ok(band.includes(`<div class="s">${esc(tuiles.production.sous[0])}</div>`), `3b : PDF ${v} — bandeau, ligne « dont » de l'écran`);
    ok(band.includes(`<div class="s">${esc(tuiles.heures.sous[0])}</div>`) && tuiles.heures.sous[0].startsWith("100 €/h produits par nos équipes"),
      `3b : PDF ${v} — € / h de nos équipes, texte de l'écran`);
    ok(!band.includes("233"), `3b : PDF ${v} — plus l'ancien € / h gonflé`);
    ok(band.includes(esc(EXPLICATION_PRODUCTION_SOUS_TRAITEE)) && band.includes(esc(EXPLICATION_EUR_PAR_HEURE_NOS_EQUIPES)) && band.includes("SOUS-TRAITÉ 4"),
      `3b : PDF ${v} — explication unique et chantiers sous-traités en note`);
    // Sans chantier sous-traité (ou séparation absente) : PDF identique au caractère près.
    const b0 = B3.bandeauV3({ synthese: s0.synthese });
    const d0 = { ...d, bandeau: b0, synthese: s0.synthese };
    egal(documentBilanV3({ ...d0, separation: s0.separation }, { detaillee }), documentBilanV3(d0, { detaillee }), `3b : PDF ${v} — sans sous-traité, identique`);
    egal(documentBilanV3({ ...d, separation: null }, { detaillee }), documentBilanV3(d, { detaillee }), `3b : PDF ${v} — séparation absente, identique`);
    ok(!documentBilanV3(d, { detaillee }).includes('class="dont"'), `3b : PDF ${v} — sans séparation, pas de ligne`);
  }

  // Branchements (lecture des sources).
  const sansCom = f => lire(f).split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  ok(/separation: calcul\.separation/.test(sansCom("src/Renovation/BilanPeriode.jsx")), "3b : export PDF — séparation de l'écran transmise");
  const pdf = sansCom("src/Renovation/bilanPdfV3.mjs");
  ok(/tuilesBandeauBilanV1\(b, st\)/.test(pdf) && !/separerProduction|bandeauV3\(/.test(pdf), "3b : PDF — textes des tuiles, aucun recalcul");
  ok(/separerProductionBilanV1\(\{ synthese, releves, dateFin: bornes\.dateFin \}\)/.test(sansCom("src/Renovation/notificationsDirectionV1.mjs")), "3b : D3 — même module");
  ok(/\+ "warnings";/.test(sansCom("api/_cron/cron-notifications-direction.js")), "3b : cron D3 — colonne warnings lue");
}

// ── 14. Tâche 4a : Planning semaine, même case que la Validation ─────────────
{
  // Exemple issu des tests, données fictives : mêmes montants que le § 10
  // (10 590,12 + 13 775,40), chantiers et relevés inventés.
  const { reelSemainePlanningV1, sousTraitanceJourPlanningV1 } = await import("../src/Renovation/argentPlanningSemaineV1.mjs");
  const { complementSemaineSousTraitanceV1 } = await import("../src/Renovation/productionSousTraiteeV1.mjs");
  const sp = t => String(t).replace(/\u202f|\u00a0/g, " ");
  const chantiers = [{ id: "A", nom: "Chantier fictif A", statut: "en_cours" }, { id: "S", nom: "Sous-traité fictif S", statut: "en_cours" }];
  const releves = [
    rel("A", "2026-01-02", 0), rel("A", "2026-01-09", 10590.12),
    rel("S", "2026-01-02", 0), rel("S", "2026-01-09", 13775.4, MARQUE),
  ];
  const RESUME = { aValider: 0, dontEcarts: 0, valides: 0, heuresValidees: 0, heuresDeclarees: 0, heuresAttendues: 0, nonEnvoyes: [] };
  const tuileValidation = ps => tuilesValidationJournee({ resume: RESUME, productionSemaine: ps, nbValides: 0 }).find(t => t.cle === "production_semaine");
  // Même calcul des deux côtés : productionSemaineV1 puis separerProductionSemaineV1 (Validation.jsx / useArgentPlanningSemaine.js).
  const semaineDe = rs => {
    const total = productionSemaineV1({ date: "2026-01-09", releves: rs, chantiers });
    return { ...total, separation: separerProductionSemaineV1({ productionSemaine: total, releves: rs }) };
  };
  const planning = sem => reelSemainePlanningV1({ joursPasses: ["Lundi", "Vendredi"], reel: { charge: true, erreur: false, semaine: sem } });

  const sem = semaineDe(releves);
  const v = tuileValidation(sem), p = planning(sem);
  const c = complementSemaineSousTraitanceV1(sem.separation);
  egal(p.texte, v.valeur, "4a : même chiffre principal que la Validation");
  egal(sp(p.texte), "24 366 €", "4a : chiffre principal = total");
  egal(p.dont, v.sous[1], "4a : même ligne « dont » que la Validation");
  egal(sp(p.dont), "dont nos équipes 10 591 € · dont sous-traitance 13 775 €", `4a : ligne « dont » recomposée : ${sp(p.dont)}`);
  egal(v.info, [EXPLICATION_PRODUCTION_SEMAINE, c.info].join("\n\n"), "4a : explication de la Validation = complément commun");
  ok(p.titre.endsWith(c.info) && p.titre.includes(EXPLICATION_PRODUCTION_SEMAINE) && p.titre.includes(EXPLICATION_PRODUCTION_SOUS_TRAITEE),
    "4a : info-bulle du Planning = même explication unique et mêmes chantiers sous-traités");
  ok(p.titre.includes("Sous-traité fictif S"), "4a : info-bulle nomme les chantiers sous-traités");

  // Sans chantier sous-traité : pas de ligne, info-bulle identique à avant la tâche.
  const semInterne = semaineDe(releves.filter(r => r.chantier_id === "A"));
  const pI = planning(semInterne);
  egal(pI.dont, null, "4a : sans sous-traité, pas de ligne « dont » (comme la Validation)");
  egal(tuileValidation(semInterne).sous, semInterne.texteBornes, "4a : Validation sans ligne non plus");
  egal(pI.titre, [semInterne.texteBornes, semInterne.texteInconnus, EXPLICATION_PRODUCTION_SEMAINE].filter(Boolean).join("\n\n"), "4a : info-bulle d'avant inchangée");
  egal(pI.texte, tuileValidation(semInterne).valeur, "4a : même chiffre sans sous-traité");

  // Part inconnue : écrite « inconnue » des deux côtés, jamais 0 €.
  const semInc = { ...sem, parChantier: { ...sem.parChantier, S: { ...sem.parChantier.S, montant: null } }, total: null, totalConnu: 10590.12, nbInconnus: 1 };
  const semIncSep = { ...semInc, separation: separerProductionSemaineV1({ productionSemaine: semInc, releves }) };
  egal(planning(semIncSep).dont, tuileValidation(semIncSep).sous[1], "4a : part inconnue, même ligne des deux côtés");
  ok(planning(semIncSep).dont.includes("dont sous-traitance inconnue"), "4a : inconnue écrite, jamais 0 €");

  // Chargement, erreur, aucun jour passé : pas de ligne « dont », jamais 0 €.
  egal(reelSemainePlanningV1({ joursPasses: [], reel: { charge: true, semaine: sem } }), null, "4a : semaine à venir → pas de case");
  egal(reelSemainePlanningV1({ joursPasses: ["Lundi"], reel: { charge: false } }).dont, null, "4a : chargement → pas de ligne");
  egal(reelSemainePlanningV1({ joursPasses: ["Lundi"], reel: { charge: true, erreur: true } }).texte, "inconnu", "4a : erreur → « inconnu »");

  // Pastille « Sous-traitance » du jour = case « Sous-traitance du jour » de la Validation.
  const relJ = [rel("A", "2026-01-07", 1000), rel("A", "2026-01-08", 1250.4),
    rel("S", "2026-01-07", 4000, MARQUE), rel("S", "2026-01-08", 6716.2, MARQUE)];
  const stj = sousTraitanceJourneeV1({ date: "2026-01-08", releves: relJ, chantiers });
  const caseV = tuilesValidationJournee({ resume: RESUME, sousTraitanceJour: stj, nbValides: 0 }).find(t => t.cle === "sous_traitance_jour");
  const pastille = sousTraitanceJourPlanningV1(stj);
  egal(pastille.texte, caseV.valeur, "4a : pastille du jour = valeur de la case de la Validation");
  ok(caseV.sous.filter(Boolean).every(l => pastille.titre.includes(l)) && pastille.titre.endsWith(caseV.info), "4a : pastille du jour, mêmes chantiers et même explication");
  egal(sousTraitanceJourPlanningV1(sousTraitanceJourneeV1({ date: "2026-01-08", releves: relJ.filter(r => r.chantier_id === "A"), chantiers })), null,
    "4a : aucun sous-traité n'a avancé → pas de pastille");
  egal(sousTraitanceJourPlanningV1(null), null, "4a : chargement → pas de pastille");

  // Branchements (lecture des sources).
  const sansCom = f => lire(f).split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  const hook = sansCom("src/Renovation/useArgentPlanningSemaine.js");
  ok(/const col = "[^"]*\bproduction_cumulee\b[^"]*\bwarnings\b[^"]*"/.test(hook), "4a : relevés du Planning lus avec la colonne warnings");
  ok(/productionSemaineV1\(\{ date: dateSemaine, releves, chantiers: chantiersTous, joursTravailles \}\)/.test(hook), "4a : total toujours calculé par productionSemaineV1, mêmes paramètres");
  ok(/separerProductionSemaineV1\(\{ productionSemaine: totalSemaine, releves \}\)/.test(hook), "4a : séparation par le même module que la Validation");
  ok(/productionJourneeV1\(\{ date: d, releves, rapportsValides: rapports\.filter\(r => r\.date === d\) \}\)/.test(hook), "4a : « Réel » du jour inchangé (nos équipes)");
  ok(/sousTraitanceJourneeV1\(\{ date: d, releves, chantiers: chantiersTous \}\)/.test(hook), "4a : sous-traitance du jour par la fonction de la tâche 2b");
  const pl = sansCom("src/Renovation/Planning.jsx");
  ok(/reelSemainePlanningV1\(\{ joursPasses: argent\.joursPasses, reel: argent\.reel \}\)/.test(pl) && /reelSemaine\.dont/.test(pl), "4a : case du Planning branchée sur le module");
  ok(/sousTraitanceJourPlanningV1\(argent\.reel\.sousTraitanceParJour/.test(pl), "4a : pastille du jour branchée");
  ok(/textePrevu\(argent\.prevu\?\.semaine\)/.test(pl), "4a : « Argent prévu » inchangé");
  ok(!/supabase|new Date|Date\.now/.test(sansCom("src/Renovation/argentPlanningSemaineV1.mjs")), "4a : module pur");
}

console.log(`OK — production sous-traitée à part : ${nb} contrôles (exemple issu des tests, données fictives).`);
