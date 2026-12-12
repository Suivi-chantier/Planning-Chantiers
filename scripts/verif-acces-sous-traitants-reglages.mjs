#!/usr/bin/env node
// Vérifie la création des accès sous-traitants depuis Réglages
// (projet « Chantiers sous-traités », tâche 11).
//
//   1. Règles pures (supabase/functions/admin-sous-traitants/regles.mjs),
//      exécutées pour de vrai : trois modes de connexion, refus d'une adresse
//      déjà utilisée, mode d'un compte existant, désactivation.
//   2. Mêmes règles que les comptes collaborateurs (identifiant, domaine).
//   3. Analyse statique de l'Edge Function admin-sous-traitants : admin vérifié
//      avant toute action, AUCUNE écriture dans `utilisateurs`, compte annulé si
//      l'accès n'est pas enregistré, JWT exigé (config.toml).
//   4. Analyse statique de l'écran : aucune lecture ni écriture de
//      `utilisateurs`, sous-onglet réservé à l'admin, src/access.js intact.
//
// Les exemples de ce script sont des données fictives de test.
// Aucun réseau, aucune base, aucun déploiement.
//   node scripts/verif-acces-sous-traitants-reglages.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as R from "../supabase/functions/admin-sous-traitants/regles.mjs";
import * as Facade from "../src/Renovation/accesSousTraitants.js";

const lire = (rel) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), "utf8");
const sansCommentaires = (src) => src.split("\n")
  .filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l))
  .map((l) => l.replace(/\s\/\/.*$/, ""))
  .join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const FICHE = "11111111-2222-4333-8444-555555555555"; // identifiant fictif
const REGLES = lire("supabase/functions/admin-sous-traitants/regles.mjs");
const INDEX = sansCommentaires(lire("supabase/functions/admin-sous-traitants/index.ts"));
const ECRAN = sansCommentaires(lire("src/Renovation/AccesSousTraitantsAdmin.jsx"));
const ADMIN = lire("src/Renovation/Admin.jsx");
const CONFIG = lire("supabase/config.toml");
const ACCESS = lire("src/access.js");
const CONSTANTS = lire("src/constants.js");
const LOCAL = lire("supabase/functions/admin-users-local/index.ts");

// Toutes les écritures « from("table").insert/update/upsert/delete( » d'un source.
const ecritures = (src) => [...src.matchAll(/from\(\s*["'`]([\w.]+)["'`]\s*\)([\s\S]{0,300})/g)]
  .map((m) => [m[1], /^\s*\.(update|insert|upsert|delete)\(/.exec(m[2])?.[1] || "lecture"]);

// ═══════════════════════════════════════════════════════════════════════════
// 1. Règles pures
// ═══════════════════════════════════════════════════════════════════════════

test("1. façade front = module pur", () => {
  for (const k of Object.keys(R)) assert.equal(Facade[k], R[k], k);
});

test("2. module pur : aucun accès Supabase, aucune horloge, aucun réseau", () => {
  const code = sansCommentaires(REGLES);
  assert.ok(!/\bimport\b/.test(code), "aucun import");
  assert.ok(!/new Date|Date\.now|Math\.random|fetch\(|supabase|Deno/.test(code));
});

test("3. mode e-mail + mot de passe : création directe, adresse confirmée", () => {
  const d = R.validerCreation({ fournisseur_id: FICHE, nom: "  Jean   Test ", mode: "email_mdp", email: " Test@Exemple.FR ", password: "motdepasse1" });
  assert.equal(d.ok, true);
  assert.equal(d.nom, "Jean Test");
  assert.equal(d.email, "test@exemple.fr");
  assert.deepEqual(R.planCreationCompte(d), { methode: "creation_directe", email: "test@exemple.fr", password: "motdepasse1", email_confirm: true });
});

test("4. mode lien par e-mail : invitation, aucun mot de passe exigé ni transmis", () => {
  const d = R.validerCreation({ fournisseur_id: FICHE, nom: "Jean Test", mode: "lien_email", email: "test@exemple.fr", password: "ignore" });
  assert.equal(d.ok, true);
  assert.equal(d.password, null);
  assert.deepEqual(R.planCreationCompte(d), { methode: "invitation", email: "test@exemple.fr" });
});

test("5. mode identifiant : adresse interne identifiant@profero.local", () => {
  const d = R.validerCreation({ fournisseur_id: FICHE, nom: "Jean Test", mode: "identifiant", identifiant: "Jean.Test", password: "motdepasse1" });
  assert.equal(d.ok, true);
  assert.equal(d.identifiant, "jean.test");
  assert.equal(d.email, "jean.test@profero.local");
  assert.equal(R.planCreationCompte(d).methode, "creation_directe");
});

test("6. demandes refusées", () => {
  const base = { fournisseur_id: FICHE, nom: "Jean Test", mode: "email_mdp", email: "test@exemple.fr", password: "motdepasse1" };
  const refuse = (p) => { const r = R.validerCreation({ ...base, ...p }); assert.equal(r.ok, false, JSON.stringify(p)); assert.equal(r.statut, 400); };
  refuse({ fournisseur_id: "" });
  refuse({ fournisseur_id: "pas-un-uuid" });
  refuse({ nom: "   " });
  refuse({ nom: "x".repeat(121) });
  refuse({ mode: "" });
  refuse({ mode: "admin" });
  refuse({ password: "court" });
  refuse({ email: "sans-arobase" });
  refuse({ email: "quelquun@profero.local" });
  refuse({ mode: "identifiant", identifiant: "a", password: "motdepasse1" });
  refuse({ mode: "identifiant", identifiant: "-commence-mal", password: "motdepasse1" });
  refuse({ mode: "identifiant", identifiant: "jean.test", password: "court" });
  refuse({ mode: "lien_email", email: "" });
  assert.equal(R.validerCreation(undefined).ok, false);
});

test("7. fiche : doit exister et être marquée sous-traitant", () => {
  assert.equal(R.decisionFiche(null).statut, 404);
  assert.equal(R.decisionFiche({ nom: "X", est_sous_traitant: false }).ok, false);
  assert.equal(R.decisionFiche({ nom: "X", est_sous_traitant: null }).ok, false);
  assert.equal(R.decisionFiche({ nom: "X", est_sous_traitant: true }).ok, true);
});

test("8. adresse déjà utilisée : collaborateur, client Invest ou compte existant → refus", () => {
  assert.equal(R.decisionAdresse({ mode: "email_mdp" }).ok, true);
  for (const k of ["collaborateur", "clientInvest", "compteExistant"]) {
    for (const mode of R.MODES_CONNEXION) {
      const r = R.decisionAdresse({ mode, [k]: true });
      assert.equal(r.ok, false, `${k} / ${mode}`);
      assert.equal(r.statut, 409);
    }
  }
  assert.match(R.decisionAdresse({ mode: "email_mdp", collaborateur: true }).erreur, /collaborateur/);
  assert.match(R.decisionAdresse({ mode: "lien_email", clientInvest: true }).erreur, /client Profero Invest/);
});

test("9. mode de connexion d'un compte existant ; absent = « non disponible », jamais deviné", () => {
  assert.equal(R.modeConnexionCompte(null), "inconnu");
  assert.equal(R.modeConnexionCompte({ email: "jean.test@profero.local" }), "identifiant");
  assert.equal(R.modeConnexionCompte({ email: "a@b.fr", invited_at: "2026-12-12T08:00:00Z" }), "lien_email");
  assert.equal(R.modeConnexionCompte({ email: "a@b.fr", invited_at: null }), "email_mdp");
  const sans = R.ligneAcces({ id: "c1", nom: "", fournisseur_id: FICHE, actif: true }, {});
  assert.equal(sans.mode, "inconnu");
  assert.equal(sans.connexion, null);
  assert.equal(sans.modeLibelle, "Mode de connexion non disponible");
  assert.equal(sans.ficheNom, "Fiche introuvable");
  assert.equal(sans.nom, "(sans nom)");
  const id = R.ligneAcces({ id: "c2", nom: "Jean", fournisseur_id: FICHE, actif: false },
    { fiche: { nom: "Peinture Test", est_sous_traitant: true }, auth: { email: "jean.test@profero.local" } });
  assert.equal(id.connexion, "jean.test");
  assert.equal(id.actif, false);
  const lien = R.ligneAcces({ id: "c3", nom: "Jean", fournisseur_id: FICHE, actif: true },
    { fiche: { nom: "Peinture Test", est_sous_traitant: true }, auth: { email: "A@B.fr", invited_at: "x", last_sign_in_at: null } });
  assert.equal(lien.connexion, "a@b.fr");
  assert.equal(lien.lienEnAttente, true);
});

test("10. désactiver / réactiver : seul `actif` et sa trace changent", () => {
  assert.deepEqual(R.changementActif(false, { par: "admin@exemple.fr", maintenant: "2026-12-12T10:00:00.000Z" }),
    { actif: false, desactive_par: "admin@exemple.fr", desactive_le: "2026-12-12T10:00:00.000Z" });
  assert.deepEqual(R.changementActif(true, { par: "x", maintenant: "y" }), { actif: true, desactive_par: null, desactive_le: null });
});

test("11. tri : actifs d'abord, puis fiche, puis nom", () => {
  const l = (nom, fiche, actif) => ({ nom, ficheNom: fiche, actif });
  const t = R.trierAcces([l("Zoé", "B", true), l("Abel", "B", false), l("Marc", "A", true), l("Alice", "B", true)]);
  assert.deepEqual(t.map((x) => x.nom), ["Marc", "Alice", "Zoé", "Abel"]);
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. Mêmes règles que les comptes collaborateurs
// ═══════════════════════════════════════════════════════════════════════════

test("12. identifiant et domaine identiques à src/constants.js et admin-users-local", () => {
  const src = R.IDENTIFIANT_REGEX.source;
  assert.ok(CONSTANTS.includes(`IDENTIFIANT_REGEX = /${src}/`), "constants.js");
  assert.ok(LOCAL.includes(`IDENTIFIANT_REGEX = /${src}/`), "admin-users-local");
  assert.ok(CONSTANTS.includes(`LOCAL_LOGIN_DOMAIN = "${R.DOMAINE_LOCAL}"`));
  assert.ok(LOCAL.includes(`LOCAL_DOMAIN = "${R.DOMAINE_LOCAL}"`));
  assert.ok(LOCAL.includes(`password.length < ${R.MOT_DE_PASSE_MIN}`), "même longueur minimale du mot de passe");
});

// ═══════════════════════════════════════════════════════════════════════════
// 3. Edge Function admin-sous-traitants
// ═══════════════════════════════════════════════════════════════════════════

test("13. aucun chemin de création ne touche `utilisateurs` (serveur)", () => {
  const w = ecritures(INDEX).filter(([t]) => t === "utilisateurs");
  assert.ok(w.length >= 1, "lecture attendue (droit de l'appelant, adresse prise)");
  for (const [, op] of w) assert.equal(op, "lecture", "jamais d'écriture dans utilisateurs");
  assert.ok(!/rpc\(/.test(INDEX), "aucune fonction de base appelée");
});

test("14. seules écritures : sous_traitant_comptes (insert) et comptes de connexion", () => {
  const w = ecritures(INDEX).filter(([, op]) => op !== "lecture");
  assert.deepEqual(w, [["sous_traitant_comptes", "insert"]]);
  assert.ok(!/\.delete\(/.test(INDEX), "aucune suppression de ligne");
});

test("15. appelant vérifié (admin actif, même contrôle que admin-users) AVANT toute action", () => {
  assert.match(INDEX, /from "\.\.\/admin-users\/autorisation\.mjs"/);
  const iDecision = INDEX.indexOf("if (!decision.autorise)");
  assert.ok(iDecision > 0);
  for (const motif of ["req.json()", "compteAuthParEmail(demande", "inviteUserByEmail", "createUser", "from(\"sous_traitant_comptes\")", "from(\"fournisseurs\")", "from(\"invest_clients\")", "getUserById"]) {
    const i = INDEX.indexOf(motif);
    assert.ok(i > iDecision, `${motif} après le contrôle de l'appelant`);
  }
  assert.match(INDEX, /decisionAppelant\(\{ appelant: appelantErr \? null : appelant, profil \}\)/);
});

test("16. création : fiche puis adresse vérifiées avant le compte ; compte annulé si l'accès échoue", () => {
  const i = (m) => { const k = INDEX.indexOf(m); assert.ok(k > 0, m); return k; };
  assert.ok(i("validerCreation(corps)") < i("decisionFiche(fiche)"));
  assert.ok(i("decisionFiche(fiche)") < i("decisionAdresse("));
  assert.ok(i("from(\"utilisateurs\").select(\"id\").ilike(\"email\", demande.email)") < i("decisionAdresse("));
  assert.ok(i("from(\"invest_clients\").select(\"id\").ilike(\"email\", demande.email)") < i("decisionAdresse("));
  assert.ok(i("compteAuthParEmail(demande.email)") < i("decisionAdresse("));
  assert.ok(i("if (!adresse.ok)") < i("inviteUserByEmail"));
  assert.ok(i("if (!adresse.ok)") < i("createUser"));
  assert.match(INDEX, /if \(eLigne\) \{\s*await admin\.auth\.admin\.deleteUser\(userId\)/);
  assert.match(INDEX, /email_confirm: true/);
});

test("17. secrets serveur seulement, JWT exigé, aucune ouverture par défaut", () => {
  assert.match(INDEX, /Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.match(INDEX, /if \(!url \|\| !cle\) return json\(\{ error: "Configuration serveur incomplète\." \}, 500\)/);
  assert.match(CONFIG, /\[functions\.admin-sous-traitants\]\s*\nverify_jwt\s*=\s*true/);
  assert.deepEqual([...R.ACTIONS_SOUS_TRAITANTS], ["lister", "creer"]);
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. Écran Réglages
// ═══════════════════════════════════════════════════════════════════════════

test("18. aucun chemin de création ne touche `utilisateurs` (écran)", () => {
  assert.ok(!/utilisateurs["'`]/.test(ECRAN), "l'écran ne lit ni n'écrit utilisateurs");
  const w = ecritures(ECRAN).filter(([, op]) => op !== "lecture");
  assert.deepEqual(w, [["sous_traitant_comptes", "update"]], "seule écriture : actif du compte");
  assert.match(ECRAN, /appelerFonction\("admin-sous-traitants", \{ action: "creer"/);
  assert.match(ECRAN, /update\(payload\)\.eq\("id", l\.id\)/);
  assert.match(ECRAN, /changementActif\(!l\.actif/);
});

test("19. sous-onglet réservé à l'admin, sans toucher src/access.js", () => {
  assert.match(ADMIN, /\.\.\.\(isAdmin \? \[\["acces-sous-traitants", "Accès sous-traitants", HardHat\]\] : \[\]\)/);
  assert.match(ADMIN, /adminTab==="acces-sous-traitants" && isAdmin && \(/);
  assert.ok(!/sous[_-]?traitant/i.test(ACCESS), "aucun rôle ni page sous-traitant dans access.js");
});

// ═══════════════════════════════════════════════════════════════════════════
let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`  ✓ ${nom}`); }
  catch (e) { echecs++; console.log(`  ✗ ${nom}\n      ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies`);
process.exit(echecs ? 1 : 0);
