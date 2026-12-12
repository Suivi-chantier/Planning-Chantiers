// PageOperations — la fiche « Opération » : le pendant de la fiche Chantier à
// l'échelle d'une opération (immeuble / programme de plusieurs logements).
//
// Une opération = un item du référentiel planning_config/operations (Réglages →
// Opérations) ; ses logements = les chantiers dont operation_id pointe dessus.
//
// RÈGLE DE CALCUL : aucun chiffre nouveau. Chaque chantier passe par
// computeChantierFinance (le MÊME module que Phasage / fiche Chantier / Bilan
// semaine), puis la page SOMME les scalaires `brut`. L'avancement de
// l'opération est pondéré par le vendu HT de chaque logement (jamais une
// moyenne simple). Le diagramme financier réutilise seriesReellesChantier +
// consoliderSeries (diagrammeFinancier.mjs) + DiagrammeFinancierChart —
// exactement comme le consolidé entreprise (DiagrammeFinancierConsolide).
//
// Performance : tout est chargé en UNE passe au montage (Promise.all +
// regroupement côté client), avec pagination sur pointages / commande_lignes
// (la limite Supabase de 1 000 lignes tronquerait les gros volumes). Changer
// d'opération ne recharge rien.
//
// Présentation (demande de François du 05/12/2026, tâche 10 du projet
// refonte-page-operation-fiche-chantier) : même langage que Banque,
// Validation fin de journée, Rapprochement factures et Bilan de semaine —
// bandeau MobileHero en haut (retour, adresse, logements, nom avec changement
// d'opération, statut calculé, Fiche sécurité, Exporter ▾, client et chargé
// d'affaires) avec six cases cliquables (Vendu HT, Avancement, Production
// générée, Marge prévue → probable, Facturé, QCD) ; onglets en pastilles
// (MenuOngletsHorizontal) ; contenu en cartes ; sur téléphone, tableaux larges
// remplacés par des cartes. Cases du bandeau : bandeauOperation.mjs (valeurs
// DÉJÀ calculées par la page, aucune nouvelle formule).
//
// Liste des opérations (tâche 12, même demande) : bandeau MobileHero
// « Opérations » (nombre d'opérations par statut — un clic ouvre l'onglet —,
// totaux de l'onglet affiché = sommes des cartes, anciens totaux « toutes
// opérations »), onglets par statut en pastilles avec compteurs
// (MenuOngletsHorizontal), une carte MobileCard par opération (grille sur
// ordinateur, une colonne sur téléphone). Cases : listeOperations.mjs.
import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { supabase } from "../supabase";
import { lireToutParTranches } from "./lectureParTranches";
import { loadOperations, loadGroupesTypes, loadEquipes, FONT, RADIUS, getBranchAccent, LOGO_RENO_H } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW, MobileHero, StatusDot, MobileCard, MobileEmptyState, HeroTuile, HERO } from "../mobileUI";
import { useIsMobile } from "../hooks";
import { useDefilementListeFiche, styleBarreOngletsCollee, useRamenerAuxOngletsApresChangement } from "./PageChantiersDefilement.js";
// Tâche 10 : cases du bandeau (module pur, valeurs déjà calculées).
import { tuilesBandeauOperation, TONS_BANDEAU_OP } from "./bandeauOperation.js";
import { QCD_COULEURS } from "./qcdAffichage.js";
import { eur, eurMarge, fmtH, couleurMarge, MENTION_HEURES_SOUS_TRAITE } from "../chantierFinance";
import { chargerDonneesFinanceOperations } from "./financeOperationsDonnees.js";
import { financeParChantier } from "./financeOperations.js";
import { seriesReellesChantier, consoliderSeries, fusionnerSeriesPourGraphe } from "./diagrammeFinancier";
import { loadReferencesFinancieres } from "./referenceFinanciere";
import { serieProductionGeneree, consoliderProductionGeneree, ajouterProductionAuGraphe } from "./productionGeneree";
import NoteProductionGeneree from "./NoteProductionGeneree.jsx";
import { KpiCard } from "./chantierFinanceUI";
import { CSS_ONGLETS_MOBILE } from "./ongletsMobileStyles.js";
import { buildOperationDocHTML } from "./operationDoc";
// Préparation des chantiers dans le dossier PDF : mêmes règles que l'espace
// ouvrier et que le dossier détaillé d'un chantier.
import { resumePreparation, totauxOperation } from "./preparationDocCommun.mjs";
// Dates de travaux et groupe type (→ équipe) par logement : la source déjà
// utilisée par le Chemin de fer, l'autre onglet de cette même page.
import { loadPhasagesOperation } from "./phasagePlanning";
// Export Markdown « opération complète » (source pour un projet ChatGPT) :
// chargement + rédaction + téléchargement vivent dans leurs propres modules,
// cette page ne fait que déclencher et rendre compte.
import { exporterOperationMarkdown } from "./operationExportData";
// L'agrégat d'opération vit dans operationExportModele : l'écran et le fichier
// exporté doivent afficher rigoureusement les mêmes totaux, donc une seule
// implémentation. La formule est inchangée (avancement pondéré par le vendu).
import { agregerOperation } from "./operationExportModele.mjs";
// Projet avenants (tâche 3) : avenants en branche sous leur chantier initial,
// compteurs de logements hors avenants. Ordre d'affichage seulement : les
// calculs (agregerOperation, facturation, QCD, production) gardent la liste
// d'origine, avenants compris.
import { ordonnerEnBranches, nomAvecMentionAvenant, logementsDe, estAvenant,
  texteNombreLogements, texteLogementsChiffres, texteSansPhasage, texteAvenantsEnPlus } from "./avenants.js";
import { NomEnBranche, TraitBranche, MentionAvenant } from "./BrancheAvenant.jsx";
import { STATUTS_AFFICHAGE, statutOperation } from "./statutsChantier.js";
import { estChantierActif } from "./chantierActif.js";
import { BadgeStatut } from "./ComposantsCommerciaux.jsx";
import OperationCommercial from "./OperationCommercial.jsx";
// Passerelles Invest ↔ Rénovation, lot 2 : badge « Transmis par Invest » et
// bloc « Provenance Invest ». Interrupteur coupé : aucune requête, page identique.
import { usePasserellesActives } from "../Passerelles/passerellesDonnees.js";
import { useLiensInvestOperations } from "../Passerelles/transmissionDonnees.js";
import ProvenanceInvestOperation, { BadgeTransmisInvest } from "../Passerelles/ProvenanceInvestOperation.jsx";
import { afficherBadgeTransmis, estMigrationAbsente, MESSAGE_MIGRATION_ABSENTE } from "../Passerelles/passerellesTransmission.js";
// Projet refonte-page-operation-fiche-chantier (tâche 1) : menu horizontal
// d'onglets commun (réutilisé plus tard par la fiche chantier) ; le nom du
// client de l'en-tête est lu dans la même liste que le bloc « Client et
// chargé d'affaires » (chargerClients / libelleClient).
import MenuOngletsHorizontal from "./MenuOngletsHorizontal.jsx";
import { chargerClients, libelleClient } from "./clientsDonnees.js";
import SyntheseCycleVieOperation from "./SyntheseCycleVieOperation.jsx";
// Tâche 2 : voyants QCD des logements (le même que leur fiche chantier) et de
// l'opération (le plus mauvais des logements, module pur qcdOperation.mjs).
import { BandeauQCDOperation, libelleGlobalQCDOperation } from "./QCDOperation.jsx";
import { qcdLogement, agregerQCDOperation } from "./qcdOperation.js";
import { chargerQualiteQCD } from "./qcdDonnees.js";
// Tâche 3 : photo et avancement, localisation, notes et to-do des logements.
import { trouverPhasage } from "./factureAEmettre";
import { choisirPhotoOperation } from "./tableauDeBordOperation.js";
import LocalisationNotesOperation from "./LocalisationNotesOperation.jsx";
import { estChantierArchive } from "./chantierActif.js";
// Tâche 5 : onglets Facturation et Photo (lecture seule, données des fiches).
// Tâche 10 : la facturation est lue une fois par la page (useFacturationOperation)
// pour que le bandeau affiche le même total que l'onglet.
import FacturationOperation, { useFacturationOperation, eurFacturation } from "./FacturationOperation.jsx";
import PhotosOperation from "./PhotosOperation.jsx";
// Fiche de préparation sécurité (projet fiche-securite-chantier, tâche 2) :
// bloc Bâtiment de l'opération + pastille de la fiche de chaque chantier.
import FicheSecuriteOperation from "./FicheSecuriteOperation.jsx";
// Lot 5 : Opérations porte d'entrée — onglets par statut calculé.
import { ONGLETS_OPERATIONS, repartirOperationsParOnglet, ongletInitialOperations } from "./navigationOperations.js";
// Tâche 12 : cases du bandeau et cartes de la liste (module pur, valeurs déjà calculées).
import { tuilesStatutsOperations, tuilesTotauxOnglet, avancementCarteOperation, apercuLogements, TONS_LISTE_OP } from "./listeOperations.js";
import { useReglagesMarges } from "./reglagesMarges";
import { detailKpiOperation, carteDeriveOperation } from "./operationKpiDetail";
// Tâche 4 : onglet Financier rangé comme la page Phasage (4 cartes + détail
// par famille), carte « Marge prévue → probable » partagée avec le Phasage.
import {
  FAMILLES_DETAIL as FAMILLES_DETAIL_KPI, CLE_DETAIL_OUVERT as CLE_DETAIL_KPI_OP,
  lireDetailOuvert, avertissementsDiagramme,
} from "./operationFinancierKpi";
import KpiMargePrevueProbable from "./KpiMargePrevueProbable.jsx";
import {
  Building2, ArrowLeft, MapPin, HardHat, Wallet, Clock, Package, Receipt,
  TrendingUp, TrendingDown, Settings, ExternalLink, Banknote, FileDown,
  ChartBar, TrainFront, FileText, CalendarClock, ChevronDown, ChevronRight, X, Gauge, ShieldCheck,
  LayoutDashboard, Users, Download, Camera, Activity, Plus, Briefcase,
} from "lucide-react";
// Chantiers sous-traités, tâche 3 : badge « Sous-traitée » / « Partiellement
// sous-traitée » et raccourci « Tout sous-traiter » (module pur).
import {
  badgeSousTraitanceOperation, raccourcisSousTraitance, planBasculeOperation,
  texteConfirmationBascule, messageResultatBascule, MODE_INTERNE, MODE_SOUS_TRAITE,
} from "./sousTraitanceOperation.js";
import { ModaleNouvelleOperation, ModaleNouveauChantier } from "./CreationDepuisOperations.jsx";
import { chargerSourcePctFacture, recettesPourDiagramme } from "./pctFactureChantierLecture";

// recharts reste dans son chunk dédié (même règle que la fiche Chantier).
const DiagrammeFinancierChart = React.lazy(() => import("./DiagrammeFinancierChart"));
// Chemin de fer : l'ancienne page dédiée, embarquée ici comme onglet de la
// fiche opération (chunk séparé — la frise n'est chargée que si on l'ouvre).
const CheminDeFerVue = React.lazy(() => import("./CheminDeFer"));
// Planifier : simulation + placement de toute l'opération par le moteur
// (chunk séparé — le moteur n'est chargé que si on ouvre l'onglet).
const PlanificationOperation = React.lazy(() => import("./PlanificationOperation"));

// Libellés et couleurs : table unique (statutsChantier.mjs ; lot 2 : À l'étude, Perdu).
const STATUTS = STATUTS_AFFICHAGE;

function ProgressBar({ value, color, height = 6 }) {
  const pct = Math.min(100, Math.max(0, value || 0));
  return (
    <div style={{ width: "100%", height, borderRadius: height, background: "rgba(128,128,128,0.2)", overflow: "hidden" }}>
      <div style={{
        height: "100%", width: `${pct}%`, borderRadius: height,
        background: pct >= 100 ? "#22c55e" : (color || "#FFC300"),
        transition: "width .4s ease",
      }}/>
    </div>
  );
}

// Badge de sous-traitance de l'opération (rien pour une opération interne).
// surFondSombre : en-tête de la page (bandeau sombre) ; sinon carte de la liste.
function BadgeSousTraitance({ badge, surFondSombre = false }) {
  if (!badge) return null;
  const couleur = badge.etat === "totale" ? "#a78bfa" : "#f5a623";
  return (
    <span data-operation-sous-traitance={badge.etat} title={badge.titre} style={surFondSombre ? {
      display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 12px", borderRadius: 11, whiteSpace: "nowrap",
      background: HERO.caseFond, border: `1px solid ${HERO.caseBordure}`, color: "#fff", fontSize: 12.5, fontWeight: 800,
    } : {
      display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 8px", borderRadius: RADIUS.pill, whiteSpace: "nowrap",
      fontSize: 10.5, fontWeight: 700, color: couleur, background: `${couleur}1f`, border: `1px solid ${couleur}66`,
    }}>
      <Icon as={Briefcase} size={surFondSombre ? 13 : 11} style={surFondSombre ? { color: couleur } : undefined}/> {badge.libelle}
    </span>
  );
}

// Les statuts reconnus par l'écran : agregerOperation range sous « en cours »
// tout chantier dont le statut est vide ou inconnu.
const STATUTS_IDS = Object.keys(STATUTS);

// Liste vide stable (dépendance de hook : pas un nouveau tableau à chaque rendu).
const AUCUN_CHANTIER = [];

const pctTxt = (p) => (p == null ? "—" : `${p.toFixed(1)} %`);

// Ligne de détail : même rendu que KpiDetailModal (chantierFinanceUI).
function LigneDetail({ r, T, retrait = 0 }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", paddingLeft: retrait, borderBottom: `1px solid ${T.border}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: FONT.sm.size, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.main}</div>
        {r.sub && <div style={{ fontSize: 10, color: T.textMuted, marginTop: 2 }}>{r.sub}</div>}
      </div>
      <span style={{ fontSize: FONT.sm.size, fontWeight: 800, color: r.rightColor || T.text, whiteSpace: "nowrap", flexShrink: 0 }}>{r.right}</span>
    </div>
  );
}

// Détail d'un KPI de l'opération : vue consolidée (quand elle a un sens) puis
// chaque logement, dépliable sur les lignes exactes de la modale du Phasage.
function KpiOperationModal({ detail, pres, opNom, T, onClose }) {
  const [ouverts, setOuverts] = useState({});
  const basculer = (id) => setOuverts((o) => ({ ...o, [id]: !o[id] }));
  const titreSection = (txt) => (
    <div style={{ fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .7, textTransform: "uppercase", color: T.textMuted, margin: "14px 0 2px" }}>{txt}</div>
  );
  return (
    <div className="fenetre-mobile-fond" onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 800,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="fenetre-mobile fo-fenetre" onClick={(e) => e.stopPropagation()}
        style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14,
          width: "min(620px, 100%)", maxHeight: "85vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
        <div style={{ padding: "16px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <span style={{
            width: 30, height: 30, borderRadius: RADIUS.md, flexShrink: 0,
            background: `color-mix(in srgb, ${pres.color} 20%, transparent)`, color: pres.color,
            display: "inline-flex", alignItems: "center", justifyContent: "center",
          }}>
            <Icon as={pres.icon} size={16}/>
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 15, color: T.text }}>{detail.titre}</div>
            <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>{opNom ? `${opNom} · ` : ""}{detail.sousTitre}</div>
          </div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", color: T.textMuted, cursor: "pointer", flexShrink: 0 }}><Icon as={X} size={18}/></button>
        </div>

        <div style={{ padding: "0 20px 12px", overflowY: "auto" }}>
          {detail.vide ? (
            <div style={{ fontSize: FONT.sm.size, color: T.textMuted, fontStyle: "italic", padding: "12px 0" }}>{detail.vide}</div>
          ) : (
            <>
              {detail.consolide && (
                <>
                  {titreSection(detail.consolide.titre)}
                  {detail.consolide.lignes.map((r, i) => <LigneDetail key={i} r={r} T={T}/>)}
                </>
              )}
              {titreSection("Par logement · cliquer pour le détail")}
              {detail.parLogement.map((l) => {
                const ouvert = !!ouverts[l.id];
                return (
                  <div key={l.id}>
                    <div onClick={() => basculer(l.id)} className="pops-row-clic"
                      style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 0", borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
                      <Icon as={ouvert ? ChevronDown : ChevronRight} size={14} color={T.textMuted} style={{ flexShrink: 0 }}/>
                      <span style={{ width: 9, height: 9, borderRadius: 3, background: l.couleur || "#888", flexShrink: 0 }}/>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nom}</div>
                        {l.sousLabel && <div style={{ fontSize: 10, color: T.textMuted, marginTop: 2 }}>{l.sousLabel}</div>}
                      </div>
                      <span style={{ fontSize: FONT.sm.size, fontWeight: 800, color: l.valeurCouleur || T.text, whiteSpace: "nowrap", flexShrink: 0 }}>{l.valeurTexte}</span>
                    </div>
                    {ouvert && (l.lignes.length === 0 ? (
                      <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, fontStyle: "italic", padding: "8px 0 8px 30px", borderBottom: `1px solid ${T.border}` }}>
                        {l.vide || "Aucune ligne à détailler."}
                      </div>
                    ) : l.lignes.map((r, i) => <LigneDetail key={i} r={r} T={T} retrait={30}/>))}
                  </div>
                );
              })}
              {detail.sansPhasage.length > 0 && (
                <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, fontStyle: "italic", padding: "10px 0 0" }}>
                  Sans phasage, hors chiffres : {detail.sansPhasage.join(" · ")}
                </div>
              )}
            </>
          )}
        </div>

        <div style={{ padding: "12px 20px", borderTop: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", background: T.card, flexShrink: 0, borderRadius: "0 0 14px 14px" }}>
          <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.textMuted }}>{detail.totalLabel}</span>
          <span style={{ fontSize: 16, fontWeight: 900, color: detail.totalCouleur || pres.color }}>{detail.totalTexte}</span>
        </div>
      </div>
    </div>
  );
}

export default function PageOperations({ chantiers = [], T, branch = "renovation", onOpenChantier, onOuvrirPhasage = null, onOuvrirAdmin, peutPlanifier = false, peutVoirTodos = false, setChantiers = null, saveConfig = null, profil = null, operationDemandee = null, onOperationConsumed = null, peutCreer = false }) {
  const acc = getBranchAccent(branch);
  const [operations, setOperations] = useState(null); // null = chargement
  const [etat, setEtat] = useState({ charge: false, phasages: [], phasagesParChantier: {}, ptsByChantier: {}, clByChantier: {}, cfg: {}, refsParChantier: {}, erreurs: [] });
  // Lot 5 : une demande venue du fil d'Ariane de la fiche chantier
  // ({ id } = cette opération, { id: null } = la liste) prime sur la
  // dernière opération ouverte.
  const [opId, setOpId] = useState(() => {
    if (operationDemandee) return operationDemandee.id || null;
    try { return localStorage.getItem("operations_selected") || null; } catch { return null; }
  });
  // Lot 5 : onglet de la liste (À l'étude · En cours · Terminées · Perdues ·
  // Sans chantier). null = choisi d'après les compteurs (En cours par défaut).
  const [ongletStatut, setOngletStatut] = useState(() => {
    try { return localStorage.getItem("operations_onglet") || null; } catch { return null; }
  });
  const [periode, setPeriode] = useState("12");
  const [masques, setMasques] = useState({});
  // Onglets de la fiche opération (menu horizontal) :
  // "tableau-de-bord" | "facturation" | "financier" | "photo" | "chemin-de-fer" | "planifier" | "client".
  const [onglet, setOnglet] = useState("tableau-de-bord");
  // Passerelles (lot 2) : liens Invest lus seulement si l'interrupteur est ouvert pour cet utilisateur.
  const passerellesActives = usePasserellesActives(profil);
  const liensInvest = useLiensInvestOperations(passerellesActives);
  // Menu « Exporter ▾ » ouvert (même raison : hook avant le `return` anticipé).
  const [exportOuvert, setExportOuvert] = useState(false);
  // Position du menu « Exporter ▾ » (fixe, calculée au clic sous le bouton).
  const [exportPos, setExportPos] = useState(null);
  const exportRef = useRef(null);
  // Fiches client pour l'en-tête (nom du client de l'opération) : même source
  // que le bloc « Client et chargé d'affaires », qui la tient à jour.
  const [clientsEntete, setClientsEntete] = useState({ clients: null, erreur: null });
  // Génération du dossier PDF en cours. Déclaré ICI avec les autres hooks :
  // la vue liste sort par un `return` anticipé plus bas, un useState placé
  // après serait un hook conditionnel.
  const [pdfBusy, setPdfBusy] = useState(false);
  // Export Markdown pour ChatGPT : même raison de déclaration ici (hook avant
  // le `return` anticipé de la vue liste).
  const [mdBusy, setMdBusy] = useState(false);
  const [notif, setNotif] = useState(null); // { ton: "ok"|"alerte"|"erreur", texte }
  // Raccourci « Tout sous-traiter » en cours d'enregistrement (tâche 3 ; hook avant le `return` anticipé).
  const [basculeST, setBasculeST] = useState(false);
  // Détail d'un KPI (clic sur une carte) : "vendu" | "mo" | "derive" | "mat" | "fg" | "marge" | "marge_prev".
  const [kpiDetail, setKpiDetail] = useState(null);
  // Dépliant « Voir le détail des chiffres » de l'onglet Financier (tâche 4) :
  // fermé par défaut, mémorisé sur l'appareil (clé propre à cette page).
  const [kpiDetailOuvert, setKpiDetailOuvert] = useState(() => {
    try { return lireDetailOuvert(localStorage.getItem(CLE_DETAIL_KPI_OP)); } catch { return false; }
  });
  const basculerKpiDetail = () => setKpiDetailOuvert((v) => {
    const n = !v;
    try { localStorage.setItem(CLE_DETAIL_KPI_OP, n ? "1" : "0"); } catch { /* ignore */ }
    return n;
  });
  // Panneau « Fiche sécurité » ouvert (même raison : hook avant le `return` anticipé).
  const [ficheSecuOuverte, setFicheSecuOuverte] = useState(false);
  // Création depuis la page : "operation" | "chantier" | null (même raison : hook avant le `return` anticipé).
  const [creation, setCreation] = useState(null);
  const grapheRef = useRef(null);

  useEffect(() => {
    let actif = true;
    chargerClients().then((r) => { if (actif) setClientsEntete({ clients: r.clients, erreur: r.erreur }); },
      (e) => { if (actif) setClientsEntete({ clients: [], erreur: e?.message || String(e) }); });
    return () => { actif = false; };
  }, []);

  // Menu « Exporter ▾ » : se ferme au clic à côté ou avec Échap.
  useEffect(() => {
    if (!exportOuvert) return undefined;
    const dehors = (e) => { if (exportRef.current && !exportRef.current.contains(e.target)) setExportOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setExportOuvert(false); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("touchstart", dehors);
    document.addEventListener("keydown", echap);
    // Tâche 10 : le menu est posé en position fixe (le bandeau du haut coupe
    // ce qui dépasse) ; il se ferme si la page défile ou change de taille.
    const fermer = () => setExportOuvert(false);
    const auDefilement = (e) => { if (!(exportRef.current && exportRef.current.contains(e.target))) fermer(); };
    document.addEventListener("scroll", auDefilement, true);
    window.addEventListener("resize", fermer);
    return () => {
      document.removeEventListener("mousedown", dehors);
      document.removeEventListener("touchstart", dehors);
      document.removeEventListener("keydown", echap);
      document.removeEventListener("scroll", auDefilement, true);
      window.removeEventListener("resize", fermer);
    };
  }, [exportOuvert]);

  // ── Chargement : une passe pour toutes les opérations ──
  // Lectures de la finance : financeOperationsDonnees.js (lot 4 des
  // Passerelles, code déplacé tel quel ; partagé avec l'Invest).
  useEffect(() => {
    let actif = true;
    (async () => {
      const [ops, donnees, sourcePct] = await Promise.all([
        loadOperations(),
        chargerDonneesFinanceOperations(),
        // Recettes du diagramme : situations ProGBat par devis rattaché (tâche 6a).
        chargerSourcePctFacture().catch((e) => ({ prep: null, erreur: e?.message || String(e) })),
      ]);
      const erreurs = [...donnees.erreurs];
      const { phasages } = donnees;

      const refsRes = await loadReferencesFinancieres(phasages.map((ph) => ph.chantier_id));
      if (refsRes.erreur) erreurs.push(`références figées : ${refsRes.erreur}`);

      if (!actif) return;
      setOperations(ops || []);
      // `phasages` (filtré sur les phasages chiffrés) alimente les calculs ;
      // `phasagesParChantier` garde AUSSI les phasages vides, dont l'export Markdown a
      // besoin pour dire « ce chantier n'a pas de phasage exploitable ».
      setEtat({ charge: true, phasages, phasagesParChantier: donnees.phasagesParChantier, nbPhasagesParChantier: donnees.nbPhasagesParChantier, tousPhasages: donnees.tousPhasages, ptsByChantier: donnees.ptsByChantier, clByChantier: donnees.clByChantier, cfg: donnees.cfg, refsParChantier: refsRes.parChantier || {}, erreurs,
        achatsParChantier: donnees.achatsParChantier, sourcePct });
    })();
    return () => { actif = false; };
  }, []);

  // ── Finance par chantier (uniquement les chantiers rattachés à une opération) ──
  const reglagesMarges = useReglagesMarges();
  const finParChantier = useMemo(() => {
    if (!etat.charge) return {};
    // Chiffres : seulement les chantiers en exploitation (un chantier À
    // l'étude ou Perdu n'est pas vendu — règle unique estChantierActif).
    // Entrées et appel de computeChantierFinance : financeParChantier
    // (financeOperations.mjs), le même que l'Invest (lot 4 des Passerelles).
    const etatsFinanciers = etat.cfg.etats_financiers || null;
    const finances = financeParChantier({ donnees: etat, chantiers, aujourdhui: new Date().toISOString().slice(0, 10), reglagesMarges });
    const aujourdhui = new Date().toISOString().slice(0, 10);
    const out = {};
    etat.phasages.forEach((ph) => {
      const finance = finances[ph.chantier_id];
      if (!finance) return;
      const pointages = etat.ptsByChantier[ph.chantier_id] || [];
      const commandeLignes = etat.clByChantier[ph.chantier_id] || [];
      const reelles = seriesReellesChantier({
        finance, pointages, commandeLignes, etatsFinanciers,
        chantierNom: ph.chantier_nom || ph.chantier_id,
        recettesProgbat: recettesPourDiagramme(etat.sourcePct, ph.chantier_id, aujourdhui),
      });
      out[ph.chantier_id] = { finance, reelles, reference: etat.refsParChantier[ph.chantier_id]?.series || null };
    });
    return out;
  }, [etat, chantiers, reglagesMarges]);

  // ── Agrégats par opération (l'ordre des logements = l'ordre global des
  //    chantiers dans Réglages, le même que suit le Chemin de fer) ──
  const parOperation = useMemo(() => {
    return (operations || []).map((op) => {
      const chantiersOp = chantiers.filter((c) => c.operation_id === op.id);
      // branches : ordre d'AFFICHAGE (chantier initial puis ses avenants) ;
      // chantiersOp reste dans l'ordre d'origine pour tous les calculs.
      return { op, chantiersOp, branches: ordonnerEnBranches(chantiersOp), agg: agregerOperation(chantiersOp, finParChantier, STATUTS_IDS) };
    });
  }, [operations, chantiers, finParChantier]);

  const sansOperation = useMemo(() => chantiers.filter((c) => !c.operation_id).length, [chantiers]);

  const selection = opId ? parOperation.find((e) => e.op.id === opId) : null;

  const ouvrirOp = (id) => {
    setFicheSecuOuverte(false);
    setExportOuvert(false);
    setOpId(id);
    try { localStorage.setItem("operations_selected", id || ""); } catch { /* mémoire du navigateur indisponible */ }
  };

  // Lot 5 : demande venue du fil d'Ariane (page déjà ouverte ou non).
  useEffect(() => {
    if (!operationDemandee) return;
    ouvrirOp(operationDemandee.id || null);
    onOperationConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operationDemandee]);

  // Production générée (diagramme de l'opération) : relevés journaliers des
  // logements chiffrés de l'opération ouverte — colonne production_cumulee
  // déjà écrite par le serveur, aucun calcul. Hook avant le `return` anticipé.
  const idsProduction = selection
    ? selection.chantiersOp.filter((c) => finParChantier[c.id]).map((c) => c.id).join("|")
    : "";
  const [relevesOp, setRelevesOp] = useState({ cle: "", lignes: null, erreur: null });
  useEffect(() => {
    if (!idsProduction) return;
    let actif = true;
    (async () => {
      const res = await lireToutParTranches((a, b) => supabase.from("chantier_releves_journaliers")
        .select("chantier_id, date_releve, production_cumulee, avancement, warnings")
        .in("chantier_id", idsProduction.split("|")).order("date_releve").order("id").range(a, b));
      if (!actif) return;
      setRelevesOp({ cle: idsProduction, lignes: res.error ? null : (res.data || []),
        erreur: res.error ? (res.error.message || String(res.error)) : null });
    })();
    return () => { actif = false; };
  }, [idsProduction]);

  // ── QCD (tâche 2) : contrôles + réserves des logements de l'opération
  //    ouverte, lus avec les mêmes colonnes que la fiche chantier
  //    (qcdDonnees.js). Hook avant le `return` anticipé. ──
  const idsQualite = selection ? selection.chantiersOp.map((c) => c.id).join("|") : "";
  const [qualiteOp, setQualiteOp] = useState({ cle: "", parChantier: {}, erreur: null });
  useEffect(() => {
    if (!idsQualite) return;
    let actif = true;
    chargerQualiteQCD(idsQualite.split("|")).then((r) => {
      if (actif) setQualiteOp({ cle: idsQualite, parChantier: r.parChantier, erreur: r.erreur });
    }, (e) => {
      if (actif) setQualiteOp({ cle: idsQualite, parChantier: {}, erreur: e?.message || String(e) });
    });
    return () => { actif = false; };
  }, [idsQualite]);
  const qualiteChargee = !!idsQualite && qualiteOp.cle === idsQualite && etat.charge;

  // Par logement : avancement (même chiffre que le tableau Financier) et QCD
  // (mêmes entrées que la fiche : finance brute, contrôles, réserves,
  // corrections manuelles du phasage). Quand on ne peut pas garantir le même
  // résultat que la fiche, « QCD indisponible » et la raison.
  const tableauDeBord = useMemo(() => {
    if (!selection) return { infos: {}, agregat: null };
    const todayISO = new Date().toISOString().slice(0, 10);
    const infos = {};
    const logements = selection.chantiersOp.map((c) => {
      const brut = finParChantier[c.id]?.finance.brut || null;
      const actifQCD = estChantierActif(c, { inclureTermines: true });
      const nbPh = etat.nbPhasagesParChantier?.[c.id] || 0;
      let qcd = null;
      let info;
      if (!actifQCD) {
        const exclu = estChantierArchive(c) ? "archivé" : (STATUTS[c.statut]?.label || c.statut || "hors exploitation").toLowerCase();
        info = { exclu };
      } else if (!qualiteChargee) {
        info = { chargement: true };
      } else {
        const indisponible = nbPh === 0 ? "Aucun phasage relié à ce logement : voir sa fiche chantier."
          : nbPh > 1 ? `${nbPh} phasages reliés à ce logement : la fiche chantier pourrait ne pas lire le même que cette page.`
          : !brut ? "Phasage sans ouvrage chiffré (ancien format) : voir la fiche chantier."
          : null;
        const q = qualiteOp.parChantier[c.id] || { reserves: [], controles: [] };
        qcd = qcdLogement({
          brut, indisponible,
          qualiteCtx: { reserves: q.reserves, controles: q.controles, todayISO },
          meta: etat.phasagesParChantier?.[c.id]?.plan_travaux?.meta || null,
        });
        info = { disponible: qcd.disponible, raison: qcd.raison, overrides: qcd.overrides,
          demarrage: { delai: !!qcd.qcd?.delai?.demarrage } };
      }
      infos[c.id] = {
        avancement: brut ? brut.avancementChantier : null,
        avancementAbsent: actifQCD ? "sans phasage chiffré" : "hors chiffres",
        qcd: info,
      };
      // Projet avenants : un avenant compte dans le voyant comme avant, mais
      // son nom le dit avenant (listes « Rouge : … », « Indéterminé : … »).
      return { ...c, nom: nomAvecMentionAvenant(c, chantiers), qcd };
    });
    if (!qualiteChargee) return { infos, agregat: null };
    const agregat = agregerQCDOperation(logements);
    agregat.pris.forEach((p) => { if (infos[p.id]?.qcd) infos[p.id].qcd.statuts = p.statuts; });
    return { infos, agregat };
  }, [selection, finParChantier, etat, qualiteOp, qualiteChargee, chantiers]);

  // Tâche 3 : photo du bâtiment de chaque logement = celle de sa fiche
  // chantier (phasages.photo_batiment, phasage retrouvé par trouverPhasage
  // comme sur la fiche). Hook avant le `return` anticipé.
  const photoOperation = useMemo(() => {
    if (!selection || !etat.charge) return null;
    const photoParChantier = {};
    selection.chantiersOp.forEach((c) => {
      const ph = trouverPhasage(etat.tousPhasages || [], c);
      if (ph?.photo_batiment) photoParChantier[c.id] = ph.photo_batiment;
    });
    return choisirPhotoOperation({ chantiersOp: selection.chantiersOp, photoParChantier });
  }, [selection, etat]);

  // Tâche 10 : facturation des logements lue UNE fois à l'ouverture de
  // l'opération (mêmes fonctions que l'onglet Facturation, qui reçoit ce
  // résultat) pour que le bandeau affiche le même total. Seulement pour ceux
  // qui ouvrent les fiches chantier (même droit que l'onglet). Hook avant le
  // `return` anticipé.
  const facturationOp = useFacturationOperation({
    chantiersOp: selection ? selection.chantiersOp : AUCUN_CHANTIER,
    tousPhasages: etat.tousPhasages || AUCUN_CHANTIER,
    phasagesCharges: etat.charge,
    actif: !!selection && !!onOpenChantier,
  });
  const isMobile = useIsMobile();
  // Mobile (12/12/2026) : une opération s'ouvre en haut de sa page, le retour
  // à la liste retrouve la position laissée, la barre d'onglets reste en haut
  // de l'écran sur téléphone (PageChantiersDefilement.js).
  const defilement = useDefilementListeFiche(selection ? selection.op.id : null);
  useRamenerAuxOngletsApresChangement(defilement, onglet, selection ? selection.op.id : null, isMobile);

  // Lot 5 : répartition par statut CALCULÉ (statutOperation), une opération
  // dans un seul onglet ; « Sans chantier » a son onglet, toujours affiché.
  const repartition = useMemo(() => repartirOperationsParOnglet(operations || [], chantiers), [operations, chantiers]);
  const ongletActif = ongletInitialOperations(repartition.compteurs, ongletStatut);
  const choisirOnglet = (id) => {
    setOngletStatut(id);
    try { localStorage.setItem("operations_onglet", id); } catch { /* idem */ }
  };

  const bg = T.bg, text = T.text, textSub = T.textSub, textMuted = T.textMuted, border = T.border;
  const selectStyle = {
    padding: "6px 10px", borderRadius: 8, border: `1px solid ${border}`,
    background: T.inputBg || T.surface, color: text, fontFamily: "inherit", fontSize: 12.5, outline: "none",
  };

  const bandeauErreurs = etat.erreurs.length > 0 && (
    <div style={{ padding: "10px 14px", borderRadius: 10, background: "rgba(225,90,90,.12)",
      border: "1px solid rgba(225,90,90,.4)", fontSize: 12.5, color: "#e15a5a", fontWeight: 600 }}>
      Sources en erreur (les chiffres ci-dessous sont incomplets) : {etat.erreurs.join(" — ")}
    </div>
  );

  // ─── VUE LISTE ──────────────────────────────────────────────────────────────
  // Tâche 12 (présentation, demande de François du 05/12/2026) : bandeau
  // MobileHero (compteurs par statut = onglets, totaux de l'onglet affiché),
  // onglets en pastilles (MenuOngletsHorizontal, compteurs visibles), une
  // carte par opération (MobileCard). Aucun chiffre recalculé : les cases
  // reprennent les compteurs de repartirOperationsParOnglet et les SOMMES des
  // valeurs des cartes (listeOperations.mjs).
  if (!selection) {
    const totaux = parOperation.reduce((s, e) => ({ vendu: s.vendu + e.agg.vendu, marge: s.marge + e.agg.margeAvancement }), { vendu: 0, marge: 0 });
    // Logements rattachés HORS avenants (projet avenants, tâche 3) ; avenants à part.
    const nbRattaches = logementsDe(chantiers.filter((c) => c.operation_id)).length;
    const nbAvenantsRattaches = chantiers.filter((c) => c.operation_id && estAvenant(c)).length;
    const ongletInfo = ONGLETS_OPERATIONS.find((o) => o.id === ongletActif) || ONGLETS_OPERATIONS[1];
    const entreesOnglet = parOperation.filter(({ op }) => (repartition.statutParOperation[op.id]?.statut || "vide") === ongletActif);
    const casesStatuts = tuilesStatutsOperations({ compteurs: operations === null ? null : repartition.compteurs, ongletActif });
    const casesTotaux = tuilesTotauxOnglet({ charge: operations !== null && etat.charge, entrees: entreesOnglet, eur, libelleOnglet: ongletInfo.label });
    const ORANGE_HERO = HERO.tons.orange;
    const COULEUR_TON = {
      [TONS_LISTE_OP.OK]: "#4ade80", [TONS_LISTE_OP.ATTENTION]: ORANGE_HERO,
      [TONS_LISTE_OP.ALERTE]: "#f87171", [TONS_LISTE_OP.INCONNU]: ORANGE_HERO,
    };
    const ICONE_TOTAL = { vendu: Wallet, marge: TrendingUp, logements: HardHat };
    const sep = <span aria-hidden="true" style={{ color: "rgba(255,255,255,0.5)" }}>·</span>;
    const listeVide = operations !== null && etat.charge && operations.length === 0;

    return (
      <div className="pops-list" data-mobile-defilement="liste" ref={defilement.refConteneur} onScroll={defilement.surDefilementListe}
        style={{ flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", background: bg, padding: "28px 32px" }}>
        <style>{`
          .operation-card { transition: transform .18s, box-shadow .18s; cursor: pointer; border-radius: 16px; }
          .operation-card:hover { transform: translateY(-3px); box-shadow: 0 16px 34px rgba(16,24,40,0.14); }
          .operation-card:focus-visible { outline: 2px solid ${acc.accent}; outline-offset: 2px; }
          .pops-case:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
          @media(max-width:768px) { .operations-grid { grid-template-columns: 1fr !important; } .pops-list { padding: 14px 12px 96px !important; } }
        `}</style>

        {creation === "operation" && (
          <ModaleNouvelleOperation T={T} nbOperations={(operations || []).length} onClose={() => setCreation(null)}
            onCree={(nouvelle) => {
              setCreation(null);
              if (!nouvelle) return;
              setOperations((l) => [...(l || []), nouvelle]);
              ouvrirOp(nouvelle.id);
            }}/>
        )}

        {/* ── Bandeau : même langage que Banque, Validation et la page d'une opération ── */}
        <div style={{ marginBottom: 16 }}>
          <MobileHero accent={acc.accent}
            eyebrow={
              <span style={{ textTransform: "none", display: "inline-flex", alignItems: "center", gap: "4px 8px", flexWrap: "wrap" }}>
                <span>Vos opérations et leurs logements, rangées par statut</span>
              </span>
            }
            title={
              <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                <Icon as={Building2} size={24} style={{ color: acc.accent }}/>
                <h1 style={{ fontSize: "inherit", fontWeight: 800, color: "#fff", letterSpacing: -0.4, margin: 0 }}>Opérations</h1>
              </span>
            }
            right={(peutCreer || onOuvrirAdmin) ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                {peutCreer && (
                  <button type="button" data-operations-nouvelle onClick={() => setCreation("operation")} title="Créer une nouvelle opération" style={{
                    display: "inline-flex", alignItems: "center", gap: 7, padding: "8px 13px", flexShrink: 0,
                    borderRadius: RADIUS.md, border: "none", background: "#FFC300",
                    color: "#000", fontWeight: 800, fontSize: FONT.sm.size, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
                    ...(isMobile ? { minHeight: 40 } : null),
                  }}>
                    <Icon as={Plus} size={15}/> Nouvelle opération
                  </button>
                )}
                {onOuvrirAdmin && (
                  <button type="button" onClick={onOuvrirAdmin} title="Modifier les opérations dans Réglages → Opérations" style={{
                    display: "inline-flex", alignItems: "center", gap: 7, padding: "8px 13px", flexShrink: 0,
                    borderRadius: RADIUS.md, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.1)",
                    color: "#fff", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
                    ...(isMobile ? { minHeight: 40 } : null),
                  }}>
                    <Icon as={Settings} size={15}/> {isMobile ? "Réglages" : "Ouvrir les Réglages"}
                  </button>
                )}
              </span>
            ) : null}>
            {/* Ancien sous-titre, mêmes compteurs. */}
            <div style={{ marginTop: 8, fontSize: 12.5, color: HERO.sous, display: "flex", alignItems: "center", gap: "4px 8px", flexWrap: "wrap" }}>
              <span>{(operations || []).length} opération{(operations || []).length > 1 ? "s" : ""}</span>
              {sep}
              <span>{nbRattaches} logement{nbRattaches > 1 ? "s" : ""} rattaché{nbRattaches > 1 ? "s" : ""}{nbAvenantsRattaches > 0 ? ` ${texteAvenantsEnPlus(nbAvenantsRattaches)}` : ""}</span>
              {sansOperation > 0 && <>{sep}<span>{sansOperation} chantier{sansOperation > 1 ? "s" : ""} hors opération</span></>}
            </div>

            {!listeVide && (
              <>
                {/* Nombre d'opérations par statut : un clic ouvre l'onglet. */}
                <div data-operations-statuts style={{ marginTop: 14, display: "grid", gridTemplateColumns: isMobile ? "repeat(3, minmax(0, 1fr))" : "repeat(5, minmax(0, 1fr))", gap: 8 }}>
                  {casesStatuts.map((c) => (
                    <HeroTuile key={c.cle} className="pops-case" data-operations-statut={c.cle}
                      onClick={() => choisirOnglet(c.cle)} actif={c.actif} accent={acc.accent} title={`Afficher l'onglet ${c.libelle}`}
                      valeur={c.valeur} libelle={c.libelle} libelleEnBas
                      style={{ gap: 2, borderRadius: 12, padding: "8px 11px" }} valeurStyle={{ letterSpacing: 0, lineHeight: 1.1 }}/>
                  ))}
                </div>

                {/* Totaux de l'onglet affiché = sommes des cartes ci-dessous. */}
                <div style={{ marginTop: 12, fontSize: 11.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: HERO.libelle }}>
                  Onglet « {ongletInfo.label} »
                </div>
                <div data-operations-totaux style={{ marginTop: 6, display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                  {casesTotaux.map((t) => (
                    <HeroTuile key={t.cle} data-operations-total={t.cle}
                      icone={t.cle === "marge" && t.tonValeur === TONS_LISTE_OP.ALERTE ? TrendingDown : (ICONE_TOTAL[t.cle] || Wallet)} couleurIcone={acc.accent}
                      libelle={t.libelle} valeur={t.valeur} couleurValeur={COULEUR_TON[t.tonValeur] || "#fff"}
                      valeurStyle={{ fontSize: isMobile ? 16 : 18, letterSpacing: -0.3, overflowWrap: "anywhere" }}
                      sous={t.sous || null} couleurSousTexte={COULEUR_TON[t.tonSous]}
                      style={{ gap: 4, ...(isMobile && t.cle === "logements" ? { gridColumn: "1 / -1" } : {}) }}/>
                  ))}
                </div>

                {/* Anciens totaux du haut de page (toutes opérations confondues), mêmes expressions. */}
                {operations !== null && etat.charge && (
                  <div data-operations-toutes style={{ marginTop: 10, fontSize: 12.5, color: HERO.sous, display: "flex", alignItems: "center", gap: "4px 8px", flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 700 }}>Toutes opérations :</span>
                    <span>{operations.length} opération{operations.length > 1 ? "s" : ""}</span>
                    {sep}
                    <span>Vendu HT {eur(totaux.vendu)}</span>
                    {sep}
                    <span>Marge à l'avancement <span style={{ fontWeight: 800, color: totaux.marge >= 0 ? HERO.tons.vert : HERO.tons.rouge }}>{eur(totaux.marge)}</span></span>
                  </div>
                )}
              </>
            )}
          </MobileHero>
        </div>

        {bandeauErreurs && <div style={{ marginBottom: 14 }}>{bandeauErreurs}</div>}

        {operations === null || !etat.charge ? (
          <div style={{ textAlign: "center", color: textMuted, padding: 80, fontSize: FONT.base.size }}>Chargement…</div>
        ) : (operations.length === 0 ? (
          <MobileCard T={T} style={{ padding: "8px 16px 24px", textAlign: "center" }}>
            <MobileEmptyState T={T} icon={Building2} title="Aucune opération pour le moment."
              hint={peutCreer ? "Créez la première avec « Nouvelle opération », puis ajoutez-y ses chantiers." : "Les opérations se créent dans Réglages → Opérations, puis chaque chantier s'y rattache."}/>
            {onOuvrirAdmin && (
              <button onClick={onOuvrirAdmin} style={{
                display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 16px",
                borderRadius: RADIUS.md, border: `1px solid ${acc.border}`, background: acc.bg10,
                color: acc.accent, fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer", fontFamily: "inherit",
              }}>
                <Icon as={Settings} size={15}/> Ouvrir les Réglages
              </button>
            )}
          </MobileCard>
        ) : (
          <>
            {/* ── Lot 5 : onglets par statut calculé de l'opération (pastilles, compteurs) ── */}
            <MenuOngletsHorizontal T={T} acc={acc} actif={ongletActif} onChange={choisirOnglet}
              ariaLabel="Statut des opérations"
              onglets={ONGLETS_OPERATIONS.map((o) => ({ id: o.id, label: o.label, compte: repartition.compteurs[o.id] || 0 }))}/>

            {(repartition.compteurs[ongletActif] || 0) === 0 && (
              <MobileCard T={T}>
                <MobileEmptyState T={T} icon={Building2} title={ongletInfo.vide}/>
              </MobileCard>
            )}

            <div className="operations-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
              {parOperation.filter(({ op }) => (repartition.statutParOperation[op.id]?.statut || "vide") === ongletActif).map(({ op, chantiersOp, agg }) => {
                const av = avancementCarteOperation(agg);
                const apercu = apercuLogements(chantiersOp, 4);
                const so = statutOperation(chantiersOp);
                return (
                  <div key={op.id} className="operation-card" role="button" tabIndex={0}
                    aria-label={`Ouvrir l'opération ${op.nom}`}
                    onClick={() => ouvrirOp(op.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrirOp(op.id); } }}>
                    <MobileCard T={T} accent={op.couleur || "#888"} style={{ height: "100%", overflow: "hidden", boxSizing: "border-box" }}>
                      <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                          <span style={{ marginTop: 6 }}><StatusDot color={op.couleur || "#888"} size={10}/></span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: FONT.md.size + 1, fontWeight: 800, color: text, letterSpacing: -0.2, overflow: "hidden", textOverflow: "ellipsis" }}>{op.nom}</div>
                            <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginTop: 2, display: "flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                              <Icon as={MapPin} size={11}/>
                              {op.adresse
                                ? <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{op.adresse}</span>
                                : <span style={{ fontStyle: "italic" }}>adresse non renseignée</span>}
                            </div>
                          </div>
                          <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                            <BadgeStatut operation statut={so.statut} title={`Statut calculé : ${so.raison}`}/>
                            <BadgeSousTraitance badge={badgeSousTraitanceOperation(chantiersOp)}/>
                            {passerellesActives && afficherBadgeTransmis(op, liensInvest.parOperation.get(String(op.id))) && <BadgeTransmisInvest/>}
                          </span>
                        </div>

                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          <span style={{
                            fontSize: FONT.xs.size, fontWeight: 700, padding: "3px 10px", borderRadius: RADIUS.pill,
                            background: acc.bg10, color: acc.accent, whiteSpace: "nowrap",
                            display: "inline-flex", alignItems: "center", gap: 5,
                          }}>
                            <Icon as={HardHat} size={11}/> {texteNombreLogements(agg.nbLogements, agg.nbAvenants)}
                          </span>
                          {chantiersOp.length > 0 && Object.entries(agg.statuts).map(([sId, n]) => {
                            const s = STATUTS[sId];
                            return (
                              <span key={sId} style={{
                                fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: RADIUS.pill,
                                color: s.color, background: s.bg, border: `1px solid ${s.color}40`,
                              }}>{n} {s.label.toLowerCase()}</span>
                            );
                          })}
                        </div>

                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: FONT.xs.size + 1, color: textSub, marginBottom: 5 }}>
                            <span>Avancement</span>
                            {av.calculable
                              ? <span style={{ fontWeight: 800, color: text }}>{av.texte}</span>
                              : <span style={{ fontWeight: 700, fontStyle: "italic", color: textMuted }} title="Aucun logement chiffré (phasage avec prix de vente)">{av.texte}</span>}
                          </div>
                          {av.calculable && <ProgressBar value={agg.avancement} color={op.couleur}/>}
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, borderTop: `1px solid ${border}`, paddingTop: 10 }}>
                          <div>
                            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: .7, textTransform: "uppercase", color: textMuted }}>Vendu HT</div>
                            <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: text }}>{agg.vendu > 0 ? eur(agg.vendu) : "—"}</div>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: .7, textTransform: "uppercase", color: textMuted }}>Marge à l'avancement</div>
                            <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: agg.vendu > 0 ? couleurMarge(agg.margeAvancement, agg.margeAvancementPct ?? 0) : textMuted }}>
                              {agg.vendu > 0 ? `${eur(agg.margeAvancement)}${agg.margeAvancementPct != null ? ` · ${pctTxt(agg.margeAvancementPct)}` : ""}` : "—"}
                            </div>
                          </div>
                        </div>

                        {/* Mini-liste des logements (ordre de la page). */}
                        {apercu.visibles.length > 0 && (
                          <div data-operation-apercu-logements style={{ display: "flex", flexDirection: "column", gap: 4, borderTop: `1px solid ${border}`, paddingTop: 8 }}>
                            {apercu.visibles.map((l) => {
                              const st = STATUTS[l.statut] || null;
                              return (
                                <div key={l.id} data-apercu-niveau={l.niveau} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: FONT.xs.size + 1, color: textSub, minWidth: 0, flexWrap: l.role === "avenant_orphelin" ? "wrap" : "nowrap" }}>
                                  <TraitBranche branche={l} T={T}/>
                                  <StatusDot color={st ? st.color : "#9ca3af"} size={7}/>
                                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>{l.nom}</span>
                                  <MentionAvenant branche={l} T={T}/>
                                  <span style={{ color: textMuted, whiteSpace: "nowrap", fontSize: FONT.xs.size }}>{st ? st.label.toLowerCase() : "statut inconnu"}</span>
                                </div>
                              );
                            })}
                            {(apercu.reste > 0 || apercu.resteAvenants > 0) && (
                              <div style={{ fontSize: FONT.xs.size, color: textMuted }}>
                                {apercu.reste > 0 ? `+ ${apercu.reste} autre${apercu.reste > 1 ? "s" : ""} logement${apercu.reste > 1 ? "s" : ""}` : ""}
                                {apercu.resteAvenants > 0 ? `${apercu.reste > 0 ? " " : ""}${texteAvenantsEnPlus(apercu.resteAvenants)}` : ""}
                              </div>
                            )}
                          </div>
                        )}

                        {agg.nbAvecPhasage < chantiersOp.length && (
                          <div style={{ fontSize: FONT.xs.size, color: textMuted, fontStyle: "italic" }}>
                            {texteSansPhasage(agg)}
                          </div>
                        )}
                      </div>
                    </MobileCard>
                  </div>
                );
              })}
            </div>
          </>
        ))}
      </div>
    );
  }

  // ─── VUE DÉTAILLÉE ──────────────────────────────────────────────────────────
  const { op, chantiersOp, agg, branches } = selection;
  const margeColor = agg.vendu > 0 ? couleurMarge(agg.margeAvancement, agg.margeAvancementPct ?? 0) : textMuted;

  // ─── « Tout sous-traiter » / « Tout repasser en interne » (sous-traités, tâche 3) ──
  // Pose mode_execution sur chaque chantier pris en compte de l'opération,
  // après confirmation, par le circuit habituel des chantiers
  // (saveConfig("chantiers", …) → sauverChantiers : seuls les chantiers
  // modifiés, et seulement ce champ, sont écrits). Aucun chiffre recalculé.
  const basculerSousTraitance = async (mode) => {
    if (basculeST || !saveConfig) return;
    const plan = planBasculeOperation(chantiers, op.id, mode);
    const question = texteConfirmationBascule(plan, op.nom);
    if (!question) return;
    if (!window.confirm(question)) return;
    setBasculeST(true);
    try {
      if (setChantiers) setChantiers(plan.liste);
      const r = await saveConfig("chantiers", plan.liste);
      setNotif(messageResultatBascule(plan, r));
    } catch (e) {
      setNotif(messageResultatBascule(plan, { erreurs: [e?.message || String(e)] }));
    } finally {
      setBasculeST(false);
    }
  };

  // ─── EXPORT PDF « Dossier d'opération » ─────────────────────────────────────
  // Gabarit Profero commun (operationDoc.js). Deux parties :
  //   • la synthèse FINANCIÈRE historique (chiffres clés, prévisionnel vs réel,
  //     détail par logement) — inchangée, c'est un document interne ;
  //   • la PRÉPARATION de chaque logement, ajoutée ici : synthèse et phases
  //     dans l'ordre réel. Le détail (tâches, matériaux) reste dans le dossier
  //     propre à chaque chantier — sur cinq logements il ferait 60 à 100 pages.
  //
  // Source de la préparation : la RPC ouvrier_preparation_chantier, la même que
  // l'espace ouvrier et que le dossier de chantier. Rien n'est reconstruit.
  const exportFichePDF = async () => {
    if (pdfBusy) return;
    // Fenêtre ouverte SYNCHRONEMENT dans le geste du clic : après un await,
    // Safari (et Chrome en mode strict) la bloquerait.
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
    const ecranSimple = (titre, texte, couleur) => {
      const e = (v) => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      return `<!doctype html><html lang='fr'><head><meta charset='UTF-8'><title>${e(titre)}</title></head>`
        + `<body style="font-family:Arial,Helvetica,sans-serif;padding:48px;color:#1a1f2e;">`
        + `<div style="font-size:18px;font-weight:700;color:${couleur};">${e(titre)}</div>`
        + `<div style="font-size:14px;color:#5b6a8a;margin-top:8px;line-height:1.6;">${e(texte)}</div>`
        + `</body></html>`;
    };
    w.document.write(ecranSimple("Préparation du dossier d'opération…",
      `Chargement de la préparation de ${chantiersOp.length} chantier${chantiersOp.length > 1 ? "s" : ""} (avenants compris).`, "#1a1f2e"));
    w.document.close();
    setPdfBusy(true);
    try {
      const lignes = chantiersOp.map((c) => {
        const s = STATUTS[c.statut] || STATUTS.en_cours;
        return {
          nom: c.nom, couleur: c.couleur,
          statutLabel: s.label, statutColor: s.color,
          b: finParChantier[c.id]?.finance.brut || null,
        };
      });

      // Contexte commun (adresses, équipes, dates). Chaque source est
      // tolérante : son échec retire une ligne d'information du document, il
      // n'empêche jamais de l'imprimer.
      const [adrRes, groupesTypes, equipes, planning] = await Promise.all([
        supabase.from("planning_config").select("value").eq("key", "chantier_adresses").maybeSingle()
          .then(r => r.data?.value || {}, () => ({})),
        loadGroupesTypes().catch(() => []),
        loadEquipes().catch(() => []),
        loadPhasagesOperation(chantiersOp).catch(() => ({ chantiers: [] })),
      ]);

      // Préparations : une RPC par logement, en parallèle mais BORNÉ — une
      // opération de vingt logements ne doit pas ouvrir vingt requêtes d'un
      // coup. Chaque échec est capturé et devient un encadré dans la fiche du
      // chantier concerné : les autres s'impriment normalement.
      const CONCURRENCE = 4;
      const payloads = new Array(chantiersOp.length);
      let curseur = 0;
      const ouvrier = async () => {
        for (;;) {
          const i = curseur++;
          if (i >= chantiersOp.length) return;
          try {
            const { data, error } = await supabase.rpc("ouvrier_preparation_chantier", {
              p_chantier_id: chantiersOp[i].id,
            });
            if (error) throw new Error(error.message);
            // data null = garde d'appelant de la RPC (profil inactif) : ce
            // n'est pas une préparation vide, c'est un refus. On le dit.
            if (!data) throw new Error("réponse vide (droits ou profil inactif)");
            payloads[i] = { data, erreur: "" };
          } catch (e) {
            console.error("ouvrier_preparation_chantier", chantiersOp[i]?.id, e);
            payloads[i] = { data: null, erreur: e?.message || String(e) };
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCE, chantiersOp.length) }, ouvrier));

      const parChantierPlanning = {};
      (planning?.chantiers || []).forEach((row) => { parChantierPlanning[row?.chantier?.id] = row; });
      const nomEquipe = (groupeTypeId) => {
        if (!groupeTypeId) return null;
        const gt = groupesTypes.find(t => t.id === groupeTypeId);
        if (!gt?.equipe_id) return null;
        return equipes.find(e => e.id === gt.equipe_id)?.nom || null;
      };
      const jourFR = (iso) => {
        if (!iso) return "";
        const d = new Date(iso);
        return isNaN(d.getTime()) ? "" : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
      };

      const preparations = chantiersOp.map((c, i) => {
        const s = STATUTS[c.statut] || STATUTS.en_cours;
        const row = parChantierPlanning[c.id];
        // Équipes réellement affectées, dédupliquées, dans l'ordre des groupes.
        const eqs = [];
        (row?.groupes || []).forEach((g) => {
          const n = nomEquipe(g.groupe_type_id);
          if (n && !eqs.includes(n)) eqs.push(n);
        });
        return {
          chantier: { id: c.id, nom: c.nom, couleur: c.couleur },
          statutLabel: s.label, statutColor: s.color,
          adresse: (adrRes?.[c.id]?.adresse || "").trim(),
          planning: { debut: jourFR(row?.bornes?.debut), fin: jourFR(row?.bornes?.fin) },
          equipes: eqs,
          resume: resumePreparation(payloads[i]?.data || null, payloads[i]?.erreur || ""),
        };
      });
      const totaux = totauxOperation(preparations.map(p => p.resume));

      const html = buildOperationDocHTML({
        op, agg, lignes, preparations, totaux,
        logoUrl: `${window.location.origin}${LOGO_RENO_H}`,
        dateGen: new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })
          + " à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      });
      w.document.open();
      w.document.write(html);
      w.document.close();
      w.document.title = `DossierOperation-${(op.nom || "operation").replace(/[^a-zA-Z0-9-_]/g, "_")}`;
      // Attendre le logo + les polices Google (Barlow) avant d'imprimer.
      await new Promise((res) => {
        const debut = Date.now();
        const tick = () => {
          const imgs = Array.from(w.document.images || []);
          if ((w.document.readyState === "complete" && imgs.every(i => i.complete)) || Date.now() - debut > 8000) res();
          else setTimeout(tick, 150);
        };
        tick();
      });
      try { await (w.document.fonts?.ready || Promise.resolve()); } catch { /* repli Arial */ }
      setTimeout(() => { w.focus(); w.print(); }, 200);
    } catch (e) {
      console.error("Export dossier d'opération:", e);
      try {
        w.document.open();
        w.document.write(ecranSimple("Erreur de génération", e?.message || String(e), "#c0392b"));
        w.document.close();
      } catch { /* fenêtre déjà fermée par l'utilisateur */ }
      alert("Erreur génération du dossier d'opération : " + (e?.message || e));
    } finally {
      setPdfBusy(false);
    }
  };

  // ─── EXPORT MARKDOWN « source ChatGPT » ────────────────────────────────────
  // Un seul fichier .md : synthèse de l'opération + fiche complète de chaque
  // chantier. Rien n'est recalculé — les chiffres sont ceux de `finParChantier`
  // (computeChantierFinance), les phasages ceux déjà chargés au montage ; les
  // sources annexes (comptes rendus, commandes, réserves…) sont lues en UNE
  // requête par table pour toute l'opération, jamais une par chantier.
  const exporterMarkdown = async () => {
    if (mdBusy) return;
    setMdBusy(true);
    setNotif(null);
    try {
      const { nomFichier, erreurs, restrictions, nbChantiers } = await exporterOperationMarkdown({
        op,
        chantiersOp,
        phasagesParChantier: etat.phasagesParChantier,
        pointagesParChantier: etat.ptsByChantier,
        finParChantier,
        agg,
        cfg: etat.cfg,
        statutsLabels: Object.fromEntries(Object.entries(STATUTS).map(([k, v]) => [k, v.label])),
        maintenant: new Date(),
      });
      // L'export relit ses propres sources : les erreurs du chargement initial
      // de l'écran ne le concernent plus. Deux causes d'incomplétude, dites
      // séparément — une panne de lecture, ou une catégorie fermée au rôle.
      const pannes = erreurs || [];
      const fermees = restrictions || [];
      const libelle = `${nomFichier} téléchargé — ${nbChantiers} chantier${nbChantiers > 1 ? "s" : ""} exporté${nbChantiers > 1 ? "s" : ""}`;
      setNotif(pannes.length === 0 && fermees.length === 0
        ? { ton: "ok", texte: `${libelle}.` }
        : {
          ton: pannes.length > 0 ? "alerte" : "ok",
          texte: `${libelle}. `
            + (pannes.length > 0 ? `Sources illisibles : ${pannes.join(" — ")}. ` : "")
            + (fermees.length > 0 ? `${fermees.length} catégorie${fermees.length > 1 ? "s" : ""} non accessible${fermees.length > 1 ? "s" : ""} avec votre rôle. ` : "")
            + "Le fichier signale lui-même les sections concernées.",
        });
    } catch (e) {
      console.error("Export Markdown opération :", e);
      setNotif({ ton: "erreur", texte: `Export impossible : ${e?.message || e}. Aucun fichier n'a été produit.` });
    } finally {
      setMdBusy(false);
    }
  };

  // Barre de décomposition du vendu : MO / matériaux / FG / marge. Si les coûts
  // dépassent le vendu, la base devient les coûts (la marge négative se lit
  // alors dans les KPI, pas dans la barre).
  const coutTotal = agg.moReel + agg.mat + agg.fg;
  const baseBarre = Math.max(agg.vendu, coutTotal);
  const segments = baseBarre > 0 ? [
    { label: "Coût MO",     val: agg.moReel, color: "#f5a623" },
    { label: "Matériaux",   val: agg.mat,    color: "#5b8af5" },
    { label: "Frais gén.",  val: agg.fg,     color: "#c084fc" },
    ...(agg.marge > 0 ? [{ label: "Budget restant", val: agg.marge, color: "#9ca3af" }] : []),
  ].filter((s) => s.val > 0) : [];

  // Diagramme financier consolidé de l'opération (mêmes briques que le
  // consolidé entreprise) : un logement sans référence figée n'entre pas dans
  // les courbes de référence.
  const entrees = chantiersOp
    .filter((c) => finParChantier[c.id])
    .map((c) => ({
      chantierId: c.id, nom: c.nom,
      reelles: finParChantier[c.id].reelles,
      reference: finParChantier[c.id].reference,
    }));
  const consolide = consoliderSeries(entrees);
  // Production générée : somme des logements, mois complets seulement.
  const relevesPrets = relevesOp.cle === idsProduction && relevesOp.lignes;
  const productionOp = relevesPrets
    ? consoliderProductionGeneree(entrees.map((e) => ({
        chantierId: e.chantierId, nom: e.nom,
        serie: serieProductionGeneree(relevesOp.lignes.filter((r) => r.chantier_id === e.chantierId)),
      })))
    : null;
  const dataGraphe = (() => {
    const rows = ajouterProductionAuGraphe(
      fusionnerSeriesPourGraphe({ reelles: consolide.reelles, reference: consolide.reference }), productionOp);
    if (periode === "tout") return rows;
    const d = new Date(); d.setMonth(d.getMonth() - parseInt(periode, 10) + 1);
    const cutoff = d.toISOString().slice(0, 7);
    return rows.filter((r) => r.mois >= cutoff);
  })();

  // Message « aucun chantier » : affiché dans les onglets qui dépendent des
  // chantiers ; l'onglet « Client et chargé d'affaires » reste accessible.
  const aucunChantier = (
    <div style={{ textAlign: "center", padding: 60, color: textMuted }}>
      <div style={{ fontSize: FONT.base.size, fontWeight: 600, marginBottom: 8 }}>Aucun chantier rattaché à cette opération.</div>
      <div style={{ fontSize: FONT.sm.size }}>{peutCreer ? "Ajoutez-en un avec « Ajouter un chantier » en haut de la page, ou depuis Chiffrage → « Nouveau chiffrage »." : "Un nouveau chantier se crée depuis Chiffrage → « Nouveau chiffrage » (opération → chantier → client)."} Le déplacement d'un chantier existant se fait dans Réglages → Chantiers.</div>
      {peutCreer && (
        <button type="button" onClick={() => setCreation("chantier")} style={{
          marginTop: 14, display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 16px",
          borderRadius: RADIUS.md, border: "none", background: "#FFC300",
          color: "#000", fontWeight: 800, fontSize: FONT.sm.size, cursor: "pointer", fontFamily: "inherit",
        }}>
          <Icon as={Plus} size={15}/> Ajouter un chantier
        </button>
      )}
    </div>
  );

  const th = { textAlign: "right", padding: "8px 10px", fontWeight: 700, fontSize: FONT.xs.size, textTransform: "uppercase", letterSpacing: .6, color: textMuted, whiteSpace: "nowrap" };
  const td = { padding: "9px 10px", textAlign: "right", fontSize: FONT.sm.size, color: textSub, whiteSpace: "nowrap" };

  return (
    <div className="pops-detail" data-mobile-defilement="fiche" ref={defilement.refConteneur}
      style={{ flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", background: bg, padding: "24px 32px 40px" }}>
      {creation === "chantier" && (
        <ModaleNouveauChantier T={T} operation={op} chantiers={chantiers} setChantiers={setChantiers} onClose={() => setCreation(null)}
          onCree={() => setCreation(null)}/>
      )}
      <style>{`
        @media(max-width:768px) { .pops-detail { padding: 14px 12px 96px !important; } .pops-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } .pops-actions { width: 100%; } .pops-export-menu { min-width: 0 !important; } .pops-titre h1 { font-size: 22px !important; } }
        .pops-export-item:hover:not(:disabled) { background: rgba(128,128,128,0.12) !important; }
        .pops-row-clic:hover { background: ${acc.bg10}; }
        .p2-kpi-clic { transition: border-color .12s, transform .12s, box-shadow .12s; }
        .p2-kpi-clic:hover { border-color: ${acc.accent} !important; transform: translateY(-1px); box-shadow: 0 4px 14px rgba(16,24,40,0.12); }
      `}</style>
      {/* Tâche 4b (mobile) : onglets Facturation, Chemin de fer, Planifier,
          Client, Localisation et notes lisibles et utilisables au doigt —
          téléphone seulement. */}
      <style>{CSS_ONGLETS_MOBILE}</style>

      {/* ── Bandeau (tâche 10, même langage que Banque et Validation) : retour,
          adresse, logements, nom = changement d'opération, statut calculé,
          Fiche sécurité, Exporter ▾, client et chargé d'affaires (tâche 1),
          puis les chiffres clés en cases cliquables (bandeauOperation.mjs). ── */}
      {(() => {
        const so = statutOperation(chantiersOp);
        // Client de l'opération : même lecture que le bloc « Client et chargé
        // d'affaires » (fiche client → libelleClient ; absente → « introuvable »).
        const listeClients = clientsEntete.clients;
        const clientOp = op.client_id && listeClients ? listeClients.find((c) => c.id === op.client_id) : null;
        const texteClient = !op.client_id ? "aucun client"
          : listeClients === null ? "client : lecture…"
          : clientOp ? libelleClient(clientOp)
          : clientsEntete.erreur ? "client illisible" : "client introuvable";
        const clientManquant = !op.client_id || (listeClients !== null && !clientOp);
        const texteCA = op.charge_affaires_id ? (op.charge_affaires_nom || "chargé d'affaires introuvable") : "aucun chargé d'affaires";
        const sep = <span aria-hidden="true" style={{ color: "rgba(255,255,255,0.5)" }}>·</span>;
        const ORANGE_HERO = HERO.tons.orange;
        // Boutons du bandeau : translucides sur fond sombre (comme Validation).
        const btnHero = {
          display: "inline-flex", alignItems: "center", gap: 7, padding: "8px 13px", minHeight: 38,
          borderRadius: 11, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.08)",
          color: "#fff", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
        };
        const exportEnCours = pdfBusy || mdBusy;
        const itemExport = (busy) => ({
          display: "flex", alignItems: "center", gap: 9, width: "100%", textAlign: "left",
          padding: "9px 12px", border: "none", borderRadius: RADIUS.md, background: "transparent",
          ...(isMobile ? { minHeight: 44 } : null),
          color: busy ? textMuted : text, fontSize: FONT.sm.size, fontWeight: 600,
          cursor: busy ? "default" : "pointer", fontFamily: "inherit",
        });
        const basculerExport = () => {
          const r = exportRef.current?.getBoundingClientRect();
          if (r) setExportPos({ top: Math.round(r.bottom + 6), right: Math.max(8, Math.round(window.innerWidth - r.right)) });
          setExportOuvert((v) => !v);
        };

        const statut = (
          <span title={`Statut calculé : ${so.raison}`} style={{
            display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 12px", borderRadius: 11, whiteSpace: "nowrap",
            background: HERO.caseFond, border: `1px solid ${HERO.caseBordure}`,
            color: "#fff", fontSize: 12.5, fontWeight: 800,
          }}>
            <StatusDot color={so.color}/> {so.label}
          </span>
        );
        // Chantiers sous-traités (tâche 3) : badge et raccourcis. Les
        // raccourcis ne sont proposés qu'à ceux qui peuvent créer un chantier
        // ici, et seulement s'il y a un chantier pris en compte à basculer.
        const badgeST = badgeSousTraitanceOperation(chantiersOp);
        const raccourcisST = peutCreer && saveConfig ? raccourcisSousTraitance(chantiersOp) : { toutSousTraiter: false, toutInterne: false };
        const actions = (
          <div className="pops-actions" style={{ position: "relative", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: isMobile ? "flex-start" : "flex-end" }}>
            {statut}
            <BadgeSousTraitance badge={badgeST} surFondSombre/>
            {raccourcisST.toutSousTraiter && (
              <button type="button" data-operation-tout-sous-traiter disabled={basculeST}
                onClick={() => basculerSousTraitance(MODE_SOUS_TRAITE)}
                title="Passer tous les chantiers de l'opération en « Sous-traité » (le sous-traitant et le montant se règlent ensuite sur chaque chantier)"
                style={{ ...btnHero, opacity: basculeST ? 0.75 : 1 }}>
                <Icon as={Briefcase} size={15}/> {basculeST ? "Enregistrement…" : "Tout sous-traiter"}
              </button>
            )}
            {raccourcisST.toutInterne && (
              <button type="button" data-operation-tout-interne disabled={basculeST}
                onClick={() => basculerSousTraitance(MODE_INTERNE)}
                title="Repasser tous les chantiers de l'opération en « Interne » (sous-traitant et montant déjà saisis conservés)"
                style={{ ...btnHero, opacity: basculeST ? 0.75 : 1 }}>
                <Icon as={HardHat} size={15}/> {basculeST ? "Enregistrement…" : "Tout repasser en interne"}
              </button>
            )}
            {peutCreer && (
              <button type="button" data-operation-ajouter-chantier onClick={() => setCreation("chantier")}
                title="Ajouter un chantier à cette opération" style={btnHero}>
                <Icon as={Plus} size={15}/> Ajouter un chantier
              </button>
            )}
            {/* Fiche de préparation sécurité : bloc Bâtiment + une fiche par chantier. */}
            <button onClick={() => setFicheSecuOuverte(true)}
              title="Fiche de préparation sécurité : données du bâtiment et état de la fiche de chaque chantier"
              style={btnHero}>
              <Icon as={ShieldCheck} size={15}/> Fiche sécurité
            </button>
            {/* Exporter ▾ : Dossier PDF (finances + préparation de chaque
                logement) et fichier Markdown pour un projet ChatGPT. Mêmes
                fonctions qu'avant, mêmes états « en cours ». Menu en position
                fixe : le bandeau coupe ce qui dépasse de son cadre. */}
            {chantiersOp.length > 0 && (
              <div ref={exportRef} className="pops-export-wrap" style={{ position: "relative" }}>
                <button type="button" onClick={basculerExport}
                  aria-haspopup="menu" aria-expanded={exportOuvert}
                  style={{ ...btnHero, opacity: exportEnCours ? 0.75 : 1 }}>
                  <Icon as={Download} size={15}/> {pdfBusy ? "Préparation…" : mdBusy ? "Génération…" : "Exporter"} <Icon as={ChevronDown} size={14}/>
                </button>
                {exportOuvert && (
                  <div role="menu" className="pops-export-menu" style={{
                    position: "fixed", zIndex: 900, minWidth: 260,
                    ...(isMobile ? { left: 12, right: 12, top: exportPos?.top ?? 120 } : { right: exportPos?.right ?? 24, top: exportPos?.top ?? 120 }),
                    background: T.surface, border: `1px solid ${border}`, borderRadius: 12,
                    boxShadow: "0 12px 30px rgba(16,24,40,0.24)", padding: 6,
                  }}>
                    <button type="button" role="menuitem" disabled={pdfBusy}
                      onClick={() => { setExportOuvert(false); exportFichePDF(); }}
                      title="Exporter le dossier de l'opération en PDF : synthèse financière et préparation de chaque logement (document interne, contient les marges)"
                      className="pops-export-item" style={itemExport(pdfBusy)}>
                      <Icon as={FileDown} size={15}/> {pdfBusy ? "Préparation…" : "Dossier PDF"}
                    </button>
                    <button type="button" role="menuitem" disabled={mdBusy}
                      onClick={() => { setExportOuvert(false); exporterMarkdown(); }}
                      title="Télécharger un fichier Markdown unique (synthèse de l'opération + détail complet de chaque chantier) à ajouter comme source d'un projet ChatGPT. Document interne : il contient les marges."
                      className="pops-export-item" style={itemExport(mdBusy)}>
                      <Icon as={FileText} size={15}/> {mdBusy ? "Génération…" : "Fichier pour ChatGPT (.md)"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );

        // Cases : valeurs DÉJÀ calculées par la page et ses onglets.
        const tuiles = tuilesBandeauOperation({
          charge: etat.charge, agg, eur,
          production: { attendu: !!idsProduction, pret: !!relevesPrets, erreur: relevesOp.cle === idsProduction ? relevesOp.erreur : null, serie: productionOp },
          facturation: { autorise: !!onOpenChantier, resultat: facturationOp.resultat, erreur: facturationOp.erreur, eur: eurFacturation },
          qcd: { agregat: tableauDeBord.agregat, libelle: libelleGlobalQCDOperation(tableauDeBord.agregat), erreur: qualiteOp.erreur },
        });
        const COULEUR_TON = {
          [TONS_BANDEAU_OP.OK]: "#4ade80", [TONS_BANDEAU_OP.ATTENTION]: ORANGE_HERO,
          [TONS_BANDEAU_OP.ALERTE]: "#f87171", [TONS_BANDEAU_OP.INCONNU]: ORANGE_HERO,
        };
        const ICONE_TUILE = { vendu: Wallet, avancement: Gauge, production: Activity, marges: agg.margeProbable < 0 ? TrendingDown : TrendingUp, facturation: Receipt, qcd: ShieldCheck };
        const NOM_ONGLET = { "tableau-de-bord": "Tableau de bord", financier: "Financier", facturation: "Facturation" };

        return (
          <div style={{ marginBottom: 16 }}>
            <MobileHero accent={acc.accent}
              eyebrow={
                <span style={{ textTransform: "none", display: "inline-flex", alignItems: "center", gap: "4px 8px", flexWrap: "wrap" }}>
                  <button type="button" data-mobile-retour onClick={() => ouvrirOp(null)} title="Revenir à la liste des opérations" style={{
                    display: "inline-flex", alignItems: "center", gap: 4, background: "transparent", border: "none", padding: 0,
                    color: "#fff", fontFamily: "inherit", fontSize: "inherit", fontWeight: 800, cursor: "pointer",
                    // Téléphone : cible assez grande pour le doigt (40 px).
                    ...(isMobile ? { minHeight: 40, padding: "0 10px 0 0" } : null),
                  }}>
                    <Icon as={ArrowLeft} size={13}/> Opérations
                  </button>
                  {sep}
                  {op.adresse
                    ? <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Icon as={MapPin} size={12}/>{op.adresse}</span>
                    : <span style={{ fontStyle: "italic", color: ORANGE_HERO }}>adresse non renseignée</span>}
                  {sep}
                  <span>{texteNombreLogements(agg.nbLogements, agg.nbAvenants)}</span>
                </span>
              }
              title={
                /* Nom de l'opération = titre ; un clic ouvre la liste des
                   opérations pour en changer (sélecteur natif posé sur le titre). */
                <div className="pops-titre" style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 8, maxWidth: "100%" }}>
                  <h1 style={{ fontSize: "inherit", fontWeight: 800, color: "#fff", letterSpacing: -0.4, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{op.nom}</h1>
                  <Icon as={ChevronDown} size={20} style={{ color: HERO.libelle, flexShrink: 0 }}/>
                  <select value={op.id} onChange={(e) => ouvrirOp(e.target.value)}
                    aria-label={`Changer d'opération (actuelle : ${op.nom})`} title="Changer d'opération"
                    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", fontSize: 16 }}>
                    {(operations || []).map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
                  </select>
                </div>
              }
              right={isMobile ? null : <div style={{ flexShrink: 0, maxWidth: "60%" }}>{actions}</div>}>
              {/* Client · chargé d'affaires + « Modifier » (→ onglet Client). */}
              <div style={{ marginTop: 8, fontSize: 12.5, color: HERO.sous, display: "flex", alignItems: "center", gap: "4px 8px", flexWrap: "wrap" }}>
                <Icon as={Users} size={13} style={{ color: HERO.libelle }}/>
                <span style={{ color: clientManquant ? ORANGE_HERO : HERO.sous, fontWeight: 600 }}>{texteClient}</span>
                {sep}
                <span style={{ color: op.charge_affaires_id ? HERO.sous : ORANGE_HERO, fontWeight: 600 }}>{texteCA}</span>
                <button type="button" onClick={() => setOnglet("client")}
                  title="Régler le client et le chargé d'affaires de l'opération et de ses chantiers"
                  style={{ background: "transparent", border: "none", padding: 0, marginLeft: 4, color: "#fff", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: "inherit", fontWeight: 800, ...(isMobile ? { minHeight: 40, padding: "0 8px" } : null) }}>
                  Modifier
                </button>
              </div>
              {isMobile && <div style={{ marginTop: 12 }}>{actions}</div>}
              {chantiersOp.length > 0 && (
                <div className="pops-tuiles" data-operation-bandeau style={{ marginTop: 14, display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                  {tuiles.map((t) => {
                    const qcdCouleur = t.statutQcd ? (QCD_COULEURS[t.statutQcd] || QCD_COULEURS.gris).color : null;
                    const couleurValeur = qcdCouleur || COULEUR_TON[t.tonValeur] || "#fff";
                    return (
                      <HeroTuile key={t.cle} data-operation-tuile={t.cle} className="pops-tuile"
                        onClick={() => setOnglet(t.onglet)} title={`Ouvrir l'onglet ${NOM_ONGLET[t.onglet] || t.onglet}`}
                        aria-current={onglet === t.onglet ? "true" : undefined}
                        icone={ICONE_TUILE[t.cle] || Gauge} couleurIcone={qcdCouleur || acc.accent} libelle={t.libelle}
                        valeur={
                          <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                            {qcdCouleur && <StatusDot color={qcdCouleur} size={10}/>}
                            <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{t.valeur}</span>
                          </span>
                        }
                        couleurValeur={couleurValeur} valeurStyle={{ fontSize: isMobile ? 16 : 18, letterSpacing: -0.3 }}
                        barre={t.barre} couleurBarre={acc.accent}
                        sous={t.sous || null} couleurSousTexte={COULEUR_TON[t.tonSous]}
                        style={{ gap: 4, ...(onglet === t.onglet ? { borderColor: "rgba(255,255,255,0.32)" } : {}) }}/>
                    );
                  })}
                </div>
              )}
            </MobileHero>
          </div>
        );
      })()}

      {ficheSecuOuverte && (
        <FicheSecuriteOperation T={T} acc={acc} op={op} chantiersOp={chantiersOp} profil={profil}
          onClose={() => setFicheSecuOuverte(false)}/>
      )}

      {notif && (
        <div style={{
          marginBottom: 14, padding: "10px 14px", borderRadius: 10, fontSize: 12.5, fontWeight: 600,
          display: "flex", alignItems: "flex-start", gap: 10,
          background: notif.ton === "ok" ? "rgba(34,197,94,.12)" : notif.ton === "alerte" ? "rgba(245,166,35,.12)" : "rgba(225,90,90,.12)",
          border: `1px solid ${notif.ton === "ok" ? "rgba(34,197,94,.4)" : notif.ton === "alerte" ? "rgba(245,166,35,.45)" : "rgba(225,90,90,.4)"}`,
          color: notif.ton === "ok" ? "#15803d" : notif.ton === "alerte" ? "#b97a10" : "#e15a5a",
        }}>
          <span style={{ flex: 1 }}>{notif.texte}</span>
          <button onClick={() => setNotif(null)} style={{
            border: "none", background: "transparent", color: "inherit",
            cursor: "pointer", fontFamily: "inherit", fontWeight: 800, fontSize: 13, lineHeight: 1,
          }} title="Masquer">×</button>
        </div>
      )}

      {bandeauErreurs && <div style={{ marginBottom: 14 }}>{bandeauErreurs}</div>}

      {/* ── Menu horizontal (projet refonte-page-operation-fiche-chantier) ──
          Remplace les pastilles Synthèse / Chemin de fer / Planifier.
          Tableau de bord : pour l'instant la synthèse du cycle de vie ;
          Financier : l'ancien onglet Synthèse, inchangé. */}
      {passerellesActives && liensInvest.erreur && (
        <div style={{ marginBottom: 14, fontSize: 12.5, color: "#d97706", fontWeight: 600 }}>
          {estMigrationAbsente({ message: liensInvest.erreur }) ? MESSAGE_MIGRATION_ABSENTE : `Provenance Invest illisible : ${liensInvest.erreur}`}
        </div>
      )}
      {passerellesActives && liensInvest.parOperation.get(String(op.id)) && (
        <ProvenanceInvestOperation T={T} op={op} lien={liensInvest.parOperation.get(String(op.id))} chantiersOp={chantiersOp}
          onAllerMarquerPerdu={() => setOnglet("client")} profil={profil} finParChantier={etat.charge ? finParChantier : null}/>
      )}
      {/* Mobile (12/12/2026) : repère de position de la barre, puis barre
          collée en haut de l'écran pendant le défilement (téléphone). */}
      {isMobile && <div ref={defilement.refRepereOnglets} aria-hidden="true"/>}
      <div data-mobile-onglets-colles={isMobile ? "oui" : undefined} style={styleBarreOngletsCollee(isMobile, bg, 12)}>
      <MenuOngletsHorizontal T={T} acc={acc} actif={onglet} onChange={setOnglet}
        style={isMobile ? { marginBottom: 8 } : undefined}
        ariaLabel={`Sections de l'opération ${op.nom}`}
        onglets={[
          { id: "tableau-de-bord", label: "Tableau de bord", icone: LayoutDashboard },
          // Tâche 5 : Facturation et Photo lisent les fiches chantier → mêmes
          // personnes que la fiche (onOpenChantier = canAccess(role, "chantiers")).
          ...(onOpenChantier ? [{ id: "facturation", label: "Facturation", icone: Receipt }] : []),
          { id: "financier", label: "Financier", icone: ChartBar },
          ...(onOpenChantier ? [{ id: "photo", label: "Photo", icone: Camera }] : []),
          { id: "chemin-de-fer", label: "Chemin de fer", icone: TrainFront },
          ...(peutPlanifier ? [{ id: "planifier", label: "Planifier", icone: CalendarClock }] : []),
          { id: "client", label: "Client et chargé d'affaires", icone: Users },
        ]}/>
      </div>

      <div role="tabpanel" aria-labelledby={`onglet-${onglet}`}>
      {onglet === "client" ? (
        /* Lot 2 : statut calculé, client et chargé d'affaires, Marquer perdu. */
        <OperationCommercial T={T} op={op} chantiersOp={chantiersOp} chantiers={chantiers}
          setChantiers={setChantiers} saveConfig={saveConfig} profil={profil}
          onClientsCharges={setClientsEntete}
          onOperationModifiee={(maj) => setOperations((l) => (l || []).map((o) => (o.id === maj.id ? { ...o, ...maj } : o)))}/>
      ) : onglet === "tableau-de-bord" ? (
        <>
          {/* Lot 3 : synthèse en lecture seule du cycle de vie de ses chantiers. */}
          {/* Lot 5 : c'est aussi la liste des chantiers de l'opération, chacun
              avec sa mini-frise ; un clic ouvre la fiche chantier. */}
          {/* Tâche 2 (refonte) : LA liste des logements — statut, mini-frise,
              avancement et voyant QCD de chacun — puis le QCD de l'opération.
              Le tableau de l'onglet Financier ne bouge pas. */}
          <SyntheseCycleVieOperation T={T} chantiersOp={chantiersOp} phasagesParChantier={etat.phasagesParChantier} onOpenChantier={onOpenChantier}
            onOuvrirPhasage={onOuvrirPhasage} infosParChantier={tableauDeBord.infos}/>
          {chantiersOp.length > 0 && (
            <BandeauQCDOperation T={T} agregat={tableauDeBord.agregat} erreur={qualiteOp.erreur} onOpenChantier={onOpenChantier}/>
          )}
          {/* Tâche 3 (refonte) : photo du bâtiment et avancement, puis
              localisation, notes des logements et check-list / to-do. */}
          {chantiersOp.length > 0 && (() => {
            const premier = branches[0]?.chantier || chantiersOp[0];
            const avancementCalculable = agg.nbAvecPhasage > 0 && agg.vendu > 0;
            return (
              <div className="pops-photo-av" style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 16, marginBottom: 16 }}>
                <style>{"@media(max-width:768px) { .pops-photo-av { grid-template-columns: 1fr !important; } }"}</style>
                <div style={{ background: T.surface, border: `1px solid ${border}`, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: textMuted, marginBottom: 8 }}>
                    <Icon as={Camera} size={13}/> Photo du bâtiment
                  </div>
                  {!onOpenChantier ? (
                    <div style={{ fontSize: FONT.sm.size, color: textMuted }}>La photo du bâtiment se trouve sur les fiches chantier, auxquelles votre profil n'a pas accès.</div>
                  ) : !etat.charge ? (
                    <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement…</div>
                  ) : photoOperation ? (
                    <>
                      <div style={{ height: 220, borderRadius: 12, overflow: "hidden", background: "rgba(128,128,128,0.08)" }}>
                        <img src={photoOperation.url} alt={`Bâtiment — ${op.nom}`} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}/>
                      </div>
                      {photoOperation.source === "logement" && (
                        <button type="button" onClick={() => onOpenChantier(photoOperation.chantierId)}
                          title="Ouvrir la fiche de ce logement (la photo s'y modifie)"
                          style={{ marginTop: 6, background: "transparent", border: "none", padding: 0, color: textSub, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size + 1, textDecoration: "underline" }}>
                          Photo de {photoOperation.chantierNom}
                        </button>
                      )}
                    </>
                  ) : (
                    <div style={{ height: 220, borderRadius: 12, border: `2px dashed ${border}`, background: "rgba(128,128,128,0.06)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: textMuted, padding: 12, textAlign: "center" }}>
                      <Icon as={Camera} size={32} strokeWidth={1.5} style={{ opacity: .5 }}/>
                      <span style={{ fontSize: FONT.sm.size, fontWeight: 600 }}>Pas encore de photo du bâtiment</span>
                      <button type="button" onClick={() => onOpenChantier(premier.id)}
                        style={{ background: "transparent", border: "none", padding: 0, color: acc.accent, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, textDecoration: "underline" }}>
                        Ajouter une photo depuis la fiche de {premier.nom}
                      </button>
                    </div>
                  )}
                </div>
                <div style={{ background: T.surface, border: `1px solid ${border}`, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
                  {/* Même valeur, même libellé que l'onglet Financier (agg.avancement). */}
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: FONT.sm.size, color: textSub, marginBottom: 6 }}>
                      <span style={{ fontWeight: 700 }}>Avancement de l'opération <span style={{ fontWeight: 500, color: textMuted }}>(pondéré par le vendu HT de chaque logement)</span></span>
                      {etat.charge && avancementCalculable && <span style={{ fontWeight: 800, color: text }}>{agg.avancement}%</span>}
                    </div>
                    {!etat.charge ? (
                      <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement…</div>
                    ) : avancementCalculable ? (
                      <ProgressBar value={agg.avancement} color={op.couleur} height={8}/>
                    ) : (
                      <div style={{ fontSize: FONT.sm.size, color: "#f5a623", fontWeight: 600 }}>Avancement non calculable : aucun logement chiffré (phasage avec prix de vente).</div>
                    )}
                  </div>
                  {etat.charge && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .7, textTransform: "uppercase", color: textMuted }}>Par logement</div>
                      {branches.map((br) => {
                        const c = br.chantier;
                        const info = tableauDeBord.infos[c.id];
                        return (
                          <div key={c.id} style={br.niveau === 1 ? { paddingLeft: 8 } : undefined}>
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: FONT.xs.size + 1, color: textSub, marginBottom: 3 }}>
                              <NomEnBranche branche={br} T={T} style={{ flexWrap: "nowrap", overflow: "hidden" }}>
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{c.nom}</span>
                              </NomEnBranche>
                              {info?.avancement != null
                                ? <span style={{ fontWeight: 800, color: text }}>{info.avancement}%</span>
                                : <span style={{ fontStyle: "italic", color: textMuted, whiteSpace: "nowrap" }}>{info?.avancementAbsent || "avancement inconnu"}</span>}
                            </div>
                            {info?.avancement != null && <ProgressBar value={info.avancement} color={c.couleur || op.couleur} height={5}/>}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
          {chantiersOp.length > 0 && (
            <LocalisationNotesOperation T={T} acc={acc} op={op} chantiersOp={chantiersOp}
              onOpenChantier={onOpenChantier} peutVoirTodos={peutVoirTodos} profil={profil}/>
          )}
          {chantiersOp.length === 0 && aucunChantier}
        </>
      ) : chantiersOp.length === 0 ? (
        aucunChantier
      ) : onglet === "facturation" && onOpenChantier ? (
        /* Tâche 5 : facturation de chaque logement, lue comme sur sa fiche. */
        <FacturationOperation T={T} acc={acc} facturation={facturationOp} onOpenChantier={onOpenChantier} branches={branches}/>
      ) : onglet === "photo" && onOpenChantier ? (
        /* Tâche 5 : photos des fiches chantier des logements. */
        <PhotosOperation T={T} acc={acc} chantiersOp={chantiersOp} tousPhasages={etat.tousPhasages || []}
          phasagesCharges={etat.charge} onOpenChantier={onOpenChantier} branches={branches}/>
      ) : onglet === "planifier" && peutPlanifier ? (
        <Suspense fallback={<div style={{ color: textMuted, fontSize: 13, padding: 20 }}>Chargement du moteur de planning…</div>}>
          <PlanificationOperation T={T} acc={acc} op={op} chantiersOp={chantiersOp}/>
        </Suspense>
      ) : onglet === "chemin-de-fer" ? (
        <Suspense fallback={<div style={{ color: textMuted, fontSize: 13, padding: 20 }}>Chargement du chemin de fer…</div>}>
          <CheminDeFerVue chantiers={chantiers} T={T} branch={branch} onOuvrirAdmin={onOuvrirAdmin} opIdForce={op.id} embedded/>
        </Suspense>
      ) : (
          <>
          {/* ── KPI financiers agrégés (tâche 4 : 4 cartes + détail par famille,
               comme la page Phasage — operationFinancierKpi.mjs). Chaque carte
               du détail reprend EXACTEMENT les props d'avant (valeur, sous-titre,
               clic, couleurs de santé) : aucun montant n'est recalculé. Icônes
               neutres, sauf celles qui disent la santé. ── */}
          {(() => {
            const icoNeutre = textMuted;
            const d = carteDeriveOperation(agg);
            const sousHeures = `${fmtH(agg.hReelles)} h réelles / ${fmtH(agg.hVendues)} h prévues${agg.hHorsDevis > 0 ? ` (dont ${fmtH(agg.hHorsDevis)}h hors devis)` : ""}`;
            const couleurMargePrev = agg.vendu > 0 ? couleurMarge(agg.margePrev, agg.margePrevPct ?? 0) : textMuted;
            const cartesKpi = {
              venduHT: (
                <KpiCard T={T} icon={Wallet} iconColor={icoNeutre} label="Vendu HT" bold
                  value={agg.vendu > 0 ? eur(agg.vendu) : "—"}
                  sub={texteLogementsChiffres(agg)}
                  onClick={() => setKpiDetail("vendu")}/>
              ),
              margePrev: (
                <KpiCard T={T} icon={Banknote} iconColor={couleurMargePrev} label="Marge prévisionnelle"
                  value={agg.vendu > 0 ? eurMarge(agg.margePrev) : "—"}
                  sub={agg.vendu > 0 ? `${pctTxt(agg.margePrevPct)} au devis` : undefined}
                  onClick={() => setKpiDetail("marge_prev")}/>
              ),
              coutMO: (
                <KpiCard T={T} icon={Clock} iconColor={icoNeutre} label="Coût MO réel"
                  value={eur(agg.moReel)}
                  sub={sousHeures}
                  onClick={() => setKpiDetail("mo")}/>
              ),
              matReel: (
                <KpiCard T={T} icon={Package} iconColor={icoNeutre} label="Matériaux réels"
                  value={eur(agg.mat)}
                  sub={agg.matPrev > 0 ? `prévu : ${eur(agg.matPrev)}` : undefined}
                  onClick={() => setKpiDetail("mat")}/>
              ),
              fg: (
                <KpiCard T={T} icon={Receipt} iconColor={icoNeutre} label="Frais généraux"
                  value={agg.fg > 0 ? eur(agg.fg) : "—"}
                  onClick={() => setKpiDetail("fg")}/>
              ),
              budgetRestant: (
                <KpiCard T={T} icon={Wallet} iconColor={icoNeutre}
                  label="Budget restant" value={agg.vendu > 0 ? eur(agg.marge) : "—"}
                  sub="vendu − coûts engagés · ce n'est pas une marge"
                  onClick={() => setKpiDetail("budget")}/>
              ),
              margeAvancement: (
                <KpiCard T={T} icon={agg.margeAvancement >= 0 ? TrendingUp : TrendingDown} iconColor={margeColor} accent={margeColor} bold
                  label="Marge à l'avancement" value={agg.vendu > 0 ? eur(agg.margeAvancement) : "—"}
                  sub={agg.vendu > 0 ? (agg.margeAvancementPct != null ? `${pctTxt(agg.margeAvancementPct)} de la production` : "rien de produit pour l'instant") : "vendu HT non renseigné"}
                  onClick={() => setKpiDetail("marge")}/>
              ),
              // Marge à terminaison (demande de François du 09/11/2026), juste
              // avant la marge probable, comme dans le Bilan : somme des marges
              // à terminaison des logements (computeChantierFinance).
              margeATerminaison: (
                <KpiCard T={T} icon={agg.margeATerminaison >= 0 ? TrendingUp : TrendingDown} iconColor={icoNeutre}
                  label="Marge à terminaison" value={agg.vendu > 0 ? eurMarge(agg.margeATerminaison) : "—"}
                  sub={agg.vendu > 0 ? `${pctTxt(agg.margeATerminaisonPct)} du vendu · si le reste se passe comme le devis` : undefined}/>
              ),
              margeProbable: (
                <KpiCard T={T} icon={agg.margeProbable >= 0 ? TrendingUp : TrendingDown} iconColor={icoNeutre}
                  label="Marge probable" value={agg.vendu > 0 ? eurMarge(agg.margeProbable) : "—"}
                  sub={agg.vendu > 0 ? `${pctTxt(agg.margeProbablePct)} du vendu · si on continue au rythme actuel` : undefined}/>
              ),
              derive: (
                <KpiCard T={T} icon={Gauge} iconColor={d.couleur || icoNeutre} label="Dérive heures prévues"
                  value={d.valeurTexte} sub={d.sousLabel} accent={d.couleur}
                  onClick={() => setKpiDetail("derive")}/>
              ),
            };
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
                {/* Rangée principale : 4 cartes (2 colonnes sur téléphone) */}
                <div className="pops-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12 }}>
                  {cartesKpi.venduHT}
                  {cartesKpi.budgetRestant}
                  <KpiMargePrevueProbable T={T} couleurIcone={couleurMargePrev}
                    prevue={{ valeur: agg.margePrev, renseigne: agg.vendu > 0,
                      texte: agg.vendu > 0 ? eurMarge(agg.margePrev) : "—", onClick: () => setKpiDetail("marge_prev") }}
                    probable={{ valeur: agg.margeProbable, renseigne: agg.vendu > 0,
                      texte: agg.vendu > 0 ? eurMarge(agg.margeProbable) : "—" }}/>
                  {/* « Heures » = la carte « Dérive heures prévues » (même valeur,
                      même couleur, même clic), heures réelles / prévues en dessous
                      (mêmes expressions que « Coût MO réel ») ; si la dérive n'est
                      pas calculable, la raison reste écrite. */}
                  <KpiCard T={T} icon={Gauge} iconColor={d.couleur || icoNeutre} label="Heures"
                    value={d.valeurTexte}
                    sub={agg.derive == null ? `${sousHeures} · ${d.sousLabel}` : sousHeures}
                    accent={d.couleur}
                    onClick={() => setKpiDetail("derive")}/>
                </div>
                {/* Dépliant : les 10 cartes d'avant, rangées en familles */}
                <button onClick={basculerKpiDetail} aria-expanded={kpiDetailOuvert}
                  style={{
                    alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "4px 10px", borderRadius: RADIUS.sm,
                    border: `1px solid ${border}`, background: T.card, color: textSub,
                    fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer",
                  }}>
                  <Icon as={kpiDetailOuvert ? ChevronDown : ChevronRight} size={13}/>
                  {kpiDetailOuvert ? "Masquer le détail des chiffres" : "Voir le détail des chiffres"}
                </button>
                {kpiDetailOuvert && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {FAMILLES_DETAIL_KPI.map((fam) => (
                      <div key={fam.cle}>
                        <div style={{ fontSize: FONT.xs.size, fontWeight: 800, color: textMuted, letterSpacing: .6, textTransform: "uppercase", marginBottom: 6 }}>
                          {fam.titre}
                        </div>
                        <div className="pops-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
                          {fam.cartes.map((c) => <React.Fragment key={c}>{cartesKpi[c]}</React.Fragment>)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── Avancement + décomposition du vendu ── */}
          <div style={{ background: T.surface, border: `1px solid ${border}`, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 16px", marginBottom: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: FONT.sm.size, color: textSub, marginBottom: 6 }}>
                <span style={{ fontWeight: 700 }}>Avancement de l'opération <span style={{ fontWeight: 500, color: textMuted }}>(pondéré par le vendu HT de chaque logement)</span></span>
                <span style={{ fontWeight: 800, color: text }}>{agg.avancement}%</span>
              </div>
              <ProgressBar value={agg.avancement} color={op.couleur} height={8}/>
            </div>
            {segments.length > 0 && (
              <div>
                <div style={{ fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .7, textTransform: "uppercase", color: textMuted, marginBottom: 6 }}>
                  Décomposition du vendu HT
                </div>
                <div style={{ display: "flex", height: 14, borderRadius: 7, overflow: "hidden", background: "rgba(128,128,128,0.15)" }}>
                  {segments.map((s) => (
                    <div key={s.label} title={`${s.label} : ${eur(s.val)}`}
                      style={{ width: `${(s.val / baseBarre) * 100}%`, background: s.color, minWidth: s.val > 0 ? 2 : 0 }}/>
                  ))}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 7 }}>
                  {segments.map((s) => (
                    <span key={s.label} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size + 1, color: textSub }}>
                      <span style={{ width: 8, height: 8, borderRadius: 3, background: s.color }}/>{s.label} · <strong style={{ color: text }}>{eur(s.val)}</strong>
                    </span>
                  ))}
                  {agg.marge < 0 && (
                    <span style={{ fontSize: FONT.xs.size + 1, color: "#e15a5a", fontWeight: 700 }}>
                      Coûts supérieurs au vendu : budget restant {eur(agg.marge)}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ── Tableau des logements (tâche 10 : cartes sur téléphone).
               Valeurs d'une ligne écrites UNE fois (valeursLogement /
               valeursTotal) et lues par le tableau comme par les cartes. ── */}
          {(() => {
            const valeursLogement = (c) => {
              const b = finParChantier[c.id]?.finance.brut;
              if (!b) return null;
              const mColor = b.prixHTChantier > 0 ? couleurMarge(b.margeAvancement, b.productionCumulee > 0 ? b.margeAvancement / b.productionCumulee * 100 : 0) : textMuted;
              const mPrevColor = b.prixHTChantier > 0 ? couleurMarge(b.margePrevChantier, b.margePrevPctChantier ?? 0) : textMuted;
              return {
                avancement: { texte: `${b.avancementChantier}%`, couleur: text, gras: 700 },
                vendu: { texte: b.prixHTChantier > 0 ? eur(b.prixHTChantier) : "—" },
                mo: { texte: eur(b.coutMOTotalChantier) },
                mat: { texte: eur(b.coutMatChantier) },
                margePrev: { texte: b.prixHTChantier > 0 ? eurMarge(b.margePrevChantier) : "—", couleur: mPrevColor, gras: 700 },
                margeAv: { texte: b.prixHTChantier > 0 ? `${eur(b.margeAvancement)}${b.repris ? " · repris" : ""}` : "—", couleur: mColor, gras: 800 },
                margeTerm: { texte: b.prixHTChantier > 0 ? eurMarge(b.margeATerminaison) : "—", couleur: b.margeATerminaison >= 0 ? "#8b5cf6" : "#e15a5a", gras: 700 },
                margeProb: { texte: b.prixHTChantier > 0 ? eurMarge(b.margeProbable) : "—", couleur: b.margeProbable >= 0 ? "#8b5cf6" : "#e15a5a", gras: 700 },
                heures: finParChantier[c.id]?.finance.sousTraitance ? { texte: MENTION_HEURES_SOUS_TRAITE } : { texte: `${fmtH(b.heuresReellesTotalChantier)}h / ${fmtH(b.heuresVenduesChantier)}h${b.heuresHorsDevisChantier > 0 ? ` (dont ${fmtH(b.heuresHorsDevisChantier)}h hors devis)` : ""}` },
              };
            };
            const valeursTotal = {
              avancement: { texte: `${agg.avancement}%`, couleur: text, gras: 800 },
              vendu: { texte: agg.vendu > 0 ? eur(agg.vendu) : "—", couleur: text, gras: 800 },
              mo: { texte: eur(agg.moReel), couleur: text, gras: 800 },
              mat: { texte: eur(agg.mat), couleur: text, gras: 800 },
              margePrev: { texte: agg.vendu > 0 ? eurMarge(agg.margePrev) : "—", couleur: agg.vendu > 0 ? couleurMarge(agg.margePrev, agg.margePrevPct ?? 0) : textMuted, gras: 800 },
              margeAv: { texte: agg.vendu > 0 ? eur(agg.margeAvancement) : "—", couleur: margeColor, gras: 800 },
              margeTerm: { texte: agg.vendu > 0 ? eurMarge(agg.margeATerminaison) : "—", couleur: agg.margeATerminaison >= 0 ? "#8b5cf6" : "#e15a5a", gras: 800 },
              margeProb: { texte: agg.vendu > 0 ? eurMarge(agg.margeProbable) : "—", couleur: agg.margeProbable >= 0 ? "#8b5cf6" : "#e15a5a", gras: 800 },
              heures: { texte: `${fmtH(agg.hReelles)}h / ${fmtH(agg.hVendues)}h${agg.hHorsDevis > 0 ? ` (dont ${fmtH(agg.hHorsDevis)}h hors devis)` : ""}`, couleur: text, gras: 800 },
            };
            // Ordre et libellés des colonnes (cartes téléphone ; le tableau a
            // ses en-têtes écrits ci-dessous, dans le même ordre).
            const COLONNES = [
              ["avancement", "Avancement"], ["vendu", "Vendu HT"], ["mo", "Coût MO"], ["mat", "Matériaux"],
              ["margePrev", "Marge prév."], ["margeAv", "Marge à l'avancement"], ["margeTerm", "Marge à terminaison"],
              ["margeProb", "Marge probable"], ["heures", "Heures (réel/vendu)"],
            ];
            const cellule = (v) => <td style={{ ...td, ...(v.couleur ? { color: v.couleur } : {}), ...(v.gras ? { fontWeight: v.gras } : {}) }}>{v.texte}</td>;
            const pastilleStatut = (c) => {
              const s = STATUTS[c.statut] || STATUTS.en_cours;
              return (
                <span style={{
                  fontSize: 10.5, fontWeight: 700, padding: "2px 9px", borderRadius: RADIUS.pill,
                  color: s.color, background: s.bg, border: `1px solid ${s.color}40`, whiteSpace: "nowrap",
                }}>{s.label}</span>
              );
            };

            if (isMobile) {
              const ligne = (libelle, v) => (
                <div key={libelle} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: "4px 0", fontSize: FONT.sm.size }}>
                  <span style={{ color: textMuted }}>{libelle}</span>
                  <span style={{ textAlign: "right", color: v.couleur || textSub, fontWeight: v.gras || 600 }}>{v.texte}</span>
                </div>
              );
              return (
                <div data-operation-logements-cartes style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                  <div style={{ fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .7, textTransform: "uppercase", color: textMuted }}>Logements</div>
                  {branches.map((br) => {
                    const c = br.chantier;
                    const v = valeursLogement(c);
                    return (
                      <div key={c.id} className={onOpenChantier ? "pops-row-clic" : undefined}
                        onClick={onOpenChantier ? () => onOpenChantier(c.id) : undefined}
                        style={{ background: T.surface, border: `1px solid ${border}`, borderLeft: `3px solid ${c.couleur || "#888"}`, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "11px 13px", cursor: onOpenChantier ? "pointer" : "default", ...(br.niveau === 1 ? { marginLeft: 18 } : {}) }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                          <NomEnBranche branche={br} T={T} style={{ flex: 1 }}>
                            <span style={{ fontWeight: 800, color: text, fontSize: FONT.sm.size + 1, minWidth: 0 }}>{c.nom}</span>
                          </NomEnBranche>
                          {pastilleStatut(c)}
                          {onOpenChantier && <Icon as={ExternalLink} size={12} style={{ opacity: .45 }}/>}
                        </div>
                        {!v
                          ? <div style={{ fontSize: FONT.sm.size, fontStyle: "italic", color: textMuted }}>Sans phasage — hors chiffres</div>
                          : COLONNES.map(([cle, libelle]) => ligne(libelle, v[cle]))}
                      </div>
                    );
                  })}
                  <div style={{ background: T.card, border: `1px solid ${border}`, borderRadius: 14, padding: "11px 13px" }}>
                    <div style={{ fontWeight: 900, color: text, fontSize: FONT.sm.size + 1, marginBottom: 6 }}>Total opération</div>
                    {COLONNES.map(([cle, libelle]) => ligne(libelle, valeursTotal[cle]))}
                  </div>
                </div>
              );
            }

            return (
              <div style={{ background: T.surface, border: `1px solid ${border}`, borderRadius: 16, boxShadow: CARD_SHADOW, padding: "6px 4px", marginBottom: 16, overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 850 }}>
                  <thead>
                    <tr>
                      <th style={{ ...th, textAlign: "left" }}>Logement</th>
                      <th style={{ ...th, textAlign: "left" }}>Statut</th>
                      <th style={th}>Avanc.</th>
                      <th style={th}>Vendu HT</th>
                      <th style={th}>Coût MO</th>
                      <th style={th}>Matériaux</th>
                      <th style={th}>Marge prév.</th>
                      <th style={th}>Marge à l'avancement</th>
                      <th style={th}>Marge à terminaison</th>
                      <th style={th}>Marge probable</th>
                      <th style={th}>Heures (réel/vendu)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {branches.map((br) => {
                      const c = br.chantier;
                      const v = valeursLogement(c);
                      return (
                        <tr key={c.id} className={onOpenChantier ? "pops-row-clic" : undefined}
                          onClick={onOpenChantier ? () => onOpenChantier(c.id) : undefined}
                          style={{ borderTop: `1px solid ${border}`, cursor: onOpenChantier ? "pointer" : "default" }}>
                          <td style={{ ...td, textAlign: "left", color: text, fontWeight: 700, ...(br.niveau === 1 ? { paddingLeft: 18 } : {}) }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                              <TraitBranche branche={br} T={T}/>
                              <span style={{ width: 9, height: 9, borderRadius: 3, background: c.couleur || "#888", flexShrink: 0 }}/>
                              {c.nom}
                              <MentionAvenant branche={br} T={T}/>
                              {onOpenChantier && <Icon as={ExternalLink} size={11} style={{ opacity: .45 }}/>}
                            </span>
                          </td>
                          <td style={{ ...td, textAlign: "left" }}>{pastilleStatut(c)}</td>
                          {!v ? (
                            <td colSpan={9} style={{ ...td, textAlign: "left", fontStyle: "italic", color: textMuted }}>Sans phasage — hors chiffres</td>
                          ) : (
                            <>{COLONNES.map(([cle]) => <React.Fragment key={cle}>{cellule(v[cle])}</React.Fragment>)}</>
                          )}
                        </tr>
                      );
                    })}
                    {/* Ligne de total */}
                    <tr style={{ borderTop: `2px solid ${border}` }}>
                      <td style={{ ...td, textAlign: "left", fontWeight: 800, color: text }}>Total opération</td>
                      <td style={td}/>
                      {COLONNES.map(([cle]) => <React.Fragment key={cle}>{cellule(valeursTotal[cle])}</React.Fragment>)}
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })()}

          {/* ── Diagramme financier consolidé de l'opération ── */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 18px" }}>
              <div style={{ fontWeight: 800, fontSize: 14, color: text }}>
                Diagramme financier de l'opération
                <span style={{ fontWeight: 600, fontSize: 12.5, color: textMuted, marginLeft: 10 }}>
                  courbes de référence : {consolide.stats.nbAvecReference} logement{consolide.stats.nbAvecReference > 1 ? "s" : ""} inclus / {consolide.stats.sansReference.length} exclu{consolide.stats.sansReference.length > 1 ? "s" : ""}
                </span>
              </div>
              <div style={{ flex: 1 }}/>
              <select value={periode} onChange={(e) => setPeriode(e.target.value)} style={selectStyle}>
                <option value="12">12 derniers mois</option>
                <option value="24">24 derniers mois</option>
                <option value="tout">Tout l'historique</option>
              </select>
            </div>
            {/* Avertissements en phrases courtes, avec ce qu'il faut faire
                (tâche 4) ; les logements concernés restent nommés en dépliant. */}
            {avertissementsDiagramme(consolide.stats).map((a) => (
              <details key={a.cle} style={a.ton === "alerte"
                ? { padding: "8px 12px", borderRadius: 10, background: "rgba(245,166,35,.12)", border: "1px solid rgba(245,166,35,.4)", fontSize: 12.5, color: "#b97a10" }
                : { padding: "8px 12px", borderRadius: 10, border: `1px dashed ${border}`, fontSize: 12.5, color: textSub }}>
                <summary style={{ cursor: "pointer", lineHeight: 1.45 }}>
                  <strong>{a.texte}</strong> {a.action}
                </summary>
                <div style={{ marginTop: 6, lineHeight: 1.45 }}>
                  {a.noms.length > 1 ? "Logements concernés" : "Logement concerné"} : {a.noms.join(" · ")}
                </div>
              </details>
            ))}
            {dataGraphe.length > 0 ? (
              <div ref={grapheRef} style={{ background: T.surface, border: `1px solid ${border}`, borderRadius: 12, padding: "16px 14px 6px", minWidth: 0 }}>
                <Suspense fallback={<div style={{ color: textMuted, fontSize: 13, padding: 20 }}>Chargement du graphique…</div>}>
                  <DiagrammeFinancierChart T={T} data={dataGraphe} hauteur={320}
                    masques={masques}
                    onToggleSerie={(k) => k && setMasques((m) => ({ ...m, [k]: !m[k] }))}/>
                </Suspense>
                <div style={{ fontSize: 11.5, color: textMuted, textAlign: "center", margin: "2px 0 8px" }}>
                  Trait plein = réel · pointillés = référence figée · somme des logements de l'opération, cumuls mensuels € HT · clic sur la légende = masquer/afficher
                </div>
                <NoteProductionGeneree T={T} production={productionOp} operation
                  moisVisibles={dataGraphe.map((r) => r.mois)}
                  erreur={relevesOp.cle === idsProduction ? relevesOp.erreur : null}/>
              </div>
            ) : (
              <div style={{ color: textMuted, fontSize: 13 }}>Aucune donnée mensuelle sur la période choisie.</div>
            )}
          </div>
          </>
      )}
      </div>

      {kpiDetail && (() => {
        // Présentation seule (icône, couleur) : le contenu vient du module pur
        // operationKpiDetail, qui reprend les Donnee de chaque logement.
        const PRESENTATION = {
          vendu:      { icon: Wallet,   color: "#5b8af5" },
          mo:         { icon: Clock,    color: "#f5a623" },
          derive:     { icon: Gauge,    color: "#818cf8" },
          mat:        { icon: Package,  color: "#5b8af5" },
          fg:         { icon: Receipt,  color: "#c084fc" },
          marge:      { icon: agg.margeAvancement >= 0 ? TrendingUp : TrendingDown, color: margeColor },
          budget:     { icon: Wallet, color: "#9ca3af" },
          marge_prev: { icon: Banknote, color: "#22c55e" },
        };
        const detail = detailKpiOperation(kpiDetail, {
          chantiersOp, finParChantier, agg, lots: etat.cfg.lots_travaux?.items || [],
        });
        if (!detail) return null;
        return (
          <KpiOperationModal detail={detail} pres={PRESENTATION[kpiDetail]} opNom={op.nom}
            T={T} onClose={() => setKpiDetail(null)}/>
        );
      })()}
    </div>
  );
}
