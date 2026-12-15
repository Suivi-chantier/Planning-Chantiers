// Vérification de la première connexion guidée de l'espace client (lancement du portail, tâche 4f, U2).
//
//   node scripts/verif-portail-accueil.mjs
//
// Contrôle sans réseau, sans base et sans dépendance : module pur accueilVue.mjs et lecture du code
// des écrans. On vérifie :
//   - quand l'accueil s'ouvre tout seul (une fois par téléphone et par compte ; jamais dans l'aperçu ;
//     stockage indisponible : seulement juste après la création du mot de passe, jamais en boucle) ;
//   - la clé de mémoire (versionnée, propre au compte, jamais un identifiant de dossier) ;
//   - le contenu des écrans selon les données (conseiller : mêmes règles que la carte, jamais un
//     bouton mort ; 3 points avec « Réponse sous 72 h ouvrées » ; écran d'accueil du téléphone
//     selon iPhone / Android / ordinateur, retiré en plein écran) ;
//   - aucun mot interdit, vouvoiement ;
//   - rien en base, aucun e-mail : seul le stockage du téléphone est lu / écrit, et seulement par
//     l'écran du client ; l'aperçu « Voir comme le client » n'écrit rien et n'ouvre l'accueil qu'à la demande ;
//   - accessibilité de la fenêtre (modale nommée, focus piégé, Échap ferme, focus rendu).
// Exemples issus des tests, données fictives.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  VERSION_ACCUEIL, VALEUR_VU, cleAccueil, etatMemoire, doitAfficherAccueil, appareilDuNavigateur, estPleinEcran,
  ecransAccueil, troisPoints, TEXTES_ACCUEIL, GESTES_ECRAN_ACCUEIL,
} from "../src/Portail/accueilVue.mjs";
import { carteConseiller } from "../src/Portail/conseillerVue.mjs";
import { ENGAGEMENT } from "../src/Portail/messagesVue.mjs";
import { NOM_COURT_ESPACE_CLIENT } from "../src/Portail/raccourciEspaceClient.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const sansCommentaires = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const MODULE = sansCommentaires(lire("src/Portail/accueilVue.mjs"));
const PORTAIL = sansCommentaires(lire("src/Portail/PortailClient.jsx"));
const ECRAN = sansCommentaires(lire("src/Portail/PortailEcran.jsx"));
const ACCUEIL = sansCommentaires(lire("src/Portail/AccueilEcran.jsx"));
const APERCU = sansCommentaires(lire("src/Invest/crm/ApercuClient.jsx"));
const cas = [];
const test = (n, f) => cas.push([n, f]);

// Exemple issu des tests, données fictives.
const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
};
const CONSEILLER = (l) => ({ etat: "pret", lignes: [{ nom_complet: "Conseiller Exemple", photo: null, telephone: "0600000000", whatsapp: "33600000000", lien_rdv: "https://calendar.app.google/exemple", ...l }] });

// ── Quand l'accueil s'ouvre ─────────────────────────────────────────────────
test("1. s'ouvre une fois par téléphone : mémoire vide → oui ; « vu » → non, même juste après le mot de passe", () => {
  assert.equal(doitAfficherAccueil({ memoire: "absent" }), true);
  assert.equal(doitAfficherAccueil({ memoire: "absent", premiereConnexion: true }), true);
  assert.equal(doitAfficherAccueil({ memoire: "vu" }), false);
  assert.equal(doitAfficherAccueil({ memoire: "vu", premiereConnexion: true }), false);
});
test("2. aperçu « Voir comme le client » (lecture seule) : jamais tout seul, quelle que soit la mémoire", () => {
  for (const memoire of ["absent", "vu", "indisponible", undefined])
    for (const premiereConnexion of [true, false])
      assert.equal(doitAfficherAccueil({ lectureSeule: true, memoire, premiereConnexion }), false);
});
test("3. téléphone qui ne peut rien mémoriser : seulement juste après la création du mot de passe, jamais à chaque visite", () => {
  assert.equal(doitAfficherAccueil({ memoire: "indisponible", premiereConnexion: true }), true);
  assert.equal(doitAfficherAccueil({ memoire: "indisponible", premiereConnexion: false }), false);
  assert.equal(doitAfficherAccueil({ memoire: "indisponible" }), false);
  assert.equal(doitAfficherAccueil(), false, "rien de connu : ne s'ouvre pas (le lien « Revoir » reste)");
});
test("4. lecture de la mémoire : « vu » seulement pour la valeur écrite ; échec ou clé impossible = indisponible", () => {
  assert.equal(etatMemoire({ ok: true, valeur: VALEUR_VU }), "vu");
  assert.equal(etatMemoire({ ok: true, valeur: null }), "absent");
  assert.equal(etatMemoire({ ok: true, valeur: "autre" }), "absent");
  assert.equal(etatMemoire({ ok: false }), "indisponible");
  assert.equal(etatMemoire(undefined), "indisponible");
});
test("5. clé de mémoire : versionnée, propre au compte ; compte inconnu ou douteux → aucune clé", () => {
  assert.equal(VERSION_ACCUEIL, 1);
  const id = "00000000-0000-4000-8000-0000000000aa";
  assert.equal(cleAccueil(id), `profero-invest.accueil.v1.${id}`);
  assert.equal(cleAccueil(id, 2), `profero-invest.accueil.v2.${id}`, "une nouvelle version se revoit une fois");
  assert.notEqual(cleAccueil("compte-a"), cleAccueil("compte-b"), "deux comptes sur un même téléphone : deux mémoires");
  for (const x of [null, undefined, "", "  ", 42, "a b", "x".repeat(65), "../x"]) assert.equal(cleAccueil(x), null, `clé refusée : ${x}`);
});

// ── Téléphone ───────────────────────────────────────────────────────────────
test("6. appareil : iPhone (Safari ou autre navigateur), iPad annoncé « Macintosh » mais tactile, Android, ordinateur", () => {
  assert.deepEqual(appareilDuNavigateur({ agent: UA.iphone, pointsTactiles: 5 }), { appareil: "iphone", safari: true });
  assert.deepEqual(appareilDuNavigateur({ agent: UA.iphoneChrome, pointsTactiles: 5 }), { appareil: "iphone", safari: false });
  assert.deepEqual(appareilDuNavigateur({ agent: UA.ipad, pointsTactiles: 5 }), { appareil: "iphone", safari: true });
  assert.equal(appareilDuNavigateur({ agent: UA.mac, pointsTactiles: 0 }).appareil, "autre", "un Mac n'est pas un iPad");
  assert.equal(appareilDuNavigateur({ agent: UA.android }).appareil, "android");
  assert.equal(appareilDuNavigateur({ agent: UA.samsung }).appareil, "android");
  assert.equal(appareilDuNavigateur({ agent: UA.windows }).appareil, "autre");
  assert.equal(appareilDuNavigateur({}).appareil, "autre");
  assert.equal(appareilDuNavigateur({ agent: null }).appareil, "autre");
});
test("7. plein écran (ouvert depuis l'icône) : reconnu par l'un ou l'autre signal, rien par défaut", () => {
  assert.equal(estPleinEcran({ modeAutonome: true }), true);
  assert.equal(estPleinEcran({ standaloneIos: true }), true);
  assert.equal(estPleinEcran({}), false);
  assert.equal(estPleinEcran(), false);
  assert.equal(estPleinEcran({ modeAutonome: "true" }), false, "seulement un vrai oui");
});

// ── Contenu ─────────────────────────────────────────────────────────────────
test("8. trois écrans au plus, dans l'ordre : conseiller, 3 points, écran d'accueil ; deux en plein écran", () => {
  const e = ecransAccueil({ client: { prenom: "ALICE" }, conseiller: CONSEILLER(), appareil: { appareil: "iphone", safari: true } });
  assert.deepEqual(e.map((x) => x.cle), ["conseiller", "points", "ecran"]);
  assert.equal(e[0].titre, "Bienvenue Alice", "prénom mis en forme comme le haut de page");
  assert.deepEqual(ecransAccueil({ conseiller: CONSEILLER(), appareil: { appareil: "iphone" }, pleinEcran: true }).map((x) => x.cle), ["conseiller", "points"]);
  assert.equal(ecransAccueil({ conseiller: CONSEILLER() })[0].titre, "Bienvenue", "sans prénom : jamais « Bienvenue undefined »");
});
test("9. écran du conseiller = la carte « Votre conseiller » (même calcul) : jamais un bouton mort", () => {
  for (const l of [{}, { lien_rdv: null }, { telephone: null, whatsapp: null, lien_rdv: null }, { lien_rdv: "https://exemple.invalid/rdv" }, { telephone: "abc" }]) {
    const s = CONSEILLER(l);
    assert.deepEqual(ecransAccueil({ conseiller: s })[0].carte, carteConseiller(s), `même calcul que la carte : ${JSON.stringify(l)}`);
  }
  const sansLien = ecransAccueil({ conseiller: CONSEILLER({ telephone: null, whatsapp: null, lien_rdv: "https://exemple.invalid/x" }) })[0].carte;
  assert.equal(sansLien.rdv, null, "lien de rendez-vous qui n'est pas Google Agenda : aucun bouton");
  assert.equal(sansLien.telephone, null);
  assert.ok(sansLien.messages.length > 0, "un message clair dit ce qui manque");
  const ACC = ACCUEIL.match(/function EcranConseiller\([\s\S]*?\n\}/)[0];
  assert.ok(/\{c\.rdv && <a /.test(ACC) && /\{c\.telephone && <a /.test(ACC) && /\{c\.whatsapp && <a /.test(ACC), "chaque bouton n'existe que si son lien est valable");
  assert.ok(/<Portrait photo=\{c\.photo\}/.test(ACC), "photo ou initiales : même composant que la carte");
});
test("10. conseiller non attribué, en chargement ou illisible : texte de la carte, une erreur reste une erreur", () => {
  const aucun = ecransAccueil({ conseiller: { etat: "vide", lignes: [] } })[0];
  assert.equal(aucun.carte.etat, "aucun");
  assert.equal(aucun.pied, null, "pas de renvoi vers des coordonnées absentes");
  const err = ecransAccueil({ conseiller: { etat: "erreur", lignes: [] } })[0];
  assert.equal(err.carte.etat, "erreur");
  assert.match(err.carte.texte, /Impossible/);
  assert.equal(ecransAccueil({ conseiller: undefined })[0].carte.etat, "chargement");
  const ACC = ACCUEIL.match(/function EcranConseiller\([\s\S]*?\n\}/)[0];
  assert.ok(/c\.etat === "erreur" && <div role="alert"/.test(ACC), "erreur annoncée comme une erreur");
});
test("11. les 3 choses à savoir : avancement, ce qu'on attend du client, messages avec « Réponse sous 72 h ouvrées »", () => {
  const p = troisPoints({ etat: "ok", lignes: [] });
  assert.deepEqual(p.map((x) => x.cle), ["projet", "attendu", "messages"]);
  assert.equal(p[2].engagement, ENGAGEMENT);
  assert.equal(ENGAGEMENT, "Réponse sous 72 h ouvrées");
  assert.equal(troisPoints(undefined)[2].engagement, ENGAGEMENT, "messagerie en chargement : l'engagement reste affiché");
  assert.equal(troisPoints({ etat: "erreur" })[2].engagement, ENGAGEMENT, "erreur passagère de lecture : la messagerie existe, l'engagement reste");
  const absente = troisPoints({ etat: "indisponible", lignes: [] })[2];
  assert.equal(absente.engagement, undefined, "messagerie pas encore en service : aucune promesse de délai");
  assert.match(absente.texte, /bientôt/);
});
test("12. écran d'accueil du téléphone : gestes selon l'appareil ; ordinateur = les deux ; nom de l'icône = celui du raccourci", () => {
  const ecr = (appareil) => ecransAccueil({ conseiller: CONSEILLER(), appareil }).find((x) => x.cle === "ecran");
  assert.deepEqual(ecr({ appareil: "iphone", safari: true }).gestes, [GESTES_ECRAN_ACCUEIL.iphone]);
  assert.equal(ecr({ appareil: "iphone", safari: true }).note, null);
  assert.equal(ecr({ appareil: "iphone", safari: false }).note, TEXTES_ACCUEIL.iosAutre, "autre navigateur sur iPhone : passer par Safari");
  assert.deepEqual(ecr({ appareil: "android" }).gestes, [GESTES_ECRAN_ACCUEIL.android]);
  assert.deepEqual(ecr({ appareil: "autre" }).gestes, [GESTES_ECRAN_ACCUEIL.iphone, GESTES_ECRAN_ACCUEIL.android]);
  assert.equal(ecr({ appareil: "autre" }).intro, TEXTES_ACCUEIL.ecranOrdinateur);
  assert.match(GESTES_ECRAN_ACCUEIL.iphone.etapes.join(" "), /Partager[\s\S]*Sur l'écran d'accueil[\s\S]*Ajouter/);
  assert.match(GESTES_ECRAN_ACCUEIL.android.etapes.join(" "), /menu[\s\S]*Installer[\s\S]*Ajouter à l'écran d'accueil/);
  assert.ok(ecr({ appareil: "iphone" }).pied.includes(`«\u00a0${NOM_COURT_ESPACE_CLIENT}\u00a0»`), "guillemets insécables");
  assert.ok(![...Object.values(GESTES_ECRAN_ACCUEIL).flatMap((g) => g.etapes), TEXTES_ACCUEIL.conseillerPied, TEXTES_ACCUEIL.ecranPied].some((t) => /« | »/.test(t)), "jamais « ou » seul en bout de ligne");
  for (const g of Object.values(GESTES_ECRAN_ACCUEIL)) assert.ok(g.etapes.length <= 3, "instructions courtes");
});
test("13. textes : vouvoiement, aucun mot interdit ni jargon, sur tous les cas", () => {
  const textes = [];
  const ramasser = (v) => { if (typeof v === "string") textes.push(v); else if (v && typeof v === "object") Object.values(v).forEach(ramasser); };
  for (const appareil of [{ appareil: "iphone", safari: false }, { appareil: "android" }, { appareil: "autre" }])
    for (const conseiller of [CONSEILLER(), { etat: "vide", lignes: [] }, { etat: "erreur", lignes: [] }])
      for (const messages of [undefined, { etat: "indisponible" }]) ramasser(ecransAccueil({ client: { prenom: "Alice" }, conseiller, messages, appareil }));
  ramasser(Object.fromEntries(Object.entries(TEXTES_ACCUEIL).filter(([, v]) => typeof v === "string")));
  textes.push(TEXTES_ACCUEIL.page(1, 3), TEXTES_ACCUEIL.pageLue(1, 3));
  const tout = textes.filter((t) => !/^(https?:|tel:|data:)/.test(t)).join(" \n ");
  assert.deepEqual(motsInterditsTrouves(tout), []);
  assert.ok(!/localStorage|stockage|navigateur|cookie|token|session|standalone|PWA|user.?agent/i.test(tout), "aucun jargon technique");
  assert.match(tout, /\bvous\b|\bvotre\b/i);
  assert.equal(TEXTES_ACCUEIL.passer, "Passer");
  assert.equal(TEXTES_ACCUEIL.commencer, "Commencer");
});

// ── Rien en base, aucun e-mail ; seul le téléphone mémorise ─────────────────
test("14. module pur : aucun accès réseau, stockage, horloge ni navigateur", () => {
  assert.ok(!/supabase|fetch\(|localStorage|sessionStorage|window\.|document\.|navigator\.|Date\.now|new Date|Math\.random/.test(MODULE));
  assert.deepEqual([...MODULE.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).sort(), ["./conseillerVue.mjs", "./messagesVue.mjs", "./portailVue.mjs", "./raccourciEspaceClient.mjs"]);
});
test("15. écran du client : seul le stockage local du téléphone est lu / écrit, sous protection, pour l'accueil ; aucune écriture en base, aucun e-mail", () => {
  assert.equal((PORTAIL.match(/localStorage/g) || []).length, 2, "une lecture, une écriture");
  assert.ok(/try \{ return \{ ok: true, valeur: window\.localStorage\.getItem\(cle\) \}; \} catch \{ return \{ ok: false \}; \}/.test(PORTAIL), "lecture protégée : stockage bloqué = indisponible, jamais une panne");
  assert.ok(/try \{ window\.localStorage\.setItem\(cle, VALEUR_VU\); \} catch/.test(PORTAIL), "écriture protégée");
  assert.ok(!/sessionStorage|document\.cookie/.test(PORTAIL));
  assert.ok(PORTAIL.indexOf("function lireMemoireAccueil") > 0 && PORTAIL.indexOf("function lireMemoireAccueil") < PORTAIL.indexOf("function Espace("));
  const bloc = PORTAIL.slice(PORTAIL.indexOf("function lireMemoireAccueil"), PORTAIL.indexOf("function Espace("));
  assert.ok(!/\.from\(|\.rpc\(|functions\.|fetch\(/.test(bloc), "aucune lecture ni écriture en base pour l'accueil");
  const decision = PORTAIL.slice(PORTAIL.indexOf("const [accueil, setAccueil]"), PORTAIL.indexOf("const revoirAccueil"));
  assert.ok(!/\.from\(|\.rpc\(|functions\.|fetch\(/.test(decision));
  assert.ok(/doitAfficherAccueil\(\{ lectureSeule: false, memoire, premiereConnexion \}\)/.test(decision));
  assert.ok(/if \(!espaceCharge \|\| accueilDecide\.current\) return;/.test(decision), "décidé une seule fois, une fois l'espace chargé");
  assert.ok(decision.indexOf("ecrireMemoireAccueil(cle)") < decision.indexOf("setAccueil({ ouvert: true"), "« vu » écrit dès l'ouverture : jamais de boucle");
  assert.ok(/setIdCompte\(session\.user\?\.id \?\? null\)/.test(PORTAIL), "clé : le compte de connexion");
  assert.ok(/onTermine=\{\(session\) => \{ setPremiereConnexion\(true\); decider\(session\); \}\}/.test(PORTAIL), "première connexion = mot de passe tout juste créé");
  const revoir = PORTAIL.match(/const revoirAccueil = useCallback\([^\n]*/)[0];
  assert.ok(!/ecrireMemoire|localStorage/.test(revoir), "« Revoir la présentation » n'écrit rien");
});
test("16. affichage de l'accueil : aucun accès à la base ni au stockage", () => {
  assert.ok(!/supabase|localStorage|sessionStorage|\.rpc\(|\.from\(|fetch\(/.test(ACCUEIL));
  assert.deepEqual([...ACCUEIL.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).sort(), ["./CarteConseillerEcran", "./accueilVue", "./conseillerVue", "./portailCharte", "react"]);
});
test("17. aperçu « Voir comme le client » : jamais ouvert tout seul, bouton d'aperçu seulement, aucune écriture sur l'appareil du collaborateur", () => {
  assert.ok(!/localStorage|sessionStorage|cleAccueil|doitAfficherAccueil|VALEUR_VU/.test(APERCU), "aucune mémoire lue ni écrite");
  assert.ok(/const \[accueil, setAccueil\] = useState\(null\);/.test(APERCU), "fermé par défaut");
  assert.ok(/\{vue\.etat === "pret" && <button className="inv-btn inv-btn-sm" onClick=\{voirAccueil\}>\{TEXTES_ACCUEIL\.apercu\}<\/button>\}/.test(APERCU), "ouvert seulement par le bouton d'aperçu");
  assert.ok(/\{accueil && <AccueilEcran espace=\{vue\.espace\} appareil=\{accueil\} onFermer=\{\(\) => setAccueil\(null\)\} \/>\}/.test(APERCU));
  assert.ok(/<EspaceClientEcran [^>]*lectureSeule=\{true\} actions=\{\{\}\} \/>/.test(APERCU), "l'écran du client reste en lecture seule");
});
test("18. écran du client : accueil jamais en lecture seule ; « Revoir la présentation » en bas de page, client connecté seulement", () => {
  assert.ok(/const avecAccueil = !lectureSeule && accueil\?\.ouvert === true && espace !== null;/.test(ECRAN));
  assert.ok(/onRevoirAccueil=\{lectureSeule \? undefined : actions\.revoirAccueil\}/.test(ECRAN));
  const cadre = ECRAN.match(/export function CadrePortail\([\s\S]*?\n\}/)[0];
  const pied = cadre.slice(cadre.indexOf("<footer"));
  assert.ok(/\{onRevoirAccueil && <button type="button" className="pc-pied-revoir" onClick=\{onRevoirAccueil\}>\{TEXTES_ACCUEIL\.revoir\}<\/button>\}/.test(pied), "lien discret, seulement si l'action existe");
  assert.ok(!/revoir/i.test(cadre.match(/<header[\s\S]*?<\/header>/)[0]), "rien dans l'en-tête");
});

// ── Accessibilité ───────────────────────────────────────────────────────────
test("19. fenêtre accessible : modale nommée par son titre, focus sur le titre, piégé (Tab / Maj+Tab), Échap ferme, focus rendu", () => {
  assert.ok(/role="dialog" aria-modal="true" aria-labelledby=\{idTitre\}/.test(ACCUEIL));
  assert.ok(/<h2 id=\{idTitre\} ref=\{titre\} tabIndex=\{-1\}/.test(ACCUEIL), "titre focalisable");
  assert.ok(/useEffect\(\(\) => \{ titre\.current\?\.focus\(\); \}, \[page\]\);/.test(ACCUEIL), "focus au titre à chaque page");
  assert.ok(/if \(ev\.key === "Escape"\) \{ ev\.preventDefault\(\); onFermer\?\.\(\); return; \}/.test(ACCUEIL), "Échap ferme");
  assert.ok(/ev\.key !== "Tab"/.test(ACCUEIL) && /dernier\.focus\(\)/.test(ACCUEIL) && /premier\.focus\(\)/.test(ACCUEIL), "focus piégé");
  assert.ok(/avant\.focus\(\)/.test(ACCUEIL), "focus rendu à la fermeture");
  assert.ok(/document\.body\.style\.overflow = "hidden"/.test(ACCUEIL) && /document\.body\.style\.overflow = defilement/.test(ACCUEIL), "page dessous immobile, rendue à la fermeture");
  assert.ok(/T\.pageLue\(page \+ 1, ecrans\.length\)/.test(ACCUEIL), "« Page 1 sur 3 » lu par le lecteur d'écran");
  assert.ok(/\{!derniere && <button type="button" className="pc-acc-passer" onClick=\{onFermer\}>\{T\.passer\}<\/button>\}/.test(ACCUEIL), "« Passer » sur chaque écran avant le dernier");
  assert.ok(/\? <button type="button" className="pc-btn pc-btn-or" onClick=\{onFermer\}>\{T\.commencer\}<\/button>/.test(ACCUEIL), "« Commencer » ferme sur le dernier");
});
test("20. téléphone d'abord : cibles de 44 px, texte de 13 px au moins, couleurs de la charte (aucun code recopié)", () => {
  const css = ACCUEIL.match(/export const CSS_ACCUEIL = `([\s\S]*?)`;/)[1];
  for (const sel of [".pc-acc-passer", ".pc-pied-revoir"]) assert.ok(Number(css.match(new RegExp(`\\${sel}\\{[^}]*min-height:(\\d+)px`))[1]) >= 44, sel);
  assert.ok(Number(css.match(/\.pc-acc-bas \.pc-btn\{[^}]*min-height:(\d+)px/)[1]) >= 44);
  for (const m of css.matchAll(/font-size:(\d+)px/g)) assert.ok(Number(m[1]) >= 13, `texte de ${m[1]} px`);
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(ACCUEIL), "couleurs importées de portailCharte");
  assert.ok(/max-height:calc\(100dvh - 24px\)/.test(css) && /\.pc-acc-corps\{[^}]*overflow-y:auto/.test(css), "tient dans l'écran du téléphone, défile si besoin");
  assert.ok(/\$\{CSS_ACCUEIL\}/.test(ECRAN), "styles ajoutés à ceux de l'espace (client et aperçu)");
});

let ok = 0;
for (const [n, f] of cas) {
  try { f(); ok++; console.log(`  ✓ ${n}`); }
  catch (e) { console.error(`  ✗ ${n}\n    ${e.message}`); process.exitCode = 1; }
}
console.log(`\n${ok}/${cas.length} contrôles conformes`);
