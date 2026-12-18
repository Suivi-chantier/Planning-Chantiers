// src/Invest/crm/FicheClientV2.jsx — Fiche client : le poste de pilotage quotidien du conseiller.
//
// Un client = une fiche qui centralise toutes ses missions (Offre 2 : accompagnement à l'investissement, un projet par
// mission ; Offre 3 : structuration patrimoniale). Trois onglets (projet simplification-crm, tâche 2) : Suivi (vue d'ensemble
// + liste des missions) · Patrimoine & documents · Activité. Les anciennes clés (missions, patrimoine, documents…) mènent au
// nouvel onglet ET au bloc visé (cibleOnglet, crmV2Vue.mjs). En tête : bandeau clés (bandeauClient, ficheOffres.mjs).
// Ce fichier charge les données et orchestre ; l'affichage est dans Fiche*.jsx, la logique dans ficheOffres.mjs (pure).
// Une mission ou l'étude patrimoniale ne s'ouvre plus DANS l'onglet Missions : `onOuvrirMission(dossierId | ETUDE)`
// remonte au CRM, qui l'affiche en pleine page (MissionPleinePage, fil d'Ariane CRM › Client › Mission).
// Tâche 9 (fiche client d'abord) : le tableau CRM ouvre cette fiche, la mission concernée mise en avant (`missionEnAvant`,
// ou `actionEnAvant` : la mission de l'action d'une notification) — sa carte est dépliée d'office dans le Suivi et l'écran
// défile jusqu'à elle. Chaque mission se lit sur place (chemin + étape en ligne) ; « Voir la mission complète » = pleine page.
// Projet fiche-client-salesforce, tâche 2 : l'en-tête est la maquette B (FicheEntete : nom, référence, 6 chiffres,
// chemin des 4 phases en chevrons, bouton du jalon en cours, dernier échange). Tout vient de ficheClientVue.mjs
// (enTeteFiche, cheminFiche, dernierEchange) ; les phases sont lues par le même chargement que la frise
// (phasesChargement.js → sourcesPhases.mjs), pour la seule mission montrée.
// Projet fiche-client-salesforce, tâche 3 : onglet « Dossier », onglet par défaut (OngletDossierFiche : missions empilées,
// Informations de la mission modifiables sur place, Financement à partir de la phase Achat, Tâches de l'étape). Les
// phases sont lues pour toutes les missions du client (même chargement groupé que la frise).
// Projet fiche-client-salesforce, tâche 5 : onglet « Biens » (OngletBiensFiche) après Dossier : biens proposés au client
// par statut, avis du client, date de visite, raison du refus ; écriture partagée avec la mission (propositionsEcriture.js).
// Projet fiche-client-salesforce, tâche 6 : onglet « Documents » (OngletDocumentsFiche) après Biens : pièces et documents
// de chaque mission par catégorie avec l'acte authentique (acteSigneVue), pièces suivies du client (FicheDocuments, déménagé),
// pièces demandées dans l'espace client et dépôts, fichiers Drive. L'ancien onglet « Patrimoine & documents » devient
// « Patrimoine » (FichePatrimoine seul) en attendant l'onglet Profil (tâche 7).
// Projet fiche-client-salesforce, tâche 4 : colonne de droite de la maquette B (FicheColonneActivite) en deux onglets,
// « Activité » (saisie d'un échange en une fois, À venir, Passé) et « Historique » (tout l'historique, filtres, journal
// système, jalons) ; l'ancien onglet « Activité » des onglets du bas y est absorbé (ses clés ouvrent « Historique »).
// Projet fiche-client-salesforce, tâche 7 : onglets Dossier · Biens · Documents · Profil. « Profil » (OngletProfilFiche) :
// profil investisseur (mêmes budget / apport / capacité d'emprunt que l'en-tête), validation par le conseiller, puis le
// patrimoine (ancien onglet « Patrimoine »). L'onglet « Suivi » est retiré : son contenu est dans Dossier — formulaire
// « Nouvelle mission », étude patrimoniale sans mission et préconisations (FicheMissions sans ses cartes, `sansCartes`),
// lecture des étapes dans chaque mission empilée, puis les blocs de relation client (commentaire général et état du
// dossier, opportunités, propositions envoyées, sans réponse, messages, récapitulatif hebdomadaire, Rénovation).
// Anciennes clés : « ensemble » / « missions » → Dossier ; « patrimoine » / « patrimoine_documents » → Profil.
// Tâche 3 (simplification-crm) : colonne de droite permanente « À faire & activité » (FicheColonneActivite : saisie rapide, prochaines actions,
// activité récente) à côté des onglets Suivi et Patrimoine & documents ; sous ~1100 px elle passe sous le contenu.
// Patrimoine et Documents s'ouvrent dans un panneau latéral sur place (PanneauLateral) au lieu de changer d'onglet ;
// à la fermeture du panneau, la fiche est relue (rafraichir). « ＋ Note » place le curseur dans la saisie rapide.
//
// Les données existantes ne sont jamais réécrites silencieusement : la checklist de pièces reste dans
// invest_clients.strategie_data, les préconisations dans le dossier de structuration, les tâches dans invest_mission_actions.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { clientStrategy } from "../_shared";
import { ONGLETS_CLIENT, cibleOnglet, construireClient } from "./crmV2Vue";
import { construireMissions, completudePatrimoine, syntheseDocuments, actionsAFaire, etatDossier, piecesEtude, bandeauClient } from "./ficheOffres";
import AccesPortail, { ROLES_GESTIONNAIRES } from "./AccesPortail";
import ApercuClient from "./ApercuClient";
import DemandeTelephoneClient from "./DemandeTelephoneClient";
import { peutVoirCommeClient } from "../../Portail/apercuVue";
import FicheEntete from "./FicheEntete";
import OngletDossierFiche from "./OngletDossierFiche";
import OngletBiensFiche from "./OngletBiensFiche";
import OngletDocumentsFiche from "./OngletDocumentsFiche";
import OngletProfilFiche from "./OngletProfilFiche";
import FicheEnsemble from "./FicheEnsemble";
import FicheMissions from "./FicheMissions";
import FichePatrimoine from "./FichePatrimoine";
import FicheDocuments from "./FicheDocuments";
import FicheColonneActivite from "./FicheColonneActivite";
import { ETUDE } from "./MissionPleinePage";
import CarteOpportunitesCrm from "../opportunites/CarteOpportunitesCrm";
import PropositionsEnvoyeesClient from "./PropositionsEnvoyeesClient";
import SansReponseClient from "./SansReponseClient";
import MessagesClient from "./MessagesClient";
import RecapHebdoClient from "./RecapHebdoClient";
import PretPortailClient from "./PretPortailClient";
import RelanceClient from "./RelanceClient";
import { pilotageDossier } from "../dossiers/pilotage";
import { enTeteFiche, cheminFiche, dernierEchange, dossierDeLaFiche, ligneDuDossier, autresMissionsTexte, historiqueFiche } from "./ficheClientVue";
import { chargerSourcesPhases } from "./phasesChargement";
import { donneesPhasesParDossier } from "./sourcesPhases";
import { STATUTS_CLOTURABLES } from "./clotureDossier";
import { FilAriane, Onglets, SectionBloc, Carte, Discret, Vide, PanneauLateral, aujourdhuiIso, ROUGE } from "./ui";
// Passerelles Invest ↔ Rénovation (lot 1) : bloc « Rénovation », monté seulement si l'interrupteur des Réglages est actif.
import { usePasserellesActives } from "../../Passerelles/passerellesDonnees.js";
import BlocRenovationInvest from "../../Passerelles/BlocRenovationInvest.jsx";

// Deux colonnes (contenu · « À faire & activité ») ; une seule sous 1100 px, la colonne de droite passant sous le contenu.
const CSS_FICHE = `
  .fiche-grille{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,380px);gap:20px;align-items:start}
  .fiche-centre,.fiche-colonne{min-width:0}
  .fiche-colonne{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow-y:auto}
  @media (max-width:1100px){.fiche-grille{grid-template-columns:minmax(0,1fr)}.fiche-colonne{position:static;max-height:none;overflow:visible}}
`;

const TABLES_2C = ["invest_personnes", "invest_postes_financiers", "invest_engagements", "invest_actifs_patrimoniaux", "invest_structures"];

export default function FicheClientV2({ clientId, ongletInitial, profil, T, onRetour, onOuvrirMission: ouvrirMissionCrm, renderModifierClient, peutOpportunites = false, telephone = false, noteAOuvrir = null, missionEnAvant = null, actionEnAvant = null }) {
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState("");
  // Onglet affiché + bloc où se placer (ancienne clé « patrimoine » → onglet Patrimoine, bloc Patrimoine).
  const [onglet, setOnglet] = useState(() => cibleOnglet(ongletInitial).onglet);
  const [ancre, setAncre] = useState(() => (cibleOnglet(ongletInitial).ancre ? { cle: cibleOnglet(ongletInitial).ancre, n: 0 } : null));
  // Onglet de la colonne de droite : "activite" | "historique" (anciennes clés « activite » / « historique » → Historique).
  const [colonne, setColonne] = useState(() => cibleOnglet(ongletInitial).colonne || "activite");
  const [rev, setRev] = useState(0);
  const [modifie, setModifie] = useState(false);
  const [portailOuvert, setPortailOuvert] = useState(false);
  const [apercu, setApercu] = useState(false);          // « Voir comme le client » (administrateurs)
  const [journal, setJournal] = useState(false);          // « ••• → Journal système » : événements techniques visibles
  const [signalNote, setSignalNote] = useState(0);
  const [signalNouvelle, setSignalNouvelle] = useState(0);
  // Panneau latéral ouvert sur place : "patrimoine" | "documents" | null. Fermeture → la fiche est relue.
  const [panneau, setPanneau] = useState(null);
  const fermerPanneau = useCallback(() => { setPanneau(null); setRev((x) => x + 1); }, []);
  // Pièces déposées / parties envoyées par le client depuis son espace, à vérifier.
  // Nombre lu, ou null si la lecture a échoué : « illisible » ne doit jamais s'afficher comme « 0 ».
  const [depotsClient, setDepotsClient] = useState(0);
  const [reponsesClient, setReponsesClient] = useState(0);
  // Nouveau téléphone saisi par le client, en attente de validation : tableau, ou null si illisible.
  const [demandesTel, setDemandesTel] = useState([]);
  const [portail, setPortail] = useState(null);           // "actif" | "non_active" | null (illisible ou non autorisé)
  const aujourdhui = aujourdhuiIso();
  const gestionnaire = ROLES_GESTIONNAIRES.includes(profil?.role);
  const admin = peutVoirCommeClient(profil);
  const passerellesActives = usePasserellesActives(profil);
  // Mission montrée dans l'en-tête (choisie dans la liste quand le client a plusieurs missions en cours).
  const [missionChoisie, setMissionChoisie] = useState(null);
  // Phases (jalons) de la mission montrée : { erreurs, parDossier } ; null = pas encore lues.
  const [phasesFiche, setPhasesFiche] = useState(null);

  const onOuvrirMission = (dossierId) => ouvrirMissionCrm?.(dossierId);
  const onOuvrirEtude = () => ouvrirMissionCrm?.(ETUDE);
  // Toute navigation interne passe par cibleOnglet : les anciennes clés restent valables (missions, patrimoine, documents…).
  const allerA = (cle) => { const c = cibleOnglet(cle); setOnglet(c.onglet); if (c.colonne) setColonne(c.colonne); setAncre(c.ancre ? { cle: c.ancre, n: Date.now() } : null); };
  // « Nouvelle mission » : le formulaire s'ouvre en haut de l'onglet Dossier (tâche 7 : ancienne clé « missions » → Dossier).
  const onNouvelleMission = () => { setSignalNouvelle((n) => n + 1); allerA("missions"); };
  // « Compléter », « Demander », tuiles Patrimoine / Documents : panneau latéral sur place. Déjà dans l'onglet qui
  // montre ce bloc (Patrimoine, ou Documents depuis la tâche 6), on s'y place simplement (pas de second exemplaire en panneau).
  const ouvrirPanneau = (cle) => (cibleOnglet(cle).onglet === onglet ? allerA(cle) : setPanneau(cle));

  const charger = useCallback(async () => {
    const [rc, rd, ru, rt, rn, rv, rs, ra, ...r2c] = await Promise.all([
      supabase.from("invest_clients").select("*").eq("id", clientId).single(),
      supabase.from("invest_dossiers").select("*").eq("client_id", clientId).order("created_at", { ascending: false }),
      supabase.from("utilisateurs").select("id,nom,email,actif"),
      supabase.from("invest_mission_actions").select("id,client_id,dossier_id,etape,action_title,status,due_date,responsable").eq("client_id", clientId),
      supabase.from("invest_notes").select("*").eq("client_id", clientId).order("date", { ascending: false }),
      supabase.from("invest_dossier_evenements").select("id,ordre,survenu_le,type,resume,auteur_libelle,dossier_id").eq("client_id", clientId)
        .order("survenu_le", { ascending: false }).order("ordre", { ascending: false }).limit(300),
      supabase.from("invest_structuration_patrimoniale").select("id,client_id,donnees,updated_at").eq("client_id", clientId).order("updated_at", { ascending: false }).limit(1),
      supabase.from("invest_dossier_acquisitions").select("*").eq("client_id", clientId),
      ...TABLES_2C.map((t) => supabase.from(t).select("*").eq("client_id", clientId)),
    ]);
    if (rc.error) { setErreur(rc.error.message); return; }
    // Lecture impossible : null (affiché « lecture impossible »), jamais 0 — une impossibilité reste visible.
    supabase.from("invest_portail_reponses").select("id").eq("client_id", clientId).eq("statut", "soumis").neq("section", "telephone").then((r) => setReponsesClient(r.error ? null : (r.data || []).length));
    supabase.from("invest_portail_reponses").select("id,donnees,soumis_le").eq("client_id", clientId).eq("section", "telephone").eq("statut", "soumis").then((r) => setDemandesTel(r.error ? null : (r.data || [])));
    supabase.from("invest_portail_depots").select("id").eq("client_id", clientId).eq("statut", "a_verifier").then((r) => setDepotsClient(r.error ? null : (r.data || []).length));
    if (gestionnaire) {
      supabase.from("invest_portail_comptes").select("statut").eq("client_id", clientId).then((r) => setPortail(r.error ? null : (r.data || []).some((l) => l.statut === "actif") ? "actif" : "non_active"));
    }
    const dossiers = rd.data || [];
    const re = dossiers.length
      ? await supabase.from("invest_dossier_etapes").select("*").in("dossier_id", dossiers.map((d) => d.id)).is("operation_id", null)
      : { data: [] };
    const manques = [rd.error, rt.error, rn.error, rv.error, rs.error, ra.error, re.error, ...r2c.map((r) => r.error)].filter(Boolean).map((e) => e.message);
    setDonnees({ client: rc.data, dossiers, utilisateurs: ru.data || [], taches: rt.data || [], notes: rn.data || [], evenements: rv.data || [], etapes: re.data || [],
      structuration: rs.data?.[0] || null, acquisitions: ra.data || [],
      collecte: Object.fromEntries(TABLES_2C.map((t, i) => [t, r2c[i].data || []])), lectureIncomplete: manques.join(" · "), dossiersIllisibles: !!(rd.error || re.error), structurationIllisible: !!rs.error, notesIllisibles: !!rn.error,
      patrimoineIllisible: r2c.some((r) => !!r.error) });
  }, [clientId, rev, gestionnaire]);
  useEffect(() => { charger(); }, [charger]);
  const pret = !!donnees;
  useEffect(() => {
    if (!ancre || !pret) return;
    const el = typeof document !== "undefined" ? document.getElementById(`fiche-${ancre.cle}`) : null;
    if (el?.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [ancre, onglet, colonne, pret]);
  const rafraichir = () => setRev((x) => x + 1);
  // Arrivée depuis « Noter l'échange » d'une liste (téléphone) : une fois la fiche affichée, le curseur se place dans la
  // saisie de note existante, comme après « ＋ Note ».
  useEffect(() => { if (pret && noteAOuvrir) setSignalNote((n) => n + 1); }, [pret, noteAOuvrir]);

  const telephoneAVerifier = demandesTel === null ? null : demandesTel.length;
  // Mission de l'en-tête : choisie, sinon mise en avant (clic CRM / notification), sinon la plus récente en cours.
  const enAvantFiche = missionChoisie || missionEnAvant || (actionEnAvant && donnees ? donnees.taches.find((t) => t.id === actionEnAvant)?.dossier_id ?? null : null);
  const choixFiche = useMemo(() => (donnees ? dossierDeLaFiche({ dossiers: donnees.dossiers, enAvant: enAvantFiche }, aujourdhui) : null), [donnees, enAvantFiche, aujourdhui]);
  const dossierFiche = choixFiche?.dossier ?? null;
  // Même lecture groupée et même regroupement que la frise du CRM, pour TOUTES les missions du client (tâche 3 : l'onglet
  // Dossier montre la phase, le financement et les jalons de chacune) — toujours 8 requêtes, jamais une par mission.
  // Relue à chaque rechargement : un financement enregistré est relu ici, et phasesCrm coche les jalons.
  useEffect(() => {
    if (!donnees || !donnees.dossiers.length) return undefined;
    let actif = true;
    chargerSourcesPhases(donnees.dossiers).then(({ erreurs, sources }) => {
      if (actif) setPhasesFiche({ erreurs, parDossier: donneesPhasesParDossier({ dossiers: donnees.dossiers, etapes: donnees.etapes, sources }) });
    });
    return () => { actif = false; };
  }, [donnees]);
  const vue = useMemo(() => donnees ? construireClient({ ...donnees, aujourdhui }) : null, [donnees, aujourdhui]);
  const modele = useMemo(() => {
    if (!donnees || !vue) return null;
    const strat = clientStrategy(donnees.client);
    const missions = construireMissions({ vue, dossiers: donnees.dossiers, etapes: donnees.etapes, acquisitions: donnees.acquisitions, structuration: donnees.structuration, client: donnees.client, aujourdhui });
    const docs = syntheseDocuments(strat.documents_checklist || {}, strat.documents_demandes || {});
    const completude = completudePatrimoine(donnees.collecte, donnees.structuration?.donnees);
    const ouverts = new Set(donnees.dossiers.filter((d) => ["ouvert", "actif", "suspendu"].includes(d.statut)).map((d) => d.id));
    const actions = actionsAFaire({ missions: missions.enCours, taches: donnees.taches.filter((t) => !t.dossier_id || ouverts.has(t.dossier_id)), dossiers: donnees.dossiers,
      documents: docs, patrimoine: completude, donnees: donnees.structuration?.donnees, aVerifier: { depots: depotsClient, reponses: reponsesClient, telephone: telephoneAVerifier }, aujourdhui });
    const etat = etatDossier({ patrimoine: completude, documents: docs, portail, missions: missions.enCours, client: donnees.client, depotsAVerifier: depotsClient, reponsesAVerifier: reponsesClient, telephoneAVerifier });
    const bandeau = bandeauClient({ entete: vue.entete, client: donnees.client, missions: missions.enCours, actions, illisible: donnees.dossiersIllisibles });
    // En-tête maquette B : ligne d'avancement de la mission montrée (lignesAvancement), puis carte de la frise.
    const ligne = choixFiche?.enCours ? ligneDuDossier({ dossier: choixFiche.dossier, client: donnees.client, etapes: donnees.etapes, taches: donnees.taches, utilisateurs: donnees.utilisateurs }, aujourdhui) : null;
    const tete = enTeteFiche({ client: donnees.client, ligne, structuration: donnees.structuration, phases: phasesFiche, illisible: donnees.dossiersIllisibles }, aujourdhui);
    const chemin = choixFiche?.dossier ? cheminFiche({ dossier: choixFiche.dossier, phases: phasesFiche, aujourdhui })
      : (() => { const v = cheminFiche({ dossier: null }); return { ...v, etat: "hors_frise", phases: v.phases.map((p) => ({ ...p, etat: "a_venir" })), raison: "aucune mission", boutonAbsent: "aucune mission : rien à cocher" }; })();
    // Notes illisibles : « lecture impossible », jamais « aucun échange noté ».
    const echange = dernierEchange(donnees.notesIllisibles ? null : donnees.notes, donnees.client?.id ?? clientId);
    // Historique de la colonne : notes + événements des missions + jalons atteints (mêmes jalons que le chemin des phases).
    const historique = historiqueFiche({ historique: vue.historique, dossiers: donnees.dossiers, phases: phasesFiche });
    return { missions, docs, completude, actions, etat, bandeau, tete, chemin, echange, historique, piecesEtude: piecesEtude(donnees.structuration?.donnees) };
  }, [donnees, vue, depotsClient, reponsesClient, telephoneAVerifier, portail, aujourdhui, choixFiche, phasesFiche, clientId]);

  if (erreur) return (<><FilAriane T={T} elements={[{ libelle: "CRM", onClick: onRetour }, { libelle: "Client" }]} /><Vide T={T} titre="Client illisible" texte={erreur} /></>);
  if (!vue || !modele) return (<><FilAriane T={T} elements={[{ libelle: "CRM", onClick: onRetour }, { libelle: "Client" }]} /><Discret T={T}>Chargement du client…</Discret></>);

  const e = vue.entete;
  const client = donnees.client;
  const entete = { ...e, nom: [String(client.nom || "").toUpperCase(), client.prenom].filter(Boolean).join(" ") || e.nom };
  const dossierEnCours = donnees.dossiers.find((d) => ["ouvert", "actif", "suspendu"].includes(d.statut)) || null;
  const illisible = donnees.dossiersIllisibles;
  // Étape où ranger une relance datée : l'étape en cours de la mission (même repli que « ＋ Action » de la mission).
  const etapeRelance = (dossierEnCours && pilotageDossier({ dossier: dossierEnCours, etapes: donnees.etapes, taches: donnees.taches, utilisateurs: donnees.utilisateurs, aujourdhui })?.principale?.etape) || "signature";
  // Mission mise en avant : celle du dossier cliqué dans le tableau, sinon celle de l'action d'une notification (lue dans les tâches déjà chargées).
  const enAvant = missionEnAvant || (actionEnAvant ? donnees.taches.find((t) => t.id === actionEnAvant)?.dossier_id ?? null : null);
  const etude = donnees.structuration ? modele.piecesEtude : null;

  // Identifiant utilisateur du conseiller connecté (trace des gestes), lu comme le panneau « Faire le point » de la frise.
  const monId = donnees.utilisateurs.find((u) => String(u.email || "").trim().toLowerCase() === String(profil?.email || "").trim().toLowerCase())?.id || "";
  const missionsEnCoursFiche = donnees.dossiers.filter((d) => choixFiche?.enCoursIds.includes(d.id)).map((d) => ({ id: d.id, reference: d.reference || "sans référence", libelle: d.libelle || null }));
  const menu = [
    { cle: "nouvelle", libelle: "＋ Nouvelle mission", onClick: onNouvelleMission },
    { cle: "note", libelle: "＋ Note", onClick: () => { setColonne("activite"); setSignalNote((n) => n + 1); } },
    dossierFiche && STATUTS_CLOTURABLES.includes(dossierFiche.statut) && { cle: "cloturer", libelle: "Clôturer le dossier (projet terminé, client renonce, projet abandonné…)" },
    renderModifierClient && { cle: "modifier", libelle: "Modifier le client", onClick: () => setModifie(true) },
    gestionnaire && { cle: "portail", libelle: "Gérer l'accès au portail", onClick: () => setPortailOuvert(true) },
    admin && { cle: "apercu", libelle: "Voir comme le client", onClick: () => setApercu(true) },
    { cle: "journal", libelle: "Journal système", onClick: () => { setJournal(true); allerA("historique"); } },
    { cle: "archiver", libelle: "Archiver le client", indisponible: "Pas encore disponible : demande une évolution de la base" },
  ].filter(Boolean);

  return (
    <>
      <FilAriane T={T} elements={[{ libelle: "CRM", onClick: onRetour }, { libelle: entete.nom }]} />
      <FicheEntete T={T} tete={modele.tete} chemin={modele.chemin} echange={modele.echange} bandeau={modele.bandeau} dossier={dossierFiche}
        missions={missionsEnCoursFiche} onChoisirMission={setMissionChoisie} autresTexte={autresMissionsTexte(choixFiche?.autresEnCours ?? 0)}
        actionsMenu={menu} profil={profil} monId={monId} aujourdhui={aujourdhui} onChange={rafraichir} />
      {/* Téléphone : relance datée (une action + une date), rangée dans les actions de la mission en cours (invest-mobile, 4c). */}
      {telephone && <RelanceClient T={T} client={client} profil={profil} dossier={dossierEnCours} etape={etapeRelance} illisible={illisible} aujourdhui={aujourdhui} onCree={rafraichir} />}
      {/* Liste de contrôle « Prêt pour le portail » (projet lancement-portail-client, tâche 1) : bureau seulement, lecture seule. */}
      <PretPortailClient T={T} clientId={clientId} profil={profil} aujourdhui={aujourdhui} rev={rev} />
      {/* Tâche 4 (completion-avancement) : client avec mission → pas de saisie de l'ancienne prochaine action, renvoi vers « Faire le point ». */}
      {modifie && renderModifierClient && renderModifierClient({ client, missionsEnCours: illisible ? null : modele.missions.enCours, onFerme: () => setModifie(false), onSauve: () => { setModifie(false); rafraichir(); },
        onFaireLePoint: (dossierId) => { setModifie(false); onOuvrirMission(dossierId); } })}
      {portailOuvert && gestionnaire && (
        <Carte T={T} style={{ marginBottom: 14 }}>
          <AccesPortail T={T} client={client} profil={profil} />
          <button className="inv-btn inv-btn-sm" onClick={() => setPortailOuvert(false)}>Fermer</button>
        </Carte>
      )}
      <DemandeTelephoneClient T={T} demandes={demandesTel} telephoneActuel={client.telephone} onTraite={rafraichir} />
      {apercu && admin && <ApercuClient T={T} client={client} onFermer={() => setApercu(false)} />}
      <Onglets T={T} compact onglets={ONGLETS_CLIENT} actif={onglet} onChange={allerA} />
      {donnees.lectureIncomplete && <Discret T={T} style={{ color: ROUGE, marginBottom: 14 }}>Lecture incomplète : {donnees.lectureIncomplete}</Discret>}

      <style>{CSS_FICHE}</style>
      <div className="fiche-grille">
      <div className="fiche-centre">
      {/* Dossier (tâche 3, onglet par défaut) : en haut, formulaire « Nouvelle mission », étude patrimoniale sans mission et
          préconisations (repris de l'ancien Suivi, tâche 7) ; puis missions empilées, Informations · Financement · Tâches ·
          Étapes et résumé de la mission ; enfin la relation avec le client (blocs de l'ancien Suivi, à l'identique). */}
      {onglet === "dossier" && (
        <div id="fiche-missions" style={{ scrollMarginTop: 12 }}>
          <FicheMissions key={signalNouvelle} T={T} vue={vue} donnees={donnees} cartes={modele.missions.enCours} structuration={donnees.structuration} profil={profil} illisible={illisible}
            ouvrirNouvelle={signalNouvelle > 0} onOuvrirMission={onOuvrirMission} onOuvrirEtude={onOuvrirEtude} onCree={onOuvrirMission} onChange={rafraichir}
            missionEnAvant={enAvant} sansCartes />
        </div>
      )}
      {onglet === "dossier" && (
        <OngletDossierFiche T={T} donnees={donnees} phases={phasesFiche} profil={profil} aujourdhui={aujourdhui} missionEnAvant={enAvant} illisible={illisible}
          cartes={modele.missions.enCours} onChange={rafraichir} onOuvrirMission={onOuvrirMission} onNouvelleMission={onNouvelleMission} />
      )}
      {onglet === "dossier" && (
        <div id="fiche-relation" data-relation-client="oui" style={{ scrollMarginTop: 12, marginTop: 18 }}>
          <FicheEnsemble T={T} clientId={clientId} commentaire={donnees.client?.notes_rapides} etat={modele.etat}
            onPanneau={ouvrirPanneau} onVoirMissions={() => allerA("missions")} onChange={rafraichir} />
          {peutOpportunites && (
            <SectionBloc T={T} titre="Opportunités">
              <Carte T={T}><CarteOpportunitesCrm T={T} personne={{ type: "client", id: clientId }} profil={profil} onChange={rafraichir} /></Carte>
            </SectionBloc>
          )}
          {/* Propositions envoyées dans l'espace client et réponse du client (tâche 10) : même vue que la fiche opportunité. */}
          <PropositionsEnvoyeesClient T={T} clientId={clientId} rev={rev} />
          {/* Propositions restées sans réponse : relance, responsable d'équipe prévenu, « Confier à un autre conseiller » (tâche 11b). */}
          <SansReponseClient T={T} clientId={clientId} rev={rev} onChange={rafraichir} />
          {/* Fil de messages avec le client dans son espace (tâche 12) : lecture, réponse, « marquer comme lus ». */}
          <MessagesClient T={T} clientId={clientId} utilisateurs={donnees.utilisateurs} rev={rev} />
          {/* Récapitulatif hebdomadaire par e-mail (tâche 14) : dernier récapitulatif envoyé, ou pourquoi il n'est pas parti. */}
          <RecapHebdoClient T={T} clientId={clientId} accesPortail={portail} rev={rev} />
          {passerellesActives && (
            <SectionBloc T={T} titre="Rénovation">
              <Carte T={T}><BlocRenovationInvest T={T} client={client} /></Carte>
            </SectionBloc>
          )}
        </div>
      )}
      {/* Biens (tâche 5) : biens proposés au client, par statut ; statut, date de visite, avis du client et raison du refus
          modifiables sur place. Après un enregistrement la fiche est relue (le jalon « Visites » vient du module des phases). */}
      {onglet === "biens" && (
        <OngletBiensFiche T={T} clientId={clientId} dossiers={illisible ? null : donnees.dossiers} aujourdhui={aujourdhui} rev={rev} onChange={rafraichir} />
      )}
      {/* Documents (tâche 6) : toutes les pièces du client. Téléverser, ouvrir, changer un statut, partager : gestes
          existants (DocumentsMission sans ses suppressions, FicheDocuments). Après un enregistrement la fiche est relue. */}
      {onglet === "documents" && (
        <OngletDocumentsFiche T={T} client={client} dossiers={illisible ? null : donnees.dossiers} structuration={donnees.structuration}
          structurationIllisible={donnees.structurationIllisible} profil={profil} depotsClient={depotsClient} etude={etude}
          aujourdhui={aujourdhui} rev={rev} onChange={rafraichir} onOuvrirEtude={onOuvrirEtude} />
      )}
      {/* Profil (tâche 7) : profil investisseur (même budget / apport / capacité que l'en-tête), validation, puis le patrimoine
          (ancien onglet « Patrimoine », repris tel quel ; ancienne clé « patrimoine » → bloc Patrimoine de cet onglet). */}
      {onglet === "profil" && (
        <OngletProfilFiche T={T} client={client} structuration={donnees.structuration} structurationIllisible={donnees.structurationIllisible} vue={vue}
          completude={modele.completude} personnes={donnees.collecte.invest_personnes} patrimoineIllisible={donnees.patrimoineIllisible}
          utilisateurs={donnees.utilisateurs} monId={monId} dossierEnCours={dossierEnCours} onChange={rafraichir} onNouvelleMission={onNouvelleMission} onOuvrirEtude={onOuvrirEtude} />
      )}
      </div>
      {/* Colonne de droite « Activité · Historique » (maquette B), à côté de tous les onglets. La saisie d'un échange écrit
          la prochaine action sur la mission montrée dans l'en-tête ; après l'enregistrement la fiche est relue. */}
      <aside className="fiche-colonne" aria-label="Activité et historique">
        <FicheColonneActivite T={T} client={client} profil={profil} actions={modele.actions} illisible={illisible}
          notes={donnees.notes} notesIllisibles={donnees.notesIllisibles} historique={modele.historique} aujourdhui={aujourdhui}
          mission={{ dossier: choixFiche?.enCours ? dossierFiche : null, etapes: donnees.etapes, taches: donnees.taches, utilisateurs: donnees.utilisateurs, illisible }}
          vue={colonne} onVue={setColonne} journal={journal} onJournal={setJournal} signalNote={signalNote} typeNote={noteAOuvrir}
          onAjoute={rafraichir} onOuvrirMission={onOuvrirMission} onOuvrirEtude={onOuvrirEtude} onPanneau={ouvrirPanneau} onChange={rafraichir} />
      </aside>
      </div>

      {/* Panneaux latéraux ouverts sur place depuis l'onglet Dossier (Compléter, Demander, tuiles Patrimoine / Documents). */}
      {panneau === "patrimoine" && (
        <PanneauLateral T={T} titre="Patrimoine du client" onFermer={fermerPanneau}>
          <FichePatrimoine T={T} client={client} vue={vue} completude={modele.completude} dossierEnCours={dossierEnCours} onNouvelleMission={() => { fermerPanneau(); onNouvelleMission(); }} />
        </PanneauLateral>
      )}
      {panneau === "documents" && (
        <PanneauLateral T={T} titre="Documents du client" onFermer={fermerPanneau}>
          <FicheDocuments T={T} client={client} profil={profil} depotsClient={depotsClient} etude={etude} onChange={rafraichir} onOuvrirEtude={onOuvrirEtude} />
        </PanneauLateral>
      )}
    </>
  );
}
