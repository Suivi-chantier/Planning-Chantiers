#!/usr/bin/env node
// scripts/verif-invest-notifications.mjs — notifications sur téléphone dans la
// partie Invest (projet docs/projets/crm-rigueur-commerciaux.md, tâche 5b).
//
// Contrôles :
//   - module pur src/Invest/notificationsInvest.mjs : bannière de « Ma journée »
//     pour chaque état de l'appareil (calculé par etatNotifications, le même
//     module que « Mon profil » côté Rénovation) ; chaque impossibilité a son
//     propre message ; rien pour « activées », « vérification en cours », un
//     autre rôle que commercial, la journée d'une autre personne, une bannière
//     masquée ;
//   - réutilisation : la partie Invest passe par useNotificationsAppareil /
//     BlocNotificationsTelephone (push-abonnement, send-push), sans appel
//     direct, sans demande d'autorisation au chargement, sans table lue ;
//   - côté Rénovation : « Mon profil » rend le même bloc, sans texte remplacé ;
//   - push-abonnement accepte un commercial collaborateur actif (décision pure
//     decisionAppelantPush) et refuse toujours l'ouvrier ;
//   - aucun accès modifié (pas de page ajoutée dans src/access.js) ;
//   - workflow et journal des mises à jour.
// Exemples issus des tests, données fictives ; aucune base, aucun réseau.
//   node scripts/verif-invest-notifications.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import * as I from "../src/Invest/notificationsInvest.mjs";
import * as N from "../src/notificationsPush.mjs";
import * as R from "../supabase/functions/_partage/pushRegles.mjs";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const sansCommentaires = (t) => t
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

// Capacités d'un appareil fictif (exemple issu des tests, données fictives).
const ANDROID = {
  apercuVercel: false, supporteServiceWorker: true, supportePush: true, supporteNotification: true,
  ios: false, android: true, standalone: false, permission: "default",
  serviceWorkerActif: true, serveur: "configure", abonnementLocal: false, appareilEnregistre: null,
};
const etatPour = (o) => N.etatNotifications({ role: "commercial", ...ANDROID, ...o });
const banniere = (o, extra = {}) => I.banniereNotifications({ role: "commercial", etat: etatPour(o), ...extra });

// ── Module pur ───────────────────────────────────────────────────────────────
ok("façade front : notificationsInvest.js réexporte le module pur", () => {
  assert.match(lire("src/Invest/notificationsInvest.js"), /export \* from "\.\/notificationsInvest\.mjs";/);
  const src = sansCommentaires(lire("src/Invest/notificationsInvest.mjs"));
  assert.ok(!/supabase|Date\.now|new Date|localStorage\.|window\.|navigator\./.test(src), "module pur");
});

ok("pas encore activées : invitation au rappel du matin, avec bouton « Activer »", () => {
  const b = banniere({});
  assert.equal(b.code, "non_activees");
  assert.equal(b.titre, "Active les notifications pour recevoir ton rappel du matin");
  assert.equal(b.activer, true);
});

ok("appareil plus enregistré sur le serveur : « à réactiver », avec bouton", () => {
  const b = banniere({ permission: "granted", abonnementLocal: true, appareilEnregistre: false });
  assert.equal(b.code, "a_reenregistrer");
  assert.equal(b.activer, true);
  assert.equal(b.ton, "attention");
});

ok("iPhone hors application installée : installer d'abord, sans bouton « Activer »", () => {
  const b = banniere({ ios: true, android: false, standalone: false, supportePush: false });
  assert.equal(b.code, "ios_installer");
  assert.match(b.titre, /installe d'abord l'application/);
  assert.match(b.detail, /Sur l'écran d'accueil/);
  assert.equal(b.activer, false);
});

ok("navigateur incompatible : message propre, sans bouton", () => {
  const b = banniere({ supportePush: false });
  assert.equal(b.code, "non_pris_en_charge");
  assert.equal(b.ton, "erreur");
  assert.match(b.titre, /Ce navigateur ne peut pas recevoir ton rappel du matin/);
  assert.equal(b.activer, false);
});

ok("autorisation refusée : message propre avec la marche à suivre, sans bouton", () => {
  const b = banniere({ permission: "denied" });
  assert.equal(b.code, "refusees");
  assert.equal(b.ton, "erreur");
  assert.match(b.titre, /ton rappel du matin ne peut pas arriver/);
  assert.match(b.detail, /Android/, "marche à suivre de l'appareil");
  assert.equal(b.activer, false);
});

ok("serveur injoignable / non configuré / sans service worker / aperçu : états distincts, jamais « activées »", () => {
  const cas = [
    [{ serveur: "injoignable" }, "serveur_injoignable"],
    [{ serveur: "non_configure" }, "serveur_non_configure"],
    [{ serviceWorkerActif: false }, "sans_service_worker"],
    [{ apercuVercel: true }, "apercu_vercel"],
  ];
  for (const [o, code] of cas) {
    const b = banniere(o);
    assert.equal(b.code, code);
    assert.equal(b.activer, false, code);
    assert.notEqual(b.ton, "ok", code);
  }
});

ok("chaque cas a un titre différent (une impossibilité ne ressemble pas à une autre)", () => {
  const titres = [
    banniere({}), banniere({ permission: "granted", abonnementLocal: true, appareilEnregistre: false }),
    banniere({ ios: true, standalone: false }), banniere({ supportePush: false }), banniere({ permission: "denied" }),
    banniere({ serveur: "injoignable" }), banniere({ serveur: "non_configure" }), banniere({ serviceWorkerActif: false }),
    banniere({ apercuVercel: true }),
  ].map((b) => b.titre);
  assert.equal(new Set(titres).size, titres.length);
});

ok("rien quand c'est activé ou en cours de vérification", () => {
  assert.equal(banniere({ permission: "granted", abonnementLocal: true, appareilEnregistre: true }), null);
  assert.equal(etatPour({ serveur: "inconnu", abonnementLocal: null }).code, "verification");
  assert.equal(banniere({ serveur: "inconnu", abonnementLocal: null }), null);
});

ok("code inconnu : bannière « état inconnu », jamais rien", () => {
  const b = I.banniereNotifications({ role: "commercial", etat: { code: "nouveau_cas", detail: "" } });
  assert.ok(b && b.ton !== "ok");
  assert.match(b.titre, /état inconnu/);
});

ok("seulement le commercial, sur sa propre journée, bannière non masquée", () => {
  for (const role of ["admin", "direction", "conseiller", "comptable", "ouvrier", "", null]) {
    assert.equal(I.banniereNotifications({ role, etat: etatPour({}) }), null, String(role));
  }
  assert.ok(I.banniereNotifications({ role: " Commercial ", etat: etatPour({}) }), "casse et espaces tolérés");
  assert.equal(banniere({}, { autrePersonne: true }), null);
  assert.equal(banniere({}, { masquee: true }), null);
  assert.equal(I.banniereNotifications({ role: "commercial", etat: null }), null);
});

ok("texte du panneau : rappel du matin pour le commercial, texte habituel sinon", () => {
  assert.match(I.introNotificationsInvest("commercial"), /7h30/);
  assert.match(I.introNotificationsInvest("commercial"), /Ma journée/);
  assert.equal(I.introNotificationsInvest("admin"), N.phraseRole("admin"));
  assert.equal(I.boutonNotificationsVisible("commercial"), true);
  assert.equal(I.boutonNotificationsVisible("admin"), true);
  assert.equal(I.boutonNotificationsVisible("ouvrier"), false);
});

// ── push-abonnement accepte un commercial ───────────────────────────────────
ok("push-abonnement : un commercial collaborateur actif est accepté, l'ouvrier toujours refusé", () => {
  const appelant = { id: "00000000-0000-4000-8000-000000000001" };
  assert.deepEqual(R.decisionAppelantPush({ appelant, profil: { role: "commercial", actif: true }, collaborateurActif: true }), { autorise: true });
  assert.equal(R.decisionAppelantPush({ appelant, profil: { role: "ouvrier", actif: true }, collaborateurActif: true }).autorise, false);
  assert.equal(R.decisionAppelantPush({ appelant, profil: { role: "commercial", actif: true }, collaborateurActif: false }).statut, 403);
  // Aucun contrôle de page ou de partie (Rénovation / Invest) dans l'identification.
  const serveur = sansCommentaires(lire("supabase/functions/_partage/pushServeur.ts"));
  const bloc = serveur.slice(serveur.indexOf("export async function identifierAppelant"), serveur.indexOf("export function clientServeur"));
  assert.ok(bloc.length > 100);
  assert.ok(!/access_pages|rolePages|branches|renovation/i.test(bloc));
  const abo = sansCommentaires(lire("supabase/functions/push-abonnement/index.ts"));
  assert.ok(!/access_pages|rolePages|branches|renovation|commercial/i.test(abo));
});

// ── Réutilisation du mécanisme existant ─────────────────────────────────────
ok("Invest réutilise le bloc et le mécanisme de « Mon profil » (aucun appel direct)", () => {
  const c = sansCommentaires(lire("src/Invest/NotificationsInvest.jsx"));
  assert.match(c, /from "\.\.\/Renovation\/ProfilNotifications"/);
  assert.match(c, /<BlocNotificationsTelephone role=\{role\} T=\{T\} introduction=\{introNotificationsInvest\(role\)\}\/>/);
  assert.match(c, /useNotificationsAppareil\(role\)/);
  assert.match(c, /onClick=\{activer\}/);
  assert.ok(!/requestPermission|pushManager|functions\.invoke|push_subscriptions|\.from\(["']/.test(c), "rien en direct");
  assert.ok(!/access/.test((c.match(/^import[\s\S]*?;$/gm) || []).join("\n")), "aucun import des accès");
});

ok("« Mon profil » (Rénovation) : même bloc, même texte, autorisation au clic seulement", () => {
  const p = sansCommentaires(lire("src/Renovation/ProfilNotifications.jsx"));
  assert.match(p, /export function useNotificationsAppareil\(role\)/);
  assert.match(p, /const \{ concerne, e, occupe, message, activer, tester, desactiver, actualiser \} = useNotificationsAppareil\(role\);/);
  assert.match(p, /<BlocNotificationsTelephone role=\{role\} T=\{T\}\/>/, "Rénovation : pas de texte remplacé");
  assert.match(p, /introduction \?\? `\$\{phraseRole\(role\)\} Les envois automatiques arriveront prochainement/);
  assert.equal((p.match(/requestPermission\(/g) || []).length, 1);
  const hook = p.slice(p.indexOf("export function useNotificationsAppareil"), p.indexOf("export function BlocNotificationsTelephone"));
  const iActiver = hook.indexOf("const activer = async");
  assert.ok(iActiver > 0 && iActiver < hook.indexOf("requestPermission("), "demande dans « Activer » seulement");
});

ok("« Ma journée » : bannière en tête, seulement pour sa propre journée", () => {
  const s = sansCommentaires(lire("src/Invest/Prospection.jsx"));
  assert.match(s, /import \{ BanniereNotificationsInvest \} from "\.\/NotificationsInvest";/);
  const vue = s.slice(s.indexOf("function VueMaJournee("), s.indexOf("function FenetreAppel("));
  assert.match(vue, /<BanniereNotificationsInvest role=\{role\} T=\{T\} autrePersonne=\{autrePersonne\}\/>/);
  assert.match(s, /onRecharger=\{loadProspects\}\s*role=\{profil\?\.role\}/);
});

ok("menu Invest : bouton téléphone près de la cloche, panneau qui n'est pas une page", () => {
  const s = sansCommentaires(lire("src/Invest/PageInvest.jsx"));
  assert.match(s, /<BoutonNotificationsInvest role=\{profil\?\.role\} onOuvrir=\{onOuvrirNotifications\}/);
  assert.ok(s.indexOf("<ClocheNotifications") < s.indexOf("<BoutonNotificationsInvest"));
  assert.match(s, /onOuvrirNotifications=\{\(\) => setNotifOuvert\(true\)\}/);
  assert.match(s, /<PanneauNotificationsInvest role=\{profil\?\.role\} T=\{T\} onClose=\{\(\) => setNotifOuvert\(false\)\}\/>/);
  const access = lire("src/access.js");
  assert.ok(!/notifications_telephone|notificationsInvest/i.test(access), "aucune page ajoutée");
});

// ── Branchement ─────────────────────────────────────────────────────────────
ok("branché comme UNE étape de la série unique des vérifications", () => {
  const w = lire(".github/workflows/verifications.yml");
  assert.equal((w.match(/node scripts\/verif-invest-notifications\.mjs/g) || []).length, 1);
});

ok("journal des mises à jour : entrée présente, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const debut = j.indexOf("export const JOURNAL_MAJ = [");
  const i = j.indexOf("Invest : activer les notifications sur son téléphone");
  // Entrée en tête à sa livraison (tâche 5b) ; des entrées plus récentes passent devant depuis.
  assert.ok(debut >= 0 && i > debut, "entrée présente dans le journal");
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.ok(!/\.mjs|\.jsx|supabase|policy|edge|push-abonnement|service worker/i.test(e), "langage métier");
});

console.log(`\n${n} vérifications OK`);
