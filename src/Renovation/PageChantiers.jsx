// Présentation (demande de François du 05/12/2026, tâche 11 du projet
// refonte-page-operation-fiche-chantier) : même langage que Banque,
// Validation fin de journée et la page Opération (tâche 10) — bandeau
// MobileHero en haut de la fiche (retour, fil d'Ariane, nom, statut, Marquer
// perdu / Annuler « perdu », phasage, Préparation PDF) avec six cases
// cliquables (Vendu HT, Avancement, Production générée, Marge prévue →
// probable, Facturé, QCD du chantier) ; onglets en pastilles
// (MenuOngletsHorizontal) ; contenu en cartes, le secondaire repliable
// (MobileSection) ; sur téléphone, le tableau des matériaux passe en cartes.
// Cases du bandeau : bandeauFicheChantier.mjs (valeurs DÉJÀ calculées par la
// fiche, aucune nouvelle formule).
import { libelleOuvrage } from "./libellesPhasageV1";
import CarteLocalisation from "./CarteLocalisation.jsx";
import React, { useState, useEffect, useRef, useMemo, Suspense } from "react";
import { createPortal } from "react-dom";
import { supabase, getClientId } from "../supabase";
import { envoyerEmailApi } from "../emailApi";
import { getBranchAccent, FONT, RADIUS, PHASES_DEFAUT, loadPhases, TAUX_MO_PREV_DEFAUT, LOGO_RENO_H, loadOperations, loadLots } from "../constants";
import { useReglagesMarges } from "./reglagesMarges";
import { indexPointagesParTache, heuresEff, coutMOEff, sumLibreEtIndirect } from "../pointages";
// SOURCE DE VÉRITÉ des calculs financiers/avancement V2 : src/chantierFinance.js
// (mêmes formules que Phasage V2). Les branches V1 legacy (plan_travaux sans
// ouvrages) gardent leur calcul historique, qui n'existe nulle part ailleurs.
import {
  computeChantierFinance,
  avancementOuvrage as cfAvancementOuvrage,
  tacheHeuresReelles as cfTacheHeuresReelles,
  statsGroupeChrono,
  heuresReellesComparablesOuvrage as cfHeuresComparablesOuvrage,
  heuresHorsDevisOuvrage as cfHeuresHorsDevisOuvrage,
} from "../chantierFinance";
import { tauxFGALaDate as tauxFGALaDateHD, MENTION_HEURES_SOUS_TRAITE } from "../chantierFinance";
import { syntheseHorsDevisChantierV2, texteHorsDevisV2 } from "./horsDevisV2";
// QCD (Point 2a) : calculs du triangle Qualité/Coût/Délai — module dédié,
// indépendant des anciennes formules de la page Dashboard Analyse (jugées
// fausses par le métier, page supprimée le 23/09/2026).
import {
  computeQCD, qcdDepuisFinance, QCD_METHODE,
  lireOverridesQCD, construireOverrideQCD, QCD_OVERRIDE_KEYS, QCD_STATUTS_FORCABLES,
} from "./qcd";
// Cycle de vie du chantier (Refonte Opérations, lot 3) : référentiel des 5
// phases (Étude → Réception), reprise à la lecture de l'ancien cycle,
// évaluation des étapes. Rien à voir avec les phases V1 du phasage.
// États : table chantier_cycle_vie (cycleVieDonnees.js) ; l'ancien état du
// phasage (meta.cycle_vie_etapes) n'est plus jamais écrit.
import {
  CYCLE_VIE_PHASES, getPhase, etapesTravauxDepuisGroupes,
  computeCycleVie, evaluerEtape, etatsCycleVie, phaseDeclareeCycleVie,
  etatAcompteChantier, etatSoldeChantier, facturationEtapesCycleVie, etatPhasageMateriaux, autorisationPartagee,
} from "./cycleVie";
import {
  chargerCycleVie, chargerEtapeSurChantiers, ecrireEtapeCycleVie, ecrirePhaseDeclaree,
  chargerRelances, chargerReglagesRelances, chargerComptesRelances,
} from "./cycleVieDonnees";
import { decisionRelance, referencesRelances, referencePhasage, responsableRelance, TYPES_RELANCE, COLONNES_PLANNING_RELANCE_PHASAGE } from "./relancesCycleVie";
// Lot 6 : le chargé d'affaires ne valide que les étapes Étude et Contrat.
import { peutValiderPhase, peutDeclarerPhase, messageLectureSeule } from "./roleChargeAffaires";
import { lienProgbat } from "./progbatLiens";
import { lienGoogleAgenda, adresseChantierAgenda } from "./agendaGoogle";
import {
  STATUTS_AFFICHAGE, STATUTS_CHOIX_MANUEL, decisionBasculeSignature, preparerPerte, preparerAnnulationPerte,
  peutMarquerPerdu, estChantierPerdu, estChantierAEtude, entreeJournalChangementStatut,
} from "./statutsChantier";
import { journaliserStatut } from "./chantiersDonnees";
// Tâche 7 du projet fiche-securite-chantier : la fiche sécurité dans le cycle
// de vie (blocage du passage « En cours », forçage admin, verrouillage).
import {
  decisionChangementStatut, etatEtapePourEcriture, etapeADesynchroniser, ETAPE_FICHE_SECURITE,
} from "./securiteCycleVie.js";
import { chargerFicheStatut, synchroniserEtapeFicheSecurite, forcerDemarrage, verrouillerFicheSecurite } from "./securiteCycleVieDonnees.js";
import { creerFiche } from "./securiteDonnees.js";
import { peutCreerFiche } from "./securiteFiche.js";
import { BandeauFicheSecurite, ModaleDemarrageBloque } from "./FicheSecuriteStatut.jsx";
import FicheSecuriteChantier from "./FicheSecuriteChantier.jsx";
import { MarquerPerduModal, AnnulerPerteModal, ResumePerte } from "./ComposantsCommerciaux.jsx";
// Facturation client : échéancier contractuel (acompte 50 %, démarrage 20 %,
// situations, solde), registre des factures émises/encaissées et pont vers la
// frise du cycle de vie. Remplace les anciennes « factures de situation »
// indexées sur le seul avancement.
import {
  ECHEANCIER_DEFAUT, normaliserEcheancier, etapesFacturationTravaux,
} from "./facturationClient";
// Tâche 11 : la lecture de la facturation (factures ProGBat, croisement,
// bandeau) est faite une fois par la fiche, pour le bandeau et l'onglet.
import FacturationChantier, { useLectureFacturationChantier, eurFacturationChantier } from "./FacturationChantier";
// Facture à émettre (notification F1) : détection, statut du chantier, phasage
// retenu et avancement, partagés avec le job serveur (module pur).
import {
  statutChantier, trouverPhasage, avancementPhasage, etatFacturationChantier,
  echeancesAPrevenir, cleDrapeauMail,
} from "./factureAEmettre";
import PageSuggestionsMateriaux from "./PageSuggestionsMateriaux";
import PageNotesOuvriers from "./PageNotesOuvriers";
// Documents du cycle de vie : bucket privé "chantier-documents" (URLs signées).
import { uploadDocumentChantier, urlDocumentChantier, supprimerDocumentChantier, derniereErreurDocument, ACCEPT_DOCS } from "./storageChantier";
// Diagramme financier (Point 5) : séries prévues + récapitulatif (calcul pur)
// et référence figée (table INSERT-only chantier_reference_financiere).
import {
  seriesPrevuesChantier, recapReference, labelMois,
  seriesReellesChantier, fusionnerSeriesPourGraphe, ecartsReels,
} from "./diagrammeFinancier";
import { loadReferenceFinanciere, prendreReference } from "./referenceFinanciere";
import { exporterDiagrammePDF } from "./diagrammeFinancierPdf";
import { serieProductionGeneree, ajouterProductionAuGraphe } from "./productionGeneree";
import NoteProductionGeneree from "./NoteProductionGeneree.jsx";
// Dossier de préparation (support PAPIER pour l'équipe) : gabarit Profero
// commun, alimenté par la MÊME RPC que l'espace ouvrier. Aucune donnée
// financière n'y entre — c'est un document de terrain, pas de pilotage.
import { buildPreparationDocHTML } from "./preparationChantierDoc";
import { sauvegarderPhasage, MESSAGE_ERREUR_ECRITURE } from "./phasageEcriture.mjs";
import { lireToutParTranches } from "./lectureParTranches";
import { QCD_COULEURS, qcdStatutLabel } from "./qcdAffichage.js";
// Colonnes des contrôles / réserves du sommet Qualité : une seule définition,
// partagée avec la page Opération (mêmes entrées → même voyant).
import { COLONNES_CONTROLES_QCD, COLONNES_RESERVES_QCD } from "./qcdDonnees.js";
import { lignesDeCout } from "./lignesCoutChantier";
import AcompteProgbat from "./AcompteProgbat.jsx";
import { decisionStatutDevis } from "./progbatAutomatisation.js";
import { chargerAchatsTermines, achatsTerminesParChantier } from "./achatsLotsTermines";
// Le rendu recharts du diagramme est chargé à la demande (React.lazy) pour
// que le chunk "charts" ne pèse pas sur l'ouverture de la page Chantiers.
const DiagrammeFinancierChart = React.lazy(() => import("./DiagrammeFinancierChart"));
import { Icon } from "../ui";
import { CARD_SHADOW, SummaryBar, MobileHero, MobileSection, MobileEmptyState, StatusDot, HeroTuile, HERO, couleurLisibleBandeau } from "../mobileUI";
// Tâche 11 : cases du bandeau de la fiche (module pur, valeurs déjà calculées).
import { tuilesBandeauFicheChantier, TONS_BANDEAU_FICHE } from "./bandeauFicheChantier.js";
// Avenants (tâche 5) : même choix de « marge prévue » que le bandeau ci-dessous.
import { margePrevueBandeauFiche } from "./bandeauFicheChantier.js";
import BlocExecutionChantier, { IndicateurSousTraite } from "./BlocExecutionChantier.jsx";
import BlocAvenantChantier from "./BlocAvenantChantier.jsx";
import BlocClimChantier, { FicheHorsEspace } from "./BlocClimChantier.jsx";
import BlocMiseEnServiceClim from "./BlocMiseEnServiceClim.jsx";
// Avenants en branche, tâches 4 et 5 : lien avenant ↔ chantier initial et
// chiffres « avenants compris » (somme des chiffres de chaque fiche).
import { MentionAvenantFiche, BlocAvenantsFiche } from "./AvenantsChantierFiche.jsx";
import { lienAvenantVersInitial, listeAvenantsFiche } from "./avenants.js";
import { membresAvenantsCompris, valeursMembreFiche, agregerAvenantsCompris } from "./avenantsChiffres.js";
import { useChantiersAvecArchives } from "./CreationDepuisOperations.jsx";
import { useFacturationOperation } from "./FacturationOperation.jsx";
import EnvoisSousTraitantChantier from "./EnvoisSousTraitantChantier.jsx";
import MenuOngletsHorizontal from "./MenuOngletsHorizontal.jsx";
import ChecklistTodosChantiers from "./ChecklistTodosChantiers.jsx";
import { ONGLETS_FICHE_CHANTIER, ongletFicheValide, ONGLET_FICHE_DEFAUT } from "./ongletsFicheChantier.js";
import { useIsMobile } from "./Navigation";
import { useDefilementListeFiche, styleBarreOngletsCollee, useRamenerAuxOngletsApresChangement } from "./PageChantiersDefilement.js";
import { KpiCard } from "./chantierFinanceUI";
import { CSS_ONGLETS_MOBILE } from "./ongletsMobileStyles.js";
import KpiMargePrevueProbable from "./KpiMargePrevueProbable.jsx";
import { FAMILLES_DETAIL as FAMILLES_DETAIL_FICHE, CLE_DETAIL_OUVERT as CLE_DETAIL_FICHE, lireDetailOuvert, avertissementsDiagrammeChantier } from "./ficheFinancierKpi.js";
import PhotosOperation from "./PhotosOperation.jsx";
import { trierRapportsRecentsDabord, libelleDateRapport } from "./photosOperation.js";
import { filArianeChantier } from "./navigationOperations.js";
import {
  HardHat, Building2, ArrowLeft, Pencil, Camera, Link2, MapPin,
  ChevronLeft, ChevronRight, ExternalLink, X, Check, ClipboardList,
  Wallet, Banknote, Receipt, TrendingDown, TrendingUp,
  Clock, Search, Package, Calendar, Info, StickyNote, Bold, Italic, Underline,
  Palette, List, ListOrdered, ShieldCheck, Upload, Paperclip, Send, FileDown, ListChecks,
  LayoutDashboard, ChartBar, Gauge, ChevronDown, AlertTriangle, Activity,
} from "lucide-react";
import { chargerSourcePctFacture, recettesPourDiagramme } from "./pctFactureChantierLecture";

// Icônes du menu horizontal de la fiche chantier (mêmes que la page Opération).
const ICONES_ONGLETS_FICHE = {
  "tableau-de-bord": LayoutDashboard, facturation: Receipt, financier: ChartBar,
  photo: Camera, "suivi-terrain": ClipboardList,
};

// PHASES dynamiques : chargées depuis Admin → Phases (fallback sur défaut)
let PHASES = [...PHASES_DEFAUT];
loadPhases().then(p => { PHASES = p; });

// Format heures : 1 décimale max, sans .0 si entier (évite "11.200000003h")
const fmtH = (n) => +(parseFloat(n) || 0).toFixed(1);

// Libellés et couleurs : table unique (statutsChantier.mjs, lot 2 : À l'étude, Perdu).
const STATUTS = STATUTS_AFFICHAGE;

function StatutBadge({ statut }) {
  const s = STATUTS[statut] || STATUTS.en_cours;
  return (
    <span style={{
      fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: .8,
      textTransform: "uppercase", padding: "3px 10px",
      borderRadius: RADIUS.pill, color: s.color, background: s.bg,
      border: `1px solid ${s.color}40`,
    }}>{s.label}</span>
  );
}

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

// ─── BANDEAU QCD (Point 2a) ──────────────────────────────────────────────────
// Triangle Qualité / Coût / Délai en tête de la fiche chantier. Affichage
// uniquement : tous les calculs viennent de src/Renovation/qcd.js (module pur).
// Clic sur un sommet (badge ou triangle) → panneau de détail : valeur, calcul
// en clair (QCD_METHODE) et explication renvoyée par le module.
// Couleurs et libellés des statuts : qcdAffichage.js, partagé avec les voyants
// QCD de la page Opération (même langage visuel).
function BandeauQCD({ qcd, overrides, sansPhasage, peutForcer, onForcer, onRetourAuto, T }) {
  const [detail, setDetail] = useState(null); // "qualite" | "cout" | "delai" | null
  const [formOpen, setFormOpen] = useState(false);       // formulaire de correction manuelle
  const [formStatut, setFormStatut] = useState(null);
  const [formCommentaire, setFormCommentaire] = useState("");
  const [saving, setSaving] = useState(false);
  const border    = T?.border    || "rgba(255,255,255,0.07)";
  const text      = T?.text      || "#f0f0f0";
  const textSub   = T?.textSub   || "#9aa5c0";
  const textMuted = T?.textMuted || "#5b6a8a";

  // Sans phasage lié, les trois sommets sont gris avec une explication dédiée.
  const placeholder = {
    statut: "gris", valeur: null, valeurFormatee: "—", demarrage: false,
    explication: "Aucun phasage lié à ce chantier : liez un phasage pour calculer cet indicateur.",
  };
  const sommets = {
    qualite: qcd?.qualite || placeholder,
    cout:    qcd?.cout    || placeholder,
    delai:   qcd?.delai   || placeholder,
  };
  const AXES = [
    { id: "qualite", label: "Qualité", icon: ShieldCheck },
    { id: "cout",    label: "Coût",    icon: Wallet },
    { id: "delai",   label: "Délai",   icon: Clock },
  ];
  const toggle = (id) => { setDetail(d => (d === id ? null : id)); setFormOpen(false); };
  const detailSommet = detail ? sommets[detail] : null;
  const detailOverride = detail ? (overrides?.[detail] || null) : null;

  const ouvrirForm = () => {
    setFormStatut(detailOverride?.statut || null);
    setFormCommentaire(detailOverride?.commentaire || "");
    setFormOpen(true);
  };
  const soumettreForm = async () => {
    if (!formStatut || !formCommentaire.trim() || saving) return;
    setSaving(true);
    const ok = await onForcer?.(detail, formStatut, formCommentaire);
    setSaving(false);
    if (ok) setFormOpen(false);
  };
  const revenirAuto = async () => {
    if (saving) return;
    setSaving(true);
    await onRetourAuto?.(detail);
    setSaving(false);
    setFormOpen(false);
  };

  // Petit bouton bordé, cohérent avec les boutons secondaires de la fiche.
  const btnStyle = (disabled) => ({
    display: "inline-flex", alignItems: "center", gap: 6,
    background: "transparent", border: `1px solid ${border}`,
    borderRadius: RADIUS.md, padding: "6px 12px",
    color: textSub, fontSize: FONT.xs.size + 1, fontWeight: 600,
    cursor: disabled ? "default" : "pointer", fontFamily: "inherit",
    opacity: disabled ? .5 : 1,
  });

  return (
    <div className="ch-stat-card">
      <div style={{
        display: "flex", alignItems: "center", gap: 8, marginBottom: 10,
        fontSize: FONT.xs.size, fontWeight: 700, color: textMuted,
        letterSpacing: 1.2, textTransform: "uppercase",
      }}>
        Pilotage QCD
        <span style={{ fontWeight: 500, letterSpacing: 0, textTransform: "none", opacity: .7 }}>
          — cliquer sur un sommet pour le détail
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        {/* Triangle : Qualité en haut, Coût en bas à gauche, Délai en bas à droite */}
        <svg className="ch-qcd-tri" width="94" height="80" viewBox="0 0 100 84" style={{ flexShrink: 0 }}>
          <polygon points="50,15 15,69 85,69" fill="none" stroke={border} strokeWidth="2"/>
          {[["qualite", 50, 15, "Q"], ["cout", 15, 69, "C"], ["delai", 85, 69, "D"]].map(([id, cx, cy, lettre]) => {
            const ov = overrides?.[id] || null;
            const col = QCD_COULEURS[ov ? ov.statut : sommets[id].statut].color;
            return (
              <g key={id} onClick={() => toggle(id)} style={{ cursor: "pointer" }}>
                {/* anneau pointillé = statut forcé à la main */}
                {ov && <circle cx={cx} cy={cy} r="14.5" fill="none" stroke={col} strokeWidth="1.5" strokeDasharray="3 2.5"/>}
                <circle cx={cx} cy={cy} r="12" fill={col}
                  stroke={detail === id ? text : "transparent"} strokeWidth="2"/>
                <text x={cx} y={cy + 3.5} textAnchor="middle" fontSize="10" fontWeight="800" fill="#fff"
                  style={{ pointerEvents: "none", userSelect: "none" }}>{lettre}</text>
              </g>
            );
          })}
        </svg>

        <div className="ch-qcd-grid" style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10, minWidth: 0 }}>
          {AXES.map(a => {
            const s = sommets[a.id];
            const ov = overrides?.[a.id] || null;
            const st = QCD_COULEURS[ov ? ov.statut : s.statut]; // statut effectif : le forcé prime
            const actif = detail === a.id;
            return (
              <button key={a.id} className="ch-qcd-som" onClick={() => toggle(a.id)} style={{
                display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 5,
                background: actif ? st.bg : "transparent",
                border: `1px solid ${actif ? `${st.color}66` : border}`,
                borderRadius: 12, padding: "10px 12px", minWidth: 0,
                cursor: "pointer", fontFamily: "inherit", textAlign: "left",
                transition: "background .12s, border-color .12s",
              }}>
                <span style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  fontSize: FONT.xs.size, color: textMuted, fontWeight: 600,
                  letterSpacing: .3, textTransform: "uppercase",
                }}>
                  <Icon as={a.icon} size={11}/> {a.label}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0, flexWrap: "wrap" }}>
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: st.color, boxShadow: `0 0 8px ${st.color}55`, flexShrink: 0 }}/>
                  <span style={{ fontSize: FONT.sm.size + 1, fontWeight: 800, color: st.color, lineHeight: 1.1 }}>
                    {ov ? qcdStatutLabel(a.id, { statut: ov.statut }) : qcdStatutLabel(a.id, s)}
                  </span>
                  {ov && (
                    <span title="Statut forcé à la main" style={{ display: "inline-flex" }}>
                      <Icon as={Pencil} size={11} color={st.color}/>
                    </span>
                  )}
                  {!ov && s.valeurFormatee !== "—" && (
                    <span style={{ fontSize: FONT.xs.size + 1, color: textSub, fontWeight: 600 }}>
                      {a.id === "delai" ? `indice ${s.valeurFormatee}` : s.valeurFormatee}
                    </span>
                  )}
                </span>
                {/* Rappel de la valeur automatique quand le sommet est forcé */}
                {ov && (
                  <span style={{ fontSize: FONT.xs.size, color: textMuted, fontWeight: 600 }}>
                    auto : {qcdStatutLabel(a.id, s)}{s.valeurFormatee !== "—" ? ` · ${s.valeurFormatee}` : ""}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Panneau de détail : valeur, explication du module, calcul en clair,
          correction manuelle (l'override se SUPERPOSE : l'auto reste visible) */}
      {detail && detailSommet && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${border}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: FONT.sm.size + 1, fontWeight: 800, color: text }}>{QCD_METHODE[detail].titre}</span>
            {detailOverride ? (
              <>
                <span style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  fontSize: FONT.xs.size, fontWeight: 700, padding: "2px 9px", borderRadius: RADIUS.pill,
                  color: QCD_COULEURS[detailOverride.statut].color, background: QCD_COULEURS[detailOverride.statut].bg,
                  border: `1px dashed ${QCD_COULEURS[detailOverride.statut].color}`,
                }}>
                  <Icon as={Pencil} size={10}/>
                  {qcdStatutLabel(detail, { statut: detailOverride.statut })} (forcé)
                </span>
                <span style={{ fontSize: FONT.xs.size + 1, color: textMuted, fontWeight: 600 }}>
                  auto : <span style={{ color: QCD_COULEURS[detailSommet.statut].color, fontWeight: 700 }}>{qcdStatutLabel(detail, detailSommet)}</span>
                  {detailSommet.valeurFormatee !== "—" ? ` (${detail === "delai" ? "indice " : ""}${detailSommet.valeurFormatee})` : ""}
                </span>
              </>
            ) : (
              <>
                <span style={{
                  fontSize: FONT.xs.size, fontWeight: 700, padding: "2px 9px", borderRadius: RADIUS.pill,
                  color: QCD_COULEURS[detailSommet.statut].color, background: QCD_COULEURS[detailSommet.statut].bg,
                  border: `1px solid ${QCD_COULEURS[detailSommet.statut].color}40`,
                }}>{qcdStatutLabel(detail, detailSommet)}</span>
                {detailSommet.valeurFormatee !== "—" && (
                  <span style={{ fontSize: FONT.sm.size, color: textSub, fontWeight: 700 }}>
                    {detail === "delai" ? `Indice : ${detailSommet.valeurFormatee}`
                      : detail === "qualite" ? `Conformité : ${detailSommet.valeurFormatee}`
                      : `Ratio retenu : ${detailSommet.valeurFormatee}`}
                  </span>
                )}
              </>
            )}
          </div>
          {detailOverride && (
            <div style={{ fontSize: FONT.sm.size, color: textSub, marginBottom: 6 }}>
              Forcé{detailOverride.auteur ? ` par ${detailOverride.auteur}` : ""}
              {detailOverride.date ? ` le ${new Date(detailOverride.date).toLocaleDateString("fr-FR")}` : ""}
              {" — « "}{detailOverride.commentaire}{" »"}
            </div>
          )}
          {detail === "cout" && detailSommet.mo ? (
            // Coût : les deux sous-ratios (MO / matériaux), chacun avec son statut.
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {[detailSommet.mo, detailSommet.materiaux].map(r => (
                <div key={r.libelle} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: FONT.sm.size, color: textSub }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: QCD_COULEURS[r.statut].color, flexShrink: 0 }}/>
                  {r.explication}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: FONT.sm.size, color: textSub }}>{detailSommet.explication}</div>
          )}
          <div style={{ marginTop: 8, fontSize: FONT.xs.size + 1, color: textMuted, display: "flex", gap: 6 }}>
            <Icon as={Info} size={12} style={{ flexShrink: 0, marginTop: 1 }}/>
            <span>Calcul : {QCD_METHODE[detail].formule}. {QCD_METHODE[detail].description}</span>
          </div>

          {/* Correction manuelle : forcer / modifier / revenir à l'automatique */}
          {peutForcer && !formOpen && (
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
              {detailOverride ? (
                <>
                  <button onClick={revenirAuto} disabled={saving} className="pchan-tactile" style={btnStyle(saving)}>
                    <Icon as={X} size={12}/> Revenir à l'automatique
                  </button>
                  <button onClick={ouvrirForm} disabled={saving} className="pchan-tactile" style={btnStyle(saving)}>
                    <Icon as={Pencil} size={12}/> Modifier la correction
                  </button>
                </>
              ) : (
                <button onClick={ouvrirForm} className="pchan-tactile" style={btnStyle(false)}>
                  <Icon as={Pencil} size={12}/> Corriger à la main
                </button>
              )}
            </div>
          )}
          {peutForcer && formOpen && (
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {QCD_STATUTS_FORCABLES.map(sid => {
                const c = QCD_COULEURS[sid];
                const sel = formStatut === sid;
                return (
                  <button key={sid} className="pchan-tactile" onClick={() => setFormStatut(sid)} style={{
                    display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 11px",
                    borderRadius: RADIUS.pill, border: `1px solid ${sel ? c.color : border}`,
                    background: sel ? c.bg : "transparent", color: c.color,
                    fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                  }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: c.color }}/>
                    {sid === "vert" ? "Vert" : sid === "orange" ? "Orange" : "Rouge"}
                  </button>
                );
              })}
              <input value={formCommentaire} onChange={e => setFormCommentaire(e.target.value)}
                placeholder="Commentaire (obligatoire)"
                onKeyDown={e => { if (e.key === "Enter") soumettreForm(); }}
                style={{
                  flex: 1, minWidth: 180, padding: "7px 10px", borderRadius: RADIUS.md,
                  border: `1px solid ${border}`, background: "transparent", color: text,
                  fontSize: FONT.sm.size, fontFamily: "inherit", outline: "none",
                }}/>
              <button onClick={soumettreForm} disabled={!formStatut || !formCommentaire.trim() || saving}
                className="pchan-tactile" style={btnStyle(!formStatut || !formCommentaire.trim() || saving)}>
                <Icon as={Check} size={12}/> Forcer
              </button>
              <button onClick={() => setFormOpen(false)} disabled={saving} className="pchan-tactile" style={btnStyle(saving)}>
                Annuler
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── MODALE « ENVOYER UN DOCUMENT » ──────────────────────────────────────────
// Envoie une pièce jointe d'étape par email aux utilisateurs de l'application
// (table utilisateurs — comptes actifs avec un vrai email ; les comptes
// locaux @profero.local n'ont pas de boîte). Passe par /api/send-email
// (proxy Resend) : le fichier est JOINT s'il fait ≤ 3 Mo (limite du body
// Vercel), et l'email contient dans tous les cas un lien signé valable
// 7 jours (le bucket chantier-documents est privé).
const escHtml = (s) => String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function ModaleEnvoiDocument({ envoi, chantierNom, auteur, T, onClose }) {
  const [users, setUsers] = useState(null); // null = chargement
  const [sel, setSel] = useState(() => new Set());
  const [message, setMessage] = useState("");
  const [enCours, setEnCours] = useState(false);
  const surface   = T?.surface   || "#262a32";
  const border    = T?.border    || "rgba(255,255,255,0.07)";
  const text      = T?.text      || "#f0f0f0";
  const textSub   = T?.textSub   || "#9aa5c0";
  const textMuted = T?.textMuted || "#5b6a8a";

  useEffect(() => {
    let actif = true;
    supabase.from("utilisateurs").select("id, nom, email, actif").order("nom")
      .then(({ data, error }) => {
        if (!actif) return;
        setUsers((error ? [] : (data || [])).filter(u =>
          u.actif !== false && u.email && !String(u.email).toLowerCase().endsWith("@profero.local")));
      });
    return () => { actif = false; };
  }, []);

  const toggle = (email) => setSel(s => {
    const n = new Set(s);
    if (n.has(email)) n.delete(email); else n.add(email);
    return n;
  });

  const envoyer = async () => {
    if (!sel.size || enCours) return;
    setEnCours(true);
    try {
      const pj = envoi.pj;
      const lien = await urlDocumentChantier(pj.path, 7 * 24 * 3600);
      if (!lien) throw new Error(derniereErreurDocument() || "lien du document introuvable");
      // Fichier joint si ≤ 3 Mo ; sinon le lien signé suffit.
      let attachments = null;
      if ((pj.taille || 0) > 0 && pj.taille <= 3 * 1024 * 1024) {
        try {
          const rep = await fetch(lien);
          if (rep.ok) {
            const blob = await rep.blob();
            const base64 = await new Promise((resolve, reject) => {
              const fr = new FileReader();
              fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
              fr.onerror = reject;
              fr.readAsDataURL(blob);
            });
            if (base64) attachments = [{ filename: pj.nom || "document", content: base64 }];
          }
        } catch { /* repli : lien seul */ }
      }
      const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1a1f2e">
        <div style="background:#080a0d;padding:24px;border-radius:10px 10px 0 0;border-bottom:3px solid #FFC200">
          <div style="color:#FFC200;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:700;margin-bottom:6px">Profero App · Document de chantier</div>
          <div style="color:#fff;font-size:20px;font-weight:800">📎 ${escHtml(pj.nom || "Document")}</div>
        </div>
        <div style="background:#fff;border:1px solid #e0e4ef;border-top:none;border-radius:0 0 10px 10px;padding:24px;font-size:14px;line-height:1.7">
          <p style="margin:0 0 10px">${escHtml(auteur || "Un utilisateur")} vous partage un document du chantier <strong>${escHtml(chantierNom || "")}</strong>${envoi.etapeNom ? ` (étape « ${escHtml(envoi.etapeNom)} »)` : ""}.</p>
          ${message.trim() ? `<p style="margin:0 0 14px;padding:10px 14px;background:#f6f7fb;border-left:3px solid #FFC200;border-radius:4px">${escHtml(message).replace(/\n/g, "<br/>")}</p>` : ""}
          ${attachments ? `<p style="margin:0 0 10px">Le document est joint à cet email.</p>` : ""}
          <p style="margin:14px 0 0"><a href="${lien}" style="display:inline-block;background:#FFC200;color:#1a1f2e;font-weight:700;padding:11px 20px;border-radius:8px;text-decoration:none">Ouvrir le document</a></p>
          <p style="margin:10px 0 0;font-size:11px;color:#999">Lien valable 7 jours.</p>
        </div>
        <div style="text-align:center;margin-top:14px;font-size:11px;color:#999">Email automatique · Ne pas répondre</div>
      </div>`;
      const res = await envoyerEmailApi({
        to: [...sel],
        subject: `Chantier ${chantierNom || ""} — ${pj.nom || "document"}`,
        html,
        ...(attachments ? { attachments } : {}),
      }, { source: "document-chantier" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "envoi refusé");
      onClose();
    } catch (e) {
      alert(`Envoi impossible : ${e?.message || e}`);
    }
    setEnCours(false);
  };

  return (
    <div className="fenetre-mobile-fond" onClick={onClose} style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 1000,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(3px)",
    }}>
      <div className="fenetre-mobile fo-fenetre" onClick={e => e.stopPropagation()} style={{
        background: T?.modal || surface, borderRadius: RADIUS.xl, padding: 22,
        width: "100%", maxWidth: 440, border: `1px solid ${border}`,
        display: "flex", flexDirection: "column", gap: 14, maxHeight: "86vh",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Icon as={Send} size={18} color={text}/>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              Envoyer « {envoi.pj?.nom || "document"} »
            </div>
            <div style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>
              {chantierNom}{envoi.etapeNom ? ` · ${envoi.etapeNom}` : ""}
            </div>
          </div>
          <button onClick={onClose} style={{
            width: 28, height: 28, borderRadius: RADIUS.sm, border: `1px solid ${border}`,
            background: "transparent", color: textMuted, cursor: "pointer",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
          }}><Icon as={X} size={14}/></button>
        </div>

        <div style={{ overflowY: "auto", maxHeight: 280, display: "flex", flexDirection: "column", gap: 4 }}>
          {users === null ? (
            <div style={{ color: textMuted, fontSize: FONT.sm.size, padding: "10px 0" }}>Chargement des utilisateurs…</div>
          ) : users.length === 0 ? (
            <div style={{ color: textMuted, fontSize: FONT.sm.size, padding: "10px 0", fontStyle: "italic" }}>
              Aucun utilisateur avec une adresse email.
            </div>
          ) : users.map(u => (
            <label key={u.id} style={{
              display: "flex", alignItems: "center", gap: 10, padding: "8px 10px",
              borderRadius: RADIUS.md, cursor: "pointer",
              border: `1px solid ${sel.has(u.email) ? "#22c55e66" : border}`,
              background: sel.has(u.email) ? "rgba(34,197,94,0.08)" : "transparent",
            }}>
              <input type="checkbox" checked={sel.has(u.email)} onChange={() => toggle(u.email)}
                style={{ width: 15, height: 15, accentColor: "#22c55e", cursor: "pointer", flexShrink: 0 }}/>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: FONT.sm.size, fontWeight: 700, color: text }}>{u.nom || u.email}</span>
                <span style={{ display: "block", fontSize: FONT.xs.size, color: textMuted, overflow: "hidden", textOverflow: "ellipsis" }}>{u.email}</span>
              </span>
            </label>
          ))}
        </div>

        <textarea rows={2} value={message} onChange={e => setMessage(e.target.value)}
          placeholder="Message (optionnel)…"
          style={{
            width: "100%", boxSizing: "border-box", padding: "9px 11px",
            borderRadius: RADIUS.md, border: `1px solid ${border}`,
            background: "transparent", color: text, fontFamily: "inherit",
            fontSize: 16, resize: "vertical", outline: "none",
          }}/>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={onClose} disabled={enCours} style={{
            padding: "9px 16px", borderRadius: RADIUS.md, border: `1px solid ${border}`,
            background: "transparent", color: textSub, fontSize: FONT.sm.size, fontWeight: 600,
            cursor: "pointer", fontFamily: "inherit",
          }}>Annuler</button>
          <button onClick={envoyer} disabled={!sel.size || enCours} style={{
            display: "inline-flex", alignItems: "center", gap: 7,
            padding: "9px 18px", borderRadius: RADIUS.md, border: "none",
            background: !sel.size || enCours ? (textMuted) : "#22c55e", color: "#fff",
            fontSize: FONT.sm.size, fontWeight: 800,
            cursor: !sel.size || enCours ? "default" : "pointer", fontFamily: "inherit",
          }}>
            <Icon as={Send} size={14}/>
            {enCours ? "Envoi…" : `Envoyer${sel.size ? ` (${sel.size})` : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── UNE ÉTAPE DU CYCLE DE VIE (ligne de la frise) ───────────────────────────
// Affiche l'état (fait / à faire + raison + données saisies) et porte les
// actions du Prompt 6 : coche manuelle (avec champs), import de document qui
// VALIDE l'étape, journal SAV, et pièce jointe possible sur TOUTE étape.
// Les étapes "auto" n'ont aucune action de validation (jamais faussées à la
// main) mais acceptent les pièces jointes en preuve.
const CV_CHOIX_LABELS = { accepte: "Accepté", en_attente: "En attente", refuse: "Refusé" };

function EtapeCycleVie({ etape, peutModifier, actions, T }) {
  const [formOpen, setFormOpen] = useState(false);
  const [valeurs, setValeurs] = useState({});
  const [journalTexte, setJournalTexte] = useState("");
  const [busy, setBusy] = useState(false);
  const fileDocRef = useRef(null); // import qui VALIDE (nature document)
  const filePjRef  = useRef(null); // pièce jointe simple (toute étape)
  const border    = T?.border    || "rgba(255,255,255,0.07)";
  const text      = T?.text      || "#f0f0f0";
  const textSub   = T?.textSub   || "#9aa5c0";
  const textMuted = T?.textMuted || "#5b6a8a";

  const etat = etape.etat || {};
  const pjs = Array.isArray(etat.pieces_jointes) ? etat.pieces_jointes : [];
  const entreesJournal = Array.isArray(etat.journal) ? etat.journal : [];
  const champs = etape.champs || [];

  const btn = (disabled) => ({
    display: "inline-flex", alignItems: "center", gap: 5,
    background: "transparent", border: `1px solid ${border}`,
    borderRadius: RADIUS.md, padding: "4px 10px",
    color: textSub, fontSize: FONT.xs.size + 1, fontWeight: 600,
    cursor: disabled ? "default" : "pointer", fontFamily: "inherit",
    opacity: disabled ? .5 : 1,
  });
  const inputStyle = {
    padding: "5px 8px", borderRadius: RADIUS.md, border: `1px solid ${border}`,
    background: "transparent", color: text, fontSize: FONT.xs.size + 1,
    fontFamily: "inherit", outline: "none", maxWidth: 150,
  };

  const valider = async (donnees) => {
    setBusy(true);
    await actions.onValider(etape.id, donnees || {});
    setBusy(false);
    setFormOpen(false);
  };
  const devalider = async () => { setBusy(true); await actions.onDevalider(etape.id); setBusy(false); };
  const departager = async (oui) => { setBusy(true); await actions.onDepartager?.(etape.id, oui); setBusy(false); };
  // Document avec date (signature, réception) : la date est exigée à l'import.
  const datesRequises = etape.nature === "document" ? champs.filter(c => c.type === "date") : [];
  const dateManquante = datesRequises.some(c => !valeurs[c.id]);
  const lienPg = etape.lienProgbat || null;
  const importerDoc = async (file) => {
    if (!file) return;
    setBusy(true);
    await actions.onAjouterPJ(etape.id, file, { valide: true, donnees: valeurs });
    setBusy(false);
  };
  const joindre = async (file) => {
    if (!file) return;
    setBusy(true);
    await actions.onAjouterPJ(etape.id, file, { valide: false });
    setBusy(false);
  };
  const ajouterJournal = async () => {
    if (!journalTexte.trim() || busy) return;
    setBusy(true);
    await actions.onAjouterJournal(etape.id, journalTexte);
    setBusy(false);
    setJournalTexte("");
  };

  const champInput = (c) => c.type === "choix" ? (
    <select key={c.id} value={valeurs[c.id] || ""} title={c.nom}
      onChange={e => setValeurs(v => ({ ...v, [c.id]: e.target.value }))} style={inputStyle}>
      <option value="">{c.nom}…</option>
      {(c.options || []).map(o => <option key={o} value={o}>{CV_CHOIX_LABELS[o] || o}</option>)}
    </select>
  ) : (
    <input key={c.id} type={c.type === "nombre" ? "number" : c.type === "date" ? "date" : "text"}
      value={valeurs[c.id] || ""} placeholder={c.nom} title={c.nom}
      onChange={e => setValeurs(v => ({ ...v, [c.id]: e.target.value }))} style={inputStyle}/>
  );

  // Résumé des données saisies (montant, date, réponse…), affiché sous la raison.
  const resume = champs
    .filter(c => etat.donnees?.[c.id] != null && etat.donnees[c.id] !== "")
    .map(c => `${c.nom} : ${c.type === "choix" ? (CV_CHOIX_LABELS[etat.donnees[c.id]] || etat.donnees[c.id]) : etat.donnees[c.id]}`)
    .join(" · ");

  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
      <span style={{
        width: 16, height: 16, borderRadius: "50%", flexShrink: 0, marginTop: 1,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        background: etape.fait ? "#22c55e" : "transparent",
        border: `2px solid ${etape.fait ? "#22c55e" : border}`,
      }}>{etape.fait ? <Icon as={Check} size={10} color="#fff"/> : null}</span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: etape.fait ? text : textSub }}>{etape.nom}</span>
        <span style={{
          marginLeft: 7, fontSize: 9.5, fontWeight: 700, letterSpacing: .5,
          textTransform: "uppercase", color: textMuted,
          border: `1px solid ${border}`, borderRadius: RADIUS.pill, padding: "1px 7px",
          verticalAlign: "middle",
        }}>{etape.nature}</span>
        {/* Facture de situation : seuil franchi et pas encore émise → signalée */}
        {etape.prete && !etape.fait && (
          <span style={{
            marginLeft: 6, fontSize: 9.5, fontWeight: 800, letterSpacing: .5,
            textTransform: "uppercase", color: "#f59e0b",
            border: "1px solid #f59e0b88", background: "#f59e0b14",
            borderRadius: RADIUS.pill, padding: "1px 7px", verticalAlign: "middle",
          }}>à émettre</span>
        )}
        <div style={{ fontSize: FONT.xs.size + 1, color: etape.alerte ? "#e0a800" : textMuted, marginTop: 1, fontWeight: etape.alerte ? 700 : 400 }}>{etape.raison}</div>
        {etape.complement && <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginTop: 1, fontStyle: "italic" }}>{etape.complement}</div>}
        {etape.statutProgbat?.message && (
          <div style={{ fontSize: FONT.xs.size + 1, marginTop: 1, color: etape.statutProgbat.niveau === "alerte" ? "#e0a800" : textMuted, fontWeight: etape.statutProgbat.niveau === "alerte" ? 700 : 400 }}>{etape.statutProgbat.message}</div>
        )}
        {etape.extra || null}

        {/* Boutons de l'étape : Google Agenda, ProGBat (lecture seule : on
            ouvre ProGBat dans un onglet, l'application n'y écrit rien). */}
        {(etape.agendaUrl || etape.agendaRaison || lienPg) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6, alignItems: "center" }}>
            {etape.agendaUrl && (
              <a href={etape.agendaUrl} target="_blank" rel="noopener noreferrer" style={{ ...btn(false), textDecoration: "none" }}
                title="Ouvre Google Agenda avec un événement pré-rempli (nom du chantier et adresse) : à enregistrer dans Google Agenda.">
                <Icon as={Calendar} size={11}/> Créer l'événement Google Agenda
              </a>
            )}
            {etape.agendaRaison && <span style={{ fontSize: FONT.xs.size + 1, color: "#e0a800", fontWeight: 600 }}>{etape.agendaRaison}</span>}
            {lienPg?.url && (
              <a href={lienPg.url} target="_blank" rel="noopener noreferrer" style={{ ...btn(false), textDecoration: "none" }} title={lienPg.titre}>
                <Icon as={ExternalLink} size={11}/> {lienPg.repli ? lienPg.libelle : "Ouvrir dans ProGBat"}
              </a>
            )}
            {lienPg && !lienPg.url && lienPg.raison && (
              <span style={{ fontSize: FONT.xs.size + 1, color: textMuted, fontStyle: "italic" }}>Ouvrir dans ProGBat : {lienPg.raison}</span>
            )}
          </div>
        )}
        {resume && <div style={{ fontSize: FONT.xs.size + 1, color: textSub, marginTop: 2, fontWeight: 600 }}>{resume}</div>}

        {/* Entrée de GROUPE (phase Travaux) : avancement + témoin de contrôle
            (emplacement explicite du « contrôlé / non contrôlé » — Point 2 b). */}
        {etape.signal === "groupe_controle" && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5, maxWidth: 380, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 120 }}>
              <ProgressBar value={etape.avancement || 0} color={etape.couleur || undefined} height={5}/>
            </div>
            <span style={{ fontSize: FONT.xs.size + 1, color: textSub, fontWeight: 700, flexShrink: 0 }}>
              {Math.round(etape.avancement || 0)} %{etape.termine ? " · terminé" : ""}
            </span>
            <span title="Témoin de contrôle de fin de groupe (Point 2 b)" style={{
              fontSize: FONT.xs.size, fontWeight: 700, padding: "1px 8px", borderRadius: RADIUS.pill,
              color: etape.fait ? "#22c55e" : textMuted,
              border: `1px ${etape.fait ? "solid #22c55e" : `dashed ${border}`}`,
              flexShrink: 0,
            }}>{etape.fait ? "contrôlé" : "non contrôlé"}</span>
          </div>
        )}

        {/* Pièces jointes : consultables depuis la frise (URL signée) */}
        {pjs.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            {pjs.map(pj => (
              <span key={pj.path} style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                border: `1px solid ${border}`, borderRadius: RADIUS.pill, padding: "2px 8px",
                fontSize: FONT.xs.size + 1, color: textSub, maxWidth: "100%",
              }}>
                <button onClick={() => actions.onOuvrirPJ(pj)} title="Ouvrir / télécharger" style={{
                  display: "inline-flex", alignItems: "center", gap: 4, background: "transparent",
                  border: "none", color: textSub, cursor: "pointer", fontFamily: "inherit",
                  fontSize: FONT.xs.size + 1, padding: 0, maxWidth: 220, overflow: "hidden",
                  textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                  <Icon as={Paperclip} size={10}/><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{pj.nom}</span>
                </button>
                <button onClick={() => actions.onEnvoyerPJ?.(etape, pj)} title="Envoyer par email à des utilisateurs de l'application" style={{
                  background: "transparent", border: "none", color: textMuted, cursor: "pointer",
                  padding: 0, display: "inline-flex",
                }}><Icon as={Send} size={10}/></button>
                {peutModifier && (
                  <button onClick={() => actions.onSupprimerPJ(etape.id, pj)} title="Supprimer la pièce jointe" style={{
                    background: "transparent", border: "none", color: textMuted, cursor: "pointer",
                    padding: 0, display: "inline-flex",
                  }}><Icon as={X} size={10}/></button>
                )}
              </span>
            ))}
          </div>
        )}

        {/* Journal (SAV) */}
        {entreesJournal.length > 0 && (
          <div style={{ marginTop: 5, display: "flex", flexDirection: "column", gap: 2 }}>
            {entreesJournal.map((j, i) => (
              <div key={i} style={{ fontSize: FONT.xs.size + 1, color: textSub }}>
                · {j.date ? String(j.date).slice(0, 10) : ""} — {j.texte}{j.auteur ? ` (${j.auteur})` : ""}
              </div>
            ))}
          </div>
        )}

        {/* Actions */}
        {peutModifier && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6, alignItems: "center" }}>
            {etape.partagee && (etape.departage ? (
              <button onClick={() => departager(false)} disabled={busy} className="pchan-tactile" style={btn(busy)}
                title="Ce chantier reprend la validation faite sur un autre chantier de l'opération">Re-partager</button>
            ) : (
              <button onClick={() => departager(true)} disabled={busy} className="pchan-tactile" style={btn(busy)}
                title="Ce chantier attend sa propre autorisation : les validations des autres chantiers de l'opération ne comptent plus pour lui">Dé-partager pour ce chantier</button>
            ))}
            {etape.nature === "coche" && !etape.journal && (etat.fait ? (
              <button onClick={devalider} disabled={busy} className="pchan-tactile" style={btn(busy)}><Icon as={X} size={11}/> Annuler la validation</button>
            ) : formOpen ? (
              <>
                {champs.map(champInput)}
                <button onClick={() => valider(valeurs)} disabled={busy} className="pchan-tactile" style={btn(busy)}><Icon as={Check} size={11}/> Valider</button>
                <button onClick={() => setFormOpen(false)} disabled={busy} className="pchan-tactile" style={btn(busy)}>Annuler</button>
              </>
            ) : (
              <button onClick={() => { if (champs.length) { setValeurs(etat.donnees || {}); setFormOpen(true); } else valider({}); }}
                disabled={busy} className="pchan-tactile" style={btn(busy)}>
                <Icon as={Check} size={11}/> Valider{champs.length ? "…" : ""}
              </button>
            ))}
            {etape.nature === "document" && !etape.fait && (
              <>
                {datesRequises.map(champInput)}
                <button onClick={() => fileDocRef.current?.click()} disabled={busy || dateManquante} className="pchan-tactile" style={btn(busy || dateManquante)}
                  title={dateManquante ? `Saisir d'abord : ${datesRequises.map(c => c.nom.toLowerCase()).join(", ")}` : "Importer le document : l'étape est validée à la date d'import"}>
                  <Icon as={Upload} size={11}/> Importer le document
                </button>
                {/* Fichier déjà joint (bouton « Joindre ») : on peut valider
                    l'étape avec lui, sans le réimporter. */}
                {pjs.length > 0 && (
                  <button onClick={() => valider(valeurs)} disabled={busy || dateManquante} className="pchan-tactile" style={btn(busy || dateManquante)}
                    title={dateManquante ? `Saisir d'abord : ${datesRequises.map(c => c.nom.toLowerCase()).join(", ")}` : "Valider l'étape avec le document déjà joint"}>
                    <Icon as={Check} size={11}/> Valider avec le document joint
                  </button>
                )}
                {dateManquante && <span style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>{datesRequises.map(c => c.nom).join(", ")} obligatoire</span>}
                <input ref={fileDocRef} type="file" accept={etape.accept || ACCEPT_DOCS} style={{ display: "none" }}
                  onChange={e => { importerDoc(e.target.files?.[0]); e.target.value = ""; }}/>
              </>
            )}
            {etape.nature === "document" && etape.fait && (
              <button onClick={devalider} disabled={busy} className="pchan-tactile" style={btn(busy)}><Icon as={X} size={11}/> Annuler la validation</button>
            )}
            {etape.journal && (
              <>
                <input value={journalTexte} onChange={e => setJournalTexte(e.target.value)}
                  placeholder="Intervention SAV…" style={{ ...inputStyle, maxWidth: 240, flex: 1, minWidth: 140 }}
                  onKeyDown={e => { if (e.key === "Enter") ajouterJournal(); }}/>
                <button onClick={ajouterJournal} disabled={!journalTexte.trim() || busy} className="pchan-tactile" style={btn(!journalTexte.trim() || busy)}>Ajouter</button>
              </>
            )}
            <button onClick={() => filePjRef.current?.click()} disabled={busy} className="pchan-tactile" style={btn(busy)}
              title="Joindre une preuve (photo ou document) — possible sur toute étape">
              <Icon as={Paperclip} size={11}/> Joindre
            </button>
            <input ref={filePjRef} type="file" accept={ACCEPT_DOCS} style={{ display: "none" }}
              onChange={e => { joindre(e.target.files?.[0]); e.target.value = ""; }}/>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── FRISE DU CYCLE DE VIE (Point 2a, refondue au lot 3) ─────────────────────
// Les 5 phases du chantier (Étude → Réception), sous le bandeau QCD. Affichage pur :
// le positionnement vient de computeCycleVie (src/Renovation/cycleVie.js),
// sur le modèle de la frise CRM Invest — phase déclarée à la main PRIORITAIRE,
// phase déduite toujours visible à côté, raisons affichées.
function FriseCycleVie({ cv, cvCtx, chronoGroupes, statsGroupes, etapesFacturation, peutModifier: peutModifierBase, role = "commercial", onDeclarer, actionsEtape, enrichirEtape, anciennesPieces = [], erreurChargement = null, T }) {
  // Lot 6 (roleChargeAffaires.mjs) : déclarer la phase à la main est fermé au
  // chargé d'affaires ; les étapes ne sont modifiables que dans ses phases.
  const peutModifier = !!peutModifierBase && peutDeclarerPhase(role);
  const [saving, setSaving] = useState(false);
  const [phaseVue, setPhaseVue] = useState(null); // phase consultée (null = suivre la phase en cours)
  const surface   = T?.surface   || "#262a32";
  const border    = T?.border    || "rgba(255,255,255,0.07)";
  const text      = T?.text      || "#f0f0f0";
  const textSub   = T?.textSub   || "#9aa5c0";
  const textMuted = T?.textMuted || "#5b6a8a";

  const declarer = async (phaseId) => {
    if (!peutModifier || saving) return;
    setSaving(true);
    await onDeclarer?.(phaseId);
    setSaving(false);
  };

  return (
    <div className="ch-stat-card">
      <div style={{
        display: "flex", alignItems: "center", gap: 8, marginBottom: 12,
        fontSize: FONT.xs.size, fontWeight: 700, color: textMuted,
        letterSpacing: 1.2, textTransform: "uppercase",
      }}>
        Cycle de vie du chantier
        {cv && (
          <span style={{ fontWeight: 500, letterSpacing: 0, textTransform: "none", opacity: .7 }}>
            — cliquer sur une phase pour consulter ses étapes et documents
          </span>
        )}
      </div>

      {erreurChargement && (
        <div style={{ fontSize: FONT.sm.size, color: "#e15a5a", fontWeight: 600, marginBottom: 8 }}>
          Étapes du cycle de vie illisibles ({erreurChargement}) : l'affichage ci-dessous ne montre que l'ancien cycle repris du phasage, et aucune validation n'est possible.
        </div>
      )}
      {!cv ? (
        <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>
          Cycle de vie en cours de chargement…
        </div>
      ) : (
        <>
          {/* Les 5 phases sur un rail horizontal (scroll sur mobile) */}
          <div style={{ overflowX: "auto", paddingBottom: 4 }}>
            <div style={{ position: "relative", minWidth: 560 }}>
              <div style={{ position: "absolute", left: 32, right: 32, top: 15, height: 2, background: border }}/>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${CYCLE_VIE_PHASES.length},1fr)`, gap: 6, position: "relative" }}>
                {CYCLE_VIE_PHASES.map(ph => {
                  const courante = ph.id === cv.phaseId;
                  const atteinte = ph.ordre < cv.ordre;
                  const consultee = ph.id === (phaseVue || cv.phaseId);
                  return (
                    <button key={ph.id} onClick={() => setPhaseVue(ph.id === cv.phaseId ? null : ph.id)}
                      title={`Voir les étapes de « ${ph.nom} »`}
                      style={{
                        background: "transparent", border: "none", padding: 0,
                        cursor: "pointer", fontFamily: "inherit",
                        display: "flex", flexDirection: "column", alignItems: "center", gap: 5, minWidth: 0,
                      }}>
                      <span style={{
                        width: courante ? 32 : 26, height: courante ? 32 : 26, borderRadius: "50%",
                        display: "inline-flex", alignItems: "center", justifyContent: "center",
                        background: (atteinte || courante) ? ph.couleur : surface,
                        border: `2px solid ${(atteinte || courante) ? ph.couleur : (consultee ? text : border)}`,
                        color: (atteinte || courante) ? "#fff" : textMuted,
                        fontSize: 12, fontWeight: 800, flexShrink: 0,
                        boxShadow: courante ? `0 0 10px ${ph.couleur}66` : (consultee ? `0 0 0 2px ${border}` : "none"),
                        marginTop: courante ? 0 : 3,
                      }}>{ph.ordre}</span>
                      <span style={{
                        fontSize: FONT.xs.size, fontWeight: (courante || consultee) ? 800 : 600,
                        color: courante ? text : (consultee ? textSub : textMuted), textAlign: "center", lineHeight: 1.2,
                        textDecoration: consultee && !courante ? "underline" : "none",
                      }}>{ph.nom}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Raisons + déclaration manuelle (déduite toujours visible à côté) */}
          <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            {cv.verrouManuel && (
              <span style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                fontSize: FONT.xs.size, fontWeight: 700, padding: "2px 9px", borderRadius: RADIUS.pill,
                color: cv.phase.couleur, border: `1px dashed ${cv.phase.couleur}`,
              }}>
                <Icon as={Pencil} size={10}/> déclarée à la main{cv.declaredPar ? ` par ${cv.declaredPar}` : ""}
              </span>
            )}
            {cv.verrouManuel && (
              <span style={{ fontSize: FONT.xs.size + 1, color: textMuted, fontWeight: 600 }}>
                auto : <span style={{ color: cv.detectedPhase.couleur, fontWeight: 700 }}>{cv.detectedPhase.nom}</span>
              </span>
            )}
            <span style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>{cv.reasons.join(" · ")}</span>
            {cv.verrouManuel && peutModifier && (
              <button className="pchan-tactile" onClick={() => declarer(null)} disabled={saving} style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                background: "transparent", border: `1px solid ${border}`,
                borderRadius: RADIUS.md, padding: "5px 11px",
                color: textSub, fontSize: FONT.xs.size + 1, fontWeight: 600,
                cursor: saving ? "default" : "pointer", fontFamily: "inherit", opacity: saving ? .5 : 1,
              }}>
                <Icon as={X} size={12}/> Revenir à l'automatique
              </button>
            )}
          </div>
          {cv.detectedAhead && (
            <div style={{ marginTop: 5, fontSize: FONT.xs.size + 1, color: textMuted, fontWeight: 600 }}>
              Signaux plus avancés détectés : phase « {cv.detectedPhase.nom} ». Position conservée sur la phase déclarée à la main.
            </div>
          )}

          {/* Étapes de la phase consultée (par défaut : la phase en cours) —
              validables par leur action, avec pièces jointes (Prompt 6). */}
          {(() => {
            const phaseVueId = phaseVue || cv.phaseId;
            const phaseVueObj = getPhase(phaseVueId) || cv.phase;
            const etapes = (phaseVueId === "cv_travaux"
              // Travaux : les groupes d'exécution, puis les échéances de
              // facturation du chantier (bloc Facturation client — leur état
              // vient des factures réellement importées, jamais d'une coche).
              // (la facture de solde est dans la phase Réception).
              ? [...etapesTravauxDepuisGroupes(chronoGroupes, statsGroupes),
                 ...(etapesFacturation || []).filter(e => e.ligneId !== "solde")]
              : (phaseVueObj?.etapes || [])
            ).map(e => {
              const ev = { ...e, ...evaluerEtape(e, cvCtx), etat: (cvCtx?.etatsEtapes || {})[e.id] || null };
              return enrichirEtape ? enrichirEtape(ev) : ev;
            });
            const estPhaseCourante = phaseVueId === cv.phaseId;
            const peutModifierEtapes = !!peutModifierBase && peutValiderPhase({ role, phaseId: phaseVueId });
            const lectureSeule = peutModifierBase ? messageLectureSeule({ role, phaseId: phaseVueId }) : null;
            return (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${border}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                  <span style={{
                    fontSize: FONT.xs.size, fontWeight: 700, color: textMuted,
                    letterSpacing: .5, textTransform: "uppercase",
                  }}>
                    Étapes — {phaseVueObj?.nom}
                  </span>
                  {estPhaseCourante ? (
                    <span style={{
                      fontSize: FONT.xs.size, fontWeight: 700, padding: "1px 8px", borderRadius: RADIUS.pill,
                      color: phaseVueObj?.couleur, border: `1px solid ${phaseVueObj?.couleur}55`,
                    }}>phase en cours</span>
                  ) : (
                    <>
                      {peutModifier && (
                        <button className="pchan-tactile" onClick={() => declarer(phaseVueId)} disabled={saving} style={{
                          display: "inline-flex", alignItems: "center", gap: 5,
                          background: "transparent", border: `1px solid ${border}`,
                          borderRadius: RADIUS.md, padding: "4px 10px",
                          color: textSub, fontSize: FONT.xs.size + 1, fontWeight: 600,
                          cursor: saving ? "default" : "pointer", fontFamily: "inherit", opacity: saving ? .5 : 1,
                        }}>
                          <Icon as={Pencil} size={11}/> Déclarer comme phase en cours
                        </button>
                      )}
                      <button className="pchan-tactile" onClick={() => setPhaseVue(null)} style={{
                        background: "transparent", border: "none", padding: 0,
                        color: textMuted, fontSize: FONT.xs.size + 1, fontWeight: 600,
                        cursor: "pointer", fontFamily: "inherit", textDecoration: "underline",
                      }}>revenir à la phase en cours</button>
                    </>
                  )}
                </div>
                {lectureSeule && (
                  <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, fontWeight: 600, marginBottom: 8 }}>
                    {lectureSeule}
                  </div>
                )}
                {etapes.length === 0 ? (
                  <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>
                    {cvCtx?.phasageExiste ? "Aucun groupe d'exécution défini dans la vue chrono du phasage." : "Aucun phasage lié à ce chantier : les groupes d'exécution apparaîtront avec le phasage."}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {etapes.map(e => (
                      <EtapeCycleVie key={e.id} etape={e} peutModifier={peutModifierEtapes} actions={actionsEtape} T={T}/>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Pièces jointes des étapes de l'ancien cycle SANS équivalent
              (Réponse client, DOE, SAV…) : l'étape n'est plus affichée, mais
              aucun document ne disparaît de l'écran. */}
          {anciennesPieces.length > 0 && (
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px dashed ${border}` }}>
              <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: textMuted, letterSpacing: .5, textTransform: "uppercase", marginBottom: 6 }}>
                Documents des anciennes étapes (cycle de vie d'avant le 06/11/2026)
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {anciennesPieces.map(({ etapeNom, pj }) => (
                  <button key={pj.path} onClick={() => actionsEtape?.onOuvrirPJ(pj)} title={`Ancienne étape « ${etapeNom} » — ouvrir / télécharger`} style={{
                    display: "inline-flex", alignItems: "center", gap: 4, background: "transparent",
                    border: `1px solid ${border}`, borderRadius: RADIUS.pill, padding: "2px 8px",
                    color: textSub, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size + 1, maxWidth: 320,
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    <Icon as={Paperclip} size={10}/> {etapeNom} — {pj.nom}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Référence financière figée (Point 5, Prompt 3) ──────────────────────────
// Le prévisionnel FIGÉ du diagramme financier : pris par action EXPLICITE avec
// récapitulatif (tâches non datées comprises), jamais recalculé tout seul,
// re-basé explicitement — l'ancienne référence part dans l'historique (table
// INSERT-only, voir sql/202608_reference_financiere.sql). Le diagramme
// lui-même arrive au Prompt 4 : ce bloc porte l'action et l'état.
// Production générée de la fiche (tâche 6) : relevés journaliers du chantier,
// colonne production_cumulee déjà écrite par le serveur — lecture impossible =
// courbe absente et message, jamais 0. Tâche 11 : lecture remontée dans la
// fiche (elle vivait dans BlocReferenceFinanciere, monté seulement sur
// l'onglet Financier) pour que la case « Production générée » du bandeau et la
// courbe du diagramme lisent la MÊME série. Même requête qu'avant.
function useRelevesProductionChantier(chantierId) {
  const [lu, setLu] = useState({ cle: null, lignes: null, erreur: null });
  useEffect(() => {
    let actif = true;
    if (!chantierId) { setLu({ cle: null, lignes: null, erreur: null }); return undefined; }
    (async () => {
      const rel = await lireToutParTranches((a, b) => supabase.from("chantier_releves_journaliers")
        .select("chantier_id, date_releve, production_cumulee, avancement, warnings")
        .eq("chantier_id", chantierId).order("date_releve").order("id").range(a, b));
      if (!actif) return;
      setLu({
        cle: chantierId,
        lignes: rel.error ? null : (rel.data || []),
        erreur: rel.error ? (rel.error.message || String(rel.error)) : null,
      });
    })();
    return () => { actif = false; };
  }, [chantierId]);
  const pret = !!chantierId && lu.cle === chantierId;
  // Production générée : dernier relevé journalier de chaque mois (aucun calcul).
  const production = useMemo(
    () => (pret && lu.lignes) ? serieProductionGeneree(lu.lignes) : null,
    [pret, lu]);
  return { pret, erreur: pret ? lu.erreur : null, production };
}

function BlocReferenceFinanciere({ T, chantierId, chantierNom, phasage, finance, auteur, cibleReference = null, production: productionFiche = null, erreurReleves = null }) {
  const [refs, setRefs] = useState({ courante: null, historique: [], erreur: null });
  const [modale, setModale] = useState(null); // "prendre" | "rebaser" | "historique"
  const [prep, setPrep] = useState(null);     // { prevues, recap } calculés à l'ouverture de la modale
  const [libelle, setLibelle] = useState("");
  const [busy, setBusy] = useState(false);
  const [erreurAction, setErreurAction] = useState("");
  const [masques, setMasques] = useState({}); // séries masquées via la légende
  const grapheRef = useRef(null);             // conteneur du graphe (export PDF)
  const isMobile = useIsMobile();             // le diagramme reste secondaire sur petit écran

  useEffect(() => {
    let actif = true;
    (async () => {
      const r = await loadReferenceFinanciere(chantierId);
      if (actif) setRefs(r);
    })();
    return () => { actif = false; };
  }, [chantierId]);

  // Données du RÉEL pour le diagramme (Prompt 4) : pointages + lignes de
  // commande AVEC leur date métier (jointure commandes.date_doc — la seule
  // date fiable, cf. audit) + États financiers. Chargées par chantier,
  // indépendantes des données de la page (qui n'ont pas la jointure date).
  // Les relevés journaliers de la courbe « Production générée » sont lus par
  // la fiche (useRelevesProductionChantier) et reçus en paramètre (tâche 11).
  const [donnees, setDonnees] = useState({ charge: false, pointages: [], commandeLignes: [], etatsFinanciers: null, sourcePct: null, erreur: null });
  useEffect(() => {
    let actif = true;
    setDonnees({ charge: false, pointages: [], commandeLignes: [], etatsFinanciers: null, sourcePct: null, erreur: null });
    if (!chantierId) return;
    (async () => {
      const [pts, cl, cfg, sourcePct] = await Promise.all([
        supabase.from("pointages").select("*").eq("chantier_id", chantierId),
        supabase.from("commande_lignes")
          .select("id, libelle, reference, quantite, prix_unitaire, prix_total, materiau_id, ouvrage_id, chantier_id, created_at, commande:commandes(date_doc, created_at, doc_type)")
          .eq("chantier_id", chantierId),
        supabase.from("planning_config").select("value").eq("key", "etats_financiers").maybeSingle(),
        // Recettes : situations ProGBat par devis rattaché (tâche 6a).
        chargerSourcePctFacture().catch((e) => ({ prep: null, erreur: e?.message || String(e) })),
      ]);
      if (!actif) return;
      setDonnees({
        charge: true,
        pointages: pts.error ? [] : (pts.data || []),
        commandeLignes: cl.error ? [] : (cl.data || []),
        etatsFinanciers: cfg.error ? null : (cfg.data?.value || null),
        sourcePct,
        erreur: pts.error?.message || cl.error?.message || cfg.error?.message || null,
      });
    })();
    return () => { actif = false; };
  }, [chantierId]);

  // Les 6 courbes : réel calculé ici, référence relue telle que FIGÉE en base.
  const reelles = useMemo(() => (finance && donnees.charge)
    ? seriesReellesChantier({
        finance, pointages: donnees.pointages, commandeLignes: donnees.commandeLignes,
        etatsFinanciers: donnees.etatsFinanciers, chantierNom,
        recettesProgbat: recettesPourDiagramme(donnees.sourcePct, chantierId, new Date().toISOString().slice(0, 10)),
      })
    : null, [finance, donnees, chantierNom, chantierId]);
  // Production générée : série lue par la fiche, affichée comme avant une fois
  // les autres données du diagramme chargées.
  const production = donnees.charge ? productionFiche : null;
  const dataGraphe = useMemo(
    () => ajouterProductionAuGraphe(
      fusionnerSeriesPourGraphe({ reelles, reference: refs.courante?.series || null }), production),
    [reelles, refs.courante, production]);
  const ecarts = useMemo(() => ecartsReels(reelles), [reelles]);

  const fmtE = (n) => n == null ? "—" : `${Math.round(n).toLocaleString("fr-FR")} €`;
  const fmtSigne = (n) => `${n >= 0 ? "+" : "−"} ${Math.abs(Math.round(n)).toLocaleString("fr-FR")} €`;
  const fmtDate = (d) => d ? new Date(d).toLocaleDateString("fr-FR") : "";
  const fmtPeriode = (p) => p ? `${labelMois(p.debut)} → ${labelMois(p.fin)}` : "—";

  // Ouvre la modale de prise / re-basage : calcule les séries prévues À CET
  // INSTANT (c'est la seule fois — jamais de recalcul silencieux ensuite).
  const ouvrirPrise = async (mode) => {
    setErreurAction("");
    if (!phasage || !finance) { setErreurAction("Un phasage V2 est requis pour calculer le prévisionnel."); return; }
    setBusy(true);
    const { data } = await supabase.from("planning_config")
      .select("key,value").in("key", ["etats_financiers", "acompte_pct_defaut"]);
    const etatsFinanciers = (data || []).find(r => r.key === "etats_financiers")?.value || null;
    const acomptePctDefaut = (data || []).find(r => r.key === "acompte_pct_defaut")?.value ?? null;
    const prevues = seriesPrevuesChantier({ finance, phasage, etatsFinanciers, chantierNom, acomptePctDefaut });
    setPrep({ prevues, recap: recapReference(prevues, finance) });
    setLibelle(mode === "prendre" ? "Référence initiale" : "");
    setBusy(false);
    setModale(mode);
  };

  const confirmer = async () => {
    if (!prep) return;
    const lib = libelle.trim();
    if (!lib) {
      setErreurAction(modale === "rebaser"
        ? "Un libellé est requis pour re-baser (ex. « Avenant n°2 »)."
        : "Un libellé est requis.");
      return;
    }
    setBusy(true);
    const res = await prendreReference({
      chantierId, chantierNom, phasageId: phasage?.id || null,
      libelle: lib, auteur,
      series: {
        depenses: prep.prevues.depenses,
        valeurGeneree: prep.prevues.valeurGeneree,
        recettes: prep.prevues.recettes,
      },
      recap: prep.recap, warnings: prep.prevues.warnings,
    });
    setBusy(false);
    if (!res.ok) { setErreurAction(res.erreur || "Échec de l'enregistrement."); return; }
    setModale(null); setPrep(null); setErreurAction("");
    setRefs(await loadReferenceFinanciere(chantierId));
  };

  const btn = (primary) => ({
    padding: "7px 14px", borderRadius: 8, cursor: "pointer", fontFamily: "inherit",
    fontSize: 12.5, fontWeight: 700, border: primary ? "none" : `1px solid ${T.border}`,
    background: primary ? "#5B8AF5" : T.inputBg, color: primary ? "#fff" : T.text,
  });
  const overlay = { position: "fixed", inset: 0, background: "rgba(15,18,25,.55)", zIndex: 260,
    display: "flex", alignItems: "center", justifyContent: "center", padding: 16 };
  const boite = { background: T.cardBg || T.bg, border: `1px solid ${T.border}`, borderRadius: 14,
    padding: "20px 22px", width: "min(560px, 96vw)", maxHeight: "86vh", overflowY: "auto", color: T.text };
  const ligne = { display: "flex", justifyContent: "space-between", gap: 12, padding: "5px 0",
    borderBottom: `1px dashed ${T.border}`, fontSize: 13 };

  const courante = refs.courante;
  const recapC = courante?.recap || null;

  // Tâche 8 : avertissements du diagramme en phrases courtes (même style que
  // la page Opération) ; chaque impossibilité d'avant reste dite.
  const avertissements = avertissementsDiagrammeChantier({
    referenceErreur: refs.erreur || null,
    aReference: !!refs.courante,
    recettes: reelles ? { renseigne: reelles.recettes.renseigne, statut: reelles.appariement?.statut, raison: reelles.recettes.raison } : null,
    erreurDonnees: donnees.erreur,
  });

  // Tâche 8 : la référence figée (état + actions) se lit en bas de l'onglet
  // Financier. Elle est rendue dans `cibleReference` (emplacement fourni par
  // la fiche) ; mêmes données, mêmes actions, mêmes modales qu'avant.
  const blocReference = (
    <div className="ch-stat-card" style={{ padding: "14px 18px" }}>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon as={ShieldCheck} size={14}/> Référence figée <span style={{ color: T.textMuted, fontWeight: 600 }}>courbes prévues (pointillés) du diagramme</span>
        </div>
        <div style={{ flex: 1 }}/>
        {courante ? (
          <>
            {refs.historique.length > 0 && (
              <button style={btn(false)} onClick={() => setModale("historique")}>
                Historique ({refs.historique.length})
              </button>
            )}
            <button style={btn(false)} disabled={busy} onClick={() => ouvrirPrise("rebaser")}>
              Reprendre une nouvelle référence
            </button>
          </>
        ) : (
          <button style={btn(true)} disabled={busy} onClick={() => ouvrirPrise("prendre")}>
            {busy ? "Calcul…" : "Prendre la référence"}
          </button>
        )}
      </div>

      {refs.erreur ? (
        <div style={{ marginTop: 8, fontSize: 12.5, color: "#e15a5a" }}>
          Référence indisponible : {refs.erreur} (la table <code>chantier_reference_financiere</code> existe-t-elle ? Lancer <code>sql/202608_reference_financiere.sql</code>.)
        </div>
      ) : courante ? (
        <div style={{ marginTop: 8, fontSize: 12.5, color: T.textSub, display: "flex", flexWrap: "wrap", gap: "4px 14px" }}>
          <span>« <strong style={{ color: T.text }}>{courante.libelle}</strong> » prise le {fmtDate(courante.date_prise)}{courante.auteur ? ` par ${courante.auteur}` : ""}</span>
          {recapC && <span>vendu {fmtE(recapC.venduHT)}</span>}
          {recapC?.periode && <span>{fmtPeriode(recapC.periode)}</span>}
          {recapC && recapC.nbTachesNonDatees > 0 && (
            <span style={{ color: "#f5a623", fontWeight: 700 }}>incomplète : {recapC.nbTachesNonDatees} tâche(s) non datée(s)</span>
          )}
        </div>
      ) : (
        <div style={{ marginTop: 8, fontSize: 12.5, color: T.textSub }}>
          Aucune référence figée — le diagramme financier n'affichera que le réel tant qu'elle n'est pas prise.
          La référence fige les courbes prévues du jour : décaler ensuite le planning ne les bougera plus (c'est ce qui rend la dérive visible).
        </div>
      )}
      {erreurAction && !modale && (
        <div style={{ marginTop: 6, fontSize: 12.5, color: "#e15a5a" }}>{erreurAction}</div>
      )}

    </div>
  );

  return (
    <>
    <div className="ch-stat-card" style={{ padding: "14px 18px" }}>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon as={ShieldCheck} size={14}/> Diagramme financier <span style={{ color: T.textMuted, fontWeight: 600 }}>dépenses · facturation · valeur générée</span>
        </div>
        <div style={{ flex: 1 }}/>
        {dataGraphe.length > 0 && (
          <button style={btn(false)} title="Exporter le diagramme en PDF"
            onClick={() => exporterDiagrammePDF({
              titre: `Diagramme financier — ${chantierNom || chantierId}`,
              sousTitre: courante
                ? `Référence « ${courante.libelle} » prise le ${fmtDate(courante.date_prise)}${courante.auteur ? ` par ${courante.auteur}` : ""}`
                : "Sans référence figée (réel seul)",
              conteneur: grapheRef.current,
              lignesInfos: ecarts?.renseigne ? [
                ecarts.marge.renseigne ? `Marge en train de se constituer : ${fmtSigne(ecarts.marge.valeur)} (valeur générée − dépenses, à fin ${labelMois(ecarts.mois)})` : null,
                ecarts.decalage.renseigne ? `Produit mais pas encore facturé : ${fmtSigne(ecarts.decalage.valeur)} (valeur générée − facturation)` : null,
              ] : [],
            })}>
            PDF
          </button>
        )}
      </div>

      {avertissements.map((a) => (
        <div key={a.cle} role={a.ton === "info" ? undefined : "alert"} style={{
          marginTop: 10, padding: "8px 12px", borderRadius: 10, fontSize: 12.5, lineHeight: 1.45,
          ...(a.ton === "erreur"
            ? { background: "rgba(225,90,90,.10)", border: "1px solid rgba(225,90,90,.4)", color: "#e15a5a" }
            : a.ton === "alerte"
              ? { background: "rgba(245,166,35,.12)", border: "1px solid rgba(245,166,35,.4)", color: "#b97a10" }
              : { border: `1px dashed ${T.border}`, color: T.textSub }),
        }}>
          <strong>{a.texte}</strong>{a.action ? ` ${a.action}` : ""}
        </div>
      ))}

      {/* ── Le diagramme : 6 courbes cumulées (réel plein, référence pointillés) ── */}
      {dataGraphe.length > 0 ? (
        <div style={{ marginTop: 12, minWidth: 0 }}>
          <div ref={grapheRef}>
            <Suspense fallback={<div style={{ height: isMobile ? 220 : 280, display: "flex", alignItems: "center", justifyContent: "center", color: T.textMuted, fontSize: 13 }}>Chargement du graphique…</div>}>
              <DiagrammeFinancierChart T={T} data={dataGraphe} hauteur={isMobile ? 220 : 280}
                masques={masques}
                onToggleSerie={(k) => k && setMasques((m) => ({ ...m, [k]: !m[k] }))}/>
            </Suspense>
          </div>
          <div style={{ fontSize: 11.5, color: T.textMuted, textAlign: "center", marginTop: 2 }}>
            Trait plein = réel · pointillés = référence figée{courante ? ` (« ${courante.libelle} »)` : " (aucune prise)"} · courbes cumulées, € HT, par fin de mois · clic sur la légende = masquer/afficher
          </div>
          <NoteProductionGeneree T={T} production={production} erreur={erreurReleves}/>
        </div>
      ) : donnees.charge ? (
        <div style={{ marginTop: 10, fontSize: 12.5, color: T.textMuted }}>
          Aucune donnée mensuelle à afficher pour l'instant : ni dépense datée, ni État financier apparié{courante ? "" : ", ni référence figée"}.
        </div>
      ) : (
        <div style={{ marginTop: 10, fontSize: 12.5, color: T.textMuted }}>Chargement des données…</div>
      )}

      {/* ── Les deux écarts, en clair — les deux messages du diagramme ── */}
      {ecarts?.renseigne ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
          <div style={{ flex: "1 1 240px", padding: "10px 14px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.inputBg }}>
            <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 800, letterSpacing: .3 }}>MARGE EN TRAIN DE SE CONSTITUER</div>
            {ecarts.marge.renseigne ? (
              <div style={{ fontSize: 19, fontWeight: 800, color: ecarts.marge.valeur >= 0 ? "#22c55e" : "#e15a5a" }}>
                {fmtSigne(ecarts.marge.valeur)}
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: T.textMuted, fontStyle: "italic" }}>non renseigné — {ecarts.marge.raison}</div>
            )}
            <div style={{ fontSize: 11.5, color: T.textSub }}>valeur générée − dépenses · à fin {labelMois(ecarts.mois)}</div>
          </div>
          <div style={{ flex: "1 1 240px", padding: "10px 14px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.inputBg }}>
            <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 800, letterSpacing: .3 }}>PRODUIT MAIS PAS ENCORE FACTURÉ</div>
            {ecarts.decalage.renseigne ? (
              <div style={{ fontSize: 19, fontWeight: 800, color: ecarts.decalage.valeur > 0 ? "#f5a623" : "#5B8AF5" }}>
                {fmtSigne(ecarts.decalage.valeur)}
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: T.textMuted, fontStyle: "italic" }}>non renseigné — {ecarts.decalage.raison}</div>
            )}
            <div style={{ fontSize: 11.5, color: T.textSub }}>valeur générée − facturation (décalage de trésorerie) · à fin {labelMois(ecarts.mois)}</div>
          </div>
        </div>
      ) : (ecarts && donnees.charge && (
        <div style={{ marginTop: 8, fontSize: 12.5, color: T.textMuted, fontStyle: "italic" }}>
          Écarts indisponibles — {ecarts.raison}
        </div>
      ))}

    </div>
    {cibleReference ? createPortal(blocReference, cibleReference) : blocReference}

      {/* ── Modale de prise / re-basage : récapitulatif AVANT de figer ── */}
      {(modale === "prendre" || modale === "rebaser") && prep && (
        <div className="fenetre-mobile-fond" style={overlay} onClick={() => !busy && setModale(null)}>
          <div className="fenetre-mobile fo-fenetre" style={boite} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>
              {modale === "rebaser" ? "Reprendre une nouvelle référence" : "Prendre la référence"}
            </div>
            <div style={{ fontSize: 12.5, color: T.textSub, marginBottom: 12 }}>
              {modale === "rebaser"
                ? "Nouvelle référence calculée sur le planning ACTUEL. L'ancienne référence sera conservée dans l'historique, jamais écrasée."
                : "Le prévisionnel ci-dessous sera FIGÉ : il ne se recalculera jamais tout seul, même si le planning change."}
            </div>

            <div style={ligne}><span>Vendu HT</span><strong>{fmtE(prep.recap.venduHT)}</strong></div>
            <div style={ligne}><span>Dépenses prévues placées (MO + matériaux)</span><strong>{fmtE(prep.recap.depensesPrevuesPlacees)}</strong></div>
            {prep.recap.depensesNonPlacees > 0.5 && (
              <div style={ligne}><span style={{ color: "#f5a623" }}>Dépenses prévues NON plaçables</span>
                <strong style={{ color: "#f5a623" }}>{fmtE(prep.recap.depensesNonPlacees)}</strong></div>
            )}
            <div style={ligne}><span>Recettes prévues (fin)</span><strong>{fmtE(prep.recap.recettesFinales)}</strong></div>
            <div style={ligne}>
              <span>Valeur générée prévue (fin)</span>
              <strong>{fmtE(prep.recap.valeurGenereeFinale)}{prep.recap.avancementPrevuFinal != null ? ` (${Math.round(prep.recap.avancementPrevuFinal * 100)} %)` : ""}</strong>
            </div>
            <div style={ligne}><span>Période couverte</span><strong>{fmtPeriode(prep.recap.periode)}</strong></div>
            {prep.recap.acompte?.montant != null && (
              <div style={ligne}>
                <span>Acompte prévu ({{ etats_financiers: "États financiers", chantier: "réglage chantier", admin: "réglage Admin" }[prep.recap.acompte.source] || "?"})</span>
                <strong>{fmtE(prep.recap.acompte.montant)} — {labelMois(prep.recap.acompte.mois)}</strong>
              </div>
            )}

            {prep.recap.nbTachesNonDatees > 0 ? (
              <div style={{ margin: "12px 0", padding: "10px 12px", borderRadius: 10,
                background: "rgba(245,166,35,.12)", border: "1px solid rgba(245,166,35,.4)", fontSize: 12.5 }}>
                <div style={{ fontWeight: 800, color: "#b97a10", marginBottom: 4 }}>
                  ⚠️ {prep.recap.nbTachesNonDatees} tâche(s) sans date prévue ({Math.round(prep.recap.heuresNonDatees)} h) — la référence sera incomplète
                </div>
                <div style={{ color: T.textSub }}>
                  {prep.recap.tachesNonDatees.slice(0, 6).map((t, i) => (
                    <div key={i}>· {t.ouvrage} — {t.tache} ({Math.round(t.heures)} h)</div>
                  ))}
                  {prep.recap.tachesNonDatees.length > 6 && <div>… et {prep.recap.tachesNonDatees.length - 6} autre(s)</div>}
                </div>
                <div style={{ marginTop: 4, color: T.textSub }}>Tu peux dater ces tâches dans le phasage puis reprendre la référence, ou figer en connaissance de cause.</div>
              </div>
            ) : (
              <div style={{ margin: "12px 0", fontSize: 12.5, color: "#22c55e", fontWeight: 700 }}>
                ✓ Toutes les tâches à heures prévues sont datées : référence complète.
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>Libellé</span>
              <input value={libelle} onChange={(e) => setLibelle(e.target.value)}
                placeholder={modale === "rebaser" ? "Avenant n°2, nouveau marché…" : "Référence initiale"}
                style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`,
                  background: T.inputBg, color: T.text, fontFamily: "inherit", fontSize: 13, outline: "none" }}/>
            </div>
            {erreurAction && <div style={{ marginTop: 8, fontSize: 12.5, color: "#e15a5a" }}>{erreurAction}</div>}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button style={btn(false)} disabled={busy} onClick={() => setModale(null)}>Annuler</button>
              <button style={btn(true)} disabled={busy} onClick={confirmer}>
                {busy ? "Enregistrement…" : (modale === "rebaser" ? "Figer la nouvelle référence" : "Figer la référence")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modale historique : les références passées, jamais perdues ── */}
      {modale === "historique" && (
        <div className="fenetre-mobile-fond" style={overlay} onClick={() => setModale(null)}>
          <div className="fenetre-mobile fo-fenetre" style={boite} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>Historique des références</div>
            {[{ ...courante, _courante: true }, ...refs.historique].map((r) => (
              <div key={r.id} style={{ ...ligne, flexDirection: "column", gap: 2, alignItems: "stretch" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <strong>« {r.libelle} »{r._courante ? " — courante" : ""}</strong>
                  <span style={{ color: T.textSub }}>{fmtDate(r.date_prise)}{r.auteur ? ` · ${r.auteur}` : ""}</span>
                </div>
                <div style={{ color: T.textSub, fontSize: 12.5 }}>
                  vendu {fmtE(r.recap?.venduHT)} · dépenses placées {fmtE(r.recap?.depensesPrevuesPlacees)} · {fmtPeriode(r.recap?.periode)}
                  {r.recap?.nbTachesNonDatees > 0 ? ` · ${r.recap.nbTachesNonDatees} tâche(s) non datée(s)` : ""}
                </div>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
              <button style={btn(false)} onClick={() => setModale(null)}>Fermer</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── CALCULS ─────────────────────────────────────────────────────────────────
// P9 : coût MO dérivé du registre de pointage. Si le chantier n'a aucun pointage
// (legacy), on retombe sur l'ancien calcul heures_reelles × ouvriers[0].
// Le caller passe pointagesIndexes (résultat de indexPointagesParTache) et
// extraStats ({coutLibre, coutIndirect}) pour ajouter les heures hors-tâches.
// Total réel d'un jeu de lignes de commande (prix_total sinon PU × quantité).
// Aligné sur PhasageV2 : la somme des lignes de commande est la source de
// vérité du coût matériaux RÉEL.
function totalLignes(lignes) {
  return (lignes || []).reduce(
    (s, l) => s + (parseFloat(l.prix_total) || ((parseFloat(l.prix_unitaire) || 0) * (parseFloat(l.quantite) || 0)) || 0), 0);
}

function calcFinances(phasage, tauxHoraires = {}, pointagesIndexes = {}, extraStats = {}, pointagesChantier = [], commandeLignes = [], tauxMOPrev = 0, tauxFG = null, achatsTermines = [], contexteMarges = {}, chantier = null) {
  const ouvrages = phasage?.ouvrages || [];
  const hasV2 = ouvrages.length > 0;
  if (!hasV2 && !phasage?.plan_travaux) return { coutMO: 0, coutMat: 0, fg: 0, coutTotal: 0, prixVendu: 0, marge: 0, margePct: 0, ecartVendu: null, fin: null };

  // ── V2 : tout vient du module (mêmes chiffres que Phasage V2, au centime).
  // Le vendu est la SOMME DES OUVRAGES (plus le devis saisi), la marge est la
  // MARGE À L'AVANCEMENT (étape 2 : production − coûts imputés ; l'ancienne
  // « marge nette » est le budget restant) et le coût MO gère le repli legacy
  // par tâche + la reprise d'antériorité — exactement comme Phasage V2. Lots,
  // seuils et dérives historiques : les mêmes que Phasage V2 (marge probable).
  if (hasV2) {
    const fin = computeChantierFinance({
      phasage, pointages: pointagesChantier, commandeLignes, tauxHoraires, tauxMOPrev, lots: contexteMarges.lots || [],
      tauxFG, aujourdhui: new Date().toISOString().slice(0, 10), achatsTermines,
      seuilsMarges: contexteMarges.seuilsMarges || null, derivesHistoriques: contexteMarges.derivesHistoriques || null,
      // Chantier sous-traité (tâche 5) : marges contre le montant du contrat.
      chantier,
    });
    const b = fin.brut;
    return {
      coutMO: b.coutMOTotalChantier,
      coutMat: b.coutMatChantier,
      fg: b.fgChantier,
      coutTotal: b.coutMOTotalChantier + b.coutMatChantier + b.fgChantier,
      prixVendu: b.prixHTChantier,
      marge: b.margeAvancement,
      margePct: b.productionCumulee > 0 ? (b.margeAvancement / b.productionCumulee) * 100 : 0,
      budgetRestant: b.budgetRestant,
      margeProbable: b.margeProbable,
      repris: b.repris,
      ecartVendu: b.ecartVendu,
      montantDevis: b.montantDevis,
      moPrev: b.moPrevChantier,
      fin,
    };
  }

  // ── Repli V1 legacy (plan_travaux sans ouvrages) : calcul historique,
  // n'existe nulle part ailleurs (Phasage V2 ne gère pas la V1).
  let coutMO;
  if (Array.isArray(pointagesChantier) && pointagesChantier.length > 0) {
    coutMO = pointagesChantier.reduce((s, p) => s + (parseFloat(p.heures) || 0) * (parseFloat(p.taux_horaire) || 0), 0);
  } else {
    const allTaches = PHASES.flatMap(ph => (phasage.plan_travaux[ph.id] || []));
    const coutMOTaches = allTaches.reduce((s, t) => s + coutMOEff(t, pointagesIndexes, tauxHoraires), 0);
    coutMO = coutMOTaches + (extraStats.coutLibre || 0) + (extraStats.coutIndirect || 0);
  }
  const coutMat = PHASES.flatMap(ph => (phasage.plan_travaux[ph.id] || [])).reduce((s, t) => s + (parseFloat(t.cout_materiel) || 0), 0);
  const coutTotal = coutMO + coutMat;
  const prixVendu = parseFloat(phasage?.prix_vendu) || parseFloat(phasage?.plan_travaux?.meta?.prix_vendu) || 0;
  const marge     = prixVendu - coutTotal;
  const margePct  = prixVendu > 0 ? (marge / prixVendu) * 100 : 0;
  return { coutMO, coutMat, fg: 0, coutTotal, prixVendu, marge, margePct, ecartVendu: null, fin: null };
}

function calcAvancement(phasage) {
  // V2 : avancement du module (pondéré heures_estimees par ouvrage puis
  // prix_ht au chantier — identique à Phasage V2). Repli V1 : plan_travaux.
  // Le calcul vit dans factureAEmettre.mjs (partagé avec le job serveur).
  return avancementPhasage(phasage, PHASES.map(ph => ph.id));
}

// ── Budget prévisionnel & suivi des coûts d'un chantier (carte « Marge prévue
// → marge probable », bloc Budget de l'onglet Financier, bandeau). Code DÉPLACÉ
// TEL QUEL du corps de PageChantiers (projet avenants, tâche 5) pour pouvoir
// l'appeler aussi pour chaque avenant d'un chantier initial (chiffres
// « avenants compris » = somme des valeurs de chaque fiche). Aucune formule
// modifiée : les noms d'origine sont repris en alias ci-dessous.
function budgetPrevisionnelChantier(phasage, { finances = null, commandeLignes = [], tauxMOPrev = 0, couleurAccent = null, couleurMuted = null } = {}) {
  const selectedPhasage = phasage;
  const commandeLignesSelected = commandeLignes;
  const acc = { accent: couleurAccent };
  const textMuted = couleurMuted;
  const budgetChantier = selectedPhasage ? (() => {
      const allTaches   = PHASES.flatMap(ph => (selectedPhasage.plan_travaux?.[ph.id] || []));
      // Heures vendues : nouveau modèle = somme des heures_devis des ouvrages
      // (source de vérité depuis le refactor). Fallback : somme des
      // heures_vendues des tâches du planning (ancien modèle).
      const totalHVenduOuvrages = (selectedPhasage.ouvrages || []).reduce(
        (s, o) => s + (parseFloat(o.heures_devis) || 0), 0
      );
      const totalHVendues = totalHVenduOuvrages > 0
        ? totalHVenduOuvrages
        : allTaches.reduce((s, t) => s + (parseFloat(t.heures_vendues) || 0), 0);
      // Coût MO prévisionnel : V2 = module (heures vendues × taux Admin,
      // identique à Phasage V2). Repli V1 : même formule sur les heures
      // vendues des tâches du plan.
      const tauxMoyen      = tauxMOPrev > 0 ? tauxMOPrev : TAUX_MO_PREV_DEFAUT;
      const coutMOPrev     = finances?.fin ? finances.moPrev : totalHVendues * tauxMoyen;
      const coutMOReel     = finances?.coutMO || 0;

      // Détail matériaux : par OUVRAGE en V2 (prévu = cout_materiaux estimé,
      // réel = lignes de commande rattachées), par PHASE en repli legacy V1.
      const hasV2Budget = (selectedPhasage.ouvrages || []).length > 0;
      let lignesMat, totalMatReel, aucunMatPrev;
      if (hasV2Budget) {
        const ouvrages = selectedPhasage.ouvrages || [];
        lignesMat = ouvrages.map(o => {
          const coutPrev = parseFloat(o.cout_materiaux) || 0;
          const coutReel = totalLignes(commandeLignesSelected.filter(l => l.ouvrage_id === o.id));
          return {
            id: o.id, label: libelleOuvrage(o) || "(sans nom)", couleur: acc.accent, emoji: null,
            matsPrev: [], coutPrev, coutReel, dateCmd: null,
            hasMat: coutPrev > 0 || coutReel > 0,
            statutCmd: coutReel > 0 ? "commande" : "a_commander",
          };
        }).filter(l => l.hasMat);
        // Lignes de commande non rattachées à un ouvrage → ligne récap.
        const orphanReel = totalLignes(commandeLignesSelected.filter(l => !l.ouvrage_id));
        if (orphanReel > 0) {
          lignesMat.push({
            id: "_orphan", label: "Commandes non rattachées", couleur: textMuted, emoji: null,
            matsPrev: [], coutPrev: 0, coutReel: orphanReel, dateCmd: null,
            hasMat: true, statutCmd: "commande",
          });
        }
        // Réel = TOTAL des lignes de commande du chantier (source de vérité,
        // identique à PhasageV2), y compris les lignes non rattachées.
        totalMatReel = totalLignes(commandeLignesSelected);
        aucunMatPrev = false;
      } else {
        // Agrégats matériaux par phase (ancien modèle V1)
        lignesMat = PHASES.map(ph => {
          const taches    = selectedPhasage.plan_travaux?.[ph.id] || [];
          const matsPrev  = selectedPhasage.plan_travaux?.[ph.id + "__materiaux_prevus"] || [];
          const coutCmd   = parseFloat(selectedPhasage.plan_travaux?.[ph.id + "__cout_commandes"]) || 0;
          const dateCmd   = selectedPhasage.plan_travaux?.[ph.id + "__date_commande"] || null;
          const coutPrev  = matsPrev.reduce((s, m) => s + (parseFloat(m.prix_ht) || 0) * (parseFloat(m.quantite) || 0), 0);
          const coutMatTaches = taches.reduce((s, t) => s + (parseFloat(t.cout_materiel) || 0), 0);
          const coutReel  = coutMatTaches + coutCmd;
          return {
            id: ph.id, label: ph.label, couleur: ph.couleur, emoji: ph.emoji,
            matsPrev, coutPrev, coutReel, coutCmd, dateCmd,
            hasMat: matsPrev.length > 0 || coutCmd > 0 || coutMatTaches > 0,
            statutCmd: coutCmd > 0 ? "commande" : "a_commander",
          };
        }).filter(l => l.hasMat);
        totalMatReel = lignesMat.reduce((s, l) => s + l.coutReel, 0);
        aucunMatPrev = lignesMat.every(l => l.matsPrev.length === 0);
      }

      // Matériaux prévisionnel = somme des coûts matériaux estimés des
      // ouvrages (cout_materiaux, calculé depuis les matériaux liés de la
      // bibliothèque). Remplace l'ancien total basé sur les matériaux saisis
      // manuellement par phase (vide après un import de devis).
      const totalMatPrev = (selectedPhasage.ouvrages || []).reduce(
        (s, o) => s + (parseFloat(o.cout_materiaux) || 0), 0
      );
      const coutTotalPrev = coutMOPrev + totalMatPrev;
      const coutTotalReel = coutMOReel + totalMatReel;
      const prixVendu    = parseFloat(selectedPhasage.prix_vendu) || 0;
      const margePrev    = prixVendu - coutTotalPrev;
      const margeReel    = prixVendu - coutTotalReel;

      return {
        totalHVendues, tauxMoyen, coutMOPrev, coutMOReel, hasV2Budget, lignesMat, totalMatReel, aucunMatPrev,
        totalMatPrev, coutTotalPrev, coutTotalReel, prixVendu, margePrev, margeReel,
      };
  })() : null;
  return budgetChantier;
}

function getLastTaches(phasage, n = 5) {
  if (!phasage?.plan_travaux) return [];
  return PHASES.flatMap(ph =>
    (phasage.plan_travaux[ph.id] || []).map(t => ({ ...t, phaseLabel: ph.label, phaseCouleur: ph.couleur }))
  )
    .filter(t => (parseFloat(t.avancement) || 0) > 0)
    .sort((a, b) => (parseFloat(b.avancement) || 0) - (parseFloat(a.avancement) || 0))
    .slice(0, n);
}

// ─── CORRESPONDANCE NOM CHANTIER (robuste, insensible à la casse et accents) ─
function normalise(str) {
  return (str || "").toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, " ").replace(/\s+/g, " ").trim();
}

function chantierMatchCR(chantierNom, crAdresse) {
  const nom = normalise(chantierNom);
  const adr = normalise(crAdresse || "");
  if (!nom || !adr) return false;
  if (adr.includes(nom)) return true;
  const mots = nom.split(" ").filter(m => m.length > 2);
  if (mots.length === 0) return false;
  return mots.some(m => adr.includes(m));
}

// trouverPhasage : déplacé dans factureAEmettre.mjs (partagé avec le job serveur).

const fmt = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n || 0);

// ─── WIDGET NOTES (par chantier) ──────────────────────────────────────────────
// Éditeur riche minimal avec contentEditable natif + document.execCommand :
// gras, italique, souligné. Aucune dépendance externe. Autosave debounced
// 800ms. Subscription Realtime sur chantier_notes filtrée par chantier_id pour
// la collab. Quand un remote arrive pendant qu'on est focus, on l'ignore pour
// ne pas perdre le curseur (le local va écraser au prochain save de toute façon).
// Palette de couleurs pour le texte des notes. "default" reset à la couleur
// héritée du thème (= variable T.text). 6 teintes choisies pour rester lisibles
// sur fond sombre comme sur fond clair.
const NOTE_COLORS = [
  { id: "default", label: "Défaut",  value: null      },
  { id: "red",     label: "Rouge",   value: "#e15a5a" },
  { id: "orange",  label: "Orange",  value: "#f5a623" },
  { id: "yellow",  label: "Jaune",   value: "#FFC300" },
  { id: "green",   label: "Vert",    value: "#22c55e" },
  { id: "blue",    label: "Bleu",    value: "#5b9cf6" },
  { id: "purple",  label: "Violet",  value: "#a78bfa" },
];

function NotesChantier({ chantierId, T, accent }) {
  const [loading, setLoading]             = useState(true);
  const [autoSaveStatus, setAutoSaveStatus] = useState("saved");
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const editorRef    = useRef(null);
  const saveTimer    = useRef(null);
  const isFocusedRef = useRef(false);
  const isDirtyRef   = useRef(false);
  const savedSelectionRef = useRef(null); // sauve la sélection avant ouvrir le menu couleur

  // Applique le HTML reçu de la base dans le contentEditable sans casser le
  // curseur si l'utilisateur n'est pas en train d'écrire.
  const applyHtml = (html) => {
    if (!editorRef.current) return;
    if (editorRef.current.innerHTML !== html) editorRef.current.innerHTML = html || "";
  };

  // Chargement initial
  useEffect(() => {
    if (!chantierId) { setLoading(false); return; }
    setLoading(true);
    isDirtyRef.current = false;
    supabase.from("chantier_notes").select("contenu").eq("chantier_id", chantierId).maybeSingle()
      .then(({ data, error }) => {
        if (error && error.code !== "PGRST116") console.warn("Chargement notes :", error.message);
        applyHtml(data?.contenu || "");
        setLoading(false);
      });
  }, [chantierId]);

  // Autosave debounced
  const scheduleSave = (html) => {
    setAutoSaveStatus("pending");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      setAutoSaveStatus("saving");
      const { error } = await supabase.from("chantier_notes").upsert({
        chantier_id: chantierId,
        contenu: html,
        last_client_id: getClientId(),
        updated_at: new Date().toISOString(),
      }, { onConflict: "chantier_id" });
      if (error) { console.error("Save notes :", error.message); setAutoSaveStatus("error"); return; }
      isDirtyRef.current = false;
      setAutoSaveStatus("saved");
    }, 800);
  };

  const onInput = () => {
    isDirtyRef.current = true;
    scheduleSave(editorRef.current?.innerHTML || "");
  };

  // Subscription Realtime — applique le contenu remote si on ne tape pas
  useEffect(() => {
    if (!chantierId) return;
    const clientId = getClientId();
    const ch = supabase.channel(`chantier-notes-${chantierId}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "chantier_notes", filter: `chantier_id=eq.${chantierId}` },
        (payload) => {
          const remote = payload?.new;
          if (!remote) return;
          if (remote.last_client_id === clientId) return;
          if (isFocusedRef.current && isDirtyRef.current) return; // l'utilisateur tape, on ne touche pas
          applyHtml(remote.contenu || "");
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [chantierId]);

  // Toolbar : exécute la commande sur la sélection courante puis trigger save
  const exec = (cmd, arg = undefined) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    // Restaure la sélection si on l'a sauvegardée (utilisé par le menu couleur
    // qui fait perdre le focus le temps du clic sur une pastille).
    if (savedSelectionRef.current) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedSelectionRef.current);
      savedSelectionRef.current = null;
    }
    document.execCommand(cmd, false, arg);
    onInput();
  };

  // Mémorise la sélection courante avant d'ouvrir le menu couleur (le clic sur
  // une pastille ferait perdre le focus du contenteditable).
  const memoSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedSelectionRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  // Applique une couleur (ou reset si null/default).
  const applyColor = (value) => {
    if (value) {
      exec("foreColor", value);
    } else {
      // Reset : on remet la couleur héritée. Astuce : foreColor avec "inherit"
      // n'est pas universellement supporté ; on passe par removeFormat pour les
      // attributs de style/font, puis on rapplique bold/italic/underline si la
      // sélection les avait — trop complexe pour un cas marginal. Plus simple :
      // foreColor avec la couleur texte du thème.
      exec("foreColor", T?.text || "#f0f0f0");
    }
    setColorMenuOpen(false);
  };

  const statusColor = autoSaveStatus === "saved" ? "#22c55e"
                    : autoSaveStatus === "saving" ? accent
                    : autoSaveStatus === "error"  ? "#e15a5a"
                    : "#f5a623";
  const statusLbl = autoSaveStatus === "saved" ? "Sauvegardé"
                  : autoSaveStatus === "saving" ? "Sauvegarde…"
                  : autoSaveStatus === "error"  ? "Erreur"
                  : "Modif en cours";

  const text     = T?.text     || "#f0f0f0";
  const textMuted = T?.textMuted || "#5b6a8a";
  const surface  = T?.surface  || "#262a32";
  const border   = T?.border   || "rgba(255,255,255,0.07)";
  const card     = T?.card     || "rgba(255,255,255,0.04)";

  const toolBtn = (active = false) => ({
    width: 30, height: 30, borderRadius: RADIUS.sm,
    background: active ? accent + "22" : "transparent",
    border: `1px solid ${border}`, color: text,
    cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center",
    fontFamily: "inherit", padding: 0,
  });

  return (
    <div style={{ background: card, border: `1px solid ${border}`, borderRadius: RADIUS.xl, overflow: "hidden" }}>
      {/* Toolbar */}
      <div style={{
        display: "flex", alignItems: "center", gap: 6,
        padding: "8px 12px", borderBottom: `1px solid ${border}`,
        background: surface,
      }}>
        <button onClick={() => exec("bold")}       title="Gras (Ctrl+B)"       style={toolBtn()}><Icon as={Bold} size={13}/></button>
        <button onClick={() => exec("italic")}     title="Italique (Ctrl+I)"   style={toolBtn()}><Icon as={Italic} size={13}/></button>
        <button onClick={() => exec("underline")}  title="Souligné (Ctrl+U)"   style={toolBtn()}><Icon as={Underline} size={13}/></button>
        {/* Séparateur */}
        <div style={{ width: 1, height: 18, background: border, margin: "0 2px" }}/>
        {/* Couleur de texte */}
        <div style={{ position: "relative" }}>
          <button
            onMouseDown={memoSelection}
            onClick={() => setColorMenuOpen(o => !o)}
            title="Couleur de texte"
            style={{ ...toolBtn(colorMenuOpen) }}
          >
            <Icon as={Palette} size={13}/>
          </button>
          {colorMenuOpen && (
            <>
              <div onClick={() => setColorMenuOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 99 }}/>
              <div style={{
                position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 100,
                background: surface, border: `1px solid ${border}`, borderRadius: RADIUS.md,
                padding: 6, boxShadow: "0 12px 32px rgba(0,0,0,0.4)",
                display: "flex", gap: 6,
              }}>
                {NOTE_COLORS.map(c => (
                  <button
                    key={c.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyColor(c.value)}
                    title={c.label}
                    style={{
                      width: 22, height: 22, borderRadius: "50%",
                      background: c.value || `linear-gradient(135deg, ${text} 50%, ${textMuted} 50%)`,
                      border: c.value ? `2px solid ${border}` : `2px dashed ${textMuted}`,
                      cursor: "pointer", padding: 0,
                    }}
                  />
                ))}
              </div>
            </>
          )}
        </div>
        {/* Listes */}
        <button onClick={() => exec("insertUnorderedList")} title="Liste à puces"     style={toolBtn()}><Icon as={List} size={13}/></button>
        <button onClick={() => exec("insertOrderedList")}   title="Liste numérotée" style={toolBtn()}><Icon as={ListOrdered} size={13}/></button>
        <div style={{ flex: 1 }}/>
        <span style={{
          display: "inline-flex", alignItems: "center", gap: 5,
          fontSize: 9, fontWeight: 700, letterSpacing: .6, textTransform: "uppercase",
          color: statusColor, background: statusColor + "18", border: `1px solid ${statusColor}40`,
          borderRadius: 99, padding: "2px 8px",
        }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor }}/>
          {statusLbl}
        </span>
      </div>
      {/* Éditeur */}
      <div
        ref={editorRef}
        contentEditable={!loading}
        suppressContentEditableWarning
        onInput={onInput}
        onFocus={() => { isFocusedRef.current = true; }}
        onBlur={() => { isFocusedRef.current = false; }}
        data-placeholder="Écrire des notes sur ce chantier…"
        style={{
          minHeight: 110, padding: "12px 16px",
          color: text, fontSize: FONT.sm.size + 1, lineHeight: 1.6,
          outline: "none", fontFamily: "inherit",
        }}
      />
      <style>{`
        [contenteditable=true]:empty:before {
          content: attr(data-placeholder);
          color: ${textMuted};
          opacity: .55;
          pointer-events: none;
        }
        [contenteditable=true] b, [contenteditable=true] strong { font-weight: 800; }
        [contenteditable=true] i, [contenteditable=true] em     { font-style: italic; }
        [contenteditable=true] u                                { text-decoration: underline; }
        [contenteditable=true] ul                               { list-style: disc;    padding-left: 22px; margin: 4px 0; }
        [contenteditable=true] ol                               { list-style: decimal; padding-left: 22px; margin: 4px 0; }
        [contenteditable=true] li                               { margin: 2px 0; }
      `}</style>
    </div>
  );
}

// ─── PAGE PRINCIPALE ──────────────────────────────────────────────────────────
export default function PageChantiers({ chantiers = [], setChantiers, saveConfig, tauxHoraires = {}, tauxMOPrev = 0, tauxFG = null, T, profil = null, branch = "renovation", initialSelectedId = null, ongletDemande = null, onSelectionConsumed, onOuvrirOperation = null, onOuvrirPhasage = null, peutVoirTodos = false, chantierHorsEspace = null }) {
  const acc = getBranchAccent(branch);
  const [phasages, setPhasages]         = useState([]);
  // P9 : pointages globaux (tous chantiers) pour dériver heures réelles + coût MO
  // dans calcFinances, suivi par ouvrage et totaux par tâche.
  const [pointages, setPointages]       = useState([]);
  const [loading, setLoading]           = useState(true);
  const [selected, setSelected]         = useState(initialSelectedId);
  const [statutFilter, setStatutFilter] = useState("tous");
  // Onglet du menu horizontal de la fiche (tâche 7 du projet refonte) : le
  // Tableau de bord par défaut, ou l'onglet demandé par la page qui ouvre la
  // fiche (ex. « Gérer sur la fiche » de la facturation de l'opération).
  const [ongletFiche, setOngletFiche]   = useState(() => ongletFicheValide(ongletDemande));
  // Onglet à appliquer au prochain changement de chantier (navigation).
  const ongletAOuvrir = useRef(null);
  const chantierPrecedent = useRef(selected);
  const [statutMenuOpen, setStatutMenuOpen] = useState(false);
  // Tâche 11 : position du menu de statut (fixe, calculée au clic : le
  // bandeau du haut coupe ce qui dépasse de son cadre).
  const [statutMenuPos, setStatutMenuPos] = useState(null);

  // Statut effectif d'un chantier : chantier.statut (source de vérité) ; fallback
  // sur phasage.statut pour compat avec l'existant ; défaut "en_cours" si phasage
  // présent, "planifie" sinon.
  const getStatut = statutChantier; // factureAEmettre.mjs (partagé avec le job serveur)

  // Met à jour le statut d'un chantier (une seule ligne écrite en base).
  // Appelée UNIQUEMENT par changerStatutChantier (règle de la fiche sécurité,
  // tâche 7) ; renvoie { ok, erreur } pour enchaîner le verrouillage.
  const updateChantierStatut = async (chantierId, nouveauStatut) => {
    if (!setChantiers || !saveConfig) return { ok: false, erreur: "Modification non autorisée sur cet écran" };
    const u = chantiers.map(c => c.id === chantierId ? { ...c, statut: nouveauStatut } : c);
    setChantiers(u);
    const r = await saveConfig("chantiers", u);
    const erreurs = Array.isArray(r?.erreurs) ? r.erreurs : [];
    return erreurs.length ? { ok: false, erreur: erreurs.join(" ; ") } : { ok: true, erreur: null };
  };
  // Bloc « Exécution » (projet Chantiers sous-traités, tâche 2) : même circuit
  // que le statut — une ligne de chantier, écrite par saveConfig("chantiers")
  // (chantiersTables.mjs n'envoie que les colonnes qui changent).
  const enregistrerExecutionChantier = async (chantierId, champs) => {
    if (!setChantiers || !saveConfig) return { ok: false, erreur: "Modification non autorisée sur cet écran" };
    const u = chantiers.map(c => c.id === chantierId ? { ...c, ...champs } : c);
    setChantiers(u);
    const r = await saveConfig("chantiers", u);
    const erreurs = Array.isArray(r?.erreurs) ? r.erreurs : [];
    return erreurs.length ? { ok: false, erreur: erreurs.join(" ; ") } : { ok: true, erreur: null };
  };
  // Si un nouvel ID est demandé en prop (ex : navigation depuis le dashboard),
  // on l'applique et on signale au parent qu'il peut le reset.
  // L'onglet demandé (ongletDemande) accompagne l'identifiant : la fiche
  // s'ouvre directement dessus, même si elle était déjà ouverte sur ce chantier.
  useEffect(() => {
    if (!initialSelectedId) return;
    const onglet = ongletFicheValide(ongletDemande);
    if (initialSelectedId !== selected) {
      ongletAOuvrir.current = onglet;
      setSelected(initialSelectedId);
    } else {
      setOngletFiche(onglet);
    }
    onSelectionConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSelectedId, ongletDemande]);
  // Changement de chantier : retour au Tableau de bord, sauf onglet demandé.
  useEffect(() => {
    if (chantierPrecedent.current === selected) return;
    chantierPrecedent.current = selected;
    setOngletFiche(ongletAOuvrir.current || ONGLET_FICHE_DEFAUT);
    ongletAOuvrir.current = null;
  }, [selected]);
  const [photoMap, setPhotoMap]         = useState({});
  const [uploading, setUploading]       = useState(false);
  const [compteRendus, setCompteRendus] = useState([]);
  const [loadingCR, setLoadingCR]       = useState(false);
  const [showLierModal, setShowLierModal] = useState(false);
  const [showLierPhasage, setShowLierPhasage] = useState(false);
  const [tousCRs, setTousCRs]           = useState([]);
  // Adresses des chantiers (stockées en planning_config sous "chantier_adresses")
  // → mapping { chantier_id: { adresse, lat, lon } }
  const [chantierAdresses, setChantierAdresses] = useState({});
  const [adresseDraft, setAdresseDraft]     = useState("");
  const [adresseSaving, setAdresseSaving]   = useState(false);
  const [adresseError, setAdresseError]     = useState("");
  const [rapportsEquipe, setRapportsEquipe] = useState([]);
  // Lignes de commande du chantier sélectionné → coût matériaux RÉEL (V2).
  // Source de vérité depuis la refonte commandes (cf. PhasageV2), remplace
  // l'estimation ouvrages[].cout_materiaux pour le "réel".
  const [commandeLignes, setCommandeLignes] = useState([]);
  const [achatsParCh, setAchatsParCh] = useState({}); // { chantier_id: [lots « achats terminés »] }
  // Trois marges (étape 2) : lots, seuils et dérives historiques communs.
  const reglagesMarges = useReglagesMarges();
  const [lotsCfg, setLotsCfg] = useState([]);
  useEffect(() => { loadLots().then(l => setLotsCfg(l || [])); }, []);
  const contexteMarges = { lots: lotsCfg, seuilsMarges: reglagesMarges.seuilsMarges, derivesHistoriques: reglagesMarges.derivesHistoriques };
  // Onglet Financier (tâche 8) : dépliant « Voir le détail des chiffres »,
  // fermé par défaut et mémorisé sur l'appareil (clé propre à la fiche), et
  // emplacement du bloc « Référence figée » en bas de l'onglet.
  const [kpiDetailOuvert, setKpiDetailOuvert] = useState(() => {
    try { return lireDetailOuvert(localStorage.getItem(CLE_DETAIL_FICHE)); } catch { return false; }
  });
  const basculerKpiDetail = () => setKpiDetailOuvert((v) => {
    const n = !v;
    try { localStorage.setItem(CLE_DETAIL_FICHE, n ? "1" : "0"); } catch { /* ignore */ }
    return n;
  });
  const [cibleReferenceFin, setCibleReferenceFin] = useState(null);
  const [loadingTous, setLoadingTous]   = useState(false);
  const fileInputRef                    = useRef(null);

  const bg      = T?.bg      || "#1e2128";
  const surface = T?.surface || "#262a32";
  const card    = T?.card    || "rgba(255,255,255,0.04)";
  const border  = T?.border  || "rgba(255,255,255,0.07)";
  const text    = T?.text    || "#f0f0f0";
  const textSub = T?.textSub || "#9aa5c0";
  const textMuted = T?.textMuted || "#5b6a8a";

  // ── Chargement phasages ──
  // select("*") plutôt que la liste explicite : évite les erreurs si une
  // colonne (statut, plan_travaux, photo_batiment…) n'existe pas dans le
  // schéma de cette instance.
  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const { data, error } = await supabase.from("phasages").select("*");
      // Charge les pointages en parallèle. Si la table n'existe pas, on garde []
      // — calcFinances retombera sur le repli legacy automatiquement.
      // Par tranches : au-delà de 1 000 pointages, une lecture d'un coup est
      // tronquée sans erreur (et les coûts de la page avec).
      const { data: pts, error: ptsErr } = await lireToutParTranches((a, b) => supabase.from("pointages").select("*").order("id").range(a, b));
      if (ptsErr?.code === "42P01") setPointages([]);
      else setPointages(pts || []);
      if (error) {
        console.warn("Chargement phasages :", error.message);
        setPhasages([]);
      } else if (data) {
        setPhasages(data);
        // photoMap est indexé par chantier.id. Comme un phasage peut être lié par
        // nom (et pas par chantier_id exact), on passe par trouverPhasage pour
        // chaque chantier afin de retrouver la photo correspondante.
        const pm = {};
        chantiers.forEach(c => {
          const ph = trouverPhasage(data, c);
          if (ph?.photo_batiment) pm[c.id] = ph.photo_batiment;
        });
        setPhotoMap(pm);
      }
      setLoading(false);
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chantiers]);

  // ── Chargement adresses des chantiers (planning_config) ──
  useEffect(() => {
    supabase.from("planning_config").select("value").eq("key", "chantier_adresses").maybeSingle()
      .then(({ data }) => setChantierAdresses(data?.value || {}));
  }, []);

  // Resync draft quand on change de chantier
  useEffect(() => {
    if (selected) {
      const existing = chantierAdresses[selected];
      setAdresseDraft(existing?.adresse || "");
      setAdresseError("");
    }
  }, [selected, chantierAdresses]);

  // ── Chargement des lignes de commande (tous chantiers) ──
  // Coût matériaux RÉEL (V2) = somme des lignes de commande liées au chantier,
  // cohérent avec PhasageV2. Chargées globalement (comme les pointages) puis
  // filtrées par chantier, pour que les cartes de la liste ET la fiche détail
  // soient justes. Si la table n'existe pas encore, on garde [].
  useEffect(() => {
    let cancelled = false;
    // Par tranches (plus de 1 000 lignes en base) ; lot et nature servent au
    // reste à commander par enveloppe de lot (chantierFinance).
    lireToutParTranches((a, b) => supabase.from("commande_lignes")
      .select("id, quantite, prix_unitaire, prix_total, lot_id, nature, ouvrage_id, chantier_id, commande:commandes(doc_type)").order("id").range(a, b))
      .then(({ data, error }) => {
        if (cancelled) return;
        // Bons de commande / accusés de réception : jamais dans le coût
        // chantier (cartes, fiche, détail matériaux), comme chantierFinance.
        setCommandeLignes(error ? [] : lignesDeCout(data || []));
      });
    // Lots « achats terminés » (reste à commander à 0) ; lecture échouée → aucun.
    chargerAchatsTermines().then(({ data }) => { if (!cancelled) setAchatsParCh(achatsTerminesParChantier(data)); });
    return () => { cancelled = true; };
  }, []);

  // Géocode + sauvegarde l'adresse via Nominatim (OSM, gratuit, sans clé)
  const handleSaveAdresse = async () => {
    if (!adresseDraft.trim()) return;
    setAdresseSaving(true);
    setAdresseError("");
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(adresseDraft.trim())}&format=json&limit=1&addressdetails=0`;
      const r = await fetch(url, { headers: { "Accept-Language": "fr" } });
      const data = await r.json();
      if (!data || data.length === 0) {
        setAdresseError("Adresse non trouvée — vérifiez l'orthographe ou ajoutez la ville/CP.");
      } else {
        const newAdresse = {
          adresse: adresseDraft.trim(),
          lat: parseFloat(data[0].lat),
          lon: parseFloat(data[0].lon),
        };
        const updated = { ...chantierAdresses, [selected]: newAdresse };
        await supabase.from("planning_config").upsert(
          { key: "chantier_adresses", value: updated, updated_at: new Date().toISOString() },
          { onConflict: "key" }
        );
        setChantierAdresses(updated);
      }
    } catch (e) {
      console.error("Géocodage:", e);
      setAdresseError("Erreur lors du géocodage — réessayez.");
    }
    setAdresseSaving(false);
  };

  const handleRemoveAdresse = async () => {
    if (!selected) return;
    const updated = { ...chantierAdresses };
    delete updated[selected];
    await supabase.from("planning_config").upsert(
      { key: "chantier_adresses", value: updated, updated_at: new Date().toISOString() },
      { onConflict: "key" }
    );
    setChantierAdresses(updated);
    setAdresseDraft("");
  };

  // ── Chargement comptes rendus ──
  useEffect(() => {
    if (!selected || loading) { setCompteRendus([]); return; }
    const loadCR = async () => {
      setLoadingCR(true);
      const chantier = chantiers.find(c => c.id === selected);
      const phasage  = trouverPhasage(phasages, chantier);
      const { data: dataById } = await supabase
        .from("cr_comptes_rendus")
        .select("*")
        .eq("chantier_id", selected)
        .order("date_visite", { ascending: false })
        .limit(5);
      if (dataById && dataById.length > 0) {
        setCompteRendus(dataById);
      } else {
        const { data, error } = await supabase
          .from("cr_comptes_rendus")
          .select("*")
          .order("date_visite", { ascending: false })
          .limit(150);
        if (!error && data) {
          const nomsCibles = [chantier?.nom, phasage?.chantier_nom, chantier?.id].filter(Boolean);
          const filtered = data.filter(cr =>
            nomsCibles.some(nom => chantierMatchCR(nom, cr.adresse))
          );
          setCompteRendus(filtered.slice(0, 5));
        }
      }
      setLoadingCR(false);
    };
    loadCR();
  }, [selected, loading, chantiers, phasages]);

  // ── Chargement rapports équipe (table "rapports") pour « Activité équipe
  // récente » (onglet Suivi terrain). Tâche 8 : TOUS les comptes rendus du
  // chantier (lecture par tranches, plus de limite à 120 qui en perdait), triés
  // sur la date convertie — date_rapport est un texte « JJ/MM/AAAA », un tri SQL
  // dessus est alphabétique (« 30/09 » passait avant « 03/12 »).
  useEffect(() => {
    if (!selected) { setRapportsEquipe([]); return; }
    let actif = true;
    const load = async () => {
      const lire = (colonnes) => lireToutParTranches((a, b) => supabase
        .from("rapports").select(colonnes).eq("chantier_id", selected).order("id").range(a, b));
      let res = await lire("id, ouvrier, chantier_id, chantier_nom, date_rapport, taches, photos_chantier");
      if (res.error) res = await lire("id, ouvrier, chantier_id, chantier_nom, date_rapport, taches");
      if (actif) setRapportsEquipe(trierRapportsRecentsDabord(res.data || []));
    };
    load();
    return () => { actif = false; };
  }, [selected]);

  // Galerie de l'onglet Photo : le chantier ouvert, seul (référence stable).
  const chantiersPhoto = useMemo(() => {
    const c = chantiers.find(x => x.id === selected);
    return c ? [c] : [];
  }, [chantiers, selected]);

  const ouvrirLierModal = async () => {
    setShowLierModal(true);
    setLoadingTous(true);
    const { data } = await supabase
      .from("cr_comptes_rendus")
      .select("*")
      .order("date_visite", { ascending: false });
    setTousCRs((data || []).filter(cr => cr.chantier_id !== selected));
    setLoadingTous(false);
  };

  // Lie un phasage existant à ce chantier en mettant à jour son chantier_id.
  // Permet de réparer manuellement les liens cassés (chantiers renommés, etc.)
  const lierPhasage = async (phasageId) => {
    const ch = chantiers.find(c => c.id === selected);
    if (!ch) return;
    const { error } = await supabase.from("phasages")
      .update({ chantier_id: selected, chantier_nom: ch.nom })
      .eq("id", phasageId);
    if (error) { console.error("Lier phasage:", error); return; }
    setPhasages(prev => prev.map(p => p.id === phasageId
      ? { ...p, chantier_id: selected, chantier_nom: ch.nom }
      : p));
    setShowLierPhasage(false);
  };

  const lierCR = async (crId) => {
    await supabase.from("cr_comptes_rendus").update({ chantier_id: selected }).eq("id", crId);
    setTousCRs(prev => prev.filter(cr => cr.id !== crId));
    const { data } = await supabase
      .from("cr_comptes_rendus")
      .select("*")
      .eq("chantier_id", selected)
      .order("date_visite", { ascending: false })
      .limit(5);
    if (data) setCompteRendus(data);
  };

  const handlePhotoUpload = async (e, chantierId) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const ext  = file.name.split(".").pop();
      // Cache-buster pour forcer le rafraîchissement de l'image après upsert
      const path = `chantiers/${chantierId}/batiment.${ext}`;
      const { error: upErr } = await supabase.storage.from("photos").upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: urlData } = supabase.storage.from("photos").getPublicUrl(path);
      const url = urlData?.publicUrl;
      // Recherche du phasage : par chantier_id exact, sinon par fuzzy match
      // (un phasage peut être lié par nom plutôt qu'id).
      const chantier = chantiers.find(c => c.id === chantierId);
      const phasage  = trouverPhasage(phasages, chantier);
      if (phasage) {
        const { error: updErr } = await supabase.from("phasages")
          .update({ photo_batiment: url }).eq("id", phasage.id);
        if (updErr) throw updErr;
        setPhasages(prev => prev.map(p => p.id === phasage.id ? { ...p, photo_batiment: url } : p));
      } else {
        // Pas de phasage → on en crée un minimal pour persister la photo.
        const { data: newPh, error: insErr } = await supabase.from("phasages")
          .insert({ chantier_id: chantierId, chantier_nom: chantier?.nom, ouvrages: [], photo_batiment: url })
          .select().single();
        if (insErr) throw insErr;
        if (newPh) setPhasages(prev => [...prev, newPh]);
      }
      setPhotoMap(prev => ({ ...prev, [chantierId]: url }));
    } catch (err) {
      console.error("Erreur upload photo:", err);
      const msg = err?.message || err?.error || String(err);
      alert(`Erreur upload photo : ${msg}\n\nVérifiez que le bucket 'photos' existe et que les politiques RLS autorisent l'upload sur le chemin 'chantiers/*'.`);
    }
    setUploading(false);
  };

  const selectedChantier = chantiers.find(c => c.id === selected);
  const selectedPhasage  = trouverPhasage(phasages, selectedChantier);
  const avancement       = selectedPhasage ? calcAvancement(selectedPhasage) : 0;
  // P9 : pointages du chantier sélectionné → index pour heuresEff/coutMOEff + extras (libre/indirect)
  const pointagesChantierSelected = selectedPhasage
    ? pointages.filter(p => p.chantier_id === selectedPhasage.chantier_id)
    : [];
  const ptsIndexSelected = indexPointagesParTache(pointagesChantierSelected);
  // Étape 4 : heures hors devis par motif et gestes commerciaux du chantier.
  const texteHorsDevisSelected = selectedPhasage ? texteHorsDevisV2(syntheseHorsDevisChantierV2({
    ouvrages: selectedPhasage.ouvrages || [], pointages: pointagesChantierSelected,
    tauxFG: d => tauxFGALaDateHD(tauxFG, d), aujourdHui: new Date().toISOString().slice(0, 10),
  })) : null;
  const extraSelected = sumLibreEtIndirect(pointagesChantierSelected);
  // Lignes de commande du chantier sélectionné → coût matériaux réel (V2).
  const commandeLignesSelected = selectedPhasage
    ? commandeLignes.filter(l => l.chantier_id === selectedPhasage.chantier_id)
    : [];
  // Contrôles de groupe + réserves du chantier (Point 2 b) : ils alimentent
  // le sommet QUALITÉ du QCD (calculQualite), les témoins « contrôlé » de la
  // frise (controleGroupe) et la règle de clôture de la phase Travaux.
  // Tables absentes (SQL pas lancé) → listes vides : Qualité grise, témoins
  // pointillés, comme avant.
  const cvChantierId = selectedPhasage?.chantier_id || null;
  const [controlesGroupesSel, setControlesGroupesSel] = useState([]);
  const [reservesGroupesSel, setReservesGroupesSel] = useState([]);
  // Facturation client : registre des factures du chantier (table
  // chantier_factures_client) + échéancier par défaut et rôles notifiés
  // (réglage Admin → Facturation, clé planning_config "echeancier_facturation").
  // Table absente (SQL pas lancé) → liste vide : le bloc affiche l'échéancier
  // prévu, sans facture, comme avant la mise en service.
  const [facturesClient, setFacturesClient] = useState([]);
  // Tâche 8 : lecture des factures en échec → on le DIT (« Facturation
  // illisible », comme la page Opération), au lieu d'afficher « aucune facture ».
  const [erreurFactures, setErreurFactures] = useState(null);
  const [echeancierDefaut, setEcheancierDefaut] = useState(ECHEANCIER_DEFAUT);
  const [rolesSituations, setRolesSituations] = useState(["admin", "conducteur"]);
  const [rechargeFactures, setRechargeFactures] = useState(0);
  // Tâche 11 : chantier dont les factures manuelles sont lues (case « Facturé »
  // du bandeau : « … » tant que la lecture n'est pas revenue, jamais 0).
  const [facturesLuesPour, setFacturesLuesPour] = useState(null);
  useEffect(() => {
    if (!cvChantierId) { setControlesGroupesSel([]); setReservesGroupesSel([]); setFacturesClient([]); setErreurFactures(null); setFacturesLuesPour(null); return; }
    let actif = true;
    (async () => {
      const [rc, rr, rf, rs] = await Promise.all([
        supabase.from("controles_groupe")
          .select(COLONNES_CONTROLES_QCD)
          .eq("chantier_id", cvChantierId),
        supabase.from("reserves")
          .select(COLONNES_RESERVES_QCD)
          .eq("chantier_id", cvChantierId),
        // source='manuel' : l'échéancier et etatFacturation() raisonnent en HT,
        // et une facture ProGBat a un montant_ht volontairement NULL (elle est
        // en TTC). Depuis la synchronisation, la table porte les deux régimes —
        // sans ce filtre, les factures ProGBat entreraient dans les totaux du
        // bloc manuel en comptant pour 0. Elles ont leur propre bloc, en
        // lecture seule (FacturesProgbat dans FacturationChantier.jsx).
        supabase.from("chantier_factures_client")
          .select("*").eq("chantier_id", cvChantierId).eq("source", "manuel")
          .order("date_facture", { ascending: true }),
        supabase.from("planning_config")
          .select("value").eq("key", "echeancier_facturation").maybeSingle(),
      ]);
      if (!actif) return;
      setControlesGroupesSel(rc.error ? [] : (rc.data || []));
      setReservesGroupesSel(rr.error ? [] : (rr.data || []));
      setFacturesClient(rf.error ? [] : (rf.data || []));
      setErreurFactures(rf.error ? (rf.error.message || String(rf.error)) : null);
      setFacturesLuesPour(cvChantierId);
      if (!rs.error && rs.data?.value) {
        if (Array.isArray(rs.data.value.lignes) && rs.data.value.lignes.length > 0) {
          setEcheancierDefaut(normaliserEcheancier(rs.data.value.lignes));
        }
        if (Array.isArray(rs.data.value.roles)) setRolesSituations(rs.data.value.roles);
      }
    })();
    return () => { actif = false; };
  }, [cvChantierId, rechargeFactures]);
  // Rechargement après une écriture du bloc Facturation (insert, encaissement,
  // suppression) : une seule source, la base — on ne recopie pas l'état local.
  const rechargerFactures = async () => setRechargeFactures(n => n + 1);
  const finances         = selectedPhasage ? calcFinances(selectedPhasage, tauxHoraires, ptsIndexSelected, extraSelected, pointagesChantierSelected, commandeLignesSelected, tauxMOPrev, tauxFG, achatsParCh[selectedPhasage.chantier_id] || [], contexteMarges, selectedChantier) : null;
  const adresseGeo       = selected ? chantierAdresses[selected] : null;

  // ─── DOSSIER DE PRÉPARATION (PDF papier pour l'équipe) ──────────────────────
  // Source UNIQUE : la RPC ouvrier_preparation_chantier, celle de l'espace
  // ouvrier. La hiérarchie n'est donc PAS reconstruite ici depuis le phasage —
  // le papier et le téléphone montrent la même chose, par construction.
  // Rien de financier n'entre dans ce document (cf. preparationChantierDoc.js).
  const [prepPdfBusy, setPrepPdfBusy] = useState(false);
  const exporterPreparationPDF = async () => {
    if (!selectedChantier || prepPdfBusy) return;
    // La fenêtre s'ouvre SYNCHRONEMENT dans le geste du clic : ouverte après
    // un await, Safari (et Chrome en mode strict) la bloquerait.
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
    const ecranSimple = (titre, texte, couleur) =>
      `<!doctype html><html lang='fr'><head><meta charset='UTF-8'><title>${escHtml(titre)}</title></head>`
      + `<body style="font-family:Arial,Helvetica,sans-serif;padding:48px;color:#1a1f2e;">`
      + `<div style="font-size:18px;font-weight:700;color:${couleur};">${escHtml(titre)}</div>`
      + `<div style="font-size:14px;color:#5b6a8a;margin-top:8px;line-height:1.6;">${escHtml(texte)}</div>`
      + `</body></html>`;
    w.document.write(ecranSimple("Préparation du dossier…", "Chargement de la préparation du chantier.", "#1a1f2e"));
    w.document.close();
    setPrepPdfBusy(true);
    try {
      // Les opérations ne sont pas chargées par la page : lecture à la demande,
      // et son échec ne prive pas du document (le nom d'opération est optionnel).
      const [prep, ops] = await Promise.all([
        supabase.rpc("ouvrier_preparation_chantier", { p_chantier_id: selectedChantier.id }),
        loadOperations().catch(() => []),
      ]);
      // data null = garde d'appelant de la RPC (profil applicatif absent ou
      // inactif). On ne génère JAMAIS un document vide en silence.
      if (prep.error || !prep.data) {
        const detail = prep.error?.message || "La préparation n'a pas pu être lue (droits ou profil inactif).";
        console.error("ouvrier_preparation_chantier:", prep.error || "réponse vide");
        w.document.open();
        w.document.write(ecranSimple("Préparation indisponible", detail, "#c0392b"));
        w.document.close();
        alert("Impossible de générer le dossier de préparation : " + detail);
        return;
      }
      const op = (ops || []).find(o => o.id === selectedChantier.operation_id);
      const html = buildPreparationDocHTML({
        payload: prep.data,
        chantierNom: selectedChantier.nom || "",
        operationNom: op?.nom || "",
        adresse: chantierAdresses[selectedChantier.id]?.adresse || "",
        logoUrl: `${window.location.origin}${LOGO_RENO_H}`,
        dateGen: new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })
          + " à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      });
      w.document.open();
      w.document.write(html);
      w.document.close();
      w.document.title = `Preparation-${(selectedChantier.nom || "chantier").replace(/[^a-zA-Z0-9-_]/g, "_")}`;
      // Attendre le logo + les polices Google (Barlow) : imprimer avant leur
      // arrivée donnerait un héros sans logo et une mise en page décalée.
      await new Promise(res => {
        const debut = Date.now();
        const tick = () => {
          const imgs = Array.from(w.document.images || []);
          if ((w.document.readyState === "complete" && imgs.every(i => i.complete)) || Date.now() - debut > 8000) res();
          else setTimeout(tick, 150);
        };
        tick();
      });
      try { await (w.document.fonts?.ready || Promise.resolve()); } catch { /* polices indisponibles : on imprime avec le repli Arial */ }
      setTimeout(() => { w.focus(); w.print(); }, 200);
    } catch (e) {
      console.error("Export dossier de préparation:", e);
      try {
        w.document.open();
        w.document.write(ecranSimple("Erreur de génération", e?.message || String(e), "#c0392b"));
        w.document.close();
      } catch { /* fenêtre déjà fermée par l'utilisateur */ }
      alert("Erreur lors de la génération du dossier de préparation : " + (e?.message || e));
    } finally {
      setPrepPdfBusy(false);
    }
  };

  // Heures vendues vs réelles par OUVRAGE (suivi des dérives).
  // Source : ouvrage.heures_devis pour les vendues, somme des heures réelles
  // (dérivées du registre, repli legacy) des tâches rattachées à l'ouvrage.
  // V2 : les tâches vivent dans ouvrages[].taches (source de vérité, comme
  // calcFinances/calcAvancement et PhasageV2). V1 (legacy) : on retombe sur
  // plan_travaux[phase], en groupant par ouvrage_id + "Sans ouvrage" en fin.
  const heuresParOuvrage = (() => {
    if (!selectedPhasage) return [];
    const ouvrages = selectedPhasage.ouvrages || [];
    const hasV2 = ouvrages.length > 0;

    if (hasV2) {
      // Tâches rattachées directement à chaque ouvrage (structure V2) — heures
      // réelles du module (registre, repli legacy y c. format tableau v1).
      // Heures comparées aux heures vendues : sans les tâches hors devis,
      // affichées à part (« + X h hors devis ») — règle de chantierFinance.
      return ouvrages.map(o => {
        const reelles = cfHeuresComparablesOuvrage(o, ptsIndexSelected);
        const horsDevis = cfHeuresHorsDevisOuvrage(o, ptsIndexSelected);
        const vendues = parseFloat(o.heures_devis) || 0;
        return { id: o.id, label: libelleOuvrage(o) || "(sans nom)", couleur: acc.accent, vendues, reelles, horsDevis };
      }).filter(o => o.vendues > 0 || o.reelles > 0 || o.horsDevis > 0);
    }

    // ── Repli V1 : tâches organisées par phase dans plan_travaux ──
    const tachesParOuvrage = new Map();
    const orphan = { reelles: 0, vendues: 0 };
    PHASES.forEach(ph => {
      (selectedPhasage.plan_travaux?.[ph.id] || []).forEach(t => {
        const hR = heuresEff(t, ptsIndexSelected); // P9 : dérivé du registre, repli legacy
        const hV = parseFloat(t.heures_vendues) || 0;
        if (t.ouvrage_id) {
          if (!tachesParOuvrage.has(t.ouvrage_id)) tachesParOuvrage.set(t.ouvrage_id, { reelles: 0, phasesCount: {} });
          const entry = tachesParOuvrage.get(t.ouvrage_id);
          entry.reelles += hR;
          entry.phasesCount[ph.id] = (entry.phasesCount[ph.id] || 0) + 1;
        } else {
          orphan.reelles += hR;
          orphan.vendues += hV;
        }
      });
    });
    const result = ouvrages.map(o => {
      const entry = tachesParOuvrage.get(o.id) || { reelles: 0, phasesCount: {} };
      const vendues = parseFloat(o.heures_devis) || 0;
      // Couleur = celle de la phase dominante (la plus de tâches), fallback accent
      let domPhaseId = null, maxCount = 0;
      Object.entries(entry.phasesCount).forEach(([phId, count]) => {
        if (count > maxCount) { maxCount = count; domPhaseId = phId; }
      });
      const couleur = PHASES.find(p => p.id === domPhaseId)?.couleur || acc.accent;
      return { id: o.id, label: libelleOuvrage(o) || "(sans nom)", couleur, vendues, reelles: entry.reelles };
    }).filter(o => o.vendues > 0 || o.reelles > 0);
    if (orphan.vendues > 0 || orphan.reelles > 0) {
      result.push({ id: "_orphan", label: "Sans ouvrage rattaché", couleur: textMuted, ...orphan });
    }
    return result;
  })();
  const totalHeures = heuresParOuvrage.reduce((s, o) => ({
    vendues: s.vendues + o.vendues,
    reelles: s.reelles + o.reelles,
    horsDevis: s.horsDevis + (o.horsDevis || 0),
  }), { vendues: 0, reelles: 0, horsDevis: 0 });

  // ── Budget prévisionnel & suivi des coûts : calcul DÉPLACÉ TEL QUEL depuis
  // le rendu de l'onglet Financier (tâche 8), pour que la carte « Marge prévue
  // → marge probable » affiche exactement la même « Marge prévisionnelle » que
  // les totaux du bloc Budget. Aucune formule modifiée.
  const budgetChantier = selectedPhasage ? budgetPrevisionnelChantier(selectedPhasage, {
    finances, commandeLignes: commandeLignesSelected, tauxMOPrev, couleurAccent: acc.accent, couleurMuted: textMuted,
  }) : null;

  // ── QCD (Point 2a) : les trois sommets, calculés par le module dédié à
  // partir des données déjà chargées (aucune requête supplémentaire).
  // V2 : agrégats bruts de computeChantierFinance (mêmes chiffres que la
  // section Finances). V1 legacy : totaux d'heures de la fiche + coût MO
  // historique ; le prévisionnel matériaux n'existe pas en V1 → ratio
  // matériaux non évaluable (gris), c'est voulu.
  // Contexte du sommet Qualité (Point 2 b) : contrôles + réserves du chantier.
  const qualiteCtx = {
    reserves: reservesGroupesSel,
    controles: controlesGroupesSel,
    todayISO: new Date().toISOString().slice(0, 10),
  };
  const qcd = !selectedPhasage ? null
    : finances?.fin ? qcdDepuisFinance(finances.fin.brut, qualiteCtx)
    : computeQCD({
        heuresReelles: totalHeures.reelles,
        heuresVendues: totalHeures.vendues,
        avancement: (avancement || 0) / 100,
        coutMOReel: finances?.coutMO,
        coutMOPrevu: totalHeures.vendues > 0 ? totalHeures.vendues * (parseFloat(tauxMOPrev) || TAUX_MO_PREV_DEFAUT) : null,
        coutMateriauxReel: finances?.coutMat,
        coutMateriauxPrevu: null,
        ...qualiteCtx,
      });
  // Overrides manuels des sommets (superposés à l'auto, jamais à sa place).
  const qcdOverrides = lireOverridesQCD(selectedPhasage?.plan_travaux?.meta);

  // ── Écriture des meta du phasage (overrides QCD) ──
  // Réplique STRICTEMENT le read-before-write de PhasageV2.saveMeta : on relit
  // plan_travaux depuis la DB AVANT d'écrire. Le state local `phasages` est
  // chargé une fois au montage, sans realtime : écrire à partir de lui
  // écraserait le travail V1/chrono fait entre-temps dans PhasageV2
  // (incident du 2026-06-03).
  // Socle commun : relit plan_travaux ET sa révision dans le MÊME select, puis
  // écrit par la RPC versionnée. Si le phasage bouge entre la relecture et
  // l'écriture (auto-save PhasageV2, acceptation d'un matériau suggéré), le
  // serveur refuse : on recalcule le patch sur la version fraîche au lieu de
  // l'écraser. Rien n'est jamais forcé — après 3 tentatives, on renonce.
  const ecrireMetaPhasage = async (construirePlan) => {
    if (!selectedPhasage?.id) return false;
    for (let essai = 0; essai < 3; essai++) {
      const { data: fresh, error: fetchErr } = await supabase.from("phasages")
        .select("revision, plan_travaux").eq("id", selectedPhasage.id).maybeSingle();
      if (fetchErr || !fresh) {
        console.error("ecrireMetaPhasage (relecture) :", fetchErr);
        alert(MESSAGE_ERREUR_ECRITURE); return false;
      }
      const newPlan = construirePlan(fresh.plan_travaux || {});
      const res = await sauvegarderPhasage({
        phasageId: selectedPhasage.id,
        revision: fresh.revision ?? 0,
        plan_travaux: newPlan,
      });
      if (res.ok) {
        setPhasages(prev => prev.map(p => p.id === selectedPhasage.id
          ? { ...p, plan_travaux: newPlan, revision: res.revision } : p));
        return true;
      }
      if (res.code !== "conflit") { alert(MESSAGE_ERREUR_ECRITURE); return false; }
      // Conflit : la boucle relit et rejoue le calcul sur la version récente.
    }
    alert("Ce phasage est en cours de modification par quelqu'un d'autre. Votre action n'a pas été enregistrée : réessayez dans un instant.");
    return false;
  };

  const saveMetaPhasage = (patch) => ecrireMetaPhasage((currentPlan) => ({
    ...currentPlan, meta: { ...(currentPlan.meta || {}), ...patch },
  }));

  // Force un sommet (commentaire obligatoire, auteur + date tracés) / retour auto.
  const forcerSommetQCD = async (axeId, statut, commentaire) => {
    const override = construireOverrideQCD({
      statut, commentaire,
      auteur: profil?.nom || profil?.email || "",
      date: new Date().toISOString(),
    });
    if (!override) return false;
    return saveMetaPhasage({ [QCD_OVERRIDE_KEYS[axeId]]: override });
  };
  const retourAutoSommetQCD = (axeId) => saveMetaPhasage({ [QCD_OVERRIDE_KEYS[axeId]]: null });

  // ── Cycle de vie (lot 3) : états de la table chantier_cycle_vie, ancien
  // cycle du phasage repris à la lecture, signaux automatiques ──
  const metaSelected = selectedPhasage?.plan_travaux?.meta || {};
  const chronoGroupesSelected = Array.isArray(metaSelected.chrono_groupes) ? metaSelected.chrono_groupes : [];
  const cvCleChantier = selectedChantier?.id || null;
  const [cvDonnees, setCvDonnees] = useState({ chantierId: null, charge: false });
  const [rechargeCV, setRechargeCV] = useState(0);
  // ── Fiche sécurité du chantier (tâche 7) : relue à l'ouverture, après
  // chaque action, et de nouveau au moment d'un changement de statut.
  const [ficheSec, setFicheSec] = useState({ chantierId: null, lecture: "chargement", ligne: null, erreur: null });
  const [rechargeFicheSec, setRechargeFicheSec] = useState(0);
  useEffect(() => {
    if (!selected) return undefined;
    let actif = true;
    setFicheSec({ chantierId: selected, lecture: "chargement", ligne: null, erreur: null });
    chargerFicheStatut(selected).then(r => { if (actif) setFicheSec({ chantierId: selected, ...r }); });
    return () => { actif = false; };
  }, [selected, rechargeFicheSec]);
  const ficheSecSel = ficheSec.chantierId === selected ? ficheSec : { lecture: "chargement", ligne: null, erreur: null };
  const operationIdSel = selectedChantier?.operation_id || null;
  const freresIdsSel = chantiers
    .filter(c => operationIdSel && c.operation_id === operationIdSel && c.id !== cvCleChantier && !c.archive_le)
    .map(c => c.id).join("|");
  useEffect(() => {
    if (!cvCleChantier) return;
    let actif = true;
    (async () => {
      const freres = freresIdsSel ? freresIdsSel.split("|") : [];
      const [cv, auto, rel, reg, fact, lien, ops, comptes, plCases] = await Promise.all([
        chargerCycleVie([cvCleChantier]),
        chargerEtapeSurChantiers("autorisation_recue", freres),
        chargerRelances([cvCleChantier]),
        chargerReglagesRelances(),
        // Toutes sources (ProGBat compris) : la facture d'acompte et son
        // règlement (étape « Acompte encaissé », relance acompte).
        supabase.from("chantier_factures_client")
          .select("id, chantier_id, ligne_id, numero, statut, source, date_facture, date_encaissement, montant_ttc, created_at, progbat_bill_id, progbat_bill_code, progbat_quote_id, progbat_type, progbat_situation_number, progbat_document_date")
          .eq("chantier_id", cvCleChantier),
        supabase.from("chantier_projets").select("projet_id").eq("chantier_id", cvCleChantier),
        loadOperations().catch(() => []),
        // Liste COMPLÈTE des comptes pour un administrateur seulement (la base
        // ne renvoie que son propre compte aux autres) : sert à vérifier le
        // responsable des relances (actif, adresse e-mail).
        profil?.role === "admin" ? chargerComptesRelances() : Promise.resolve({ utilisateurs: null, erreur: null }),
        // Relance phasage : cases du planning hebdomadaire DE CE CHANTIER
        // seulement (premier jour au planning si le phasage n'a aucune date).
        supabase.from("planning_cells").select(COLONNES_PLANNING_RELANCE_PHASAGE).eq("chantier_id", cvCleChantier),
      ]);
      const factures = fact.error ? [] : (fact.data || []);
      const ids = factures.map(f => f.id).filter(Boolean);
      const [regl, proj] = await Promise.all([
        ids.length
          ? supabase.from("chantier_factures_reglements").select("id, facture_id, montant, annule, date_reglement").in("facture_id", ids)
          : Promise.resolve({ data: [], error: null }),
        (lien.data || []).length
          ? supabase.from("profero_projets").select("id, progbat_devis_id, chantier_adresse, chantier_code_postal, chantier_ville, adresse_bien, progbat_devis_statut, progbat_devis_statut_lu_le, progbat_acompte_bill_id, progbat_acompte_code").in("id", lien.data.map(l => l.projet_id))
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (!actif) return;
      const projets = proj.error ? [] : (proj.data || []);
      setCvDonnees({
        chantierId: cvCleChantier, charge: true,
        lignes: cv.lignes, erreur: cv.erreur,
        autorisations: auto.lignes, relances: rel.lignes, erreurRelances: rel.erreur,
        reglages: reg.reglages, comptesRelances: comptes.utilisateurs,
        factures, reglements: regl.error ? [] : (regl.data || []),
        erreurFacturation: fact.error?.message || regl.error?.message || null,
        projet: projets.find(p => p.progbat_devis_id) || projets[0] || null,
        operations: ops || [],
        // null = planning non lu (« relance impossible : planning non lu »,
        // jamais « aucun jour au planning »).
        cellulesPlanning: plCases?.error ? null : (plCases?.data || []),
      });
    })();
    return () => { actif = false; };
  }, [cvCleChantier, freresIdsSel, rechargeCV, profil?.role]);
  const cvD = cvDonnees.chantierId === cvCleChantier ? cvDonnees : { charge: false };
  const { etats: cvEtats, nonReprises: cvNonReprises } = etatsCycleVie({ meta: metaSelected, lignes: cvD.lignes || [] });
  const cvPhaseDeclaree = phaseDeclareeCycleVie({ meta: metaSelected, lignes: cvD.lignes || [] });
  const operationSel = (cvD.operations || []).find(o => o.id === operationIdSel) || null;
  // ── Facturation client : échéancier retenu pour CE chantier (surcharge du
  // phasage, sinon réglage Admin, sinon défaut Profero), montant du marché et
  // état de chaque échéance. Alimente le bloc Facturation ET les étapes de
  // facturation de la frise (Travaux, et « Facture de solde » en Réception).
  const { echeancierChantier, montantRefFact, etatFact } = etatFacturationChantier({
    meta: metaSelected, echeancierDefaut, prixVendu: finances?.prixVendu || 0,
    factures: facturesClient, avancement, etatsEtapes: cvEtats,
  });
  // Tâche 11 : facturation (factures ProGBat, croisement, bandeau) lue UNE
  // fois par la fiche, transmise à l'onglet Facturation et au bandeau du haut.
  // Production générée : relevés journaliers lus une fois, transmis au
  // diagramme de l'onglet Financier et au bandeau. Hooks avant le `return`
  // anticipé de la vue liste.
  const lectureFact = useLectureFacturationChantier({
    chantierId: cvChantierId, etat: etatFact, montantRef: montantRefFact, actif: !!selectedPhasage,
  });
  const productionFiche = useRelevesProductionChantier(selected || null);
  // ── Avenants (projet avenants en branche, tâches 4 et 5). Hooks avant le
  // `return` anticipé de la vue liste. Liste complète (archivés compris) pour
  // qu'un chantier initial ou un avenant archivé reste visible et nommé.
  const tousAvecArchivesLus = useChantiersAvecArchives(chantiers);
  const tousChantiersAv = useMemo(() => {
    const ids = new Set(chantiers.map(c => c.id));
    return [...chantiers, ...tousAvecArchivesLus.filter(c => !ids.has(c.id))];
  }, [chantiers, tousAvecArchivesLus]);
  const membresAvenants = useMemo(
    () => (selectedChantier ? membresAvenantsCompris(selectedChantier, tousChantiersAv) : null),
    [selectedChantier, tousChantiersAv]);
  // Facturation des avenants : facturationLogement (facturationOperation.mjs),
  // la facturation « telle que la fiche de chaque logement l'affiche », lue
  // par le même circuit que la page Opération. Celle du chantier initial est
  // celle du bandeau de cette fiche (lectureFact).
  const chantiersAvenantsFact = useMemo(
    () => (membresAvenants || []).filter(m => m.numero != null).map(m => m.chantier),
    [membresAvenants]);
  const facturationAvenants = useFacturationOperation({
    chantiersOp: chantiersAvenantsFact, tousPhasages: phasages, phasagesCharges: !loading,
    actif: chantiersAvenantsFact.length > 0,
  });
  const ouvrirFicheChantier = (id) => { if (!id || id === selected) return; setSelected(id); setCompteRendus([]); };
  // Tâche 4 : « Avenant n de … » (fiche d'un avenant) et liste « Avenants »
  // (fiche d'un chantier initial). Ouvrables : chantiers de cette page.
  const mentionAvenantFiche = selectedChantier ? lienAvenantVersInitial(selectedChantier, tousChantiersAv, chantiers) : null;
  const avenantsFiche = selectedChantier ? listeAvenantsFiche(selectedChantier, tousChantiersAv, chantiers) : [];
  // Tâche 5 : chiffres « avenants compris ». Pour CHAQUE chantier, les valeurs
  // que SA fiche affiche dans son bandeau : chantier initial = les valeurs
  // déjà calculées ci-dessus (finances, budgetChantier, avancement,
  // lectureFact) ; avenant = les mêmes fonctions (calcFinances,
  // budgetPrevisionnelChantier, calcAvancement) sur les mêmes données de la
  // page que sa fiche. avenantsChiffres.mjs ne fait qu'additionner.
  const chiffresAvenantsCompris = membresAvenants ? agregerAvenantsCompris(membresAvenants.map(m => {
    const estInitial = m.numero == null;
    const ph = estInitial ? selectedPhasage : trouverPhasage(phasages, m.chantier);
    let fin = null, budget = null, av = null;
    if (estInitial) { fin = finances; budget = budgetChantier; av = avancement; }
    else if (ph) {
      const ptsCh = pointages.filter(p => p.chantier_id === ph.chantier_id);
      const cmdCh = commandeLignes.filter(l => l.chantier_id === ph.chantier_id);
      fin = calcFinances(ph, tauxHoraires, indexPointagesParTache(ptsCh), sumLibreEtIndirect(ptsCh), ptsCh, cmdCh, tauxMOPrev, tauxFG, achatsParCh[ph.chantier_id] || [], contexteMarges, m.chantier);
      budget = budgetPrevisionnelChantier(ph, { finances: fin, commandeLignes: cmdCh, tauxMOPrev });
      av = calcAvancement(ph);
    }
    let facturation;
    if (estInitial) {
      facturation = {
        pret: !lectureFact.progbat.chargement && facturesLuesPour === cvChantierId,
        erreur: erreurFactures || lectureFact.progbat.erreurLecture || null,
        bandeau: lectureFact.bandeau,
      };
    } else {
      const r = facturationAvenants.resultat;
      const ligne = r ? [...r.pris, ...r.exclus].find(l => l.id === m.id) : null;
      facturation = facturationAvenants.erreur ? { pret: true, erreur: facturationAvenants.erreur }
        : !r ? { pret: false }
        : !ligne ? { pret: true, erreur: "facturation non lue" }
        : ligne.etat === "ok" ? { pret: true, bandeau: ligne.bandeau }
        : { pret: true, erreur: ligne.raison };
    }
    return { ...m, valeurs: valeursMembreFiche({
      charge: !loading, aPhasage: !!ph, finances: fin, avancement: av,
      margePrevue: margePrevueBandeauFiche(fin, budget), facturation,
    }) };
  })) : null;
  const isMobileFiche = useIsMobile();
  const todayCV = new Date().toISOString().slice(0, 10);
  const acompteCV = cvD.charge ? etatAcompteChantier({ factures: cvD.factures, reglements: cvD.reglements }) : null;
  // Échéances vues par les étapes du cycle de vie (signal facture_client) :
  // etatFact du bloc Facturation (factures manuelles) + factures ProGBat
  // rattachées à l'échéance « solde » (cvD.factures, toutes sources). Une seule
  // fonction, la même que la relance et la tâche planifiée. Factures pas encore
  // lues (ou lecture en échec) → « non lue », jamais « pas émise ».
  const facturationCV = facturesLuesPour === cvChantierId && !erreurFactures
    ? facturationEtapesCycleVie({ etat: etatFact, factures: cvD.charge && !cvD.erreurFacturation ? cvD.factures : null })
    : null;
  // Facture de solde (relances « solde pas émis / pas réglé ») : la MÊME
  // échéance que l'étape « Facture de solde ».
  const soldeCV = cvD.charge ? etatSoldeChantier({
    facturation: facturationCV,
    reglements: cvD.reglements,
  }) : null;
  // Relance phasage : même phasage que l'étape « Phasage créé » (selectedPhasage),
  // date de début = première date prévue de ce phasage, sinon premier jour
  // posé au planning (cases du chantier lues ci-dessus, même règle que la
  // tâche planifiée).
  const refsRelances = {
    ...referencesRelances({ etats: cvEtats, acompte: acompteCV, solde: soldeCV }),
    phasage: referencePhasage({ chantier: selectedChantier, phasage: selectedPhasage || null, cellulesPlanning: cvD.charge ? (cvD.cellulesPlanning ?? null) : null }),
  };
  const relancesCV = cvD.charge ? Object.fromEntries(TYPES_RELANCE.map(type => [type, decisionRelance({
    type, chantierId: cvCleChantier,
    reference: refsRelances[type].reference, termine: refsRelances[type].termine,
    impossible: refsRelances[type].impossible || null,
    sansObjet: refsRelances[type].sansObjet || null,
    libelleReference: refsRelances[type].libelleReference || null,
    perdu: estChantierPerdu(selectedChantier),
    // Destinataire = responsable de la famille (Réglages → Relances), plus le
    // chargé d'affaires. Hors administrateur, la liste des comptes n'est pas
    // lisible : nom enregistré affiché, adresse vérifiée par la tâche planifiée.
    responsable: responsableRelance({ type, reglages: cvD.reglages, utilisateurs: cvD.comptesRelances ?? null }),
    journal: cvD.relances, reglages: cvD.reglages, todayISO: todayCV,
  })])) : null;
  const autorisationCV = cvD.charge ? autorisationPartagee({
    chantierId: cvCleChantier,
    etatPropre: cvEtats.autorisation_recue || null,
    autres: (cvD.autorisations || []).map(l => ({
      chantierId: l.chantier_id, etat: l.etat,
      chantierNom: chantiers.find(c => c.id === l.chantier_id)?.nom || l.chantier_id,
    })),
  }) : null;
  const cvCtx = {
    etatsEtapes: cvEtats,
    chiffrage: totalHeures.vendues > 0 || (finances?.prixVendu || 0) > 0 || !!cvD.projet,
    acompte: acompteCV,
    phasage: etatPhasageMateriaux(selectedPhasage || null),
    phasageExiste: !!selectedPhasage,
    groupes: chronoGroupesSelected,
    controles: controlesGroupesSel, // témoins « contrôlé » (Point 2 b)
    facturation: facturationCV, // signal "facture_client" (null = non lue)
    relances: relancesCV,
    autorisation: autorisationCV,
    todayISO: todayCV,
    ficheSecurite: { fiche: ficheSecSel.ligne, lecture: ficheSecSel.lecture }, // étape fiche_securite (tâche 7)
  };
  const cv = selectedChantier ? computeCycleVie({
    statutChantier: getStatut(selectedChantier, selectedPhasage),
    avancement, // entier 0-100
    ctx: cvCtx,
    phaseDeclaree: cvPhaseDeclaree,
  }) : null;
  // Avancement de chaque groupe (pondéré heures_vendues, comme la vue chrono).
  const statsGroupesSelected = (() => {
    const map = {};
    chronoGroupesSelected.forEach(g => {
      if (g?.id) map[g.id] = statsGroupeChrono(g.id, selectedPhasage?.ouvrages);
    });
    return map;
  })();
  const auteurCV = profil?.nom || profil?.email || "";
  // Déclare la phase en cours à la main (prioritaire) — null = retour auto.
  const declarerPhaseCV = async (phaseId) => {
    const r = await ecrirePhaseDeclaree({ chantierId: cvCleChantier, phaseId, auteur: auteurCV });
    if (!r.ok) { alert(`Phase non enregistrée : ${r.erreur}`); return false; }
    setRechargeCV(n => n + 1);
    return true;
  };

  // ── Écriture de l'état d'UNE étape du cycle de vie ──
  // Une ligne par chantier et par étape (cycleVieDonnees.js) : l'updater reçoit
  // l'état FRAIS relu en base — ou, la première fois, l'ancien état du phasage
  // (pièces jointes comprises), qui lui n'est jamais modifié.
  const saveEtatEtapeCV = async (etapeId, updater) => {
    if (!cvCleChantier) return false;
    if (cvD.erreur) { alert(`Écriture impossible : le cycle de vie n'a pas pu être lu (${cvD.erreur}).`); return false; }
    const phasageId = selectedPhasage?.id || null;
    const r = await ecrireEtapeCycleVie({
      chantierId: cvCleChantier, etapeId, updater, auteur: auteurCV,
      lireMetaPhasage: phasageId ? async () => {
        const { data } = await supabase.from("phasages").select("plan_travaux").eq("id", phasageId).maybeSingle();
        return data?.plan_travaux?.meta || null;
      } : null,
    });
    if (!r.ok) { alert(`${MESSAGE_ERREUR_ECRITURE}${r.erreur ? ` (${r.erreur})` : ""}`); return false; }
    setRechargeCV(n => n + 1);
    return true;
  };

  // ── Actions sur les étapes du cycle de vie ──
  const validerEtapeCV = (etapeId, donnees = {}) => saveEtatEtapeCV(etapeId, (courant) => ({
    ...courant, fait: true, date: new Date().toISOString(), auteur: auteurCV,
    donnees: { ...(courant.donnees || {}), ...donnees },
  }));
  // Dé-validation : on garde les données saisies et les pièces jointes.
  const devaliderEtapeCV = (etapeId) => saveEtatEtapeCV(etapeId, (courant) => ({
    ...courant, fait: false, date: null, auteur: null,
  }));
  // Étape partagée : dé-partager (ce chantier attend sa propre validation) ou re-partager.
  const departagerEtapeCV = (etapeId, oui) => saveEtatEtapeCV(etapeId, (courant) => ({
    ...courant, departage: !!oui, departage_par: auteurCV, departage_le: new Date().toISOString(),
  }));
  // Pièce jointe (toute étape) ; valide=true = import qui VALIDE l'étape
  // (nature "document") — la date d'import est la date de validation (date
  // d'envoi du devis), avec d'éventuelles données (date de signature…).
  const ajouterPieceJointeCV = async (etapeId, file, { valide = false, donnees = {} } = {}) => {
    if (!cvCleChantier || !file) return false;
    const doc = await uploadDocumentChantier(file, `cycle-vie/chantier/${cvCleChantier}/${etapeId}`);
    if (!doc) {
      alert(`Échec de l'envoi du fichier. ${derniereErreurDocument() || "Réessayez dans un instant."}`);
      return false;
    }
    const nowIso = new Date().toISOString();
    return saveEtatEtapeCV(etapeId, (courant) => ({
      ...courant,
      ...(valide ? { fait: true, date: nowIso, auteur: auteurCV, donnees: { ...(courant.donnees || {}), ...donnees } } : {}),
      pieces_jointes: [
        ...(Array.isArray(courant.pieces_jointes) ? courant.pieces_jointes : []),
        { ...doc, date: nowIso, auteur: auteurCV },
      ],
    }));
  };
  const supprimerPieceJointeCV = async (etapeId, pj) => {
    if (!window.confirm(`Supprimer la pièce jointe « ${pj.nom} » ?`)) return false;
    await supprimerDocumentChantier(pj.path); // best-effort, la métadonnée part quoi qu'il arrive
    return saveEtatEtapeCV(etapeId, (courant) => ({
      ...courant,
      pieces_jointes: (Array.isArray(courant.pieces_jointes) ? courant.pieces_jointes : []).filter(x => x.path !== pj.path),
    }));
  };
  // Journal (ancienne étape SAV : plus affichée ; conservé pour compatibilité).
  const ajouterJournalCV = (etapeId, texte) => saveEtatEtapeCV(etapeId, (courant) => ({
    ...courant,
    journal: [
      ...(Array.isArray(courant.journal) ? courant.journal : []),
      { date: new Date().toISOString(), texte: String(texte || "").trim(), auteur: auteurCV },
    ],
  }));
  // Envoi d'une pièce jointe par email (modale de choix des destinataires).
  const [envoiPJ, setEnvoiPJ] = useState(null); // { pj, etapeNom } | null

  // Boutons des étapes : Google Agenda (visites) et « Ouvrir dans ProGBat ».
  // Tout est calculé ici à partir des données chargées ; une impossibilité
  // (adresse inconnue, devis ProGBat inconnu) est affichée, jamais tue.
  const adresseAgendaCV = adresseChantierAgenda({
    adresseFiche: selected ? chantierAdresses[selected]?.adresse : "",
    projet: cvD.projet || null, operation: operationSel,
  });
  const quoteIdCV = cvD.projet?.progbat_devis_id || acompteCV?.quoteId || null;
  const enrichirEtapeCV = (e) => {
    const out = { ...e };
    if (e.agenda && selectedChantier) {
      out.agendaUrl = lienGoogleAgenda({
        titre: `${e.agenda.titre} — ${selectedChantier.nom}`,
        lieu: adresseAgendaCV.lieu,
        details: [`Chantier : ${selectedChantier.nom}`, operationSel?.nom ? `Opération : ${operationSel.nom}` : null,
          adresseAgendaCV.lieu ? `Adresse : ${adresseAgendaCV.lieu}` : null].filter(Boolean).join("\n"),
      });
      if (!adresseAgendaCV.source) out.agendaRaison = "Adresse du chantier inconnue : l'événement sera créé sans lieu.";
    }
    if (e.progbat === "devis") out.lienProgbat = lienProgbat("devis", quoteIdCV);
    if (e.progbat === "facture_acompte") {
      out.lienProgbat = acompteCV?.facture ? lienProgbat("facture", acompteCV.billId, { nom: acompteCV.numero || "" })
        : { ...lienProgbat("facture", null), raison: "Facture d'acompte pas encore émise : le lien ouvre la liste des factures." };
    }
    if (e.progbat === "facture_solde") {
      const ligne = etatFact.lignes.find(l => l.id === "solde");
      const fSolde = (cvD.factures || []).find(f => f.ligne_id === "solde" && f.progbat_bill_id);
      out.lienProgbat = lienProgbat("facture", fSolde?.progbat_bill_id || null, { nom: fSolde?.numero || ligne?.facture?.numero || "" });
    }
    // e.relance = décision de relance montrée sur l'étape (evaluerEtape).
    if (e.relance && typeof e.relance === "object" && e.relance.statut === "impossible") out.alerte = true;
    // Lot 4 : statut du devis lu dans ProGBat (tâche planifiée) et facture
    // d'acompte créée en brouillon dans ProGBat, sur bouton, à la signature.
    if ((e.id === "devis_envoye" || e.id === "devis_signe") && cvD.projet?.progbat_devis_id) {
      out.statutProgbat = decisionStatutDevis({
        statut: cvD.projet.progbat_devis_statut ?? null,
        devisSigneFait: !!cvEtats.devis_signe?.fait,
        perdu: estChantierPerdu(selectedChantier),
        luLe: cvD.projet.progbat_devis_statut_lu_le || null,
      });
      if (e.id === "devis_envoye" && out.statutProgbat.action !== "marquer_perdu") out.statutProgbat = null;
    }
    if (e.id === "devis_signe") {
      if (!e.fait) out.complement = "À la validation : passage automatique en « Planifié » si le chantier est à l'étude, et arrêt des relances devis.";
      const factureConnue = acompteCV?.billId ? { id: acompteCV.billId, code: acompteCV.numero || null }
        : cvD.projet?.progbat_acompte_bill_id ? { id: cvD.projet.progbat_acompte_bill_id, code: cvD.projet.progbat_acompte_code || null } : null;
      out.extra = (
        <AcompteProgbat T={T} acc={acc} projetId={cvD.projet?.id || null} quoteId={cvD.projet?.progbat_devis_id || null}
          devisSigneFait={!!e.fait} factureConnue={factureConnue} onChange={() => setRechargeCV(n => n + 1)}/>
      );
    }
    if (e.id === "levee_reserves") {
      const ouvertes = (reservesGroupesSel || []).filter(r => !r.levee_le).length;
      if (ouvertes > 0) out.complement = `${ouvertes} réserve(s) de contrôle de groupe encore ouverte(s) dans l'application.`;
    }
    return out;
  };
  // Diagramme financier : la date de signature (acompte prévu) se lit dans
  // les états du NOUVEAU cycle (table + reprise), pas seulement dans le phasage.
  const phasageAvecCycleVie = selectedPhasage ? {
    ...selectedPhasage,
    plan_travaux: { ...(selectedPhasage.plan_travaux || {}), meta: { ...metaSelected, cycle_vie_etapes: cvEtats } },
  } : null;
  // Pièces jointes des anciennes étapes sans équivalent (consultables).
  const anciennesPiecesCV = (cvNonReprises || []).flatMap(n =>
    (Array.isArray(n.etat?.pieces_jointes) ? n.etat.pieces_jointes : []).filter(pj => pj?.path).map(pj => ({ etapeNom: n.nom, pj })));

  // ── Notification « facture à émettre » (best-effort, côté client).
  // Quand une échéance de l'échéancier atteint son déclencheur (avancement,
  // signature, réception) sans avoir été facturée ni déjà notifiée : email aux
  // rôles cochés en Admin via /api/send-email (pas de nouvelle fonction
  // Vercel : plafond des 12 atteint — la détection se fait à l'ouverture de la
  // fiche). Drapeau PLAT par échéance dans meta (facture_mail_<ligneId>), posé
  // seulement si l'envoi a réussi ; garde de session anti-doublon pendant
  // l'aller-retour réseau. La détection (échéances prêtes non prévenues) vit
  // dans factureAEmettre.mjs, partagée avec le job serveur du push F1
  // (?job=factures_a_emettre), qui n'envoie QUE le push et n'écrit jamais ce
  // drapeau : le mail reste envoyé d'ici, comme avant.
  const notifSituationRef = useRef(null);
  useEffect(() => {
    if (!selectedPhasage?.id || !selectedChantier) return;
    if (!rolesSituations.length) return; // aucun rôle coché en Admin : pas de notification
    // Chantier soldé, échéance non prête ou déjà prévenue : rien (module partagé).
    const aPrevenir = echeancesAPrevenir({ chantier: selectedChantier, phasage: selectedPhasage, etatFact });
    if (!aPrevenir.length) return;
    const cle = `${selectedPhasage.id}:${aPrevenir.map(l => l.id).join(",")}`;
    if (notifSituationRef.current === cle) return;
    notifSituationRef.current = cle;
    (async () => {
      const { data: users } = await supabase.from("utilisateurs")
        .select("email, role, actif").in("role", rolesSituations);
      const dests = (users || [])
        .filter(u => u.actif !== false && u.email && !String(u.email).toLowerCase().endsWith("@profero.local"))
        .map(u => u.email);
      if (!dests.length) return;
      for (const ligne of aPrevenir) {
        const montant = Math.round(ligne.montantAttendu || 0).toLocaleString("fr-FR");
        const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1a1f2e">
          <div style="background:#080a0d;padding:24px;border-radius:10px 10px 0 0;border-bottom:3px solid #FFC200">
            <div style="color:#FFC200;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:700;margin-bottom:6px">Profero App · Facturation</div>
            <div style="color:#fff;font-size:20px;font-weight:800">💶 Facture à émettre</div>
          </div>
          <div style="background:#fff;border:1px solid #e0e4ef;border-top:none;border-radius:0 0 10px 10px;padding:24px;font-size:14px;line-height:1.7">
            <p style="margin:0 0 10px">Chantier <strong>${escHtml(selectedChantier.nom)}</strong> —
            l'échéance <strong>${escHtml(ligne.nom)}</strong> (${ligne.pct} % du marché,
            <strong>${montant} € HT</strong>) est à émettre : elle se déclenche ${escHtml(ligne.declencheurLibelle)}
            et l'avancement du chantier est de <strong>${Math.round(avancement || 0)} %</strong>.</p>
            <p style="margin:0;color:#666">Une fois la facture envoyée au client, importez-la dans le bloc
            « Facturation client » de la fiche chantier : le montant sera lu automatiquement, l'échéance
            reconnue, et la frise du cycle de vie mise à jour.</p>
          </div>
          <div style="text-align:center;margin-top:14px;font-size:11px;color:#999">Email automatique · Ne pas répondre</div>
        </div>`;
        try {
          const res = await envoyerEmailApi({
            to: dests,
            subject: `Facture à émettre — ${selectedChantier.nom} (${ligne.nom}, ${ligne.pct} %)`,
            html,
          }, { source: "facture-situation" });
          if (res.ok) await saveMetaPhasage({ [cleDrapeauMail(ligne.id)]: new Date().toISOString() });
        } catch { /* réessaiera à une prochaine ouverture de la fiche */ }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPhasage?.id, avancement, facturesClient, rolesSituations]);
  // Ouverture d'un document (URL signée) — fenêtre ouverte AVANT l'await pour
  // ne pas être bloqué par l'anti-popup.
  const ouvrirPieceJointeCV = async (pj) => {
    const fenetre = window.open("", "_blank");
    const url = await urlDocumentChantier(pj.path);
    if (url) { if (fenetre) fenetre.location = url; else window.open(url, "_blank"); }
    else {
      if (fenetre) fenetre.close();
      alert(`Impossible d'ouvrir le fichier. ${derniereErreurDocument() || "Le document a peut-être été supprimé."}`);
    }
  };

  // ── Lot 2 : « Marquer perdu », annulation, bascule à la signature ──
  // Les règles (qui peut être perdu, motif, champs écrits, entrée de journal)
  // viennent de statutsChantier.mjs ; ici on ne fait qu'écrire. L'écriture du
  // chantier passe par saveConfig (une seule ligne modifiée en base).
  const [modalePerte, setModalePerte] = useState(null); // "perdu" | "annuler" | null
  const appliquerStatutCommercial = async (chantierId, champs, journal) => {
    if (!setChantiers || !saveConfig) return { ok: false, erreurs: ["Modification non autorisée sur cet écran"] };
    const u = chantiers.map(c => c.id === chantierId ? { ...c, ...champs } : c);
    setChantiers(u);
    await saveConfig("chantiers", u);
    const j = await journaliserStatut(journal);
    if (!j.ok) alert(`Le statut est enregistré, mais l'historique n'a pas pu être écrit : ${j.erreur}`);
    return { ok: true };
  };
  const marquerPerdu = async ({ motif, detail }) => {
    const p = preparerPerte(selectedChantier, { motif, detail, auteur: profil?.nom || profil?.email || "", le: new Date().toISOString() });
    if (!p.ok) return p;
    const r = await appliquerStatutCommercial(selectedChantier.id, p.champs, p.journal);
    if (r.ok) setModalePerte(null);
    return r;
  };
  const annulerPerte = async ({ raison }) => {
    const p = preparerAnnulationPerte(selectedChantier, { raison, auteur: profil?.nom || profil?.email || "" });
    if (!p.ok) return p;
    const r = await appliquerStatutCommercial(selectedChantier.id, p.champs, p.journal);
    if (r.ok) setModalePerte(null);
    return r;
  };
  // Bascule automatique : étape « Devis signé » validée sur un chantier « À
  // l'étude » → « Planifié », chantier par chantier, une seule fois.
  const basculeFaite = useRef(new Set());
  // Attendu : les états de la table chargés (sinon une dé-validation récente
  // serait masquée par l'ancien état du phasage).
  const decisionBascule = selectedChantier && cvD.charge && !cvD.erreur ? decisionBasculeSignature(selectedChantier, cvEtats) : { basculer: false };
  useEffect(() => {
    if (!decisionBascule.basculer || !selectedChantier || basculeFaite.current.has(selectedChantier.id)) return;
    if (!setChantiers || !saveConfig) return;
    basculeFaite.current.add(selectedChantier.id);
    appliquerStatutCommercial(selectedChantier.id, { statut: decisionBascule.nouveauStatut }, {
      chantier_id: selectedChantier.id, evenement: "bascule_signature",
      ancien_statut: selectedChantier.statut || null, nouveau_statut: decisionBascule.nouveauStatut,
      motif: "devis_signe", detail: decisionBascule.raison, auteur: profil?.nom || profil?.email || "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisionBascule.basculer, selectedChantier?.id]);

  // ── Fiche sécurité et statut (tâche 7 du projet fiche-securite-chantier) ──
  // Règles : securiteCycleVie.mjs (module pur). Écritures, dans l'ordre :
  //   en cours  : fiche relue → validée : statut ; sinon bloqué (forçage admin :
  //               fiche + journal PUIS statut) ;
  //   terminé   : statut PUIS verrouillage de la fiche (un verrouillage ne
  //               s'annule pas) ; un échec reste affiché.
  const estAdminSec = profil?.role === "admin";
  const auteurSec = profil?.nom || profil?.email || "";
  const [modaleDemarrage, setModaleDemarrage] = useState(null); // { ancien, decision }
  const [messageSec, setMessageSec] = useState(null);           // { ton, texte }
  const [ficheSecOuverte, setFicheSecOuverte] = useState(false);
  const [rechargeHistoSec, setRechargeHistoSec] = useState(0);
  useEffect(() => { setMessageSec(null); setModaleDemarrage(null); setFicheSecOuverte(false); }, [selected]);
  const apresActionSec = () => { setRechargeFicheSec(n => n + 1); setRechargeCV(n => n + 1); setRechargeHistoSec(n => n + 1); };

  const changerStatutChantier = async (nouveauStatut) => {
    setStatutMenuOpen(false);
    if (!selectedChantier) return;
    const ancien = getStatut(selectedChantier, selectedPhasage);
    if (nouveauStatut === ancien) return;
    setMessageSec(null);
    // Fiche RELUE au moment du clic (jamais l'état affiché, qui peut dater).
    const f = await chargerFicheStatut(selectedChantier.id);
    setFicheSec({ chantierId: selectedChantier.id, ...f });
    const d = decisionChangementStatut({ chantier: selectedChantier, ancienStatut: ancien, nouveauStatut, fiche: f.ligne, lecture: f.lecture, estAdmin: estAdminSec });
    if (d.action === "bloque") { setModaleDemarrage({ ancien, decision: d }); return; }
    const r = await updateChantierStatut(selectedChantier.id, nouveauStatut);
    if (!r.ok) { setMessageSec({ ton: "erreur", texte: `Statut non enregistré : ${r.erreur}. La fiche sécurité n'a pas été touchée.` }); return; }
    // Historique du statut (tableau d'avancement : date de fin = passage en « terminé »).
    const entreeJournal = entreeJournalChangementStatut(selectedChantier, { ancienStatut: selectedChantier.statut || ancien, nouveauStatut, auteur: auteurSec });
    if (entreeJournal) {
      const j = await journaliserStatut(entreeJournal);
      if (!j.ok) setMessageSec({ ton: "erreur", texte: `Statut enregistré, mais l'historique du statut n'a pas pu être écrit (${j.erreur}) : la date de fin de ce chantier restera inconnue dans le tableau d'avancement.` });
    }
    if (d.action === "verrouiller") {
      const v = await verrouillerFicheSecurite({ chantier: selectedChantier, auteur: auteurSec });
      setMessageSec(!v.ok
        ? { ton: "erreur", texte: `Chantier terminé, MAIS ${v.erreur}. Utilisez « Verrouiller la fiche » ci-dessus pour recommencer.` }
        : v.rien ? null
        : { ton: v.avertissement ? "attention" : "ok", texte: `Chantier terminé : fiche sécurité v${v.ficheVersion} verrouillée.${v.avertissement ? ` ${v.avertissement}` : ""}` });
      apresActionSec();
    } else if (d.verrouillageInconnu) {
      setMessageSec({ ton: "erreur", texte: `Chantier terminé, mais ${d.raison.charAt(0).toLowerCase()}${d.raison.slice(1)}` });
    } else if (d.alerteFicheACreer) {
      setMessageSec({ ton: "attention", texte: d.raison });
    }
  };

  const forcerDemarrageChantier = async (motif) => {
    if (!selectedChantier || !modaleDemarrage) return "Chantier inconnu.";
    const f = await forcerDemarrage({ chantier: selectedChantier, ancienStatut: modaleDemarrage.ancien, estAdmin: estAdminSec, motif, auteur: auteurSec });
    if (!f.ok) return `Forçage impossible : ${f.erreur}.`;
    const r = await updateChantierStatut(selectedChantier.id, "en_cours");
    setModaleDemarrage(null);
    setMessageSec(!r.ok
      ? { ton: "erreur", texte: `Forçage inscrit (fiche et historique), mais le statut « En cours » n'a pas été enregistré : ${r.erreur}. Recommencez.` }
      : f.dejaValidee ? { ton: "ok", texte: "La fiche a été validée entre-temps : chantier passé « En cours » sans forçage." }
      : { ton: "attention", texte: "Démarrage forcé : chantier « En cours ». Le motif est inscrit dans l'historique du chantier ; la fiche sécurité reste à valider." });
    apresActionSec();
    return null;
  };

  const creerFicheSec = async () => {
    if (!selectedChantier) return;
    const r = await creerFiche(selectedChantier.id, auteurSec || null);
    if (r.erreur || !r.ligne) { setMessageSec({ ton: "erreur", texte: `Création de la fiche impossible : ${r.erreur || "fiche non relue"}. Aucune fiche n'a été créée.` }); return; }
    await synchroniserEtapeFicheSecurite({ chantierId: selectedChantier.id, auteur: auteurSec });
    apresActionSec();
    setFicheSecOuverte(true);
  };
  const verrouillerFicheSec = async () => {
    if (!selectedChantier) return;
    const v = await verrouillerFicheSecurite({ chantier: selectedChantier, auteur: auteurSec });
    setMessageSec(v.ok
      ? (v.rien ? null : { ton: v.avertissement ? "attention" : "ok", texte: `Fiche sécurité v${v.ficheVersion} verrouillée.${v.avertissement ? ` ${v.avertissement}` : ""}` })
      : { ton: "erreur", texte: `Verrouillage impossible : ${v.erreur}.` });
    apresActionSec();
  };

  // Étape « Fiche sécurité validée » enregistrée dans chantier_cycle_vie :
  // remise d'accord avec la fiche si elle a changé ailleurs (ou si une
  // écriture précédente a échoué). Rien n'est écrit sans fiche ni état
  // enregistré, ni pour un rôle que la base refuserait (chargé d'affaires).
  const syncEtapeFaite = useRef("");
  useEffect(() => {
    if (!selectedChantier || !setChantiers || !cvD.charge || cvD.erreur || ficheSecSel.lecture !== "ok") return;
    if (!peutValiderPhase({ role: profil?.role || "commercial", phaseId: "cv_preparation" })) return;
    const enregistre = cvEtats[ETAPE_FICHE_SECURITE] || null;
    if (!ficheSecSel.ligne && !enregistre) return;
    const aEcrire = etatEtapePourEcriture({ fiche: ficheSecSel.ligne, lecture: "ok" });
    if (!etapeADesynchroniser(enregistre, aEcrire)) return;
    const cle = `${selectedChantier.id}:${aEcrire?.fiche?.statut}:${aEcrire?.fiche?.version}:${aEcrire?.fiche?.forcee}`;
    if (syncEtapeFaite.current === cle) return;
    syncEtapeFaite.current = cle;
    synchroniserEtapeFicheSecurite({ chantierId: selectedChantier.id, auteur: auteurSec })
      .then(r => { if (r.ok) setRechargeCV(n => n + 1); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChantier?.id, cvD.charge, ficheSecSel.lecture, ficheSecSel.ligne?.statut, ficheSecSel.ligne?.version, ficheSecSel.ligne?.forcage_le, cvEtats[ETAPE_FICHE_SECURITE]?.fiche?.statut]);

  // ── Styles communs (cohérent avec autres pages) ──
  const sectionTitle = {
    fontSize: FONT.xs.size, fontWeight: 700, color: textMuted,
    letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 12,
    display: "flex", alignItems: "center", gap: 8,
  };
  // Mobile (12/12/2026, projet appli-mobile-bureau) : la fiche s'ouvre en
  // haut, le retour à la liste retrouve la position laissée, et sur téléphone
  // la barre d'onglets reste en haut de l'écran ; changer d'onglet ramène au
  // début du nouvel onglet (PageChantiersDefilement.js).
  const defilementFiche = useDefilementListeFiche(selected || null);
  useRamenerAuxOngletsApresChangement(defilementFiche, ongletFiche, selected || null, isMobileFiche);
  // Téléphone : cible tactile d'au moins 40 px pour les petits liens-boutons.
  const cibleDoigt = isMobileFiche ? { minHeight: 40 } : null;

  // Tâche 11 : carte du kit (fond blanc surélevé, coins 16) pour chaque section.
  const carteFiche = {
    background: surface, border: `1px solid ${border}`, borderRadius: 16,
    boxShadow: CARD_SHADOW, padding: "14px 16px", minWidth: 0,
  };

  // ─── VUE LISTE ────────────────────────────────────────────────────────────────
  if (!selected) {
    return (
      <div className="pchan-list" data-mobile-defilement="liste" ref={defilementFiche.refConteneur} onScroll={defilementFiche.surDefilementListe}
        style={{ flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", background: bg, padding: "28px 32px" }}>
        <style>{`
          .chantier-card { transition: all .18s; cursor: pointer; }
          .chantier-card:hover { transform: translateY(-3px); box-shadow: 0 16px 34px rgba(16,24,40,0.14); border-color: ${acc.border} !important; }
          @media(max-width:768px) { .chantiers-grid { grid-template-columns: 1fr !important; } }
          @media(max-width:767px) {
            .pchan-list{padding:14px 12px 96px!important}
            .pchan-list .pchan-filtre{min-height:40px}
            .pchan-list h1{font-size:22px!important}
            .pchan-list .pchan-list-header{flex-direction:column;align-items:flex-start!important;gap:10px!important}
            .pchan-list .pchan-stats{width:100%;gap:8px!important}
            .pchan-list .pchan-stats > div{flex:1;min-width:0!important;padding:8px 10px!important}
            .pchan-list .chantier-card .chantier-card-photo{height:96px!important}
            .pchan-list .chantier-card .chantier-card-body{padding:11px 13px!important;gap:7px!important}
            .pchan-list .chantier-card .chantier-card-name{font-size:15px!important}
          }
        `}</style>

        <div className="pchan-list-header" style={{ marginBottom: 20, display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 36, height: 36, borderRadius: RADIUS.md,
            background: acc.bg10, color: acc.accent,
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>
            <Icon as={HardHat} size={20} strokeWidth={2}/>
          </div>
          <div>
            <h1 style={{ fontSize: FONT.xl.size + 4, fontWeight: 800, color: text, letterSpacing: -0.3, margin: 0 }}>Mes chantiers</h1>
            <p style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginTop: 3 }}>
              {chantiers.length} chantier{chantiers.length > 1 ? "s" : ""} · {phasages.length} phasage{phasages.length > 1 ? "s" : ""}
            </p>
          </div>
        </div>

        {/* ── Résumé financier ── */}
        {chantiers.length > 0 && (() => {
          let caTotal = 0, margeTotal = 0;
          chantiers.forEach(c => {
            const ph = trouverPhasage(phasages, c);
            if (!ph) return;
            const ptsCh = pointages.filter(p => p.chantier_id === ph.chantier_id);
            const cmdCh = commandeLignes.filter(l => l.chantier_id === ph.chantier_id);
            const f = calcFinances(ph, tauxHoraires, indexPointagesParTache(ptsCh), sumLibreEtIndirect(ptsCh), ptsCh, cmdCh, tauxMOPrev, tauxFG, achatsParCh[ph.chantier_id] || [], contexteMarges, c);
            caTotal += f.prixVendu || 0;
            margeTotal += f.marge || 0;
          });
          return (
            <div style={{ marginBottom: 16 }}>
              <SummaryBar T={T} items={[
                { label: "Chantiers", value: chantiers.length, color: acc.accent, icon: HardHat },
                { label: "CA total",  value: fmt(caTotal),     color: "#5b8af5",   icon: Wallet },
                { label: "Marge à l'avancement", value: fmt(margeTotal),  color: margeTotal >= 0 ? "#22c55e" : "#e15a5a", icon: TrendingUp },
              ]}/>
            </div>
          );
        })()}

        {/* ── Filtres par statut ── */}
        {(() => {
          const counts = chantiers.reduce((acc, c) => {
            const ph = trouverPhasage(phasages, c);
            const s = getStatut(c, ph);
            acc[s] = (acc[s] || 0) + 1;
            return acc;
          }, {});
          const filters = [
            { key: "tous",     label: "Tous",      count: chantiers.length, color: textSub },
            { key: "a_l_etude", label: "À l'étude", count: counts.a_l_etude || 0, color: STATUTS.a_l_etude.color, bg: STATUTS.a_l_etude.bg },
            { key: "planifie", label: "Planifié",  count: counts.planifie || 0, color: STATUTS.planifie.color, bg: STATUTS.planifie.bg },
            { key: "en_cours", label: "En cours",  count: counts.en_cours || 0, color: STATUTS.en_cours.color, bg: STATUTS.en_cours.bg },
            { key: "termine",  label: "Terminé",   count: counts.termine  || 0, color: STATUTS.termine.color,  bg: STATUTS.termine.bg  },
            { key: "perdu",    label: "Perdu",     count: counts.perdu    || 0, color: STATUTS.perdu.color,    bg: STATUTS.perdu.bg    },
          ];
          return (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
              {filters.map(f => {
                const active = statutFilter === f.key;
                return (
                  <button key={f.key} className="pchan-filtre" onClick={() => setStatutFilter(f.key)} style={{
                    display: "inline-flex", alignItems: "center", gap: 8,
                    padding: "7px 14px", borderRadius: RADIUS.pill,
                    border: `1px solid ${active ? (f.color || acc.accent) : border}`,
                    background: active ? (f.bg || acc.bg10) : "transparent",
                    color: active ? (f.color || acc.accent) : textSub,
                    fontSize: FONT.sm.size, fontWeight: 700,
                    cursor: "pointer", fontFamily: "inherit",
                    transition: "all .15s",
                  }}>
                    {f.label}
                    <span style={{
                      fontSize: FONT.xs.size, fontWeight: 700,
                      padding: "1px 7px", borderRadius: RADIUS.pill,
                      background: active ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.06)",
                      color: active ? (f.color || acc.accent) : textMuted,
                    }}>{f.count}</span>
                  </button>
                );
              })}
            </div>
          );
        })()}

        {(() => {
          const chantiersFiltres = chantiers.filter(chantier => {
            if (statutFilter === "tous") return true;
            return getStatut(chantier, trouverPhasage(phasages, chantier)) === statutFilter;
          });
          if (loading) {
            return <div style={{ textAlign: "center", color: textMuted, padding: 80, fontSize: FONT.base.size }}>Chargement…</div>;
          }
          if (chantiers.length === 0) {
            return (
              <div style={{ textAlign: "center", padding: 60, color: textMuted }}>
                <div style={{
                  width: 64, height: 64, borderRadius: RADIUS.xl,
                  background: acc.bg10, color: acc.accent,
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  marginBottom: 16,
                }}>
                  <Icon as={HardHat} size={28}/>
                </div>
                <div style={{ fontSize: FONT.base.size, color: text, fontWeight: 600 }}>Aucun chantier</div>
                <div style={{ fontSize: FONT.sm.size, opacity: .7, marginTop: 4 }}>Ajoutez-en dans les réglages.</div>
              </div>
            );
          }
          if (chantiersFiltres.length === 0) {
            return (
              <div style={{ textAlign: "center", padding: 60, color: textMuted }}>
                <div style={{ fontSize: FONT.base.size, color: text, fontWeight: 600 }}>Aucun chantier avec ce statut</div>
                <button onClick={() => setStatutFilter("tous")} style={{
                  marginTop: 12, padding: "7px 14px", borderRadius: RADIUS.md,
                  border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent,
                  fontSize: FONT.sm.size, fontWeight: 700,
                  cursor: "pointer", fontFamily: "inherit",
                }}>Voir tous les chantiers</button>
              </div>
            );
          }
          return (
          <div className="chantiers-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 12 }}>
            {chantiersFiltres.map(chantier => {
              const phasage = trouverPhasage(phasages, chantier);
              const av      = phasage ? calcAvancement(phasage) : null;
              const ptsCh   = phasage ? pointages.filter(p => p.chantier_id === phasage.chantier_id) : [];
              const ptsIdx  = indexPointagesParTache(ptsCh);
              const extras  = sumLibreEtIndirect(ptsCh);
              const cmdCh   = phasage ? commandeLignes.filter(l => l.chantier_id === phasage.chantier_id) : [];
              const fin     = phasage ? calcFinances(phasage, tauxHoraires, ptsIdx, extras, ptsCh, cmdCh, tauxMOPrev, tauxFG, achatsParCh[phasage.chantier_id] || [], contexteMarges, chantier) : null;
              const photo   = photoMap[chantier.id];
              const statut  = getStatut(chantier, phasage);

              return (
                <div key={chantier.id} className="chantier-card"
                  onClick={() => setSelected(chantier.id)}
                  style={{
                    background: surface, border: `1px solid ${border}`,
                    borderRadius: 16, overflow: "hidden", boxShadow: CARD_SHADOW,
                    display: "flex", flexDirection: "column",
                    borderTop: `3px solid ${chantier.couleur}`,
                  }}>
                  <div className="chantier-card-photo" style={{ height: 104, background: "rgba(128,128,128,0.10)", position: "relative", overflow: "hidden", flexShrink: 0 }}>
                    {photo ? (
                      <img src={photo} alt={chantier.nom} style={{ width: "100%", height: "100%", objectFit: "cover" }}/>
                    ) : (
                      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: textMuted }}>
                        <Icon as={Building2} size={26} strokeWidth={1.5} style={{ opacity: .35 }}/>
                      </div>
                    )}
                    {statut && <div style={{ position: "absolute", top: 10, right: 10 }}><StatutBadge statut={statut}/></div>}
                    {phasage && (
                      <div style={{ position: "absolute", bottom: 8, left: 10, fontSize: FONT.xs.size, color: "rgba(255,255,255,0.7)", background: "rgba(0,0,0,0.55)", borderRadius: RADIUS.sm, padding: "2px 8px", fontWeight: 600 }}>
                        {phasage.chantier_nom}
                      </div>
                    )}
                  </div>

                  <div className="chantier-card-body" style={{ padding: "11px 13px", flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
                    <div className="chantier-card-name" style={{
                      fontSize: FONT.md.size, fontWeight: 700, color: text,
                      letterSpacing: -0.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}>{chantier.nom}</div>

                    {av !== null ? (
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <ProgressBar value={av} color={acc.accent}/>
                        <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 800, color: av >= 100 ? "#22c55e" : acc.accent, flexShrink: 0, minWidth: 32, textAlign: "right" }}>{av}%</span>
                      </div>
                    ) : (
                      <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, opacity: .55, fontStyle: "italic" }}>
                        Pas de phasage créé
                      </div>
                    )}

                    {fin && fin.prixVendu > 0 && (
                      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, fontSize: FONT.xs.size + 1 }}>
                        <span style={{ color: textMuted }}>{fmt(fin.prixVendu)}</span>
                        <span style={{ color: fin.marge >= 0 ? "#22c55e" : "#e15a5a", fontWeight: 700 }}>
                          {fin.marge >= 0 ? "+" : ""}{fmt(fin.marge)} <span style={{ opacity: .7, fontWeight: 600 }}>{fin.fin ? "à l'avancement" : `(${fin.margePct.toFixed(0)}%)`}</span>
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          );
        })()}
      </div>
    );
  }

  // ─── CHANTIER PASSÉ DANS L'AUTRE ESPACE (Profero Énergie, tâche 3) ─────────
  // Case clim cochée / décochée à l'instant, ou lien venu d'ailleurs : le
  // chantier n'est plus dans la liste de cet espace. On le dit, au lieu d'une
  // fiche vide (chantierHorsEspace : App.jsx, textes dans energieChantiers.mjs).
  if (!selectedChantier && chantierHorsEspace) {
    const horsEspace = chantierHorsEspace(selected);
    if (horsEspace) {
      return <FicheHorsEspace key={`hors-espace-${selected}`} {...horsEspace} T={T} acc={acc} onRetourListe={() => setSelected(null)}/>;
    }
  }

  // ─── VUE DÉTAILLÉE ───────────────────────────────────────────────────────────
  return (
    <div className="pchan-detail" data-mobile-defilement="fiche" ref={defilementFiche.refConteneur}
      style={{ flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", background: bg }}>
      <style>{`
        .ch-stat-card { background: ${surface}; border: 1px solid ${border}; border-radius: 14px; padding: 14px 16px; box-shadow: ${CARD_SHADOW}; }
        .ch-photo-upload:hover { border-color: ${acc.accent} !important; background: ${acc.bg10} !important; }
        .tache-row { border-bottom: 1px solid rgba(255,255,255,0.05); transition: background .12s; }
        .tache-row:hover { background: rgba(128,128,128,0.06); }
        .tache-row:last-child { border-bottom: none; }
        @media(max-width:768px) { .pchan-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } .ch-fin-grid { grid-template-columns: 1fr 1fr !important; } .ch-content-grid { grid-template-columns: 1fr !important; } .ch-map-grid { grid-template-columns: 1fr !important; } .ch-budget-grid { grid-template-columns: 1fr !important; } .ch-budget-totaux { grid-template-columns: 1fr 1fr !important; } }
        @media(max-width:767px) {
          .pchan-detail .pchan-detail-header{padding:12px 14px!important;gap:10px!important}
          .pchan-detail .pchan-detail-header h1{font-size:18px!important}
          .pchan-detail .pchan-detail-body{padding:14px 12px 96px!important;gap:18px!important}
          .pchan-detail .pchan-tactile{min-height:40px;min-width:40px;justify-content:center}
          .pchan-detail .ch-avancement{flex-wrap:wrap;gap:12px!important}
          .pchan-detail .ch-avancement > div:last-child{flex:1 1 100%!important}
          .pchan-detail .ch-photo-upload{height:180px!important}
          .pchan-detail .ch-stat-card{padding:12px!important}
          .pchan-detail .ch-stat-card > div:nth-child(2){font-size:16px!important}
          .pchan-detail .ch-fin-grid{grid-template-columns:1fr 1fr!important;gap:8px!important}
          .pchan-detail .ch-qcd-tri{display:none}
          .pchan-detail .ch-qcd-grid{gap:6px!important}
          .pchan-detail .ch-qcd-som{padding:8px 8px!important}
        }
      `}</style>
      {/* Tâche 4b (mobile) : onglets Financier, Facturation, blocs et fenêtres
          lisibles et utilisables au doigt — téléphone seulement. */}
      <style>{CSS_ONGLETS_MOBILE}</style>

      <div className="pchan-detail-body" style={{ padding: "20px 28px 24px", display: "flex", flexDirection: "column", gap: 20, maxWidth: 1200, margin: "0 auto" }}>
        {/* ── Bandeau de la fiche (tâche 11) : même bandeau que la page Opération,
            Banque et Validation fin de journée. Mêmes actions et mêmes
            conditions que l'ancien en-tête : retour, fil d'Ariane, nom, statut
            (menu de changement), Marquer perdu / Annuler « perdu », phasage,
            Préparation PDF. Six cases cliquables (chacune ouvre son onglet),
            toutes reprises de valeurs déjà calculées sur la fiche
            (bandeauFicheChantier.mjs). ── */}
        {(() => {
          const ORANGE_HERO = HERO.tons.orange;
          const ROUGE_HERO = HERO.tons.rouge;
          const sep = <span aria-hidden="true" style={{ color: "rgba(255,255,255,0.5)" }}>›</span>;
          // Boutons du bandeau : translucides sur fond sombre (comme la page Opération).
          const btnHero = {
            display: "inline-flex", alignItems: "center", gap: 7, padding: "8px 13px", minHeight: 38,
            borderRadius: 11, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.08)",
            color: "#fff", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
          };
          const petitBtnHero = (couleur) => ({
            background: "transparent", border: `1px solid ${couleur}`, color: couleur, borderRadius: RADIUS.pill,
            padding: "3px 10px", fontSize: FONT.xs.size, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
            ...(isMobileFiche ? { minHeight: 40, padding: "6px 12px", fontSize: 12 } : null),
          });
          // Menu « changer le statut » : en position fixe, calculée au clic
          // sous le badge (le bandeau coupe ce qui dépasse de son cadre).
          const basculerStatut = (e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setStatutMenuPos({ top: Math.round(r.bottom + 6), left: Math.max(8, Math.round(Math.min(r.left, window.innerWidth - 180))) });
            setStatutMenuOpen(o => !o);
          };

          // ── Dossier de préparation (PDF papier pour l'équipe) ──
          // Visible seulement dans la fiche détaillée, donc quand un chantier
          // est sélectionné. Sans rapport avec l'export du diagramme financier,
          // qui reste dans le bloc Référence financière.
          const actions = (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: isMobileFiche ? "flex-start" : "flex-end" }}>
              {/* 12/12/2026 : le Phasage n'est plus dans le menu ; il s'ouvre
                  d'ici (absent si le rôle n'a pas la page Phasage). */}
              {onOuvrirPhasage && selectedChantier && (
                <button onClick={() => onOuvrirPhasage(selectedChantier.id)}
                  title={`Ouvrir le phasage du chantier ${selectedChantier.nom || ""}`}
                  style={btnHero}>
                  <Icon as={ListChecks} size={15}/>
                  Phasage
                </button>
              )}
              <button onClick={exporterPreparationPDF} disabled={prepPdfBusy}
                title="Imprimer la préparation du chantier : phases, ouvrages, tâches et matériaux — le même document que l'espace ouvrier, sans aucun chiffre financier"
                style={{ ...btnHero, opacity: prepPdfBusy ? 0.7 : 1, cursor: prepPdfBusy ? "default" : "pointer" }}>
                <Icon as={FileDown} size={15}/>
                {prepPdfBusy ? "Préparation…" : "Préparation PDF"}
              </button>
            </div>
          );

          // Cases : valeurs DÉJÀ calculées par la fiche et ses onglets.
          const margePrevRensBandeau = !!budgetChantier && budgetChantier.prixVendu > 0;
          // Chantier sous-traité (tâche 5) : marge prévue du module (vendu −
          // montant sous-traité), ou la raison s'il manque le montant.
          // (Même choix que margePrevueBandeauFiche, utilisée pour les avenants.)
          const stBandeau = finances?.fin?.sousTraitance || null;
          const tuiles = tuilesBandeauFicheChantier({
            charge: !loading, aPhasage: !!selectedPhasage, finances, avancement, eur: fmt,
            margePrevue: stBandeau
              ? { renseigne: finances.fin.margePrev.renseigne, valeur: finances.fin.brut.margePrevChantier, raison: stBandeau.raison }
              : { renseigne: margePrevRensBandeau, valeur: margePrevRensBandeau ? budgetChantier.margePrev : null },
            production: { pret: productionFiche.pret, erreur: productionFiche.erreur, serie: productionFiche.production },
            facturation: {
              pret: !lectureFact.progbat.chargement && facturesLuesPour === cvChantierId,
              erreur: erreurFactures, erreurProgbat: lectureFact.progbat.erreurLecture || null,
              bandeau: lectureFact.bandeau, eur: eurFacturationChantier,
            },
            qcd: { qcd, overrides: qcdOverrides, libelle: qcdStatutLabel },
          });
          const COULEUR_TON = {
            [TONS_BANDEAU_FICHE.OK]: "#4ade80", [TONS_BANDEAU_FICHE.ATTENTION]: ORANGE_HERO,
            [TONS_BANDEAU_FICHE.ALERTE]: ROUGE_HERO, [TONS_BANDEAU_FICHE.INCONNU]: ORANGE_HERO,
          };
          const ICONE_TUILE = { vendu: Wallet, avancement: Gauge, production: Activity, marges: finances?.margeProbable < 0 ? TrendingDown : TrendingUp, facturation: Receipt, qcd: ShieldCheck };
          const NOM_ONGLET = Object.fromEntries(ONGLETS_FICHE_CHANTIER.map(o => [o.id, o.label]));

          return (
            <MobileHero accent={acc.accent}
              eyebrow={
                <span style={{ textTransform: "none", display: "inline-flex", alignItems: "center", gap: "4px 8px", flexWrap: "wrap" }}>
                  {/* Lot 5 : « Retour » ramène à l'opération du chantier (la liste
                      Chantiers n'est plus dans le menu) ; sans accès à Opérations ou
                      sans opération, retour à la liste comme avant. */}
                  <button onClick={() => {
                    if (onOuvrirOperation && selectedChantier?.operation_id) { onOuvrirOperation(selectedChantier.operation_id); return; }
                    setSelected(null); setCompteRendus([]);
                  }} data-mobile-retour title={onOuvrirOperation && selectedChantier?.operation_id ? "Retour à l'opération" : "Retour à la liste des chantiers"} style={{
                    display: "inline-flex", alignItems: "center", gap: 4, background: "transparent", border: "none", padding: 0,
                    color: "#fff", fontFamily: "inherit", fontSize: "inherit", fontWeight: 800, cursor: "pointer",
                    // Téléphone : cible assez grande pour le doigt.
                    ...(isMobileFiche ? { minHeight: 40, padding: "0 10px 0 0" } : null),
                  }}>
                    <Icon as={ArrowLeft} size={13}/>
                    {onOuvrirOperation && selectedChantier?.operation_id ? "Retour à l'opération" : "Retour"}
                  </button>
                  <span aria-hidden="true" style={{ color: "rgba(255,255,255,0.5)" }}>·</span>
                  {/* Lot 5 : fil d'Ariane Opérations › Opération › Chantier. */}
                  {(() => {
                    const fa = filArianeChantier(selectedChantier, cvD.operations || []);
                    const lien = (libelle, cible) => onOuvrirOperation
                      ? <button onClick={() => onOuvrirOperation(cible)} style={{ border: "none", background: "none", padding: 0, color: "rgba(255,255,255,0.85)", fontFamily: "inherit", fontSize: "inherit", fontWeight: 700, cursor: "pointer", textDecoration: "underline", textUnderlineOffset: 2, ...cibleDoigt }}>{libelle}</button>
                      : <span>{libelle}</span>;
                    return (
                      <nav aria-label="Fil d'Ariane" style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                        {lien("Opérations", null)}{sep}
                        {!cvD.charge ? <span>…</span>
                          : fa.operationConnue ? lien(fa.operationNom, fa.operationId)
                          : <span style={{ color: ROUGE_HERO, fontWeight: 700 }}>{fa.operationNom}</span>}
                        {sep}<span style={{ color: "rgba(255,255,255,0.85)", fontWeight: 600 }}>{fa.chantierNom}</span>
                      </nav>
                    );
                  })()}
                </span>
              }
              title={
                <h1 style={{ fontSize: "inherit", fontWeight: 800, color: "#fff", letterSpacing: -0.4, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: isMobileFiche ? "normal" : "nowrap" }}>{selectedChantier?.nom || "Chantier"}</h1>
              }
              right={isMobileFiche ? null : <div style={{ flexShrink: 0 }}>{actions}</div>}>
              <div style={{ display: "flex", gap: "6px 10px", alignItems: "center", marginTop: 8, flexWrap: "wrap", fontSize: 12.5, color: HERO.sous }}>
                {/* Sélecteur de statut — toujours présent (même sans phasage) */}
                <button
                  onClick={basculerStatut}
                  title="Changer le statut"
                  aria-haspopup={setChantiers ? "menu" : undefined} aria-expanded={setChantiers ? statutMenuOpen : undefined}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    background: "rgba(255,255,255,0.92)", border: "none", padding: 2, borderRadius: RADIUS.pill,
                    cursor: setChantiers ? "pointer" : "default",
                    fontFamily: "inherit",
                    ...(isMobileFiche ? { minHeight: 40, padding: "4px 6px" } : null),
                  }}>
                  <StatutBadge statut={getStatut(selectedChantier, selectedPhasage)}/>
                  {setChantiers && (
                    <Icon as={ChevronDown} size={12} color="#475569" style={{ marginRight: 4 }}/>
                  )}
                </button>
                {statutMenuOpen && setChantiers && !estChantierPerdu(selectedChantier) && (
                  <>
                    <div onClick={() => setStatutMenuOpen(false)}
                      style={{ position: "fixed", inset: 0, zIndex: 100 }}/>
                    <div role="menu" style={{
                      position: "fixed", top: statutMenuPos?.top ?? 120, left: statutMenuPos?.left ?? 24, zIndex: 101,
                      background: surface, border: `1px solid ${border}`,
                      borderRadius: RADIUS.md, boxShadow: "0 12px 32px rgba(0,0,0,0.4)",
                      padding: 6, minWidth: 160,
                      display: "flex", flexDirection: "column", gap: 2,
                    }}>
                      {/* « Perdu » ne s'obtient que par le bouton « Marquer perdu » (motif obligatoire). */}
                      {STATUTS_CHOIX_MANUEL.map(s => {
                        const def = STATUTS[s];
                        const isCur = getStatut(selectedChantier, selectedPhasage) === s;
                        return (
                          <button key={s} role="menuitem" onClick={() => changerStatutChantier(s)} style={{
                            display: "flex", alignItems: "center", gap: 8,
                            padding: "7px 10px", borderRadius: RADIUS.sm, border: "none",
                            ...(isMobileFiche ? { minHeight: 44 } : null),
                            background: isCur ? def.bg : "transparent",
                            color: isCur ? def.color : text,
                            fontSize: FONT.sm.size, fontWeight: 600, textAlign: "left",
                            cursor: "pointer", fontFamily: "inherit",
                          }}
                            onMouseEnter={e => { if (!isCur) e.currentTarget.style.background = "rgba(128,128,128,0.08)"; }}
                            onMouseLeave={e => { if (!isCur) e.currentTarget.style.background = "transparent"; }}>
                            <span style={{ width: 8, height: 8, borderRadius: "50%", background: def.color, flexShrink: 0 }}/>
                            {def.label}
                            {isCur && <Icon as={Check} size={12} style={{ marginLeft: "auto" }}/>}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
                {/* Lot 2 : « Marquer perdu » (chantier À l'étude) / « Annuler perdu ». */}
                {setChantiers && peutMarquerPerdu(selectedChantier).ok && (
                  <button onClick={() => setModalePerte("perdu")} title="Affaire non signée : motif obligatoire, arrête toutes les relances"
                    style={petitBtnHero(ROUGE_HERO)}>
                    Marquer perdu
                  </button>
                )}
                {setChantiers && estChantierPerdu(selectedChantier) && (
                  <button onClick={() => setModalePerte("annuler")} title="Remettre le chantier à l'étude (la perte reste dans l'historique)"
                    style={petitBtnHero(HERO.sous)}>
                    Annuler « perdu »
                  </button>
                )}
                {estChantierPerdu(selectedChantier) && <ResumePerte chantier={selectedChantier} T={{ ...T, textSub: HERO.sous, textMuted: HERO.libelle }}/>}
                {selectedPhasage ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <Icon as={ClipboardList} size={13} style={{ color: HERO.libelle }}/>
                    <span>{selectedPhasage.chantier_nom}</span>
                    {selectedPhasage.updated_at && (
                      <span style={{ color: HERO.libelle }}>
                        · Phasage maj {new Date(selectedPhasage.updated_at).toLocaleDateString("fr-FR")}
                      </span>
                    )}
                  </span>
                ) : (
                  <span style={{ color: ORANGE_HERO, fontStyle: "italic", fontWeight: 600 }}>Aucun phasage trouvé pour ce chantier</span>
                )}
                {/* Chantiers sous-traités (tâche 2) : rien pour un chantier interne. */}
                <IndicateurSousTraite chantier={selectedChantier}/>
                {/* Avenants en branche (tâche 4) : « Avenant n de <chantier initial> ». */}
                <MentionAvenantFiche mention={mentionAvenantFiche} onOuvrir={ouvrirFicheChantier}/>
              </div>
              {isMobileFiche && <div style={{ marginTop: 12 }}>{actions}</div>}
              <div className="pchan-tuiles" data-fiche-bandeau style={{ marginTop: 14, display: "grid", gridTemplateColumns: isMobileFiche ? "1fr 1fr" : "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                {tuiles.map((t) => (
                  <HeroTuile key={t.cle} data-fiche-tuile={t.cle}
                    onClick={() => setOngletFiche(t.onglet)} title={`Ouvrir l'onglet ${NOM_ONGLET[t.onglet] || t.onglet}`}
                    aria-current={ongletFiche === t.onglet ? "true" : undefined}
                    icone={ICONE_TUILE[t.cle] || Gauge} couleurIcone={acc.accent} libelle={t.libelle}
                    valeur={t.sommets ? (
                      /* QCD : les trois sommets, comme le bloc Pilotage QCD. */
                      <span aria-label={t.valeur} style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                        {t.sommets.map((x) => {
                          const c = (QCD_COULEURS[x.statut] || QCD_COULEURS.gris).color;
                          return (
                            <span key={x.id} style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                              <StatusDot color={c} size={8}/>
                              <span style={{ fontSize: 12.5, fontWeight: 800, color: HERO.libelle, width: 12, flexShrink: 0 }}>{x.lettre}</span>
                              <span style={{ fontSize: 12.5, fontWeight: 800, color: couleurLisibleBandeau(c), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {x.libelle}{x.force ? " (forcé)" : ""}
                              </span>
                            </span>
                          );
                        })}
                      </span>
                    ) : t.valeur}
                    couleurValeur={t.sommets ? undefined : (COULEUR_TON[t.tonValeur] || "#fff")}
                    valeurStyle={t.sommets ? { fontSize: 12.5, letterSpacing: 0 } : { fontSize: isMobileFiche ? 16 : 18, letterSpacing: -0.3, minWidth: 0, overflowWrap: "anywhere" }}
                    barre={t.barre} couleurBarre={acc.accent}
                    sous={t.sous || null} couleurSousTexte={COULEUR_TON[t.tonSous]}
                    style={{ gap: 4, ...(ongletFiche === t.onglet ? { borderColor: "rgba(255,255,255,0.32)" } : {}) }}/>
                ))}
              </div>
            </MobileHero>
          );
        })()}
        {/* ── Avenants de ce chantier initial (tâches 4 et 5) : liste, liens vers
             chaque fiche, chiffres « avenants compris » (somme des chiffres de
             chaque fiche). Rien pour un devis classique sans avenant. ── */}
        <BlocAvenantsFiche avenants={avenantsFiche} chiffres={chiffresAvenantsCompris} onOuvrir={ouvrirFicheChantier}
          statutDe={(c) => <StatutBadge statut={getStatut(c, trouverPhasage(phasages, c))}/>}
          eur={fmt} T={T} acc={acc} carte={carteFiche} titre={sectionTitle}/>
        {/* Modales « Marquer perdu » / « Annuler perdu » (ouvertes depuis le bandeau). */}
        {modalePerte === "perdu" && <MarquerPerduModal T={T} chantier={selectedChantier} onClose={() => setModalePerte(null)} onValider={marquerPerdu}/>}
        {modalePerte === "annuler" && <AnnulerPerteModal T={T} chantier={selectedChantier} onClose={() => setModalePerte(null)} onValider={annulerPerte}/>}
        {/* ── Fiche sécurité (tâche 7) : état, alerte, historique ── */}
        {selectedChantier && (
          <BandeauFicheSecurite T={T} acc={acc} chantier={selectedChantier}
            fiche={ficheSecSel.ligne} lecture={ficheSecSel.lecture} message={messageSec}
            peutCreer={!!setChantiers && peutCreerFiche({ chantier: selectedChantier, fiche: ficheSecSel.ligne, lecture: ficheSecSel.lecture })}
            operationChargee={!!operationSel}
            onOuvrir={() => setFicheSecOuverte(true)} onCreer={creerFicheSec}
            onVerrouiller={setChantiers ? verrouillerFicheSec : null}
            onRecharger={() => setRechargeFicheSec(n => n + 1)} rechargeHistorique={rechargeHistoSec}/>
        )}
        {modaleDemarrage && selectedChantier && (
          <ModaleDemarrageBloque T={T} acc={acc} chantier={selectedChantier} decision={modaleDemarrage.decision}
            estAdmin={estAdminSec} operationChargee={!!operationSel}
            onOuvrirFiche={async () => { const d = modaleDemarrage.decision; setModaleDemarrage(null); if (d.creerFiche) await creerFicheSec(); else setFicheSecOuverte(true); }}
            onForcer={forcerDemarrageChantier} onClose={() => setModaleDemarrage(null)}/>
        )}
        {ficheSecOuverte && selectedChantier && operationSel && (
          <FicheSecuriteChantier T={T} acc={acc} op={operationSel} chantier={selectedChantier} profil={profil}
            onClose={() => { setFicheSecOuverte(false); apresActionSec(); }}/>
        )}

        {/* Modales ouvertes depuis le Tableau de bord (frise, avancement) :
            rendues hors des onglets pour rester ouvertes quel que soit l'onglet. */}
        {/* Modale d'envoi d'un document d'étape par email */}
        {envoiPJ && (
          <ModaleEnvoiDocument envoi={envoiPJ} chantierNom={selectedChantier?.nom || ""}
            auteur={auteurCV} T={T} onClose={() => setEnvoiPJ(null)}/>
        )}

        {/* Modale liaison phasage */}
        {showLierPhasage && (
          <div className="fenetre-mobile-fond" style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.75)", zIndex:800, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={()=>setShowLierPhasage(false)}>
            <div className="fenetre-mobile fo-fenetre" style={{ background:surface, border:`1px solid ${border}`, borderRadius:RADIUS.xl, width:"100%", maxWidth:560, maxHeight:"80vh", display:"flex", flexDirection:"column", boxShadow:"0 24px 60px rgba(0,0,0,0.6)" }} onClick={e=>e.stopPropagation()}>
              <div style={{ padding:"16px 20px 12px", borderBottom:`1px solid ${border}`, flexShrink:0, display:"flex", alignItems:"center", gap:10 }}>
                <Icon as={Link2} size={16} color={acc.accent}/>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:FONT.md.size, fontWeight:800, color:text, letterSpacing:-.2 }}>
                    Lier un phasage existant
                  </div>
                  <div style={{ fontSize:FONT.xs.size + 1, color:textMuted, marginTop:3 }}>
                    À <span style={{color:acc.accent, fontWeight:600}}>{selectedChantier?.nom}</span>
                  </div>
                </div>
                <button className="pchan-tactile" onClick={()=>setShowLierPhasage(false)} title="Fermer" style={{
                  background:"transparent", border:"none", color:textMuted,
                  cursor:"pointer", padding:4, borderRadius:RADIUS.sm,
                  display:"inline-flex", alignItems:"center",
                }}>
                  <Icon as={X} size={18}/>
                </button>
              </div>
              <div style={{ flex:1, overflowY:"auto", padding:"12px 16px" }}>
                {phasages.length === 0 ? (
                  <div style={{ textAlign:"center", padding:40, color:textMuted, opacity:.65, fontSize:FONT.sm.size }}>
                    Aucun phasage n'existe encore. Créez-en un depuis la page Phasage.
                  </div>
                ) : (
                  phasages.map(p => {
                    const dejaChantier = chantiers.find(c => c.id === p.chantier_id);
                    return (
                      <div key={p.id} style={{
                        display:"flex", alignItems:"center", gap:12,
                        padding:"11px 14px", borderRadius:RADIUS.md, marginBottom:8,
                        background:card, border:`1px solid ${border}`,
                      }}>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontSize:FONT.sm.size + 1, fontWeight:700, color:text, marginBottom:2 }}>
                            {p.chantier_nom || "(sans nom)"}
                          </div>
                          <div style={{ fontSize:FONT.xs.size + 1, color:textMuted }}>
                            chantier_id: <code style={{ background:"rgba(255,255,255,0.06)", padding:"1px 5px", borderRadius:3, fontSize:FONT.xs.size }}>{p.chantier_id || "—"}</code>
                          </div>
                          {dejaChantier && dejaChantier.id !== selected && (
                            <div style={{
                              display:"inline-block", marginTop:4,
                              fontSize:FONT.xs.size, color:"#f97316",
                              background:"rgba(249,115,22,0.12)", border:"1px solid rgba(249,115,22,0.3)",
                              borderRadius:RADIUS.sm, padding:"1px 6px", fontWeight:600,
                            }}>
                              Actuellement lié à : {dejaChantier.nom}
                            </div>
                          )}
                        </div>
                        <button className="pchan-tactile" onClick={()=>lierPhasage(p.id)} style={{
                          display:"inline-flex", alignItems:"center", gap:5,
                          flexShrink:0, padding:"6px 12px", borderRadius:RADIUS.md, border:"none",
                          background:acc.accent, color:acc.onAccent,
                          fontSize:FONT.xs.size + 1, fontWeight:700,
                          cursor:"pointer", fontFamily:"inherit",
                        }}>
                          <Icon as={Check} size={11}/>
                          Lier
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              <div style={{ padding:"10px 18px", borderTop:`1px solid ${border}`, display:"flex", justifyContent:"flex-end", flexShrink:0 }}>
                <button className="pchan-tactile" onClick={()=>setShowLierPhasage(false)} style={{
                  padding:"7px 16px", borderRadius:RADIUS.md, border:`1px solid ${border}`,
                  background:"transparent", color:textSub,
                  cursor:"pointer", fontFamily:"inherit",
                  fontSize:FONT.sm.size, fontWeight: 600,
                }}>Fermer</button>
              </div>
            </div>
          </div>
        )}

        {/* ── Menu horizontal (projet refonte-page-operation-fiche-chantier, tâche 7) :
            même composant et même ordre que la page Opération. Remplace les
            anciens onglets « Aperçu / Finances / Suivi » réservés au téléphone ;
            sur téléphone, la barre défile de côté. L'en-tête, le bandeau de la
            fiche sécurité et ses modales restent au-dessus, visibles partout. ── */}
        {/* Mobile (12/12/2026) : repère de position, puis barre d'onglets
            collée en haut de l'écran pendant le défilement (téléphone). */}
        {isMobileFiche && <div ref={defilementFiche.refRepereOnglets} aria-hidden="true" style={{ marginBottom: -18 }}/>}
        <div data-mobile-onglets-colles={isMobileFiche ? "oui" : undefined} style={styleBarreOngletsCollee(isMobileFiche, bg, 12)}>
        <MenuOngletsHorizontal T={T} acc={acc} actif={ongletFiche} onChange={setOngletFiche}
          ariaLabel={`Sections de la fiche chantier ${selectedChantier?.nom || ""}`}
          onglets={ONGLETS_FICHE_CHANTIER.map(o => ({ ...o, icone: ICONES_ONGLETS_FICHE[o.id] }))}
          style={{ marginBottom: 0 }}/>
        </div>

        <div role="tabpanel" aria-labelledby={`onglet-${ongletFiche}`} style={{ display: "flex", flexDirection: "column", gap: 24, minWidth: 0 }}>
        {/* ════ Onglet Tableau de bord : 1. Cycle de vie → 2. QCD → 3. Photo et
             avancement → 4. Localisation et notes (+ check-list) ════ */}
        {ongletFiche === "tableau-de-bord" && (<>
        {/* ── 1. Frise du cycle de vie (Point 2a) : en tête du Tableau de bord ── */}
        <FriseCycleVie cv={cv} cvCtx={cvCtx} chronoGroupes={chronoGroupesSelected} statsGroupes={statsGroupesSelected}
          etapesFacturation={etapesFacturationTravaux(etatFact)}
          peutModifier={!!(cvD.charge && !cvD.erreur)} role={profil?.role || "commercial"} onDeclarer={declarerPhaseCV}
          enrichirEtape={enrichirEtapeCV} anciennesPieces={anciennesPiecesCV}
          erreurChargement={cvD.charge ? cvD.erreur : null}
          actionsEtape={{
            onValider: validerEtapeCV,
            onDevalider: devaliderEtapeCV,
            onDepartager: departagerEtapeCV,
            onAjouterPJ: ajouterPieceJointeCV,
            onSupprimerPJ: supprimerPieceJointeCV,
            onAjouterJournal: ajouterJournalCV,
            onOuvrirPJ: ouvrirPieceJointeCV,
            onEnvoyerPJ: (etape, pj) => setEnvoiPJ({ pj, etapeNom: etape.nom }),
          }} T={T}/>

        {/* ── 2. Bandeau QCD (Point 2a) : santé du chantier, juste sous la frise
            du cycle de vie (ordre du Tableau de bord voulu par François) ── */}
        <BandeauQCD qcd={qcd} overrides={qcdOverrides} sansPhasage={!selectedPhasage}
          peutForcer={!!selectedPhasage} onForcer={forcerSommetQCD} onRetourAuto={retourAutoSommetQCD} T={T}/>

        {/* ── 3. Photo et avancement ── */}
        <div className="ch-content-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 16 }}>
          <div style={carteFiche}>
            <div style={sectionTitle}>
              <Icon as={Camera} size={13}/> Photo du bâtiment
            </div>
            <div className="ch-photo-upload" style={{
              height: 220, borderRadius: 12, overflow: "hidden", position: "relative",
              border: `2px dashed ${border}`, cursor: "pointer", transition: "all .18s",
              background: "rgba(128,128,128,0.08)",
            }} onClick={() => fileInputRef.current?.click()}>
              {photoMap[selected] ? (
                <>
                  <img src={photoMap[selected]} alt="Bâtiment" style={{ width: "100%", height: "100%", objectFit: "cover" }}/>
                  <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: "10px 14px", background: "linear-gradient(transparent, rgba(0,0,0,0.6))", display: "flex", justifyContent: "flex-end" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size + 1, color: "rgba(255,255,255,0.85)", fontWeight: 600 }}>
                      <Icon as={Pencil} size={11}/>
                      Modifier
                    </span>
                  </div>
                </>
              ) : (
                <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: textMuted }}>
                  {uploading ? (
                    <>
                      <Icon as={Camera} size={32} strokeWidth={1.5}/>
                      <span style={{ fontSize: FONT.sm.size }}>Upload en cours…</span>
                    </>
                  ) : (
                    <>
                      <Icon as={Camera} size={36} strokeWidth={1.5} style={{ opacity: .5 }}/>
                      <span style={{ fontSize: FONT.sm.size }}>{isMobileFiche ? "Toucher pour ajouter une photo" : "Cliquer pour ajouter une photo"}</span>
                      <span style={{ fontSize: FONT.xs.size, opacity: .55 }}>JPG, PNG, WEBP</span>
                    </>
                  )}
                </div>
              )}
            </div>
            <input ref={fileInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handlePhotoUpload(e, selected)}/>
          </div>

          <div style={{ ...carteFiche, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ ...sectionTitle, marginBottom: 0 }}>
              <Icon as={TrendingUp} size={13}/> Avancement global
            </div>
            {selectedPhasage ? (
              <div className="ch-avancement" style={{ display: "flex", alignItems: "flex-start", gap: 20 }}>
                <AvancementCircle value={avancement} accent={acc.accent}/>
                <div style={{ flex: 1 }}>
                  {(() => {
                    // Détail de l'avancement : par OUVRAGE en V2 (source de vérité
                    // ouvrages[].taches), par PHASE en repli legacy V1.
                    const ouvragesV2 = selectedPhasage.ouvrages || [];
                    const hasV2 = ouvragesV2.length > 0;
                    // Avancement pondéré (heures_estimees, repli moyenne simple) d'un
                    // jeu de tâches — cohérent avec calcAvancementPondere.
                    const avPondere = (taches) => {
                      if (!taches.length) return 0;
                      const totalHE = taches.reduce((s, t) => s + (parseFloat(t.heures_estimees) || 0), 0);
                      return totalHE > 0
                        ? Math.round(taches.reduce((s, t) => s + ((parseFloat(t.avancement)||0)*(parseFloat(t.heures_estimees)||0)),0)/totalHE)
                        : Math.round(taches.reduce((s, t) => s + (parseFloat(t.avancement)||0), 0) / taches.length);
                    };
                    const rows = hasV2
                      ? ouvragesV2
                          .filter(o => (o.taches || []).length > 0)
                          .map(o => ({ id: o.id, label: libelleOuvrage(o) || "(sans nom)", couleur: acc.accent, av: cfAvancementOuvrage(o) }))
                      : PHASES.map(ph => {
                          const taches = selectedPhasage.plan_travaux?.[ph.id] || [];
                          if (taches.length === 0) return null;
                          return { id: ph.id, label: ph.label, couleur: ph.couleur, av: avPondere(taches) };
                        }).filter(Boolean);
                    return (
                      <>
                        <div style={{ fontSize: FONT.sm.size, color: textMuted, marginBottom: 8 }}>
                          {hasV2 ? "Détail par ouvrage" : "Détail par phase"}
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 170, overflowY: "auto" }}>
                          {rows.map(r => (
                            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <div style={{ width: 8, height: 8, borderRadius: "50%", background: r.couleur, flexShrink: 0 }}/>
                              <span title={r.label} style={{ fontSize: FONT.xs.size + 1, color: textMuted, flex: "0 0 220px", maxWidth: "45%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
                              <div style={{ flex: 1, minWidth: 0 }}><ProgressBar value={r.av} color={r.couleur} height={5}/></div>
                              <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: text, minWidth: 32, textAlign: "right" }}>{r.av}%</span>
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            ) : (
              <div style={{
                padding: "24px 24px 20px", textAlign: "center", color: textMuted, fontSize: FONT.sm.size,
                background: card, borderRadius: RADIUS.lg, border: `1px solid ${border}`,
              }}>
                <Icon as={ClipboardList} size={28} strokeWidth={1.5} style={{ opacity: .4, marginBottom: 8 }}/>
                <div style={{ color: text, fontWeight: 600, marginBottom: 4 }}>Aucun phasage lié à ce chantier</div>
                <div style={{ opacity: .65, fontSize: FONT.xs.size + 1, marginBottom: 14 }}>
                  Soit le phasage existe déjà mais n'est pas lié, soit il faut le créer depuis la page Phasage.
                </div>
                {phasages.length > 0 && (
                  <button className="pchan-tactile" onClick={() => setShowLierPhasage(true)} style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "7px 14px", borderRadius: RADIUS.md, border: `1px solid ${acc.border}`,
                    background: acc.bg10, color: acc.accent,
                    fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700,
                    cursor: "pointer",
                  }}>
                    <Icon as={Link2} size={12}/>
                    Lier un phasage existant
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── 4. Localisation (adresse + carte + street view) et notes ── */}
        <div style={carteFiche}>
          <div style={sectionTitle}>
            <Icon as={MapPin} size={13}/> Localisation
          </div>
          <div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <input
                value={adresseDraft}
                onChange={e => setAdresseDraft(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleSaveAdresse(); }}
                placeholder="Ex : 10 rue de la Paix, 75002 Paris"
                style={{
                  flex: 1, minWidth: 200,
                  padding: "9px 12px 9px 32px",
                  borderRadius: RADIUS.md,
                  border: `1px solid ${border}`,
                  background: T?.inputBg || card, color: text,
                  fontFamily: "inherit", fontSize: FONT.base.size,
                  outline: "none",
                  backgroundImage: "none",
                  position: "relative",
                }}
              />
              <button className="pchan-tactile" onClick={handleSaveAdresse} disabled={!adresseDraft.trim() || adresseSaving} style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                padding: "9px 16px",
                borderRadius: RADIUS.md, border: "none",
                background: !adresseDraft.trim() || adresseSaving ? textMuted : acc.accent,
                color: acc.onAccent, fontFamily: "inherit",
                fontSize: FONT.sm.size, fontWeight: 800,
                cursor: !adresseDraft.trim() || adresseSaving ? "not-allowed" : "pointer",
              }}>
                <Icon as={Search} size={13}/>
                {adresseSaving ? "Recherche…" : adresseGeo ? "Mettre à jour" : "Localiser"}
              </button>
              {adresseGeo && (
                <button className="pchan-tactile" onClick={handleRemoveAdresse} title="Retirer l'adresse" style={{
                  display: "inline-flex", alignItems: "center",
                  padding: "9px 11px",
                  borderRadius: RADIUS.md, border: `1px solid ${border}`,
                  background: "transparent", color: "#e15a5a",
                  cursor: "pointer", fontFamily: "inherit",
                }}>
                  <Icon as={X} size={13}/>
                </button>
              )}
            </div>
            {adresseError && (
              <div style={{
                marginTop: 10, padding: "6px 12px", borderRadius: RADIUS.md,
                background: "rgba(225,90,90,0.10)", color: "#e15a5a",
                fontSize: FONT.xs.size + 1, fontWeight: 600,
              }}>{adresseError}</div>
            )}

            {adresseGeo && (
              /* Carte + Street View : composant partagé avec la page Opération. */
              <CarteLocalisation T={T} acc={acc} lat={adresseGeo.lat} lon={adresseGeo.lon}/>
            )}
            {!adresseGeo && (
              <div style={{
                marginTop: 12, fontSize: FONT.xs.size + 1, color: textMuted, opacity: .7,
              }}>
                Saisissez l'adresse du chantier pour afficher la carte et le Street View.
              </div>
            )}
          </div>
        </div>

        {/* ── Devis classique ou avenant (avenants en branche, tâche 2) :
             rattacher ce chantier à un chantier initial de la même opération,
             ou le détacher. Mêmes règles que la base (avenants.mjs). ── */}
        {selectedChantier && (
          <BlocAvenantChantier key={`avenant-${selectedChantier.id}`} chantier={selectedChantier} chantiers={chantiers} T={T} acc={acc}
            carte={carteFiche} titre={sectionTitle}
            onEnregistrer={setChantiers && saveConfig ? (champs) => enregistrerExecutionChantier(selectedChantier.id, champs) : null}/>
        )}

        {/* ── Exécution (projet Chantiers sous-traités, tâche 2) : Interne ou
             Sous-traité, sous-traitant, montant HT du contrat, dates
             d'intervention. Aucun chiffre de la fiche ne le lit encore. ── */}
        {selectedChantier && (
          <BlocExecutionChantier key={selectedChantier.id} chantier={selectedChantier} T={T} acc={acc}
            auteur={profil?.nom || null} carte={carteFiche} titre={sectionTitle}
            onEnregistrer={setChantiers && saveConfig ? (champs) => enregistrerExecutionChantier(selectedChantier.id, champs) : null}/>
        )}

        {/* ── Profero Énergie (tâche 1) : case « Chantier clim — Profero
             Énergie » (colonne chantiers.est_clim). Cocher / décocher fait passer
             le chantier d'un espace à l'autre (tâche 3). ── */}
        {selectedChantier && (
          <BlocClimChantier key={`clim-${selectedChantier.id}`} chantier={selectedChantier} T={T}
            carte={carteFiche} titre={sectionTitle}
            onEnregistrer={setChantiers && saveConfig ? (champs) => enregistrerExecutionChantier(selectedChantier.id, champs) : null}/>
        )}

        {/* ── Profero Énergie (tâches 4 et 5) : fiches de mise en service clim
             (table chantier_mises_en_service_clim), chantier clim seulement.
             Brouillon, signature du client, fiche figée, PDF. ── */}
        {selectedChantier && selectedChantier.est_clim === true && (
          <BlocMiseEnServiceClim key={`mes-clim-${selectedChantier.id}`} chantier={selectedChantier} T={T} acc={acc}
            auteur={profil?.nom || null} carte={carteFiche} titre={sectionTitle} operation={operationSel}
            peutEnregistrer={!!(setChantiers && saveConfig)}/>
        )}

        {/* ── Envois du sous-traitant (tâche 13) : comptes rendus, photos, documents.
             Chantier sous-traité seulement ; lecture seule. ── */}
        {selectedChantier && (
          <EnvoisSousTraitantChantier key={`envois-${selectedChantier.id}`} chantier={selectedChantier} T={T} carte={carteFiche} titre={sectionTitle}/>
        )}

        {/* ── Section : Notes du chantier ── */}
        <div style={carteFiche}>
          <div style={sectionTitle}>
            <Icon as={StickyNote} size={13}/> Notes du chantier
          </div>
          <NotesChantier chantierId={selected} T={T} accent={acc.accent}/>
        </div>

        {/* ── Check-list : to-do de Notes & To-do rattachées à ce chantier (même
             composant que la page Opération). Réservée aux profils qui ont la
             page Notes & To-do (peutVoirTodos, App.jsx) : aucun droit nouveau. ── */}
        {selectedChantier && (
          <ChecklistTodosChantiers key={selectedChantier.id} T={T} acc={acc}
            chantiers={[{ id: selectedChantier.id, nom: selectedChantier.nom }]} portee="chantier"
            peutVoirTodos={peutVoirTodos} profil={profil}/>
        )}

        {/* ── Section : Notes du terrain (mémos et notes partagés par les
             ouvriers) — MÊME composant que la page « Notes des ouvriers »,
             chantier imposé. Les notes privées n'y sont jamais. */}
        {/* Tâche 11 : section repliable (secondaire), ouverte par défaut sur ordinateur. */}
        <MobileSection T={T} accent={acc.accent} icon={HardHat} title="Notes du terrain (ouvriers)" defaultOpen={!isMobileFiche}>
          <PageNotesOuvriers T={T} branch={branch} chantiers={chantiers} chantierId={selected}/>
        </MobileSection>

        </>)}

        {/* ════ Onglet Facturation : le bloc Facturation client, tel quel ════ */}
        {ongletFiche === "facturation" && (<>
        {/* ── Facturation client : échéancier du contrat, import des factures
            (lecture automatique du montant) et encaissements. Les échéances
            cochent elles-mêmes la frise du Tableau de bord. ── */}
        {selectedPhasage && erreurFactures && (
          <div role="alert" style={{ background: "rgba(225,90,90,0.10)", border: "1px solid rgba(225,90,90,0.4)", borderRadius: RADIUS.xl, padding: "14px 18px", color: "#e15a5a", fontSize: FONT.sm.size, display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
            <Icon as={AlertTriangle} size={15} style={{ flexShrink: 0, marginTop: 2 }}/>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              <strong>Facturation illisible</strong> : la lecture des factures de ce chantier a échoué ({erreurFactures}).
              Les montants ne sont pas affichés plutôt que d'afficher des zéros ; aucune facture n'a été perdue.
            </div>
            <button type="button" onClick={rechargerFactures}
              style={{ padding: "6px 12px", borderRadius: RADIUS.md, border: "1px solid rgba(225,90,90,0.5)", background: "transparent", color: "#e15a5a", fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer" }}>
              Réessayer
            </button>
          </div>
        )}
        {selectedPhasage && !erreurFactures && (
          <FacturationChantier T={T} chantierId={cvChantierId} phasageId={selectedPhasage.id} lecture={lectureFact}
            etat={etatFact} echeancier={echeancierChantier.lignes} echeancierSurcharge={echeancierChantier.surcharge}
            montantRef={montantRefFact} factures={facturesClient} chantiers={chantiers}
            peutModifier auteur={auteurCV}
            onRefresh={rechargerFactures} onSaveMeta={saveMetaPhasage}/>
        )}

        {!selectedPhasage && (
          <div style={{ ...carteFiche, borderStyle: "dashed", display: "flex", gap: 10, alignItems: "flex-start", color: textSub, fontSize: FONT.sm.size, lineHeight: 1.5 }}>
            <Icon as={Info} size={15} style={{ flexShrink: 0, marginTop: 2, color: textMuted }}/>
            <span>Facturation indisponible : aucun phasage n'est lié à ce chantier. L'échéancier et les factures client
            se gèrent à partir du phasage — liez-en un depuis le Tableau de bord (« Lier un phasage existant ») ou créez-le dans la page Phasage.</span>
          </div>
        )}

        </>)}

        {/* ════ Onglet Financier (tâche 8) : de haut en bas, 1) chiffres clés,
             2) diagramme, 3) détails, 4) référence figée ════ */}
        {ongletFiche === "financier" && (<>
        {/* ── 1. Chiffres clés (tâche 8) : 4 cartes + « Voir le détail des chiffres »,
             même modèle que la page Opération et le Phasage (ficheFinancierKpi.mjs).
             Chaque valeur reprend EXACTEMENT l'expression d'avant (cartes « Finances
             du chantier », totaux du budget prévisionnel, total des heures par
             ouvrage) : aucun montant n'est recalculé. ── */}
        {finances && finances.prixVendu > 0 && (() => {
          const icoNeutre = textMuted;
          const driftH = totalHeures.vendues > 0 ? (totalHeures.reelles / totalHeures.vendues) * 100 : null;
          const colH = driftH == null ? null : driftH > 120 ? "#ef4444" : driftH > 100 ? "#f59e0b" : "#22c55e";
          const sousHeures = `${fmtH(totalHeures.reelles)}h réelles / ${fmtH(totalHeures.vendues)}h prévues${totalHeures.horsDevis > 0 ? ` + ${fmtH(totalHeures.horsDevis)}h hors devis` : ""}`;
          // Chantier sous-traité (tâche 5) : marge prévue, probable et heures
          // lues dans le module (Donnee de computeChantierFinance), jamais 0 €.
          const stFiche = finances.fin?.sousTraitance || null;
          const margePrevRens = stFiche ? finances.fin.margePrev.renseigne : !!budgetChantier && budgetChantier.prixVendu > 0;
          const margePrevValeur = stFiche ? finances.fin.brut.margePrevChantier : budgetChantier?.margePrev;
          const margePrevTexte = stFiche ? finances.fin.margePrev.valeurTexte : margePrevRens ? fmt(budgetChantier.margePrev) : "—";
          const margeProbTexte = stFiche ? finances.fin.margeProbable.valeurTexte : fmt(finances.margeProbable);
          const couleurMargeAv = finances.marge >= 0 ? "#22c55e" : "#e15a5a";
          const cartes = {
            venduHT: (
              <KpiCard T={T} icon={Banknote} iconColor={icoNeutre} bold
                label={finances.fin ? "Vendu HT" : "Prix marché HT"}
                value={fmt(finances.prixVendu)}
                sub={finances.fin ? "Somme des ouvrages" : "Vendu au client"}/>
            ),
            margePrev: (
              <KpiCard T={T} icon={TrendingUp} iconColor={margePrevRens ? (margePrevValeur >= 0 ? "#22c55e" : "#e15a5a") : icoNeutre}
                label="Marge prévisionnelle"
                value={margePrevTexte}
                sub={stFiche ? finances.fin.margePrev.sousLabel : margePrevRens ? `Coût ${fmt(budgetChantier.coutTotalPrev)} vs ${fmt(budgetChantier.prixVendu)}` : "Prix vendu non renseigné dans le phasage"}/>
            ),
            coutMO: (
              <KpiCard T={T} icon={HardHat} iconColor="#60a5fa" label="Coût main d'œuvre"
                value={fmt(finances.coutMO)} sub="Heures réelles"/>
            ),
            coutMat: (
              <KpiCard T={T} icon={Receipt} iconColor="#f59e0b" label="Coût matériaux"
                value={fmt(finances.coutMat)} sub="Matériaux"/>
            ),
            fg: finances.fg > 0 ? (
              <KpiCard T={T} icon={Wallet} iconColor="#a78bfa" label="Frais généraux"
                value={fmt(finances.fg)} sub="Taux × heures réelles"/>
            ) : null,
            budgetRestant: finances.fin ? (
              <KpiCard T={T} icon={Wallet} iconColor={icoNeutre} label="Budget restant"
                value={fmt(finances.budgetRestant)} sub="vendu − coûts engagés · ce n'est pas une marge"/>
            ) : null,
            margeAvancement: (
              <KpiCard T={T} icon={finances.marge >= 0 ? TrendingUp : TrendingDown} iconColor={couleurMargeAv} accent={couleurMargeAv} bold
                label={finances.fin ? "Marge à l'avancement" : "Marge brute"}
                value={fmt(finances.marge)}
                sub={finances.fin
                  ? `${finances.margePct.toFixed(1)}% de la production · probable ${margeProbTexte}${finances.repris ? " · chantier repris" : ""}`
                  : `${finances.margePct.toFixed(1)}% du marché`}/>
            ),
            margeProbable: finances.fin ? (
              <KpiCard T={T} icon={finances.margeProbable >= 0 ? TrendingUp : TrendingDown} iconColor={icoNeutre}
                accent={finances.margeProbable < 0 ? "#e15a5a" : null}
                label="Marge probable" value={margeProbTexte}
                sub={stFiche ? finances.fin.margeProbable.sousLabel : "si on continue au rythme actuel"}/>
            ) : null,
            heures: (
              <KpiCard T={T} icon={Clock} iconColor={colH || icoNeutre} accent={colH}
                label="Total chantier (heures)"
                value={stFiche || driftH == null ? "—" : `${driftH.toFixed(0)}%`}
                sub={stFiche ? `${fmtH(totalHeures.reelles)}h réelles · ${MENTION_HEURES_SOUS_TRAITE}` : driftH == null ? `${sousHeures} · dérive non calculable : aucune heure prévue` : sousHeures}/>
            ),
          };
          return (
            <div style={carteFiche}>
              <div style={sectionTitle}>
                <Icon as={Wallet} size={13}/> Finances du chantier
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {/* Rangée principale : 4 cartes (2 colonnes sur téléphone) */}
                <div className="pchan-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12 }}>
                  {cartes.venduHT}
                  {finances.fin ? cartes.budgetRestant : (
                    <KpiCard T={T} icon={Wallet} iconColor={icoNeutre} label="Budget restant" value="—"
                      sub="non calculable : ancien phasage, sans ouvrages"/>
                  )}
                  <KpiMargePrevueProbable T={T}
                    couleurIcone={margePrevRens ? (margePrevValeur >= 0 ? "#22c55e" : "#e15a5a") : icoNeutre}
                    prevue={{ valeur: margePrevRens ? margePrevValeur : null, renseigne: margePrevRens,
                      texte: margePrevTexte }}
                    probable={{ valeur: finances.fin ? finances.margeProbable : null, renseigne: !!finances.fin && finances.margeProbable != null,
                      texte: finances.fin ? margeProbTexte : "—" }}/>
                  {/* « Heures » = le total des heures par ouvrage (bloc du bas)
                      (mêmes heures, même pourcentage, même couleur). */}
                  <KpiCard T={T} icon={Gauge} iconColor={colH || icoNeutre} accent={colH} label="Heures"
                    value={stFiche || driftH == null ? "—" : `${driftH.toFixed(0)}%`}
                    sub={stFiche ? `${fmtH(totalHeures.reelles)}h réelles · ${MENTION_HEURES_SOUS_TRAITE}` : driftH == null ? `${sousHeures} · dérive non calculable : aucune heure prévue` : sousHeures}/>
                </div>
                {/* Contrôle d'écart : somme des ouvrages vs montant du devis saisi.
                    Un écart signale une donnée à corriger (avenant oublié, ouvrage
                    non chiffré), pas une marge. */}
                {finances.fin?.warnings?.some(w => w.code === "ecart_vendu") && (
                  <div style={{ fontSize: FONT.xs.size + 1, color: "#f5a623", display: "flex", alignItems: "center", gap: 6 }}>
                    <Icon as={Info} size={12}/>
                    {finances.fin.warnings.find(w => w.code === "ecart_vendu").message}
                  </div>
                )}
                {/* Dépliant : tous les chiffres d'avant, rangés en familles */}
                <button type="button" onClick={basculerKpiDetail} aria-expanded={kpiDetailOuvert}
                  style={{
                    alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "4px 10px", borderRadius: RADIUS.sm,
                    border: `1px solid ${border}`, background: card, color: textSub,
                    fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer",
                  }}>
                  <Icon as={kpiDetailOuvert ? ChevronDown : ChevronRight} size={13}/>
                  {kpiDetailOuvert ? "Masquer le détail des chiffres" : "Voir le détail des chiffres"}
                </button>
                {kpiDetailOuvert && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {FAMILLES_DETAIL_FICHE.map((fam) => {
                      const presentes = fam.cartes.filter((c) => cartes[c]);
                      if (presentes.length === 0) return null;
                      return (
                        <div key={fam.cle}>
                          <div style={{ fontSize: FONT.xs.size, fontWeight: 800, color: textMuted, letterSpacing: .6, textTransform: "uppercase", marginBottom: 6 }}>
                            {fam.titre}
                          </div>
                          <div className="pchan-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
                            {presentes.map((c) => <React.Fragment key={c}>{cartes[c]}</React.Fragment>)}
                          </div>
                          {fam.cle === "depense" && (<>
                    {finances.coutTotal > 0 && (
                      <div style={{ marginTop: 12, background: card, border: `1px solid ${border}`, borderRadius: RADIUS.lg, padding: "12px 16px" }}>
                        <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginBottom: 8 }}>Décomposition du coût total ({fmt(finances.coutTotal)})</div>
                        <div style={{ display: "flex", height: 8, borderRadius: 6, overflow: "hidden", gap: 2 }}>
                          <div style={{ flex: finances.coutMO || 0.001, background: "#60a5fa" }}/>
                          <div style={{ flex: finances.coutMat || 0.001, background: "#f59e0b" }}/>
                          {finances.fg > 0 && <div style={{ flex: finances.fg, background: "#a78bfa" }}/>}
                        </div>
                        <div style={{ display: "flex", gap: 16, marginTop: 8, flexWrap: "wrap" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size + 1, color: "#60a5fa", fontWeight: 600 }}>
                            <span style={{ width: 8, height: 8, borderRadius: 2, background: "#60a5fa" }}/>
                            Main d'œuvre {finances.coutTotal > 0 ? `${Math.round((finances.coutMO/finances.coutTotal)*100)}%` : ""}
                          </span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size + 1, color: "#f59e0b", fontWeight: 600 }}>
                            <span style={{ width: 8, height: 8, borderRadius: 2, background: "#f59e0b" }}/>
                            Matériaux {finances.coutTotal > 0 ? `${Math.round((finances.coutMat/finances.coutTotal)*100)}%` : ""}
                          </span>
                          {finances.fg > 0 && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size + 1, color: "#a78bfa", fontWeight: 600 }}>
                              <span style={{ width: 8, height: 8, borderRadius: 2, background: "#a78bfa" }}/>
                              Frais généraux {finances.coutTotal > 0 ? `${Math.round((finances.fg/finances.coutTotal)*100)}%` : ""}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                          </>)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
        {!(finances && finances.prixVendu > 0) && (
          <div style={{ ...carteFiche, borderStyle: "dashed", display: "flex", gap: 10, alignItems: "flex-start", color: textSub, fontSize: FONT.sm.size, lineHeight: 1.5 }}>
            <Icon as={Info} size={15} style={{ flexShrink: 0, marginTop: 2, color: textMuted }}/>
            {!selectedPhasage
              ? "Chiffres indisponibles : aucun phasage n'est lié à ce chantier. Liez-en un depuis le Tableau de bord (« Lier un phasage existant ») ou créez-le dans la page Phasage."
              : "Chiffres indisponibles : le prix de vente n'est pas renseigné dans le phasage de ce chantier (page Phasage)."}
          </div>
        )}

        {/* ── 2. Diagramme financier (la référence figée qui l'accompagne se lit
             en bas de l'onglet, emplacement cibleReferenceFin) ── */}
        <BlocReferenceFinanciere T={T} chantierId={selected} chantierNom={selectedChantier?.nom || ""}
          phasage={phasageAvecCycleVie} finance={finances?.fin || null} auteur={auteurCV}
          cibleReference={cibleReferenceFin} production={productionFiche.production} erreurReleves={productionFiche.erreur}/>

        {/* ── 3. Détails : budget et suivi des coûts, heures par ouvrage ── */}
        {/* ── Section 2bis : Budget prévisionnel & suivi des coûts ── */}
        {selectedPhasage && budgetChantier && (() => {
          const {
            totalHVendues, tauxMoyen, coutMOPrev, coutMOReel, hasV2Budget, lignesMat, totalMatReel, aucunMatPrev,
            totalMatPrev, coutTotalPrev, coutTotalReel, prixVendu, margePrev, margeReel,
          } = budgetChantier;
          const fmtH = (n) => `${(+(parseFloat(n) || 0).toFixed(1))}h`;
          const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : null;

          return (
            /* Tâche 11 : détail repliable (secondaire), ouvert par défaut sur ordinateur. */
            <MobileSection T={T} accent={acc.accent} icon={TrendingUp} title="Budget prévisionnel & suivi des coûts" defaultOpen={!isMobileFiche}>
              <div className="ch-budget-grid" style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 16 }}>
                {/* ── SECTION 1 : Main d'œuvre ── */}
                <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: RADIUS.lg, padding: "14px 16px" }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, color: textMuted, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", marginBottom: 12 }}>
                    <Icon as={HardHat} size={12} color="#60a5fa"/>
                    Main d'œuvre
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>Heures prévues</span>
                      <span style={{ fontSize: FONT.md.size, fontWeight: 800, color: text, fontFamily: "'DM Mono',monospace" }}>{fmtH(totalHVendues)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>
                        Taux MO prévisionnel
                        <span style={{ fontSize: 10, color: textMuted, opacity: .7, marginLeft: 5, fontStyle: "italic" }}>{tauxMOPrev > 0 ? "(réglages)" : `(défaut ${TAUX_MO_PREV_DEFAUT} €/h)`}</span>
                      </span>
                      <span style={{ fontSize: FONT.sm.size + 1, fontWeight: 700, color: text, fontFamily: "'DM Mono',monospace" }}>{tauxMoyen.toFixed(2)} €/h</span>
                    </div>
                    <div style={{ height: 1, background: border, margin: "2px 0" }}/>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>Coût MO prévisionnel</span>
                      <span style={{ fontSize: FONT.md.size, fontWeight: 800, color: "#60a5fa", fontFamily: "'DM Mono',monospace" }}>{fmt(coutMOPrev)}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>Coût MO réel</span>
                      <span style={{ fontSize: FONT.md.size, fontWeight: 800, color: coutMOReel > coutMOPrev && coutMOPrev > 0 ? "#e15a5a" : text, fontFamily: "'DM Mono',monospace" }}>{fmt(coutMOReel)}</span>
                    </div>
                  </div>
                </div>

                {/* ── SECTION 2 : Matériaux ── */}
                <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: RADIUS.lg, padding: "14px 16px" }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, color: textMuted, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", marginBottom: 12 }}>
                    <Icon as={Package} size={12} color="#f59e0b"/>
                    {hasV2Budget ? "Matériaux par ouvrage" : "Matériaux par phase"}
                  </div>

                  {lignesMat.length === 0 || aucunMatPrev ? (
                    <div style={{
                      padding: "20px 14px", textAlign: "center",
                      background: card, borderRadius: RADIUS.md, border: `1px dashed ${border}`,
                      color: textMuted,
                    }}>
                      <Icon as={Package} size={24} strokeWidth={1.5} style={{ opacity: .4, marginBottom: 6 }}/>
                      <div style={{ fontSize: FONT.sm.size, color: text, fontWeight: 600, marginBottom: 3 }}>
                        {hasV2Budget ? "Aucun matériau ni commande" : "Aucun matériau prévisionnel défini"}
                      </div>
                      <div style={{ fontSize: FONT.xs.size + 1, opacity: .8, lineHeight: 1.5 }}>
                        {hasV2Budget
                          ? <>Renseigne les matériaux des ouvrages et les commandes depuis la page <strong style={{ color: text }}>Phasage</strong>.</>
                          : <>Ajoute des matériaux par phase depuis la page <strong style={{ color: text }}>Phasage</strong>.</>}
                      </div>
                    </div>
                  ) : isMobileFiche ? (
                    /* Tâche 11 : sur téléphone, une carte par ligne (mêmes valeurs
                       que les colonnes du tableau). */
                    <div className="ch-budget-mat-cartes" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {lignesMat.map(l => (
                        <div key={l.id} style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                            <span style={{ width: 8, height: 8, borderRadius: "50%", background: l.couleur, flexShrink: 0 }}/>
                            <span style={{ flex: 1, minWidth: 0, fontSize: FONT.sm.size, fontWeight: 700, color: text }}>{l.emoji ? `${l.emoji} ` : ""}{l.label}</span>
                            <span style={{
                              fontSize: 10, fontWeight: 700, letterSpacing: .5, flexShrink: 0,
                              padding: "2px 8px", borderRadius: RADIUS.pill, textTransform: "uppercase",
                              background: l.statutCmd === "commande" ? "rgba(34,197,94,0.15)" : "rgba(245,166,35,0.15)",
                              color:      l.statutCmd === "commande" ? "#22c55e" : "#f59e0b",
                            }}>
                              {l.statutCmd === "commande" ? "Commandé" : "À commander"}
                            </span>
                          </div>
                          {!hasV2Budget && l.matsPrev.length > 0 && (
                            <div style={{ fontSize: FONT.xs.size + 1, color: textSub, lineHeight: 1.5 }}>
                              {l.matsPrev.map(m => `${m.libelle} (${m.quantite}${m.unite ? ` ${m.unite}` : ""})`).join(" · ")}
                            </div>
                          )}
                          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: FONT.xs.size + 1, color: textMuted }}>
                            <span>Prévu HT <strong style={{ color: "#f59e0b", fontFamily: "'DM Mono',monospace" }}>{l.coutPrev > 0 ? fmt(l.coutPrev) : "—"}</strong></span>
                            <span>Réel HT <strong style={{ color: l.coutReel > l.coutPrev && l.coutPrev > 0 ? "#e15a5a" : text, fontFamily: "'DM Mono',monospace" }}>{l.coutReel > 0 ? fmt(l.coutReel) : "—"}</strong></span>
                            {!hasV2Budget && <span>À cmd. avant <strong style={{ color: textSub }}>{fmtDate(l.dateCmd) || "—"}</strong></span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="ch-budget-mat-wrap" style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: hasV2Budget ? 380 : 600 }}>
                        <thead>
                          <tr style={{ borderBottom: `1px solid ${border}` }}>
                            {[
                              { l: hasV2Budget ? "Ouvrage" : "Phase", align: "left", w: 160 },
                              ...(hasV2Budget ? [] : [{ l: "Matériaux prévus", align: "left", w: null }]),
                              { l: "Prévu HT",       align: "right",  w: 90 },
                              { l: "Réel HT",        align: "right",  w: 90 },
                              { l: "Statut",         align: "center", w: 100 },
                              ...(hasV2Budget ? [] : [{ l: "À cmd. avant", align: "center", w: 110 }]),
                            ].map(h => (
                              <th key={h.l} style={{
                                padding: "8px 8px", fontSize: 10, fontWeight: 700, color: textMuted,
                                textTransform: "uppercase", letterSpacing: .8, textAlign: h.align,
                                width: h.w || undefined,
                              }}>{h.l}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {lignesMat.map(l => (
                            <tr key={l.id} style={{ borderBottom: `1px solid ${border}` }}>
                              <td style={{ padding: "8px 8px" }}>
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: l.couleur, flexShrink: 0 }}/>
                                  <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: text }}>{l.emoji ? `${l.emoji} ` : ""}{l.label}</span>
                                </span>
                              </td>
                              {!hasV2Budget && (
                                <td style={{ padding: "8px 8px", fontSize: FONT.xs.size + 1, color: textSub, lineHeight: 1.5 }}>
                                  {l.matsPrev.length === 0 ? (
                                    <span style={{ color: textMuted, fontStyle: "italic" }}>—</span>
                                  ) : (
                                    l.matsPrev.map((m, i) => (
                                      <span key={m.id}>
                                        <span style={{ color: text, fontWeight: 600 }}>{m.libelle}</span>
                                        <span style={{ color: textMuted }}> ({m.quantite}{m.unite ? ` ${m.unite}` : ""})</span>
                                        {i < l.matsPrev.length - 1 && <span style={{ color: textMuted }}> · </span>}
                                      </span>
                                    ))
                                  )}
                                </td>
                              )}
                              <td style={{ padding: "8px 8px", textAlign: "right", fontSize: FONT.sm.size, fontWeight: 700, color: "#f59e0b", fontFamily: "'DM Mono',monospace" }}>
                                {l.coutPrev > 0 ? fmt(l.coutPrev) : "—"}
                              </td>
                              <td style={{ padding: "8px 8px", textAlign: "right", fontSize: FONT.sm.size, fontWeight: 700, color: l.coutReel > l.coutPrev && l.coutPrev > 0 ? "#e15a5a" : text, fontFamily: "'DM Mono',monospace" }}>
                                {l.coutReel > 0 ? fmt(l.coutReel) : "—"}
                              </td>
                              <td style={{ padding: "8px 8px", textAlign: "center" }}>
                                <span style={{
                                  fontSize: 10, fontWeight: 700, letterSpacing: .5,
                                  padding: "2px 8px", borderRadius: RADIUS.pill,
                                  textTransform: "uppercase",
                                  background: l.statutCmd === "commande" ? "rgba(34,197,94,0.15)" : "rgba(245,166,35,0.15)",
                                  color:      l.statutCmd === "commande" ? "#22c55e" : "#f59e0b",
                                  border:    `1px solid ${l.statutCmd === "commande" ? "#22c55e44" : "#f59e0b44"}`,
                                }}>
                                  {l.statutCmd === "commande" ? "Commandé" : "À commander"}
                                </span>
                              </td>
                              {!hasV2Budget && (
                                <td style={{ padding: "8px 8px", textAlign: "center", fontSize: FONT.xs.size + 1, color: l.dateCmd ? textSub : textMuted, fontStyle: l.dateCmd ? "normal" : "italic" }}>
                                  {fmtDate(l.dateCmd) || "—"}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* ── TOTAUX ── */}
              <div style={{ marginTop: 12, background: card, border: `1px solid ${border}`, borderRadius: RADIUS.lg, padding: "14px 16px" }}>
                <div className="ch-budget-totaux" style={{ display: "grid", gridTemplateColumns: prixVendu > 0 ? "repeat(6,1fr)" : "repeat(4,1fr)", gap: 12 }}>
                  {[
                    { l: "MO prévisionnel",  v: coutMOPrev,  color: "#60a5fa" },
                    { l: "MO réel",          v: coutMOReel,  color: coutMOReel > coutMOPrev && coutMOPrev > 0 ? "#e15a5a" : text },
                    { l: "Matériaux prév.",  v: totalMatPrev, color: "#f59e0b" },
                    { l: "Matériaux réel",   v: totalMatReel, color: totalMatReel > totalMatPrev && totalMatPrev > 0 ? "#e15a5a" : text },
                    ...(prixVendu > 0 ? [
                      { l: "Marge prévisionnelle", v: margePrev, color: margePrev >= 0 ? "#22c55e" : "#e15a5a", bold: true, sub: `Coût ${fmt(coutTotalPrev)} vs ${fmt(prixVendu)}` },
                      { l: "Marge constatée",      v: margeReel, color: margeReel >= 0 ? "#22c55e" : "#e15a5a", bold: true, sub: `Coût ${fmt(coutTotalReel)} vs ${fmt(prixVendu)}` },
                    ] : []),
                  ].map(t => (
                    <div key={t.l}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: textMuted, textTransform: "uppercase", letterSpacing: .6, marginBottom: 4 }}>{t.l}</div>
                      <div style={{ fontSize: t.bold ? 17 : 15, fontWeight: t.bold ? 800 : 700, color: t.color, fontFamily: "'DM Mono',monospace", letterSpacing: -0.3 }}>
                        {fmt(t.v)}
                      </div>
                      {t.sub && <div style={{ fontSize: 10, color: textMuted, marginTop: 3, opacity: .85 }}>{t.sub}</div>}
                    </div>
                  ))}
                </div>
                {prixVendu === 0 && (
                  <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size + 1, color: textMuted, fontStyle: "italic" }}>
                    <Icon as={Info} size={11}/>
                    Prix vendu non renseigné dans le phasage — la marge n'est pas affichée.
                  </div>
                )}
              </div>
            </MobileSection>
          );
        })()}

        {/* ── Section : Suivi des heures par ouvrage ── */}
        {heuresParOuvrage.length > 0 && (
          <MobileSection T={T} accent={acc.accent} icon={Clock} title="Suivi des heures par ouvrage"
            summary={`${heuresParOuvrage.length} ouvrage${heuresParOuvrage.length > 1 ? "s" : ""}`} defaultOpen={!isMobileFiche}>
            <div style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, overflow: "hidden" }}>
              {/* Totaux en haut */}
              {totalHeures.vendues > 0 && (() => {
                const drift = (totalHeures.reelles / totalHeures.vendues) * 100;
                const col = drift > 120 ? "#ef4444" : drift > 100 ? "#f59e0b" : "#22c55e";
                return (
                  <div style={{
                    padding: "14px 16px",
                    borderBottom: `1px solid ${border}`,
                    display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
                  }}>
                    <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: textMuted, letterSpacing: 1, textTransform: "uppercase" }}>
                      Total chantier
                    </span>
                    <span style={{ fontSize: FONT.lg.size, fontWeight: 800, color: text, letterSpacing: -0.3 }}>
                      {fmtH(totalHeures.reelles)}h
                      <span style={{ fontSize: FONT.sm.size, color: textMuted, fontWeight: 600, marginLeft: 4 }}>
                        / {fmtH(totalHeures.vendues)}h prévues
                        {totalHeures.horsDevis > 0 && ` + ${fmtH(totalHeures.horsDevis)}h hors devis`}
                      </span>
                    </span>
                    {texteHorsDevisSelected && (
                      <span style={{ flexBasis: "100%", fontSize: FONT.xs.size + 1, color: textMuted }}
                        title="Gérées depuis le Phasage, bouton « Hors devis » (coûts = main-d'œuvre + frais généraux)">
                        {texteHorsDevisSelected}
                      </span>
                    )}
                    <span style={{
                      display: "inline-flex", alignItems: "center", gap: 4,
                      fontSize: FONT.xs.size + 1, fontWeight: 700, color: col,
                      background: col + "18", border: `1px solid ${col}40`,
                      borderRadius: RADIUS.pill, padding: "3px 10px",
                      marginLeft: "auto",
                    }}>
                      <Icon as={drift > 100 ? TrendingUp : TrendingDown} size={11}/>
                      {drift.toFixed(0)}%
                    </span>
                  </div>
                );
              })()}
              {heuresParOuvrage.map(o => {
                const drift = o.vendues > 0 ? (o.reelles / o.vendues) * 100 : (o.reelles > 0 ? 999 : 0);
                const col = drift > 120 ? "#ef4444" : drift > 100 ? "#f59e0b" : "#22c55e";
                const widthVendu  = Math.min(100, drift);
                const widthOver   = Math.min(80, Math.max(0, drift - 100));
                return (
                  <div key={o.id} className="tache-row" style={{ padding: "12px 16px" }}>
                    <div className="fo-ligne-ouvrage" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 7 }}>
                      <span style={{ width: 10, height: 10, borderRadius: "50%", background: o.couleur, flexShrink: 0 }}/>
                      <span className="fo-nom-ouvrage" style={{ fontSize: FONT.sm.size + 1, fontWeight: 700, color: text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.label}</span>
                      <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: col, flexShrink: 0 }}>
                        {fmtH(o.reelles)}h / {fmtH(o.vendues)}h
                        {o.vendues > 0 && (
                          <span style={{ fontSize: FONT.xs.size, opacity: .8, marginLeft: 5, fontWeight: 700 }}>
                            ({drift.toFixed(0)}%)
                          </span>
                        )}
                      </span>
                      {o.horsDevis > 0 && (
                        <span title="Tâches hors devis : comptées dans le coût, pas comparées aux heures prévues" style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: textMuted, flexShrink: 0 }}>
                          + {fmtH(o.horsDevis)}h hors devis
                        </span>
                      )}
                    </div>
                    <div style={{ height: 6, borderRadius: 3, background: "rgba(128,128,128,0.2)", overflow: "hidden", display: "flex" }}>
                      <div style={{ width: `${widthVendu}%`, background: col, transition: "width .4s ease" }}/>
                      {widthOver > 0 && (
                        <div style={{
                          width: `${widthOver}%`,
                          background: "repeating-linear-gradient(45deg, #ef4444, #ef4444 4px, rgba(239,68,68,0.6) 4px, rgba(239,68,68,0.6) 8px)",
                        }}/>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </MobileSection>
        )}

        {/* ── 4. Référence figée du diagramme (état, prise, historique) ── */}
        <div ref={setCibleReferenceFin} style={{ minWidth: 0 }}/>

        </>)}

        {/* ════ Onglet Photo (tâche 8) : la galerie de la page Opération, filtrée
             sur ce chantier — photo du bâtiment, « Photos des équipes » (tous les
             comptes rendus, sans limite, dates converties), preuves en image du
             cycle de vie ; groupées par jour, agrandissement au clic, « Afficher
             plus » par paquets. Lecture seule, mêmes tables et buckets qu'avant. ════ */}
        {ongletFiche === "photo" && (<>
        <PhotosOperation T={T} acc={acc} chantiersOp={chantiersPhoto} tousPhasages={phasages}
          phasagesCharges={!loading} ficheChantier/>

        </>)}

        {/* ════ Onglet Suivi terrain : ce qui remonte du chantier — comptes rendus
             client, activité des équipes, suggestions de matériaux des ouvriers ════ */}
        {ongletFiche === "suivi-terrain" && (<>
        {/* ── Section 3 : Comptes rendus ── */}
        <div style={carteFiche}>
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ ...sectionTitle, marginBottom: 0 }}>
                <Icon as={ClipboardList} size={13}/> Derniers comptes rendus client
              </div>
              <button className="pchan-tactile" onClick={ouvrirLierModal} style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                fontSize: FONT.xs.size + 1, fontWeight: 600,
                padding: "5px 10px", borderRadius: RADIUS.md,
                border: `1px solid ${border}`, background: "transparent", color: textSub,
                cursor: "pointer", fontFamily: "inherit",
                transition: "border-color .12s, color .12s",
              }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = acc.accent; e.currentTarget.style.color = acc.accent; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = border; e.currentTarget.style.color = textSub; }}>
                <Icon as={Link2} size={11}/>
                Lier un CR
              </button>
            </div>

            {/* Modale liaison CRs existants */}
            {showLierModal && (
              <div className="fenetre-mobile-fond" style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.75)", zIndex:800, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={()=>setShowLierModal(false)}>
                <div className="fenetre-mobile fo-fenetre" style={{ background:surface, border:`1px solid ${border}`, borderRadius:RADIUS.xl, width:"100%", maxWidth:560, maxHeight:"80vh", display:"flex", flexDirection:"column", boxShadow:"0 24px 60px rgba(0,0,0,0.6)" }} onClick={e=>e.stopPropagation()}>
                  <div style={{ padding:"16px 20px 12px", borderBottom:`1px solid ${border}`, flexShrink:0, display:"flex", alignItems:"center", gap:10 }}>
                    <Icon as={Link2} size={16} color={acc.accent}/>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:FONT.md.size, fontWeight:800, color:text, letterSpacing:-.2 }}>
                        Lier un compte rendu
                      </div>
                      <div style={{ fontSize:FONT.xs.size + 1, color:textMuted, marginTop:3 }}>
                        À <span style={{color:acc.accent, fontWeight:600}}>{selectedChantier?.nom}</span>
                      </div>
                    </div>
                    <button className="pchan-tactile" onClick={()=>setShowLierModal(false)} title="Fermer" style={{
                      background:"transparent", border:"none", color:textMuted,
                      cursor:"pointer", padding:4, borderRadius:RADIUS.sm,
                      display:"inline-flex", alignItems:"center",
                    }}>
                      <Icon as={X} size={18}/>
                    </button>
                  </div>
                  <div style={{ flex:1, overflowY:"auto", padding:"12px 16px" }}>
                    {loadingTous ? (
                      <div style={{ textAlign:"center", padding:40, color:textMuted, fontSize:FONT.sm.size }}>Chargement…</div>
                    ) : tousCRs.length === 0 ? (
                      <div style={{ textAlign:"center", padding:40, color:textMuted, opacity:.65, fontSize:FONT.sm.size }}>
                        Tous les comptes rendus sont déjà liés à un chantier.
                      </div>
                    ) : (
                      tousCRs.map(cr => {
                        const nomClient = cr.client_nom1 ? `${cr.client_prenom1||""} ${cr.client_nom1}`.trim() : "Sans client";
                        const dejaLie = cr.chantier_id && cr.chantier_id !== selected;
                        return (
                          <div key={cr.id} style={{
                            display:"flex", alignItems:"center", gap:12,
                            padding:"11px 14px", borderRadius:RADIUS.md, marginBottom:8,
                            background:card, border:`1px solid ${border}`,
                          }}>
                            <div style={{ flex:1, minWidth:0 }}>
                              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:2 }}>
                                <span style={{ fontSize:FONT.sm.size + 1, fontWeight:700, color:text }}>{nomClient}</span>
                                {dejaLie && (
                                  <span style={{
                                    fontSize:FONT.xs.size, color:"#f97316",
                                    background:"rgba(249,115,22,0.12)", border:"1px solid rgba(249,115,22,0.3)",
                                    borderRadius:RADIUS.sm, padding:"1px 6px", fontWeight:600,
                                  }}>
                                    Lié à un autre chantier
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize:FONT.xs.size + 1, color:textMuted }}>
                                {cr.type_visite || "Visite"}{cr.date_visite ? ` · ${new Date(cr.date_visite).toLocaleDateString("fr-FR")}` : ""}
                              </div>
                              {cr.adresse && <div style={{ display:"inline-flex", alignItems:"center", gap:4, fontSize:FONT.xs.size, color:textMuted, opacity:.55, marginTop:2 }}>
                                <Icon as={MapPin} size={9}/> {cr.adresse}
                              </div>}
                              {cr.resume && <div style={{
                                fontSize:FONT.xs.size + 1, color:textMuted, marginTop:3, opacity:.75,
                                overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
                              }}>{cr.resume}</div>}
                            </div>
                            <button className="pchan-tactile" onClick={()=>lierCR(cr.id)} style={{
                              display:"inline-flex", alignItems:"center", gap:5,
                              flexShrink:0, padding:"6px 12px", borderRadius:RADIUS.md, border:"none",
                              background:acc.accent, color:acc.onAccent,
                              fontSize:FONT.xs.size + 1, fontWeight:700,
                              cursor:"pointer", fontFamily:"inherit",
                            }}>
                              <Icon as={Check} size={11}/>
                              Lier
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div style={{ padding:"10px 18px", borderTop:`1px solid ${border}`, display:"flex", justifyContent:"flex-end", flexShrink:0 }}>
                    <button className="pchan-tactile" onClick={()=>setShowLierModal(false)} style={{
                      padding:"7px 16px", borderRadius:RADIUS.md, border:`1px solid ${border}`,
                      background:"transparent", color:textSub,
                      cursor:"pointer", fontFamily:"inherit",
                      fontSize:FONT.sm.size, fontWeight: 600,
                    }}>Fermer</button>
                  </div>
                </div>
              </div>
            )}

            <div style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, overflow: "hidden" }}>
              {loadingCR ? (
                <div style={{ padding: 24, textAlign: "center", color: textMuted, fontSize: FONT.sm.size }}>Chargement…</div>
              ) : compteRendus.length === 0 ? (
                <MobileEmptyState T={T} icon={ClipboardList} title="Aucun compte rendu client pour ce chantier."
                  hint={<>
                    Dans la page « Compte rendu client », renseignez{" "}
                    <strong style={{ color: text }}>{selectedChantier?.nom}</strong> dans le champ <em>Adresse</em>{" "}
                    pour lier automatiquement les CRs à ce chantier.
                  </>}/>
              ) : (
                compteRendus.map((cr, i) => (
                  <div key={cr.id || i} className="tache-row" style={{ padding: "12px 16px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: text }}>
                          {cr.date_visite ? new Date(cr.date_visite).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "—"}
                        </span>
                        {cr.type_visite && (
                          <span style={{ fontSize: FONT.xs.size, color: textMuted, background: "rgba(255,255,255,0.06)", borderRadius: RADIUS.sm, padding: "1px 6px", fontWeight: 600 }}>{cr.type_visite}</span>
                        )}
                      </div>
                      {cr.avancement != null && (
                        <span style={{ fontSize: FONT.xs.size + 1, color: acc.accent, fontWeight: 700 }}>{cr.avancement}%</span>
                      )}
                    </div>
                    {cr.adresse && (
                      <div style={{ display:"inline-flex", alignItems:"center", gap:4, fontSize: FONT.xs.size, color: textMuted, opacity: .55, marginBottom: 3 }}>
                        <Icon as={MapPin} size={9}/> {cr.adresse}
                      </div>
                    )}
                    {cr.resume && (
                      <p style={{ fontSize: FONT.xs.size + 1, color: textMuted, margin: 0, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                        {cr.resume}
                      </p>
                    )}
                    {cr.prochaine_etape && (
                      <div style={{ fontSize: FONT.xs.size + 1, color: "#3b82f6", marginTop: 5, fontWeight: 600 }}>→ {cr.prochaine_etape}</div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* ── Section : Activité équipe récente (rapports ouvriers) ── */}
        {rapportsEquipe.length > 0 && (
          /* Tâche 11 : section repliable (secondaire), ouverte par défaut sur ordinateur. */
          <MobileSection T={T} accent={acc.accent} icon={HardHat} title="Activité équipe récente"
            summary={rapportsEquipe.length} defaultOpen={!isMobileFiche}>
            <div style={{ background: card, border: `1px solid ${border}`, borderRadius: 12, overflow: "hidden" }}>
              {rapportsEquipe.slice(0, 8).map(r => {
                const taches = r.taches || [];
                const nbFaites    = taches.filter(t => t.statut === "faite").length;
                const nbEnCours   = taches.filter(t => t.statut === "en_cours").length;
                const nbNonFaites = taches.filter(t => t.statut === "non_faite").length;
                const totalHeures = taches.reduce((s, t) => s + (parseFloat(t.heures_reelles) || 0), 0);
                return (
                  <div key={r.id} className="tache-row" style={{ padding: "12px 16px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                      <span style={{
                        display: "inline-flex", alignItems: "center", gap: 5,
                        fontSize: FONT.sm.size + 1, fontWeight: 700, color: text,
                      }}>
                        <Icon as={HardHat} size={13} color={acc.accent}/>
                        {r.ouvrier}
                      </span>
                      <span style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>
                        {libelleDateRapport(r.date_rapport)}
                      </span>
                      {totalHeures > 0 && (
                        <span style={{ fontSize: FONT.xs.size + 1, color: "#f59e0b", fontWeight: 700 }}>
                          {fmtH(totalHeures)}h
                        </span>
                      )}
                      <div style={{ marginLeft: "auto", display: "flex", gap: 5, flexWrap: "wrap" }}>
                        {nbFaites > 0 && (
                          <span style={{
                            display: "inline-flex", alignItems: "center", gap: 3,
                            fontSize: FONT.xs.size, fontWeight: 700,
                            color: "#22c55e", background: "rgba(34,197,94,0.10)",
                            border: "1px solid rgba(34,197,94,0.25)",
                            borderRadius: RADIUS.pill, padding: "1px 7px",
                          }}>
                            <Icon as={Check} size={9}/> {nbFaites} faite{nbFaites > 1 ? "s" : ""}
                          </span>
                        )}
                        {nbEnCours > 0 && (
                          <span style={{
                            fontSize: FONT.xs.size, fontWeight: 700,
                            color: "#f59e0b", background: "rgba(245,158,11,0.10)",
                            border: "1px solid rgba(245,158,11,0.25)",
                            borderRadius: RADIUS.pill, padding: "1px 7px",
                          }}>
                            {nbEnCours} en cours
                          </span>
                        )}
                        {nbNonFaites > 0 && (
                          <span style={{
                            fontSize: FONT.xs.size, fontWeight: 700,
                            color: "#e15a5a", background: "rgba(225,90,90,0.10)",
                            border: "1px solid rgba(225,90,90,0.25)",
                            borderRadius: RADIUS.pill, padding: "1px 7px",
                          }}>
                            {nbNonFaites} non faite{nbNonFaites > 1 ? "s" : ""}
                          </span>
                        )}
                      </div>
                    </div>
                    {taches.length > 0 && (
                      <div style={{
                        fontSize: FONT.xs.size + 1, color: textMuted, lineHeight: 1.5,
                        display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
                      }}>
                        {taches.map(t => t.planifie).filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </div>
                );
              })}
              {rapportsEquipe.length > 8 && (
                <div style={{ padding: "10px 16px", textAlign: "center", fontSize: FONT.xs.size + 1, color: textMuted, borderTop: `1px solid ${border}` }}>
                  + {rapportsEquipe.length - 8} rapport{rapportsEquipe.length - 8 > 1 ? "s" : ""} plus ancien{rapportsEquipe.length - 8 > 1 ? "s" : ""}
                </div>
              )}
            </div>
          </MobileSection>
        )}

        {/* ── Section : Suggestions de matériaux des ouvriers ──
             MÊME composant que la page centrale, avec le chantier imposé :
             il n'existe pas de seconde implémentation. Il affiche lui-même le
             nombre en attente et porte tout le traitement. */}
        <MobileSection T={T} accent={acc.accent} icon={Package} title="Suggestions des ouvriers" defaultOpen={!isMobileFiche}>
          <PageSuggestionsMateriaux T={T} branch={branch} chantierId={selected}
            chantierNom={selectedChantier?.nom || ""}/>
        </MobileSection>

        </>)}
        </div>

      </div>

      {/* Lightbox galerie */}
      {/* Tâche 8 : l'agrandissement des photos est celui de la galerie
          partagée (PhotosOperation.jsx), sans « Invalid Date ». */}
    </div>
  );
}

// ─── Cercle d'avancement ──────────────────────────────────────────────────────
function AvancementCircle({ value, accent }) {
  const r    = 46;
  const circ = 2 * Math.PI * r;
  const pct  = Math.min(100, Math.max(0, value || 0));
  const dash = (pct / 100) * circ;
  const color = pct >= 100 ? "#22c55e" : accent;
  return (
    <div style={{ position: "relative", width: 110, height: 110, flexShrink: 0 }}>
      <svg width="110" height="110" viewBox="0 0 110 110">
        <circle cx="55" cy="55" r={r} fill="none" stroke="rgba(128,128,128,0.2)" strokeWidth="9"/>
        <circle cx="55" cy="55" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`} strokeDashoffset={circ / 4}
          style={{ transition: "stroke-dasharray .5s ease" }}/>
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: 22, fontWeight: 800, color, lineHeight: 1, letterSpacing: -0.3 }}>{pct}%</span>
        <span style={{ fontSize: 10, color: "rgba(255,255,255,0.45)", marginTop: 2, letterSpacing: .3, textTransform: "uppercase", fontWeight: 600 }}>avancement</span>
      </div>
    </div>
  );
}
