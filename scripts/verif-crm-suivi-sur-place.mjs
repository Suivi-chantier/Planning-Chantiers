#!/usr/bin/env node
// Vérifie la tâche 3 du projet simplification-crm : le Suivi de la fiche client agit sur place.
//
//   node scripts/verif-crm-suivi-sur-place.mjs
//
// Sans base ni réseau : module pur exécuté (ficheOffres.mjs, données fictives) + lecture statique des écrans.
//   - plus aucun changement d'onglet depuis le Suivi (plus d'`onOnglet(` dans FicheEnsemble) ;
//   - colonne de droite « À faire & activité » : saisie rapide (même écriture que l'onglet Activité), prochaine action et
//     « À faire maintenant » (actions déjà calculées par actionsAFaire, rien de recalculé), activité récente dépliable sur place ;
//     sous 1100 px elle passe sous le contenu ; « ＋ Note » y place le curseur au lieu de changer d'onglet ;
//   - Patrimoine et Documents s'ouvrent dans un panneau latéral (Fermer, Échap), la fiche est relue à la fermeture ;
//     la tuile Missions fait défiler jusqu'aux missions du même onglet ;
//   - missions en cours affichées une seule fois ; terminées et préconisations repliables ;
//   - aucun bouton perdu, une impossibilité reste visible, aucune écriture nouvelle.
// Projet fiche-client-salesforce, tâche 4 : la colonne devient « Activité · Historique » (maquette B) — saisie d'un
// échange en une fois, « À venir », « Passé » ; l'ancien onglet Activité y est absorbé. Les contrôles ci-dessous suivent
// la nouvelle colonne (détail : verif-fiche-client-activite.mjs).
// Données fictives uniquement (exemple issu des tests, données fictives).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as F from "../src/Invest/crm/ficheOffres.mjs";
import * as V from "../src/Invest/crm/crmV2Vue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const src = (n) => sansCommentaires(lire(`src/Invest/crm/${n}.jsx`));
const FICHE = src("FicheClientV2"), ENSEMBLE = src("FicheEnsemble"), COLONNE = src("FicheColonneActivite"), MISSIONS = src("FicheMissions");
const ACTIVITE = src("FicheActivite"), UI = src("ui"), OFFRES = sansCommentaires(lire("src/Invest/crm/ficheOffres.mjs"));

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

test("1. Suivi : plus aucun changement d'onglet (ni onOnglet, ni allerA, ni setOnglet dans FicheEnsemble)", () => {
  assert.ok(!/onOnglet\(/.test(lire("src/Invest/crm/FicheEnsemble.jsx")), "aucun onOnglet( dans FicheEnsemble");
  assert.ok(!/\bonOnglet\b|\ballerA\b|setOnglet/.test(ENSEMBLE));
  assert.ok(!/onOnglet\b/.test(COLONNE + MISSIONS), "ni dans la colonne de droite, ni dans les missions");
  assert.ok(!/onOnglet=/.test(FICHE), "la fiche ne transmet plus de saut d'onglet au Suivi");
});

test("2. colonne de droite présente à côté de tous les onglets ; une seule colonne sous 1100 px", () => {
  assert.match(FICHE, /import FicheColonneActivite from "\.\/FicheColonneActivite";/);
  assert.match(FICHE, /<aside className="fiche-colonne" aria-label="Activité et historique">\s*<FicheColonneActivite /);
  assert.match(FICHE, /<div className="fiche-grille">/);
  const css = FICHE.match(/const CSS_FICHE = `([\s\S]*?)`;/)?.[1] || "";
  assert.match(css, /\.fiche-grille\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(300px,380px\)/, "deux colonnes sur grand écran");
  assert.match(css, /@media \(max-width:1100px\)\{\.fiche-grille\{grid-template-columns:minmax\(0,1fr\)\}/, "une colonne sous 1100 px");
  assert.match(FICHE, /<style>\{CSS_FICHE\}<\/style>/);
  const centre = FICHE.indexOf('<div className="fiche-centre">'), col = FICHE.indexOf('<aside className="fiche-colonne"');
  assert.ok(centre > 0 && col > centre, "la colonne vient après le contenu : sous 1100 px elle passe dessous");
});

test("3. colonne Activité : noter un échange · à venir · passé, dans cet ordre (prochaine action en évidence retirée : l'en-tête la montre)", () => {
  const q = COLONNE.indexOf('titre="Noter un échange"'), a = COLONNE.indexOf("<AVenir "), r = COLONNE.indexOf("<Passe ");
  assert.ok(q > 0 && a > q && r > a, "ordre de la colonne");
  assert.match(COLONNE, /<SaisieEchange T=\{T\} client=\{client\} profil=\{profil\} [^>]*onAjoute=\{onAjoute\} signalNote=\{signalNote\} signalVu=\{signalVu\} typeInitial=\{typeNote\} \/>/);
});

test("4. saisie d'un échange = la seule écriture de note de la fiche (invest_notes, types existants), aucune nouvelle", () => {
  const ecritures = ["FicheClientV2", "FicheEnsemble", "FicheColonneActivite", "FicheMissions", "FicheActivite", "ui"].map(src).join("\n");
  assert.equal((ecritures.match(/from\("invest_notes"\)\.insert\(/g) || []).length, 1, "une seule écriture de note");
  assert.match(ACTIVITE, /export async function ecrireNote\(/);
  assert.match(COLONNE, /ecrireNote\(p\.note\)/);
  const types = lire("src/Invest/crm/ficheClientVue.mjs").match(/export const TYPES_SAISIE = Object\.freeze\(\[\n\s*(\[[^\n]*\]),\n/)[1];
  assert.deepEqual(JSON.parse(`[${types}]`), [["appel", "Appel"], ["rendez-vous", "Rendez-vous"], ["relance", "Relance"], ["commentaire", "Note interne"], ["document", "Document"], ["autre", "Autre"]],
    "mêmes valeurs de type qu'avant (« Note » devient « Note interne »)");
  assert.ok(!/supabase/.test(COLONNE), "la colonne n'écrit rien elle-même");
});

test("5. « ＋ Note » place le curseur dans la saisie rapide, sans changer d'onglet", () => {
  // Fiche client maquette B (fiche-client-salesforce, tâche 2) : « ＋ Note » est dans le menu « ••• » de l'en-tête.
  assert.match(FICHE, /\{ cle: "note", libelle: "＋ Note", onClick: \(\) => \{ setColonne\("activite"\); setSignalNote\(\(n\) => n \+ 1\); \} \}/);
  assert.ok(!/cle: "note"[^}]*setOnglet/.test(FICHE));
  assert.match(FICHE, /<FicheColonneActivite [^>]*signalNote=\{signalNote\}/);
  assert.match(COLONNE, /signalNote === signalVu\.current/, "seul un nouveau clic place le curseur (pas un changement d'onglet)");
  assert.match(COLONNE, /zone\.current\.focus\(\);/);
});

test("6. prochaines actions : celles déjà calculées par actionsAFaire (aucun recalcul), mêmes gestes", () => {
  assert.match(FICHE, /const actions = actionsAFaire\(/);
  assert.match(FICHE, /<FicheColonneActivite [^>]*actions=\{modele\.actions\} illisible=\{illisible\}/);
  assert.ok(!/ficheOffres|actionsAFaire|filtrerActivite/.test(COLONNE), "la colonne ne calcule rien");
  assert.match(COLONNE, /import \{ LigneAction \} from "\.\/FicheEnsemble";/);
  assert.ok(!/<AFaireMaintenant|<ProchaineAction|Activité récente/.test(ENSEMBLE), "plus de doublon au centre du Suivi");
});

test("7. Passé : 5 derniers ; « Tout l'historique » ouvre l'onglet Historique de la colonne (historique complet et filtres)", () => {
  assert.match(COLONNE, /const passe = passeFiche\(historique\.items\);/);
  assert.match(COLONNE, /<ListeActivite T=\{T\} items=\{passe\.items\} \/>/);
  assert.match(COLONNE, />Tout l'historique<\/button>/);
  assert.match(COLONNE, /onHistorique=\{\(\) => onVue\("historique"\)\}/);
  assert.match(COLONNE, /<HistoriqueFiche T=\{T\} historique=\{historique\}/);
});

test("8. panneau latéral (tiroir) pour Patrimoine et Documents, fermeture = fiche relue", () => {
  assert.match(UI, /export function PanneauLateral\(\{ T, titre, onFermer, children/);
  assert.match(UI, /role="dialog"/); assert.match(UI, />Fermer<\/button>/); assert.match(UI, /e\.key === "Escape"/);
  assert.match(FICHE, /\{panneau === "patrimoine" && \(\s*<PanneauLateral T=\{T\} titre="Patrimoine du client" onFermer=\{fermerPanneau\}>\s*<FichePatrimoine /);
  assert.match(FICHE, /\{panneau === "documents" && \(\s*<PanneauLateral T=\{T\} titre="Documents du client" onFermer=\{fermerPanneau\}>\s*<FicheDocuments [^>]*onChange=\{rafraichir\}/);
  assert.match(FICHE, /const fermerPanneau = useCallback\(\(\) => \{ setPanneau\(null\); setRev\(\(x\) => x \+ 1\); \}, \[\]\);/);
  // fiche-client-salesforce, tâche 6 : déjà dans l'onglet qui montre le bloc (Patrimoine, ou Documents), on s'y place.
  assert.match(FICHE, /const ouvrirPanneau = \(cle\) => \(cibleOnglet\(cle\)\.onglet === onglet \? allerA\(cle\) : setPanneau\(cle\)\);/);
  assert.match(FICHE, /<FicheEnsemble [^>]*onPanneau=\{ouvrirPanneau\}/);
  assert.match(FICHE, /<FicheColonneActivite [^>]*onPanneau=\{ouvrirPanneau\}/);
  const ens = lire("src/Invest/crm/FicheEnsemble.jsx");
  assert.match(ens, /onClick=\{\(\) => onPanneau\?\.\("documents"\)\}>Demander<\/button>/);
  assert.match(ens, /onClick=\{\(\) => onPanneau\?\.\("patrimoine"\)\}>Compléter<\/button>/);
  assert.match(ens, /titre="Patrimoine"[^\n]*onClick=\{\(\) => onPanneau\("patrimoine"\)\}/);
  assert.match(ens, /titre="Documents"[^\n]*onClick=\{\(\) => onPanneau\("documents"\)\}/);
});

test("9. tuile Missions : défilement jusqu'aux missions du même onglet (pas de changement d'onglet)", () => {
  assert.match(ENSEMBLE, /titre="Missions"[^\n]*onClick=\{onVoirMissions\}/);
  assert.match(FICHE, /onVoirMissions=\{\(\) => allerA\("missions"\)\}/);
  assert.deepEqual(V.cibleOnglet("missions"), { onglet: "dossier", ancre: "missions" }, "« missions » = onglet Dossier (tâche 7 de fiche-client-salesforce), bloc #fiche-missions");
  assert.match(FICHE, /<div id="fiche-missions" style=\{\{ scrollMarginTop: 12 \}\}>/);
});

test("10. missions en cours affichées une seule fois ; terminées et préconisations repliables", () => {
  const tout = ["FicheClientV2", "FicheEnsemble", "FicheColonneActivite", "FicheMissions"].map(src).join("\n");
  // fiche-client-salesforce, tâche 7 : les missions en cours sont empilées dans l'onglet Dossier (OngletDossierFiche) ;
  // FicheMissions y est monté SANS ses cartes (`sansCartes`) : seule l'étude patrimoniale sans mission y garde sa carte.
  assert.equal((tout.match(/<CarteMission /g) || []).length, 2, "carte complète (hors fiche) + carte de l'étude sans mission");
  assert.match(MISSIONS, /if \(sansCartes\) \{\s*const etudes = cartes\.filter\(\(c\) => !c\.dossierId\);/, "sans cartes : seules les études sans mission");
  assert.match(FICHE, /<FicheMissions [\s\S]*?sansCartes \/>/, "dans la fiche, FicheMissions ne remontre pas les missions");
  assert.equal((FICHE.match(/cartes=\{modele\.missions\.enCours\}/g) || []).length, 2, "FicheMissions (étude) et OngletDossierFiche (résumé de chaque mission)");
  assert.ok(!/LigneMission/.test(MISSIONS), "plus de seconde liste des missions en cours");
  // Tâche 9 (fiche client d'abord) : repliées par défaut, ouvertes d'office seulement si la mission mise en avant y figure.
  assert.match(MISSIONS, /const enAvantTerminee = !!missionEnAvant && terminees\.some\(\(m\) => m\.dossierId === missionEnAvant\);/);
  assert.match(MISSIONS, /const \[terminesOuvert, setTerminesOuvert\] = useState\(enAvantTerminee\);/);
  assert.match(MISSIONS, /missionEnAvant = null, sansCartes = false \}\) \{/, "sans mise en avant, la liste des terminées est repliée");
  assert.match(MISSIONS, /const \[ouvert, setOuvert\] = useState\(false\);/, "préconisations repliées par défaut");
  assert.match(MISSIONS, /aria-expanded=\{ouvert\}/);
});

test("11. aucun bouton perdu : chaque geste d'aujourd'hui existe encore (ou son équivalent sur place)", () => {
  const tout = ["FicheClientV2", "FicheEntete", "FicheEnsemble", "FicheColonneActivite", "FicheMissions", "FichePatrimoine", "FicheDocuments", "FicheActivite"].map(src).join("\n");
  for (const l of ["C'est fait", "Terminer", "Reporter", "Demander", "Compléter", "Définir", "Lire la mission", "Voir la mission complète", "Ouvrir l'étude", "＋ Nouvelle mission", "Consulter",
    "Voir toutes les actions", "Tout l'historique", "Afficher plus", "Journal système", "＋ Note", "Enregistrer"]) assert.ok(tout.includes(l), l);
  // Chaque bouton qu'actionsAFaire peut demander est traité par LigneAction.
  const codes = new Set([...OFFRES.matchAll(/boutons: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1])));
  assert.ok(codes.size >= 5, "codes de boutons lus dans ficheOffres.mjs");
  for (const c of codes) assert.match(ENSEMBLE, new RegExp(`code === "${c}"`), `bouton « ${c} » traité`);
});

test("12. une impossibilité reste visible (lecture impossible ≠ rien à faire)", () => {
  assert.match(COLONNE, /avenir\.etat === "illisible" \? <Vide T=\{T\} compact titre="Actions indisponibles"/);
  assert.match(MISSIONS, /if \(illisible\) return <Vide T=\{T\} compact titre="Missions illisibles"/);
  // exemple issu des tests, données fictives : pièces déposées illisibles → action dédiée, jamais « rien à faire ».
  const a = F.actionsAFaire({ aVerifier: { depots: null, reponses: 0 }, aujourdhui: "2026-12-15" });
  assert.deepEqual(a.tout.map((x) => x.id), ["verifications-illisibles"]);
  assert.equal(F.actionsAFaire({ aVerifier: { depots: 0, reponses: 0 }, aujourdhui: "2026-12-15" }).total, 0);
});

test("13. aucune écriture nouvelle, aucune donnée réelle", () => {
  assert.ok(!/\.(update|insert|upsert|delete)\(/.test(FICHE + COLONNE), "ni la fiche ni la colonne n'écrivent");
  assert.ok(!/\.(insert|upsert|delete)\(/.test(ENSEMBLE));
  assert.ok(!/jules|landais|@gmail|\d{2} \d{2} \d{2} \d{2} \d{2}/i.test(FICHE + COLONNE + ENSEMBLE + MISSIONS + ACTIVITE));
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications du Suivi sur place sont passées.");
