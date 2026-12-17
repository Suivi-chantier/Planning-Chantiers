#!/usr/bin/env node
// Projet « Phasage sur téléphone, interface repensée (v2) » — tâche 2 : tout
// le chantier sur un écran (src/Renovation/PhasageV2.jsx), module pur
// src/Renovation/vueChantierMobilePhasage.mjs et recherche unique
// (src/Renovation/rechercheTachesPhasage.mjs : tâche, pièce, ouvrier).
//
//   node scripts/verif-phasage-mobile-chantier-ecran.mjs
//
// 1. Module pur, testé sur des exemples (données fictives) : regroupement par
//    lot (ordre des lots, « Sans lot »), compteurs f/t tâches, lots terminés
//    repliés, lots vides, dépassement = même règle que la carte (et hors devis
//    exclu), avancements = ceux de chantierFinance / de l'écran, filtres
//    « Reste à faire », « Cette semaine » (date du jour donnée, aucune date
//    → dit clairement), « Par pièce » (« Sans pièce », aucune pièce).
// 2. Recherche unique : pièce → ses tâches, ouvrier par nom ou initiales →
//    ses tâches, recherche vide, aucun résultat.
// 3. Écran (contrôles statiques) : téléphone seulement et hors sous-traité ;
//    niveau « Ouvrages d'un lot » absent sur téléphone ; toucher un ouvrage
//    ouvre ses tâches ; actions existantes toujours atteignables ; cibles
//    ≥ 44 px, textes ≥ 13 px (noms ≥ 15 px) ; ordinateur intact (colonnes
//    Lots et Ouvrages d'origine rendues hors téléphone).
// Node pur, aucune dépendance, aucun accès réseau, aucune base.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const sansCommentaires = (src) => src
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

// ─── 1. Module pur (exemples : données fictives) ──────────────────────────
const V = await import("../src/Renovation/vueChantierMobilePhasage.mjs");
const F = await import("../src/chantierFinance.mjs");
const SRC_V = lire("src/Renovation/vueChantierMobilePhasage.mjs");
exiger(lire("src/Renovation/vueChantierMobilePhasage.js").includes('export * from "./vueChantierMobilePhasage.mjs";'),
  "façade vueChantierMobilePhasage.js : export * from \"./vueChantierMobilePhasage.mjs\"");
exiger(!/supabase|Date\.now|new Date|Date\(|fetch\(|localStorage|document\.|window\./.test(sansCommentaires(SRC_V)),
  "vueChantierMobilePhasage.mjs : module pur (aucun accès Supabase, horloge, réseau ou navigateur)");
exiger(/import \{[^}]*avancementOuvrage[^}]*tacheHeuresReelles[^}]*tacheHeuresVendues[^}]*couleurDepassement[^}]*tacheHorsDevis[^}]*ouvragesDuLot[^}]*\} from "\.\.\/chantierFinance\.mjs"/.test(SRC_V),
  "module : avancement, heures, dépassement et lots lus dans chantierFinance (aucune nouvelle règle)");

const LOTS = [
  { id: "dem", label: "FICTIF Démolition", couleur: "#e05c5c" },
  { id: "elec", label: "FICTIF Électricité", couleur: "#eab308" },
  { id: "plomb", label: "FICTIF Plomberie", couleur: "#06b6d4" },
  { id: "vide", label: "FICTIF Lot vide", couleur: "#888888" },
];
const PIECES = [{ id: "sdb", nom: "FICTIF Salle de bain" }, { id: "cui", nom: "FICTIF Cuisine" }];
const t = (id, avancement, x = {}) => ({ id, nom: `FICTIF tâche ${id}`, avancement, ouvriers: [], ...x });
const OUVRAGES = [
  { id: "o1", lot_id: "dem", libelle: "FICTIF Dépose", taches: [t("a", 100, { piece_id: "cui" }), t("b", 100)] },
  { id: "o2", lot_id: "elec", libelle: "FICTIF Tableau", taches: [
    t("c", 100, { heures_vendues: 2, heures_reelles: 3 }),                         // finie ET dépassée
    t("d", 50, { heures_vendues: 2, heures_reelles: 2.5, date_prevue: "2026-12-16", piece_id: "sdb" }), // dépassée
    t("e", 0, { heures_vendues: 2, heures_reelles: 2 }),                           // égale : pas dépassée
    t("f", 0, { hors_devis: true, heures_reelles: 9 }),                            // hors devis : jamais dépassée
    t("g", 120, { heures_vendues: 0, heures_reelles: 5 }),                         // rien de prévu : pas dépassée ; 120 → 100 (finie)
  ] },
  { id: "o3", lot_id: "plomb", libelle: "FICTIF Salle de bain", libelle_perso: "FICTIF SDB complète",
    taches: [t("h", 100, { piece_id: "sdb", ouvriers: ["Stéphane FICTIF"] }), t("i", 30, { piece_id: "sdb", ouvriers: ["Stéphane FICTIF", "Julie FICTIF"], date_prevue: "2026-12-21" })] },
  { id: "o4", lot_id: "plomb", libelle: "FICTIF Chaufferie", taches: [] },
  { id: "o5", lot_id: null, libelle: "FICTIF Nettoyage", taches: [t("j", 0, { piece_id: "pc-supprimee" })] },
  { id: "o6", lot_id: "lot-inconnu", libelle: "FICTIF Divers", taches: [t("k", 100)] },
];
// Avancements de lot : ceux que l'écran affiche (fin.lots) — ici fictifs.
const AV_LOTS = { dem: 100, elec: 54, plomb: 65, _orphans: 50 };
const ids = (g) => g.map(x => x.id).join(",");

let v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, avancementLots: AV_LOTS, pieces: PIECES, aujourdhui: "2026-12-17" });
exiger(v.mode === "lots", "sans filtre : regroupement par lot");
exiger(ids(v.groupes) === "elec,plomb,_orphans", `lots non terminés dans l'ordre de la liste, puis « Sans lot » (trouvé ${ids(v.groupes)})`);
exiger(ids(v.groupesTermines) === "dem", `lot à 100 % replié dans « lots terminés » (trouvé ${ids(v.groupesTermines)})`);
exiger(ids(v.lotsVides) === "vide", "lot sans ouvrage : compté dans les lots vides, pas affiché");
const orph = v.groupes.find(g => g.id === "_orphans");
exiger(orph && orph.label === "Sans lot" && ids(orph.lignes) === "o5,o6", "« Sans lot » : ouvrage sans lot ET ouvrage d'un lot inconnu (comme la colonne Lots)");
const elec = v.groupes.find(g => g.id === "elec");
exiger(elec.avancement === 54 && elec.nbOuvrages === 1, "lot : avancement = celui de l'écran (reçu en paramètre), nombre d'ouvrages");
const o2 = elec.lignes[0];
exiger(o2.nbTaches === 5 && o2.nbFinies === 2, `compteur f/t : 2/5 (finie = avancement ≥ 100, 120 compte comme 100) — trouvé ${o2.nbFinies}/${o2.nbTaches}`);
exiger(o2.nbDepassees === 2, `dépassées : 2 (réelles > prévues, hors devis exclu, rien de prévu exclu) — trouvé ${o2.nbDepassees}`);
exiger(o2.avancement === F.avancementOuvrage(OUVRAGES[1]), "avancement d'ouvrage = avancementOuvrage de chantierFinance (même chiffre que l'écran)");
// Dépassement : identique, tâche par tâche, à la règle de la carte.
for (const o of OUVRAGES) for (const x of o.taches) {
  const carte = !F.tacheHorsDevis(x) && F.couleurDepassement(F.tacheHeuresReelles(x, null), F.tacheHeuresVendues(x)) != null;
  exiger(V.tacheDepassee(x, null) === carte, `tâche ${x.id} : dépassement identique à la carte (rouge ⇔ dépassée)`);
}
// Pointages du registre : ils priment, comme sur la carte.
exiger(V.tacheDepassee(t("p", 0, { heures_vendues: 2, heures_reelles: 0 }), { p: [{ heures: 3 }] }) === true,
  "dépassement : heures du registre des pointages prises en compte (tacheHeuresReelles)");
const plomb = v.groupes.find(g => g.id === "plomb");
const o3 = plomb.lignes.find(l => l.id === "o3"), o4 = plomb.lignes.find(l => l.id === "o4");
exiger(o3.nom === "FICTIF SDB complète", "nom d'ouvrage : libellé de l'application (nom personnalisé)");
exiger(o4.nbTaches === 0 && o4.avancement === 0 && o4.fini === false, "ouvrage sans tâche : 0 %, jamais « fini »");
exiger(v.groupesTermines[0].lignes[0].fini === true, "ouvrage à 100 % : fini (barre verte)");
exiger(v.nbLignes === 6, `toutes les lignes comptées, lots terminés compris (trouvé ${v.nbLignes})`);

// Reste à faire
v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, avancementLots: AV_LOTS, resteAFaire: true });
exiger(!v.groupes.concat(v.groupesTermines).some(g => g.lignes.some(l => l.fini)), "« Reste à faire » : aucun ouvrage fini affiché");
exiger(v.nbOuvragesFinisMasques === 2, `« Reste à faire » : 2 ouvrages finis masqués annoncés (trouvé ${v.nbOuvragesFinisMasques})`);
exiger(v.groupesTermines.length === 0 && ids(v.groupes) === "elec,plomb,_orphans", "« Reste à faire » : lot terminé retiré, autres lots gardés");

// Cette semaine (date du jour donnée : jeudi 17/12/2026 → 14 au 20/12)
exiger(JSON.stringify(V.semaineDe("2026-12-17")) === '{"lundi":"2026-12-14","dimanche":"2026-12-20"}', "semaine du jeudi 17/12/2026 : du lundi 14 au dimanche 20");
exiger(JSON.stringify(V.semaineDe("2026-12-14")) === '{"lundi":"2026-12-14","dimanche":"2026-12-20"}', "un lundi est le premier jour de sa semaine");
exiger(JSON.stringify(V.semaineDe("2026-12-20")) === '{"lundi":"2026-12-14","dimanche":"2026-12-20"}', "un dimanche est le dernier jour de sa semaine");
exiger(JSON.stringify(V.semaineDe("2027-01-01")) === '{"lundi":"2026-12-28","dimanche":"2027-01-03"}', "semaine à cheval sur deux années");
exiger(V.semaineDe("n'importe quoi") === null, "date illisible : pas de semaine (jamais inventée)");
v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, avancementLots: AV_LOTS, cetteSemaine: true, aujourdhui: "2026-12-17" });
exiger(ids(v.groupes) === "elec" && ids(v.groupes[0].lignes) === "o2" && !v.aucuneDatePrevue,
  `« Cette semaine » : seul l'ouvrage ayant une tâche prévue du 14 au 20/12 (trouvé ${v.groupes.map(g => ids(g.lignes)).join("|")})`);
v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, avancementLots: AV_LOTS, cetteSemaine: true, aujourdhui: "2026-12-21" });
exiger(ids(v.groupes) === "plomb" && v.semaine.lundi === "2026-12-21", "« Cette semaine » : suit la date du jour donnée (semaine suivante)");
v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, avancementLots: AV_LOTS, cetteSemaine: true, aujourdhui: "2026-11-02" });
exiger(v.nbLignes === 0 && v.aucuneDatePrevue === false, "« Cette semaine » sans tâche prévue : liste vide MAIS des dates existent (message « aucune tâche prévue cette semaine »)");
const SANS_DATE = OUVRAGES.map(o => ({ ...o, taches: o.taches.map(x => ({ ...x, date_prevue: null })) }));
v = V.vueChantierMobile({ ouvrages: SANS_DATE, lots: LOTS, avancementLots: AV_LOTS, cetteSemaine: true, aujourdhui: "2026-12-17" });
exiger(v.aucuneDatePrevue === true && v.nbLignes === 0, "« Cette semaine » sans aucune date prévue dans le chantier : signalé (aucuneDatePrevue), pas une liste vide muette");
v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, cetteSemaine: true, aujourdhui: null });
exiger(v.dateIllisible === true && v.nbLignes === 0, "« Cette semaine » sans date du jour : signalé (dateIllisible)");

// Par pièce
v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, avancementLots: AV_LOTS, pieces: PIECES, parPiece: true });
exiger(v.mode === "pieces" && ids(v.groupes) === "sdb,cui,__sans_piece__", `« Par pièce » : pièces dans l'ordre, puis « Sans pièce » (trouvé ${ids(v.groupes)})`);
const sdb = v.groupes[0];
exiger(ids(sdb.lignes) === "o2,o3" && sdb.nbTaches === 3 && sdb.lignes.find(l => l.id === "o3").nbTachesPiece === 2,
  "« Par pièce » : ouvrages ayant une tâche dans la pièce, nombre de tâches de la pièce");
const sans = v.groupes[2];
exiger(sans.label === "Sans pièce" && ["o1", "o2", "o4", "o5", "o6"].every(id => sans.lignes.some(l => l.id === id)) && !sans.lignes.some(l => l.id === "o3"),
  "« Sans pièce » visible : tâches sans pièce, pièce supprimée, ouvrage sans tâche");
exiger(v.groupesTermines.length === 0 && v.aucunePiece === false, "« Par pièce » : pas de repli des lots terminés");
v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, pieces: [], parPiece: true });
exiger(v.aucunePiece === true && ids(v.groupes) === "__sans_piece__", "« Par pièce » sans pièce définie : signalé, tout « Sans pièce »");
v = V.vueChantierMobile({ ouvrages: OUVRAGES, lots: LOTS, pieces: PIECES, parPiece: true, resteAFaire: true });
exiger(!v.groupes.some(g => g.lignes.some(l => l.fini)), "« Par pièce » + « Reste à faire » : filtres combinés");
exiger(V.vueChantierMobile({}).nbLignes === 0 && V.vueChantierMobile().groupes.length === 0, "données absentes : aucun plantage");

// ─── 2. Recherche unique (exemples : données fictives) ────────────────────
const R = await import("../src/Renovation/rechercheTachesPhasage.mjs");
const tids = (l) => l.map(x => x.tacheId).join(",");
let r = R.rechercherPhasage(OUVRAGES, LOTS, PIECES, "salle de BAIN");
exiger(r.pieces.length === 1 && r.pieces[0].id === "sdb" && tids(r.pieces[0].liste) === "d,h,i" && r.pieces[0].total === 3,
  "pièce (sans accents ni majuscules) → ses tâches");
exiger(r.pieces[0].liste[0].lot === "FICTIF Électricité" && r.pieces[0].liste[0].ouvrage === "FICTIF Tableau", "résultat pièce : lot › ouvrage pour s'y rendre");
r = R.rechercherPhasage(OUVRAGES, LOTS, PIECES, "stephane");
exiger(r.ouvriers.length === 1 && r.ouvriers[0].nom === "Stéphane FICTIF" && tids(r.ouvriers[0].liste) === "h,i", "ouvrier par son nom (sans accent) → ses tâches");
r = R.rechercherPhasage(OUVRAGES, LOTS, PIECES, "jf");
exiger(r.ouvriers.length === 1 && r.ouvriers[0].nom === "Julie FICTIF" && r.ouvriers[0].initiales === "JF" && tids(r.ouvriers[0].liste) === "i",
  "ouvrier par ses initiales (« jf » → Julie FICTIF) → ses tâches");
r = R.rechercherPhasage(OUVRAGES, LOTS, PIECES, "S F");
exiger(r.ouvriers.some(o => o.nom === "Stéphane FICTIF"), "initiales avec espace (« S F ») reconnues");
exiger(R.initialesOuvrier("Stéphane FICTIF") === "SF" && R.initialesOuvrier("Karim") === "KA" && R.initialesOuvrier("") === "?",
  "initiales : règle des pastilles du phasage (2 lettres max)");
r = R.rechercherPhasage(OUVRAGES, LOTS, PIECES, "tâche k");
exiger(r.taches.total === 1 && r.total === 1, "tâche par son nom : toujours trouvée (recherche de la tâche 4 précédente)");
r = R.rechercherPhasage(OUVRAGES, LOTS, PIECES, "carrelage");
exiger(r.total === 0 && r.pieces.length === 0 && r.ouvriers.length === 0 && r.taches.total === 0, "aucune correspondance : total 0 (→ « Aucun résultat »)");
r = R.rechercherPhasage(OUVRAGES, LOTS, [...PIECES, { id: "ch2", nom: "FICTIF Chambre 2" }], "chambre");
exiger(r.total === 1 && r.pieces[0].total === 0, "pièce sans tâche : montrée (« aucune tâche rattachée »), pas « Aucun résultat »");
exiger(R.rechercherPhasage(OUVRAGES, LOTS, PIECES, "  ").total === 0, "recherche vide : rien n'est cherché");
exiger(R.rechercherPhasage(null, null, null, "x").total === 0, "données absentes : aucun plantage");

// ─── 3. Écran ─────────────────────────────────────────────────────────────
const P = sansCommentaires(lire("src/Renovation/PhasageV2.jsx"));
const tranche = (debut, fin) => {
  const i = P.indexOf(debut);
  if (i === -1) return "";
  const j = P.indexOf(fin, i + debut.length);
  return j === -1 ? "" : P.slice(i, j);
};
exiger(/import \{ vueChantierMobile as calculerVueChantierMobile \} from "\.\/vueChantierMobilePhasage";/.test(P), "PhasageV2.jsx : module importé par sa façade");
exiger(/const initiales = initialesOuvrier;/.test(P), "pastilles ouvriers : mêmes initiales que la recherche (une seule règle)");
exiger(/const chantierSurUnEcran = isMobile && !sousTraite;/.test(P), "liste du chantier : téléphone seulement, hors chantier sous-traité (comportement d'avant gardé)");
exiger(/const niveauMobile = selectedOuvrageId && !sousTraite \? "taches" : selectedLotId && !chantierSurUnEcran \? "ouvrages" : "lots";/.test(P),
  "niveau « Ouvrages d'un lot » : jamais sur téléphone (hors sous-traité)");
exiger(/className=\{`p2-cols show-\$\{niveauMobile\}`\}/.test(P), "panneau affiché sur téléphone = niveauMobile");
exiger(/\{chantierSurUnEcran \? vueChantierMobileUI\(\) : \(<>/.test(P), "colonne Lots : liste du chantier sur téléphone, colonne d'origine sinon");
exiger(/\{feuilleActionsChantierMobile\(\)\}/.test(P) && /if \(!a \|\| !chantierSurUnEcran\) return null;/.test(P), "feuille « ⋯ » : téléphone seulement");

const ui = tranche("const vueChantierMobileUI = () => {", "const feuilleActionsChantierMobile");
const feuille = tranche("const feuilleActionsChantierMobile = () => {", "const buildRapportHTML");
const ouvrir = tranche("const ouvrirOuvrageMobile = (ligne, pieceId = null) => {", "const vueChantierMobileUI");
const filtres = tranche("{chantierSurUnEcran && !rechercheMobileActive && (", "const ouvrirResultatRecherche");
exiger(ui && feuille && ouvrir && filtres, "éléments de la liste du chantier introuvables");
exiger(/calculerVueChantierMobile\(\{\s*ouvrages, lots, pointagesParTache, avancementLots, pieces,/.test(ui)
  && /aujourdhui: aujourdhuiLocalISO\(\)/.test(ui), "liste : données déjà chargées, date du jour passée en paramètre");
exiger(/avancementLot\(l\.id\)/.test(ui) && /avancementLot\("_orphans"\)/.test(ui), "avancement des lots : celui de l'écran (avancementLot)");
exiger(!/supabase|\.rpc\(|fetch\(|updateOuvrages|updateTache|updateOuvrage\(|enregistrer\(/.test(ui + ouvrir + filtres), "liste : aucune requête ni écriture");
exiger(/setSelectedOuvrageId\(ligne\.id\)/.test(ouvrir) && /setSelectedLotId\(/.test(ouvrir), "toucher un ouvrage : ouvre ses tâches (lot + ouvrage choisis)");
exiger(/if \(pieceId\) setPieceFiltre\(pieceId\);/.test(ouvrir), "« Par pièce » : l'ouvrage s'ouvre filtré sur la pièce (filtre existant)");
exiger(/data-ouvrage-mobile=\{String\(l\.id\)\}/.test(ui) && /el\.scrollIntoView\(\{ block: "center" \}\)/.test(P) && /setDernierOuvrageMobileId\(ligne\.id\)/.test(ouvrir),
  "retour : la liste revient sur le dernier ouvrage ouvert");
exiger(/`\$\{l\.nbFinies\}\/\$\{l\.nbTaches\} tâches`/.test(ui), "ligne : « f/t tâches »");
exiger(/l\.fini \? "#22c55e"/.test(ui) && /width: `\$\{l\.avancement\}%`/.test(ui), "ligne : barre d'avancement, verte si fini");
exiger(/\{l\.nbDepassees\} dépassée\{l\.nbDepassees > 1 \? "s" : ""\}/.test(ui), "ligne : badge « N dépassée(s) »");
exiger(/`\$\{nbO\(g\.nbOuvrages\)\} · \$\{g\.avancement\} %`/.test(ui), "lot : « N ouvrages · X % »");
exiger(/lot\$\{v\.groupesTermines\.length > 1 \? "s" : ""\} terminé/.test(ui) && /— afficher/.test(ui) && /setLotsTerminesOuverts/.test(ui),
  "lots terminés : repliés en bas, « ✓ N lots terminés — afficher »");
exiger(/Aucune tâche de ce chantier n'a de date prévue/.test(ui) && /Aucune tâche prévue cette semaine/.test(ui),
  "« Cette semaine » : absence de date et semaine vide dites clairement");
exiger(/Aucune pièce n'est définie pour ce chantier/.test(ui) && /setPiecesOuvert\(true\)/.test(ui), "« Par pièce » sans pièce : dit, et accès à la fenêtre Pièces");
exiger(/finis? masqué|fini\{v\.nbOuvragesFinisMasques > 1 \? "s" : ""\} masqué/.test(ui), "« Reste à faire » : nombre d'ouvrages finis masqués affiché");
exiger(/setShowEmptyLots/.test(ui), "lots vides : toujours dépliables (même réglage)");
exiger(/\["resteAFaire", "Reste à faire"\], \["cetteSemaine", "Cette semaine"\], \["parPiece", "Par pièce"\]/.test(filtres) && /aria-pressed=\{actif\}/.test(filtres),
  "pastilles « Reste à faire », « Cette semaine », « Par pièce »");
// Décision du 17/12/2026 : « Reste à faire » activé à chaque ouverture d'un
// chantier ; un appui le désactive (même bascule).
exiger(/const \[filtresChantierMobile, setFiltresChantierMobile\] = useState\(\{ resteAFaire: true, cetteSemaine: false, parPiece: false \}\);/.test(P)
  && /useEffect\(\(\) => \{ setFiltresChantierMobile\(\{ resteAFaire: true, cetteSemaine: false, parPiece: false \}\); \}, \[chantierId\]\);/.test(P),
  "« Reste à faire » activé par défaut, à chaque ouverture d'un chantier");
exiger(/onClick=\{\(\) => setFiltresChantierMobile\(f => \(\{ \.\.\.f, \[cle\]: !f\[cle\] \}\)\)\}/.test(P), "un appui désactive « Reste à faire » (même bascule)");
// Actions existantes toujours atteignables (feuille « ⋯ »).
exiger(/createOuvrage\(lot\.id\)/.test(feuille), "« + Ouvrage » : dans la feuille du lot (même fonction)");
exiger(/setMatPanel\(\{ type: "lot", id: lot\.id \}\)/.test(feuille) && /setMatPanel\(\{ type: "ouvrage", id: o\.id \}\)/.test(feuille),
  "Matériaux & commandes du lot et de l'ouvrage : dans les feuilles (même fenêtre)");
exiger(/setEditingOuvrageId\(o\.id\)/.test(feuille), "Modifier l'ouvrage (nom, lot, heures) : dans la feuille de l'ouvrage (même fenêtre)");
exiger(/heuresComparablesOuvrage\(o\)/.test(feuille) && /heuresHorsDevisOuvrage\(o\)/.test(feuille) && /heuresVenduesOuvrage\(o\)/.test(feuille)
  && /mentionHeuresPrevues\(o\)/.test(feuille) && /etatRepartition\(o\)/.test(feuille) && /avancementOuvrageDetail\(o\)/.test(feuille),
  "informations de l'ancienne ligne d'ouvrage (heures, hors devis, provenance, répartition, détail) : mêmes fonctions, dans la feuille");
exiger(/heuresReellesLot\(lot\.id\)/.test(feuille) && /heuresVenduesLot\(lot\.id\)/.test(feuille) && /avancementLotDetail\(lot\.id\)/.test(feuille),
  "informations du lot (heures, détail de l'avancement) : mêmes fonctions, dans la feuille");
exiger(/couleurDepassement\(hr, hv\)/.test(feuille), "heures en rouge : même règle (couleurDepassement)");

// Cibles et textes.
const nouveaux = [ui, feuille, filtres].join("\n");
const tailles = [...nouveaux.matchAll(/\b(?:minHeight|height|minWidth|width): (\d+)\b/g)].map(m => Number(m[1]))
  .filter(h => h > 0 && ![5, 8, 10].includes(h));       // barre (5), pastilles de couleur (8, 10) : décor, pas des cibles
exiger(tailles.length > 0 && tailles.every(h => h >= 44), `cibles d'au moins 44 px (trouvé ${tailles.join(", ")})`);
const polices = [...nouveaux.matchAll(/fontSize: (\d+)/g)].map(m => Number(m[1]));
exiger(polices.length > 0 && polices.every(f => f >= 13), `textes d'au moins 13 px (trouvé ${polices.join(", ")})`);
exiger(!/FONT\./.test(nouveaux), "pas de taille FONT.* (trop petite au doigt)");
exiger(/fontSize: 15, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" \}\}>\{l\.nom\}/.test(ui), "nom d'ouvrage : 15 px, une ligne");
exiger(/fontSize: 17, fontWeight: 800[^}]*\}\}>\{g\.label\}/.test(ui), "nom de lot : ≥ 15 px");
exiger(/minHeight: 52/.test(ui), "ligne d'ouvrage : ≈ 52 px");

// Ordinateur intact : colonnes Lots et Ouvrages d'origine.
const colonneLots = tranche("{chantierSurUnEcran ? vueChantierMobileUI() : (<>", "</>)}");
exiger(/lots\.filter\(l => showEmptyLots \|\| \(countByLot\[l\.id\] \|\| 0\) > 0 \|\| selectedLotId === l\.id\)\.map\(l => \{/.test(colonneLots)
  && /onClick=\{\(\) => \{ setSelectedLotId\(l\.id\); setSelectedOuvrageId\(null\); \}\}/.test(colonneLots)
  && /setMatPanel\(\{ type: "lot", id: l\.id \}\)/.test(colonneLots) && /onClick=\{\(\) => \{ setSelectedLotId\("_orphans"\); setSelectedOuvrageId\(null\); \}\}/.test(colonneLots),
  "ordinateur : colonne Lots d'origine (bulles, Sans lot, matériaux, glisser-déposer)");
exiger(/<button onClick=\{\(\) => createOuvrage\(selectedLotId\)\} style=\{addBtn\}>/.test(P) && /ouvragesLot\.map\(o => \{/.test(P)
  && /onClick=\{e => \{ e\.stopPropagation\(\); setEditingOuvrageId\(o\.id\); \}\}/.test(P),
  "ordinateur : colonne Ouvrages d'origine (+ Ouvrage, bulles, modifier)");
exiger(lire("src/hooks.js").includes('const requete = "(max-width: 767px)";'), "src/hooks.js : useIsMobile reste à 767 px");
exiger(/\.p2-cols\.show-lots \.p2-pane-lots\{display:flex!important\}/.test(lire("src/App.jsx")), "App.jsx : un panneau à la fois sur téléphone (inchangé)");

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur « tout le chantier sur un écran » (Phasage téléphone) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — Phasage sur téléphone : tout le chantier sur un écran (lots, ouvrages, f/t tâches, dépassées, lots terminés repliés), recherche tâche / pièce / ouvrier, filtres « Reste à faire », « Cette semaine », « Par pièce », actions existantes atteignables, ordinateur inchangé.");
