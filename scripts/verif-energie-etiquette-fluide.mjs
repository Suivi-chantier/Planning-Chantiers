#!/usr/bin/env node
// Pôle Énergie, tâche 2.2 — étiquette fluide à imprimer depuis une fiche de
// mise en service clim signée. docs/projets/pole-energie.md, étape 2.
//
//   node scripts/verif-energie-etiquette-fluide.mjs   (aucune préparation)
//
// Contrôles (aucun réseau, aucune base ; DONNÉES FICTIVES générées ici, aucun
// nom de chantier, de client ni d'ouvrier réel) :
//   1. module pur : seulement depuis une fiche signée et lisible ; contenu
//      FIGÉ (contenu_signe) et jamais les colonnes de brouillon ; une étiquette
//      par unité extérieure ; désignation ASHRAE ; mention gaz fluorés ;
//      charges usine / complémentaire / totale ; t éq. CO₂ par le PRP du parc ;
//      champ manquant « non renseigné » (jamais vide ni 0) ; plusieurs unités
//      extérieures : charge de chaque unité « non renseigné » avec le total ;
//   2. HTML : charte (bandeau, logo, accent jaune, pied de page), format
//      105 × 74 mm, échappement ;
//   3. module pur : aucun import Supabase, aucune horloge, aucune table de PRP
//      recopiée ; façade .js ;
//   4. branchement : bouton « Imprimer l'étiquette fluide » seulement sur une
//      fiche signée ; rendu une page par étiquette au format ; journal ;
//      access.js non touché par cette tâche.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  modeleEtiquettesFluide, htmlEtiquettesFluide, designationAshrae, mentionGaz, nomFichierEtiquettes,
  FORMAT_ETIQUETTE, MENTION_GAZ_FLUORES, MENTION_FLUIDE_NATUREL, MENTION_INDETERMINEE, ENTREPRISE_ETIQUETTE,
} from "../src/Renovation/miseEnServiceClimEtiquette.mjs";
import { FORMAT_CONTENU_SIGNE, NON_RENSEIGNE } from "../src/Renovation/miseEnServiceClim.mjs";
import { PRP_FLUIDES } from "../src/Energie/parcEquipements.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let nb = 0;
function test(nom, f) {
  try { f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── Données FICTIVES ───────────────────────────────────────────────────────
function contenuFictif(modif = {}) {
  return {
    format: FORMAT_CONTENU_SIGNE,
    fiche_id: "fiche-fictive-1",
    refait_depuis: null,
    chantier: { id: "chantier-fictif", nom: "CHANTIER FICTIF" },
    client: "Client fictif",
    adresse: "1 rue fictive",
    date_intervention: "2026-12-17",
    unites: [
      { type: "exterieure", marque: "MARQUE-FICTIVE", modele: "EXT-1", numero_serie: "SN-EXT-FICTIF", piece: "" },
      { type: "interieure", marque: "MARQUE-FICTIVE", modele: "INT-1", numero_serie: "SN-INT-FICTIF", piece: "Séjour fictif" },
    ],
    fluide: { type: "R32", precision: "", charge_usine_kg: 1, complement_kg: 0.2 },
    etancheite: { methode: "azote", pression_bar: 40, duree_min: 15, resultat: "ok" },
    tirage_vide: { valeur: 1, unite: "mbar", duree_min: 20 },
    mesures: { froid: { soufflage_c: 12, reprise_c: 24 }, chaud: { soufflage_c: null, reprise_c: null }, observations: "" },
    technicien: { nom: "Technicien Fictif", attestation_aptitude: "APTITUDE-FICTIVE", attestation_capacite_entreprise: "CAPACITE-FICTIVE-001" },
    ...modif,
  };
}
const ligneFictive = (contenu = contenuFictif(), modif = {}) => ({
  id: "fiche-fictive-1", statut: "signee", signee_le: "2026-12-17T10:00:00Z", empreinte: "a".repeat(64),
  // colonnes de saisie volontairement DIFFÉRENTES du contenu figé :
  fluide: { type: "R410A", charge_usine_kg: 99, complement_kg: 99 },
  technicien: { nom: "BROUILLON", attestation_capacite_entreprise: "BROUILLON" },
  unites: [],
  contenu_signe: contenu, ...modif,
});

console.log("1. Module pur — contenu des étiquettes");

test("refuse une fiche absente, en brouillon ou au contenu signé illisible", () => {
  assert.equal(modeleEtiquettesFluide({ ligne: null }).ok, false);
  const b = modeleEtiquettesFluide({ ligne: ligneFictive(undefined, { statut: "brouillon" }) });
  assert.equal(b.ok, false); assert.match(b.erreur, /fiche signée/);
  assert.equal(modeleEtiquettesFluide({ ligne: ligneFictive({ format: "autre" }) }).ok, false);
});

test("une unité extérieure : une étiquette, tout vient du contenu figé (jamais du brouillon)", () => {
  const m = modeleEtiquettesFluide({ ligne: ligneFictive() });
  assert.equal(m.ok, true);
  assert.equal(m.modele.etiquettes.length, 1);
  const t = m.modele.etiquettes[0];
  assert.equal(t.fluide, "R-32");
  assert.equal(t.mention.texte, MENTION_GAZ_FLUORES);
  assert.equal(t.usine, "1 kg");
  assert.equal(t.complement, "0,2 kg");
  assert.equal(t.totale, "1,2 kg");
  assert.equal(t.co2, "0,81 t éq. CO₂"); // 1,2 kg × 675 / 1000
  assert.equal(t.miseEnService, "17/12/2026");
  assert.equal(t.entreprise, ENTREPRISE_ETIQUETTE);
  assert.equal(t.attestationCapacite, "CAPACITE-FICTIVE-001");
  assert.equal(t.technicien, "Technicien Fictif");
  assert.equal(t.equipement.numeroSerie, "SN-EXT-FICTIF");
  assert.ok(!JSON.stringify(m.modele).includes("BROUILLON"), "rien ne vient des colonnes de brouillon");
  assert.ok(!JSON.stringify(m.modele).includes("R-410A"));
});

test("complément nul saisi « 0 » : « 0 kg », pas « non renseigné »", () => {
  const t = modeleEtiquettesFluide({ ligne: ligneFictive(contenuFictif({ fluide: { type: "R410A", charge_usine_kg: 2.4, complement_kg: 0 } })) }).modele.etiquettes[0];
  assert.equal(t.complement, "0 kg");
  assert.equal(t.fluide, "R-410A");
  assert.equal(t.co2, "5,011 t éq. CO₂"); // 2,4 × 2088 / 1000
});

test("champs manquants : « non renseigné », jamais vide ni 0", () => {
  const c = contenuFictif({
    date_intervention: null,
    fluide: { type: "", charge_usine_kg: null, complement_kg: null },
    technicien: { nom: "", attestation_aptitude: "", attestation_capacite_entreprise: "" },
    unites: [{ type: "exterieure", marque: "", modele: "", numero_serie: "" }],
  });
  const t = modeleEtiquettesFluide({ ligne: ligneFictive(c) }).modele.etiquettes[0];
  for (const k of ["fluide", "usine", "complement", "totale", "miseEnService", "attestationCapacite", "technicien", "attestationAptitude"]) {
    assert.ok(String(t[k]).startsWith(NON_RENSEIGNE), `${k} = ${t[k]}`);
  }
  assert.ok(t.co2.startsWith(NON_RENSEIGNE));
  assert.equal(t.mention.code, "inconnu");
  for (const v of [t.usine, t.complement, t.totale, t.co2]) assert.ok(!/^0\b|^0 kg/.test(v));
  const html = htmlEtiquettesFluide({ etiquettes: [t] });
  assert.ok(!/<td class="v">\s*<\/td>/.test(html), "aucune case vide");
  assert.match(html, /n° d'attestation de capacité : non renseigné/);
});

test("plusieurs unités extérieures : une étiquette par unité, charge de chaque unité « non renseigné » avec le total de la fiche", () => {
  const c = contenuFictif({
    unites: [
      { type: "exterieure", marque: "M", modele: "E1", numero_serie: "SN-1" },
      { type: "exterieure", marque: "M", modele: "E2", numero_serie: "SN-2" },
      { type: "interieure", marque: "M", modele: "I1", numero_serie: "SN-3", piece: "x" },
    ],
  });
  const m = modeleEtiquettesFluide({ ligne: ligneFictive(c) }).modele;
  assert.equal(m.etiquettes.length, 2);
  assert.deepEqual(m.etiquettes.map((t) => t.equipement.numeroSerie), ["SN-1", "SN-2"]);
  assert.equal(m.etiquettes[0].equipement.libelle, "Unité extérieure 1 sur 2");
  assert.equal(modeleEtiquettesFluide({ ligne: ligneFictive() }).modele.etiquettes[0].equipement.libelle, "Unité extérieure");
  for (const t of m.etiquettes) {
    assert.ok(t.totale.startsWith(NON_RENSEIGNE)); assert.match(t.totale, /1,2 kg/);
    assert.ok(t.co2.startsWith(NON_RENSEIGNE)); assert.match(t.co2, /0,81 t/);
    assert.ok(t.usine.startsWith(NON_RENSEIGNE));
  }
});

test("aucune unité extérieure : une étiquette « Installation » (pas de liste vide)", () => {
  const c = contenuFictif({ unites: [{ type: "interieure", marque: "M", modele: "I", numero_serie: "S", piece: "p" }] });
  const m = modeleEtiquettesFluide({ ligne: ligneFictive(c) }).modele;
  assert.equal(m.etiquettes.length, 1);
  assert.match(m.etiquettes[0].equipement.libelle, /Installation/);
  assert.equal(m.etiquettes[0].totale, "1,2 kg");
});

test("désignation ASHRAE et mention gaz fluorés", () => {
  assert.equal(designationAshrae("R32"), "R-32");
  assert.equal(designationAshrae("r 410a"), "R-410A");
  assert.equal(designationAshrae("R1234yf"), "R-1234yf");
  assert.equal(designationAshrae("Mélange maison"), "Mélange maison");
  assert.equal(designationAshrae(""), "");
  assert.equal(mentionGaz("R32").texte, MENTION_GAZ_FLUORES);
  assert.equal(mentionGaz("R290").texte, MENTION_FLUIDE_NATUREL);
  assert.equal(mentionGaz("XYZ").texte, MENTION_INDETERMINEE);
  const t = modeleEtiquettesFluide({ ligne: ligneFictive(contenuFictif({ fluide: { type: "autre", precision: "R454B", charge_usine_kg: 1, complement_kg: 0 } })) }).modele.etiquettes[0];
  assert.equal(t.fluide, "R-454B");
  assert.equal(t.co2, "0,466 t éq. CO₂");
  const inconnu = modeleEtiquettesFluide({ ligne: ligneFictive(contenuFictif({ fluide: { type: "autre", precision: "XYZ", charge_usine_kg: 1, complement_kg: 0 } })) }).modele.etiquettes[0];
  assert.ok(inconnu.co2.startsWith(NON_RENSEIGNE)); assert.match(inconnu.co2, /inconnu/);
});

test("nom du fichier", () => {
  assert.equal(nomFichierEtiquettes({ chantierNom: "Chantier fictif é", dateIntervention: "2026-12-17" }), "Etiquette_fluide_Chantier_fictif_e_2026-12-17.pdf");
  assert.equal(nomFichierEtiquettes({}), "Etiquette_fluide_chantier.pdf");
});

console.log("2. HTML à la charte, petit format");

test("charte : bandeau, logo, accent jaune, pied de page, format 105 × 74 mm, échappement", () => {
  const c = contenuFictif({ technicien: { nom: "<b>X</b>", attestation_aptitude: "A", attestation_capacite_entreprise: "C" } });
  const m = modeleEtiquettesFluide({ ligne: ligneFictive(c) }).modele;
  const html = htmlEtiquettesFluide(m, { logoUrl: "https://exemple.invalid/logo.png" });
  assert.match(html, /class="bandeau"/);
  assert.match(html, /class="logo"/);
  assert.match(html, /#FFC200/);
  assert.match(html, /Profero — Rénovation &amp; réhabilitation/);
  assert.match(html, new RegExp(`width: ${FORMAT_ETIQUETTE.largeurPx}px; height: ${FORMAT_ETIQUETTE.hauteurPx}px`));
  assert.equal(FORMAT_ETIQUETTE.largeurMm, 105); assert.equal(FORMAT_ETIQUETTE.hauteurMm, 74);
  assert.ok(Math.abs(FORMAT_ETIQUETTE.largeurPx / FORMAT_ETIQUETTE.hauteurPx - 105 / 74) < 0.01, "proportions de l'étiquette");
  assert.ok(!html.includes("<b>X</b>")); assert.match(html, /&lt;b&gt;X&lt;\/b&gt;/);
  for (const a of ["data-fluide", "data-mention", "data-charge-usine", "data-charge-complement", "data-charge-totale", "data-co2", "data-mise-en-service", "data-entreprise", "data-technicien"]) {
    assert.ok(html.includes(a), a);
  }
  assert.equal((html.match(/data-etiquette-fluide/g) || []).length, 1);
});

console.log("3. Module pur, PRP non recopié");

test("module pur : aucun accès Supabase, aucune horloge ; façade .js ; PRP lu dans parcEquipements", () => {
  const src = sansCommentairesJs(lire("src/Renovation/miseEnServiceClimEtiquette.mjs"));
  assert.ok(!/supabase/i.test(src));
  assert.ok(!/new Date\(|Date\.now|performance\.now/.test(src));
  assert.match(src, /from "\.\.\/Energie\/parcEquipements\.mjs"/);
  for (const prp of Object.values(PRP_FLUIDES).filter((v) => v > 10)) assert.ok(!src.includes(String(prp)), `PRP ${prp} recopié`);
  assert.match(lire("src/Renovation/miseEnServiceClimEtiquette.js"), /export \* from "\.\/miseEnServiceClimEtiquette\.mjs"/);
});

console.log("4. Branchement");

test("bouton « Imprimer l'étiquette fluide » seulement sur une fiche signée", () => {
  const bloc = lire("src/Renovation/BlocMiseEnServiceClim.jsx");
  assert.match(bloc, /import \{ telechargerEtiquettesFluide \} from "\.\/miseEnServiceClimEtiquetteRendu\.js"/);
  assert.match(bloc, /\{signee && \(\s*<button[^>]*data-etiquette-fluide[\s\S]{0,400}Imprimer l'étiquette fluide/);
  assert.match(bloc, /telechargerEtiquettesFluide\(edition\.ligne\)/);
});

test("rendu : une page par étiquette au format 105 × 74 mm, rien de stocké", () => {
  const r = sansCommentairesJs(lire("src/Renovation/miseEnServiceClimEtiquetteRendu.js"));
  assert.match(r, /new jsPDF\(\{ unit: "mm", format: \[W, H\], orientation: "landscape" \}\)/);
  assert.match(r, /addPage\(\[W, H\], "landscape"\)/);
  assert.ok(!/supabase|storage/i.test(r));
});

test("journal des mises à jour", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /étiquette fluide/i);
});

console.log(process.exitCode ? "\nDes contrôles ont échoué." : `\n${nb} contrôles réussis (données fictives).`);
