// scripts/verif-email-client-modele.mjs — modèle unique des e-mails clients Invest
// (projet portail client Invest, tâche 14a).
//
//   node scripts/verif-email-client-modele.mjs
//
// Vérifie le module pur supabase/functions/_partage/emailClientModele.mjs :
//   1. échappement : une balise injectée dans CHAQUE champ ressort en texte ;
//   2. liens de bouton : https vers les domaines autorisés seulement, sinon
//      l'e-mail n'est pas construit ;
//   3. version texte présente, sans balise, avec le lien du bouton ;
//   4. aucune image, aucune feuille de style, aucune police, aucun script ;
//   5. taille raisonnable ; contenus trop longs refusés ;
//   6. couleurs = CHARTE_FICHE ; liens du conseiller = règles de conseillerVue ;
//   7. module pur (aucun import, aucune horloge, aucun réseau) et façade front ;
//   8. chaque e-mail client de l'inventaire a un aperçu qui se construit ;
//   9. CONTRÔLE STATIQUE : liste les endroits du dépôt qui envoient un e-mail à
//      un client et signale ceux qui ne passent pas encore par le modèle.
//      MODE « inventaire » (avertissements, pas d'échec) tant que la tâche 14b
//      n'a pas migré les e-mails ; passer EMAIL_CLIENT_BLOQUANT à true à la fin
//      de 14b (ou lancer avec EMAIL_CLIENT_MODELE_BLOQUANT=1 pour essayer).
//
// Aucun e-mail n'est envoyé ; aucun accès réseau ni base.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as M from "../supabase/functions/_partage/emailClientModele.mjs";
import { CHARTE_FICHE } from "../src/Invest/charteFiche.mjs";
import { lienTelephone, lienWhatsApp, lienRendezVous } from "../src/Portail/conseillerVue.mjs";
import { EXEMPLES_EMAILS_CLIENTS } from "./lib/emailsClientsExemples.mjs";

/** Interrupteur : à passer à true à la fin de la tâche 14b (tous les e-mails clients migrés). */
const EMAIL_CLIENT_BLOQUANT = false;
const BLOQUANT = EMAIL_CLIENT_BLOQUANT || process.env.EMAIL_CLIENT_MODELE_BLOQUANT === "1";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(racine, f), "utf8");

let ok = 0;
const echecs = [];
function verifier(cond, libelle) {
  if (cond) ok += 1;
  else { echecs.push(libelle); console.log(`  ÉCHEC — ${libelle}`); }
}
function refuse(fn, code, libelle) {
  try { fn(); verifier(false, `${libelle} (aucune erreur levée)`); }
  catch (e) { verifier(e instanceof M.ErreurModeleEmail && (!code || e.code === code), `${libelle} (erreur ${e?.code || e?.message})`); }
}

const LIEN_OK = "https://planning-chantiers.vercel.app/espace-client?token_hash=abc&type=invite";
const base = () => ({
  sujet: "Objet", titre: "Titre", surtitre: "Surtitre", apercu: "Aperçu", salutation: "Bonjour Alice,",
  paragraphes: ["Un paragraphe.", { liste: ["Élément"] }, { note: "Une note." }],
  bouton: { libelle: "Ouvrir", lien: LIEN_OK, lienEnClair: true },
  signature: ["L'équipe"],
  conseiller: { nom: "Camille Exemple", role: "Conseillère", telephone: "06 00 00 00 00", email: "c@groupe-profero.com", whatsapp: "33600000000", lienRdv: "https://calendar.app.google/x" },
  raisonEnvoi: "Raison.", mentions: ["Mention."],
});

// ─── 1. Échappement ─────────────────────────────────────────────────────────
console.log("1. Échappement de chaque champ");
const PIEGE = `<script>alert(1)</script><img src=x onerror=alert(1)>"'&`;
const PIEGE_ECHAPPE = "&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;";
const champs = [
  ["sujet", (p) => { p.sujet = PIEGE; }],
  ["titre", (p) => { p.titre = PIEGE; }],
  ["surtitre", (p) => { p.surtitre = PIEGE.slice(0, 55); }, false],
  ["apercu", (p) => { p.apercu = PIEGE; }],
  ["salutation", (p) => { p.salutation = PIEGE; }],
  ["paragraphe", (p) => { p.paragraphes[0] = PIEGE; }],
  ["élément de liste", (p) => { p.paragraphes[1] = { liste: [PIEGE] }; }],
  ["note", (p) => { p.paragraphes[2] = { note: PIEGE }; }],
  ["libellé du bouton", (p) => { p.bouton.libelle = PIEGE.slice(0, 58); }, false],
  ["signature", (p) => { p.signature = [PIEGE]; }],
  ["nom du conseiller", (p) => { p.conseiller.nom = PIEGE; }],
  ["rôle du conseiller", (p) => { p.conseiller.role = PIEGE; }],
  ["téléphone du conseiller", (p) => { p.conseiller.telephone = PIEGE; }, null],
  ["e-mail du conseiller", (p) => { p.conseiller.email = `x@y.fr${PIEGE}`; }, null],
  ["WhatsApp du conseiller", (p) => { p.conseiller.whatsapp = PIEGE; }, null],
  ["rendez-vous du conseiller", (p) => { p.conseiller.lienRdv = `https://calendar.app.google/a"><script>alert(1)</script>`; }, null],
  ["raison de l'envoi", (p) => { p.raisonEnvoi = PIEGE; }],
  ["mention", (p) => { p.mentions = [PIEGE]; }],
];
for (const [nom, modifier, complet = true] of champs) {
  const p = base(); modifier(p);
  const e = M.construireEmailClient(p);
  const bas = e.html.toLowerCase();
  verifier(!bas.includes("<script") && !bas.includes("<img") && !/\son\w+=/.test(bas.replace(/&lt;img src=x onerror=alert\(1\)&gt;/g, "")), `${nom} : aucune balise ni attribut injecté`);
  if (complet === true) verifier(e.html.includes(PIEGE_ECHAPPE), `${nom} : le texte piégé ressort échappé`);
  else if (complet === false) verifier(e.html.includes("&lt;script&gt;"), `${nom} : le texte piégé ressort échappé`);
  else verifier(!e.html.includes("alert(1)") || e.html.includes("&lt;script&gt;"), `${nom} : valeur illisible écartée (aucun lien mort)`);
}
{
  const e = M.construireEmailClient({ ...base(), sujet: "Objet\r\nBcc: pirate@exemple.fr" });
  verifier(!/[\r\n]/.test(e.sujet), "objet : retours à la ligne retirés (pas d'en-tête injecté)");
  const t = M.construireEmailClient({ ...base(), paragraphes: ["ligne 1\nligne 2"] });
  verifier(t.html.includes("ligne 1<br>ligne 2"), "retour à la ligne d'un paragraphe = <br>");
}

// ─── 2. Liens de bouton ─────────────────────────────────────────────────────
console.log("2. Liens de bouton");
const refuses = [
  "http://planning-chantiers.vercel.app/espace-client", "javascript:alert(1)", "data:text/html,<b>x</b>",
  "mailto:a@b.fr", "//planning-chantiers.vercel.app/x", "ftp://planning-chantiers.vercel.app/x",
  "https://exemple-pirate.fr/x", "https://planning-chantiers.vercel.app.pirate.fr/x",
  "https://pirate.fr/planning-chantiers.vercel.app", "https://pirate.fr?u=https://planning-chantiers.vercel.app",
  "https://user:mdp@planning-chantiers.vercel.app/x", "https://planning-chantiers.vercel.app@pirate.fr/x",
  "https://planning-chantiers.vercel.app:8443/x", "https://planning-chantiers.vercel.app./x",
  " https://pirate.fr", "https://planning-chantiers.vercel.app/x\"><script>", "https://planning-chantiers.vercel.app/a b",
  "https://wa.me/33600000000", "https://groupe-profero.com/x", "https://vercel.app/x", "", null, 42,
  `https://planning-chantiers.vercel.app/${"a".repeat(2100)}`,
];
for (const l of refuses) {
  verifier(M.lienBoutonAutorise(l) === null, `lien refusé : ${String(l).slice(0, 70)}`);
  refuse(() => M.construireEmailClient({ ...base(), bouton: { libelle: "Ouvrir", lien: l } }), "lien_refuse", `e-mail non construit avec le lien ${String(l).slice(0, 70)}`);
}
const acceptes = [LIEN_OK, "https://planning-chantiers.vercel.app/o/abc123", "https://PLANNING-CHANTIERS.vercel.app/espace-client", "https://calendar.app.google/abc", "https://calendar.google.com/calendar/appointments/schedules/abc"];
for (const l of acceptes) verifier(M.lienBoutonAutorise(l) !== null, `lien accepté : ${l}`);
verifier(JSON.stringify(M.DOMAINES_BOUTON) === JSON.stringify(["planning-chantiers.vercel.app", "calendar.app.google", "calendar.google.com"]), "liste des domaines autorisés inchangée (tout ajout = décision explicite)");
{
  const e = M.construireEmailClient(base());
  verifier(e.html.includes('href="https://planning-chantiers.vercel.app/espace-client?token_hash=abc&amp;type=invite"'), "lien du bouton échappé dans l'attribut (&amp;)");
  const hrefs = [...e.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  verifier(hrefs.length > 0 && hrefs.every((h) => M.lienBoutonAutorise(h) || /^tel:\+\d+$/.test(h) || /^mailto:[^\s<>"]+$/.test(h) || /^https:\/\/wa\.me\/\d+$/.test(h)), "tous les liens de l'e-mail sont autorisés (bouton, tel:, mailto:, wa.me)");
  verifier(!/<a\b(?![^>]*href=)/i.test(e.html), "aucun lien sans adresse");
}
{
  const e = M.construireEmailClient({ ...base(), bouton: undefined });
  verifier(!e.html.includes("Ouvrir") && e.html.length > 0, "e-mail sans bouton possible");
}

// ─── 3. Version texte ───────────────────────────────────────────────────────
console.log("3. Version texte");
{
  const e = M.construireEmailClient(base());
  verifier(typeof e.texte === "string" && e.texte.length > 50, "version texte présente");
  verifier(!/<[a-z!/]/i.test(e.texte), "version texte sans balise HTML");
  for (const morceau of ["Titre", "Bonjour Alice,", "Un paragraphe.", "- Élément", "Une note.", `Ouvrir : ${LIEN_OK}`, "Camille Exemple", "Téléphone : 06 00 00 00 00", "Raison.", "Mention.", M.PIED_EMAIL]) {
    verifier(e.texte.includes(morceau), `version texte contient « ${morceau} »`);
  }
  verifier(!/\n{3,}/.test(e.texte), "version texte sans grands trous");
}

// ─── 4. Aucune image, aucune ressource distante ─────────────────────────────
console.log("4. Images bloquées, aucune ressource distante");
for (const ex of EXEMPLES_EMAILS_CLIENTS) {
  const h = M.construireEmailClient(ex.params).html.toLowerCase();
  verifier(!h.includes("<img") && !h.includes("background=") && !h.includes("url(") && !h.includes("<svg"), `${ex.id} : aucune image`);
  verifier(!h.includes("<link") && !h.includes("<style") && !h.includes("@import") && !h.includes("<script") && !h.includes("@font-face"), `${ex.id} : aucune feuille de style, police ou script externe`);
  verifier(h.includes('name="viewport"') && h.includes(`max-width:${M.LARGEUR_EMAIL}px`) && h.includes(`width="${M.LARGEUR_EMAIL}"`), `${ex.id} : 600 px au plus, lisible sur téléphone`);
  verifier(h.includes('lang="fr"') && h.includes('charset="utf-8"'), `${ex.id} : français, UTF-8`);
  verifier(/<table role="presentation"/.test(h), `${ex.id} : mise en page en tableaux`);
}

// ─── 5. Taille et contenus obligatoires ─────────────────────────────────────
console.log("5. Taille, champs obligatoires, limites");
for (const ex of EXEMPLES_EMAILS_CLIENTS) {
  const e = M.construireEmailClient(ex.params);
  verifier(e.html.length < 20000, `${ex.id} : HTML léger (${e.html.length} caractères < 20 000)`);
}
{
  const gros = { ...base(), paragraphes: Array.from({ length: 20 }, () => "&".repeat(2000)) };
  refuse(() => M.construireEmailClient(gros), "trop_long", "e-mail au-delà de la taille maximale refusé");
  refuse(() => M.construireEmailClient({ ...base(), paragraphes: ["x".repeat(2001)] }), "trop_long", "paragraphe trop long refusé");
  refuse(() => M.construireEmailClient({ ...base(), sujet: "x".repeat(151) }), "trop_long", "objet trop long refusé");
  for (const champ of ["sujet", "titre", "salutation", "raisonEnvoi"]) {
    refuse(() => M.construireEmailClient({ ...base(), [champ]: "   " }), "champ_obligatoire", `${champ} vide refusé`);
  }
  refuse(() => M.construireEmailClient({ ...base(), paragraphes: [] }), "champ_obligatoire", "aucun paragraphe refusé");
  refuse(() => M.construireEmailClient({ ...base(), paragraphes: [{ liste: [" ", ""] }] }), "champ_obligatoire", "liste vide refusée");
  refuse(() => M.construireEmailClient({ ...base(), paragraphes: [{ autre: 1 }] }), "format", "paragraphe illisible refusé");
  refuse(() => M.construireEmailClient({ ...base(), bouton: { libelle: "", lien: LIEN_OK } }), "champ_obligatoire", "bouton sans libellé refusé");
  const e = M.construireEmailClient(base());
  verifier(e.html.includes(M.PIED_EMAIL) && e.html.includes("Raison."), "pied de page : marque et raison de l'envoi");
  const sansCons = M.construireEmailClient({ ...base(), conseiller: { telephone: "pas un numéro" } });
  verifier(!sansCons.html.includes("Votre conseiller<"), "conseiller sans aucune coordonnée lisible : pas de bloc vide");
  const sansSig = M.construireEmailClient({ ...base(), signature: undefined });
  verifier(sansSig.texte.includes("L'équipe Profero Invest"), "signature par défaut « L'équipe Profero Invest »");
  verifier(e.version === M.VERSION_MODELE_EMAIL, "version du modèle renvoyée");
}

// ─── 6. Charte et règles du conseiller identiques au reste de l'application ─
console.log("6. Charte et liens du conseiller");
verifier(JSON.stringify(M.COULEURS_EMAIL) === JSON.stringify(CHARTE_FICHE), "couleurs du modèle = CHARTE_FICHE");
const tels = ["06 12 34 56 78", "0612345678", "+33 6 12 34 56 78", "06.12.34.56.78", "12345", "", null, "+1 415 555 0100", "<b>06</b>", "00 33 6 12"];
for (const t of tels) verifier(M.lienTelephoneEmail(t) === lienTelephone(t), `téléphone ${JSON.stringify(t)} : même lien que l'espace client`);
const was = ["33612345678", "+33 6 12 34 56 78", "0612345678", "abc", "", null, "1234567"];
for (const w of was) verifier(M.lienWhatsAppEmail(w) === lienWhatsApp(w), `WhatsApp ${JSON.stringify(w)} : même lien que l'espace client`);
const rdvs = ["https://calendar.app.google/abc", "https://calendar.google.com/x", "http://calendar.app.google/abc", "https://pirate.fr/calendar.app.google", "https://calendar.app.google/a b", "", null];
for (const r of rdvs) verifier(M.lienRendezVousEmail(r) === lienRendezVous(r), `rendez-vous ${JSON.stringify(r)} : même règle que l'espace client`);

// ─── 7. Module pur, façade ──────────────────────────────────────────────────
console.log("7. Module pur et façade front");
{
  const src = lire("supabase/functions/_partage/emailClientModele.mjs");
  const code = src.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  verifier(!/^\s*import\s/m.test(code) && !/\bimport\(/.test(code) && !/\brequire\(/.test(code), "module sans aucun import (déployable seul avec une fonction Edge)");
  for (const [motif, libelle] of [[/supabase/i, "Supabase"], [/\bnew Date\b|Date\.now|performance\.now/, "horloge"], [/\bfetch\(|XMLHttpRequest|WebSocket/, "réseau"], [/\bDeno\.|\bprocess\.|\bwindow\.|\bdocument\.|localStorage|console\./, "environnement ou effet de bord"], [/Math\.random/, "hasard"]]) {
    verifier(!motif.test(code), `module pur : aucun accès ${libelle}`);
  }
  const facade = lire("src/Portail/emailClientModele.js");
  verifier(/export \* from "\.\.\/\.\.\/supabase\/functions\/_partage\/emailClientModele\.mjs";/.test(facade), "façade front src/Portail/emailClientModele.js");
  const deux1 = M.construireEmailClient(base()); const deux2 = M.construireEmailClient(base());
  verifier(deux1.html === deux2.html && deux1.texte === deux2.texte, "même entrée = même e-mail (aucune horloge)");
}

// ─── 8. Aperçu de chaque e-mail de l'inventaire ─────────────────────────────
console.log("8. Aperçus (exemples issus des tests, données fictives)");
const ATTENDUS = ["1-invitation", "2-nouvel-acces", "3-pieces-a-transmettre", "4-action-a-traiter", "5-rappel-echeance", "6-confirmation-demande"];
verifier(JSON.stringify(EXEMPLES_EMAILS_CLIENTS.map((e) => e.id)) === JSON.stringify(ATTENDUS), "un aperçu par e-mail client recensé");
for (const ex of EXEMPLES_EMAILS_CLIENTS) {
  let e = null;
  try { e = M.construireEmailClient(ex.params); } catch (err) { verifier(false, `${ex.id} : ${err.message}`); continue; }
  verifier(e.html.includes("Profero <span") && e.texte.startsWith("PROFERO INVEST"), `${ex.id} : se construit, en-tête Profero Invest`);
  verifier(/vous/i.test(e.texte) && !/\btu\b|\bt'|\bton\b|\bta\b/i.test(e.texte.replace(/\bta(?:che|ux)\b/gi, "")), `${ex.id} : vouvoiement, aucun tutoiement`);
  for (const interdit of ["bloquée", "non concerné", "balle", "honoraires", "vendeur", "agence", "prix négocié"]) {
    verifier(!e.texte.toLowerCase().includes(interdit), `${ex.id} : aucun terme interne « ${interdit} »`);
  }
}
{
  const dossier = "docs/projets/captures/portail-t14a";
  const lisez = existsSync(join(racine, dossier, "LISEZMOI.md")) ? lire(`${dossier}/LISEZMOI.md`) : "";
  verifier(lisez.includes("exemple issu des tests, données fictives"), "LISEZMOI des aperçus : mention « exemple issu des tests, données fictives »");
  for (const id of ATTENDUS) verifier(existsSync(join(racine, dossier, `${id}.html`)), `aperçu ${id}.html présent`);
}

// ─── 9. Contrôle statique : envois aux clients ──────────────────────────────
console.log(`9. Envois aux clients (mode ${BLOQUANT ? "BLOQUANT" : "inventaire : avertissements seulement"})`);
// Inventaire de la tâche 14a (fichier projet, « Inventaire des e-mails clients »), complété le 11/12.
// `contenu` : fichier qui fabrique le HTML ; `repere` : texte qui prouve que l'e-mail y est toujours ;
// migré = ce fichier importe le modèle (emailClientModele) ; interdit = il porte le repère
// EMAIL_CLIENT_INTERDIT (14b peut choisir d'interdire l'envoi vers un client plutôt que de le couvrir).
const INVENTAIRE = [
  { id: "invitation", libelle: "Invitation à l'espace client (et nouveau lien)", contenu: "supabase/functions/portail-inviter-client/invitation.mjs", repere: "construireCourriel", canal: "supabase/functions/portail-inviter-client/index.ts" },
  { id: "pieces", libelle: "Pièces à nous transmettre", contenu: "src/Invest/crm/FicheDocuments.jsx", repere: "pièces à nous transmettre", canal: "src/emailApi.js" },
  { id: "action-client", libelle: "« Action à traiter » d'une tâche « Client » (aujourd'hui interne, tutoiement)", contenu: "src/Invest/CRM.jsx", repere: "missionBuildNotificationEmail", canal: "supabase/functions/send-mission-email/index.ts" },
  { id: "relance-quotidienne", libelle: "Relance quotidienne d'une tâche échue « Client » (API Gmail)", contenu: "supabase/functions/send-mission-daily-reminders/index.ts", repere: "", canal: "supabase/functions/send-mission-daily-reminders/index.ts", horsDepot: "fonction déployée dont le code n'est pas dans le dépôt" },
  { id: "confirmation-prospect", libelle: "Confirmation « Je suis intéressé » au prospect (ajoutée le 10/12, après l'inventaire)", contenu: "src/Invest/opportunites/emailsDemande.mjs", repere: "construireConfirmation", canal: "api/_lib/opportuniteEmails.js" },
];
// Fichiers qui envoient un e-mail mais jamais à un client Invest (ou qui ne sont qu'un canal).
const NON_CLIENT = {
  "api/send-email.js": "canal Resend (ne fabrique aucun contenu)",
  "src/emailApi.js": "canal navigateur → /api/send-email",
  "api/_lib/envoiResend.js": "canal Resend des routes serveur",
  "api/_lib/autorisationEmail.js": "règles d'autorisation d'envoi",
  "api/_lib/autorisationServeur.js": "autorisation des appels serveur",
  "api/_lib/opportuniteEmails.js": "canal de la confirmation prospect (contenu dans emailsDemande.mjs, inventorié)",
  "api/cron-dispatcher.js": "aiguillage des tâches planifiées",
  "api/_cron/cron-invest-echeances.js": "récapitulatif des échéances aux collaborateurs Invest (inventaire : probablement aucun envoi à un client)",
  "api/_cron/cron-rappel-rapport.js": "Rénovation, interne",
  "api/_cron/cron-recap-commandes.js": "Rénovation, interne",
  "api/cron-encours-fournisseurs.js": "Rénovation, interne",
  "src/Invest/CRM.jsx": "contient l'e-mail « Action à traiter » (inventorié) et des e-mails internes",
  "src/Invest/crm/FicheDocuments.jsx": "pièces à transmettre (inventorié)",
  "src/Invest/urbanismeRelance.js": "relance d'urbanisme à un conseiller (interne)",
  "src/Invest/urbanismeStore.js": "pôle urbanisme (interne)",
  "src/todoUtils.js": "tâches internes",
  "src/Renovation/BilanSemaine.jsx": "Rénovation, direction",
  "src/Renovation/PageChantiers.jsx": "Rénovation, collaborateurs",
  "src/Renovation/PagePlanningCommandes.jsx": "Rénovation, fournisseurs",
  "src/Renovation/RapportMobile.jsx": "Rénovation, interne",
  "supabase/functions/notify-new-prospect/index.ts": "notification interne d'un nouveau prospect",
  "supabase/functions/portail-inviter-client/index.ts": "canal de l'invitation (inventoriée)",
  "supabase/functions/send-mission-email/index.ts": "canal Apps Script (contenu fabriqué par CRM.jsx, inventorié)",
};
const CANAUX = [/envoyerEmailApi\(/, /functions\.invoke\(\s*["'`]send-mission-email/, /api\.resend\.com/, /GOOGLE_APPS_SCRIPT_WEBAPP_URL/, /envoyerResend\(/, /\/api\/send-email/, /gmail\.googleapis\.com/];
const avertissements = [];
const erreursStatiques = [];
const signaler = (msg) => (BLOQUANT ? erreursStatiques : avertissements).push(msg);

for (const e of INVENTAIRE) {
  const chemin = join(racine, e.contenu);
  if (!existsSync(chemin)) {
    if (e.horsDepot) signaler(`${e.libelle} — ${e.horsDepot} (${e.contenu}) : à rapatrier puis migrer, ou à arrêter`);
    else erreursStatiques.push(`${e.libelle} — fichier introuvable (${e.contenu}) : inventaire à mettre à jour`);
    continue;
  }
  const src = readFileSync(chemin, "utf8");
  if (e.repere && !src.includes(e.repere)) { erreursStatiques.push(`${e.libelle} — repère « ${e.repere} » absent de ${e.contenu} : inventaire à mettre à jour`); continue; }
  if (/emailClientModele/.test(src)) console.log(`  migré       ${e.libelle} (${e.contenu})`);
  else if (/EMAIL_CLIENT_INTERDIT/.test(src)) console.log(`  interdit    ${e.libelle} (${e.contenu})`);
  else signaler(`${e.libelle} — ne passe pas encore par le modèle (${e.contenu}, envoi par ${e.canal})`);
}

function fichiers(dossier) {
  const res = [];
  const abs = join(racine, dossier);
  if (!existsSync(abs)) return res;
  for (const nom of readdirSync(abs)) {
    if (nom === "node_modules" || nom.startsWith(".")) continue;
    const p = join(abs, nom);
    if (statSync(p).isDirectory()) res.push(...fichiers(relative(racine, p)));
    else if (/\.(m?js|jsx|ts|tsx)$/.test(nom)) res.push(relative(racine, p));
  }
  return res;
}
const connus = new Set([...Object.keys(NON_CLIENT), ...INVENTAIRE.map((e) => e.contenu), ...INVENTAIRE.map((e) => e.canal)]);
const envoyeurs = ["src", "api", "supabase/functions"].flatMap(fichiers)
  .filter((f) => f !== "supabase/functions/_partage/emailClientModele.mjs")
  .filter((f) => CANAUX.some((re) => re.test(readFileSync(join(racine, f), "utf8"))));
for (const f of envoyeurs) {
  if (!connus.has(f)) signaler(`nouvel envoi d'e-mail non classé : ${f} — client Invest (à inventorier et migrer) ou interne (à ajouter à NON_CLIENT avec la raison) ?`);
}
for (const f of Object.keys(NON_CLIENT)) {
  if (!envoyeurs.includes(f) && existsSync(join(racine, f)) === false) avertissements.push(`fichier classé « non client » disparu : ${f} (liste à nettoyer)`);
}
verifier(envoyeurs.length > 0, `analyse des envois : ${envoyeurs.length} fichiers qui envoient des e-mails`);
for (const m of erreursStatiques) verifier(false, m);
if (avertissements.length) {
  console.log(`  À migrer (tâche 14b) — ${avertissements.length} avertissement(s), non bloquant(s) en mode inventaire :`);
  for (const a of avertissements) console.log(`   ⚠ ${a}`);
}

console.log(`\n${ok} contrôles réussis, ${echecs.length} échec(s).`);
if (echecs.length) process.exit(1);
