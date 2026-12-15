// Vérification de la page de connexion de l'espace client et du bouton « Se déconnecter »
// (lancement du portail, tâche 4e : U3, C3, C2).
//
//   node scripts/verif-portail-connexion.mjs
//
// Contrôle sans réseau, sans base et sans dépendance : module pur connexionVue.mjs
// et lecture du code des écrans. On vérifie :
//   - U3 : la page de connexion montre un moyen de joindre Profero Invest (adresse
//     générique qui existe déjà dans l'application, jamais inventée), sans aucun envoi
//     d'e-mail par l'application (pas de « mot de passe oublié » qui envoie un message)
//     et sans aucune donnée de dossier (la page ne connaît pas encore le client) ;
//   - C3 : chaque champ mot de passe (connexion, première connexion) a un bouton
//     « Afficher / Masquer » lisible par un lecteur d'écran, de 44 px au moins, qui ne
//     valide jamais le formulaire ;
//   - C2 : « Se déconnecter » n'est plus dans l'en-tête mais en bas de page, et jamais
//     en lecture seule (aperçu « Voir comme le client »).
// Exemples issus des tests, données fictives.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  EMAIL_CONTACT_PROFERO_INVEST, OBJET_AIDE_CONNEXION, AIDE_CONNEXION, lienEmailAide,
  libelleVoirMotDePasse, typeChampMotDePasse, CIBLE_TACTILE_MIN,
} from "../src/Portail/connexionVue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const PORTAIL = sansCommentaires(lire("src/Portail/PortailClient.jsx"));
const ECRAN = sansCommentaires(lire("src/Portail/PortailEcran.jsx"));
const APERCU = sansCommentaires(lire("src/Invest/crm/ApercuClient.jsx"));
const cas = [];
const test = (n, f) => cas.push([n, f]);

// ── U3 : contact Profero sur la page de connexion ────────────────────────────
test("1. adresse de contact : celle qui reçoit déjà les demandes Invest (aucune adresse inventée)", () => {
  const source = lire("src/Invest/opportunites/emailsDemande.mjs").match(/export const ADRESSE_COPIE_DEMANDES = "([^"]+)"/);
  assert.ok(source, "ADRESSE_COPIE_DEMANDES introuvable dans emailsDemande.mjs");
  assert.equal(EMAIL_CONTACT_PROFERO_INVEST, source[1]);
  assert.match(EMAIL_CONTACT_PROFERO_INVEST, /^[a-z.]+@groupe-profero\.com$/);
  assert.equal(AIDE_CONNEXION.email, EMAIL_CONTACT_PROFERO_INVEST);
});
test("2. lien « mailto: » : adresse et objet pré-remplis, caractères encodés ; rien ne part tout seul", () => {
  assert.equal(lienEmailAide(), `mailto:${EMAIL_CONTACT_PROFERO_INVEST}?subject=${encodeURIComponent(OBJET_AIDE_CONNEXION)}`);
  assert.equal(lienEmailAide("a@b.fr", "x & y ?"), "mailto:a@b.fr?subject=x%20%26%20y%20%3F");
  assert.equal(AIDE_CONNEXION.lien, lienEmailAide());
  assert.ok(!/[\s&]/.test(AIDE_CONNEXION.lien.split("?")[1].replace(/^subject=/, "")), "objet encodé");
});
test("3. textes d'aide : vouvoiement, conseiller cité, aucun jargon, aucune promesse d'envoi automatique", () => {
  const t = `${AIDE_CONNEXION.titre} ${AIDE_CONNEXION.texte}`;
  assert.match(t, /vous/i);
  assert.match(t, /conseiller/);
  assert.match(t, /Profero Invest/);
  for (const interdit of [/\btu\b/i, /token|otp|supabase|auth|session|compte portail/i, /automatiquement|recevrez un e-mail|réinitialis/i])
    assert.ok(!interdit.test(t), `texte d'aide : ${interdit}`);
});
test("4. page de connexion : bloc d'aide affiché, aucun envoi d'e-mail par l'application, aucune donnée de dossier", () => {
  const connexion = PORTAIL.match(/function Connexion\(\{ onConnecte \}\) \{[\s\S]*?\n\}/)[0];
  assert.ok(connexion.includes("<AideConnexion />"), "aide présente dans la page de connexion");
  assert.ok(/function AideConnexion\(\)[\s\S]*?href=\{AIDE_CONNEXION\.lien\}/.test(PORTAIL), "adresse cliquable");
  assert.ok(!/resetPasswordForEmail|signInWithOtp|functions\.invoke\([^)]*(mot|mdp|reset|oubli)/i.test(PORTAIL), "aucun envoi d'e-mail de « mot de passe oublié »");
  assert.ok(!/\.from\(|\.rpc\(|functions\.invoke/.test(connexion), "aucune lecture en base avant la connexion : aucune donnée de dossier");
  assert.ok(!/\.from\(|\.rpc\(|functions\./.test(PORTAIL.match(/function AideConnexion\(\)[\s\S]*?\n\}/)[0]), "l'aide n'appelle rien");
});

// ── C3 : afficher / masquer le mot de passe ──────────────────────────────────
test("5. libellés du bouton : texte visible contenu dans le nom lu par un lecteur d'écran", () => {
  assert.deepEqual(libelleVoirMotDePasse(false), { texte: "Afficher", aria: "Afficher le mot de passe" });
  assert.deepEqual(libelleVoirMotDePasse(true), { texte: "Masquer", aria: "Masquer le mot de passe" });
  for (const v of [false, true]) for (const champ of ["le nouveau mot de passe", "la confirmation du mot de passe"]) {
    const l = libelleVoirMotDePasse(v, champ);
    assert.ok(l.aria.startsWith(l.texte) && l.aria.endsWith(champ));
  }
  assert.equal(typeChampMotDePasse(false), "password");
  assert.equal(typeChampMotDePasse(true), "text");
  assert.equal(typeChampMotDePasse(undefined), "password", "par défaut, masqué");
});
test("6. les trois champs mot de passe (connexion, nouveau, confirmation) ont le bouton ; plus aucun champ mot de passe nu", () => {
  for (const id of ["pc-mdp", "pc-nmdp", "pc-cmdp"]) assert.ok(new RegExp(`<ChampMotDePasse id="${id}"`).test(PORTAIL), `bouton sur ${id}`);
  assert.ok(!/type="password"/.test(PORTAIL), "aucun <input type=\"password\"> sans bouton");
  const champ = PORTAIL.match(/function ChampMotDePasse\([\s\S]*?\n\}/)[0];
  assert.ok(/<button type="button"/.test(champ), "le bouton ne valide jamais le formulaire");
  assert.ok(/aria-label=\{l\.aria\}/.test(champ) && /aria-controls=\{id\}/.test(champ), "accessible : nom lu et champ contrôlé");
  assert.ok(/type=\{typeChampMotDePasse\(visible\)\}/.test(champ) && /useState\(false\)/.test(champ), "masqué au départ");
});
test("7. cible tactile ≥ 44 px ; le bouton natif d'Edge ne fait pas doublon", () => {
  assert.equal(CIBLE_TACTILE_MIN, 44);
  const r = ECRAN.match(/\.pc-mdp-voir\{([^\n]*)/)[1];
  assert.ok(Number(r.match(/min-height:(\d+)px/)[1]) >= CIBLE_TACTILE_MIN);
  assert.ok(Number(r.match(/min-width:(\d+)px/)[1]) >= CIBLE_TACTILE_MIN);
  assert.ok(/\.pc-mdp \.pc-input::-ms-reveal/.test(ECRAN));
  assert.ok(/\.pc-mdp-voir:focus-visible\{outline/.test(ECRAN), "focus clavier visible");
});

// ── C2 : « Se déconnecter » en bas de page ───────────────────────────────────
test("8. « Se déconnecter » : plus dans l'en-tête, en bas de page, jamais en lecture seule", () => {
  const cadre = ECRAN.match(/export function CadrePortail\([\s\S]*?\n\}/)[0];
  const entete = cadre.match(/<header[\s\S]*?<\/header>/)[0];
  assert.ok(!/déconnect/i.test(entete), "rien de déconnexion dans l'en-tête");
  const pied = cadre.slice(cadre.indexOf("</header>"));
  assert.ok(/\{onDeconnexion && !lectureSeule && \(\s*<footer className="pc-pied">[\s\S]*Se déconnecter[\s\S]*<\/footer>/.test(pied), "bouton dans le bas de page, seulement hors lecture seule");
  assert.equal((ECRAN.match(/Se déconnecter</g) || []).length, 1, "un seul bouton « Se déconnecter »");
  assert.ok(Number(ECRAN.match(/\.pc-btn\{[^\n]*?min-height:(\d+)px/)[1]) >= 44, "cible tactile du bouton");
});
test("9. aperçu « Voir comme le client » : jamais de déconnexion du client", () => {
  assert.ok(!/CadrePortail|EcranPortail|deconnexion/i.test(APERCU), "l'aperçu n'utilise ni le cadre ni l'action de déconnexion");
  assert.ok(/onDeconnexion=\{lectureSeule \? undefined : actions\.deconnexion\}/.test(ECRAN));
});

let ok = 0;
for (const [n, f] of cas) {
  try { f(); ok++; console.log(`  ✓ ${n}`); }
  catch (e) { console.error(`  ✗ ${n}\n    ${e.message}`); process.exitCode = 1; }
}
console.log(`\n${ok}/${cas.length} contrôles conformes`);
