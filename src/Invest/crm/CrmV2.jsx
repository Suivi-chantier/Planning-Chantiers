// src/Invest/crm/CrmV2.jsx — CRM V2 (Chantier V2-01, refonte UX du 01/10/2026).
//
// Outil de PILOTAGE du portefeuille, pas une fiche : quatre vues compactes, mêmes données.
//   Frise & cartes      (vue d'arrivée, projet crm-frise-cartes tâche 3) voir plus bas ; le dernier choix de vue du
//                       conseiller est retenu dans le navigateur (vueInitiale, crmPresentation.mjs)
//   Avancement          une ligne par dossier : barre de progression compacte, étape en cours, « Où en est-on » ;
//                       un clic sur la ligne la déplie sur place (chemin de la mission + étape ouverte en ligne, tâche 8 simplification-crm)
//   Synthèse            une ligne par client : budget, besoin, étape, dernier commentaire, prochaine action
//   Actions & planning  qui fait quoi, quand (en retard, aujourd'hui, 7 j, 30 j, sans échéance)
//   Archives            (projet crm-frise-4-phases, tâche 4) dossiers clos et abandonnés, à part de la frise : motif, date de
//                       clôture, phase atteinte, acte, « Rouvrir le dossier » (CrmArchive, clotureDossier.mjs)
//   Frise & cartes      (projet crm-frise-cartes ; 4 phases depuis crm-frise-4-phases, tâche 3) une colonne par phase
//                       (Mission & stratégie, Recherche, Achat, Suivi) et une carte par dossier en cours, les plus urgentes
//                       d'abord ; mêmes lignes et mêmes filtres que l'Avancement (friseCartes.mjs)
// Style Rénovation (tâche 8 du projet refonte-invest-audit) : bandeau, six tuiles, UNE barre d'outils pour les
// trois vues (CrmBarreOutils). Les filtres vivent ici et sont partagés par l'Avancement et la Synthèse.
// Fiche client d'abord (tâche 9 simplification-crm) : tout clic sur un dossier ou une action ouvre la page Client
// (FicheClientV2, onglet Suivi) avec la mission concernée mise en avant (`missionEnAvant` : carte dépliée d'office,
// écran qui défile jusqu'à elle). La mission en pleine page (MissionPleinePage : fil d'Ariane CRM › Client › Mission)
// ne s'ouvre plus que depuis la fiche (« Voir la mission complète »). Écrans : crm | lancement | client | mission.
//
// Une information = un emplacement : l'alerte dit POURQUOI, l'échéance dit QUAND, la balle dit
// QUI. Couleurs : rouge = retard ou blocage, orange = à faire bientôt, violet = attente client.
// Calculs : crmV2Vue.mjs et avancementVue.mjs (qui lisent pilotage.mjs). Aucune écriture ici : l'édition d'une
// étape se fait dans CrmEtapePanneau (même contenu que l'étape de la mission), affiché en ligne sous le dossier déplié
// de l'Avancement — plus de panneau latéral. Après une modification, tout est relu (charger).
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { readNavTarget } from "../_shared";
import FicheClientV2 from "./FicheClientV2";
import MissionPleinePage, { ETUDE } from "./MissionPleinePage";
import { VUES_CRM, planningActions, nomClient } from "./crmV2Vue";
import { lignesAvancement, syntheseClients, filtrerAvancement, filtrerSynthese, compteursSynthese, KPI_SYNTHESE, SEUIL_INACTIVITE_DEFAUT } from "./avancementVue";
import CrmSynthese, { bornesBudget } from "./CrmSynthese";
import CrmBarreOutils, { CSS_BARRE } from "./CrmBarreOutils.jsx";
import { Users, UserCheck, Search, PauseCircle, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";
import { MARQUE } from "../../constants";
import { BandeauAccueil, TuileChiffre } from "../styleRenovation.jsx";
import {
  vueInitiale, vueDemandeeParCible, CLE_VUE_MEMORISEE, FOND_LIGNE_ALTERNEE, FOND_LIGNE_SURVOL, vuesOrdonnees, compteurOngletPlanning, EXPLICATIONS_TUILES, TONS_TUILES, valeursTuiles, COLONNES_PAR_DEFAUT,
} from "./crmPresentation.mjs";
import CrmAvancement from "./CrmAvancement";
import CrmFriseCartes from "./CrmFriseCartes";
import CrmArchive from "./CrmArchive";
import { dossiersArchives } from "./clotureDossier";
import { chargerSourcesPhases } from "./phasesChargement";
import { donneesPhasesParDossier } from "./sourcesPhases";
import { STATUTS_DOSSIER_NON_CLOS } from "../dossiers/parcours.mjs";
import CrmProspectsProspection from "./CrmProspectsProspection";
import PreparationLancement from "./PreparationLancement";
import { estUtilisateurCourant } from "../annuaire.mjs";
import { useIsMobile } from "../../hooks";
import { Discret, Vide, dateFr, aujourdhuiIso, ROUGE, ORANGE, GRIS } from "./ui";

const VIOLET = "#7c3aed";
const TON = { rouge: ROUGE, orange: ORANGE, violet: VIOLET, neutre: GRIS };
const ICONES_TUILES = { tous: Users, actifs: UserCheck, recherche: Search, attente: PauseCircle, termines: CheckCircle2, retard: AlertTriangle };
const FILTRES_VIDES = { q: "", conseiller: "", etape: "", tranche: "", alerte: "", statutClient: "", recherche: "", statutProjet: "", termines: false, kpi: "tous" };
const FILTRES_PLANNING_VIDES = { conseiller: "", dossierId: "", clientId: "" };
const CSS = `
  .crm-v2{padding:14px 20px 40px;max-width:1760px;margin:0 auto}
  .crm-tuiles{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;margin:14px 0}
  .crm-lig{display:grid;gap:12px;align-items:center;padding:9px 12px;border-bottom:1px solid var(--crm-bord);font-size:13px;min-width:0}
  .crm-lig-alt{background:${FOND_LIGNE_ALTERNEE}}
  .crm-lig:hover{background:${FOND_LIGNE_SURVOL}}
  .crm-ent{display:grid;gap:12px;padding:0 12px 6px;font-size:10.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--crm-doux)}
  .crm-ent-bleu{background:${MARQUE.marine800};color:${MARQUE.creme};padding:10px 16px 10px 16px;font-size:10.5px}
  .crm-cel{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .crm-clic{cursor:pointer}
  .crm-av-bloc{border-bottom:1px solid var(--crm-bord);min-width:0}
  .crm-av-lig{display:grid;grid-template-columns:minmax(200px,1fr) minmax(220px,1.15fr) minmax(240px,1.25fr);gap:16px;align-items:center;padding:9px 12px 9px 9px;min-width:0;cursor:pointer}
  .crm-av-lig:hover{background:${FOND_LIGNE_SURVOL}}
  .crm-av-lig:focus-visible{outline:2px solid ${MARQUE.or500};outline-offset:-2px}
  .crm-av-detail{padding:4px 12px 14px 12px;min-width:0}
  @media (max-width:1100px){.crm-av-bloc{margin:8px 0;border:1px solid var(--crm-bord);border-radius:12px;overflow:hidden}.crm-av-lig{grid-template-columns:1fr;gap:8px;padding:12px 12px 12px 10px}}
  @media (max-width:1100px){.crm-ent{display:none}.crm-lig{grid-template-columns:1fr !important;gap:2px;padding:10px 12px}.crm-cel{white-space:normal}.crm-v2{padding:12px 12px 40px}.crm-tuiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
  @media (max-width:700px){.crm-tuiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}}
  /* Téléphone (invest-mobile, tâche 8) : tuiles sur 3 colonnes sans icône, pour que la liste arrive plus tôt ; boutons de vue à 40 px. */
  @media (max-width:767px){
    .crm-v2{padding:10px 10px 40px}
    .crm-tuiles{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:10px 0}
    .crm-tuiles > div{padding:8px 8px!important;gap:6px!important;min-width:0}
    .crm-tuiles > div > div:first-child:not(:last-child){display:none!important}
    .crm-barre-vues button{min-height:40px}
    .crm-mini{min-height:40px}
  }
  ${CSS_BARRE}
`;
// Dernier choix de vue retenu dans le navigateur (stockage local) ; navigation privée ou stockage bloqué : rien de retenu.
const lireVueMemorisee = () => { try { return localStorage.getItem(CLE_VUE_MEMORISEE); } catch { return null; } };
const memoriserVue = (v) => { try { localStorage.setItem(CLE_VUE_MEMORISEE, v); } catch { /* navigation privée */ } };
const Alerte = ({ ton, children, titre }) => (
  <span title={titre} style={{ fontSize: 11.5, fontWeight: 800, color: TON[ton], background: `${TON[ton]}14`, borderRadius: 6, padding: "2px 7px", whiteSpace: "nowrap" }}>{children}</span>
);

export default function CrmV2({ profil, T, initialFilter, onOuvrirProspect = null, onOpenStructuration, onOpenBien, renderNouveauClient, renderModifierClient, peutOpportunites = false }) {
  const [donnees, setDonnees] = useState(null);
  const [erreurs, setErreurs] = useState({});
  const [chargement, setChargement] = useState(true);
  // Vue d'arrivée : celle demandée par un lien / une notification, sinon le dernier choix retenu, sinon « Frise & cartes ».
  const [vue, setVue] = useState(() => vueInitiale({ demandee: vueDemandeeParCible(readNavTarget(initialFilter)), memorisee: lireVueMemorisee() }));
  const [filtres, setFiltres] = useState(FILTRES_VIDES);       // partagés par l'Avancement et la Synthèse
  const [mes, setMes] = useState(false);                        // « Mes dossiers »
  const [colonnes, setColonnes] = useState(COLONNES_PAR_DEFAUT); // colonnes facultatives de la Synthèse
  const [filtresPlanning, setFiltresPlanning] = useState(FILTRES_PLANNING_VIDES);
  const [seuil, setSeuil] = useState(SEUIL_INACTIVITE_DEFAUT);   // jours sans activité avant l'alerte « sans activité récente »
  const [message, setMessage] = useState("");
  const [ecran, setEcran] = useState({ type: "crm" });
  const [nouveauClient, setNouveauClient] = useState(false);
  const aujourdhui = aujourdhuiIso();
  // Téléphone (767 px, même seuil que la feuille d'Invest) : boutons d'appel sur les listes, relance datée sur la fiche.
  const telephone = useIsMobile();

  const charger = useCallback(async () => {
    setChargement(true);
    const [rc, rd, re, rt, ru, rn] = await Promise.all([
      supabase.from("invest_clients").select("id,nom,prenom,email,telephone,statut,conseiller,created_at,sujet_structuration,budget,strategie_data").order("nom"),
      supabase.from("invest_dossiers").select("id,client_id,reference,libelle,statut,type_mission,conseiller_id,date_ouverture,date_cloture,motif_cloture,created_at,date_reprise_prevue,motif_decalage,decale_le,statut_avant_decalage,repris_le"),
      supabase.from("invest_dossier_etapes").select("id,dossier_id,operation_id,etape,statut,balle,balle_utilisateur_id,balle_tiers_libelle,prochaine_action,echeance,date_debut,date_fin,commentaire,modifie_par_id,blocage_motif,bloquee_depuis,reprise_a_confirmer,updated_at").is("operation_id", null).limit(10000),
      supabase.from("invest_mission_actions").select("id,client_id,dossier_id,etape,action_title,status,due_date,responsable").limit(10000),
      supabase.from("utilisateurs").select("id,nom,email,actif"),
      supabase.from("invest_notes").select("id,client_id,type,date,created_at,contenu,auteur").order("created_at", { ascending: false }).limit(10000),
    ]);
    setErreurs({ clients: rc.error?.message, pilotage: (rd.error || re.error)?.message, actions: rt.error?.message, notes: rn.error?.message });
    setDonnees({ clients: rc.data || [], dossiers: rd.data || [], etapes: re.data || [], taches: rt.data || [], utilisateurs: ru.data || [], notes: rn.data || [],
      pilotageLisible: !rd.error && !re.error && !rt.error });
    setChargement(false);
  }, []);
  useEffect(() => { charger(); }, [charger]);

  // Phases de la frise (projet crm-frise-4-phases, tâche 3) : données des jalons de tous les dossiers en cours, lues en
  // 8 requêtes groupées (phasesChargement.js), seulement quand la vue « Frise & cartes » est affichée, et relues après
  // chaque rechargement. Les phases précédentes restent affichées pendant la relecture.
  const [phases, setPhases] = useState(null);
  useEffect(() => {
    if (vue !== "frise" || !donnees) return undefined;
    let actif = true;
    const ouverts = donnees.dossiers.filter((d) => STATUTS_DOSSIER_NON_CLOS.includes(d.statut));
    chargerSourcesPhases(ouverts).then(({ erreurs, sources }) => {
      if (actif) setPhases({ erreurs, parDossier: donneesPhasesParDossier({ dossiers: ouverts, etapes: donnees.etapes, sources }) });
    });
    return () => { actif = false; };
  }, [vue, donnees]);

  // Cibles de navigation (Dashboard, notifications ; PageInvest traduit aussi le lien direct ?crm_client=).
  useEffect(() => {
    const cible = readNavTarget(initialFilter);
    // L'ancien onglet « structuration » ouvre l'étude patrimoniale en pleine page.
    if ((cible.action === "open" || cible.action === "actions") && cible.id) {
      // Une notification d'action (actionId) met en avant, dans la fiche, la mission à laquelle l'action appartient.
      setEcran(initialFilter?.onglet === "structuration" ? { type: "mission", clientId: cible.id, dossierId: ETUDE } : { type: "client", clientId: cible.id, onglet: initialFilter?.onglet, actionEnAvant: cible.actionId || null });
    }
    else if (vueDemandeeParCible(cible)) { setVue(vueDemandeeParCible(cible)); setEcran({ type: "crm" }); } // filtre « statut » → Synthèse
  }, [initialFilter]);

  const estMoi = useCallback((nom) => estUtilisateurCourant(nom, profil), [profil]);
  // Une seule lecture, un seul calcul : la Synthèse et l'Avancement partent des mêmes lignes de dossier.
  const lignes = useMemo(() => donnees ? lignesAvancement({ ...donnees, aujourdhui, seuilInactivite: seuil }) : [], [donnees, aujourdhui, seuil]);
  const synthese = useMemo(() => donnees ? syntheseClients({ clients: donnees.clients, lignes, notes: donnees.notes, aujourdhui, seuilInactivite: seuil, pilotageLisible: donnees.pilotageLisible }) : [], [donnees, lignes, aujourdhui, seuil]);

  // Filtrage partagé : les tuiles comptent les clients du périmètre (Mes dossiers + filtres communs) ; chaque vue ajoute les siens.
  const maj = (k) => (e) => setFiltres((f) => ({ ...f, [k]: e.target.value }));
  const majPlanning = (k) => (e) => setFiltresPlanning((f) => ({ ...f, [k]: e.target.value }));
  const conseillers = useMemo(() => [...new Set([...lignes.map((l) => l.conseiller), ...synthese.map((l) => l.conseiller)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [lignes, synthese]);
  const statuts = useMemo(() => [...new Set(["Prospect", "Actif", "En attente", "En pause", "Inactif", "Terminé", ...synthese.map((l) => l.statutClient)])], [synthese]);
  const perimetre = useMemo(() => (mes ? synthese.filter((l) => estMoi(l.conseiller)) : synthese), [synthese, mes, estMoi]);
  const baseSynthese = useMemo(() => filtrerSynthese(perimetre, { ...filtres, ...bornesBudget(filtres.tranche), kpi: "tous" }), [perimetre, filtres]);
  const compteursClients = useMemo(() => compteursSynthese(baseSynthese), [baseSynthese]);
  const tuiles = valeursTuiles(donnees ? compteursClients : null, !!donnees?.pilotageLisible);
  const visiblesSynthese = useMemo(() => filtrerSynthese(baseSynthese, { kpi: filtres.kpi }), [baseSynthese, filtres.kpi]);
  const visiblesAvancement = useMemo(() => {
    const f = filtrerAvancement(lignes, { ...filtres, ...bornesBudget(filtres.tranche), enCoursSeulement: !filtres.termines && !filtres.statutProjet });
    return mes ? f.filter((l) => estMoi(l.conseiller)) : f;
  }, [lignes, filtres, mes, estMoi]);
  const planGlobal = useMemo(() => (donnees ? planningActions({ ...donnees, aujourdhui, filtres: {} }) : null), [donnees, aujourdhui]);
  const optionsPlanning = useMemo(() => donnees && planGlobal ? {
    conseillers: planGlobal.options.conseillers,
    missions: donnees.dossiers.filter((d) => ["ouvert", "actif", "suspendu"].includes(d.statut)).sort((a, b) => String(a.reference).localeCompare(String(b.reference))),
    clients: donnees.clients.filter((c) => donnees.taches.some((t) => t.client_id === c.id)).map((c) => ({ id: c.id, nom: nomClient(c) })).sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
  } : { conseillers: [], missions: [], clients: [] }, [donnees, planGlobal]);
  const actionsLisibles = !!donnees && !erreurs.actions;
  const compteursOnglets = { planning: compteurOngletPlanning(planGlobal?.enRetard.length, actionsLisibles) };
  const changerVue = (v) => {
    setVue(v);
    memoriserVue(v); // choix du conseiller retenu pour sa prochaine arrivée sur le CRM
    if ((v === "avancement" || v === "frise") && filtres.alerte === "pret") setFiltres((f) => ({ ...f, alerte: "" })); // « prêt pour un nouvel investissement » n'existe qu'en Synthèse
  };
  const filtresActifs = vue === "planning" ? Object.values(filtresPlanning).some(Boolean)
    : Object.entries(filtres).some(([k, v]) => v && !(k === "kpi" && v === "tous")) || mes || Object.values(colonnes).some(Boolean) || seuil !== SEUIL_INACTIVITE_DEFAUT;
  const reinit = () => {
    if (vue === "planning") { setFiltresPlanning(FILTRES_PLANNING_VIDES); return; }
    setFiltres(FILTRES_VIDES); setMes(false); setColonnes(COLONNES_PAR_DEFAUT); setSeuil(SEUIL_INACTIVITE_DEFAUT);
  };
  // « Frise & cartes » part des mêmes lignes filtrées que l'Avancement (mêmes filtres de la barre) ; les dossiers clos n'y sont jamais des cartes.
  const nombre = vue === "avancement" ? `${visiblesAvancement.length} dossier${visiblesAvancement.length > 1 ? "s" : ""}`
    : vue === "synthese" ? `${visiblesSynthese.length} client${visiblesSynthese.length > 1 ? "s" : ""}`
    : vue === "frise" ? (() => { const n = visiblesAvancement.filter((l) => l.enCours).length; return `${n} dossier${n > 1 ? "s" : ""} en cours`; })()
    : vue === "archive" && donnees ? (() => { const n = dossiersArchives(donnees.dossiers).length; return `${n} dossier${n > 1 ? "s" : ""} archivé${n > 1 ? "s" : ""}`; })() : "";

  const retourCrm = () => { setEcran({ type: "crm" }); charger(); };
  const ouvrirClient = (clientId, onglet) => setEcran({ type: "client", clientId, onglet });
  // Téléphone, après un appel / SMS / e-mail lancé depuis une liste : la fiche s'ouvre sur la saisie de note existante.
  const noterEchange = (clientId, typeNote) => setEcran({ type: "client", clientId, noteAOuvrir: typeNote || "commentaire" });
  // Tableau → fiche client, la mission du dossier cliqué mise en avant (dépliée d'office dans le Suivi). Jamais la mission directement.
  const ouvrirFicheMission = (clientId, dossierId) => setEcran({ type: "client", clientId, missionEnAvant: dossierId || null });
  // Depuis la fiche seulement : la mission (id de dossier, ou ETUDE pour l'étude patrimoniale) en pleine page.
  // `depuis` suit le parcours : une fiche client ouverte depuis la Préparation du lancement y ramène toujours.
  const ouvrirMissionPleinePage = (clientId, dossierId, depuis) => (dossierId ? setEcran({ type: "mission", clientId, dossierId, depuis }) : ouvrirClient(clientId));

  const cadre = (contenu) => (
    <div className="crm-v2" style={{ "--crm-bord": T.rowBorder || T.border, "--crm-survol": T.cardHover || "rgba(127,127,127,.06)", "--crm-doux": T.textMuted }}>
      <style>{CSS}</style>
      {contenu}
    </div>
  );

  // « Préparation du lancement » du portail client (projet lancement-portail-client, tâche 2) : dans la page CRM Clients,
  // lecture seule ; un clic sur un client ouvre sa fiche, le retour ramène au tableau.
  if (ecran.type === "lancement") {
    return cadre(<PreparationLancement T={T} profil={profil} onRetour={retourCrm} onClient={(clientId) => setEcran({ type: "client", clientId, depuis: "lancement" })} />);
  }
  if (ecran.type === "mission") {
    return cadre(<MissionPleinePage key={ecran.clientId + ecran.dossierId} clientId={ecran.clientId} dossierId={ecran.dossierId} profil={profil} T={T} onOpenBien={onOpenBien}
      onRetourCrm={retourCrm} onClient={(onglet) => setEcran({ type: "client", clientId: ecran.clientId, onglet, depuis: ecran.depuis, missionEnAvant: ecran.dossierId !== ETUDE ? ecran.dossierId : null })} />);
  }
  if (ecran.type === "client") {
    return cadre(<FicheClientV2 key={[ecran.clientId, ecran.onglet, ecran.missionEnAvant, ecran.actionEnAvant].join("|")} clientId={ecran.clientId} ongletInitial={ecran.onglet} profil={profil} T={T}
      missionEnAvant={ecran.missionEnAvant || null} actionEnAvant={ecran.actionEnAvant || null} telephone={telephone} noteAOuvrir={ecran.noteAOuvrir || null}
      onRetour={ecran.depuis === "lancement" ? () => setEcran({ type: "lancement" }) : retourCrm} renderModifierClient={renderModifierClient} peutOpportunites={peutOpportunites}
      onOuvrirMission={(dossierId) => ouvrirMissionPleinePage(ecran.clientId, dossierId, ecran.depuis)} />);
  }
  return cadre(
    <>
      <BandeauAccueil
        titre="CRM Clients"
        sous="Où en est chaque dossier, qui a la main et ce qu'il reste à faire."
        icone={Users}
        actions={(
          <>
            <button className="inv-btn inv-btn-out" type="button" onClick={charger} disabled={chargement} style={{ background: "rgba(255,255,255,0.10)", border: "1px solid rgba(247,241,229,0.30)", color: MARQUE.creme }}>
              <RefreshCw size={14} />{chargement ? "Chargement…" : "Actualiser"}
            </button>
            <button className="inv-btn inv-btn-out" type="button" onClick={() => setEcran({ type: "lancement" })} data-bouton-lancement="oui"
              title="Client par client : ce qui manque avant d'inviter le client dans son espace, et qui doit agir"
              style={{ background: "rgba(255,255,255,0.10)", border: "1px solid rgba(247,241,229,0.30)", color: MARQUE.creme }}>
              Préparation du lancement
            </button>
            {renderNouveauClient && <button className="inv-btn inv-btn-blue" type="button" onClick={() => setNouveauClient(true)} style={{ background: MARQUE.or500, borderColor: MARQUE.or500, color: MARQUE.marine900, fontWeight: 700 }}>＋ Nouveau client</button>}
          </>
        )}
      />
      <div className="crm-tuiles" data-tuiles-crm="six">
        {KPI_SYNTHESE.map((k) => (
          <TuileChiffre key={k.cle} T={T} libelle={k.libelle} valeur={tuiles[k.cle]} ton={k.cle === "retard" && tuiles.retard === 0 ? "vert" : TONS_TUILES[k.cle]} icone={ICONES_TUILES[k.cle]}
            explication={EXPLICATIONS_TUILES[k.cle]} onClick={vue === "synthese" ? () => setFiltres((f) => ({ ...f, kpi: f.kpi === k.cle ? "tous" : k.cle })) : undefined} />
        ))}
      </div>
      <div style={{ marginBottom: 14 }}>
        <CrmBarreOutils T={T} vues={vuesOrdonnees(VUES_CRM)} vue={vue} onVue={changerVue} compteurs={compteursOnglets} filtres={filtres} maj={maj} setFiltres={setFiltres}
          mes={mes} setMes={setMes} conseillers={conseillers} statuts={statuts} colonnes={colonnes} setColonnes={setColonnes} seuil={seuil} setSeuil={setSeuil}
          planning={{ filtres: filtresPlanning, maj: majPlanning, options: optionsPlanning }} nombre={nombre} onReinit={reinit} filtresActifs={filtresActifs} />
      </div>
      {message && <div role="status" style={{ fontSize: 12.5, padding: "8px 12px", borderRadius: 10, background: T.accentBg, color: T.text, margin: "0 0 10px" }}>{message}</div>}

      {!donnees ? <Discret T={T}>Chargement du portefeuille…</Discret> : (
        <>
          {vue === "synthese" && <CrmProspectsProspection T={T} clients={donnees.clients} onOuvrir={onOuvrirProspect} />}
          {vue === "synthese" && <CrmSynthese T={T} lignes={visiblesSynthese} erreur={erreurs.clients} aujourdhui={aujourdhui} colonnes={colonnes} onClient={ouvrirClient} telephone={telephone} onNoter={noterEchange} />}
          {vue === "avancement" && <CrmAvancement T={T} lignes={visiblesAvancement} aujourdhui={aujourdhui} erreur={erreurs.pilotage || erreurs.actions}
            onClient={ouvrirFicheMission} donnees={donnees} profil={profil} onChange={(texte) => { setMessage(texte); charger(); }} telephone={telephone} onNoter={noterEchange} />}
          {vue === "frise" && <CrmFriseCartes T={T} lignes={visiblesAvancement} clients={donnees.clients} aujourdhui={aujourdhui} erreur={erreurs.pilotage || erreurs.actions}
            onClient={ouvrirFicheMission} donnees={donnees} profil={profil} onChange={(texte) => { setMessage(texte); charger(); }} phases={phases} />}
          {vue === "archive" && <CrmArchive T={T} donnees={donnees} profil={profil} aujourdhui={aujourdhui} erreur={erreurs.pilotage || erreurs.clients}
            onClient={ouvrirFicheMission} onChange={(texte) => { setMessage(texte); charger(); }} />}
          {vue === "planning" && <Planning T={T} donnees={donnees} erreur={erreurs.actions} aujourdhui={aujourdhui} filtres={filtresPlanning} onMission={ouvrirFicheMission} onClient={ouvrirClient} />}
        </>
      )}
      {nouveauClient && renderNouveauClient({ onFerme: () => setNouveauClient(false), onCree: () => { setNouveauClient(false); charger(); }, onOuvrirClient: (id) => { setNouveauClient(false); ouvrirClient(id); } })}
    </>
  );
}

// ── Actions & planning ───────────────────────────────────────────────────────
const COL_PLANNING = "76px minmax(0,1.1fr) minmax(0,.7fr) minmax(0,.8fr) minmax(0,2fr) minmax(0,.9fr) 78px";

function Planning({ T, donnees, erreur, aujourdhui, filtres, onMission, onClient }) {
  const [voirSans, setVoirSans] = useState(false);
  const p = useMemo(() => planningActions({ ...donnees, aujourdhui, filtres }), [donnees, aujourdhui, filtres]);
  if (erreur) return <Vide T={T} titre="Actions illisibles" texte={`Le planning ne peut pas être affiché (${erreur}).`} />;
  const groupes = [["enRetard", "En retard", ROUGE, p.enRetard], ["aujourdhui", "Aujourd'hui", ORANGE, p.aujourdhui], ["semaine", "7 prochains jours", T.textSub, p.semaine], ["mois", "30 prochains jours", T.textSub, p.mois]];
  const ligne = (a, rouge, i) => (
    <div key={a.id} className={`crm-lig crm-clic${i % 2 === 1 ? " crm-lig-alt" : ""}`} data-ligne-teintee={i % 2 === 1 ? "oui" : undefined} role="button" tabIndex={0} style={{ gridTemplateColumns: COL_PLANNING }}
      onClick={() => (a.dossierId ? onMission(a.clientId, a.dossierId) : onClient(a.clientId))} onKeyDown={(e) => { if (e.key === "Enter") (a.dossierId ? onMission(a.clientId, a.dossierId) : onClient(a.clientId)); }}>
      <div className="crm-cel" style={{ fontWeight: 800, color: rouge ? ROUGE : T.textSub }}>{a.echeance ? dateFr(a.echeance).slice(0, 5) : "—"}</div>
      <div className="crm-cel" style={{ fontWeight: 800, color: T.text }}>{a.client}</div>
      <div className="crm-cel" style={{ color: T.textMuted }}>{a.mission}</div>
      <div className="crm-cel" style={{ color: T.textSub }}>{a.etape}</div>
      <div className="crm-cel" style={{ fontWeight: 700, color: T.text }} title={a.titre}>{a.titre}</div>
      <div className="crm-cel" style={{ color: T.textSub }}>{a.responsable || "—"}</div>
      <div className="crm-cel" style={{ color: a.statut === "Bloquée" ? ROUGE : T.textMuted, fontWeight: a.statut === "Bloquée" ? 800 : 500 }}>{a.statut}</div>
    </div>
  );
  const titreGroupe = (titre, couleur, n) => (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "14px 12px 6px", borderBottom: `1px solid ${T.border}` }}>
      <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: ".06em", textTransform: "uppercase", color: couleur }}>{titre}</span>
      <span style={{ fontSize: 12, fontWeight: 800, color: T.textMuted }}>{n}</span>
    </div>
  );
  return (
    <>
      <div className="crm-ent crm-ent-bleu" style={{ gridTemplateColumns: COL_PLANNING }}>
        <span>Date</span><span>Client</span><span>Mission</span><span>Étape</span><span>Action</span><span>Responsable</span><span>Statut</span>
      </div>
      {groupes.map(([cle, titre, couleur, items]) => (
        <section key={cle}>
          {titreGroupe(titre, couleur, items.length)}
          {items.length === 0 ? <Discret T={T} style={{ padding: "8px 12px" }}>Aucune action.</Discret> : items.map((a, i) => ligne(a, cle === "enRetard", i))}
        </section>
      ))}
      <section>
        {titreGroupe("Sans échéance", T.textSub, p.sansEcheance)}
        {p.sansEcheance === 0 ? <Discret T={T} style={{ padding: "8px 12px" }}>Aucune action.</Discret>
          : voirSans ? p.sansEcheanceListe.map((a, i) => ligne(a, false, i))
          : <div style={{ padding: "8px 12px" }}><button className="inv-btn inv-btn-sm" onClick={() => setVoirSans(true)}>Afficher les {p.sansEcheance} actions sans échéance</button></div>}
      </section>
      {p.auDela > 0 && <Discret T={T} style={{ marginTop: 14, padding: "0 12px" }}>{p.auDela} autre{p.auDela > 1 ? "s" : ""} action{p.auDela > 1 ? "s" : ""} au-delà de 30 jours.</Discret>}
    </>
  );
}
