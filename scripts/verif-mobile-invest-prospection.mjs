#!/usr/bin/env node
// Projet « Profero Invest pensé pour le téléphone » — tâches 4a et 7a :
// Prospection sur téléphone (appel, SMS, « Appelé » sur chaque prospect ;
// en-tête compact, filtres repliés, liste en cartes, barre des vues).
//
//   node scripts/verif-mobile-invest-prospection.mjs
//
// Échoue si
//   • un lien d'appel ou de SMS peut être proposé sans numéro, ou si
//     l'absence de numéro cesse d'être dite à l'écran ;
//   • « Appelé » depuis une carte ou depuis la fiche emprunte un autre chemin
//     que la saisie rapide existante (FenetreAppel → enregistrerAppel →
//     enregistrerAppelProspect → enregistrerSuiteFaite, le même enregistrement
//     que faitSuite, dans prospectionEnregistrements.js depuis la tâche 5a), ou
//     si un nouvel enregistrement apparaît dans le bloc téléphone ;
//   • une vue de Prospection disparaît de la barre du téléphone ;
//   • l'affichage téléphone déborde sur l'ordinateur (bloc non conditionné) ;
//   • le bouton « Filtres » ne dit plus combien de filtres sont actifs.
// Node pur, aucune dépendance, aucun accès réseau, aucune donnée réelle
// (les fiches ci-dessous sont inventées pour le test).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as M from "../src/Invest/prospectionTelephone.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };
const egal = (a, b, message) => exiger(JSON.stringify(a) === JSON.stringify(b), `${message} — obtenu ${JSON.stringify(a)}, attendu ${JSON.stringify(b)}`);
const compter = (src, re) => (src.match(re) || []).length;

// ─── Module pur : liens de contact ──────────────────────────────────────────
const srcModule = lire("src/Invest/prospectionTelephone.mjs");
exiger(!/supabase|new Date\(|Date\.now|localStorage|window\.|document\.|^\s*import\b/m.test(srcModule),
  "prospectionTelephone.mjs : module pur (ni base, ni horloge, ni navigateur, ni import)");

egal(M.numeroComposable("06 12 34 56 78"), "0612345678", "numéro avec espaces");
egal(M.numeroComposable("+33 6.12.34.56.78"), "+33612345678", "numéro international : le + est gardé");
egal(M.numeroComposable("06-12-34-56-78 (portable)"), "0612345678", "numéro suivi d'une précision");
for (const vide of ["", "   ", null, undefined, "à demander", "voir mail 2", "—"]) {
  egal(M.numeroComposable(vide), "", `pas de numéro exploitable pour ${JSON.stringify(vide)}`);
}
{
  const complet = M.liensContact({ telephone: "06 12 34 56 78", email: " exemple@fictif.test " });
  egal(complet, { numero: "0612345678", appel: "tel:0612345678", sms: "sms:0612345678", email: "mailto:exemple@fictif.test" }, "fiche complète : appel, SMS et e-mail");
  const sansNumero = M.liensContact({ telephone: "", email: "exemple@fictif.test" });
  exiger(sansNumero.appel === null && sansNumero.sms === null && sansNumero.email === "mailto:exemple@fictif.test",
    "fiche sans numéro : ni lien d'appel ni lien SMS, l'e-mail reste proposé");
  const sansRien = M.liensContact({});
  exiger(sansRien.appel === null && sansRien.sms === null && sansRien.email === null, "fiche sans coordonnées : aucun lien");
  egal(M.liensContact(null), { numero: "", appel: null, sms: null, email: null }, "fiche absente : aucun lien");
  exiger(M.liensContact({ email: "pas une adresse" }).email === null, "texte qui n'est pas une adresse : pas de lien d'e-mail");
}
exiger(M.TEXTE_SANS_NUMERO === "Pas de numéro", "le texte « Pas de numéro » est celui affiché à la place des boutons d'appel");

// ─── Module pur : tuiles, vues, filtres ─────────────────────────────────────
egal(M.TUILES_TELEPHONE.map((t) => t.cle), ["actifs", "relance", "atraiter", "ca"], "les quatre chiffres de l'ordinateur, dans le même ordre");
{
  const presentation = lire("src/Invest/prospectionPresentation.mjs");
  for (const t of M.TUILES_TELEPHONE) {
    exiger(new RegExp(`\\b${t.cle}:`).test(presentation), `tuile « ${t.libelle} » : la valeur et l'explication viennent du module de l'ordinateur (clé ${t.cle})`);
    exiger(t.court && t.libelle, `tuile ${t.cle} : libellé court et libellé complet`);
  }
}
exiger(M.TEXTE_INDISPONIBLE_COURT && !/^0|^—?$/.test(M.TEXTE_INDISPONIBLE_COURT), "valeur absente : un texte, jamais 0 ni vide");

const TOUTES = ["journee", "pipeline", "conseillers", "liste", "planning", "analyse", "discipline"].map((id) => ({ id }));
{
  const { barre, autres } = M.repartirVues(TOUTES);
  egal(barre.map((v) => v.id), ["journee", "pipeline", "liste", "planning"], "barre des vues : les quatre vues de liste");
  egal(autres.map((v) => v.id), ["conseillers", "analyse", "discipline"], "« Autres » : le reste, rien de retiré");
  exiger(barre.length + autres.length === TOUTES.length, "aucune vue perdue dans la répartition");
  const sansDiscipline = M.repartirVues(TOUTES.filter((v) => v.id !== "discipline"));
  egal(sansDiscipline.autres.map((v) => v.id), ["conseillers", "analyse"], "vue réservée absente de la liste reçue : elle n'est pas ajoutée");
  egal(M.repartirVues(null), { barre: [], autres: [] }, "liste absente : rien");
  for (const v of TOUTES) exiger(M.LIBELLES_COURTS_VUES[v.id], `libellé de la vue ${v.id}`);
}
egal(M.nombreFiltresActifs({ conseiller: "all", rapide: "all" }), 0, "aucun filtre");
egal(M.nombreFiltresActifs({ conseiller: "camille", rapide: "all" }), 1, "filtre conseiller");
egal(M.nombreFiltresActifs({ conseiller: "camille", rapide: "late" }), 2, "deux filtres");
egal(M.nombreFiltresActifs(), 0, "sans argument");
exiger(M.libelleBoutonFiltres(0) === "Filtres" && M.libelleBoutonFiltres(2) === "Filtres (2)", "le bouton « Filtres » dit combien de filtres sont actifs");

// ─── Prospection.jsx : le téléphone seulement, par le chemin existant ───────
const jsx = lire("src/Invest/Prospection.jsx");
exiger(/import \{ loadDraft, saveDraft, clearDraft, useIsMobile \} from "\.\.\/hooks";/.test(jsx) && /const telephone = useIsMobile\(\);/.test(jsx),
  "Prospection.jsx : le téléphone se reconnaît par useIsMobile (seuil unique de 767 px)");
exiger(/const requete = "\(max-width: 767px\)";/.test(lire("src/hooks.js")), "hooks.js : useIsMobile reste au seuil 767 px");

// Le contexte n'existe que sur téléphone : sur ordinateur les cartes ne changent pas.
exiger(/const TelephoneProspection = createContext\(null\);/.test(jsx), "Prospection.jsx : contexte téléphone nul par défaut");
exiger(/const contexteTelephone = useMemo\(\(\) => \(telephone \? \{[\s\S]{0,400}\} : null\), \[telephone, appelANoter\]\);/.test(jsx),
  "Prospection.jsx : le contexte téléphone vaut null sur ordinateur");
exiger(compter(jsx, /<TelephoneProspection\.Provider value=\{contexteTelephone\}>/g) === 1, "Prospection.jsx : un seul fournisseur du contexte téléphone, autour de la page");
{
  // L'écran de blocage des commerciaux n'est pas concerné.
  const i = jsx.indexOf("if (modeBlocage) {");
  const blocage = jsx.slice(i, jsx.indexOf("\n  }\n", i));
  exiger(i > 0 && !/TelephoneProspection|telephone \?|data-barre-vues-telephone/.test(blocage), "Prospection.jsx : l'écran de blocage des commerciaux n'est pas touché");
}
exiger(/if \(!tel\) return carte;[\s\S]{0,200}<ActionsProspectTelephone p=\{p\} T=\{T\} \/>/.test(jsx) && compter(jsx, /if \(!tel\) return carte;/g) === 2,
  "Prospection.jsx : cartes du pipeline et du planning — inchangées sur ordinateur, boutons d'action ajoutés sur téléphone");

// Boutons d'action d'une carte.
{
  const d = jsx.indexOf("function ActionsProspectTelephone(");
  const bloc = jsx.slice(d, jsx.indexOf("function CarteListeTelephone(", d));
  exiger(d > 0 && /if \(!tel\) return null;/.test(bloc), "boutons d'action : rien sur ordinateur");
  exiger(/const liens = liensContact\(p\);/.test(bloc), "boutons d'action : liens calculés par le module vérifié");
  exiger(/\{liens\.appel \? \([\s\S]*href=\{liens\.appel\}[\s\S]*href=\{liens\.sms\}[\s\S]*\) : \(\s*<span data-action-prospect="sans-numero"[^>]*>\{TEXTE_SANS_NUMERO\}<\/span>/.test(bloc),
    "boutons d'action : Appeler et SMS seulement avec un numéro, sinon « Pas de numéro » (pas un bouton)");
  exiger(/\{liens\.email && \(\s*<a href=\{liens\.email\}/.test(bloc), "boutons d'action : E-mail seulement si l'adresse existe");
  exiger(/onClick=\{\(\) => tel\.onAppelLance\(p\)\}/.test(bloc), "boutons d'action : un appel lancé est signalé à la page (proposition de noter)");
  exiger(/const suiviIci = !p\._depuisCrm && estActif\(p\.statut\);/.test(bloc) && /\{suiviIci \? \(\s*<button[\s\S]*onClick=\{\(\) => tel\.onAppele\(p\)\}[\s\S]*\) : \(\s*<span data-action-prospect="suivi-ailleurs"/.test(bloc),
    "boutons d'action : « Appelé » pour un prospect en cours suivi ici ; sinon la raison est écrite (fiche du CRM, suivi terminé)");
  exiger(/minHeight: 44/.test(jsx.slice(jsx.indexOf("const STYLE_ACTION_TEL = {"), d)), "boutons d'action : zone tactile de 44 px (40 px au moins)");
  exiger(!/supabase|\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(bloc), "boutons d'action : aucun enregistrement propre");
}

// Un seul chemin d'écriture pour « Appelé ».
exiger(/onAppele: \(p\) => \{ setAppelANoter\(null\); setAppelEnCours\(p\); \},/.test(jsx), "« Appelé » d'une carte ouvre la saisie rapide existante (setAppelEnCours)");
exiger(compter(jsx, /<FenetreAppel /g) === 1 && /<FenetreAppel prospect=\{appelEnCours\} jour=\{jourSuivi\} onEnregistrer=\{enregistrerAppel\}/.test(jsx),
  "une seule fenêtre « Appelé », enregistrée par enregistrerAppel");
// Depuis la tâche 5a, l'écriture de « Fait, prochaine étape » (faitSuite) est
// enregistrerSuiteFaite, dans prospectionEnregistrements.js ; « Appelé » y passe
// par enregistrerAppelProspect. Même chemin unique, vérifié au nouvel endroit.
const enreg = lire("src/Invest/prospectionEnregistrements.js");
const saisie = lire("src/Invest/prospectionSaisie.mjs");
exiger(compter(jsx, /const enregistrerAppel = /g) === 1
  && /const r = retourSuite\(await enregistrerAppelProspect\(contexteSuivi\(\), \{ prospect: p, resultat, note, suite, nouveauStatut \}, ecranSuite\(p\)\)\);/.test(jsx)
  && /return enregistrerSuiteFaite\(ctx, \{ prospect, suite, nouveauStatut, resultatId: resultat, options: \{ appel: \{ note \} \} \}, ui\);/.test(enreg)
  && /return retourSuite\(await enregistrerSuiteFaite\(contexteSuivi\(\), \{ prospect, suite, nouveauStatut, resultatId, options \}, ecranSuite\(prospect\)\)\);/.test(jsx),
  "enregistrerAppel : toujours le chemin faitSuite (historique de type « appel »)");
exiger(compter(saisie, /type_action: appel \? "appel" : "note"/g) === 1 && compter(jsx, /type_action: appel \?/g) === 0 && compter(enreg, /type_action/g) === 0
  && compter(enreg, /historiqueSuiteFaite\(\{/g) === 1,
  "un seul endroit écrit l'appel dans l'historique");
{
  // Tout le code ajouté pour le téléphone, entre ses bornes : aucune écriture en base.
  const d = jsx.indexOf("// ── Prospection sur téléphone (projet invest-mobile, tâches 4a et 7a) ──");
  const composants = jsx.slice(d, jsx.indexOf("function QuickFilterButton(", d));
  // (Depuis la tâche 5a : ni appel direct au module des enregistrements.)
  const ECRITURES_MODULE = /enregistrerFicheProspect\(|enregistrerSuiteFaite\(|enregistrerAppelProspect\(|appliquerStatutProspect\(|classerPerduProspect\(|planifierRelanceProspect\(|ajouterHistoriqueProspect\(/;
  exiger(d > 0 && !/supabase|addHistoryEntry|\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(composants) && !ECRITURES_MODULE.test(composants), "composants du téléphone : aucune écriture en base, aucun historique propre");
  const b = jsx.indexOf('<div data-barre-vues-telephone="oui"');
  const barre = jsx.slice(b, jsx.indexOf("{(isCreating || selected) && (", b));
  exiger(b > 0 && !/supabase|addHistoryEntry|faitSuite\(|appliquerStatut\(/.test(barre) && !ECRITURES_MODULE.test(barre), "barre des vues et proposition de noter l'appel : aucune écriture");
  exiger(/\{telephone && \(\s*<div data-barre-vues-telephone="oui" style=\{\{ position: "sticky", bottom: 0,/.test(jsx),
    "barre des vues : téléphone seulement, collée en bas sans élément en position fixe");
  exiger(/\{appelANoter && !appelEnCours && \(\s*<div data-appel-a-noter="oui"/.test(barre) && /aria-label="Ne pas noter cet appel"[\s\S]{0,260}onClick=\{\(\) => setAppelANoter\(null\)\}/.test(barre),
    "après « Appeler » : proposition de noter le résultat, que l'on peut fermer sans rien faire");
  exiger(/onClick=\{\(\) => contexteTelephone\.onAppele\(appelANoter\)\}/.test(barre), "« Noter » ouvre la même saisie rapide");
  for (const cle of ["vuesBarre.map", "vuesAutres.map"]) exiger(barre.includes(cle), `barre des vues : ${cle}`);
}

// Fiche prospect : SMS et « Appelé » à côté d'Appeler, sur téléphone seulement.
exiger(/\{telephone && liensFiche\.sms && \(\s*<a className="inv-btn inv-btn-out inv-btn-sm" href=\{liensFiche\.sms\}/.test(jsx), "fiche : lien SMS sur téléphone, seulement avec un numéro");
exiger(/\{telephone && !liensFiche\.appel && \(\s*<span data-fiche-sans-numero="oui"/.test(jsx), "fiche : l'absence de numéro est écrite");
exiger(/\{telephone && selected\?\.id && estActif\(selected\.statut\) && \(\s*<button[\s\S]{0,400}disabled=\{ficheModifiee\}\s*onClick=\{\(\) => contexteTelephone\.onAppele\(selected\)\}/.test(jsx),
  "fiche : « Appelé » ouvre la même saisie rapide ; inactif tant que la fiche a des modifications non sauvegardées");
exiger(/Fiche modifiée : sauvegarde-la avant de noter l'appel/.test(jsx), "fiche : la raison du bouton inactif est écrite");
exiger(/href=\{callLink\} onClick=\{telephone && selected\?\.id \? \(\) => setAppelANoter\(selected\) : undefined\}/.test(jsx), "fiche : « Appeler » ne change rien sur ordinateur");

// En-tête compact, filtres, liste en cartes : téléphone seulement.
exiger(/\{telephone \? \(\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*<div data-entete-telephone="oui">[\s\S]*\) : \(\s*<BandeauAccueil\s+titre="CRM Prospection"/.test(jsx),
  "en-tête : compact sur téléphone, bandeau « CRM Prospection » inchangé sur ordinateur");
{
  const d = jsx.indexOf('<div data-entete-telephone="oui">');
  const entete = jsx.slice(d, jsx.indexOf("<BandeauAccueil", d));
  for (const [motif, quoi] of [[/onClick=\{newProspect\}/, "Nouveau prospect"], [/setRemiseAPlatOuverte\(remiseAPlat\)/, "Remise à plat"], [/onClick=\{loadProspects\}/, "Actualiser"],
    [/setImportAideOpen\(true\)/, "Importer"], [/setBulkImportOpen\(true\)/, "Coller une liste"]]) {
    exiger(motif.test(entete), `en-tête du téléphone : « ${quoi} » reste accessible`);
  }
}
exiger(/\{telephone \? <TuilesTelephone valeurs=\{tuiles\} T=\{T\} \/> : \(\s*<div className="inv-prosp-tuiles">/.test(jsx), "tuiles : une ligne sur téléphone, les quatre tuiles inchangées sur ordinateur");
{
  const d = jsx.indexOf("function TuilesTelephone(");
  const bloc = jsx.slice(d, jsx.indexOf("function QuickFilterButton(", d));
  exiger(/EXPLICATIONS_TUILES\[l\.cle\]/.test(bloc) && /aria-expanded=\{ouvert\}/.test(bloc), "tuiles du téléphone : l'explication de chaque chiffre reste accessible (dépliée à la demande)");
  exiger(/l\.absent \? TEXTE_INDISPONIBLE_COURT : l\.valeur/.test(bloc) && /l\.absent \? "non disponible" : l\.valeur/.test(bloc), "tuiles du téléphone : valeur absente = « non disponible », jamais 0");
}
exiger(/\{telephone && !filtresSansEffet && \(\s*<div data-recherche-telephone="oui"/.test(jsx) && /const filtresSansEffet = viewMode === VUE_JOURNEE \|\| viewMode === VUE_DISCIPLINE;/.test(jsx),
  "recherche et filtres du téléphone : mêmes vues concernées que sur ordinateur");
exiger(/const nbFiltres = nombreFiltresActifs\(\{ conseiller: advisorFilter, rapide: quickFilter \}\);/.test(jsx) && /data-filtres-actifs=\{nbFiltres\}/.test(jsx) && /\{libelleBoutonFiltres\(nbFiltres\)\}/.test(jsx),
  "bouton « Filtres » : indique le nombre de filtres actifs");
exiger(/\{filtresOuverts && \(\s*<div data-filtres-telephone="oui"/.test(jsx), "filtres repliés derrière le bouton");
for (const c of ["stats.today", "stats.relances", "stats.rdv", "stats.hot"]) {
  exiger(compter(jsx, new RegExp(`count(=\\{|: )${c.replace(".", "\\.")}`, "g")) === 2, `filtre rapide ${c} : même compteur sur téléphone et sur ordinateur`);
}
exiger(/\{!telephone && \(\s*<div style=\{\{ marginBottom: 14 \}\}>\s*<BlocCarte T=\{T\} titre="Vues et filtres"/.test(jsx), "bloc « Vues et filtres » : ordinateur seulement, inchangé");
exiger(/if \(tel\) \{\s*return \(\s*<div data-liste-telephone="oui"/.test(jsx) && /<div style=\{\{ minWidth: 760 \}\}>/.test(jsx), "vue Liste : cartes sur téléphone, tableau inchangé sur ordinateur");
{
  const d = jsx.indexOf("function CarteListeTelephone(");
  const bloc = jsx.slice(d, jsx.indexOf("function TuilesTelephone(", d));
  for (const [motif, quoi] of [[/\{prospectName\(p\)\}/, "le nom"], [/onChange=\{\(e\) => onStatusChange\(p\.id, e\.target\.value\)\}/, "l'étape, toujours modifiable"],
    [/p\.prochaine_action \|\| "À définir"/, "la prochaine action"], [/fmtDate\(p\.date_prochaine_action\) : "Pas de date"/, "l'échéance, ou « Pas de date »"],
    [/en retard de \$\{retard\} j/, "le retard"], [/<ActionsProspectTelephone p=\{p\} T=\{T\} marge=\{8\} \/>/, "les boutons d'action"]]) {
    exiger(motif.test(bloc), `carte de la vue Liste : ${quoi}`);
  }
}
// Les sept vues restent dans la page (barre du téléphone) ; la vue réservée garde son contrôle.
{
  const d = jsx.indexOf("const vuesTelephone = [");
  const bloc = jsx.slice(d, jsx.indexOf("];", d));
  for (const id of ["VUE_JOURNEE", '"pipeline"', '"liste"', '"planning"', '"conseillers"', '"analyse"']) exiger(bloc.includes(`id: ${id}`), `barre des vues du téléphone : vue ${id}`);
  exiger(/\.\.\.\(peutVoirTableauDiscipline\(profil\?\.role\)\s*\? \[\{ id: VUE_DISCIPLINE,/.test(bloc), "barre des vues du téléphone : « Discipline CRM » derrière le même contrôle que sur ordinateur");
}
// Aucun nouvel élément en position fixe (contrôle des fenêtres) ; ni droits ni base.
exiger(compter(jsx, /position:\s*["']fixed["']/g) === 4, "Prospection.jsx : toujours 4 éléments en position fixe (les fenêtres existantes)");
exiger(!/prospectionTelephone|TelephoneProspection/.test(lire("src/access.js")), "src/access.js : inchangé");

// ─── Journal des MAJ ────────────────────────────────────────────────────────
{
  const journal = lire("src/Renovation/journalMaj.js");
  const titre = 'titre: "Prospection sur téléphone : appeler, envoyer un SMS et noter l\'appel depuis chaque prospect"';
  const i = journal.indexOf(titre);
  exiger(i > 0, "journalMaj.js : entrée « Prospection sur téléphone : appeler, envoyer un SMS et noter l'appel… » absente");
  const entree = journal.slice(i, journal.indexOf("\n  },", i));
  exiger(!/\.mjs|\.jsx|supabase|policy|useIsMobile|contexte/i.test(entree), "journalMaj.js : entrée en langage métier");
}

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-invest-prospection — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK verif-mobile-invest-prospection — appel, SMS, e-mail et « Appelé » sur chaque prospect par l'enregistrement existant ; « Pas de numéro » visible ; en-tête compact, filtres repliés, liste en cartes ; sept vues atteignables ; ordinateur inchangé.");
