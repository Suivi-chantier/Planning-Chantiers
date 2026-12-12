// Vérifie la tâche 11 du projet refonte-page-operation-fiche-chantier
// (présentation de la FICHE CHANTIER, demande de François du 05/12/2026) :
//   - module pur bandeauFicheChantier.mjs : chaque case du bandeau reprend une
//     valeur DÉJÀ calculée par la fiche, et une absence reste écrite (« … »,
//     « non renseigné », « non calculable », « illisible », « indisponible »,
//     « pas de relevé »), jamais 0 ;
//   - fiche chantier : bandeau MobileHero branché sur les mêmes variables que
//     les onglets (finances, avancement, budgetChantier.margePrev de la fiche,
//     courbe de production, bandeau de facturation, sommets QCD + corrections
//     manuelles), actions de l'ancien en-tête conservées ;
//   - facturation et relevés de production lus UNE fois par la fiche et
//     partagés entre le bandeau et les onglets (aucune lecture en double) ;
//   - contenu en cartes, secondaire repliable (MobileSection), matériaux en
//     cartes sur téléphone, aucune section perdue.
// Aucun réseau, aucune base : exemple issu des tests, données fictives.
//   node scripts/verif-bandeau-fiche-chantier.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tuilesBandeauFicheChantier, sommetsQCDFiche, TONS_BANDEAU_FICHE, ATTENTE } from "../src/Renovation/bandeauFicheChantier.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const T = TONS_BANDEAU_FICHE;
const eur = (v) => `${Math.round(v)} €`;          // mise en forme fictive
const eurF = (v) => `F${Math.round(v)}`;          // celle de l'onglet Facturation (fictive)
const libelle = (axe, s) => `${axe}:${s.statut}${s.demarrage ? ":demarrage" : ""}`; // libellé QCD fictif
const tuile = (ts, cle) => ts.find((t) => t.cle === cle);

// exemple issu des tests, données fictives
const FIN = { prixVendu: 40000, fin: { brut: {} }, margeProbable: 3000 };
const SERIE = { renseigne: true, points: [
  { mois: "2026-10", label: "octobre 2026", cumul: 20000 },
  { mois: "2026-11", label: "novembre 2026", cumul: 31000 },
] };
const BANDEAU_FACT = { emis: 24000, encaisse: 20000, resteAFacturer: 16000, resteAEncaisser: 4000, pctEmis: 60, pctEncaisse: 50 };
const QCD = { qualite: { statut: "gris" }, cout: { statut: "rouge" }, delai: { statut: "gris", demarrage: true } };

const complet = (surcharge = {}) => tuilesBandeauFicheChantier({
  charge: true, aPhasage: true, finances: FIN, avancement: 72, eur,
  margePrevue: { renseigne: true, valeur: 5000 },
  production: { pret: true, erreur: null, serie: SERIE },
  facturation: { pret: true, erreur: null, erreurProgbat: null, bandeau: BANDEAU_FACT, eur: eurF },
  qcd: { qcd: QCD, overrides: { qualite: { statut: "vert" } }, libelle },
  ...surcharge,
});

test("1. module pur (ni Supabase, ni horloge, ni navigateur) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/bandeauFicheChantier.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/localStorage|window\.|document\./.test(s), "aucun effet de bord navigateur");
  assert.match(lire("src/Renovation/bandeauFicheChantier.js"), /export \* from "\.\/bandeauFicheChantier\.mjs"/);
  // Mêmes briques que le bandeau de l'opération (écart des marges, dernier point de production).
  assert.match(s, /from "\.\/phasageKpi\.mjs"/);
  assert.match(s, /from "\.\/bandeauOperation\.mjs"/);
});

test("2. six cases, dans l'ordre, chacune ouvre son onglet", () => {
  const ts = complet();
  assert.deepEqual(ts.map((t) => t.cle), ["vendu", "avancement", "production", "marges", "facturation", "qcd"]);
  assert.deepEqual(ts.map((t) => t.onglet), ["financier", "tableau-de-bord", "financier", "financier", "facturation", "tableau-de-bord"]);
  const ongletsFiche = lire("src/Renovation/ongletsFicheChantier.mjs");
  for (const t of ts) assert.ok(ongletsFiche.includes(`id: "${t.onglet}"`), `onglet ${t.onglet} existe sur la fiche`);
});

test("3. valeurs reprises telles quelles (aucun calcul) — exemple issu des tests, données fictives", () => {
  const ts = complet();
  assert.equal(tuile(ts, "vendu").valeur, "40000 €");
  assert.equal(tuile(ts, "vendu").sous, "somme des ouvrages");
  assert.equal(tuile(ts, "avancement").valeur, "72%");
  assert.equal(tuile(ts, "avancement").barre, 72);
  assert.equal(tuile(ts, "production").valeur, "31000 €", "dernier point de la courbe");
  assert.match(tuile(ts, "production").sous, /novembre 2026/);
  assert.equal(tuile(ts, "marges").valeur, "5000 € → 3000 €", "marge prévue DE LA FICHE → marge probable");
  assert.match(tuile(ts, "marges").sous, /^Écart −2000 € \(probable − prévue\)$/);
  assert.equal(tuile(ts, "marges").tonSous, T.ATTENTION, "même santé que la carte partagée");
  assert.equal(tuile(ts, "facturation").valeur, "F24000", "mise en forme de l'onglet Facturation");
  assert.equal(tuile(ts, "facturation").sous, "reste à facturer F16000 · 60 % du marché");
});

test("4. QCD : les 3 sommets du bloc Pilotage QCD, correction manuelle prioritaire", () => {
  const q = tuile(complet(), "qcd");
  assert.deepEqual(q.sommets.map((x) => [x.lettre, x.statut, x.force]), [["Q", "vert", true], ["C", "rouge", false], ["D", "gris", false]]);
  assert.deepEqual(q.sommets.map((x) => x.libelle), ["qualite:vert", "cout:rouge", "delai:gris:demarrage"],
    "libellés fournis par l'écran (qcdStatutLabel), même argument que le BandeauQCD");
  assert.match(q.sous, /forcé à la main : Qualité/);
  // Sans phasage : sommets gris (placeholder du BandeauQCD), dit en clair.
  const sans = sommetsQCDFiche({ qcd: null, overrides: null, libelle });
  assert.ok(sans.every((x) => x.statut === "gris"));
  const tSans = tuile(complet({ aPhasage: false, finances: null, qcd: { qcd: null, overrides: null, libelle } }), "qcd");
  assert.match(tSans.sous, /aucun phasage lié/);
});

test("5. lecture en cours : « … » partout, jamais 0", () => {
  const ts = tuilesBandeauFicheChantier({ charge: false, eur, production: { pret: false }, facturation: { pret: false }, qcd: {} });
  for (const t of ts) {
    assert.equal(t.valeur, ATTENTE, `${t.cle} en lecture`);
    assert.ok(!/\b0 €/.test(t.valeur));
  }
});

test("6. impossibilités écrites en clair, jamais un zéro", () => {
  // Sans phasage
  const sans = complet({ aPhasage: false, finances: null, avancement: 0, margePrevue: { renseigne: false, valeur: null } });
  assert.equal(tuile(sans, "vendu").valeur, "non renseigné");
  assert.equal(tuile(sans, "avancement").valeur, "non calculable", "avancement 0 sans phasage n'est pas « 0% »");
  assert.equal(tuile(sans, "marges").valeur, "non calculable");
  assert.equal(tuile(sans, "facturation").valeur, "indisponible");
  // Prix de vente non renseigné
  const sansPrix = complet({ finances: { prixVendu: 0, fin: { brut: {} }, margeProbable: 0 } });
  assert.equal(tuile(sansPrix, "vendu").valeur, "non renseigné");
  assert.equal(tuile(sansPrix, "marges").valeur, "non calculable");
  // Une seule des deux marges
  const v1 = complet({ finances: { prixVendu: 40000, fin: null, margeProbable: 0 } });
  assert.equal(tuile(v1, "marges").valeur, "5000 € → ?");
  assert.match(tuile(v1, "marges").sous, /marge probable non calculable/);
  assert.equal(tuile(v1, "marges").tonSous, T.INCONNU);
  const sansPrev = complet({ margePrevue: { renseigne: false, valeur: null } });
  assert.equal(tuile(sansPrev, "marges").valeur, "? → 3000 €");
  // Production : erreur, lecture, aucun relevé
  assert.equal(tuile(complet({ production: { pret: true, erreur: "x", serie: null } }), "production").valeur, "illisible");
  assert.equal(tuile(complet({ production: { pret: false } }), "production").valeur, ATTENTE);
  const vide = tuile(complet({ production: { pret: true, serie: { renseigne: false, points: [], raison: "Aucun relevé enregistré pour ce chantier." } } }), "production");
  assert.equal(vide.valeur, "pas de relevé");
  assert.equal(vide.sous, "Aucun relevé enregistré pour ce chantier.");
  // Mois-trou après le dernier point : signalé, pas comblé
  const trou = tuile(complet({ production: { pret: true, serie: { points: [...SERIE.points, { mois: "2026-12", label: "décembre 2026", cumul: null }] } } }), "production");
  assert.equal(trou.valeur, "31000 €");
  assert.match(trou.sous, /1 mois suivant sans relevé/);
  // Facturation : erreurs et lecture
  assert.equal(tuile(complet({ facturation: { pret: true, erreur: "boom" } }), "facturation").valeur, "illisible");
  assert.equal(tuile(complet({ facturation: { pret: true, erreurProgbat: "boom", bandeau: BANDEAU_FACT } }), "facturation").valeur, "illisible",
    "factures ProGBat illisibles : on ne montre pas un total qui les ignorerait");
  assert.equal(tuile(complet({ facturation: { pret: false, bandeau: BANDEAU_FACT } }), "facturation").valeur, ATTENTE);
  assert.equal(tuile(complet({ facturation: { pret: true, bandeau: {} } }), "facturation").valeur, "non calculable");
  // Aucune case ne vaut « 0 € » quand la donnée manque.
  for (const ts of [sans, sansPrix, v1]) for (const t of ts) assert.notEqual(t.valeur, "0 €", t.cle);
});

// ─── Branchement dans la fiche chantier ─────────────────────────────────────
const page = lire("src/Renovation/PageChantiers.jsx");
const vue = page.slice(page.indexOf("// ─── VUE DÉTAILLÉE"), page.indexOf("{/* Lightbox galerie */}"));
const iMenu = vue.indexOf("<MenuOngletsHorizontal ");
const bandeau = vue.slice(0, iMenu);

test("7. bandeau MobileHero branché sur les variables de la fiche (aucune nouvelle formule)", () => {
  assert.match(page, /import \{ tuilesBandeauFicheChantier, TONS_BANDEAU_FICHE \} from "\.\/bandeauFicheChantier\.js";/);
  assert.match(bandeau, /<MobileHero accent=\{acc\.accent\}/);
  for (const e of [
    "charge: !loading, aPhasage: !!selectedPhasage, finances, avancement, eur: fmt,",
    "const margePrevRensBandeau = !!budgetChantier && budgetChantier.prixVendu > 0;",
    "valeur: margePrevRensBandeau ? budgetChantier.margePrev : null",
    "production: { pret: productionFiche.pret, erreur: productionFiche.erreur, serie: productionFiche.production }",
    "bandeau: lectureFact.bandeau, eur: eurFacturationChantier",
    "erreur: erreurFactures, erreurProgbat: lectureFact.progbat.erreurLecture || null,",
    "qcd: { qcd, overrides: qcdOverrides, libelle: qcdStatutLabel }",
    "onClick={() => setOngletFiche(t.onglet)}",
  ]) assert.ok(bandeau.includes(e), `bandeau : ${e}`);
  // La marge prévue de la carte du Financier est la même expression.
  assert.match(page, /const margePrevRens = stFiche \? finances\.fin\.margePrev\.renseigne : !!budgetChantier && budgetChantier\.prixVendu > 0;/);
  assert.match(page, /const margePrevValeur = stFiche \? finances\.fin\.brut\.margePrevChantier : budgetChantier\?\.margePrev;/);
  assert.match(page, /prevue=\{\{ valeur: margePrevRens \? margePrevValeur : null, renseigne: margePrevRens,/);
  // Chantier interne : pas la marge du Phasage. Seul un chantier sous-traité
  // (tâche 5 du projet « Chantiers sous-traités ») lit la marge prévue du
  // module, dans le bandeau comme dans la carte : vendu − montant sous-traité.
  assert.equal((bandeau.match(/margePrevChantier/g) || []).length, 1, "marge du module : chantier sous-traité seulement");
  assert.ok(bandeau.includes("? { renseigne: finances.fin.margePrev.renseigne, valeur: finances.fin.brut.margePrevChantier, raison: stBandeau.raison }"), "bandeau : sous-traité → marge du module");
});

test("8. actions de l'ancien en-tête conservées dans le bandeau, mêmes conditions", () => {
  for (const e of [
    "if (onOuvrirOperation && selectedChantier?.operation_id) { onOuvrirOperation(selectedChantier.operation_id); return; }",
    "filArianeChantier(selectedChantier, cvD.operations || [])",
    'aria-label="Fil d\'Ariane"',
    "<StatutBadge statut={getStatut(selectedChantier, selectedPhasage)}/>",
    "statutMenuOpen && setChantiers && !estChantierPerdu(selectedChantier)",
    "onClick={() => changerStatutChantier(s)}",
    "setChantiers && peutMarquerPerdu(selectedChantier).ok",
    "setChantiers && estChantierPerdu(selectedChantier)",
    "<ResumePerte chantier={selectedChantier}",
    "selectedPhasage.chantier_nom",
    "Aucun phasage trouvé pour ce chantier",
    "onClick={exporterPreparationPDF} disabled={prepPdfBusy}",
    '{prepPdfBusy ? "Préparation…" : "Préparation PDF"}',
  ]) assert.ok(bandeau.includes(e), `en-tête : ${e}`);
  assert.equal((vue.match(/<MarquerPerduModal /g) || []).length, 1);
  assert.equal((vue.match(/<AnnulerPerteModal /g) || []).length, 1);
  // Menu de statut en position fixe (le bandeau coupe ce qui dépasse).
  assert.match(bandeau, /position: "fixed", top: statutMenuPos\?\.top/);
  // Bandeau fiche sécurité et modales sous le bandeau, au-dessus des onglets.
  const iHero = bandeau.indexOf("<MobileHero ");
  for (const m of ["<BandeauFicheSecurite ", "<ModaleDemarrageBloque ", "<FicheSecuriteChantier "]) {
    const i = bandeau.indexOf(m);
    assert.ok(i > iHero, `${m} sous le bandeau, hors des onglets`);
  }
});

test("9. lectures remontées : une seule lecture, partagée par le bandeau et les onglets", () => {
  const fact = lire("src/Renovation/FacturationChantier.jsx");
  assert.match(fact, /export function useLectureFacturationChantier\(\{ chantierId, etat, montantRef, actif = true \}\)/);
  assert.match(fact, /const progbat = useFacturesProgbat\(actif \? chantierId : null\);/);
  assert.equal((fact.match(/useFacturesProgbat\(/g) || []).length, 2, "définition + un seul appel");
  assert.equal((fact.match(/bandeauFacturation\(\{ croisement, totaux \}\)/g) || []).length, 1, "un seul bandeauFacturation");
  assert.equal((fact.match(/croiserEcheancierProgbat\(\{/g) || []).length, 1, "un seul croisement");
  assert.match(fact, /const \{ progbat, croisement, bandeau \} = lecture;/, "l'onglet lit le résultat de la fiche");
  assert.match(page, /const lectureFact = useLectureFacturationChantier\(\{\s*chantierId: cvChantierId, etat: etatFact, montantRef: montantRefFact, actif: !!selectedPhasage,/);
  assert.match(page, /lecture=\{lectureFact\}/);
  // Relevés de production : la requête existe une seule fois dans la fiche.
  assert.equal((page.match(/from\("chantier_releves_journaliers"\)/g) || []).length, 1);
  assert.match(page, /function useRelevesProductionChantier\(chantierId\)/);
  assert.match(page, /const productionFiche = useRelevesProductionChantier\(selected \|\| null\);/);
  assert.match(page, /serieProductionGeneree\(lu\.lignes\)/);
  // Hooks avant le `return` anticipé de la vue liste.
  const iListe = page.indexOf("// ─── VUE LISTE");
  for (const h of ["useLectureFacturationChantier({", "useRelevesProductionChantier(selected", "useIsMobile();\n  const todayCV", "useState(null);\n  useEffect(() => {\n    if (!cvChantierId)"]) {
    const i = page.indexOf(h);
    assert.ok(i > 0 && i < iListe, `hook avant le return anticipé : ${h.split("\n")[0]}`);
  }
  assert.ok(!/\buse[A-Z]\w*\(/.test(vue), "aucun use…() dans le rendu de la fiche");
});

test("10. contenu en cartes, secondaire repliable, aucune section perdue", () => {
  for (const t of ["Notes du terrain (ouvriers)", "Budget prévisionnel & suivi des coûts", "Suivi des heures par ouvrage",
    "Activité équipe récente", "Suggestions des ouvriers"]) {
    assert.match(vue, new RegExp(`<MobileSection T=\\{T\\} accent=\\{acc\\.accent\\} icon=\\{\\w+\\} title="${t.replace(/[()&]/g, "\\$&")}"`), `section repliable : ${t}`);
  }
  assert.match(vue, /<MobileEmptyState T=\{T\} icon=\{ClipboardList\} title="Aucun compte rendu client pour ce chantier\."/);
  assert.match(vue, /isMobileFiche \? \(\s*\/\* Tâche 11 : sur téléphone, une carte par ligne/, "matériaux en cartes sur téléphone");
  assert.ok(vue.includes('{l.coutPrev > 0 ? fmt(l.coutPrev) : "—"}') && vue.includes('{l.coutReel > 0 ? fmt(l.coutReel) : "—"}'), "mêmes valeurs que le tableau");
  // Inventaire de la tâche 7 : chaque bloc reste présent une fois.
  for (const m of ["<FriseCycleVie ", "<BandeauQCD ", "<FacturationChantier ", "<BlocReferenceFinanciere ", "<NotesChantier ",
    "<PageNotesOuvriers ", "<PageSuggestionsMateriaux ", "<ChecklistTodosChantiers ", "<PhotosOperation "]) {
    assert.equal(vue.split(m).length - 1, 1, `${m} une seule fois`);
  }
  // Les 4 cartes du Financier restent (Budget restant / Heures ne sont pas dans le bandeau).
  assert.match(vue, /<KpiMargePrevueProbable T=\{T\}/);
  assert.match(vue, /label="Budget restant"/);
  assert.match(vue, /label="Heures"/);
});

test("11. points d'entrée vers un onglet inchangés", () => {
  assert.match(page, /useState\(\(\) => ongletFicheValide\(ongletDemande\)\)/);
  assert.match(page, /\} else \{\s*setOngletFiche\(onglet\);\s*\}/);
  assert.match(lire("src/App.jsx"), /initialSelectedId=\{actif\?chantierToOpen:null\} ongletDemande=\{actif\?ongletFicheToOpen:null\}/);
  assert.match(lire("src/Renovation/FacturationOperation.jsx"), /onOpenChantier\(l\.id, "facturation"\)/);
  assert.match(lire("src/Renovation/PhotosOperation.jsx"), /onOpenChantier\(l\.id, "photo"\)/);
});

test("12. présentation : commentaire de tête, droits inchangés, journal", () => {
  assert.match(page.slice(0, 2000), /Présentation \(demande de François du 05\/12\/2026, tâche 11/);
  assert.ok(!/bandeauFicheChantier|useLectureFacturationChantier/.test(lire("src/access.js")), "droits d'accès inchangés");
  assert.ok(lire("src/Renovation/journalMaj.js").includes('titre: "Fiche chantier : nouvelle présentation"'));
});

console.log(`\n${n} vérifications « fiche chantier : bandeau et nouvelle présentation » passées.`);
