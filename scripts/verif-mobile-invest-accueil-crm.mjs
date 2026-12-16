#!/usr/bin/env node
// Projet « Profero Invest pensé pour le téléphone » — lot 2 (tâches 3, 4b, 4c, 8) :
// accueil « ma journée », appel en une touche et relance datée dans le CRM Clients.
//
//   node scripts/verif-mobile-invest-accueil-crm.mjs
//
// Deux familles de contrôles, sans réseau ni base :
//   • comportement des deux modules purs (accueilJournee.mjs, crm/crmTelephone.mjs)
//     sur des DONNÉES FICTIVES écrites ici (aucune donnée réelle) ;
//   • lecture des fichiers source : l'accueil réunit les modules existants (aucun
//     recalcul), tout est réservé au téléphone, aucun nouveau chemin d'écriture pour
//     les notes, la relance se range dans les actions existantes, aucune page créée.
// Node pur, aucune dépendance.

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { journeeAccueil, texteEcheance, TEXTE_RIEN_A_FAIRE, ETATS_ACCUEIL } from "../src/Invest/accueilJournee.mjs";
import {
  contactClient, propositionApresContact, preparerRelanceClient, ajouterJoursIso,
  TEXTE_SANS_NUMERO, TEXTE_RELANCE_SANS_MISSION, RACCOURCIS_RELANCE,
} from "../src/Invest/crm/crmTelephone.mjs";
import { planningActions } from "../src/Invest/crm/crmV2Vue.mjs";
import { journeeConseiller } from "../src/Invest/prospectionSuivi.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const erreurs = [];
let n = 0;
const exiger = (cond, message) => { n += 1; if (!cond) erreurs.push(message); };

// ─── 1. Accueil « ma journée » : comportement (données fictives) ────────────
const JOUR = "2026-12-16";
const MOI = "Camille Test";
const estMoi = (nom) => String(nom || "").toLowerCase() === MOI.toLowerCase();
const prospects = [
  { id: "p1", prenom: "Ana", nom: "Fictive", statut: "relance", responsable: MOI, prochaine_action: "Rappeler", date_prochaine_action: "2026-12-14", telephone: "06 11 22 33 44" },
  { id: "p2", prenom: "Bob", nom: "Inventé", statut: "contact", responsable: MOI, prochaine_action: "Envoyer la plaquette", date_prochaine_action: JOUR, telephone: "" },
  { id: "p3", prenom: "Cléa", nom: "Exemple", statut: "rdv", responsable: MOI, prochaine_action: "Préparer le rendez-vous", date_prochaine_action: "2026-12-20", date_rdv: JOUR, telephone: "+33 6 00 00 00 01" },
  { id: "p4", prenom: "Dan", nom: "Autre", statut: "contact", responsable: "Quelqu'un d'autre", prochaine_action: "Rappeler", date_prochaine_action: "2026-12-10", telephone: "0600000002" },
  { id: "p5", prenom: "Eve", nom: "Plus tard", statut: "contact", responsable: MOI, prochaine_action: "Rappeler", date_prochaine_action: "2026-12-19", telephone: "0600000003" },
  { id: "p6", prenom: "Fay", nom: "Perdue", statut: "perdu", responsable: MOI, prochaine_action: "Rappeler", date_prochaine_action: "2026-12-01", telephone: "0600000004" },
];
const clients = [
  { id: "c1", prenom: "Gil", nom: "Client", telephone: "01 23 45 67 89", email: "gil@exemple.test", conseiller: MOI },
  { id: "c2", prenom: "Hana", nom: "Cliente", telephone: null, email: null, conseiller: "Quelqu'un d'autre" },
];
const dossiers = [{ id: "d1", client_id: "c1", reference: "DOS-FICTIF-1", statut: "actif", conseiller_id: null }];
const actions = [
  { id: "a1", client_id: "c1", dossier_id: "d1", etape: "signature", action_title: "Relancer le client", status: "a_faire", due_date: "2026-12-15", responsable: MOI },
  { id: "a2", client_id: "c1", dossier_id: "d1", etape: "signature", action_title: "Envoyer le mandat", status: "a_faire", due_date: JOUR, responsable: null },
  { id: "a3", client_id: "c2", dossier_id: null, etape: null, action_title: "Action d'un collègue", status: "a_faire", due_date: "2026-12-01", responsable: "Quelqu'un d'autre" },
  { id: "a4", client_id: "c1", dossier_id: "d1", etape: "signature", action_title: "Déjà faite", status: "fait", due_date: "2026-12-01", responsable: MOI },
  { id: "a5", client_id: "c1", dossier_id: "d1", etape: "signature", action_title: "Dans une semaine", status: "a_faire", due_date: "2026-12-23", responsable: MOI },
];
const OK = { prospects: "ok", clients: "ok", actions: "ok" };
const base = { prospects, clients, actions, dossiers, utilisateurs: [], jour: JOUR, nom: MOI, estMoi };

{
  const j = journeeAccueil({ ...base, etats: OK });
  exiger(j.etat === "ok", `accueil : état attendu « ok », obtenu « ${j.etat} »`);
  const cles = (b) => j.blocs[b].map((l) => l.cle).sort().join(",");
  exiger(cles("retard") === "action-a1,prospect-p1", `accueil : « En retard » doit réunir le prospect et l'action client en retard qui sont à moi (obtenu : ${cles("retard")})`);
  exiger(cles("aujourdhui") === "action-a2,prospect-p2,prospect-p3", `accueil : « Aujourd'hui » doit réunir relance du jour, rendez-vous du jour et action client du jour (obtenu : ${cles("aujourdhui")})`);
  exiger(j.total === 5, "accueil : le total compte les lignes affichées, rien d'autre");
  const parCle = Object.fromEntries([...j.blocs.retard, ...j.blocs.aujourdhui].map((l) => [l.cle, l]));
  exiger(parCle["prospect-p1"].contact.appel === "tel:0611223344" && parCle["prospect-p1"].etiquette === "1re relance",
    "accueil : un prospect avec numéro porte un lien d'appel, et le rang de sa relance vient de prospectionRelances.mjs");
  exiger(parCle["prospect-p2"].contact.appel === null, "accueil : sans numéro, aucun lien d'appel (l'écran affiche « Pas de numéro »)");
  exiger(parCle["prospect-p3"].rdvDuJour === true && texteEcheance(parCle["prospect-p3"]) === "Rendez-vous aujourd'hui", "accueil : un rendez-vous du jour est annoncé comme tel");
  exiger(texteEcheance(parCle["prospect-p1"]) === "2 j de retard" && texteEcheance(parCle["action-a1"]) === "1 j de retard", "accueil : le retard est affiché en jours");
  exiger(parCle["action-a1"].contact.appel === "tel:0123456789" && parCle["action-a1"].id === "c1" && parCle["action-a1"].actionId === "a1",
    "accueil : une action client porte le numéro du client et ouvre sa fiche");
  exiger(parCle["action-a2"].genre === "client", "accueil : une action sans responsable revient au conseiller du client");

  // Même chiffre = même module : les lignes sont exactement celles des deux modules d'origine.
  const jp = journeeConseiller({ prospects, jour: JOUR, nom: MOI, chargement: "ok", score: () => 0 });
  const attenduProspects = jp.blocs.filter((b) => b.id !== "a_venir").flatMap((b) => b.lignes.map((l) => `prospect-${l.prospect.id}`)).sort().join(",");
  const obtenuProspects = [...j.blocs.retard, ...j.blocs.aujourdhui].filter((l) => l.genre === "prospect").map((l) => l.cle).sort().join(",");
  exiger(attenduProspects === obtenuProspects, "accueil : les prospects affichés sont ceux de « Ma journée » de Prospection (journeeConseiller), ni plus ni moins");
  const pa = planningActions({ taches: actions, dossiers, clients, utilisateurs: [], aujourdhui: JOUR, filtres: {} });
  const idsPlanning = new Set([...pa.enRetard, ...pa.aujourdhui].map((a) => `action-${a.id}`));
  exiger([...j.blocs.retard, ...j.blocs.aujourdhui].filter((l) => l.genre === "client").every((l) => idsPlanning.has(l.cle)),
    "accueil : toute action client affichée figure dans « Actions & planning » du CRM (planningActions)");
}
{
  // Vide, inconnu, en attente : trois états distincts.
  const vide = journeeAccueil({ ...base, prospects: [prospects[4]], actions: [actions[4]], etats: OK });
  exiger(vide.etat === "vide" && vide.total === 0, `accueil : tout chargé et rien de dû = « vide » (obtenu « ${vide.etat} »)`);
  const attente = journeeAccueil({ ...base, etats: { prospects: "en_cours", clients: "ok", actions: "ok" } });
  exiger(attente.etat === "en_attente" && attente.total === 0, "accueil : pendant le chargement, on ne conclut rien");
  const sansActions = journeeAccueil({ ...base, prospects: [prospects[4]], etats: { ...OK, actions: "erreur" } });
  exiger(sansActions.etat === "incomplet" && sansActions.sources.some((s) => s.cle === "clients" && !s.disponible && s.raison),
    "accueil : actions non chargées et rien côté prospects = « incomplet », jamais « rien à faire »");
  const sansProspects = journeeAccueil({ ...base, etats: { ...OK, prospects: "erreur" } });
  exiger(sansProspects.etat === "ok" && sansProspects.sources.some((s) => s.cle === "prospects" && !s.disponible)
    && sansProspects.blocs.retard.every((l) => l.genre === "client"), "accueil : prospects non chargés = signalé, les actions clients restent affichées");
  const rien = journeeAccueil({ ...base, etats: { prospects: "erreur", clients: "ok", actions: "erreur" } });
  exiger(rien.etat === "impossible", "accueil : aucune liste chargée = « impossible »");
  const sansNom = journeeAccueil({ ...base, nom: "", estMoi: () => false, etats: OK });
  exiger(sansNom.sources.some((s) => s.cle === "prospects" && !s.disponible) && sansNom.etat !== "vide", "accueil : sans nom d'utilisateur, la liste des prospects est déclarée indisponible (pas « rien à faire »)");
  const missionsIllisibles = journeeAccueil({ ...base, dossiers: null, etats: OK });
  exiger(missionsIllisibles.blocs.retard.some((l) => l.cle === "action-a1"), "accueil : missions illisibles, les actions datées restent listées");
  exiger(ETATS_ACCUEIL.join(",") === "en_attente,impossible,incomplet,vide,ok" && /Rien à faire aujourd'hui/.test(TEXTE_RIEN_A_FAIRE), "accueil : états et texte du vide inchangés");
}

// ─── 2. CRM sur téléphone : contact et relance (données fictives) ───────────
{
  const c = contactClient({ telephone: "06 11 22 33 44", email: "a@exemple.test" });
  exiger(c.appel === "tel:0611223344" && c.sms === "sms:0611223344" && c.email === "mailto:a@exemple.test", "CRM : liens Appeler / SMS / E-mail d'un client");
  const s = contactClient({ telephone: "à demander", email: "" });
  exiger(s.appel === null && s.sms === null && s.email === null && TEXTE_SANS_NUMERO === "Pas de numéro", "CRM : sans numéro exploitable, aucun lien (« Pas de numéro »)");
  exiger(propositionApresContact("appel").typeNote === "appel" && propositionApresContact("sms").typeNote === "commentaire" && propositionApresContact("autre") === null,
    "CRM : après un appel, la note proposée est de type « appel » (types existants de l'activité client)");

  const profil = { nom: MOI, email: "camille@exemple.test" };
  const ok = preparerRelanceClient({ clientId: "c1", dossierId: "d1", etape: "signature", action: "  Relancer le client ", date: "2026-12-18", jour: JOUR, profil });
  exiger(ok.ok && ok.ligne.client_id === "c1" && ok.ligne.dossier_id === "d1" && ok.ligne.etape === "signature" && ok.ligne.action_title === "Relancer le client"
    && ok.ligne.due_date === "2026-12-18" && ok.ligne.status === "a_faire" && ok.ligne.responsable === MOI, "relance client : ligne d'action datée, à mon nom, dans la mission en cours");
  const colonnes = Object.keys(ok.ligne).sort().join(",");
  exiger(colonnes === "action_title,client_id,created_by,dossier_id,due_date,etape,metadata,responsable,responsable_email,sort_order,status,step_index,step_key,step_label",
    `relance client : mêmes colonnes que « ＋ Action » de la mission, aucune colonne nouvelle (obtenu : ${colonnes})`);
  // La relance posée apparaît dans « Actions & planning » et dans l'accueil, le jour venu.
  const tache = { id: "nouvelle", ...ok.ligne };
  const plan = planningActions({ taches: [tache], dossiers, clients, utilisateurs: [], aujourdhui: JOUR, filtres: {} });
  exiger(plan.semaine.some((a) => a.id === "nouvelle"), "relance client : visible dans « Actions & planning » du CRM (7 prochains jours)");
  const leJour = journeeAccueil({ ...base, prospects: [], actions: [tache], jour: "2026-12-18", etats: OK });
  exiger(leJour.blocs.aujourdhui.some((l) => l.cle === "action-nouvelle"), "relance client : visible dans l'accueil « ma journée » le jour de l'échéance");
  const sansMission = preparerRelanceClient({ clientId: "c2", dossierId: null, etape: "signature", action: "Relancer", date: "2026-12-18", jour: JOUR, profil });
  exiger(!sansMission.ok && sansMission.erreur === TEXTE_RELANCE_SANS_MISSION && !sansMission.ligne, "relance client : sans mission en cours, rien n'est préparé et la raison est dite");
  exiger(!preparerRelanceClient({ clientId: "c1", dossierId: "d1", etape: "signature", action: " ", date: "2026-12-18", jour: JOUR, profil }).ok, "relance client : action obligatoire");
  exiger(!preparerRelanceClient({ clientId: "c1", dossierId: "d1", etape: "signature", action: "Relancer", date: "", jour: JOUR, profil }).ok, "relance client : date obligatoire");
  exiger(!preparerRelanceClient({ clientId: "c1", dossierId: "d1", etape: "signature", action: "Relancer", date: "2026-12-15", jour: JOUR, profil }).ok, "relance client : pas de date passée");
  exiger(!preparerRelanceClient({ clientId: "c1", dossierId: "d1", etape: "etape-inconnue", action: "Relancer", date: "2026-12-18", jour: JOUR, profil }).ok, "relance client : étape inconnue refusée (règle de champsNouvelleTache)");
  exiger(ajouterJoursIso("2026-12-30", 2) === "2027-01-01" && RACCOURCIS_RELANCE.length === 4, "relance client : raccourcis de date");
}

// ─── 3. Lecture des fichiers : branchement, téléphone seulement, écritures ──
const dash = lire("src/Invest/Dashboard.jsx");
const accueil = lire("src/Invest/AccueilJournee.jsx");
const module_ = lire("src/Invest/accueilJournee.mjs");
const crmTel = lire("src/Invest/crm/crmTelephone.mjs");
const contact = lire("src/Invest/crm/CrmContactRapide.jsx");
const relance = lire("src/Invest/crm/RelanceClient.jsx");
const crm = lire("src/Invest/crm/CrmV2.jsx");
const fiche = lire("src/Invest/crm/FicheClientV2.jsx");
const synthese = lire("src/Invest/crm/CrmSynthese.jsx");
const avancement = lire("src/Invest/crm/CrmAvancement.jsx");
const activite = lire("src/Invest/crm/FicheActivite.jsx");

// Modules purs : ni base, ni horloge ; l'accueil réunit les modules existants.
for (const [nom, src] of [["accueilJournee.mjs", module_], ["crm/crmTelephone.mjs", crmTel]]) {
  exiger(!/supabase\b(?!\.mjs)/i.test(src.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "")) && !/Date\.now\(|new Date\(\)/.test(src), `${nom} : module pur (aucun accès à la base, aucune horloge)`);
}
exiger(/import \{ journeeConseiller \} from "\.\/prospectionSuivi\.mjs";/.test(module_) && /import \{ planningActions \} from "\.\/crm\/crmV2Vue\.mjs";/.test(module_)
  && /import \{ libelleCompteur \} from "\.\/prospectionRelances\.mjs";/.test(module_) && /import \{ liensContact \} from "\.\/prospectionTelephone\.mjs";/.test(module_),
  "accueilJournee.mjs : réunit journeeConseiller, planningActions, prospectionRelances et prospectionTelephone (aucun recalcul parallèle)");
exiger(existsSync(join(RACINE, "src/Invest/accueilJournee.js")) && existsSync(join(RACINE, "src/Invest/crm/crmTelephone.js")), "façades .js des deux modules purs");

// Tableau de bord : accueil en tête sur téléphone seulement, le reste inchangé.
exiger(/const telephone = useIsMobile\(\);/.test(dash), "Dashboard.jsx : la vue téléphone suit useIsMobile (767 px)");
exiger(/\{telephone && activeView === "pilotage" && <div data-accueil-telephone="oui"[\s\S]{0,200}<BandeauJournee prenom=\{prenomDe\(profil\)\} phrase=\{phrase\} \/>\s*<AccueilJournee T=\{T\} journee=\{journee\} onOuvrir=\{ouvrirLigneJournee\} \/>/.test(dash),
  "Dashboard.jsx : sur téléphone, « Bonjour … » puis « À faire aujourd'hui » en tête de page");
exiger(/\{!telephone && <BandeauJournee prenom=\{prenomDe\(profil\)\} phrase=\{phrase\} \/>\}/.test(dash), "Dashboard.jsx : sur ordinateur, le bandeau reste à sa place (rien ne change)");
exiger((dash.match(/<AccueilJournee /g) || []).length === 1, "Dashboard.jsx : l'accueil n'est monté qu'une fois, sous la condition téléphone");
for (const bloc of ["<TuilesJournee", "<BlocATraiter", "<PrioritesCompact", "<AvancementDossiers", "<EquipeCharge", "<ActionPlanPDF"]) {
  exiger(dash.includes(bloc), `Dashboard.jsx : le bloc ${bloc.slice(1)} du Tableau de bord existant est toujours affiché (rien ne disparaît)`);
}
exiger(/etats: \{ prospects: etatDe\("prospection"\), clients: etatDe\("clients"\), actions: etatDe\("actions équipe"\) \}/.test(dash) && /echecs\.push\(label\);/.test(dash),
  "Dashboard.jsx : une lecture en échec est transmise à l'accueil (jamais présentée comme « rien à faire »)");
{
  const tb = lire("src/Invest/tableauBord.mjs");
  for (const label of ["prospection", "clients", "actions équipe"]) exiger(tb.includes(`label: "${label}"`), `tableauBord.mjs : la lecture « ${label} » porte toujours ce libellé (suivi des échecs de l'accueil)`);
}
exiger(!/supabase/.test(accueil) && !/\.insert\(|\.update\(|\.delete\(/.test(accueil), "AccueilJournee.jsx : affichage seul, aucune écriture");
exiger(/data-accueil-message="rien"/.test(accueil) && /data-accueil-message="chargement"/.test(accueil) && /data-accueil-message="indisponible"/.test(accueil) && /data-etat=\{j\.etat\}/.test(accueil),
  "AccueilJournee.jsx : vide, chargement et indisponible ont chacun leur message");
exiger(/\{l\.contact\.appel\s*\? <a className="inv-btn inv-btn-gold" data-accueil-appel="oui" href=\{l\.contact\.appel\}/.test(accueil) && /TEXTE_SANS_NUMERO/.test(accueil) && /minHeight: 44/.test(accueil),
  "AccueilJournee.jsx : bouton Appeler de 44 px si un numéro existe, « Pas de numéro » sinon");
exiger(/NAV\.ficheProspect\(l\.id, "invest_prospects"\)/.test(dash) && /NAV\.actionsClient\(l\.id, l\.actionId\)/.test(dash), "Dashboard.jsx : un toucher sur une ligne ouvre la fiche du prospect ou du client");
// Tiroir « Traiter » : bouton Fermer non étiré, numéro composable sur téléphone.
exiger(/style=\{\{ alignSelf:"flex-start", flexShrink:0 \}\} onClick=\{onClose\}><Icon as=\{X\} size=\{13\}\/>Fermer<\/button>/.test(dash), "Dashboard.jsx : le bouton « Fermer » du tiroir « Traiter » n'est plus étiré en hauteur");
exiger(/const lienAppel = telephone \? liensContact\(\{ telephone:item\.meta\?\.phone \}\)\.appel : null;/.test(dash) && /data-tiroir-appel="oui" href=\{lienAppel\}/.test(dash),
  "Dashboard.jsx : dans le tiroir « Traiter », le numéro se compose d'un toucher sur téléphone");

// CRM : boutons de contact sur les deux listes, sous la condition téléphone ; aucune écriture.
exiger(/const telephone = useIsMobile\(\);/.test(crm) && /telephone=\{telephone\} onNoter=\{noterEchange\} \/>\}/.test(crm), "CrmV2.jsx : les listes reçoivent la condition téléphone et « Noter l'échange »");
exiger(/\{telephone && <CrmContactRapide T=\{T\} client=\{l\} onNoter=\{onNoter\} \/>\}/.test(synthese), "CrmSynthese.jsx : Appeler / SMS / E-mail sur chaque client, téléphone seulement");
exiger(/\{telephone && clientParId\.has\(l\.clientId\) && \(/.test(avancement) && /<CrmContactRapide /.test(avancement), "CrmAvancement.jsx : Appeler / SMS / E-mail sur chaque dossier, téléphone seulement");
exiger(!/supabase/.test(contact) && /contactClient\(client\)/.test(contact) && /TEXTE_SANS_NUMERO/.test(contact) && /minHeight: 44/.test(contact) && /e\.stopPropagation\(\); setFait\(moyen\);/.test(contact),
  "CrmContactRapide.jsx : liens du module commun, 44 px, « Pas de numéro » visible, aucune écriture, la ligne ne s'ouvre pas à la place de l'appel");
exiger(/onNoter\?\.\(client\.id, proposition\.typeNote\)/.test(contact) && /noteAOuvrir: typeNote \|\| "commentaire"/.test(crm) && /noteAOuvrir=\{ecran\.noteAOuvrir \|\| null\}/.test(crm)
  && /if \(pret && noteAOuvrir\) setSignalNote\(\(n\) => n \+ 1\);/.test(fiche) && /typeInitial=\{typeNote\}/.test(lire("src/Invest/crm/FicheColonneActivite.jsx")),
  "« Noter l'échange » ouvre la fiche sur la saisie de note existante (même chemin que « ＋ Note »)");
{
  const ecrituresNotes = ["src/Invest/crm/CrmContactRapide.jsx", "src/Invest/crm/RelanceClient.jsx", "src/Invest/crm/CrmV2.jsx", "src/Invest/crm/CrmSynthese.jsx", "src/Invest/crm/CrmAvancement.jsx", "src/Invest/AccueilJournee.jsx", "src/Invest/Dashboard.jsx"]
    .filter((f) => /from\("invest_notes"\)\s*\.insert/.test(lire(f)));
  exiger(ecrituresNotes.length === 0 && (activite.match(/from\("invest_notes"\)\.insert\(/g) || []).length === 1,
    `aucun nouveau chemin d'écriture de note : SaisieNote reste le seul de la fiche (fichiers fautifs : ${ecrituresNotes.join(", ") || "aucun"})`);
}
// Relance datée : téléphone seulement, rangement existant, une seule écriture.
exiger(/\{telephone && <RelanceClient /.test(fiche), "FicheClientV2.jsx : « ＋ Relance datée » réservé au téléphone");
exiger((relance.match(/supabase\.from\("invest_mission_actions"\)\.insert\(r\.ligne\)/g) || []).length === 1 && (relance.match(/supabase\.from\(/g) || []).length === 1
  && /preparerRelanceClient\(/.test(relance), "RelanceClient.jsx : une seule écriture, dans les actions datées existantes, préparée par le module pur");
exiger(/import \{ champsNouvelleTache \} from "\.\.\/dossiers\/dossierVue\.mjs";/.test(crmTel), "crmTelephone.mjs : la relance reprend les colonnes de « ＋ Action » (champsNouvelleTache)");
exiger(/data-relance-message="sans-mission"/.test(relance) && /data-relance-message="illisible"/.test(relance), "RelanceClient.jsx : sans mission ou missions illisibles, la raison est affichée (deux messages distincts)");

// Finitions : règles réservées au téléphone.
{
  const shared = lire("src/Invest/_shared.jsx");
  const debut = shared.indexOf("@media(max-width:767px){");
  const fin = shared.indexOf("@media print{", debut);
  const mobile = shared.slice(debut, fin);
  const hors = shared.slice(0, debut) + shared.slice(fin);
  exiger(/\.inv-fenetre\.crm-fenetre-serree\{padding:16px 14px!important\}/.test(mobile) && /\.crm-contact-grille\{grid-template-columns:minmax\(0,1fr\)!important\}/.test(mobile),
    "_shared.jsx : fenêtres du CRM à marges réduites et « Nouveau contact » sur une colonne, dans le bloc téléphone");
  exiger(!/crm-fenetre-serree|crm-contact-grille/.test(hors), "_shared.jsx : ces règles n'existent pas hors du bloc téléphone (ordinateur inchangé)");
  const ancien = lire("src/Invest/CRM.jsx");
  exiger(/className="crm-contact-grille" style=\{\{ display:"grid", gridTemplateColumns:"1fr 1fr"/.test(ancien) && (ancien.match(/className="inv-fenetre crm-fenetre-serree"/g) || []).length === 2,
    "CRM.jsx : « Nouveau contact » garde ses deux colonnes sur ordinateur et porte les classes téléphone");
  exiger(/@media \(max-width:767px\)\{\s*\.crm-v2\{[^}]*\}\s*\.crm-tuiles\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)[^}]*\}[\s\S]*?\.crm-barre-vues button\{min-height:40px\}/.test(crm),
    "CrmV2.jsx : tuiles réduites et boutons de vue à 40 px, sur téléphone seulement");
  exiger(/@media \(max-width:767px\)\{\.fiche-menu-ligne\{min-height:44px\}\}/.test(lire("src/Invest/crm/FicheEntete.jsx")), "FicheEntete.jsx : lignes du menu « ••• » à 44 px sur téléphone");
  exiger(/@media\(max-width:767px\)\{\.dbv-segment\{min-height:40px\}\}/.test(lire("src/Invest/DashboardVue.jsx")), "DashboardVue.jsx : boutons « Tous / Mes dossiers » à 40 px sur téléphone");
}
// Aucun élément en position fixe ajouté ; aucune page créée.
for (const [nom, src] of [["AccueilJournee.jsx", accueil], ["CrmContactRapide.jsx", contact], ["RelanceClient.jsx", relance]]) {
  exiger(!/position:\s*"fixed"/.test(src), `${nom} : aucun élément en position fixe (rien à déclarer dans verif-mobile-invest-fenetres)`);
}
exiger(!/accueil|journee/i.test(lire("src/access.js").replace(/\/\/[^\n]*/g, "")), "access.js : aucune page « accueil » créée (l'accueil est une vue du Tableau de bord)");

if (erreurs.length) {
  console.error(`ÉCHEC verif-mobile-invest-accueil-crm — ${erreurs.length} contrôle(s) sur ${n} :`);
  for (const e of erreurs) console.error("  ✗ " + e);
  process.exit(1);
}
console.log(`OK verif-mobile-invest-accueil-crm — ${n} contrôles : accueil « ma journée » (modules existants, vide ≠ inconnu), appel en une touche et relance datée dans le CRM, téléphone seulement (données fictives).`);
