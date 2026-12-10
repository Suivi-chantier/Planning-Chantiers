#!/usr/bin/env node
// Vérifie la tâche 3m du projet « Opportunités réseaux sociaux » : carte du
// conseiller flottante sur la page publique (`/o/:jeton`), validée par Matthieu
// le 10/12/2026.
//   1. carte publiée → photo, nom, boutons Appeler / WhatsApp / Rendez-vous
//      seulement si la donnée existe (et est valable) ; téléphone lisible ;
//   2. carte décochée (« Informations publiées ») ou coordonnées en repli →
//      logo Profero et coordonnées générales, jamais photo / WhatsApp / rendez-vous ;
//   3. aucune donnée hors liste blanche ; jamais l'adresse du bien ;
//   4. barre sur téléphone, bulle sur ordinateur ; visible après le premier écran,
//      cachée pendant le formulaire ;
//   5. module pur + façade ; branchement dans la page ; composant accessible ;
//      journal ; workflow.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Aucun accès à la base.
//   node scripts/verif-invest-opportunites-conseiller-flottant.mjs
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  contactFlottant, modeAffichage, flottantVisible, libelleBulle, CHAMPS_LUS,
  LARGEUR_ORDINATEUR, SEUIL_PREMIER_ECRAN, NOM_GENERAL,
} from "../src/Invest/opportunites/supports/conseillerFlottant.mjs";
import { telephoneLisible, ROLE_PUBLIC } from "../src/Invest/opportunites/supports/carteConseiller.mjs";
import { reponsePublique } from "../src/Invest/opportunites/pagePublique.mjs";

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// ─── Données fictives ────────────────────────────────────────────────────────
const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
const RDV = "https://calendar.app.google/ExempleFictif123";
const CARTE = { nom: "Alice Exemple", telephone: "0612345678", email: "alice@exemple.test", whatsapp: "33612345678", lien_rdv: RDV, photo: PHOTO, source: "conseiller" };
const GENERAL = { nom: "Profero Invest (exemple)", telephone: "0123456789", email: "contact@exemple.test", whatsapp: "", lien_rdv: "", photo: "", source: "general" };
const OPP_ID = "00000000-0000-4000-8000-000000000001";
const ADRESSE = "12 rue de l'Exemple Fictif";
const colonne = (patch = {}) => ({
  titre: "Immeuble fictif", ville: "Villefictive", secteur: "Centre", adresse: ADRESSE,
  indicateurs: [], points_forts: [], risques: ["Risque fictif"], mentions: [],
  coordonnees: CARTE, validite: { jusquau: "2026-12-31" }, ...patch,
});
const cles = (c) => c.boutons.map((b) => b.cle);

const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── 1. Carte publiée ────────────────────────────────────────────────────────
test("1a. carte publiée complète : photo, nom, rôle, Appeler / WhatsApp / Rendez-vous, téléphone lisible", () => {
  const c = contactFlottant(CARTE);
  assert.equal(c.mode, "conseiller");
  assert.equal(c.nom, "Alice Exemple");
  assert.equal(c.role, ROLE_PUBLIC);
  assert.equal(c.photo, PHOTO);
  assert.equal(c.logo, false);
  assert.deepEqual(cles(c), ["appeler", "whatsapp", "rdv"]);
  assert.equal(c.boutons[0].href, "tel:+33612345678");
  assert.equal(c.boutons[1].href, "https://wa.me/33612345678");
  assert.equal(c.boutons[2].href, RDV);
  assert.equal(c.boutons[1].externe && c.boutons[2].externe && !c.boutons[0].externe, true);
  assert.equal(c.telephone.lisible, "06 12 34 56 78");
  assert.equal(c.telephone.lisible, telephoneLisible(CARTE.telephone), "même service que la carte existante");
  assert.deepEqual(c.email, { lien: "mailto:alice@exemple.test", texte: "alice@exemple.test" });
});
test("1b. carte publiée : chaque bouton seulement si sa donnée existe et est valable (jamais de bouton mort)", () => {
  assert.deepEqual(cles(contactFlottant({ ...CARTE, whatsapp: "", lien_rdv: "" })), ["appeler"]);
  assert.deepEqual(cles(contactFlottant({ ...CARTE, telephone: "" })), ["whatsapp", "rdv"]);
  assert.deepEqual(cles(contactFlottant({ ...CARTE, lien_rdv: "https://exemple.test/agenda" })), ["appeler", "whatsapp"], "lien de rendez-vous hors Google Agenda écarté");
  assert.deepEqual(cles(contactFlottant({ ...CARTE, whatsapp: "06 12" })), ["appeler", "rdv"], "WhatsApp illisible écarté");
  const sansPhoto = contactFlottant({ ...CARTE, photo: "https://exemple.test/photo.jpg" });
  assert.equal(sansPhoto.photo, "", "photo non intégrée écartée");
  assert.equal(sansPhoto.initiales, "AE", "initiales à la place");
  const telIllisible = contactFlottant({ ...CARTE, telephone: "standard" });
  assert.equal(cles(telIllisible).includes("appeler"), false, "pas de bouton Appeler sans numéro composable");
  assert.equal(telIllisible.telephone.lisible, "standard", "le texte reste affiché tel quel, jamais inventé");
  assert.equal(cles(contactFlottant(CARTE)).includes("email"), false, "carte publiée : l'e-mail est dans la carte, pas en bouton");
});

// ─── 2. Carte décochée / coordonnées générales ───────────────────────────────
test("2a. carte du conseiller décochée dans « Informations publiées » : la réponse serveur → logo et coordonnées générales", () => {
  const rep = reponsePublique(colonne({ informations: { conseiller: false } }), { opportuniteId: OPP_ID });
  const c = contactFlottant(rep.coordonnees);
  assert.equal(c.mode, "general");
  assert.equal(c.logo, true);
  assert.equal(c.photo, "");
  assert.deepEqual(cles(c), ["appeler", "email"], "ni WhatsApp ni rendez-vous");
  assert.equal(JSON.stringify(c).includes("wa.me") || JSON.stringify(c).includes(RDV) || JSON.stringify(c).includes("data:image"), false);
});
test("2b. coordonnées en repli (source « general ») : coordonnées générales, même si la réponse contenait par erreur photo / WhatsApp / rendez-vous", () => {
  const c = contactFlottant({ ...GENERAL, whatsapp: "33612345678", lien_rdv: RDV, photo: PHOTO });
  assert.equal(c.mode, "general");
  assert.equal(c.nom, "Profero Invest (exemple)");
  assert.equal(c.telephone.lisible, "01 23 45 67 89");
  assert.deepEqual(cles(c), ["appeler", "email"]);
  assert.equal(c.boutons[1].href, "mailto:contact@exemple.test");
  assert.equal(JSON.stringify(c).includes("wa.me") || JSON.stringify(c).includes(RDV) || JSON.stringify(c).includes("data:image"), false);
  assert.equal(contactFlottant({ ...GENERAL, source: undefined }).mode, "general", "source absente = générale");
  assert.equal(contactFlottant({ ...GENERAL, nom: "" }).nom, NOM_GENERAL);
});
test("2c. aucune coordonnée : rien n'est affiché (pas de barre vide)", () => {
  for (const v of [null, undefined, {}, { source: "general" }, { source: "conseiller", nom: "Alice Exemple" }]) {
    const c = contactFlottant(v);
    assert.equal(c.mode, "aucun");
    assert.equal(flottantVisible({ defilement: 5000, hauteurEcran: 800, mode: c.mode }), false);
  }
});

// ─── 3. Liste blanche, jamais l'adresse ──────────────────────────────────────
test("3a. aucune donnée hors liste blanche : seuls nom, téléphone, e-mail, WhatsApp, rendez-vous, photo et source sont lus", () => {
  assert.deepEqual([...CHAMPS_LUS], ["nom", "telephone", "email", "whatsapp", "lien_rdv", "photo", "source"]);
  const intrus = { ...CARTE, adresse: ADRESSE, id: "utilisateur-fictif-42", role: "admin-fictif", notes: "note interne fictive", prix_negocie: "123 456 €" };
  const c = contactFlottant(intrus);
  assert.deepEqual(c, contactFlottant(CARTE), "les champs en trop ne changent rien");
  const json = JSON.stringify(c);
  for (const t of [ADRESSE, "utilisateur-fictif-42", "admin-fictif", "note interne fictive", "123 456"]) assert.equal(json.includes(t), false, t);
});
test("3b. jamais l'adresse du bien : ni dans la réponse publique, ni dans la carte flottante, ni dans le composant", () => {
  const rep = reponsePublique(colonne(), { opportuniteId: OPP_ID });
  assert.equal(JSON.stringify(rep).includes(ADRESSE), false, "la liste blanche serveur retire l'adresse");
  assert.equal(JSON.stringify(contactFlottant(rep.coordonnees)).includes(ADRESSE), false);
  const comp = sansCommentaires(lire("src/PagePublique/ConseillerFlottant.jsx"));
  assert.equal(/adresse|rep\./i.test(comp), false, "le composant ne lit que `coordonnees`");
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes("<ConseillerFlottant coordonnees={rep.coordonnees} "), "la page ne lui passe que les coordonnées publiques");
});

// ─── 4. Affichage ────────────────────────────────────────────────────────────
test("4a. barre sur téléphone, bulle sur ordinateur (seuil 700 px, celui de la mise en page)", () => {
  assert.equal(LARGEUR_ORDINATEUR, 700);
  assert.ok(lire("src/PagePublique/PageOpportunitePublique.jsx").includes("@media (min-width:700px)"));
  assert.equal(modeAffichage(390), "barre");
  assert.equal(modeAffichage(699), "barre");
  assert.equal(modeAffichage(700), "bulle");
  assert.equal(modeAffichage(1440), "bulle");
});
test("4b. visible seulement après le premier écran ; cachée pendant le formulaire et quand l'encart du formulaire ou le bloc « Votre conseiller » est à l'écran", () => {
  const base = { hauteurEcran: 844, mode: "conseiller" };
  assert.equal(flottantVisible({ ...base, defilement: 0 }), false, "premier écran");
  assert.equal(flottantVisible({ ...base, defilement: 844 * SEUIL_PREMIER_ECRAN - 1 }), false);
  assert.equal(flottantVisible({ ...base, defilement: 844 * SEUIL_PREMIER_ECRAN }), true);
  assert.equal(flottantVisible({ ...base, defilement: 3000 }), true);
  assert.equal(flottantVisible({ ...base, defilement: 3000, formulaireOuvert: true }), false, "formulaire ouvert");
  assert.equal(flottantVisible({ ...base, defilement: 3000, encartInteretVisible: true }), false, "encart du formulaire à l'écran");
  assert.equal(flottantVisible({ ...base, defilement: 3000, carteContactVisible: true }), false, "bloc « Votre conseiller » à l'écran");
  assert.equal(flottantVisible({ ...base, mode: "general", defilement: 3000 }), true, "coordonnées générales aussi");
  assert.equal(flottantVisible({ ...base, hauteurEcran: 0, defilement: 3000 }), false, "hauteur inconnue : rien");
  assert.equal(libelleBulle(contactFlottant(CARTE), false), "Contacter votre conseiller, Alice Exemple");
  assert.equal(libelleBulle(contactFlottant(GENERAL), true), "Fermer Profero Invest");
});

// ─── 5. Module pur, branchement, accessibilité, journal, workflow ───────────
test("5a. module pur (aucun accès base, horloge ni effet de bord) ; façade ; n'importe que la carte du conseiller", () => {
  const mod = sansCommentaires(lire("src/Invest/opportunites/supports/conseillerFlottant.mjs"));
  assert.equal(/supabase|Date\.now|new Date|Math\.random|window\.|document\.|fetch\(|import\.meta|process\.env|localStorage/.test(mod), false);
  assert.deepEqual([...mod.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["./carteConseiller.mjs"]);
  assert.equal(lire("src/Invest/opportunites/supports/conseillerFlottant.js").trim(), 'export * from "./conseillerFlottant.mjs";');
  const comp = lire("src/PagePublique/ConseillerFlottant.jsx");
  assert.deepEqual([...comp.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["react", "../Invest/opportunites/supports/conseillerFlottant.js", "../Invest/logoGroupe.js"], "ni base ni bureau");
  assert.ok(comp.includes("contactFlottant(coordonnees)") && comp.includes("flottantVisible({") && comp.includes("modeAffichage(ecran.largeur)"), "les décisions viennent du module pur");
  assert.equal(/telephoneLisible|lienWhatsappPublic|lienRdvValide/.test(sansCommentaires(comp)), false, "aucune règle recalculée dans le composant");
});
test("5b. branchement dans la page : formulaire ouvert transmis, encart repéré, barre posée au-dessus de la barre d'actions, espace en bas de page", () => {
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.ok(page.includes('import ConseillerFlottant from "./ConseillerFlottant.jsx";'));
  assert.ok(page.includes('formulaireOuvert={!!formulaire}') && page.includes('selecteurInteret={avecFormulaire ? "#pp-interesse" : ""}'));
  assert.ok(page.includes('<div className="pp-carte" id="pp-interesse">'));
  assert.ok(page.indexOf("<ConseillerFlottant") < page.indexOf("{formulaire && <FormulaireInteret"), "le formulaire reste au-dessus (rendu après)");
  const comp = lire("src/PagePublique/ConseillerFlottant.jsx");
  assert.ok(comp.includes('document.querySelector(".pp-barre")') && comp.includes("bottom: bas"), "au-dessus de la barre « Recevoir le dossier complet »");
  assert.ok(comp.includes('className="ppcf-espace"') && /\.ppcf-espace\{height:\d+px\}/.test(comp), "espace en bas de page sur téléphone");
  const z = (sel) => Number((comp.match(new RegExp(`\\.${sel}\\{[^}]*z-index:(\\d+)`)) || [])[1]);
  const zForm = Number((page.match(/\.pp-form-fond\{[^}]*z-index:(\d+)/) || [])[1]);
  assert.ok(z("ppcf-barre") < zForm && z("ppcf-bulle") < zForm && z("ppcf-carte") < zForm, "jamais au-dessus du formulaire");
});
test("5c. bulle accessible au clavier : bouton, aria-expanded, aria-controls, fermeture, Échap", () => {
  const comp = lire("src/PagePublique/ConseillerFlottant.jsx");
  assert.ok(/<button ref=\{bulleRef\} type="button" className="ppcf-bulle"/.test(comp));
  assert.ok(comp.includes("aria-expanded={carteOuverte}") && comp.includes('aria-controls="ppcf-carte"') && comp.includes('id="ppcf-carte"'));
  assert.ok(comp.includes('aria-label="Fermer"') && comp.includes('e.key === "Escape"') && comp.includes("bulleRef.current?.focus()"));
  assert.ok(comp.includes("Je suis intéressé") && comp.includes("scrollIntoView"), "raccourci vers le formulaire");
});
test("5d. journal des mises à jour : entrée du 10/12/2026 juste après le plan des lots ; ordre « contraintes » respecté", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const iC = j.indexOf("Plan v2 : saisie des contraintes"), iP = j.indexOf("plan de répartition des lots aux couleurs Profero"), iM = j.indexOf("la carte du conseiller suit le visiteur sur la page publique");
  assert.ok(iC > 0 && iP > iC && iM > iP, "après « contraintes » et après le plan des lots");
  assert.equal((j.slice(iP, iM).match(/titre:/g) || []).length, 1, "immédiatement après l'entrée du plan des lots (seul le titre de la nouvelle entrée entre les deux)");
  assert.ok(j.slice(j.lastIndexOf("\n  {\n", iM), iM).includes('date: "2026-12-10"') && j.slice(j.lastIndexOf("\n  {\n", iM), iM).includes('type: "nouveaute"'));
});
test("5e. workflow branché", () => {
  const f = ".github/workflows/verify-invest-opportunites-conseiller-flottant.yml";
  assert.ok(existsSync(new URL(`../${f}`, import.meta.url)));
  assert.ok(lire(f).includes("node scripts/verif-invest-opportunites-conseiller-flottant.mjs"));
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok   ${nom}`); } catch (e) { ko += 1; console.log(`  ECHEC ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
process.exit(ko ? 1 : 0);
