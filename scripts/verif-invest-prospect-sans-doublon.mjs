// Vérifie « un prospect peut vivre dans Prospection ou dans le CRM Clients, jamais deux fois ».
// Les personnes ci-dessous sont des exemples issus des tests, données fictives.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as U from "../src/Invest/prospectsUnifies.mjs";
import { consolidateData } from "../src/Invest/tableauBord.mjs";

let n = 0;
const ok = (nom, f) => { f(); n++; console.log("ok -", nom); };
const lire = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const clientProspect = { id: "c1", nom: "Exemple", prenom: "Alice", email: "alice@exemple.test", telephone: "06 11 22 33 44", statut: "Prospect", conseiller: "Conseiller A", created_at: "2026-12-01" };
const clientActif = { id: "c2", nom: "Modele", prenom: "Bruno", email: "bruno@exemple.test", telephone: "0600000002", statut: "Actif" };
const prospectLigne = { id: "p1", nom: "Test", prenom: "Chloe", email: "chloe@exemple.test", telephone: "+33 6 55 44 33 22", statut: "nouveau", is_deleted: false };

ok("une fiche client « Prospect » apparaît dans Prospection, marquée, avec un lien vers la fiche", () => {
  const f = U.fichesCrmEnProspects({ prospects: [prospectLigne], clients: [clientProspect, clientActif] });
  assert.equal(f.length, 1);
  assert.equal(f[0]._depuisCrm, true);
  assert.equal(f[0]._clientId, "c1");
  assert.equal(f[0].statut, "nouveau");
});
ok("statut Prospect reconnu quelle que soit la casse ; un client actif n'est pas un prospect", () => {
  assert.equal(U.clientEstProspect({ statut: " prospect " }), true);
  assert.equal(U.clientEstProspect(clientActif), false);
});
ok("la même personne déjà dans la table des prospects n'est pas doublée (e-mail, téléphone écrit autrement, nom)", () => {
  for (const p of [
    { id: "p2", nom: "X", email: "ALICE@exemple.test" },
    { id: "p3", nom: "X", telephone: "+33 6 11 22 33 44" },
    { id: "p4", nom: "Alice", prenom: "Exemple" },
  ]) assert.equal(U.fichesCrmEnProspects({ prospects: [p], clients: [clientProspect] }).length, 0, JSON.stringify(p));
});
ok("un prospect converti vers cette fiche n'est pas doublé", () => {
  const p = { id: "p5", nom: "Autre", converted_client_id: "c1" };
  assert.equal(U.fichesCrmEnProspects({ prospects: [p], clients: [clientProspect] }).length, 0);
});
ok("un prospect supprimé ne cache pas la fiche client", () => {
  const p = { id: "p6", email: "alice@exemple.test", is_deleted: true };
  assert.equal(U.fichesCrmEnProspects({ prospects: [p], clients: [clientProspect] }).length, 1);
});
ok("côté CRM : les prospects de Prospection restent consultables, sauf convertis, perdus ou déjà clients", () => {
  const liste = [prospectLigne,
    { id: "p7", nom: "Z", statut: "converti" }, { id: "p8", nom: "Z", statut: "perdu" },
    { id: "p9", nom: "Z", converted_client_id: "c2" }, { id: "p10", email: "bruno@exemple.test" }, { id: "p11", nom: "Y", is_deleted: true }];
  const v = U.prospectsPourCrm({ prospects: liste, clients: [clientProspect, clientActif] });
  assert.deepEqual(v.map((p) => p.id), ["p1"]);
});
ok("doublon à la saisie : e-mail et téléphone = fort (création bloquée), nom + prénom = faible (on propose)", () => {
  const ctx = { prospects: [prospectLigne], clients: [clientProspect, clientActif] };
  const a = U.chercherDoublon({ nom: "Autre", email: "Bruno@exemple.test" }, ctx);
  assert.equal(a.type, "client"); assert.equal(a.fort, true);
  const b = U.chercherDoublon({ nom: "Autre", telephone: "0655443322" }, ctx);
  assert.equal(b.type, "prospect"); assert.equal(b.fort, true);
  const c = U.chercherDoublon({ nom: "modèle", prenom: "bruno" }, ctx);
  assert.equal(c.fort, false);
  assert.equal(U.chercherDoublon({ nom: "Inconnu", prenom: "Personne", email: "nouveau@exemple.test" }, ctx), null);
});
ok("la fiche en cours de modification n'est pas son propre doublon", () => {
  assert.equal(U.chercherDoublon({ nom: "Exemple", prenom: "Alice", email: "alice@exemple.test" }, { clients: [clientProspect], ignorerClientId: "c1" }), null);
});
ok("le message dit qui existe, où, et pourquoi", () => {
  const m = U.messageDoublon(U.chercherDoublon({ email: "alice@exemple.test" }, { clients: [clientProspect] }));
  assert.match(m, /Alice Exemple existe déjà dans le CRM Clients \(le même e-mail\)/);
  const m2 = U.messageDoublon(U.chercherDoublon({ telephone: "0655443322" }, { prospects: [prospectLigne] }));
  assert.match(m2, /dans Prospection \(le même téléphone\)/);
});
ok("Tableau de bord : une personne présente des deux côtés n'est comptée qu'une fois", () => {
  const dansTable = { id: "p20", nom: "Exemple", prenom: "Alice", email: "alice@exemple.test", statut: "nouveau", is_deleted: false };
  const autre = { id: "p21", nom: "Seul", prenom: "Denis", email: "denis@exemple.test", statut: "nouveau", is_deleted: false };
  const r = consolidateData({ clients: [clientProspect], crmProspects: [dansTable, autre], jour: "2026-12-03" });
  assert.equal(r.prospects.length, 2);
  assert.deepEqual(r.prospects.map((p) => p.id).sort(), ["c1", "p21"]);
});
ok("Tableau de bord : un prospect qui est déjà un client en cours n'est pas compté deux fois", () => {
  const dansTable = { id: "p22", nom: "Modele", prenom: "Bruno", email: "bruno@exemple.test", statut: "nouveau", is_deleted: false };
  const r = consolidateData({ clients: [{ ...clientActif, date_signature: "2026-11-01" }], crmProspects: [dansTable], jour: "2026-12-03" });
  assert.equal(r.prospects.length, 0);
});
ok("retirerPersonnesDejaComptees garde la première occurrence", () => {
  const r = U.retirerPersonnesDejaComptees([{ id: "a", email: "x@exemple.test" }, { id: "b", email: "X@exemple.test" }], []);
  assert.deepEqual(r.map((p) => p.id), ["a"]);
});

// Branchements dans les écrans.
const prosp = lire("src/Invest/Prospection.jsx");
const crm = lire("src/Invest/CRM.jsx");
const crmV2 = lire("src/Invest/crm/CrmV2.jsx");
const page = lire("src/Invest/PageInvest.jsx");
ok("Prospection charge les fiches CRM, ouvre le CRM au clic et vérifie les doublons à la création et à l'import", () => {
  assert.match(prosp, /fichesCrmEnProspects\(/);
  assert.match(prosp, /p\?\._depuisCrm/);
  assert.match(prosp, /NAV\.ficheClient\(p\._clientId\)/);
  // Import : dans la page. Création : dans le module des enregistrements, par
  // lequel la page passe (projet invest-mobile, tâche 5a).
  const enreg = lire("src/Invest/prospectionEnregistrements.js");
  assert.equal((prosp.match(/chercherDoublon\(/g) || []).length, 1, "import");
  assert.equal((enreg.match(/chercherDoublon\(/g) || []).length, 1, "création");
  assert.match(enreg, /const connus = await lireConnusProspection\(ctx\);[\s\S]{0,200}const doublon = chercherDoublon\(payload, connus\);/);
  assert.match(enreg, /if \(choix !== "creer" \|\| doublon\.fort\) return \{ arrete: true, doublon, phrase \};/, "même e-mail ou même téléphone : jamais créé");
  assert.match(enreg, /if \(!ui\.arbitrerDoublon\) return \{ erreur: `\$\{phrase\} Rien n'a été créé\.`, doublon, phrase \};/);
  assert.match(prosp, /const r = await enregistrerFicheProspect\(\{ supabase, profil \}, \{ form, fiche: selected \}, \{/);
  assert.match(prosp, /const lireConnus = \(\) => lireConnusProspection\(\{ supabase \}\);/);
  assert.match(prosp, /Fiche CRM Clients/);
});
ok("le glisser-déposer et le changement de statut sont refusés pour une fiche CRM (écriture sur la mauvaise table)", () => {
  assert.equal((prosp.match(/prospect\._depuisCrm/g) || []).length, 2);
  assert.match(prosp, /if \(p\._depuisCrm\) \{ e\.preventDefault\(\)/);
});
ok("le formulaire du CRM Clients vérifie les doublons à la création seulement", () => {
  assert.match(crm, /if \(!isEdit\) \{[\s\S]{0,200}Jamais deux lignes/);
  assert.match(crm, /chercherDoublon\(form,/);
  assert.match(crm, /onOuvrirExistant/);
});
ok("le CRM montre les prospects de Prospection, et la navigation est branchée dans PageInvest", () => {
  assert.match(crmV2, /CrmProspectsProspection/);
  assert.match(page, /<CRM [^>]*onNavigate=\{naviguer\}/);
  assert.match(page, /<Prospection [^>]*onNavigate=\{naviguer\}/);
  assert.ok(fs.existsSync(new URL("../src/Invest/crm/CrmProspectsProspection.jsx", import.meta.url)));
});
ok("aucune migration ni écriture de masse : le module est pur", () => {
  const src = lire("src/Invest/prospectsUnifies.mjs");
  assert.ok(!/supabase|Date\.now|new Date/.test(src));
});
const journal = lire("src/Renovation/journalMaj.js");
ok("entrée au journal des mises à jour", () => assert.match(journal, /sans doublon/));

console.log(`\n${n} contrôles passés`);
