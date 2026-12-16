#!/usr/bin/env node
// Projet « Profero Invest pensé pour le téléphone » — lot 3 (tâches 9a, 9b, 6a, 5c) :
// liste des biens en cartes, fiche d'un bien et Visite terrain sur une colonne,
// photo en un geste, « Bien repéré » dans le bouton « + ».
//
//   node scripts/verif-mobile-invest-biens.mjs
//
// Deux familles de contrôles, sans réseau ni base :
//   • comportement de l'enregistrement commun d'un bien (bienEnregistrement.js)
//     sur des DONNÉES FICTIVES écrites ici (aucune donnée réelle), avec une
//     fausse base qui note ce qu'on lui demande d'écrire ;
//   • lecture des fichiers source : tout est réservé au téléphone, un seul chemin
//     d'écriture (statut depuis une carte, « Bien repéré », formulaire), la photo
//     passe par l'envoi existant de la Visite terrain, « Supprimer » reste
//     confirmé, une liste illisible ne ressemble pas à une liste vide.
// Node pur, aucune dépendance.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { changerStatutBien, enregistrerBien, formulaireDepuisBien } from "../src/Invest/bienEnregistrement.js";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const erreurs = [];
let n = 0;
const exiger = (cond, message) => { n += 1; if (!cond) erreurs.push(message); };
const compter = (src, motif) => src.split(motif).length - 1;

// ─── 1. L'enregistrement commun, sur données fictives ───────────────────────
// Fausse base : note chaque écriture, répond ce qu'on lui a préparé.
function fausseBase({ visiteData = {}, erreurLecture = null, erreursEcriture = [] } = {}) {
  const ecritures = [];
  const lectures = [];
  const reponses = [...erreursEcriture];
  const from = (table) => ({
    select: (colonnes) => ({ eq: (col, val) => ({ single: async () => {
      lectures.push({ table, colonnes, col, val });
      return erreurLecture ? { data: null, error: { message: erreurLecture } } : { data: { visite_data: visiteData }, error: null };
    } }) }),
    insert: async (ligne) => { ecritures.push({ table, geste: "insert", ligne }); return { error: reponses.shift() || null }; },
    update: (ligne) => ({ eq: async (col, val) => { ecritures.push({ table, geste: "update", ligne, col, val }); return { error: reponses.shift() || null }; } }),
  });
  return { supabase: { from }, ecritures, lectures };
}
const geocodage = (coords = { lat: 47.47, lng: -0.55 }) => ({
  adresseDuBien: (b) => [b.adresse, b.code_postal, b.ville].filter(Boolean).join(", ").trim(),
  coordonneesDepuisAdresse: async () => coords,
  resoudreCoordonnees: (geo, bien, adresse, avant) => (geo && Number.isFinite(geo.lat)
    ? { lat: geo.lat, lng: geo.lng }
    : adresse === avant && bien?.latitude ? { lat: bien.latitude, lng: bien.longitude } : { lat: null, lng: null }),
});
const CHIFFRES_INTERDITS = ["cout_total", "rendement_brut", "cashflow_estime", "prix_travaux", "montant_offre"];

// Bien FICTIF (aucune donnée réelle).
const BIEN_FICTIF = {
  id: "bien-fictif-1", adresse: "1 rue Fictive", ville: "Villefictive", code_postal: "00000", latitude: 1.5, longitude: 2.5,
  commentaire: "note fictive", interlocuteur: "Agent Fictif", telephone_interlocuteur: "0000000000", agence: "Agence Fictive",
  lien_annonce: "", lien_drive: "", lien_rentabilite: "", statut: "À qualifier", prix_vente: 123000,
  date_relance: "2026-12-20", statut_relance: "Rappeler", date_visite: "2026-12-10",
  reference_interne: "FIC-001", conseiller_profero: "Conseiller Fictif", source_bien: "Agence",
  cout_total: 200000, rendement_brut: 7.5, cashflow_estime: 150, prix_travaux: 50000, montant_offre: 110000,
};

{
  // « Bien repéré » : mêmes valeurs de départ que « Nouveau bien », une création.
  const vide = formulaireDepuisBien(null);
  exiger(vide.statut === "À qualifier" && vide.adresse === "" && vide.conseiller_profero === "", "essai : un nouveau bien part vide, au statut « À qualifier »");
  const b = fausseBase();
  const r = await enregistrerBien({ supabase: b.supabase, geocodage: geocodage() }, { bien: null, form: { ...vide, adresse: " 2 rue Fictive ", ville: "Villefictive", prix_vente: "", commentaire: "vu en passant" } });
  const e = b.ecritures[0];
  exiger(r.erreur === null && b.ecritures.length === 1 && e.geste === "insert" && e.table === "invest_biens" && b.lectures.length === 0,
    "essai : « Bien repéré » = une seule création dans la table des biens, aucune autre écriture");
  exiger(e?.ligne.adresse === "2 rue Fictive" && e?.ligne.statut === "À qualifier" && e?.ligne.prix_vente === 0 && e?.ligne.commentaire === "vu en passant" && e?.ligne.latitude === 47.47,
    "essai : le bien créé porte l'adresse nettoyée, le statut « À qualifier », la note et les coordonnées");
  exiger(CHIFFRES_INTERDITS.every((c) => !(c in (e?.ligne || {}))), "essai : la création n'écrit aucun chiffre du Simulateur ni de l'offre");
  exiger(r.payload === e?.ligne, "essai : l'appelant reçoit ce qui a été écrit (pour la confirmation)");
}
{
  // Statut changé depuis une carte : une modification, qui n'écrit QUE le
  // statut. Rien d'autre de la fiche n'est renvoyé (la carte peut être
  // ancienne : elle n'écrase pas le travail d'un collègue), pas de géocodage.
  const b = fausseBase();
  const r = await changerStatutBien({ supabase: b.supabase }, { bien: BIEN_FICTIF, statut: "Intéressant" });
  const e = b.ecritures[0];
  exiger(r.erreur === null && b.ecritures.length === 1 && e.geste === "update" && e.col === "id" && e.val === "bien-fictif-1",
    "essai : statut changé = une seule modification, sur ce bien-là");
  exiger(e?.ligne.statut === "Intéressant", "essai : le nouveau statut est écrit");
  exiger(Object.keys(e?.ligne || {}).join(",") === "statut" && b.lectures.length === 0,
    `essai : changer le statut depuis une carte n'écrit que le statut (écrit : ${Object.keys(e?.ligne || {}).join(", ")})`);
  // Ancien statut portant une étape d'offre : même garde que le formulaire.
  const ancienCarte = { ...BIEN_FICTIF, statut: "Offre envoyée" };
  const koCarte = fausseBase({ erreurLecture: "lecture fictive refusée" });
  const rKo = await changerStatutBien({ supabase: koCarte.supabase }, { bien: ancienCarte, statut: "Intéressant" });
  exiger(rKo.etape === "lecture" && koCarte.ecritures.length === 0, "essai : carte, fiche illisible → erreur dite, aucune écriture");
  const okCarte = fausseBase({ visiteData: { mode_visite_terrain: { photos: ["p"] } } });
  await changerStatutBien({ supabase: okCarte.supabase }, { bien: ancienCarte, statut: "Intéressant" });
  const vdCarte = okCarte.ecritures[0]?.ligne.visite_data;
  exiger(vdCarte?.offre_achat?.statut === "Envoyée" && vdCarte?.mode_visite_terrain?.photos?.[0] === "p", "essai : carte, l'étape d'offre de l'ancien statut est gardée, la visite relue n'est pas écrasée");
}
{
  // Ancien statut portant une étape d'offre : la fiche est relue avant ; si la
  // lecture échoue, RIEN n'est écrit.
  const ancien = { ...BIEN_FICTIF, statut: "Offre envoyée" };
  const ko = fausseBase({ erreurLecture: "lecture fictive refusée" });
  const r1 = await enregistrerBien({ supabase: ko.supabase, geocodage: geocodage() }, { bien: ancien, form: { ...formulaireDepuisBien(ancien), statut: "Intéressant" } });
  exiger(r1.etape === "lecture" && /lecture fictive refusée/.test(r1.erreur) && ko.ecritures.length === 0, "essai : fiche illisible avant l'enregistrement → erreur dite, aucune écriture");
  const ok = fausseBase({ visiteData: { mode_visite_terrain: { photos: ["p"] } } });
  await enregistrerBien({ supabase: ok.supabase, geocodage: geocodage() }, { bien: ancien, form: { ...formulaireDepuisBien(ancien), statut: "Intéressant" } });
  const vd = ok.ecritures[0]?.ligne.visite_data;
  exiger(vd?.offre_achat?.statut === "Envoyée" && vd?.mode_visite_terrain?.photos?.[0] === "p", "essai : l'étape d'offre de l'ancien statut est gardée, la visite relue n'est pas écrasée");
  const dejaRenseignee = fausseBase({ visiteData: { offre_achat: { statut: "Acceptée" } } });
  await enregistrerBien({ supabase: dejaRenseignee.supabase, geocodage: geocodage() }, { bien: ancien, form: formulaireDepuisBien(ancien) });
  exiger(!("visite_data" in dejaRenseignee.ecritures[0].ligne), "essai : carte « Offre d'achat » déjà renseignée → jamais réécrite");
}
{
  // Écriture refusée : dit en clair, jamais un succès.
  const b = fausseBase({ erreursEcriture: [{ message: "refus fictif" }] });
  const r = await enregistrerBien({ supabase: b.supabase, geocodage: geocodage() }, { bien: null, form: { ...formulaireDepuisBien(null), ville: "Villefictive" } });
  exiger(r.etape === "ecriture" && r.erreur === "refus fictif" && !r.payload, "essai : écriture refusée → erreur rendue, pas de confirmation");
  // Colonnes de la carte absentes : nouvel essai sans elles (comportement d'origine).
  const c = fausseBase({ erreursEcriture: [{ code: "42703", message: "column latitude does not exist" }] });
  const r2 = await enregistrerBien({ supabase: c.supabase, geocodage: geocodage() }, { bien: null, form: { ...formulaireDepuisBien(null), ville: "Villefictive" } });
  exiger(r2.erreur === null && c.ecritures.length === 2 && !("latitude" in c.ecritures[1].ligne) && !("latitude" in r2.payload), "essai : colonnes de la carte absentes → second essai sans elles, comme avant");
}

// ─── 2. Un seul chemin d'écriture ───────────────────────────────────────────
const biens = lire("src/Invest/Biens.jsx");
const enr = lire("src/Invest/bienEnregistrement.js");
const bienRepere = lire("src/Invest/SaisieRapideBien.jsx");
const saisie = lire("src/Invest/SaisieRapide.jsx");
const page = lire("src/Invest/PageInvest.jsx");
exiger(compter(biens, 'from("invest_biens").insert(') === 0 && compter(enr, 'from("invest_biens").insert(') === 1,
  "création d'un bien : écrite une seule fois, dans bienEnregistrement.js (plus dans Biens.jsx)");
exiger(compter(biens, "await enregistrerBien({ supabase, geocodage: GEOCODAGE_BIEN }, ") === 1
  && biens.includes("await enregistrerBien({ supabase, geocodage: GEOCODAGE_BIEN }, { bien, form });")
  && biens.includes("await changerStatutBien({ supabase }, { bien: b, statut: avis });"),
  "Biens.jsx : le formulaire et le statut changé depuis une carte passent par le module commun (la carte n'écrit que le statut)");
exiger(!/\.(insert|update|upsert|delete|rpc)\(|functions\.invoke|\.storage\b|\.from\(/.test(bienRepere)
  && bienRepere.includes("await enregistrerBien({ supabase, geocodage: GEOCODAGE_BIEN }, { bien: null, form });")
  && bienRepere.includes("useState(() => ({ ...formulaireDepuisBien(null), prix_vente: \"\" }))"),
  "SaisieRapideBien.jsx : « Bien repéré » n'écrit et ne lit rien lui-même, il crée par l'enregistrement de « Nouveau bien », avec ses valeurs de départ");
exiger(!/position:\s*"fixed"|inv-fenetre/.test(bienRepere) && /<Fenetre titre="Bien repéré" onFermer=\{onFermer\}>/.test(bienRepere),
  "SaisieRapideBien.jsx : aucune fenêtre ni élément fixe en plus (il utilise la fenêtre unique du « + »)");
exiger(/if \(r\.erreur\) \{ setErreur\(`Le bien n'a pas été créé : \$\{r\.erreur\}`\); return; \}/.test(bienRepere) && /titre: `Bien créé : /.test(bienRepere)
  && /if \(!form\.adresse\.trim\(\) && !form\.ville\.trim\(\)\)/.test(bienRepere),
  "SaisieRapideBien.jsx : erreur en clair, confirmation après création, pas de bien sans adresse ni ville");
exiger(/Prix affiché : \$\{p\.prix_vente > 0 \? fmtEur\(p\.prix_vente\) : "non renseigné"\}/.test(bienRepere), "SaisieRapideBien.jsx : un prix inconnu est écrit « non renseigné », pas « 0 € »");

// ─── 3. Qui voit « Bien repéré » ────────────────────────────────────────────
exiger(bienRepere.includes('export const CHOIX_BIEN_REPERE = { id: "bien", libelle: "Bien repéré", icone: Home };')
  && /\{geste === "bien" && peutBiens && \(\s*<BienRepere /.test(saisie) && /peutBiens = false/.test(saisie),
  "SaisieRapide.jsx : « Bien repéré » n'est proposé et affiché que si la personne a la page Biens (jamais par défaut)");
exiger(/const saisieBiens = navItems\.some\(n => n\.id === "biens"\) && canSee\("biens"\);/.test(page) && /peutBiens=\{saisieBiens\}/.test(page),
  "PageInvest.jsx : le choix dépend de la liste de pages déjà calculée (aucun droit ajouté)");
exiger(/onBienCree=\{\(\) => setRechargementBiens\(n => n \+ 1\)\}/.test(page) && /<StockBiens profil=\{profil\} T=\{T\} rechargement=\{rechargementBiens\}/.test(page)
  && /useEffect\(\(\) => \{ if \(rechargement\) charger\(\); \}, \[rechargement\]\);/.test(biens),
  "après un « Bien repéré », la page Biens ouverte relit sa liste");
exiger(!/SaisieRapideBien|bienEnregistrement|Bien repéré/.test(lire("src/access.js")), "access.js : aucun droit touché");

// ─── 4. Liste des biens : cartes sur téléphone, tableau inchangé sur ordinateur
exiger(compter(biens, "const tel = useIsMobile();") === 3 && /import \{ loadDraft, saveDraft, clearDraft, useIsMobile \} from "\.\.\/hooks";/.test(biens),
  "Biens.jsx : la liste, la fiche et la Visite terrain lisent le même seuil téléphone (useIsMobile)");
exiger(biens.includes("{!tel && <CarteBiens biens={filtered} T={T} onOpenBien={setFicheId} />}") && biens.includes("{tel && carteOuverte && <CarteBiens biens={filtered} T={T} onOpenBien={setFicheId} />}")
  && /data-biens-carte="oui" aria-expanded=\{carteOuverte\}/.test(biens) && /useState\(false\);\n  const \[filtresOuverts/.test(biens),
  "Biens.jsx : sur téléphone la carte Google Maps est repliée derrière le bouton « Carte » (fermée à l'ouverture) ; sur ordinateur elle reste à sa place");
exiger(/\) : tel \? \(\s*<ListeBiensTelephone biens=\{filtered\}/.test(biens) && biens.includes("<div style={{minWidth:1240}}>") && biens.includes('const gridCols = "46px .85fr 2fr 1.15fr 1fr 1fr 1fr 1fr 150px";'),
  "Biens.jsx : cartes sur téléphone, tableau d'origine conservé pour l'ordinateur");
exiger(/Filtres \(\{nbFiltres\}\)/.test(biens) && biens.includes("const nbFiltres = [filtreStatut, filtreAvancement, filtreVille, filtreAgentImmobilier, specialFilter].filter(Boolean).length;")
  && /\{\(!tel \|\| filtresOuverts\) && \(<>\s*<select className="inv-sel" value=\{filtreStatut\}/.test(biens)
  && /<input className="inv-inp" placeholder="Rechercher…" value=\{search\}[^\n]*\n[^\n]*\n\s*<\/div>\s*\{tel && \(/.test(biens),
  "Biens.jsx : la recherche reste visible, les filtres sont derrière « Filtres (n) » et le compteur dit combien sont posés");
{
  const d = biens.indexOf("function ListeBiensTelephone(");
  const carte = biens.slice(d, biens.indexOf("\n// Archiver / désarchiver un bien", d));
  exiger(d > 0 && !/supabase|enregistrerBien|window\.confirm/.test(carte), "ListeBiensTelephone : affichage seulement, aucune écriture ni lecture propre");
  exiger(/onChange=\{e => onStatut\(b, e\.target\.value\)\}/.test(carte) && /\{STATUTS_BIEN\.map\(s=><option key=\{s\}>\{s\}<\/option>\)\}/.test(carte) && /disabled=\{statutEnCours === b\.id\}/.test(carte),
    "ListeBiensTelephone : le statut se change sur la carte, parmi les 4 avis, sans double envoi");
  exiger(/erreurStatut\?\.id === b\.id && <div role="alert"/.test(carte) && /Enregistrement du statut…/.test(carte), "ListeBiensTelephone : un statut non enregistré est dit sur la carte");
  exiger(/onChange=\{\(\) => onComparer\(b\.id\)\}/.test(carte) && /onClick=\{\(\) => onArchiver\(b\)\}/.test(carte) && compter(carte, "onOuvrir(b.id)") === 2,
    "ListeBiensTelephone : comparer, archiver et ouvrir la fiche restent accessibles depuis la carte");
  for (const etat of ["erreur", "sans-correspondance", "vide"]) exiger(carte.includes(etat), `ListeBiensTelephone : l'état « ${etat} » a son propre affichage`);
  exiger(/On ne sait pas s'il y a des biens/.test(carte) && carte.indexOf("if (erreurLecture)") < carte.indexOf("if (biens.length === 0)"),
    "ListeBiensTelephone : une liste illisible est dite avant tout, jamais affichée comme « aucun bien »");
  exiger(/Client final : non lu/.test(carte) && /clientsFinaux\.etat === "ok" \? clientsFinaux\.parBien\.get\(String\(b\.id\)\) : null/.test(carte),
    "ListeBiensTelephone : un client final non lu n'est pas affiché comme « pas de client »");
  exiger(/Prix affiché : \{prix > 0/.test(carte) && /non renseigné/.test(carte) && /const prix = b\.prix_vente \|\| b\.visite_data\?\.general\?\.prix_affiche;/.test(carte),
    "ListeBiensTelephone : même « Prix affiché » que la fiche ; un prix absent est écrit « non renseigné »");
  exiger(compter(carte, "minHeight:44") >= 4, "ListeBiensTelephone : zones à toucher d'au moins 44 px");
}
exiger(/setErreurLecture\(errBiens \? \(errBiens\.message \|\| "erreur inconnue"\) : ""\);/.test(biens), "Biens.jsx : l'échec de lecture de la liste est retenu");
exiger(/clientFinalDuBien\(liste\)\.final/.test(biens) && /if \(!tel\) return undefined;\s*let annule = false;\s*supabase\.from\("invest_propositions"\)\.select\("\*, client:invest_clients\(nom,prenom\)"\)/.test(biens),
  "Biens.jsx : le client final de la liste suit la règle de la fiche, lu sur téléphone seulement");

// ─── 5. Fiche d'un bien : actions principales, « Supprimer » à part ─────────
{
  const d = biens.indexOf("function FicheBien(");
  const fiche = biens.slice(d);
  exiger(/\{!tel && \(<>\s*<button className="inv-btn inv-btn-blue inv-btn-sm" onClick=\{\(\) => setFicheTab\("dossier"\)\}/.test(fiche)
    && /<button className="inv-btn inv-btn-danger inv-btn-sm" onClick=\{supprimerBien\}>[^\n]*Supprimer<\/button>\s*<\/>\)\}\s*\{tel && \(\s*<div data-fiche-actions-tel="oui"/.test(fiche),
    "FicheBien : la rangée de petits boutons est celle de l'ordinateur ; le téléphone a la sienne");
  const tel = fiche.slice(fiche.indexOf('<div data-fiche-actions-tel="oui"'), fiche.indexOf("{geoMessageBien && ("));
  exiger(compter(tel, "minHeight:48") === 3 && /data-fiche-photo="oui"/.test(tel) && /onClick=\{\(\) => setShowEdit\(true\)\}/.test(tel) && /aria-label="Autres actions" aria-expanded=\{menuFicheOuvert\}/.test(tel),
    "FicheBien (téléphone) : « Photo », « Modifier » et « ••• » en gros (48 px)");
  const menu = tel.slice(tel.indexOf("{menuFicheOuvert && ("));
  exiger(/onClick=\{archiverDepuisFiche\}/.test(menu) && /onClick=\{validerGeolocalisationBien\}/.test(menu) && /setFicheTab\("dossier"\)/.test(menu),
    "FicheBien (téléphone) : dossier investisseur, archiver et géolocalisation restent accessibles dans « ••• »");
  const avantSupprimer = menu.slice(0, menu.indexOf('data-fiche-supprimer="oui"'));
  exiger(menu.includes('data-fiche-supprimer="oui" style={{ borderTop:') && !/supprimerBien/.test(avantSupprimer) && compter(menu, "onClick={supprimerBien}") === 1,
    "FicheBien (téléphone) : « Supprimer » est à part, sous un trait, plus à côté d'« Archiver »");
  exiger(compter(biens, "window.confirm(`Supprimer ce bien (") === 1 && compter(biens, "onClick={supprimerBien}") === 2
    && /const supprimerBien = async \(\) => \{\s*if \(!window\.confirm\(`Supprimer ce bien \(/.test(fiche) && compter(biens, 'from("invest_biens").delete()') === 1,
    "FicheBien : une seule suppression, toujours précédée de la confirmation, pour l'ordinateur comme pour le téléphone");
  // Photo en un geste : l'appareil photo, puis l'envoi EXISTANT de la Visite terrain.
  exiger(compter(biens, 'capture="environment"') === 1 && /<input ref=\{inputPhotoDirecteRef\} type="file" accept="image\/\*" capture="environment"/.test(tel)
    && /onClick=\{\(\) => inputPhotoDirecteRef\.current\?\.click\(\)\}/.test(tel),
    "FicheBien (téléphone) : « Photo » ouvre directement l'appareil photo");
  exiger(/setPhotoDirecte\(\{ fichiers, ts: Date\.now\(\) \}\);\s*setMenuFicheOuvert\(false\);\s*setFicheTab\("terrain"\);/.test(tel)
    && /photoDirecte=\{photoDirecte\} onPhotoDirectePrise=\{\(\) => setPhotoDirecte\(null\)\}/.test(fiche),
    "FicheBien (téléphone) : la photo prise est confiée à la Visite terrain, une seule fois");
  exiger(/\.\.\.\(tel \? \{ minHeight:44,/.test(fiche), "FicheBien (téléphone) : les 4 onglets de la fiche font au moins 44 px");
  exiger(biens.includes('<div className="inv-tel-1col" style={{ display:"grid", gridTemplateColumns:"minmax(260px, 1fr) auto auto auto auto", gap:8, alignItems:"end" }}>'),
    "FicheBien : la grille des simulations du bien passe sur une colonne sur téléphone");
}

// ─── 6. Visite terrain : une colonne, saisie d'abord, envoi des photos inchangé
{
  const d = biens.indexOf("function ModeVisiteTerrainOnglet(");
  const visite = biens.slice(d, biens.indexOf("\nconst STATUTS_BIEN", d));
  exiger(visite.includes('<div className="inv-tel-1col" style={{display:"grid",gridTemplateColumns:"300px 1fr",gap:16,alignItems:"start"}}>')
    && visite.includes('<div className="inv-visite-resume" style={{position:"sticky",top:14,display:"flex",flexDirection:"column",gap:12}}>')
    && visite.includes('<div className="inv-visite-saisie" style={{display:"flex",flexDirection:"column",gap:16}}>'),
    "Visite terrain : la colonne de 300 px et la saisie passent sur une seule colonne (mise en page d'ordinateur intacte)");
  exiger(visite.includes('<div className="inv-tel-1col" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>') && visite.includes('<div className="inv-tel-1col" style={{display:"grid",gridTemplateColumns:"1fr 160px",gap:10,marginBottom:10}}>'),
    "Visite terrain : « Potentiel » / « Documents & photos » et la prochaine action passent l'un sous l'autre");
  exiger(/\{tel && \(\s*<div data-visite-barre-tel="oui"/.test(visite) && /onClick=\{\(\) => ouvrirAjoutPhoto\(POINT_GENERAL\)\} disabled=\{!!envoiPhotos\}>\s*<Icon as=\{Camera\} size=\{15\}\/> Ajouter des photos/.test(visite)
    && /\{\(envoiPhotos \|\| msg\) && \(\s*<div role="status"/.test(visite),
    "Visite terrain (téléphone) : « Ajouter des photos », « Enregistrer la visite » et le résultat de l'envoi sont en haut de la saisie");
  // Enregistrement des photos et du relevé : RIEN ne change.
  exiger(compter(biens, ".upload(chemin, jpeg") === 1 && compter(visite, "const envoyerPhotos = async (fichiers) => {") === 1
    && /pointPhotoRef\.current = POINT_GENERAL;\s*envoyerPhotos\(photoDirecte\.fichiers\);/.test(visite)
    && /if \(!photoDirecte\?\.ts \|\| photoDirecteTraitee\.current === photoDirecte\.ts\) return;/.test(visite),
    "Visite terrain : la photo en un geste passe par le seul envoi de photos existant, et n'est envoyée qu'une fois");
  exiger(/const chemin = cheminPhotoVisite\(bien\.id, point, debut \+ i\);/.test(visite) && /await appliquerPhotos\(prev => \(\{ \.\.\.prev, photos:ajouterPhotos\(prev\.photos, entrees\), docs:\{ \.\.\.prev\.docs, photos:true \} \}\)\);/.test(visite)
    && /fusionnerReleveLaser\(d\.releve_laser, baseVisite\.mode_visite_terrain\?\.releve_laser,/.test(visite)
    && /type="file" accept="image\/\*" multiple style=\{\{display:"none"\}\} onChange=\{e => envoyerPhotos\(e\.target\.files\)\}/.test(visite),
    "Visite terrain : rangement des photos, écriture immédiate et relevé laser inchangés");
}

// ─── 7. Règles d'affichage : dans le bloc téléphone seulement ───────────────
{
  const shared = lire("src/Invest/_shared.jsx");
  const debut = shared.indexOf("@media(max-width:767px){");
  const fin = shared.indexOf("@media print{", debut);
  exiger(debut > 0 && fin > debut, "_shared.jsx : bloc @media(max-width:767px) introuvable");
  const mobile = shared.slice(debut, fin);
  const horsMobile = shared.slice(0, debut) + shared.slice(fin);
  for (const regle of [
    ".inv-biens-filtres > *{flex:1 1 100%!important; width:auto!important; min-width:0}",
    ".inv-biens-page{padding:10px 0!important}",
    ".inv-visite-saisie button{min-height:40px!important}",
    ".inv-visite-saisie{order:1; min-width:0}",
    ".inv-visite-resume{order:2; position:static!important; min-width:0}",
  ]) exiger(mobile.includes(regle), `_shared.jsx : règle téléphone absente — ${regle}`);
  exiger(!/inv-biens-(filtres|page)|inv-visite-(saisie|resume)/.test(horsMobile), "_shared.jsx : les règles des biens ne vivent que dans le bloc téléphone (l'ordinateur ne change pas)");
  exiger(compter(biens, '<div className="inv-biens-page" style={{ padding:') === 2,
    "Biens.jsx : la liste et la fiche rendent leurs marges d'ordinateur sur téléphone (classe inv-biens-page), style d'ordinateur intact");
}

// ─── 8. Journal des MAJ ─────────────────────────────────────────────────────
{
  const journal = lire("src/Renovation/journalMaj.js");
  const i = journal.indexOf('titre: "Profero Invest sur téléphone : les biens en cartes, la visite d\'un bien sur une colonne, une photo en un geste et « Bien repéré » dans le bouton « + »"');
  exiger(i > 0, "journalMaj.js : entrée « Profero Invest sur téléphone : les biens en cartes… » absente");
  const entree = journal.slice(i, journal.indexOf("\n  },", i));
  exiger(!/\.mjs|\.jsx|supabase|policy|useIsMobile|composant/i.test(entree), "journalMaj.js : entrée en langage métier");
}

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-invest-biens — ${erreurs.length} contrôle(s) sur ${n} :`);
  for (const e of erreurs) console.error("  ✗ " + e);
  process.exit(1);
}
console.log(`OK verif-mobile-invest-biens — ${n} contrôles : liste en cartes, fiche et Visite terrain sur une colonne, photo en un geste, « Bien repéré », un seul enregistrement (données fictives)`);
