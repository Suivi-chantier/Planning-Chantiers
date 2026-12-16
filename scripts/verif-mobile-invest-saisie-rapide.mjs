#!/usr/bin/env node
// Projet « Profero Invest pensé pour le téléphone » — tâches 5b et 7b :
// bouton « + » de saisie rapide et fiche prospect repensée, téléphone seulement.
//
//   node scripts/verif-mobile-invest-saisie-rapide.mjs
//
// Échoue si
//   • la saisie rapide écrit autrement que par les fonctions de
//     prospectionEnregistrements.js (aucun second chemin d'écriture) ;
//   • une personne déjà connue peut être créée sans confirmation explicite
//     (essai réel des fonctions, sur une base simulée) ;
//   • le bouton « + » s'affiche hors téléphone, à quelqu'un qui n'a pas la page
//     Prospection, sur l'écran de blocage, ou par-dessus une fenêtre ;
//   • un état « liste non lue » peut passer pour « aucun prospect » ;
//   • la fiche prospect du téléphone perd un bloc, ou change sur ordinateur.
// Node pur, aucune dépendance, aucun accès réseau. Les personnes ci-dessous
// sont inventées pour le test (données fictives).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formulaireNouveauProspect } from "../src/Invest/prospectionSaisie.mjs";
import { enregistrerFicheProspect, planifierRelanceProspect } from "../src/Invest/prospectionEnregistrements.js";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };
const compter = (src, re) => (src.match(re) || []).length;

// ─── 1. SaisieRapide.jsx : aucun chemin d'écriture propre ───────────────────
const saisie = lire("src/Invest/SaisieRapide.jsx");
exiger(!/\.(insert|update|upsert|delete|rpc)\(|functions\.invoke|\.storage\b/.test(saisie),
  "SaisieRapide.jsx : aucune écriture directe (insert, update, delete, rpc, fonction) — tout passe par prospectionEnregistrements.js");
{
  const lectures = saisie.match(/\.from\("([^"]+)"\)/g) || [];
  exiger(lectures.length === 1 && lectures[0] === '.from("invest_prospects")' && /\.from\("invest_prospects"\)\.select\("\*"\)\.eq\("is_deleted", false\)/.test(saisie),
    "SaisieRapide.jsx : une seule lecture, celle de la liste des prospects (même lecture que la page Prospection)");
}
exiger(/import \{\s*enregistrerFicheProspect, enregistrerAppelProspect, planifierRelanceProspect, classerPerduProspect,\s*\} from "\.\/prospectionEnregistrements\.js";/.test(saisie),
  "SaisieRapide.jsx : les quatre enregistrements viennent de prospectionEnregistrements.js");
exiger(/import \{ FenetreAppel, FenetrePerte \} from "\.\/Prospection";/.test(saisie), "SaisieRapide.jsx : « Noter un appel » réutilise la fenêtre d'appel de la page Prospection");
exiger(/useState\(\(\) => formulaireNouveauProspect\(profil, aujourdhui\(\)\)\)/.test(saisie) && /sourcesPourFiche\(form\.source\)/.test(saisie),
  "SaisieRapide.jsx : « Nouveau prospect » part du même formulaire et des mêmes sources que la page");
exiger(/enregistrerFicheProspect\(\{ supabase, profil \}, \{ form, fiche: null \}, \{/.test(saisie), "SaisieRapide.jsx : création par enregistrerFicheProspect");
exiger(/enregistrerAppelProspect\(ctx, \{ prospect, \.\.\.saisie \}\)/.test(saisie), "SaisieRapide.jsx : appel noté par enregistrerAppelProspect");
exiger(/planifierRelanceProspect\(\{ supabase, profil, jour \}, \{ prospect, prochaine_action: action, date_prochaine_action: date \}\)/.test(saisie),
  "SaisieRapide.jsx : relance planifiée par planifierRelanceProspect");
for (const libelle of ["Nouveau prospect", "Noter un appel", "Planifier une relance"]) {
  exiger(saisie.includes(`libelle: "${libelle}"`), `SaisieRapide.jsx : le choix « ${libelle} » doit être proposé`);
}
exiger(compter(saisie, /\{ id: "[a-z]+", libelle: "/g) === 3, "SaisieRapide.jsx : trois gestes de prospection dans le menu du « + » (le quatrième, « Bien repéré », vit dans SaisieRapideBien.jsx — vérifié par verif-mobile-invest-biens)");
exiger(/const choixProposes = \[\.\.\.\(peutProspection \? CHOIX_SAISIE_RAPIDE : \[\]\), \.\.\.\(peutBiens \? \[CHOIX_BIEN_REPERE\] : \[\]\)\];/.test(saisie) && /\{menu && choixProposes\.map\(/.test(saisie),
  "SaisieRapide.jsx : les gestes de prospection ne sont proposés qu'à qui a la page Prospection, « Bien repéré » qu'à qui a la page Biens");
// Doublon : la question est posée, « créer » ne part que d'un bouton explicite,
// et jamais pour un même téléphone ou un même e-mail.
exiger(/arbitrerDoublon: \(\{ doublon: d, phrase \}\) => new Promise\(/.test(saisie), "SaisieRapide.jsx : une personne déjà connue pose une question, elle n'est pas créée d'office");
exiger(compter(saisie, /repondre\("creer"\)/g) === 1 && /C'est un homonyme : créer quand même/.test(saisie),
  "SaisieRapide.jsx : « créer quand même » n'existe qu'une fois, sur un bouton explicite");
{
  const fort = saisie.slice(saisie.indexOf("{doublon.fort ? ("), saisie.indexOf(") : (", saisie.indexOf("{doublon.fort ? (")));
  exiger(fort.length > 0 && !/creer/.test(fort) && /repondre\("arreter"\)/.test(fort), "SaisieRapide.jsx : même téléphone ou même e-mail → aucun bouton pour créer");
}
exiger(/if \(r\.arrete\) \{ setErreur\(`\$\{r\.phrase\} Rien n'a été créé\.`\); return; \}/.test(saisie), "SaisieRapide.jsx : la phrase du doublon est affichée, avec « Rien n'a été créé »");
exiger(compter(saisie, /if \(r\??\.erreur\) (\{ setErreur\(enClair\(r\.erreur\)\); return; \}|return \{ erreur: enClair\(r\.erreur\) \};)/g) === 4,
  "SaisieRapide.jsx : chaque enregistrement affiche son erreur en clair");
exiger(compter(saisie, /avertissement: /g) >= 4 && /\{bilan\.avertissement && \(/.test(saisie) && /data-saisie-rapide-bilan="oui"/.test(saisie),
  "SaisieRapide.jsx : la réussite est confirmée, et l'avertissement rendu par l'enregistrement est affiché");
exiger(/if \(onEnregistre\) onEnregistre\(\);/.test(saisie), "SaisieRapide.jsx : après une saisie, la page Prospection ouverte est prévenue");
// Une liste non lue ne ressemble pas à une liste vide.
for (const etat of ["en_cours", "erreur", "vide", "sans-correspondance"]) {
  exiger(saisie.includes(`data-etat-liste="${etat}"`), `SaisieRapide.jsx : l'état « ${etat} » de la liste des prospects doit avoir son propre affichage`);
}
exiger(/liste\.etat === "ok" && enCours\.length === 0 && <div data-etat-liste="vide"/.test(saisie) && /On ne sait pas s'il y a des prospects/.test(saisie),
  "SaisieRapide.jsx : « aucun prospect » n'est écrit que si la liste a été lue ; sinon l'échec de lecture est dit");
exiger(/estActif\(p\.statut\)/.test(saisie) && /Seuls les prospects en cours sont proposés/.test(saisie), "SaisieRapide.jsx : seuls les prospects en cours sont proposés, et c'est écrit");

// ─── 2. Essai réel : jamais de doublon sans confirmation (données fictives) ──
{
  const base = (connus) => {
    const ecritures = [];
    const requete = (table) => {
      const q = {
        _op: "lecture",
        select() { return q; }, eq() { return q; }, order() { return q; },
        insert(charge) { q._op = "insert"; ecritures.push({ table, op: "insert", charge }); q._ligne = { id: "nouveau-fictif", ...charge }; return q; },
        update(charge) { q._op = "update"; ecritures.push({ table, op: "update", charge }); q._ligne = { id: "p-fictif", ...charge }; return q; },
        single() { return Promise.resolve({ data: q._ligne || { donnees: {} }, error: null }); },
        then(ok, ko) {
          const data = q._op === "lecture" ? (table === "invest_prospects" ? connus : []) : q._ligne;
          return Promise.resolve({ data, error: null }).then(ok, ko);
        },
      };
      return q;
    };
    return { ecritures, supabase: { from: requete, functions: { invoke: async () => ({ data: { ok: true, provider: "test" }, error: null }) } } };
  };
  const profil = { prenom: "Conseiller", nom: "FICTIF", role: "commercial" };
  const jour = "2026-12-16";
  const connue = { id: "p-fictif", nom: "FICTIF", prenom: "Alice", telephone: "0600000001", email: null, statut: "contact", is_deleted: false, converted_client_id: null };
  const form = (plus) => ({ ...formulaireNouveauProspect(profil, jour), source: "Recommandation", ...plus });
  const creations = (b) => b.ecritures.filter((e) => e.table === "invest_prospects" && e.op === "insert").length;

  // a) Le formulaire court suffit à créer (nom + source ; conseiller, action et date pré-remplis).
  {
    const b = base([]);
    const r = await enregistrerFicheProspect({ supabase: b.supabase, profil, jour }, { form: form({ prenom: "Bruno", nom: "FICTIF", telephone: "0600000002" }), fiche: null }, {});
    exiger(r.ok === true && r.isNew === true && creations(b) === 1, `essai : le formulaire court doit créer un prospect (${r.erreur || "une création attendue"})`);
    exiger(b.ecritures.some((e) => e.table === "invest_prospect_actions"), "essai : la création par le « + » écrit le même historique que la page");
  }
  // b) Sans source : rien n'est créé, l'erreur est rendue.
  {
    const b = base([]);
    const r = await enregistrerFicheProspect({ supabase: b.supabase, profil, jour }, { form: { ...form({ prenom: "Bruno" }), source: "" }, fiche: null }, {});
    exiger(Boolean(r.erreur) && creations(b) === 0, "essai : sans source, rien n'est créé et une erreur est rendue");
  }
  // c) Même téléphone : jamais créé, même si l'écran répondait « créer ».
  {
    const b = base([connue]);
    let pose = 0;
    const r = await enregistrerFicheProspect({ supabase: b.supabase, profil, jour }, { form: form({ prenom: "Autre", nom: "NOM", telephone: "0600000001" }), fiche: null },
      { arbitrerDoublon: async ({ doublon }) => { pose += 1; exiger(doublon.fort === true, "essai : même téléphone = personne déjà connue (doublon certain)"); return "creer"; } });
    exiger(pose === 1 && r.arrete === true && /existe déjà/.test(r.phrase || "") && creations(b) === 0, "essai : même téléphone → rien n'est créé, la phrase du doublon est rendue");
  }
  // d) Même nom et prénom : créé seulement sur confirmation explicite.
  {
    const b = base([connue]);
    const refus = await enregistrerFicheProspect({ supabase: b.supabase, profil, jour }, { form: form({ prenom: "Alice", nom: "FICTIF", telephone: "0600000009" }), fiche: null },
      { arbitrerDoublon: async () => "arreter" });
    exiger(refus.arrete === true && creations(b) === 0, "essai : homonyme sans confirmation → rien n'est créé");
    const accord = await enregistrerFicheProspect({ supabase: b.supabase, profil, jour }, { form: form({ prenom: "Alice", nom: "FICTIF", telephone: "0600000009" }), fiche: null },
      { arbitrerDoublon: async () => "creer" });
    exiger(accord.ok === true && creations(b) === 1, "essai : homonyme confirmé → créé une seule fois");
  }
  // e) Relance : une fiche du CRM Clients ne se modifie pas depuis ici, et sans prospect rien n'est écrit.
  {
    const b = base([connue]);
    const r1 = await planifierRelanceProspect({ supabase: b.supabase, profil, jour }, { prospect: null, prochaine_action: "Relancer", date_prochaine_action: "2026-12-18" });
    const r2 = await planifierRelanceProspect({ supabase: b.supabase, profil, jour }, { prospect: { ...connue, _depuisCrm: true }, prochaine_action: "Relancer", date_prochaine_action: "2026-12-18" });
    exiger(Boolean(r1.erreur) && Boolean(r2.erreur) && b.ecritures.length === 0, "essai : relance sans prospect, ou sur une fiche du CRM Clients → erreur claire, aucune écriture");
  }
}

// ─── 3. PageInvest.jsx : qui voit le « + », et où ───────────────────────────
const page = lire("src/Invest/PageInvest.jsx");
exiger(/const saisieProspection = navItems\.some\(n => n\.id === "prospection"\) && canSee\("prospection"\);/.test(page)
  && /const saisieBiens = navItems\.some\(n => n\.id === "biens"\) && canSee\("biens"\);/.test(page)
  && /\{estMobile && \(saisieProspection \|\| saisieBiens\) && \(\s*<SaisieRapide profil=\{profil\} T=\{T\} surBarreVues=\{page === "prospection"\}\s*peutProspection=\{saisieProspection\} peutBiens=\{saisieBiens\}/.test(page),
  "PageInvest.jsx : le « + » n'est monté que sur téléphone ; gestes de prospection pour qui a déjà Prospection dans sa liste de pages, « Bien repéré » pour qui a déjà Biens");
exiger(compter(page, /<SaisieRapide\b/g) === 1, "PageInvest.jsx : le « + » est monté une seule fois");
{
  const blocage = page.slice(page.indexOf("if (investFerme) {"), page.indexOf("// Simulateur plein écran"));
  exiger(blocage.length > 0 && !/SaisieRapide/.test(blocage) && page.indexOf("<SaisieRapide") > page.indexOf("if (investFerme) {"),
    "PageInvest.jsx : pas de « + » sur l'écran de blocage des commerciaux");
}
exiger(/onEnregistre=\{\(\) => setRechargementProspection\(n => n \+ 1\)\}/.test(page) && /<Prospection profil=\{profil\} T=\{T\} rechargement=\{rechargementProspection\}/.test(page),
  "PageInvest.jsx : après une saisie par le « + », la page Prospection ouverte relit sa liste");
exiger(!/SaisieRapide|saisie-rapide/.test(lire("src/access.js")), "access.js : la saisie rapide ne touche pas aux droits");

// ─── 4. _shared.jsx : règles du « + », téléphone seulement ──────────────────
const shared = lire("src/Invest/_shared.jsx");
const debut = shared.indexOf("@media(max-width:767px){");
const fin = shared.indexOf("@media print{", debut);
const mobile = shared.slice(debut, fin);
exiger(debut > 0 && fin > debut && !/inv-saisie-rapide/.test(shared.slice(0, debut) + shared.slice(fin)), "_shared.jsx : les règles du « + » ne vivent que dans le bloc téléphone");
exiger(/\.inv:has\(\.inv-fenetre-fond\) \.inv-saisie-rapide\{display:none!important\}/.test(mobile), "_shared.jsx : le « + » est caché dès qu'une fenêtre est ouverte");
{
  const m = mobile.match(/\.inv:has\(\.inv-saisie-rapide:not\(\.inv-saisie-rapide-haut\)\) \.inv-content\{padding-bottom:calc\((\d+)px \+ env\(safe-area-inset-bottom\)\)!important\}/);
  // 76 px (bas du bouton) + 56 px (bouton) : le dernier élément d'une page passe au-dessus.
  exiger(m && Number(m[1]) >= 132, "_shared.jsx : la fin de page doit réserver la hauteur du « + » en plus de la barre du bas (≥ 132 px)");
}
exiger(/className=\{`inv-saisie-rapide\$\{surBarreVues \? " inv-saisie-rapide-haut" : ""\}`\}/.test(saisie) && /surBarreVues \? 142 : 76/.test(saisie) && /zIndex: 210,/.test(saisie),
  "SaisieRapide.jsx : le « + » est au-dessus du menu du bas, et relevé au-dessus de la barre des vues sur Prospection");
exiger(/width: 56, height: 56/.test(saisie) && compter(saisie, /minHeight: (4[4-9]|5\d)/g) >= 4, "SaisieRapide.jsx : bouton rond de 56 px, choix et boutons d'au moins 44 px");

// ─── 5. Prospection.jsx : réserve de fin de page, titre, fiche du téléphone ──
const jsx = lire("src/Invest/Prospection.jsx");
exiger(/\{telephone && <div aria-hidden="true" data-reserve-bas-telephone="oui" style=\{\{ height: (\d+) \}\} \/>\}\s*\{telephone && \(\s*<div data-barre-vues-telephone="oui"/.test(jsx)
  && Number(jsx.match(/data-reserve-bas-telephone="oui" style=\{\{ height: (\d+) \}\}/)?.[1]) >= 64,
  "Prospection.jsx : une réserve précède la barre des vues (la dernière carte se lit au-dessus de la barre et du « + »)");
exiger(/data-titre-telephone="oui" style=\{\{ flex: "1 0 auto", marginRight: 6,/.test(jsx), "Prospection.jsx : le titre « Prospection » garde sa place et un espace avant « Actions »");
exiger(/if \(rechargement\) loadProspects\(\);/.test(jsx), "Prospection.jsx : la liste est relue après une saisie par le « + »");
// Repli : sans effet sur ordinateur, contenu toujours monté sur téléphone.
{
  const d = jsx.indexOf("function Repli(");
  const repli = jsx.slice(d, jsx.indexOf("function FicheSection(", d));
  exiger(d > 0 && /if \(!actif\) return <>\{children\}<\/>;/.test(repli), "Prospection.jsx : un bloc repliable ne change rien sur ordinateur (contenu rendu tel quel)");
  exiger(/display: ouvert \? "block" : "none"/.test(repli) && /aria-expanded=\{ouvert\}/.test(repli) && /minHeight: 48/.test(repli),
    "Prospection.jsx : un bloc replié reste dans la fiche (masqué, jamais retiré) et s'ouvre d'un toucher (48 px)");
}
exiger(compter(jsx, /<Repli actif=\{(telephone|ficheTel)\}/g) === 7 && compter(jsx, /<Repli actif ordre=/g) === 2,
  "Prospection.jsx : les blocs de la fiche (score, étape, résumé, identité et projet, suivi, note, opportunités, messages, autres actions) ne sont repliés que sur téléphone");
exiger(/const ficheTel = telephone && Boolean\(selected\?\.id\);/.test(jsx), "Prospection.jsx : la fiche repensée ne concerne que le téléphone");
{
  const d = jsx.indexOf('<div data-fiche-essentiel="oui"');
  const essentiel = jsx.slice(d, jsx.indexOf("</Repli>", d));
  exiger(d > 0 && /\{ficheTel && \(\s*<div data-fiche-essentiel="oui" style=\{\{ order: 1,/.test(jsx), "Prospection.jsx : l'essentiel vient en premier sur téléphone");
  exiger(/libelleStatut\(form\.statut/.test(essentiel) && /Prochaine action :/.test(essentiel) && /fmtDate\(form\.date_prochaine_action\)/.test(essentiel)
    && /<div className="inv-fiche-essentiel-actions">\{boutonsContact\}<\/div>/.test(essentiel),
    "Prospection.jsx : l'essentiel montre l'étape, la prochaine action, son échéance et les boutons de contact");
  exiger(/aucune action prévue/.test(essentiel) && /sans date/.test(essentiel), "Prospection.jsx : une prochaine action ou une date absente est écrite, pas laissée vide");
}
exiger(/order: telephone \? 3 : undefined,/.test(jsx) && /className="inv-fiche-echange-ligne"/.test(jsx) && /\.inv-fiche-echange-ligne \{ grid-template-columns: minmax\(0, 1fr\) !important; \}/.test(jsx),
  "Prospection.jsx : « Ajouter un échange » suit l'essentiel et tient dans la largeur de l'écran");
exiger(/actions=\{telephone && !historiqueEntier \? actions\.slice\(0, 5\) : actions\}/.test(jsx) && /Voir tout l'historique \(\{actions\.length\} échanges chargés\)/.test(jsx),
  "Prospection.jsx : historique récent d'abord, le reste à la demande (rien n'est retiré)");
{
  const d = jsx.indexOf('data-pied-fiche-telephone="oui"');
  const pied = jsx.slice(d, jsx.indexOf(") : (", d));
  exiger(d > 0 && compter(pied, /<button /g) === 2 && /onClick=\{saveProspect\}/.test(pied) && /onClick=\{fermerFiche\}/.test(pied) && compter(pied, /minHeight: 44/g) === 2,
    "Prospection.jsx : pied de fiche du téléphone sur une ligne — Sauvegarder et Fermer, 44 px");
  exiger(/\{\(error \|\| msg\) && \(/.test(pied), "Prospection.jsx : le résultat de la sauvegarde s'affiche dans la fiche (la page est cachée derrière)");
  // Ce qui a quitté le pied reste accessible sur téléphone.
  exiger(/titre="Autres actions"[\s\S]{0,700}onClick=\{convertClient\}[\s\S]{0,600}onClick=\{softDelete\}/.test(jsx) && /\{!ficheTel && boutonsContact\}\{boutonsMessages\}/.test(jsx),
    "Prospection.jsx : passer en client, supprimer et les messages à copier restent accessibles sur téléphone");
  // Ordinateur : le pied garde tous ses boutons.
  const ordi = jsx.slice(jsx.indexOf(") : (", d), jsx.indexOf('titre={ficheTel ? "Messages prêts à copier"', d));
  exiger(/\{boutonsContact\}\s*\{boutonsMessages\}/.test(ordi) && /onClick=\{saveProspect\}/.test(ordi) && /onClick=\{convertClient\}/.test(ordi) && /onClick=\{softDelete\}/.test(ordi),
    "Prospection.jsx : sur ordinateur, le pied de la fiche garde tous ses boutons");
}
{
  const d = jsx.indexOf(".inv-prospection-kanban > * { scroll-snap-align: start; }");
  const tel = jsx.slice(d, jsx.indexOf(".inv-prospection-kanban::-webkit-scrollbar", d));
  for (const regle of [".inv-prospect-modal-body { display: flex; flex-direction: column; overflow-x: hidden; }",
    ".inv-prospect-modal-body button, .inv-prospect-modal-body .inv-inp, .inv-prospect-modal-body .inv-sel { min-height: 40px; }",
    ".inv-fiche-essentiel-actions > a, .inv-fiche-essentiel-actions > button { min-height: 44px; justify-content: center; }"]) {
    exiger(tel.includes(regle), `Prospection.jsx : règle téléphone de la fiche absente — ${regle}`);
  }
  exiger(compter(jsx, /inv-fiche-(essentiel-actions|echange-ligne|pied-tel) ?[{>]/g) === compter(tel, /inv-fiche-(essentiel-actions|echange-ligne|pied-tel) ?[{>]/g),
    "Prospection.jsx : les règles de la fiche repensée ne vivent que dans le bloc téléphone");
}

// ─── 6. Journal des MAJ ─────────────────────────────────────────────────────
{
  const journal = lire("src/Renovation/journalMaj.js");
  const i = journal.indexOf('titre: "Profero Invest sur téléphone : un bouton « + » pour saisir en quelques secondes, et une fiche prospect qui va à l\'essentiel"');
  exiger(i > 0, "journalMaj.js : entrée « Profero Invest sur téléphone : un bouton « + »… » absente");
  const entree = journal.slice(i, journal.indexOf("\n  },", i));
  exiger(!/\.mjs|\.jsx|supabase|policy|useIsMobile|composant/i.test(entree), "journalMaj.js : entrée en langage métier");
}

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-invest-saisie-rapide — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK verif-mobile-invest-saisie-rapide — « + » réservé au téléphone et à qui a Prospection, mêmes enregistrements que la page, aucun doublon sans confirmation, fiche prospect : essentiel d'abord, blocs repliés, pied sur une ligne.");
