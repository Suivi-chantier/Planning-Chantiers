#!/usr/bin/env node
// Vérifie l'invitation d'un client au portail : logique pure de la fonction
// portail-inviter-client, ordre des contrôles de son code, et bloc « Accès au portail ».
// Exemples issus des tests, données fictives : aucune donnée réelle.
//   node scripts/verif-portail-invitation.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { adresseInvitable, decisionCompte, lienPortail, construireCourriel, estUuid, choisirConseillerDossier, conseillerInvitation, nomAfficheEmail, apercuCourrielInvitation, CONTENU_ESPACE, CONTACT_INVEST, LIEN_APERCU, TEXTES_APERCU } from "../supabase/functions/portail-inviter-client/invitation.mjs";
import { lireLienInvitation, validerMotDePasse, nomAffiche } from "../src/Portail/portailVue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const FN = lire("supabase/functions/portail-inviter-client/index.ts");
const UI = lire("src/Invest/crm/AccesPortail.jsx");
const FICHE = lire("src/Invest/crm/FicheClientV2.jsx");  // l'invitation s'ouvre depuis « ••• → Gérer l'accès au portail »
const PORTAIL = lire("src/Portail/PortailClient.jsx");
let n = 0, total = 0;
const test = (nom, fn) => { total++; try { fn(); n++; console.log(`  ✔ ${nom}`); } catch (e) { console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); process.exitCode = 1; } };
const C1 = "11111111-1111-1111-1111-1111111111a1", C2 = "11111111-1111-1111-1111-1111111111b1";

test("1. adresse : prise sur la fiche, minuscules, refus si vide, invalide ou interne", () => {
  assert.deepEqual(adresseInvitable("  Alice@Exemple.FR "), { ok: true, email: "alice@exemple.fr" });
  for (const mauvais of ["", null, undefined, "   ", "pas-une-adresse", "a@b", "a b@c.fr", "paul@profero.local"]) assert.equal(adresseInvitable(mauvais).ok, false, String(mauvais));
});
test("2. décision : création, renvoi, adoption d'un essai interrompu, refus de tout autre compte", () => {
  assert.equal(decisionCompte({ compte: null, lienExistant: null, clientId: C1 }).action, "creer");
  assert.equal(decisionCompte({ compte: { id: "x", last_sign_in_at: "2026-10-01" }, lienExistant: { client_id: C1 }, clientId: C1 }).action, "renvoyer");
  assert.equal(decisionCompte({ compte: { id: "x" }, lienExistant: { client_id: C2 }, clientId: C1 }).action, "refuser", "lié à un autre client");
  assert.equal(decisionCompte({ compte: { id: "x", last_sign_in_at: null }, lienExistant: null, clientId: C1 }).action, "adopter");
  const collab = decisionCompte({ compte: { id: "x", last_sign_in_at: "2026-09-01T10:00:00Z" }, lienExistant: null, clientId: C1 });
  assert.equal(collab.action, "refuser", "compte déjà utilisé, non lié : jamais repris");
  assert.ok(collab.motif);
});
test("3. lien : vers /espace-client, jeton encodé, type invite ou recovery, le portail sait le relire", () => {
  const l = lienPortail("https://planning-chantiers.vercel.app/", "ab/c+d=", "invite");
  assert.match(l, /^https:\/\/planning-chantiers\.vercel\.app\/espace-client\?token_hash=/);
  const lu = lireLienInvitation(new URL(l).search);
  assert.deepEqual(lu, { tokenHash: "ab/c+d=", type: "invite" });
  assert.equal(lireLienInvitation(new URL(lienPortail("https://x.fr", "t", "recovery")).search).type, "recovery");
  assert.equal(lireLienInvitation("?token_hash=t&type=magiclink"), null, "type inconnu refusé");
  assert.equal(lireLienInvitation("?type=invite"), null);
  assert.equal(lireLienInvitation(""), null);
});
test("4. courriel en français, au modèle unique des e-mails clients : lien présent, HTML échappé, mention d'ignorer en cas d'erreur ; lien hors application refusé", () => {
  const APP = "https://planning-chantiers.vercel.app";
  const c = construireCourriel({ prenom: "Alice <b>", nom: "X", lien: `${APP}/espace-client?token_hash=a&type=invite`, renvoi: false });
  assert.match(c.sujet, /espace client Profero Invest/);
  assert.ok(c.texte.includes(`${APP}/espace-client?token_hash=a&type=invite`));
  assert.ok(!c.html.includes("<b>"), "prénom échappé");
  assert.match(c.html, /&lt;b&gt;/);
  assert.match(c.html, /href="https:\/\/planning-chantiers\.vercel\.app\/espace-client\?token_hash=a&amp;type=invite"/);
  assert.match(c.texte, /Si vous n'attendiez pas ce message, ignorez-le simplement\./);
  assert.match(c.html, /Profero <span/, "modèle unique (en-tête Profero Invest)");
  assert.match(construireCourriel({ prenom: "", nom: "Martin", lien: `${APP}/espace-client`, renvoi: true }).texte, /\nBonjour Martin,/);
  assert.match(construireCourriel({ prenom: "", nom: "", lien: `${APP}/espace-client`, renvoi: false }).texte, /\nBonjour,/);
  assert.match(construireCourriel({ lien: `${APP}/espace-client`, renvoi: true }).sujet, /Votre nouveau lien d'accès/);
  for (const l of ["l", "https://x.fr/espace-client", "http://planning-chantiers.vercel.app/espace-client", ""]) {
    assert.throws(() => construireCourriel({ prenom: "A", lien: l, renvoi: false }), (e) => e.name === "ErreurModeleEmail" && e.code === "lien_refuse", `lien refusé : ${l}`);
  }
  // Adresse du portail vérifiée avant toute création de compte ; jamais de courriel de secours.
  const i = (t) => FN.indexOf(t);
  assert.ok(i('lienPortail(SITE, "verification", "invite")') > 0 && i('lienPortail(SITE, "verification", "invite")') < i("generateLink"), "adresse du portail vérifiée avant de créer le compte");
  assert.match(FN, /catch \{ return json\(\{ ok: false, error: MODELE_REFUSE \}, 500\); \}/);
  assert.match(lire("supabase/functions/portail-inviter-client/invitation.mjs"), /from "\.\.\/_partage\/emailClientModele\.mjs"/);
});
test("5. fonction : jeton valide, PUIS droit gestionnaire, PUIS seulement le service_role", () => {
  const i = (t) => FN.indexOf(t);
  assert.ok(i("auth.getUser") > 0 && i("auth.getUser") < i('rpc("portail_gestionnaire")'));
  assert.ok(i('rpc("portail_gestionnaire")') < i("createClient(url, cleService"), "service_role créé après le contrôle du droit");
  assert.match(FN, /gestionnaire !== true\) return json\(\{ ok: false, error: "Réservé aux administrateurs et aux commerciaux\." \}, 403\)/);
  assert.ok(!/createClient\(url, cleService[\s\S]*portail_gestionnaire/.test(FN.slice(i("createClient(url, cleService"))), "pas de contrôle du droit après coup");
});
test("6. fonction : adresse prise sur la fiche client (jamais la requête), refus des adresses de collaborateurs", () => {
  assert.match(FN, /\.from\("invest_clients"\)\.select\("id, prenom, nom, email"\)\.eq\("id", clientId\)/);
  assert.ok(!/\.email\b[^;\n]*req\.json|json\(\)\)\?\.email/.test(FN), "aucune adresse lue dans le corps de la requête");
  assert.match(FN, /from\("utilisateurs"\)\.select\("id"\)\.ilike\("email", email\)/);
  assert.match(FN, /elle ne peut pas servir à un compte client/);
});
test("7. fonction : lien client <-> compte écrit AVANT le courriel ; compte orphelin supprimé si l'écriture échoue", () => {
  const i = (t) => FN.indexOf(t);
  assert.ok(i('from("invest_portail_comptes")') > 0);
  assert.ok(i('.insert({ client_id: clientId, auth_user_id: compteId') < i("await fetch(scriptUrl"), "accès enregistré avant l'envoi");
  assert.match(FN, /if \(decision\.action === "creer"\) await admin\.auth\.admin\.deleteUser\(compteId\)/);
});
test("8. fonction : le lien et le jeton ne sont jamais journalisés ni renvoyés", () => {
  assert.ok(!/console\.(log|info|warn|error)/.test(FN), "aucune journalisation");
  const reponses = [...FN.matchAll(/return json\(\{[^}]*\}/g)].map((m) => m[0]).join("\n");
  assert.ok(!/jeton|hashed_token|action_link|lienPortail/.test(reponses), "aucune réponse ne contient le lien");
  assert.match(FN, /return json\(\{ ok: true, renvoi, envoyeA: email, motAccueil: statutAccueil \}\)/, "tâche 5c : seul ajout, le statut du mot d'accueil");
});
test("9. fonction : aucune adresse reprise à la légère (existant non lié refusé sauf essai interrompu)", () => {
  assert.match(FN, /decisionCompte\(\{ compte, lienExistant: lien, clientId \}\)/);
  assert.match(FN, /if \(decision\.action === "refuser"\) return json\(\{ ok: false, error: decision\.motif \}, 409\)/);
  assert.ok(estUuid(C1) && !estUuid("pas-un-uuid") && !estUuid("1; drop table"));
});
test("10. écran : bloc réservé aux rôles admin et commercial ; confirmation avant envoi et avant révocation", () => {
  assert.match(UI, /ROLES_GESTIONNAIRES = \["admin", "commercial"\]/);
  assert.match(UI, /if \(!autorise\) return null;/);
  assert.match(UI, /if \(!window\.confirm\(accueilEnvoye \? `\$\{question\}[^`]*` : question\)\) return;/, "tâche 5c : la confirmation mentionne le mot d'accueil s'il part");
  assert.match(UI, /if \(!window\.confirm\(`Révoquer l'accès/);
  assert.match(UI, /invoquerFonction\("portail-inviter-client", accueilEnvoye \? \{ clientId: client\.id, motAccueil: accueilEnvoye \} : \{ clientId: client\.id \}\)/, "tâche 5c : mot d'accueil facultatif");
});
test("11. écran : la révocation n'écrit que statut / qui / quand, et seulement sur les accès actifs", () => {
  assert.match(UI, /\.update\(\{ statut: "revoque", revoque_le: [^}]*revoque_par: [^}]*\}\)\s*\.eq\("client_id", client\.id\)\.eq\("statut", "actif"\)/);
  assert.ok(!/\.(insert|delete|upsert)\(/.test(UI), "aucune création ni suppression côté écran");
});
test("12. fiche client : le bloc s'ouvre depuis le menu « ••• », réservé aux gestionnaires, avec le client et le profil", () => {
  assert.match(FICHE, /import AccesPortail, \{ ROLES_GESTIONNAIRES \} from "\.\/AccesPortail";/);
  assert.match(FICHE, /<AccesPortail T=\{T\} client=\{client\} profil=\{profil\} \/>/);
  assert.match(FICHE, /gestionnaire && \{ cle: "portail", libelle: "Gérer l'accès au portail"/);
  assert.match(FICHE, /portailOuvert && gestionnaire/);
});
test("13. portail : lien lu une seule fois, retiré de l'adresse avant validation, mot de passe 8 caractères", () => {
  // Lancement 5b : l'adresse est lue une fois (jeton OU erreur ramenée par Supabase), nettoyée avant tout appel ;
  // détail des cas dans scripts/verif-portail-premiere-connexion.mjs.
  assert.match(PORTAIL, /const \[arrivee\] = useState\(\(\) => lireArrivee\(window\.location\.search, window\.location\.hash\)\)/);
  assert.match(PORTAIL, /lienTraite\.current = true;\s*window\.history\.replaceState\(\{\}, "", window\.location\.pathname\);/);
  assert.equal(validerMotDePasse("1234567", "1234567"), "Le mot de passe doit contenir au moins 8 caractères.");
  assert.equal(validerMotDePasse("12345678", "12345679"), "Les deux mots de passe ne sont pas identiques.");
  assert.equal(validerMotDePasse("12345678", "12345678"), "");
  assert.ok(!/resetPasswordForEmail/.test(PORTAIL), "pas de réinitialisation libre : le conseiller renvoie le lien");
});

// ─── Tâche 5a (lancement du portail) : e-mail d'invitation final ─────────────
// Exemples issus des tests, données fictives (conseillère « Camille Exemple », client « Alice »).
const APP = "https://planning-chantiers.vercel.app";
const CONS = conseillerInvitation({ utilisateur: { nom: "Camille Exemple", actif: true }, carte: { telephone_pro: "0612345678", whatsapp: "33612345678", lien_rdv: "https://calendar.app.google/fictif" } });
const INV = construireCourriel({ prenom: "ALICE", nom: "Exemple", lien: `${APP}/espace-client?token_hash=jeton-fictif&type=invite`, renvoi: false, conseiller: CONS });
const tout = (c) => `${c.sujet}\n${c.html}\n${c.texte}`;

test("14. prénom mis en forme comme dans l'espace client (copie de nomAffiche, mêmes résultats)", () => {
  for (const v of ["FRANÇOIS", "jean-baptiste", "LEO ET LEA", "jean d'ormesson", "McKenzie", "CGP49 MARTIN", "a", "", "  ÉLODIE  ", null, "Marie-ÈVE de LA TOUR"]) assert.equal(nomAfficheEmail(v), nomAffiche(v), String(v));
  assert.match(INV.texte, /\nBonjour Alice,/);
});
test("15. conseiller : même choix de dossier que la vue portail_conseiller ; désactivé = aucun ; jamais son e-mail", () => {
  const d = (conseiller_id, statut, date_ouverture, created_at) => ({ conseiller_id, statut, date_ouverture, created_at });
  assert.equal(choisirConseillerDossier([d("A", "clos", "2026-12-01", "2026-12-01T00:00:00Z"), d("B", "ouvert", "2026-01-01", "2026-01-01T00:00:00Z")]), "B", "dossier non clos d'abord");
  assert.equal(choisirConseillerDossier([d("A", "abandonne", "2026-12-01", "x"), d("B", "suspendu", null, "2026-01-01T00:00:00Z")]), "B");
  assert.equal(choisirConseillerDossier([d("A", "ouvert", null, "2026-12-09T00:00:00Z"), d("B", "ouvert", "2026-02-01", "2026-01-01T00:00:00Z")]), "B", "sans date d'ouverture en dernier");
  assert.equal(choisirConseillerDossier([d("A", "ouvert", "2026-02-01", "2026-01-01T00:00:00Z"), d("B", "ouvert", "2026-02-01", "2026-03-01T00:00:00Z")]), "B", "puis le plus récemment créé");
  assert.equal(choisirConseillerDossier([d(null, "ouvert", "2026-02-01", "x")]), null);
  assert.equal(choisirConseillerDossier([]), null);
  assert.equal(choisirConseillerDossier(null), null);
  assert.equal(conseillerInvitation({ utilisateur: { nom: "X", actif: false }, carte: {} }), null, "désactivé");
  assert.equal(conseillerInvitation({ utilisateur: null }), null);
  assert.deepEqual(Object.keys(CONS).sort(), ["lienRdv", "nom", "telephone", "whatsapp"], "uniquement les champs de la carte de l'espace client");
  assert.deepEqual(conseillerInvitation({ utilisateur: { nom: "Camille Exemple", actif: true, email: "camille@groupe-profero.com" }, carte: null }), { nom: "Camille Exemple", telephone: "", whatsapp: "", lienRdv: "" });
});
test("16. e-mail final : conseiller nommé, 3 points, gros bouton, validité, lien expiré, astuce, carte du conseiller, pied commun", () => {
  assert.equal(INV.sujet, "Camille Exemple vous ouvre votre espace client Profero Invest");
  assert.match(INV.texte, /Camille Exemple, votre conseiller Profero Invest, vous ouvre votre espace client personnel/);
  assert.equal(CONTENU_ESPACE.length, 3);
  for (const p of CONTENU_ESPACE) assert.ok(INV.texte.includes(p), p);
  assert.match(INV.html, />Créer mon mot de passe<\/a>/);
  assert.match(INV.html, /background-color:#d6a84c;border-radius:10px;/, "bouton or du modèle");
  assert.match(INV.texte, /ne sert qu'une fois ; pour votre sécurité, il n'est valable que pour une durée limitée\./);
  assert.ok(INV.texte.includes(`demandez-en simplement un nouveau à Camille Exemple ou écrivez-nous à ${CONTACT_INVEST}`));
  assert.equal(CONTACT_INVEST, "contact@groupe-profero.com");
  assert.match(INV.texte, /écran d'accueil de votre téléphone/);
  assert.ok(INV.html.indexOf("Créer mon mot de passe") < INV.html.indexOf("durée limitée"), "validité juste sous le bouton");
  assert.match(INV.texte, /Téléphone : 06 12 34 56 78/, "numéro lisible");
  assert.match(INV.html, /href="tel:\+33612345678"/);
  assert.match(INV.html, /https:\/\/calendar\.app\.google\/fictif/);
  assert.match(INV.texte, /À très bientôt dans votre espace,\nCamille Exemple/);
  assert.match(INV.html, /Profero Invest · Groupe Profero/);
  assert.ok(!/@groupe-profero\.com/.test(INV.texte.replace(CONTACT_INVEST, "")), "aucune adresse e-mail de collaborateur");
  for (const interdit of ["honoraires", "note interne", "urgence", "urgent", "vendeur", "agence", "prix négocié", "balle", "bloquée", "préconisation"]) assert.ok(!tout(INV).toLowerCase().includes(interdit), interdit);
  assert.ok(/vous/.test(INV.texte) && !/(?<!\p{L})(tu|ton|ta|tes)(?!\p{L})/iu.test(INV.texte), "vouvoiement");
  assert.ok(INV.html.length < 15000, "e-mail léger");
  const d24 = construireCourriel({ prenom: "A", lien: `${APP}/espace-client`, renvoi: false, conseiller: CONS, dureeValidite: "24 heures" });
  assert.match(d24.texte, /ne sert qu'une fois et reste valable 24 heures\./);
});
test("17. sans conseiller : formulation neutre, aucune carte ; renvoi : « nouveau lien », sans les 3 points", () => {
  const n = construireCourriel({ prenom: "Alice", lien: `${APP}/espace-client`, renvoi: false, conseiller: null });
  assert.equal(n.sujet, "Votre espace client Profero Invest");
  assert.match(n.texte, /Votre conseiller Profero Invest vous ouvre votre espace client personnel/);
  assert.match(n.texte, /un nouveau à votre conseiller ou écrivez-nous/);
  assert.ok(!n.html.includes(">Votre conseiller</div>"), "pas de carte vide");
  assert.match(n.texte, /L'équipe Profero Invest/);
  const r = construireCourriel({ prenom: "Alice", lien: `${APP}/espace-client`, renvoi: true, conseiller: CONS });
  assert.match(r.sujet, /nouveau lien d'accès/);
  assert.match(r.texte, /Camille Exemple, votre conseiller Profero Invest, vous envoie un nouveau lien/);
  assert.match(r.html, />Choisir mon mot de passe<\/a>/);
  assert.ok(!r.texte.includes(CONTENU_ESPACE[0]));
});
test("18. fonction : conseiller lu APRÈS les contrôles (inchangés) et AVANT toute création de compte ; e-mail complet vérifié avant ; mêmes champs que la carte", () => {
  const i = (t) => FN.indexOf(t);
  assert.ok(i('rpc("portail_gestionnaire")') < i('from("invest_dossiers")'), "après le contrôle du droit");
  assert.ok(i('createClient(url, cleService') < i('from("invest_dossiers")'));
  assert.ok(i('from("invest_conseiller_cartes")') < i("generateLink"), "avant toute création de compte");
  assert.match(FN, /\.from\("invest_dossiers"\)\.select\("conseiller_id, statut, date_ouverture, created_at"\)\.eq\("client_id", clientId\)/);
  assert.match(FN, /\.from\("utilisateurs"\)\.select\("nom, actif"\)\.eq\("id", conseillerId\)/);
  assert.match(FN, /\.from\("invest_conseiller_cartes"\)\.select\("telephone_pro, whatsapp, lien_rdv"\)\.eq\("utilisateur_id", conseillerId\)/);
  const essai = i('lien: lienPortail(SITE, "verification", "invite"), renvoi: false, conseiller, dureeValidite: DUREE_LIEN_INVITATION })');
  assert.ok(essai > 0 && essai < i("generateLink"), "e-mail complet construit avant de créer le compte");
  assert.match(FN, /lienPortail\(SITE, jeton, type\), renvoi, conseiller, dureeValidite: DUREE_LIEN_INVITATION \}\)/);
  // Tâche 5c : une seule écriture de plus, le mot d'accueil (détail : scripts/verif-portail-mot-accueil.mjs).
  assert.equal((FN.match(/\.(insert|update|delete|upsert)\(/g) || []).length, 3, "l'accès client <-> compte, et le mot d'accueil");
  assert.equal((FN.match(/\.insert\(accueil\.ligne\)/g) || []).length, 1);
});
test("19. aperçu au bureau : même constructeur, lien sans jeton, ce qui ne peut être su est dit ; lecture seule", () => {
  const base = { client: { prenom: "ALICE" }, dossiers: [{ conseiller_id: "c1", statut: "ouvert", date_ouverture: "2026-12-01" }], utilisateur: { nom: "Camille Exemple", actif: true } };
  const ok = apercuCourrielInvitation({ ...base, carte: { telephone_pro: "0612345678" }, carteLue: "ok" });
  assert.equal(ok.erreur, "");
  assert.match(ok.courriel.html, new RegExp(`href="${LIEN_APERCU.replace(/[.]/g, "\\.")}"`));
  assert.ok(!/token_hash/.test(tout(ok.courriel)), "aucun jeton");
  assert.deepEqual(ok.notes, [TEXTES_APERCU.lien]);
  assert.match(ok.courriel.texte, /06 12 34 56 78/);
  const res = apercuCourrielInvitation({ ...base, carte: { telephone_pro: "0612345678" }, carteLue: "reservee" });
  assert.ok(res.notes.includes(TEXTES_APERCU.carteReservee) && !/06 12/.test(res.courriel.texte), "carte réservée : dit, jamais montrée vide en silence");
  assert.ok(apercuCourrielInvitation({ ...base, carteLue: "erreur" }).notes.includes(TEXTES_APERCU.carteIllisible));
  assert.ok(apercuCourrielInvitation({ ...base, dossiers: null }).notes.includes(TEXTES_APERCU.conseillerIllisible));
  assert.ok(apercuCourrielInvitation({ ...base, utilisateurLu: false }).notes.includes(TEXTES_APERCU.conseillerIllisible));
  assert.ok(apercuCourrielInvitation({ ...base, dossiers: [] }).notes.includes(TEXTES_APERCU.sansConseiller));
  assert.ok(apercuCourrielInvitation({ ...base, utilisateur: { nom: "X", actif: false } }).notes.includes(TEXTES_APERCU.sansConseiller));
  assert.match(apercuCourrielInvitation({ ...base, renvoi: true }).courriel.sujet, /nouveau lien/);
  // Écran : aperçu en iframe isolée, construit par la façade du module ; aucune écriture, aucun envoi.
  assert.match(UI, /import \{ apercuCourrielInvitation, choisirConseillerDossier \} from "\.\/invitationEmail";/);
  assert.match(lire("src/Invest/crm/invitationEmail.js"), /export \* from "\.\.\/\.\.\/\.\.\/supabase\/functions\/portail-inviter-client\/invitation\.mjs";/);
  assert.match(UI, /<iframe title="Aperçu de l'e-mail d'invitation" sandbox="" srcDoc=\{apercu\.courriel\.html\}/);
  const corps = UI.slice(UI.indexOf("const voirApercu = async"), UI.indexOf("const revoquer = async"));
  assert.ok(corps.length > 100 && !/invoquerFonction|\.insert\(|\.update\(|\.delete\(|\.upsert\(|\.rpc\(|send-email|envoyer/i.test(corps), "aperçu : lectures seules");
  assert.ok(!/<p>|font-family/.test(UI), "aucun HTML d'e-mail construit dans l'écran");
});
test("20. module pur : aucun accès base, réseau, horloge ; imports = le modèle unique et la durée du lien", () => {
  const src = lire("supabase/functions/portail-inviter-client/invitation.mjs").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.deepEqual([...src.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]), ["../_partage/emailClientModele.mjs", "../_partage/dureeLienPortail.mjs"], "le modèle unique, et la durée du lien (tâche 5c)");
  assert.ok(!/supabase\.|fetch\(|new Date|Date\.now|Deno\.|process\.|window\.|document\./.test(src));
});

console.log(`\n${n}/${total} contrôles conformes`);
