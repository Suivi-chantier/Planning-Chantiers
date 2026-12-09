// Vérifie les AJUSTEMENTS D'UNE LIGNE de chiffrage (ajustementsLigne.mjs) :
// heures par unité, matériaux modifiés / retirés / ajoutés, texte du devis,
// retour à l'ouvrage, prix inchangé sans ajustement, actualisation depuis la
// bibliothèque qui conserve les ajustements, total d'heures du devis, et
// absence des ajustements dans le payload ProGBat.
// Exemples issus des tests, données fictives.
//   node scripts/verif-ajustements-ligne.mjs
import assert from "node:assert/strict";
import {
  calculerOuvrage, creerSnapshotOuvrage, appliquerActualisation, differencesSnapshot, heuresDevis,
} from "../src/Renovation/chiffragePricing.mjs";
import {
  brouillonDepuisLigne, ajustementsDepuisBrouillon, calculerLigneAjustee, statutMateriau,
  ligneEstAjustee, lireAjustements, ouvrageAjuste, rebaserAjustements, resumerAjustements,
  texteSansCode, composerItem, baseDepuisLigne,
} from "../src/Renovation/ajustementsLigne.mjs";

let n = 0;
const ok = (nom, f) => { f(); n++; console.log(`  ✓ ${nom}`); };

// ─── Jeu de données (fictif) ─────────────────────────────────────────────────
const MATS = [
  { id: "prise", nom: "Prise encastrée", unite: "U", prix_unitaire: 5 },
  { id: "boite", nom: "Boîte d'encastrement", unite: "U", prix_unitaire: 1 },
  { id: "cable", nom: "Câble 2,5", unite: "ml", prix_unitaire: 0.5 },
  { id: "saillie", nom: "Prise en saillie", unite: "U", prix_unitaire: 8 },
];
const OUVRAGE = {
  id: "o-elec", libelle: "E-900 : Installation électrique fictive comprenant 16 prises",
  unite: "U", cadence: 40, coefficient_vente_valeur: 1.5, taux_horaire_vente_valeur: 80,
  materiaux_liens: [{ materiau_id: "prise", quantite: 16 }, { materiau_id: "boite", quantite: 16 }, { materiau_id: "cable", quantite: 100 }],
};
const CTX = { materiaux: MATS, coutHoraire: 30, coefficientsVente: [], tauxHoraires: [] };
const calcul = calculerOuvrage(OUVRAGE, CTX);
assert.ok(calcul.complet, "ouvrage fictif calculable : " + calcul.erreurs.join(", "));
const LIGNE = { id: "l1", projet_id: "p1", ...creerSnapshotOuvrage(OUVRAGE, calcul, { quantite: "2", date: "2026-12-09T00:00:00.000Z" }), ajustements_ligne: null };
// matériaux = 16×5 + 16×1 + 100×0,5 = 146 ; prix = 146×1,5 + 40×80 = 3419
assert.equal(LIGNE.cout_materiaux_unitaire, 146);
assert.equal(LIGNE.prix_unitaire, 3419);

console.log("Ajustements de ligne :");

ok("sans ajustement, le recalcul redonne exactement le prix figé", () => {
  const r = calculerLigneAjustee(LIGNE, null);
  assert.ok(r.possible);
  assert.equal(r.apres.prix, LIGNE.prix_unitaire);
  assert.equal(r.apres.coutMateriaux, LIGNE.cout_materiaux_unitaire);
  assert.equal(r.patch.item, LIGNE.item);
  assert.equal(r.patch.cout_total_unitaire, LIGNE.cout_total_unitaire);
});

ok("ancienne ligne aux arrondis différents : prix conservé tant qu'on ne touche à rien", () => {
  const l = { ...LIGNE, cout_materiaux_unitaire: 145.99, prix_unitaire: 3418.99 };   // coût figé autrement
  const r = calculerLigneAjustee(l, null);
  assert.equal(r.apres.coutMateriaux, 145.99);
  assert.equal(r.apres.prix, 3418.99);
});

ok("brouillon initial = composition de l'ouvrage, aucun ajustement", () => {
  const b = brouillonDepuisLigne(LIGNE);
  assert.equal(b.heures, 40);
  assert.equal(b.materiaux.length, 3);
  assert.equal(b.texte, "Installation électrique fictive comprenant 16 prises");
  assert.ok(b.materiaux.every(m => statutMateriau(m) === "base"));
  const { ajustements, erreurs } = ajustementsDepuisBrouillon(b);
  assert.deepEqual(erreurs, []);
  assert.equal(ajustements, null);
});

// Exemple : passage en saillie — 4 prises encastrées en moins, 4 boîtes en
// moins, +2 h, 1 prise en saillie ajoutée, texte modifié.
const b = brouillonDepuisLigne(LIGNE);
b.heures = 42;
b.materiaux = b.materiaux.map(m => m.materiau_id === "prise" || m.materiau_id === "boite" ? { ...m, quantite: 12 } : m);
b.materiaux.push({ materiau_id: "saillie", nom: "Prise en saillie", unite: "U", prix_unitaire: 8, quantiteBase: null, quantite: 1 });
b.texte = "Installation électrique fictive comprenant 12 prises";
const { ajustements: AJ, erreurs: ERR } = ajustementsDepuisBrouillon(b, { date: "2026-12-09T10:00:00.000Z", auteur: "test@exemple.fr" });

ok("seules les différences avec l'ouvrage sont enregistrées", () => {
  assert.deepEqual(ERR, []);
  assert.equal(AJ.heures_unitaires, 42);
  assert.deepEqual(Object.keys(AJ.materiaux).sort(), ["boite", "prise", "saillie"]);
  assert.equal(AJ.materiaux.cable, undefined);
  assert.equal(AJ.texte, "Installation électrique fictive comprenant 12 prises");
  assert.equal(AJ.base.cadence, 40);
  assert.equal(AJ.base.cout_materiaux, 146);
});

ok("prix ajusté = même formule, coefficient et taux de la ligne", () => {
  const r = calculerLigneAjustee(LIGNE, AJ);
  assert.ok(r.possible, r.erreurs.join(", "));
  // matériaux : 146 − 4×5 − 4×1 + 1×8 = 130 ; prix = 130×1,5 + 42×80 = 195 + 3360 = 3555
  assert.equal(r.apres.coutMateriaux, 130);
  assert.equal(r.apres.prix, 3555);
  // coût : 130 + 42×30 = 1390 ; marge = (3555 − 1390) / 3555
  assert.equal(r.apres.coutTotal, 1390);
  assert.equal(r.patch.prix_unitaire, 3555);
  assert.equal(r.patch.calcul_detail.heures_unitaires, 42);
  assert.equal(r.patch.calcul_detail.materiaux.length, 4);
  assert.equal(r.patch.item, "E-900 : Installation électrique fictive comprenant 12 prises");
  assert.equal(r.patch.ajustements_ligne, AJ);
  // Coefficient / taux / quantité / zone / TVA non touchés
  for (const k of ["coef_vente", "taux_horaire_vente", "quantite", "zone", "tva_pct", "mode_coefficient_ligne"]) assert.ok(!(k in r.patch), k);
});

const LIGNE_AJ = { ...LIGNE, ...calculerLigneAjustee(LIGNE, AJ).patch };

ok("ligne ajustée : repère, résumé et total d'heures du devis", () => {
  assert.ok(ligneEstAjustee(LIGNE_AJ));
  assert.ok(!ligneEstAjustee(LIGNE));
  const res = resumerAjustements(LIGNE_AJ);
  assert.ok(res.some(t => t.startsWith("Heures : 42")), res.join(" | "));
  assert.ok(res.some(t => t.startsWith("Ajouté : Prise en saillie")));
  assert.ok(res.includes("Texte du devis modifié"));
  // 2 unités × 42 h
  assert.equal(heuresDevis([LIGNE_AJ]).total, 84);
});

ok("rouvrir la fenêtre retrouve les ajustements, statuts corrects", () => {
  const b2 = brouillonDepuisLigne(LIGNE_AJ);
  assert.equal(b2.heures, 42);
  assert.equal(b2.texte, AJ.texte);
  const st = Object.fromEntries(b2.materiaux.map(m => [m.materiau_id, statutMateriau(m)]));
  assert.deepEqual(st, { prise: "modifie", boite: "modifie", cable: "base", saillie: "ajoute" });
  assert.equal(baseDepuisLigne(LIGNE_AJ).cout_materiaux, 146);   // la base reste l'ouvrage
});

ok("retirer un matériau (quantité 0)", () => {
  const b3 = brouillonDepuisLigne(LIGNE);
  b3.materiaux = b3.materiaux.map(m => m.materiau_id === "cable" ? { ...m, quantite: 0 } : m);
  const { ajustements } = ajustementsDepuisBrouillon(b3);
  const r = calculerLigneAjustee(LIGNE, ajustements);
  assert.equal(r.apres.coutMateriaux, 96);
  assert.equal(r.patch.calcul_detail.materiaux.length, 2);
  assert.equal(statutMateriau({ quantiteBase: 100, quantite: 0 }), "retire");
});

ok("tout remettre comme l'ouvrage : prix et texte d'origine, ajustements effacés", () => {
  const r = calculerLigneAjustee(LIGNE_AJ, null);
  assert.equal(r.apres.prix, 3419);
  assert.equal(r.patch.item, LIGNE.item);
  assert.equal(r.patch.ajustements_ligne, null);
  assert.equal(r.patch.calcul_detail.heures_unitaires, 40);
});

ok("saisies invalides refusées (heures nulles, texte vide, quantité négative)", () => {
  const b4 = brouillonDepuisLigne(LIGNE);
  assert.ok(ajustementsDepuisBrouillon({ ...b4, heures: 0 }).erreurs.length > 0);
  assert.ok(ajustementsDepuisBrouillon({ ...b4, texte: "   " }).erreurs.length > 0);
  assert.ok(ajustementsDepuisBrouillon({ ...b4, materiaux: b4.materiaux.map((m, i) => i === 0 ? { ...m, quantite: -1 } : m) }).erreurs.length > 0);
});

ok("ligne à prix saisi à la main : ajustement impossible", () => {
  const r = calculerLigneAjustee({ id: "x", item: "Ancienne ligne", prix_unitaire: 100, calcul_version: "" }, null);
  assert.equal(r.possible, false);
});

ok("actualisation ↻ : les ajustements sont réappliqués sur la nouvelle base", () => {
  // La bibliothèque change : la prise passe à 6 €, le câble à 120 ml, cadence 38 h.
  const MATS2 = MATS.map(m => m.id === "prise" ? { ...m, prix_unitaire: 6 } : m);
  const O2 = { ...OUVRAGE, cadence: 38, materiaux_liens: OUVRAGE.materiaux_liens.map(l => l.materiau_id === "cable" ? { ...l, quantite: 120 } : l) };
  const aj = lireAjustements(LIGNE_AJ);
  const oLigne = ouvrageAjuste(O2, aj);
  const c2 = calculerOuvrage(oLigne, { ...CTX, materiaux: MATS2 });
  assert.ok(c2.complet, c2.erreurs.join(", "));
  const patch = { ...appliquerActualisation(LIGNE_AJ, oLigne, c2), ajustements_ligne: rebaserAjustements(aj, O2, MATS2) };
  // texte et heures ajustés gardés ; câble suit la bibliothèque (120 ml)
  assert.equal(patch.item, "E-900 : Installation électrique fictive comprenant 12 prises");
  assert.equal(patch.calcul_detail.heures_unitaires, 42);
  // matériaux : 12×6 + 12×1 + 120×0,5 + 1×8 = 152
  assert.equal(patch.cout_materiaux_unitaire, 152);
  assert.equal(patch.ajustements_ligne.base.cadence, 38);
  assert.equal(patch.ajustements_ligne.base.cout_materiaux, 16 * 6 + 16 + 60);
  assert.equal(patch.ajustements_ligne.heures_unitaires, 42);
  // Après actualisation, le recalcul sans nouveau changement est stable
  const l3 = { ...LIGNE_AJ, ...patch };
  assert.equal(calculerLigneAjustee(l3, lireAjustements(l3)).apres.prix, l3.prix_unitaire);
  // Pas de fausse différence de libellé quand rien n'a changé dans la bibliothèque
  const oSame = ouvrageAjuste(OUVRAGE, aj);
  const diffs = differencesSnapshot(LIGNE_AJ, oSame, calculerOuvrage(oSame, CTX));
  assert.ok(!diffs.some(d => d.champ === "item"), JSON.stringify(diffs));
});

ok("un ajustement devenu identique à la bibliothèque disparaît à l'actualisation", () => {
  const aj = { ...lireAjustements(LIGNE_AJ), heures_unitaires: 42, materiaux: {}, texte: null };
  const O3 = { ...OUVRAGE, cadence: 42 };
  assert.equal(rebaserAjustements(aj, O3, MATS), null);
});

ok("texte : code conservé, texte remplacé", () => {
  assert.equal(texteSansCode("E-002 : Texte"), "Texte");
  assert.equal(composerItem("E-002", "Nouveau"), "E-002 : Nouveau");
  assert.equal(composerItem("", "Sans code"), "Sans code");
});

console.log(`\n${n} vérifications réussies (données fictives).`);

// ─── Import du devis dans le Phasage ─────────────────────────────────────────
import { ajustementPourImport } from "../src/Renovation/ajustementsLigne.mjs";
console.log("Import du devis dans le Phasage :");
const LIGNE_AUTRE_ZONE = { ...LIGNE, id: "l2", zone: "Studio", quantite: "1" };

ok("ligne non ajustée : bibliothèque, comme avant", () => {
  assert.equal(ajustementPourImport({ bibliothequeId: "o-elec", libelle: LIGNE.item, quantite: 2 }, [LIGNE]).statut, "aucune");
  assert.equal(ajustementPourImport({ bibliothequeId: "o-autre", libelle: "x" }, [LIGNE_AJ]).statut, "aucune");
  assert.equal(ajustementPourImport({ bibliothequeId: null }, [LIGNE_AJ]).statut, "aucune");
});

ok("ligne ajustée retrouvée par son texte : heures et matériaux ajustés", () => {
  const r = ajustementPourImport({ bibliothequeId: "o-elec", libelle: LIGNE_AJ.item, quantite: 2 }, [LIGNE_AUTRE_ZONE, LIGNE_AJ]);
  assert.equal(r.statut, "ajustee");
  assert.equal(r.heuresUnitaires, 42);
  assert.deepEqual(r.materiauxLiens.map(m => [m.materiau_id, m.quantite]), [["prise", 12], ["boite", 12], ["cable", 100], ["saillie", 1]]);
});

ok("même ouvrage, plusieurs lignes : resserré sur la quantité", () => {
  const r = ajustementPourImport({ bibliothequeId: "o-elec", libelle: "E-900 : autre texte", quantite: 2 }, [LIGNE_AUTRE_ZONE, LIGNE_AJ]);
  assert.equal(r.statut, "ajustee");
  const r2 = ajustementPourImport({ bibliothequeId: "o-elec", libelle: "E-900 : autre texte", quantite: 1 }, [LIGNE_AUTRE_ZONE, LIGNE_AJ]);
  assert.equal(r2.statut, "aucune");
});

ok("lignes indiscernables de compositions différentes : signalé, jamais deviné", () => {
  const r = ajustementPourImport({ bibliothequeId: "o-elec", libelle: "E-900 : autre texte", quantite: 9 }, [LIGNE_AUTRE_ZONE, LIGNE_AJ]);
  assert.equal(r.statut, "ambigu");
  assert.equal(r.nb, 2);
});

console.log(`\n${n} vérifications réussies au total (données fictives).`);
