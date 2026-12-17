import React, { useState, useEffect, useRef, useCallback } from "react";
import { normaliserNumero, numeroNormalise, rapprocherFacture, statutLiaisonBl, appliquerRegleMontantBl, regroupementCommandePropose, ecartLiaisonBl } from "./rapprochementFactures.mjs";
import { construireHistoriqueRapprochement, statutHistorique, fmtEur } from "./historiqueRapprochementV1.js";
import { chargerHistoriqueRapprochement, lireLiaisonsBlFactures } from "./rapprochementDonnees";
import { libelleStatutBl, tonStatutBl, libelleAucunBlFiche, regrouperLiaisonsParFacture, resumeBlFacture, blSansObjet } from "./liaisonsBlFacture.js";
import BoutonAfficherSuivants from "./BoutonAfficherSuivants.jsx";
import { classerFrais, planAffectationFrais, estAffectationAuto } from "./classementFrais.js";
import { supabase, photoTransform } from "../supabase";
import { TOLERANCE_ECART, TVA_PROFERO, toNum, tvaFournisseurLue, valeursFactureLue, controlerFactureScannee } from "./factureScannee.js";
import { analyserFactureAvecRepli, lireFacture, deposerFichierFacture, enregistrerFactureARapprocher } from "./factureScanneeDonnees";
import { normFournisseur, normTva } from "../fournisseursNoms.js";
import { creerFournisseur } from "./creationFournisseurDonnees";

import { FONT, RADIUS, SPACING, SEMANTIC, getBranchAccent, reconnaitreFournisseur, LOTS_DEFAUT, loadLots } from "../constants";
import { preparerLignesBl, proposerChantiers, noteReferenceClient, classerAchatsCandidats } from "./saisieBlFacture.js";
import ConfirmationLignesBl from "./ConfirmationLignesBl.jsx";
import { ListeFacturesFraisGeneraux, RevueFactureFraisGeneraux } from "./OngletFacturesFraisGeneraux.jsx";
import OngletTicketsCaisse from "./OngletTicketsCaisse.jsx";
import { useFacturesAAttribuer, ListeAAttribuer } from "./ImportFacturesGroupe.jsx";
import PropositionPaiementScan from "./PropositionPaiementScan.jsx";
import { lectureStockee, texteLigneIllisible, propositionImportGroupe, texteProposition, detecterAvoir, texteBlocageAvoir } from "./importFacturesGroupe.js";
import { detecterAvoirSaisie } from "./detectionAvoir.js";
import EncadreAvoir from "./EncadreAvoir.jsx";
import { detecterDevise, texteRefusDevise, COMPLEMENT_DEVISE_CHANTIER } from "./detectionDevise.js";
import EncadreDevise from "./EncadreDevise.jsx";
import { usePaiementsBanque, MentionPaiement } from "./PaiementsBanque.jsx";
import { categorieProposee, valeursFactureFgDepuisLecture, NATURE_CHANTIER, NATURE_FRAIS_GENERAUX } from "./facturesFraisGeneraux.js";
import { lireFacturesFraisGeneraux, enregistrerFactureFraisGeneraux } from "./facturesFraisGenerauxDonnees";
import { LIBELLES_TYPE_DOCUMENT } from "./documentAchatScanne.js";
import { estFactureUnitaire, libelleFactureUnitaire } from "./factureUnitaire.js";
import { resteALivrer, ajouterReliquats, libelleBon, numeroBon, texteReste, TYPES_BON_COMMANDE } from "./bonsCommandeConsommes.js";
import { Icon } from "../ui";
import { MobileHero, MobileTabs, CARD_SHADOW, HeroTuile } from "../mobileUI";
import { useIsMobile } from "../hooks";
import { cssMobileAchatsFinance } from "./mobileAchatsFinance.js";
import { STATUT_FG } from "./facturesFraisGeneraux.js";
import { estFournisseurSousTraitant, mentionTvaFacture, natureParDefautLignes, propositionChantierFacture, texteMotifProposition, prestationSousTraitee, montantPrestation, lignesPrestation, incertitudesAAfficher, montantsTvaAEnregistrer, tvaAttendueNulle } from "./facturesSousTraitant.js";
import {
  FILTRES_RAPPROCHEMENT, LIBELLES_FILTRES_RAPPROCHEMENT, compterAccueilRapprochement,
  filtrerHistoriqueRapprochement, regrouperParMoisRapprochement, trancherGroupes, TAILLE_TRANCHE,
} from "./accueilRapprochement.js";
import { chargerChantiers } from "./chantiersDonnees";
import {
  Receipt, Image as ImageIcon, Camera, Loader2, Check, X, AlertTriangle,
  ChevronLeft, ChevronDown, FileText, Plus, Link2, CheckCircle2, Search,
  RefreshCw, Inbox, Building2, ShoppingCart, Archive, CalendarDays, Undo2,
} from "lucide-react";

// Colonnes des fournisseurs lues par la page (liste et fournisseur créé).
// est_sous_traitant, regime_tva : facture d'un sous-traitant (facturesSousTraitant.mjs).
const COLONNES_FOURNISSEUR = "id, nom, type_facturation, regles_numero, tolerance_ht, tva_intracom, consignes_lecture, est_sous_traitant, regime_tva";

// Tolérance d'écart (TOLERANCE_ECART), n° de TVA de Profero (TVA_PROFERO),
// lecture et enregistrement d'une facture scannée : module partagé avec
// « Scanner un document » (factureScannee.mjs / factureScanneeDonnees.js).

// Badge discret : comment le BL a été apparié (le n° exact n'a pas de badge).
const MODES_APPARIEMENT = {
  montant: "apparié par montant",
  commande: "via n° de commande",
  numero_facture: "via n° de facture",
  numero_ambigu: "n° ambigu, choisi",
  regroupement: "bon regroupé",
  regroupement_commande: "regroupés via n° de commande",
  reliquat: "reliquat d'une commande",
};

// Bons de commande / accusés de réception OUVERTS du fournisseur, avec leur
// reste à livrer (lignes commandées − lignes des BL rattachés, ou montant −
// BL rattachés). Sert à proposer « reliquat de la commande X » (cahier §6
// cas 5.3). Échec de lecture → aucun reliquat proposé (jamais un faux reste).
async function chargerBonsOuverts(fournisseurId, toleranceHt) {
  const champsLignes = "reference, libelle, quantite, prix_unitaire, prix_total";
  const { data: bons, error } = await supabase.from("commandes")
    .select(`id, doc_type, doc_numero, numero_commande_fournisseur, fournisseur_id, fournisseur_nom, montant_ht, date_doc, statut_facturation, remplace_par_id, lignes:commande_lignes(${champsLignes})`)
    .eq("fournisseur_id", fournisseurId).in("doc_type", TYPES_BON_COMMANDE)
    .eq("statut_facturation", "en_attente_facture").is("remplace_par_id", null).limit(500);
  if (error) throw error;
  if (!bons?.length) return [];
  const { data: livres, error: e2 } = await supabase.from("commandes")
    .select(`id, montant_ht, livre_bon_commande_id, lignes:commande_lignes(${champsLignes})`)
    .in("livre_bon_commande_id", bons.map(b => b.id));
  if (e2) throw e2;
  return bons.map(bon => ({
    bon,
    reste: resteALivrer({ bon, lignesBon: bon.lignes || [], bls: (livres || []).filter(l => l.livre_bon_commande_id === bon.id), toleranceHt }),
  }));
}

// Normalisation pour l'appariement par numéro (trim, casse, espaces)
const norm = (s) => normaliserNumero(s);

// "2026-06" -> "juin 2026"
const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
function moisLabel(ym) {
  if (!ym || ym.length < 7) return "Sans date";
  const [y, m] = ym.split("-");
  return `${MOIS_FR[parseInt(m, 10) - 1] || m} ${y}`;
}

// Modale de détail : facture (avec ses BL rapprochés) ou reçu/ticket comptant (avec ses lignes).
function HistoDetail({ item, chantiersMap, fournisseur = null, T, acc, onClose, onValidated }) {
  const isFacture = item.kind === "facture";
  // Styles communs de la fiche (même police et mêmes arrondis que le reste de l'application).
  const titreSection = { fontSize: FONT.xs.size, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.6, color: T.textSub, marginBottom: 4 };
  const champ = { width: "100%", boxSizing: "border-box", padding: "9px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`, background: T.surface || T.bg, color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none" };
  const boutonPrincipal = { padding: "9px 14px", borderRadius: RADIUS.md, border: "none", background: acc.accent, color: acc.onAccent || "#111", fontFamily: "inherit", fontWeight: 800, fontSize: FONT.sm.size };
  const boutonSecondaire = { padding: "9px 14px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: "transparent", color: T.text, fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer" };
  const blocCarte = { marginTop: 14, padding: 14, border: `1px solid ${T.border}`, borderRadius: 14, background: T.bg, boxShadow: CARD_SHADOW };
  // Statut d'une ligne facture ↔ BL, en mots : liaisonsBlFacture.mjs (même
  // règle que la colonne « BL liés » de la liste ; valeurs enregistrées inchangées).
  const c = item.row;
  const [blLignes, setBlLignes] = useState([]);
  const [blErreur, setBlErreur] = useState(""); // lecture des BL en échec : dit, jamais « aucun BL »
  const [fraisLignes, setFraisLignes] = useState([]);
  const [chantiersEligibles, setChantiersEligibles] = useState([]);
  const [affectations, setAffectations] = useState({});
  const [modifFrais, setModifFrais] = useState({}); // frais déjà affecté rouvert pour modification
  const [signedFile, setSignedFile] = useState(null);
  const [signedPages, setSignedPages] = useState([]);
  const [validating, setValidating] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [motifs, setMotifs] = useState({});
  const [resolvingId, setResolvingId] = useState(null);
  const [avoirMontant, setAvoirMontant] = useState("");
  const [avoirChantier, setAvoirChantier] = useState("");
  const [avoirMotif, setAvoirMotif] = useState("");
  const [avoirImputations, setAvoirImputations] = useState([]);
  const [diagnostic, setDiagnostic] = useState(null);
  const chargerLignes = async () => {
    const { data, error: eBl } = await supabase.from("facture_bl").select("id, bl_numero, montant_ht, montant_commande_ht, ecart_ht, mode_rapprochement, commande_id, statut, resolution, justification").eq("facture_id", c.id);
    setBlLignes(data || []);
    setBlErreur(eBl ? (eBl.message || String(eBl)) : "");
    const { data: ff } = await supabase.from("facture_frais").select("id,libelle,montant_ht,chantier_id,justification,imputation").eq("facture_id",c.id);
    setFraisLignes(ff || []);
    let reglesFrais = {};
    if ((ff || []).length && c.fournisseur_id) {
      const { data: fo } = await supabase.from("fournisseurs").select("regles_numero").eq("id", c.fournisseur_id).maybeSingle();
      reglesFrais = fo?.regles_numero?.regles_frais || {};
    }
    const ids = (data || []).map(x => x.commande_id).filter(Boolean);
    let eligibles = [];
    if (ids.length) {
      const { data: lignes } = await supabase.from("commande_lignes").select("chantier_id").in("commande_id", ids);
      eligibles = [...new Set((lignes || []).map(x => x.chantier_id).filter(Boolean))];
      setChantiersEligibles(eligibles);
    }
    // Pré-choix (cahier §6 cas 7) : même classement que l'affectation
    // automatique (règles du fournisseur, puis repli générique). Frais déjà
    // affectés : le formulaire « Modifier » repart de l'affectation actuelle.
    setAffectations(prev => {
      const next = { ...prev };
      for (const fr of ff || []) {
        if (next[fr.id]) continue;
        if (fr.justification) {
          next[fr.id] = fr.imputation === "frais_generaux"
            ? { cible: "frais_generaux", motif: "" }
            : { cible: "chantier", chantier: fr.chantier_id || "", motif: "" };
          continue;
        }
        const classe = classerFrais(fr.libelle, reglesFrais);
        next[fr.id] = classe === "frais_generaux"
          ? { cible: "frais_generaux", motif: "Frais du compte ou de la facture fournisseur" }
          : { cible: "chantier", chantier: eligibles.length === 1 ? eligibles[0] : "", motif: classe === "chantier_bl" && eligibles.length === 1 ? "Frais de livraison du chantier" : "" };
      }
      return next;
    });
  };
  const affecterFrais = async (id) => {
    setValidationError(""); setResolvingId(id);
    const choix = affectations[id] || {};
    const { error } = choix.cible === "frais_generaux"
      ? await supabase.rpc("affecter_frais_generaux", { p_frais_id: id, p_justification: choix.motif || "" })
      : await supabase.rpc("affecter_frais_facture", {
          p_frais_id: id, p_chantier_id: choix.chantier || "", p_justification: choix.motif || "",
        });
    setResolvingId(null);
    if (error) { setValidationError(error.message); return; }
    setModifFrais(prev => ({ ...prev, [id]: false }));
    await chargerLignes();
  };
  const contesterEcart = async (id) => {
    setValidationError(""); setResolvingId(id);
    const { error } = await supabase.rpc("contester_ecart_facture_bl", { p_ligne_id: id, p_justification: motifs[id] || "" });
    setResolvingId(null);
    if (error) { setValidationError(error.message); return; }
    await chargerLignes();
  };
  // BL saisi APRÈS la facture : relier une ligne « manquant » à un achat existant.
  const [rattache, setRattache] = useState(null); // { ligneId, chargement, candidats, erreur, tolerance }
  const ouvrirRattachement = async (b) => {
    setRattache({ ligneId: b.id, chargement: true, candidats: [] });
    try {
      const [{ data: fo }, { data: achats, error }] = await Promise.all([
        supabase.from("fournisseurs").select("regles_numero, tolerance_ht").eq("id", c.fournisseur_id).maybeSingle(),
        supabase.from("commandes").select("id, doc_numero, numero_commande_fournisseur, montant_ht, date_doc, doc_type")
          .eq("fournisseur_id", c.fournisseur_id).eq("statut_facturation", "en_attente_facture")
          .is("facture_id", null).is("remplace_par_id", null)
          // Un accusé de réception n'est pas une livraison : jamais proposé comme BL.
          .neq("doc_type", "accuse_reception").limit(1000),
      ]);
      if (error) throw error;
      const ids = (achats || []).map(a => a.id);
      const { data: liees } = ids.length
        ? await supabase.from("facture_bl").select("commande_id").in("commande_id", ids)
        : { data: [] };
      const pris = new Set((liees || []).map(x => x.commande_id));
      const tolerance = Number(fo?.tolerance_ht ?? TOLERANCE_ECART);
      const candidats = classerAchatsCandidats({
        bl: b, factureNumero: c.numero, regles: fo?.regles_numero || {}, toleranceHt: tolerance,
        achats: (achats || []).filter(a => !pris.has(a.id)),
      }).slice(0, 8);
      setRattache({ ligneId: b.id, candidats, tolerance });
    } catch (e) {
      setRattache({ ligneId: b.id, candidats: [], erreur: e?.message || "Recherche impossible" });
    }
  };
  const rattacher = async (b, cand) => {
    setResolvingId(b.id); setValidationError("");
    const m = cand.achat.montant_ht == null ? null : Number(cand.achat.montant_ht);
    const statut = statutLiaisonBl({ commande_id: cand.achat.id, montant_ht: b.montant_ht, commandeMontant: m }, undefined, rattache?.tolerance ?? TOLERANCE_ECART);
    const { error } = await supabase.from("facture_bl").update({
      commande_id: cand.achat.id, montant_commande_ht: m,
      ecart_ht: b.montant_ht == null || m == null ? null : Math.round((Number(b.montant_ht) - m) * 100) / 100,
      statut, mode_rapprochement: cand.raison,
    }).eq("id", b.id).is("commande_id", null);
    setResolvingId(null);
    if (error) { setValidationError(error.message); return; }
    setRattache(null);
    await chargerLignes();
  };

  const accepterEcart = async (id) => {
    setValidationError(""); setResolvingId(id);
    const { error } = await supabase.rpc("resoudre_ecart_facture_bl", { p_ligne_id: id, p_justification: motifs[id] || "" });
    setResolvingId(null);
    if (error) { setValidationError(error.message); return; }
    await chargerLignes();
  };

  const chargerAvoir = async () => {
    const { data } = await supabase.from("avoirs_fournisseurs_imputations").select("id,chantier_id,montant_ht,justification").eq("facture_id",c.id);
    setAvoirImputations(data || []);
  };
  const imputerAvoir = async () => {
    setValidating(true); setValidationError("");
    const { error } = await supabase.rpc("imputer_avoir_fournisseur", {
      p_facture_id: c.id, p_chantier_id: avoirChantier, p_montant_ht: Number(avoirMontant), p_justification: avoirMotif,
    });
    setValidating(false);
    if (error) { setValidationError(error.message); return; }
    setAvoirMontant(""); setAvoirMotif(""); await chargerAvoir();
  };
  const cloturerAvoir = async () => {
    setValidating(true); setValidationError("");
    const { error } = await supabase.rpc("cloturer_avoir_fournisseur",{p_facture_id:c.id});
    setValidating(false);
    if (error) { setValidationError(error.message); return; }
    await onValidated?.(); onClose();
  };
  const diagnostiquer = async () => {
    setValidating(true); setValidationError("");
    const { data,error } = await supabase.rpc("diagnostiquer_rattrapage_facture",{p_facture_id:c.id});
    setValidating(false); if(error){setValidationError(error.message);return;} setDiagnostic(data);
  };
  const rattraper = async () => {
    if(!confirm("Confirmer le rattrapage comptable de cette facture historique ? Cette action ajoute des écritures financières.")) return;
    setValidating(true);setValidationError("");
    const {error}=await supabase.rpc("rattraper_couts_facture",{p_facture_id:c.id,p_confirmation:"CONFIRMER RATTRAPAGE"});
    setValidating(false);if(error){setValidationError(error.message);return;}
    setDiagnostic(null);await onValidated?.();onClose();
  };
  const valider = async () => {
    setValidating(true); setValidationError("");
    const { error } = await supabase.rpc("valider_rapprochement_facture", { p_facture_id: c.id });
    setValidating(false);
    if (error) { setValidationError(error.message); return; }
    await onValidated?.();
    onClose();
  };
  useEffect(() => {
    if (isFacture) {
      chargerLignes();
      if (c.type_document === "avoir") chargerAvoir();
    }
  }, [isFacture, c.id]);
  useEffect(() => {
    const path = Array.isArray(c.fichiers) ? c.fichiers[0] : null;
    if (!path) return;
    Promise.all(c.fichiers.map(p => supabase.storage.from("factures-privees").createSignedUrl(p, 900)))
      .then(rows => { const urls = rows.map((r, i) => ({ url: r.data?.signedUrl, path: c.fichiers[i] })).filter(x => x.url); setSignedPages(urls); setSignedFile(urls[0]?.url || null); });
  }, [c.fichiers]);
  const dateStr = (d) => d ? new Date(d).toLocaleDateString("fr-FR") : "—";
  const fmtEur = (n) => (Number(n) || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nomCh = (id) => chantiersMap[String(id)]?.nom || (id ? String(id) : "—");
  const lignes = c.lignes || [];
  const info = (label, val) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
      <span style={{ fontSize: FONT.sm.size, color: T.textSub }}>{label}</span>
      <span style={{ fontSize: FONT.sm.size, color: T.text, fontWeight: 600, textAlign: "right" }}>{val}</span>
    </div>
  );

  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 1000 }} />
      <div onClick={onClose} className="fenetre-mobile-fond" style={{ position: "fixed", inset: 0, zIndex: 1001, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        <div onClick={e => e.stopPropagation()} className="fenetre-mobile" style={{
          background: T.surface, width: "100%", maxWidth: 620, maxHeight: "92vh",
          borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl,
          display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 -8px 40px rgba(0,0,0,0.4)",
        }}>
          <div style={{ padding: "16px 18px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "flex-start", gap: 10, flexShrink: 0 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.fournisseur_nom || (isFacture ? "Facture" : "Reçu")}</div>
              <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 2 }}>{isFacture ? "Facture fournisseur" : item.mode === "facture30j" ? "Facture (paiement à 30 jours)" : "Reçu / ticket payé comptant"}</div>
            </div>
            <button onClick={onClose} aria-label="Fermer" style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: 10, width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer", flexShrink: 0 }}>
              <Icon as={X} size={18} />
            </button>
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: 18 }}>
            {signedPages.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>{signedPages.map((p, i) => <a key={p.path} href={p.url} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 36, padding: "0 12px", borderRadius: RADIUS.pill, border: `1px solid ${acc.border || T.border}`, background: acc.bg10 || "transparent", color: acc.accent, fontWeight: 700, fontSize: FONT.sm.size, textDecoration: "none" }}><Icon as={FileText} size={14} /> Ouvrir page {i + 1}</a>)}</div>}
            {(signedFile || c.photo_url) && !String(signedPages[0]?.path || "").toLowerCase().endsWith(".pdf") && (
              <a href={signedFile || c.photo_url} target="_blank" rel="noreferrer">
                <img src={signedFile || photoTransform(c.photo_url, { width: 560, quality: 70 })} alt="" style={{ width: "100%", borderRadius: RADIUS.md, marginBottom: SPACING.md, border: `1px solid ${T.border}` }} />
              </a>
            )}
            {isFacture ? (
              <>
                {info("Numéro", c.numero || "—")}
                {info("Date", dateStr(c.date_facture))}
                {info("Période", c.periode || "—")}
                {info("Montant HT", `${fmtEur(c.montant_ht)} €`)}
                {mentionTvaFacture(fournisseur) && info("TVA", mentionTvaFacture(fournisseur))}
                {info("Statut", c.statut === "rapprochee" ? "Rapprochée" : c.statut === "archivee" ? "Archivée" : "À rapprocher")}
                {c.type_document !== "avoir" && c.statut === "a_rapprocher" && <div style={{ marginTop: 12 }}><button disabled={validating} onClick={valider} style={{ ...boutonPrincipal, padding: "11px 16px", cursor: "pointer" }}>{validating ? "Vérification…" : "Valider les correspondances conformes"}</button>{validationError && <div style={{ color: SEMANTIC.danger.color, fontSize: FONT.xs.size, marginTop: 6, fontWeight: 600 }}>{validationError}</div>}<div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 6 }}>Validation uniquement si tous les BL et le total HT sont conformes. Les écarts restent en attente.</div></div>}
                {c.type_document === "avoir" && <div style={blocCarte}>
                  <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>Avoir fournisseur — ventilation manuelle</div>
                  <p style={{fontSize:FONT.xs.size,color:T.textSub,margin:"4px 0 8px"}}>Les avoirs clôturés réduisent les coûts réels. Montants négatifs en HT ; chaque chantier est choisi explicitement.</p>
                  {avoirImputations.map(a=><div key={a.id} style={{fontSize:FONT.sm.size,padding:"5px 0",borderBottom:`1px solid ${T.border}`,color:T.text}}>{nomCh(a.chantier_id)} : <strong>{fmtEur(a.montant_ht)} € HT</strong> <span style={{color:T.textSub}}>— {a.justification}</span></div>)}
                  {c.statut !== "rapprochee" && <>
                    <select value={avoirChantier} onChange={e=>setAvoirChantier(e.target.value)} style={{...champ,marginTop:8}}><option value="">Choisir un chantier…</option>{Object.entries(chantiersMap).map(([id,ch])=><option key={id} value={id}>{ch.nom || id}</option>)}</select>
                    <input type="number" step="0.01" max="-0.01" placeholder="Montant négatif HT (ex. -25.00)" value={avoirMontant} onChange={e=>setAvoirMontant(e.target.value)} style={{...champ,marginTop:8}} />
                    <textarea placeholder="Justification (12 caractères minimum)" value={avoirMotif} onChange={e=>setAvoirMotif(e.target.value)} rows={2} style={{...champ,marginTop:8,resize:"vertical"}} />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                      <button disabled={validating||!avoirChantier||!(Number(avoirMontant)<0)||avoirMotif.trim().length<12} onClick={imputerAvoir} style={{...boutonPrincipal, minHeight: 44, cursor: "pointer", opacity: validating||!avoirChantier||!(Number(avoirMontant)<0)||avoirMotif.trim().length<12 ? 0.5 : 1}}>Affecter cet avoir</button>
                      <button disabled={validating} onClick={cloturerAvoir} style={{...boutonSecondaire, minHeight: 44}}>Clôturer l'avoir ventilé</button>
                    </div>
                  </>}
                  {validationError && <p style={{color:SEMANTIC.danger.color,fontSize:FONT.sm.size,fontWeight:600}}>{validationError}</p>}
                </div>}
                {c.type_document !== "avoir" && c.statut === "rapprochee" && <div style={blocCarte}>
                  <button disabled={validating} onClick={diagnostiquer} style={{...boutonSecondaire, minHeight: 44}}>Vérifier le rattrapage historique</button>
                  {diagnostic && <p style={{fontSize:FONT.sm.size,color:T.text}}>{diagnostic.eligible ? `Éligible : ${diagnostic.ecarts} écarts, ${diagnostic.frais} frais à comptabiliser.` : `Rattrapage non nécessaire ou bloqué : ${diagnostic.motif}`}</p>}
                  {diagnostic?.eligible && <button disabled={validating} onClick={rattraper} style={{...boutonPrincipal, minHeight: 44, cursor: "pointer"}}>Confirmer le rattrapage des coûts</button>}
                  {validationError && <p style={{color:SEMANTIC.danger.color,fontSize:FONT.sm.size,fontWeight:600}}>{validationError}</p>}
                </div>}
                {fraisLignes.length > 0 && <div style={{ marginTop: 18 }}>
                  <div style={titreSection}>Frais de facture ({fraisLignes.length})</div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginBottom: 8 }}>
                    Livraison (port…) → chantier livré · Facturation, frais du compte → frais généraux
                  </div>
                  {fraisLignes.map(frais => {
                    const choix = affectations[frais.id] || {};
                    const cible = choix.cible || "chantier";
                    const fait = (frais.imputation === "frais_generaux" && frais.justification) || frais.chantier_id;
                    const auto = fait && estAffectationAuto(frais.justification);
                    const modifiable = c.statut === "a_rapprocher";
                    const enModif = fait && modifiable && modifFrais[frais.id];
                    const pret = (cible === "frais_generaux" || !!choix.chantier) && (choix.motif || "").trim().length >= 12;
                    return (
                      <div key={frais.id} style={{ border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: 12, marginBottom: 8, background: T.bg }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
                          <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text }}>{frais.libelle}</span>
                          <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text, whiteSpace: "nowrap" }}>{fmtEur(frais.montant_ht)} € HT</span>
                        </div>
                        {fait && !enModif ? (
                          <>
                            <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, fontWeight: 700, color: SEMANTIC.success.color, background: SEMANTIC.success.bg, border: `1px solid ${SEMANTIC.success.border}`, borderRadius: RADIUS.pill, padding: "3px 10px" }}>
                                <Icon as={Check} size={12} />
                                {frais.imputation === "frais_generaux" ? "Frais généraux — sur aucun chantier" : `Chantier : ${nomCh(frais.chantier_id)}`}
                              </span>
                              {auto && <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: SEMANTIC.info.color, background: SEMANTIC.info.bg, border: `1px solid ${SEMANTIC.info.border}`, borderRadius: RADIUS.pill, padding: "3px 10px" }}>Affecté automatiquement</span>}
                              {modifiable && <button onClick={() => setModifFrais(prev => ({ ...prev, [frais.id]: true }))}
                                style={{ ...boutonSecondaire, padding: "3px 10px", fontSize: FONT.xs.size, borderRadius: RADIUS.pill }}>Modifier</button>}
                            </div>
                            {frais.justification && <div style={{ marginTop: 6, fontSize: FONT.xs.size, color: T.textSub }}>{frais.justification}</div>}
                          </>
                        ) : modifiable && (
                          <>
                            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                              {[["chantier", "Sur un chantier"], ["frais_generaux", "Frais généraux"]].map(([v, lib]) => {
                                const actif = cible === v;
                                return <button key={v} onClick={() => setAffectations(prev => ({ ...prev, [frais.id]: { ...prev[frais.id], cible: v } }))}
                                  style={{ flex: 1, padding: "7px 10px", borderRadius: RADIUS.pill, cursor: "pointer", fontFamily: "inherit", fontWeight: 700, fontSize: FONT.xs.size, border: `1px solid ${actif ? acc.accent : T.border}`, background: actif ? acc.bg10 : "transparent", color: actif ? acc.accent : T.textSub }}>{lib}</button>;
                              })}
                            </div>
                            {cible === "chantier" && (
                              <select value={choix.chantier || ""} onChange={e => setAffectations(prev => ({ ...prev, [frais.id]: { ...prev[frais.id], chantier: e.target.value } }))} style={{ ...champ, marginTop: 8 }}>
                                <option value="">Choisir le chantier livré…</option>
                                {chantiersEligibles.map(id => <option key={id} value={id}>{nomCh(id)}</option>)}
                              </select>
                            )}
                            <input value={choix.motif || ""} onChange={e => setAffectations(prev => ({ ...prev, [frais.id]: { ...prev[frais.id], motif: e.target.value } }))}
                              placeholder="Motif (12 caractères minimum)" style={{ ...champ, marginTop: 8 }} />
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                              {enModif && <button onClick={() => setModifFrais(prev => ({ ...prev, [frais.id]: false }))} style={boutonSecondaire}>Annuler</button>}
                              <button disabled={resolvingId === frais.id || !pret} onClick={() => affecterFrais(frais.id)}
                                style={{ ...boutonPrincipal, opacity: pret ? 1 : 0.5, cursor: pret ? "pointer" : "not-allowed" }}>
                                {resolvingId === frais.id ? "Enregistrement…" : cible === "frais_generaux" ? "Mettre en frais généraux" : "Affecter au chantier"}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>}
                <div style={{ ...titreSection, margin: "18px 0 6px" }}>
                  BL rapprochés ({blErreur ? "—" : blLignes.length})
                </div>
                {blErreur ? (
                  <div role="alert" style={{ fontSize: FONT.sm.size, color: SEMANTIC.danger.color, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    BL : lecture impossible ({blErreur}).
                    <button onClick={chargerLignes} style={boutonSecondaire}>Réessayer</button>
                  </div>
                ) : blLignes.length === 0 ? (
                  <div style={{ fontSize: FONT.sm.size, color: T.textSub, fontStyle: "italic" }}>{libelleAucunBlFiche(c.statut)}</div>
                ) : blLignes.map((b, i) => {
                  const sem = SEMANTIC[tonStatutBl(b.statut)];
                  return (
                    <div key={i} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
                      <span style={{ fontSize: FONT.sm.size, color: T.text }}>BL n° {b.bl_numero || "?"}</span>
                      <span style={{ fontSize: FONT.sm.size, color: T.textSub }}>{b.montant_ht != null ? `${fmtEur(b.montant_ht)} €` : "—"}</span>
                      <span title={b.statut || ""} style={{ fontSize: FONT.xs.size, fontWeight: 800, color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, borderRadius: RADIUS.pill, padding: "3px 9px", whiteSpace: "nowrap" }}>{libelleStatutBl(b.statut)}</span>
                      {b.resolution === "conteste" && <span style={{ fontSize: 11, color: SEMANTIC.warning.color }}>Litige ouvert</span>}
                      {b.resolution === "accepte" && <span style={{ fontSize: 11, color: SEMANTIC.success.color }}>Écart accepté</span>}
                      {c.statut === "a_rapprocher" && !b.commande_id && rattache?.ligneId !== b.id && (
                        <button onClick={() => ouvrirRattachement(b)} style={{ padding: "6px 10px", borderRadius: RADIUS.md, border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent, fontFamily: "inherit", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                          Rattacher un achat
                        </button>
                      )}
                      {rattache?.ligneId === b.id && (
                        <div style={{ width: "100%", marginTop: 6, background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: 10 }}>
                          <div style={{ fontSize: 12, color: T.textSub, marginBottom: 6 }}>Achats du même fournisseur en attente de facture :</div>
                          {rattache.chargement && <div style={{ fontSize: 12, color: T.textSub }}>Recherche…</div>}
                          {rattache.erreur && <div style={{ fontSize: 12, color: SEMANTIC.danger.color }}>{rattache.erreur}</div>}
                          {!rattache.chargement && !rattache.erreur && rattache.candidats.length === 0 && (
                            <div style={{ fontSize: 12, color: T.textSub }}>Aucun achat en attente ne correspond (ni par numéro, ni par montant). Scanne d'abord le BL dans « Scanner un document ».</div>
                          )}
                          {rattache.candidats.map(cand => (
                            <div key={cand.achat.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderTop: `1px solid ${T.border}`, fontSize: 12, color: T.text }}>
                              <span style={{ flex: 1 }}>
                                N° {cand.achat.doc_numero || "sans n°"}{cand.achat.date_doc ? ` · ${new Date(cand.achat.date_doc + "T00:00:00").toLocaleDateString("fr-FR")}` : ""} · {cand.achat.montant_ht != null ? `${fmtEur(cand.achat.montant_ht)} €` : "montant ?"}
                                <span style={{ color: T.textSub }}> — {cand.raison === "numero" ? "même n° de BL" : cand.raison === "numero_facture" ? "saisi avec le n° de la facture" : "même montant"}{cand.ecartHt ? `, écart ${fmtEur(cand.ecartHt)} €` : ""}</span>
                              </span>
                              <button onClick={() => rattacher(b, cand)} disabled={resolvingId === b.id} style={{ padding: "5px 10px", borderRadius: RADIUS.md, border: "none", background: acc.accent, color: "#111", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>Rattacher</button>
                            </div>
                          ))}
                          <button onClick={() => setRattache(null)} style={{ marginTop: 6, background: "transparent", border: "none", color: T.textSub, fontSize: 12, cursor: "pointer", textDecoration: "underline" }}>Fermer</button>
                        </div>
                      )}
                      {c.statut === "a_rapprocher" && b.statut === "ecart" && b.commande_id && b.resolution !== "accepte" && (
                        <div style={{ width: "100%", marginTop: 8 }}>
                          <div style={{ fontSize: 12, color: T.textSub }}>Écart HT : {b.ecart_ht == null ? "inconnu" : fmtEur(b.ecart_ht) + " €"} · achat : {b.montant_commande_ht == null ? "?" : fmtEur(b.montant_commande_ht) + " €"}</div>
                          <textarea placeholder="Justification de l'acceptation (12 caractères minimum)" value={motifs[b.id] || ""} onChange={e => setMotifs(prev => ({ ...prev, [b.id]: e.target.value }))} rows={2} style={{ ...champ, marginTop: 8, resize: "vertical" }} />
                          <button onClick={() => accepterEcart(b.id)} disabled={resolvingId === b.id || (motifs[b.id] || "").trim().length < 12} style={{ ...boutonPrincipal, marginTop: 8, cursor: "pointer" }}>Accepter cet écart</button>
                        <button onClick={() => contesterEcart(b.id)} disabled={resolvingId === b.id || (motifs[b.id] || "").trim().length < 12} style={{ ...boutonSecondaire, margin: "8px 0 0 8px" }}>Contester / ouvrir un litige</button>
                        </div>
                      )}

                    </div>
                  );
                })}
              </>
            ) : (
              <>
                {info("Type", LIBELLES_TYPE_DOCUMENT[c.doc_type] || "Document")}
                {info("Numéro", c.doc_numero || "—")}
                {info("Date", dateStr(c.date_doc))}
                {info("Montant HT", `${fmtEur(c.montant_ht)} €`)}
                <div style={{ fontSize: FONT.xs.size, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.6, color: T.textSub, margin: "14px 0 6px" }}>
                  Articles ({lignes.length})
                </div>
                {lignes.map(l => (
                  <div key={l.id} style={{ padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span style={{ fontSize: FONT.sm.size, color: T.text, fontWeight: 600 }}>{l.libelle || "—"}</span>
                      <span style={{ fontSize: FONT.sm.size, color: T.textSub, whiteSpace: "nowrap" }}>
                        {l.quantite != null ? `${l.quantite}${l.unite ? " " + l.unite : ""}` : ""}
                        {l.prix_total != null ? ` · ${fmtEur(l.prix_total)} €` : ""}
                      </span>
                    </div>
                    {l.chantier_id && <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 2 }}>↳ {nomCh(l.chantier_id)}</div>}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// Onglet « Tickets de caisse » (projet banque-et-factures, tâche 7).
const ONGLET_TICKETS = "tickets";
// Import groupé de factures (projet import-factures-groupe) : liste « À attribuer », administrateurs seulement.
const ONGLET_A_ATTRIBUER = "a_attribuer";

export default function RapprochementFactures({ T, branch = "renovation", profil = null, chantiers = [], onOuvrirPage = null, pageAutorisee = null, ongletDemande = null }) {
  const acc = getBranchAccent(branch);
  const isMobile = useIsMobile();
  const [step, setStep] = useState("home"); // home | capture | analyzing | review
  // Paiement bancaire de chaque pièce (tâche 8 banque-et-factures) : « payée le … (compte) » / « non liée ».
  const paiements = usePaiementsBanque();
  const [avoirFormVisible, setAvoirFormVisible] = useState(false);
  const [avoirForm, setAvoirForm] = useState({fournisseur_id:"",numero:"",date:"",montant:"",origine:""});
  const [avoirFormError, setAvoirFormError] = useState("");
  const [avoirFormSaving, setAvoirFormSaving] = useState(false);
  const [historique, setHistorique] = useState([]); // factures + reçus/tickets comptant
  const [loadingHist, setLoadingHist] = useState(true);
  // Lecture de l'historique ratée ou partielle : { factures, recus, autre } (message ou null).
  const [erreurHist, setErreurHist] = useState({ factures: null, recus: null, autre: null });
  const [filtreRapide, setFiltreRapide] = useState(FILTRES_RAPPROCHEMENT.TOUS); // onglet Factures de chantier
  const [filtreStatutFg, setFiltreStatutFg] = useState(""); // onglet Frais généraux (bandeau « à valider »)
  const [detail, setDetail] = useState(null);        // { kind, row } affiché dans la modale
  const [recherche, setRecherche] = useState("");
  // Liaisons facture ↔ BL des factures listées (colonne « BL liés »), lecture
  // seule groupée : { parFacture: Map|null, erreur, chargement }.
  const [liaisonsBl, setLiaisonsBl] = useState({ parFacture: null, erreur: null, chargement: true });
  // Affichage par tranches (« Afficher les suivants ») : revient à la première
  // tranche quand le filtre, la recherche ou l'onglet change.
  const [nbAffiches, setNbAffiches] = useState(TAILLE_TRANCHE);
  const [chantiersMap, setChantiersMap] = useState({}); // id -> { nom, couleur }
  // Chantiers tels que lus (statut, mode d'exécution, sous-traitant) : chantier
  // proposé pour la facture d'un sous-traitant (facturesSousTraitant.mjs).
  const [chantiersLus, setChantiersLus] = useState([]);
  const [lots, setLots] = useState(LOTS_DEFAUT);
  const [saisieBl, setSaisieBl] = useState(null); // { index, etat, lecture, controle, propositions, erreur, enregistrement }
  const [fournisseurs, setFournisseurs] = useState([]); // référentiel Admin → Fournisseurs
  const [photoUrl, setPhotoUrl] = useState("");
  const [photos, setPhotos] = useState([]); // [{ file, preview, mediaType }] — facture multi-pages
  const [iaErr, setIaErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [fact, setFact] = useState({ numero: "", date_facture: "", periode: "", montant_ht: "" });
  // Fournisseur de la facture : TOUJOURS un fournisseur existant (id), reconnu
  // (n° de TVA, puis autres noms, puis nom) ou choisi à la main. L'appli ne crée
  // plus jamais de fournisseur d'elle-même (cahier §4 P1).
  const [fournId, setFournId] = useState("");
  const [fournLecture, setFournLecture] = useState({ nom: "", tva: "", par: null }); // ce que l'IA a lu, et comment il a été reconnu
  const [creationFourn, setCreationFourn] = useState({ enCours: false, erreur: "" });
  const [bls, setBls] = useState([]);
  const [fichiers, setFichiers] = useState([]);
  const [archives, setArchives] = useState([]); // chemin archivé par page, dans l'ordre des pages (null = échec)
  const [archivageErr, setArchivageErr] = useState("");
  const [archivageEnCours, setArchivageEnCours] = useState(false);
  const [frais, setFrais] = useState([]);
  const [absentsFacture, setAbsentsFacture] = useState([]);
  // Facture à l'unité d'un fournisseur récapitulatif (Rexel comptant, tâche
  // 14) : raison de la reconnaissance, ou null pour une facture ordinaire.
  const [factureUnitaire, setFactureUnitaire] = useState(null);
  // Relecture avec les consignes du fournisseur choisi à la main (tâche 12) :
  // { enCours, faitePour: id du fournisseur dont les consignes ont servi }.
  const [relecture, setRelecture] = useState({ enCours: false, faitePour: "" });
  const [extraction, setExtraction] = useState(null); // { bl_numero, montant_ht, commande_id, commandeMontant, fournisseurCmd, statut }
  const fileCam = useRef(null);
  const fileGal = useRef(null);
  // Factures hors chantier (frais généraux, projet banque-et-factures tâche 6).
  // `nature` : choisie au début de la saisie ; une facture de frais généraux
  // n'a ni BL ni chantier (aucun rapprochement, aucun coût chantier).
  const [nature, setNature] = useState(NATURE_CHANTIER);
  const [ongletAccueil, setOngletAccueil] = useState(NATURE_CHANTIER);
  const FG_VIDE = { numero: "", date_facture: "", date_echeance: "", montant_ht: "", montant_tva: "", montant_ttc: "", categorie_fg: "", notes: "" };
  const [fgValeurs, setFgValeurs] = useState(FG_VIDE);
  const [fgCategorieChoisie, setFgCategorieChoisie] = useState(false); // choix humain : plus de pré-proposition
  const [facturesFg, setFacturesFg] = useState([]);
  const [fgChargement, setFgChargement] = useState(true);
  const [fgErreur, setFgErreur] = useState("");
  const loadFacturesFg = useCallback(async () => {
    setFgChargement(true);
    const { data, error } = await lireFacturesFraisGeneraux();
    setFacturesFg(data || []);
    setFgErreur(error ? (error.message || String(error)) : "");
    setFgChargement(false);
  }, []);
  useEffect(() => { loadFacturesFg(); }, [loadFacturesFg]);
  // Import groupé (tâche 1 du projet import-factures-groupe) : réservé aux
  // administrateurs, comme le dépôt de factures. Les factures « à attribuer »
  // vivent dans une table à part : elles n'entrent dans aucun chiffre ci-dessous.
  const estAdmin = profil?.role === "admin";
  const aAttribuer = useFacturesAAttribuer({ fournisseurs, profil, actif: estAdmin });
  // Ouverture par une notification (F3 : facture déposée par un sous-traitant,
  // lien « &onglet=a_attribuer ») : onglet « À attribuer », administrateurs seulement.
  useEffect(() => {
    if (ongletDemande?.onglet === ONGLET_A_ATTRIBUER && estAdmin) setOngletAccueil(ONGLET_A_ATTRIBUER);
  }, [ongletDemande, estAdmin]);
  const importGroupeRef = useRef(null);
  // Attribution d'une facture de la liste « À attribuer » (tâche 2) :
  // { ligne, nature, marquee } pendant la vérification, sinon null. Même écran,
  // mêmes contrôles, même enregistrement qu'une facture déposée seule ; seule
  // différence, la ligne est marquée attribuée après l'enregistrement réussi.
  const [attribution, setAttribution] = useState(null);
  // Tâche 5 : facture créée par la dernière attribution réussie depuis « À
  // attribuer » ({ piece: { type: "facture", id }, nom }) — la fenêtre
  // « Paiement trouvé » de Scanner un document (PropositionPaiementScan, mêmes
  // règles, administrateurs seulement) s'ouvre pour elle au retour à la liste.
  // Doublon refusé ou enregistrement en échec : jamais posée, donc pas de fenêtre.
  // Effacée dès qu'on quitte l'accueil (pas de seconde ouverture au retour).
  const [paiementAttribution, setPaiementAttribution] = useState(null);
  useEffect(() => { if (step !== "home") setPaiementAttribution(null); }, [step]);
  const proposerPaiementAttribution = (factureId) => {
    if (attribution && factureId) setPaiementAttribution({ piece: { type: "facture", id: factureId }, nom: attribution.ligne?.nom_fichier || "" });
  };
  // « Ce n'est pas un avoir » (faux positif) : lecture pour laquelle l'avoir a
  // été écarté. Liée à CETTE lecture : une nouvelle lecture remet la protection.
  const [pasUnAvoirPour, setPasUnAvoirPour] = useState(null);
  // « J'ai saisi les montants en euros » (facture en devise étrangère) : coché
  // pour CETTE facture seulement (clé = lecture ou premier fichier déposé).
  const [eurosConfirmesPour, setEurosConfirmesPour] = useState(null);
  // Plusieurs PDF déposés dans l'écran d'UNE facture (admin) : l'import groupé
  // est proposé avant toute analyse. `nbPdfUneFacture` = nombre de PDF pour
  // lequel l'utilisateur a répondu « c'est une seule facture » (0 = pas de réponse).
  const [nbPdfUneFacture, setNbPdfUneFacture] = useState(0);
  const propImportGroupe = propositionImportGroupe({
    fichiers: photos.map(p => p.file), estAdmin: estAdmin && !attribution, nbPdfRefuse: nbPdfUneFacture,
  });
  // « Importer ces N factures séparément » : retour à l'onglet « À attribuer »
  // et import groupé lancé tout de suite avec ces PDF (pas de resélection).
  const importerSeparement = () => {
    if (!aAttribuer.disponible || aAttribuer.imp.enCours) return;
    const pdf = propImportGroupe.pdf;
    setPhotos([]); setNbPdfUneFacture(0);
    setOngletAccueil(ONGLET_A_ATTRIBUER);
    setStep("home");
    aAttribuer.importer(pdf);
  };
  // Catégorie pré-proposée : celle de la dernière facture de frais généraux du fournisseur.
  const proposerCategorieFg = (fournisseurId, valeurs, dejaChoisie = fgCategorieChoisie) => {
    const prop = categorieProposee({ fournisseurId, factures: facturesFg });
    return dejaChoisie ? valeurs : { ...valeurs, categorie_fg: prop?.categorie || "" };
  };

  // Historique complet = factures + achats payés comptant. Un achat comptant =
  // commande facturée (statut_facturation='facture') NON rattachée à une facture
  // mensuelle (facture_id vide) : c'est son propre justificatif. Ainsi, décocher
  // "déjà payé" sur une saisie la retire d'ici (elle repasse en attente de facture).
  const loadHistorique = useCallback(async () => {
    setLoadingHist(true);
    // Lectures (rapprochementDonnees.js) et construction de la liste
    // (historiqueRapprochementV1.mjs), partagées avec le bloc du jour
    // « Administratif fournisseurs » du tableau de bord.
    try {
      const lectures = await chargerHistoriqueRapprochement();
      setHistorique(construireHistoriqueRapprochement(lectures));
      setErreurHist({ factures: lectures.erreurs?.factures || null, recus: lectures.erreurs?.recus || null, autre: null });
    } catch (e) {
      setErreurHist({ factures: null, recus: null, autre: e?.message || String(e) });
    }
    setLoadingHist(false);
  }, []);

  useEffect(() => { loadHistorique(); }, [loadHistorique]);

  // Liaisons BL des factures de l'historique : une lecture groupée pour la
  // liste (rapprochementDonnees.js). Échec : « BL : lecture impossible » sur
  // chaque facture, avec « Réessayer » ; la liste reste affichée.
  const loadLiaisonsBl = useCallback(async (hist) => {
    const ids = (hist || []).filter(it => !blSansObjet(it)).map(it => it.id);
    setLiaisonsBl(l => ({ ...l, erreur: null, chargement: true }));
    try {
      const { data, error } = await lireLiaisonsBlFactures(ids);
      setLiaisonsBl(error
        ? { parFacture: null, erreur: error.message || String(error), chargement: false }
        : { parFacture: regrouperLiaisonsParFacture(data), erreur: null, chargement: false });
    } catch (e) {
      setLiaisonsBl({ parFacture: null, erreur: e?.message || String(e), chargement: false });
    }
  }, []);
  useEffect(() => { if (!loadingHist) loadLiaisonsBl(historique); }, [historique, loadingHist, loadLiaisonsBl]);
  useEffect(() => { setNbAffiches(TAILLE_TRANCHE); }, [filtreRapide, recherche, ongletAccueil]);

  // Chantiers (pour afficher les noms dans le détail d'un reçu)
  useEffect(() => {
    // Table public.chantiers (Refonte Opérations, lot 1).
    chargerChantiers()
      .then((liste) => {
        const map = {};
        liste.forEach(c => { map[String(c.id)] = { nom: c.nom || c.id, couleur: c.couleur }; });
        setChantiersMap(map);
        setChantiersLus(liste);
      });
    supabase.from("fournisseurs").select(COLONNES_FOURNISSEUR).order("nom").then(({ data }) => setFournisseurs(data || []));
    loadLots().then(l => { if (Array.isArray(l) && l.length) setLots(l); }).catch(() => {});
  }, []);

  // Fournisseur retenu pour la facture. Ne crée JAMAIS de fournisseur :
  // { id: null } tant que rien n'est reconnu, choisi ou créé volontairement.
  const fournSel = fournisseurs.find(f => f.id === fournId) || null;
  const resolveFourn = () => (fournSel ? { id: fournSel.id, nom: fournSel.nom } : { id: null, nom: null });

  // Apparie une liste de BL aux commandes NON encore facturées, par NUMÉRO de
  // BL quel que soit le doc_type : une commande saisie comme "ticket" ou "bon de
  // commande" mais portant le n° de BL doit quand même être retrouvée. Pour tout
  // le reste (n° de commande, n° de facture, montant, regroupement), un bon de
  // commande n'est jamais proposé (estEngagement, rapprochementFactures.mjs).
  // Chaque livraison reçoit aussi le n° de la facture (Würth : le ticket comptoir
  // porte le même n°) ; sans n° de BL lu, le n° de livraison en tient lieu.
  // L'ordre des clés (n° de BL d'abord, ou n° de facture d'abord pour Würth)
  // est une règle du fournisseur : regles_numero.numero_facture_d_abord.
  // typeFacturation : celui de CETTE facture (une facture comptant à l'unité
  // d'un fournisseur récapitulatif est traitée « par_livraison » : aucun
  // achat du mois n'est déclaré absent de la facture).
  const matchBls = useCallback(async (blsList, fournisseur, dateFacture, factureNumero, typeFacturation = fournisseur?.type_facturation) => {
    if (!fournisseur?.id) return { matched: blsList.map(b => ({ ...b, bl_numero: b.bl_numero || b.numero_livraison || "", commande_id: null, statut: "manquant" })), missing: [] };
    const { data, error } = await supabase.from("commandes")
      .select("id, doc_type, doc_numero, numero_normalise, numero_commande_fournisseur, fournisseur_id, montant_ht, date_doc, statut_facturation, remplace_par_id")
      .eq("fournisseur_id", fournisseur.id).eq("statut_facturation", "en_attente_facture")
      // Accusé de réception = commande « BL à venir », pas un BL : la facture
      // ne s'y rapproche pas (il n'entre jamais dans le coût chantier).
      .neq("doc_type", "accuse_reception").limit(3000);
    if (error) throw error;
    const toleranceHt = Number(fournisseur.tolerance_ht ?? 0.05);
    const result = rapprocherFacture({
      fournisseurId: fournisseur.id, dateFacture, regles: fournisseur.regles_numero || {}, toleranceHt: Number(fournisseur.tolerance_ht ?? 0.05),
      periodeDebut: dateFacture ? new Date(Date.UTC(Number(dateFacture.slice(0,4)), Number(dateFacture.slice(5,7))-1, -2)).toISOString().slice(0,10) : undefined,
      periodeFin: dateFacture || undefined,
      livraisons: blsList.map(b => ({ ...b, bl_numero: b.bl_numero || b.numero_livraison || null,
        facture_numero: factureNumero || null, date_livraison: b.date_livraison || dateFacture })),
      documents: (data || []).map(d => ({ ...d, commande_numero: d.numero_commande_fournisseur })),
    });
    // Reliquat d'un bon de commande ouvert (même n° de commande, montant = reste à livrer).
    let rapprochements = result.rapprochements;
    if (rapprochements.some(r => !r.document)) {
      try {
        const bonsOuverts = await chargerBonsOuverts(fournisseur.id, toleranceHt);
        rapprochements = ajouterReliquats({ rapprochements, bons: bonsOuverts, regles: fournisseur.regles_numero || {}, toleranceHt });
      } catch (e) { console.warn("Bons de commande ouverts illisibles : reliquats non proposés.", e); }
    }
    return { matched: rapprochements.map(r => ({
      ...r.livraison, bl_numero: r.livraison.bl_numero || "",
      montant_ht: r.livraison.montant_ht ?? "",
      commande_id: r.document?.id || null, commandeMontant: r.document?.montant_ht ?? null,
      statut: r.document ? (r.conforme ? "rapproche" : "ecart") : "manquant",
      propositions: r.propositions || [], mode_rapprochement: r.mode,
      reliquats: r.reliquats || [],
    })), missing: typeFacturation === "recapitulative" ? result.absentsFacture : [] };
  }, []);

  // Règle « montant du BL » du fournisseur (Partedis : total HT facture hors
  // frais de facturation), puis appariement aux commandes de CE fournisseur.
  // Rejoué quand l'utilisateur choisit (ou crée) le fournisseur après lecture.
  const rapprocherLecture = async (p, fournisseur) => {
    const regle = appliquerRegleMontantBl({
      regles: fournisseur?.regles_numero || {},
      bls: Array.isArray(p.bls) ? p.bls : [], frais: Array.isArray(p.frais) ? p.frais : [], totalHt: p.montant_ht,
    });
    setFrais(regle.frais);
    const unitaire = estFactureUnitaire({ ...p, bls: regle.bls }, fournisseur?.regles_numero || {});
    setFactureUnitaire(unitaire.raison);
    const typeFacturation = unitaire.unitaire ? "par_livraison" : fournisseur?.type_facturation;
    // Sous-traitant sans BL lu : une « prestation sous-traitée » tient la place
    // du BL (facturesSousTraitant.mjs). Tout autre fournisseur : liste inchangée.
    const avecPrestation = (liste) => {
      const pr = prestationSousTraitee({ fournisseur, bls: liste, numero: p.numero, montantHt: p.montant_ht, frais: regle.frais });
      return pr ? [pr] : liste;
    };
    try {
      const { matched, missing } = await matchBls(regle.bls, fournisseur, p.date_facture, p.numero, typeFacturation);
      setBls(avecPrestation(matched));
      setAbsentsFacture(missing);
    } catch (err) {
      setBls(avecPrestation(regle.bls.map(b => ({ ...b, bl_numero: b.bl_numero || b.numero_livraison || "", commande_id: null, statut: "manquant" }))));
      setAbsentsFacture([]);
      setIaErr("Lecture réussie, mais rapprochement indisponible : " + err.message);
    }
  };

  // Choix manuel du fournisseur dans la liste (ou après création volontaire).
  const choisirFournisseur = async (id, liste = fournisseurs) => {
    setFournId(id);
    setFournLecture(l => ({ ...l, par: id ? "choix" : null }));
    const f = liste.find(x => x.id === id) || null;
    if (nature === NATURE_FRAIS_GENERAUX) { setFgValeurs(v => proposerCategorieFg(id, v)); return; }
    if (extraction) await rapprocherLecture(extraction, f);
  };

  // Fournisseur choisi à la main après la lecture : on peut relire la facture
  // avec SES consignes de lecture (fournisseurs.consignes_lecture). Action
  // volontaire (un appel IA de plus) ; la lecture actuelle est remplacée, le
  // fournisseur choisi est gardé. Les pages déjà archivées ne sont pas renvoyées.
  const relireAvecConsignes = async () => {
    const f = fournSel;
    if (!f?.consignes_lecture || !photos.length || relecture.enCours) return;
    setRelecture({ enCours: true, faitePour: "" }); setIaErr("");
    try {
      const p = await analyserFactureAvecRepli(photos.map(x => x.file), "", { fournisseurId: f.id });
      const tvaLue = normTva(p.tva_fournisseur) === TVA_PROFERO ? "" : (p.tva_fournisseur || "");
      setFournLecture({ nom: p.fournisseur || "", tva: tvaLue, par: "choix" });
      setFact({
        numero: p.numero || "",
        date_facture: p.date_facture || "",
        periode: p.periode || "",
        montant_ht: p.montant_ht != null ? String(p.montant_ht) : "",
      });
      setExtraction(p);
      await rapprocherLecture(p, f);
      setRelecture({ enCours: false, faitePour: f.id });
    } catch (e) {
      setRelecture({ enCours: false, faitePour: "" });
      setIaErr((e?.message || "Relecture impossible") + " — la lecture précédente est conservée.");
    }
  };

  // Action humaine volontaire : créer le fournisseur au nom lu sur la facture.
  // Même création que « Scanner un document » (creationFournisseurDonnees.js) :
  // anti-doublon (même n° de TVA, même nom), n° de TVA de Profero jamais repris.
  const creerFournisseurLu = async () => {
    const nom = (fournLecture.nom || "").trim();
    if (!nom || creationFourn.enCours) return;
    setCreationFourn({ enCours: true, erreur: "" });
    const r = await creerFournisseur({ nom, tva: fournLecture.tva }, { colonnes: COLONNES_FOURNISSEUR, confirmeProche: true });
    const f = r.fournisseur || r.existant?.fournisseur;
    if (!f) { setCreationFourn({ enCours: false, erreur: r.erreur || "Création impossible : erreur inconnue" }); return; }
    const liste = fournisseurs.some(x => x.id === f.id) ? fournisseurs : [...fournisseurs, f].sort((a, b) => String(a.nom).localeCompare(String(b.nom)));
    setFournisseurs(liste);
    setCreationFourn({ enCours: false, erreur: r.existant ? `${r.erreur} Il a été choisi, rien n'a été créé.` : "" });
    await choisirFournisseur(f.id, liste);
  };

  const nouvelleFacture = (n = NATURE_CHANTIER) => {
    setNature(n === NATURE_FRAIS_GENERAUX ? NATURE_FRAIS_GENERAUX : NATURE_CHANTIER);
    setAttribution(null); setNbPdfUneFacture(0);
    setFgValeurs(FG_VIDE); setFgCategorieChoisie(false);
    setFact({ numero: "", date_facture: "", periode: "", montant_ht: "" });
    setFournId(""); setFournLecture({ nom: "", tva: "", par: null }); setCreationFourn({ enCours: false, erreur: "" }); setRelecture({ enCours: false, faitePour: "" });
    setBls([]); setAbsentsFacture([]); setFactureUnitaire(null); setPhotoUrl(""); setPhotos([]); setFichiers([]); setArchives([]); setArchivageErr(""); setFrais([]); setExtraction(null); setIaErr(""); setSaveErr("");
    setStep("capture");
  };

  const addPhotos = (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setPhotos(prev => [...prev, ...files.map(f => ({
      file: f,
      preview: URL.createObjectURL(f),
      mediaType: f.type === "application/pdf" ? "application/pdf" : f.type,
    }))]);
  };
  const removePhoto = (i) => setPhotos(prev => prev.filter((_, j) => j !== i));

  // Résultat d'archivage page par page : fichiers n'est rempli que si TOUTES les
  // pages sont archivées (le bouton d'enregistrement en dépend). En cas d'échec,
  // on affiche l'erreur réelle renvoyée par Supabase, pas un message générique.
  const appliquerArchives = (resultats) => {
    const chemins = resultats.map(r => r?.path || null);
    setArchives(chemins);
    const echecs = resultats.filter(r => !r?.path);
    if (!echecs.length) { setFichiers(chemins); setArchivageErr(""); return; }
    setFichiers([]);
    const messages = [...new Set(echecs.map(r => r?.error || "Erreur inconnue"))].join(" · ");
    setArchivageErr(`${echecs.length} page${echecs.length > 1 ? "s" : ""} sur ${resultats.length} n’${echecs.length > 1 ? "ont" : "a"} pas pu être archivée${echecs.length > 1 ? "s" : ""}. Erreur renvoyée : ${messages}`);
  };

  // Relance uniquement l'envoi des pages en échec (pas de nouvelle analyse IA).
  const reessayerArchivage = async () => {
    if (archivageEnCours || !photos.length) return;
    setArchivageEnCours(true);
    try {
      const resultats = await Promise.all(photos.map((p, i) =>
        archives[i] ? { path: archives[i] } : deposerFichierFacture(p.file, "factures")));
      appliquerArchives(resultats);
    } finally {
      setArchivageEnCours(false);
    }
  };

  const lancerAnalyse = async () => {
    if (!photos.length) return;
    // Plusieurs PDF (admin) : pas d'analyse comme une seule facture sans réponse à l'encadré.
    if (propImportGroupe.proposer) return;
    setIaErr(""); setSaveErr(""); setArchivageErr(""); setArchives([]); setFichiers([]);
    setFact({ numero: "", date_facture: "", periode: "", montant_ht: "" });
    setFournId(""); setFournLecture({ nom: "", tva: "", par: null }); setCreationFourn({ enCours: false, erreur: "" }); setRelecture({ enCours: false, faitePour: "" });
    setBls([]); setAbsentsFacture([]); setFactureUnitaire(null); setPhotoUrl("");
    setStep("analyzing");

    const [ups, ia] = await Promise.allSettled([
      Promise.all(photos.map(p => deposerFichierFacture(p.file, "factures"))),
      lireFacture(photos.map(p => p.file), fournisseurs),
    ]);

    if (ups.status === "fulfilled") appliquerArchives(ups.value);
    else appliquerArchives(photos.map(() => ({ error: ups.reason?.message || "Erreur réseau" })));

    if (ia.status === "fulfilled" && ia.value?.p) {
      const { p, texte } = ia.value;
      // Reconnaissance : n° de TVA du fournisseur d'abord (celui du texte du PDF
      // s'il y en a un, sinon celui lu par l'IA), puis autres noms / nom.
      const tvaLue = tvaFournisseurLue(p, texte);
      const reco = reconnaitreFournisseur({ tva: tvaLue, nom: p.fournisseur || "" }, fournisseurs);
      setFournId(reco.fournisseur?.id || "");
      setFournLecture({ nom: p.fournisseur || "", tva: tvaLue, par: reco.par });
      setFact(valeursFactureLue(p));
      setExtraction(p);
      if (nature === NATURE_FRAIS_GENERAUX) {
        // Frais généraux : aucun BL à chercher, aucun rapprochement. Mêmes
        // valeurs que « Scanner un document » (valeursFactureFgDepuisLecture).
        setFgCategorieChoisie(false);
        setFgValeurs(proposerCategorieFg(reco.fournisseur?.id || "", { ...FG_VIDE, ...valeursFactureFgDepuisLecture(p) }, false));
      } else {
        await rapprocherLecture(p, reco.fournisseur);
      }
    } else {
      setIaErr((ia.status === "rejected" ? (ia.reason?.message || "Analyse impossible") : "Analyse impossible") + " — vérifie le document.");
    }
    setStep("review");
  };

  // Attribution d'une facture importée (tâche 2 import-factures-groupe) : même
  // écran de vérification que ci-dessus, déjà rempli depuis la lecture
  // stockée à l'import — AUCUNE seconde lecture. Les PDF archivés sont
  // réutilisés tels quels (chemins = fichiers de la facture, rien n'est
  // redéposé) ; leurs copies téléchargées servent aux actions qui relisent
  // la facture (« Saisir ce BL depuis la facture », consignes du fournisseur).
  // Même reconnaissance du fournisseur, mêmes valeurs, même rapprochement BL
  // (rapprocherLecture) ou même catégorie proposée (frais généraux).
  const ouvrirAttribution = async ({ ligne, nature: n, fichiers: pdfs, extraction: ext }) => {
    // Un avoir n'est JAMAIS enregistré comme facture (coût ajouté au lieu d'être retiré).
    const av = detecterAvoir(ligne, ext);
    if (av.avoir) throw new Error(texteBlocageAvoir(av));
    const nat = n === NATURE_FRAIS_GENERAUX ? NATURE_FRAIS_GENERAUX : NATURE_CHANTIER;
    const chemins = Array.isArray(ligne?.fichiers) ? ligne.fichiers : [];
    if (!pdfs?.length || pdfs.length !== chemins.length) throw new Error("PDF archivé incomplet.");
    setNature(nat);
    setFgValeurs(FG_VIDE); setFgCategorieChoisie(false);
    setFact({ numero: "", date_facture: "", periode: "", montant_ht: "" });
    setCreationFourn({ enCours: false, erreur: "" }); setRelecture({ enCours: false, faitePour: "" });
    setBls([]); setAbsentsFacture([]); setFactureUnitaire(null); setPhotoUrl(""); setFrais([]); setExtraction(null); setIaErr(""); setSaveErr("");
    setPhotos(pdfs.map(f => ({ file: f, preview: URL.createObjectURL(f), mediaType: "application/pdf" })));
    setArchives(chemins); setFichiers(chemins); setArchivageErr("");
    setAttribution({ ligne, nature: nat, marquee: false });
    const { lecture: p, raison, tva, nom } = lectureStockee(ligne, ext);
    const reco = reconnaitreFournisseur({ tva, nom }, fournisseurs);
    const fid = reco.fournisseur?.id || "";
    setFournId(fid);
    setFournLecture({ nom, tva, par: reco.par });
    if (p) {
      setFact(valeursFactureLue(p));
      setExtraction(p);
      if (nat === NATURE_FRAIS_GENERAUX) {
        setFgValeurs(proposerCategorieFg(fid, { ...FG_VIDE, ...valeursFactureFgDepuisLecture(p) }, false));
      } else {
        await rapprocherLecture(p, reco.fournisseur);
      }
    } else {
      // Illisible : champs vides à compléter à la main (jamais 0).
      setIaErr(texteLigneIllisible(raison));
      if (nat === NATURE_FRAIS_GENERAUX) setFgValeurs(proposerCategorieFg(fid, FG_VIDE, false));
    }
    setStep("review");
  };

  // Après l'enregistrement RÉUSSI de la facture : la ligne importée est
  // marquée attribuée (elle quitte la liste, son empreinte reste). Échec du
  // marquage : dit en tête de la liste (risque de doublon visible).
  const marquerSiAttribution = async (factureId, nat) => {
    if (!attribution || attribution.marquee || !factureId) return;
    setAttribution(a => (a ? { ...a, marquee: true } : a));
    await aAttribuer.marquerAttribuee({ ligne: attribution.ligne, factureId, nature: nat });
  };
  // Retour à l'accueil : une attribution ramène à la liste « À attribuer ».
  const retourAccueil = () => {
    if (attribution) setOngletAccueil(ONGLET_A_ATTRIBUER);
    setAttribution(null);
    setStep("home");
  };

  // Saisir un BL manquant : crée une commande minimale (chantier à affecter plus tard)
  // « Saisir ce BL depuis la facture » : relit la facture en ne demandant que
  // ce BL (lignes, date, n° de commande, référence client), puis fenêtre de
  // confirmation (chantier proposé, lot) avant de créer la commande.
  const listeChantiers = Object.entries(chantiersMap).map(([id, c]) => ({ id, nom: c.nom }))
    .sort((a, b) => String(a.nom).localeCompare(String(b.nom)));
  // reliquat (facultatif) : { bon, resteCentimes } — le BL créé est rattaché
  // à ce bon de commande, qui est marqué soldé (cahier §6 cas 5.2–5.3).
  const saisirBl = async (i, reliquat = null) => {
    const bl = bls[i];
    if (bl?.prestation_sous_traitee) { imputerPrestation(i); return; }
    setSaisieBl({ index: i, etat: "lecture", reliquat });
    try {
      if (!photos.length) throw new Error("La facture n'est plus chargée : relance l'analyse.");
      const lu = await analyserFactureAvecRepli(photos.map(p => p.file), bl.bl_numero || "", { fournisseurId: resolveFourn().id || "" });
      const controle = preparerLignesBl(lu?.lignes, toNum(bl.montant_ht), toleranceFournisseur);
      const lecture = {
        bl_numero: bl.bl_numero || lu?.bl_numero || "",
        date_bl: lu?.date_bl || bl.date_livraison || null,
        commande_numero: lu?.commande_numero || bl.commande_numero || null,
        reference_client: lu?.reference_client || bl.reference_client || null,
      };
      if (!controle.lignes.length) throw new Error("Aucune ligne lue pour ce BL sur la facture." + (lu?.incertitudes?.length ? " " + lu.incertitudes.join(" ") : ""));
      const propRef = proposerChantiers(lecture.reference_client, listeChantiers);
      // Sous-traitant : son chantier sous-traité s'il est seul en cours ; sinon la proposition habituelle.
      const propositions = estFournisseurSousTraitant(fournSel)
        ? propositionChantierFacture({ fournisseur: fournSel, chantiers: chantiersLus, propositionsReference: propRef, chantierDepose: attribution?.ligne?.chantier_propose_id ?? null })
        : propRef;
      setSaisieBl({ index: i, etat: "verif", lecture, controle, propositions, reliquat });
    } catch (e) {
      setSaisieBl({ index: i, etat: "erreur", reliquat, erreur: (e?.message || "Lecture impossible") + " — tu peux fermer et réessayer." });
    }
  };

  // Facture d'un sous-traitant sans BL : aucune relecture. Une ligne
  // « Prestation sous-traitée » au HT de la facture (frais déduits), nature
  // sous-traitance et chantier proposés, tout modifiable ; la commande créée
  // tient lieu de BL, la facture se valide ensuite sans écart.
  const imputerPrestation = (i) => {
    const montant = montantPrestation(fact.montant_ht, frais);
    if (montant == null) {
      setSaisieBl({ index: i, etat: "erreur", erreur: "Renseigne d'abord le montant HT de la facture (en haut de l'écran)." });
      return;
    }
    const numero = String(fact.numero || "").trim();
    setBls(prev => prev.map((b, j) => (j === i ? { ...b, bl_numero: numero, montant_ht: montant } : b)));
    const lecture = { bl_numero: numero, date_bl: fact.date_facture || null, commande_numero: null, reference_client: null };
    const controle = preparerLignesBl(lignesPrestation({ numero, montant }), montant, toleranceFournisseur);
    const propositions = propositionChantierFacture({ fournisseur: fournSel, chantiers: chantiersLus, chantierDepose: attribution?.ligne?.chantier_propose_id ?? null });
    setSaisieBl({ index: i, etat: "verif", lecture, controle, propositions, prestation: true, montant });
  };

  const creerCommandeBl = async (lignesFinales) => {
    const sb = saisieBl; if (!sb?.controle) return;
    const bl = bls[sb.index];
    const montant = sb.prestation ? sb.montant : toNum(bl.montant_ht);
    const fr = resolveFourn();
    if (!fr.id) { setSaisieBl({ ...sb, enregistrement: false, erreur: "Choisis d'abord le fournisseur de la facture (en haut de l'écran)." }); return; }
    setSaisieBl({ ...sb, enregistrement: true, erreur: "" });
    const { data: cmd, error } = await supabase.from("commandes").insert({
      type_evenement: "livraison", doc_type: "bl", doc_numero: sb.lecture.bl_numero || null,
      // Même calcul que le rapprochement (rapprochementFactures.mjs), règles du fournisseur.
      numero_normalise: numeroNormalise(sb.lecture.bl_numero, fournSel?.regles_numero),
      numero_en_attente: false, fournisseur_id: fr.id, fournisseur_nom: fr.nom,
      date_doc: sb.lecture.date_bl || fact.date_facture || null, montant_ht: montant, source: "facture",
      numero_commande_fournisseur: sb.lecture.commande_numero || null,
      livre_bon_commande_id: sb.reliquat?.bon?.id || null,
      notes: noteReferenceClient(sb.lecture.reference_client),
      saisi_par: profil?.nom || profil?.email || null,
      statut_completude: "a_completer", statut_facturation: "en_attente_facture",
    }).select("id").single();
    if (error || !cmd) { setSaisieBl({ ...sb, enregistrement: false, erreur: "Erreur création BL : " + (error?.message || "inconnue") }); return; }
    const { error: eL } = await supabase.from("commande_lignes").insert(lignesFinales.map(l => ({ ...l, commande_id: cmd.id })));
    if (eL) { setSaisieBl({ ...sb, enregistrement: false, erreur: "BL créé, mais lignes non enregistrées : " + eL.message }); return; }
    // Reliquat : ce BL livre le reste de la commande → le bon est soldé
    // (remplacé par ce BL) et sort du rapprochement.
    if (sb.reliquat?.bon?.id) {
      const { error: eS } = await supabase.from("commandes").update({ remplace_par_id: cmd.id })
        .eq("id", sb.reliquat.bon.id).is("remplace_par_id", null);
      if (eS) alert(`BL créé et rattaché à la commande, mais la commande n'a pas pu être marquée soldée : ${eS.message}`);
    }
    setBls(prev => prev.map((b, j) => j === sb.index
      ? { ...b, commande_id: cmd.id, commandeMontant: montant, fournisseurCmd: fr.nom, statut: "rapproche" }
      : b));
    setSaisieBl(null);
  };

  // Statut d'affichage d'un BL (ajoute la détection d'écart)
  // Le statut ne dépend que des montants (tolérance du fournisseur) ; le mode
  // d'appariement est conservé pour la traçabilité et affiché en badge.
  const toleranceFournisseur = Number(fournSel?.tolerance_ht ?? TOLERANCE_ECART);
  const blStatut = (b) => statutLiaisonBl(b, bls, toleranceFournisseur);

  const aucunManquant = bls.every(b => blStatut(b) !== "manquant");

  // Regroupement via n° de commande (cahier §6 cas 1.2) : l'utilisateur
  // confirme, et TOUS les BL du groupe sont liés au même achat. Le statut reste
  // calculé par statutLiaisonBl (somme des BL du groupe = montant de l'achat).
  // Proposition encore valable : aucun BL du groupe n'a été lié ou saisi
  // autrement entre-temps.
  const regroupementOuvert = (b) => {
    const p = regroupementCommandePropose(b);
    return p && p.indices.every(j => bls[j] && !bls[j].commande_id) ? p : null;
  };
  const confirmerRegroupement = (p) => {
    if (!p.indices.every(j => bls[j] && !bls[j].commande_id)) return;
    setBls(prev => prev.map((x, j) => p.indices.includes(j) ? {
      ...x, commande_id: p.document.id, commandeMontant: p.document.montant_ht,
      mode_rapprochement: p.mode, statut: null,
      avantRegroupement: { propositions: x.propositions || [], reliquats: x.reliquats || [] },
      propositions: [], reliquats: [],
    } : x));
  };
  // Défaire un regroupement confirmé (avant enregistrement) : chaque BL du
  // groupe retrouve ses propositions d'origine.
  const annulerRegroupement = (commandeId) => {
    setBls(prev => prev.map(x => x.commande_id === commandeId && x.mode_rapprochement === "regroupement_commande" && x.avantRegroupement ? {
      ...x, commande_id: null, commandeMontant: null, mode_rapprochement: null, statut: "manquant",
      propositions: x.avantRegroupement.propositions, reliquats: x.avantRegroupement.reliquats, avantRegroupement: undefined,
    } : x));
  };
  const totalBl = bls.reduce((s, b) => s + (toNum(b.montant_ht) || 0), 0);
  const montantFacture = toNum(fact.montant_ht);
  // Remarques de lecture : celles sur la TVA ne sont pas des points à vérifier
  // pour un sous-traitant en franchise ou autoliquidation (inchangé sinon).
  const incertitudesVues = incertitudesAAfficher(extraction?.incertitudes, fournSel);
  const ecartTotal = montantFacture != null ? montantFacture - totalBl - frais.reduce((n, x) => n + (toNum(x.montant_ht) || 0), 0) : null;

  // Avoir lu comme une facture (tâche 4 import-factures-groupe) : même
  // détection que l'import groupé (detectionAvoir.mjs), sur les montants
  // affichés, la lecture et les noms des fichiers. Enregistrement comme
  // facture bloqué ; « Ce n'est pas un avoir » ne débloque que si le seul
  // signe est une remarque de la lecture (jamais un montant négatif).
  const nomsFichiersSaisis = photos.map(p => p.file?.name || "");
  const avoirSaisie = detecterAvoirSaisie({
    valeurs: nature === NATURE_FRAIS_GENERAUX ? fgValeurs : { ...fact, montant_ttc: extraction?.montant_ttc },
    extraction, nomsFichiers: nomsFichiersSaisis,
  });
  const pasUnAvoir = !!extraction && pasUnAvoirPour === extraction && avoirSaisie.debloquable;
  const avoirBloque = avoirSaisie.avoir && !pasUnAvoir;
  const refuserSiAvoir = () => {
    if (!avoirBloque) return false;
    setSaveErr(texteBlocageAvoir(avoirSaisie, { contexte: "saisie" }));
    return true;
  };
  // « Ouvrir « Créer un avoir fournisseur » » : retour à l'onglet Factures de
  // chantier, formulaire existant pré-rempli (fournisseur, n°, date, montant
  // HT en NÉGATIF, facture d'origine si elle est déjà enregistrée) — à vérifier
  // avant « Enregistrer l'avoir ». Même enregistrement (creer_avoir_fournisseur).
  const ouvrirCreationAvoir = () => {
    const fg = nature === NATURE_FRAIS_GENERAUX;
    const v = fg ? fgValeurs : fact;
    const fr = resolveFourn();
    const ht = toNum(v.montant_ht);
    const origine = fr.id && avoirSaisie.numeroOrigine
      ? historique.find(it => it.kind === "facture" && it.raw?.fournisseur_id === fr.id && it.raw?.type_document !== "avoir"
          && String(it.raw?.numero || "").trim() === avoirSaisie.numeroOrigine)?.raw?.id || ""
      : "";
    setAvoirForm({ fournisseur_id: fr.id || "", numero: String(v.numero || "").trim(), date: v.date_facture || "",
      montant: ht != null ? String(-Math.abs(ht)) : "", origine });
    setAvoirFormError(""); setAvoirFormVisible(true);
    setAttribution(null); setOngletAccueil(NATURE_CHANTIER); setFiltreRapide(FILTRES_RAPPROCHEMENT.TOUS); setRecherche("");
    setStep("home");
  };
  // Facture en devise étrangère (tâche 6 import-factures-groupe) : même
  // détection que la liste « À attribuer » (detectionDevise.mjs), sur la
  // lecture et les noms des fichiers. NON bloquant : enregistrement possible
  // une fois « J'ai saisi les montants en euros » coché (écran ET couche
  // données). Aucune conversion.
  const deviseSaisie = detecterDevise({ extraction, nomsFichiers: nomsFichiersSaisis });
  const cleFactureDevise = extraction || photos[0]?.file || null;
  const eurosConfirmes = !!cleFactureDevise && eurosConfirmesPour === cleFactureDevise;
  const deviseBloque = deviseSaisie.etrangere && !eurosConfirmes;
  const enregistrementBloque = avoirBloque || deviseBloque;
  const refuserSiDevise = () => {
    if (!deviseBloque) return false;
    setSaveErr(texteRefusDevise(deviseSaisie));
    return true;
  };
  const encadreDevise = (
    <EncadreDevise T={T} dev={deviseSaisie} confirme={eurosConfirmes}
      complement={nature === NATURE_FRAIS_GENERAUX ? "" : COMPLEMENT_DEVISE_CHANTIER}
      onConfirmer={(oui) => { setEurosConfirmesPour(oui ? cleFactureDevise : null); setSaveErr(""); }} />
  );
  const encadreAvoir = (
    <EncadreAvoir T={T} av={pasUnAvoir ? null : avoirSaisie}
      montantHt={nature === NATURE_FRAIS_GENERAUX ? fgValeurs.montant_ht : fact.montant_ht}
      onOuvrirAvoir={ouvrirCreationAvoir} onPasUnAvoir={() => setPasUnAvoirPour(extraction)} />
  );

  const confirmer = async () => {
    if (saving || fichiers.length !== photos.length) return;
    if (refuserSiAvoir() || refuserSiDevise()) return;
    setSaving(true); setSaveErr("");

    const fr = resolveFourn();
    const erreurControle = controlerFactureScannee({ fournisseurId: fr.id, numero: fact.numero });
    if (erreurControle) { setSaveErr(erreurControle); setSaving(false); return; }
    // Même enregistrement que « Scanner un document » (factureScanneeDonnees.js) :
    // refus du doublon (même fournisseur + même n°), ligne « à rapprocher ».
    const r = await enregistrerFactureARapprocher({
      fournisseur: fr, valeurs: fact, fichiers, extraction, factureUnitaire: !!factureUnitaire,
      nomsFichiers: nomsFichiersSaisis, pasUnAvoir, montantsEnEuros: eurosConfirmes,
      fraisHt: frais.reduce((n, x) => n + (toNum(x.montant_ht) || 0), 0),
      saisiPar: profil?.nom || profil?.email || null,
      // Sous-traitant en franchise / autoliquidation : TVA non lue = 0 €, TTC non lu = HT.
      montantsTva: tvaAttendueNulle(fournSel)
        ? montantsTvaAEnregistrer({ montantHt: fact.montant_ht, montantTva: extraction?.montant_tva, montantTtc: extraction?.montant_ttc, fournisseur: fournSel })
        : null,
    });
    if (r.erreur) { setSaveErr(r.erreur); setSaving(false); return; }
    const f = { id: r.id };
    await marquerSiAttribution(f.id, NATURE_CHANTIER);

    // Montants lus une fois : l'écart d'un regroupement se calcule sur le groupe.
    const blsLus = bls.map(b => ({ ...b, montant_ht: toNum(b.montant_ht) }));
    const liens = bls.map((b, i) => {
      const m = toNum(b.montant_ht);
      const statut = blStatut(b);
      return {
        facture_id: f.id, commande_id: b.commande_id || null,
        bl_numero: b.bl_numero || null, montant_ht: m, statut,
        numero_commande_fournisseur: b.commande_numero || null,
        date_livraison: b.date_livraison || null,
        montant_commande_ht: b.commandeMontant,
        // Regroupement : l'écart du groupe n'est porté qu'une fois (premier BL).
        ecart_ht: ecartLiaisonBl(blsLus[i], blsLus),
        mode_rapprochement: b.mode_rapprochement || null,
      };
    });
    if (liens.length) {
      const { error: eb } = await supabase.from("facture_bl").insert(liens);
      if (eb) { setSaveErr("Facture enregistrée, mais liaisons BL non sauvées : " + eb.message); setSaving(false); return; }
    }
    if (frais.length) {
      const { data: fraisEnr, error: fraisErr } = await supabase.from("facture_frais")
        .insert(frais.map(x => ({ facture_id: f.id, libelle: x.libelle || "Frais", montant_ht: toNum(x.montant_ht) || 0 })))
        .select("id, libelle, justification");
      if (fraisErr) { setSaveErr("Facture sauvegardée, mais frais non enregistrés : " + fraisErr.message); setSaving(false); return; }
      // Affectation automatique (cahier §6 cas 7) : frais du compte ou de la
      // facture → frais généraux ; frais de livraison → chantier du BL s'il est
      // unique ; sinon rien (l'utilisateur choisit dans la fiche). Un échec
      // laisse simplement le frais « à affecter ».
      const idsAchats = [...new Set(bls.map(b => b.commande_id).filter(Boolean))];
      let chantiersBl = [];
      if (idsAchats.length) {
        const { data: lignesAchats } = await supabase.from("commande_lignes").select("chantier_id").in("commande_id", idsAchats);
        chantiersBl = (lignesAchats || []).map(x => x.chantier_id);
      }
      const plan = planAffectationFrais({
        frais: fraisEnr || [], reglesFrais: fournSel?.regles_numero?.regles_frais || {},
        fournisseurNom: fr.nom, chantiersBl,
      });
      for (const p of plan) {
        await (p.action === "frais_generaux"
          ? supabase.rpc("affecter_frais_generaux", { p_frais_id: p.id, p_justification: p.justification })
          : supabase.rpc("affecter_frais_facture", { p_frais_id: p.id, p_chantier_id: p.chantier, p_justification: p.justification }));
      }
    }
    // Statut à rapprocher jusqu’à validation atomique des écritures en base.
    setSaving(false);
    await loadHistorique();
    proposerPaiementAttribution(f.id);
    retourAccueil();
  };

  // Enregistre une facture de frais généraux (aucun BL, aucun frais, aucun
  // coût chantier). `valider` : enregistrée directement « validée ».
  const enregistrerFg = async ({ valider }) => {
    if (saving || fichiers.length !== photos.length) return;
    if (refuserSiAvoir() || refuserSiDevise()) return;
    const fr = resolveFourn();
    setSaving(true); setSaveErr("");
    const r = await enregistrerFactureFraisGeneraux({
      ...fgValeurs, fournisseur_id: fr.id, fournisseur_nom: fr.nom, fichiers, extraction,
    }, { saisiPar: profil?.nom || profil?.email || null, valider, nomsFichiers: nomsFichiersSaisis, pasUnAvoir, montantsEnEuros: eurosConfirmes });
    setSaving(false);
    if (r.erreur) { setSaveErr(r.erreur); return; }
    await marquerSiAttribution(r.id, NATURE_FRAIS_GENERAUX);
    await loadFacturesFg();
    setOngletAccueil(NATURE_FRAIS_GENERAUX);
    proposerPaiementAttribution(r.id);
    retourAccueil();
  };

  // Archive la facture SANS rapprocher les BL (période de transition / fournisseur
  // sans BL saisi). Ne crée aucune liaison et ne modifie aucune commande.
  const archiverSansRapprocher = async () => {
    if (saving || fichiers.length !== photos.length) return;
    if (refuserSiAvoir() || refuserSiDevise()) return;
    if (!confirm("Archiver cette facture sans rapprocher les BL ?\n\nAucune commande ne sera modifiée. À utiliser pour les factures d'une période antérieure à la saisie des BL, ou les fournisseurs sans BL.")) return;
    const fr = resolveFourn();
    if (!fr.id) { setSaveErr("Fournisseur non reconnu : choisis-le dans la liste, ou crée-le avec le bouton prévu."); return; }
    setSaving(true); setSaveErr("");
    const { data: archivee, error } = await supabase.from("factures").insert({
      fournisseur_id: fr.id, fournisseur_nom: fr.nom, numero: fact.numero || null,
      date_facture: fact.date_facture || null, periode: fact.periode || null,
      montant_ht: montantFacture, photo_url: null, fichiers,
      // Marque « facture à l'unité » gardée avec la lecture : la vue Achats par
      // mois ne la compte pas comme la facture mensuelle du fournisseur.
      extraction: extraction && factureUnitaire ? { ...extraction, facture_unitaire: true } : extraction,
      statut: "archivee", statut_rapprochement: "a_rapprocher", saisi_par: profil?.nom || profil?.email || null,
    }).select("id").single();
    if (error) { setSaveErr("Erreur archivage : " + error.message); setSaving(false); return; }
    await marquerSiAttribution(archivee?.id, NATURE_CHANTIER);
    setSaving(false);
    await loadHistorique();
    proposerPaiementAttribution(archivee?.id);
    retourAccueil();
  };

  // ── Styles ──
  const inputStyle = {
    width: "100%", boxSizing: "border-box", padding: "10px 12px",
    background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
    color: T.text, fontSize: 15, fontFamily: "inherit", outline: "none",
  };
  const labelStyle = {
    display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6,
    textTransform: "uppercase", color: T.textSub, marginBottom: 6,
  };
  const card = {
    background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14,
    padding: SPACING.lg, marginBottom: SPACING.md, boxShadow: CARD_SHADOW,
  };
  const titreCarte = { display: "block", fontSize: FONT.md.size, fontWeight: 800, color: T.text, marginBottom: 6 };
  const btnPrimary = (disabled) => ({
    width: "100%", padding: "14px", border: "none", borderRadius: RADIUS.md,
    background: disabled ? T.border : acc.accent, color: disabled ? T.textSub : acc.onAccent,
    fontSize: 16, fontWeight: 800, cursor: disabled ? "not-allowed" : "pointer",
    fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
  });
  const page = {
    flex: 1, minHeight: 0, overflowY: "auto",
    background: T.bg, color: T.text, fontFamily: "inherit",
    padding: SPACING.lg, paddingBottom: 96, maxWidth: 860, margin: "0 auto", boxSizing: "border-box",
  };
  // Téléphone (tâche 13d) : textes ≥ 12 px, cibles ≥ 40 px, cases agrandies,
  // sur toutes les étapes (accueil, capture, revue). Sans effet sur ordinateur.
  const styleMobile = <style>{cssMobileAchatsFinance("rappro-page")}</style>;

  const Header = ({ titre, onBack }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.lg }}>
      {onBack && (
        <button onClick={onBack} style={{
          background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
          width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center",
          color: T.text, cursor: "pointer", flexShrink: 0,
        }}><Icon as={ChevronLeft} size={20} /></button>
      )}
      <h1 style={{ margin: 0, fontSize: FONT.xl.size, fontWeight: 800, color: T.text }}>{titre}</h1>
    </div>
  );

  // Rappel en tête de l'écran de vérification d'une facture importée.
  const bandeauAttribution = attribution && (
    <div data-rappro-attribution style={{ ...card, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", background: SEMANTIC.info.bg, border: `1px solid ${SEMANTIC.info.border}` }}>
      <Icon as={Inbox} size={18} color={SEMANTIC.info.color} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 200, fontSize: FONT.sm.size, color: T.text }}>
        Facture de la liste « À attribuer » : <strong>{attribution.ligne.nom_fichier}</strong>. Valeurs reprises de la lecture faite à l'import (pas de seconde lecture) : vérifiez-les avant d'enregistrer.
      </span>
      {photos[0]?.preview && (
        <a href={photos[0].preview} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 36, padding: "0 12px", borderRadius: RADIUS.pill, border: `1px solid ${T.border}`, color: T.text, fontWeight: 700, fontSize: FONT.sm.size, textDecoration: "none" }}>
          <Icon as={FileText} size={14} /> Voir le PDF
        </a>
      )}
    </div>
  );

  const creerAvoir = async () => {
    setAvoirFormSaving(true); setAvoirFormError("");
    const {error}=await supabase.rpc("creer_avoir_fournisseur",{
      p_fournisseur_id:avoirForm.fournisseur_id||null,
      p_numero:avoirForm.numero,p_date:avoirForm.date||null,
      p_montant_ht:Number(avoirForm.montant),
      p_facture_origine_id:avoirForm.origine||null,
    });
    setAvoirFormSaving(false);
    if(error){setAvoirFormError(error.message);return;}
    setAvoirFormVisible(false);
    setAvoirForm({fournisseur_id:"",numero:"",date:"",montant:"",origine:""});
    await loadHistorique();
  };

  // ════════════ ACCUEIL ════════════
  // Présentation (demande de François du 04/12/2026, sur le modèle de
  // « Scanner un document » et de la Banque) : bandeau MobileHero avec les
  // chiffres utiles (un clic = le filtre du même nom) et le bouton « Nouvelle
  // facture » ; onglets en pastilles ; historique en tableau sur ordinateur,
  // en cartes compactes sur téléphone. Filtres, recherche, regroupement par
  // mois et chiffres : accueilRapprochement.mjs (module pur). Données, statuts,
  // fiches et enregistrements : inchangés.
  if (step === "home") {
    const maintenant = new Date();
    const moisCourant = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}`;
    const libelleMoisCourant = maintenant.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    const compte = compterAccueilRapprochement({ historique, facturesFg, mois: moisCourant, liaisonsBl });
    const histFiltre = filtrerHistoriqueRapprochement(historique, { filtre: filtreRapide, texte: recherche, mois: moisCourant, liaisonsBl });
    // Totaux par mois calculés sur TOUTES les lignes filtrées, puis découpage
    // en tranches pour l'affichage seulement (trancherGroupes).
    const groupesMois = regrouperParMoisRapprochement(histFiltre);
    const tranche = trancherGroupes(groupesMois, nbAffiches, "items");
    const q = recherche.trim();
    const filtresActifs = filtreRapide !== FILTRES_RAPPROCHEMENT.TOUS || !!q;
    const effacerFiltres = () => { setFiltreRapide(FILTRES_RAPPROCHEMENT.TOUS); setRecherche(""); };
    // Lecture ratée : signalée (tuiles « — », carte d'erreur), jamais une liste vide.
    const erreurFactures = erreurHist.factures || erreurHist.autre;
    const erreurListe = erreurHist.factures || erreurHist.recus || erreurHist.autre;
    const lectureOk = !loadingHist && !erreurListe;
    // Statut affiché : historiqueRapprochementV1.mjs (même filtre « À rapprocher » que le bloc du jour).
    const badgeInfo = (it) => {
      const { label, ton } = statutHistorique(it);
      return { label, sem: SEMANTIC[ton] };
    };
    const ouvrir = (it) => setDetail({ kind: it.kind, row: it.raw, mode: it.statut });
    const dateCourte = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);

    // ── Bandeau ──
    const valeurTuile = (n, erreur, chargement = loadingHist) => (chargement ? "…" : erreur ? "—" : String(n));
    // Case commune des bandeaux (src/mobileUI.jsx, tâche 14 : contraste relevé).
    const tuile = ({ cle, icon, couleur, label, valeur, sous, actif, onClick }) => (
      <HeroTuile key={cle} data-rappro-tuile={cle} onClick={onClick} actif={!!actif} className="rappro-tuile"
        icone={icon} couleurIcone={couleur} libelle={label} valeur={valeur} sous={sous || null}
        style={{ gap: 4, minHeight: 44 }} valeurStyle={{ fontSize: 22, lineHeight: 1.1 }}/>
    );
    const surChantier = ongletAccueil === NATURE_CHANTIER;
    const basculerFiltre = (f) => {
      const actif = surChantier && filtreRapide === f;
      setOngletAccueil(NATURE_CHANTIER);
      setFiltreRapide(actif ? FILTRES_RAPPROCHEMENT.TOUS : f);
    };
    const fgActif = ongletAccueil === NATURE_FRAIS_GENERAUX && filtreStatutFg === STATUT_FG.enregistree;
    const tuiles = [
      tuile({ cle: "a_rapprocher", icon: Receipt, couleur: "#fbbf24", label: "Factures à rapprocher",
        valeur: valeurTuile(compte.aRapprocher, erreurFactures),
        sous: erreurFactures ? "lecture impossible" : compte.plusAncienneARapprocher ? `la plus ancienne du ${dateCourte(compte.plusAncienneARapprocher)}` : "aucune en attente",
        actif: surChantier && filtreRapide === FILTRES_RAPPROCHEMENT.A_RAPPROCHER, onClick: () => basculerFiltre(FILTRES_RAPPROCHEMENT.A_RAPPROCHER) }),
      tuile({ cle: "archivees", icon: Archive, couleur: "#8ab0ff", label: "Archivées",
        valeur: valeurTuile(compte.archivees, erreurFactures),
        sous: erreurFactures ? "lecture impossible" : "sans rapprochement des BL",
        actif: surChantier && filtreRapide === FILTRES_RAPPROCHEMENT.ARCHIVEES, onClick: () => basculerFiltre(FILTRES_RAPPROCHEMENT.ARCHIVEES) }),
      tuile({ cle: "ce_mois", icon: CalendarDays, couleur: "#4ade80", label: "Documents du mois",
        valeur: valeurTuile(compte.ceMois, erreurListe),
        sous: erreurListe ? "lecture impossible" : `factures et reçus · ${libelleMoisCourant}`,
        actif: surChantier && filtreRapide === FILTRES_RAPPROCHEMENT.CE_MOIS, onClick: () => basculerFiltre(FILTRES_RAPPROCHEMENT.CE_MOIS) }),
      tuile({ cle: "fg_a_valider", icon: Building2, couleur: "#c4b5fd", label: "Frais généraux à valider",
        valeur: valeurTuile(compte.fgAValider, fgErreur, fgChargement),
        sous: fgErreur ? "lecture impossible" : "factures et tickets « Enregistrée »",
        actif: fgActif, onClick: () => {
          if (fgActif) { setFiltreStatutFg(""); return; }
          setOngletAccueil(NATURE_FRAIS_GENERAUX); setFiltreStatutFg(STATUT_FG.enregistree);
        } }),
    ];
    const boutonNouvelle = (
      <button onClick={() => nouvelleFacture(ongletAccueil === NATURE_FRAIS_GENERAUX ? NATURE_FRAIS_GENERAUX : NATURE_CHANTIER)} data-rappro-bouton-principal style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
        padding: "12px 20px", minHeight: 48, borderRadius: 13, border: "none", flexShrink: 0,
        background: acc.accent, color: acc.onAccent, fontFamily: "inherit", fontSize: 15, fontWeight: 800,
        cursor: "pointer", boxShadow: `0 6px 18px ${acc.accent}55`, whiteSpace: "nowrap",
        width: isMobile ? "100%" : undefined,
      }}>
        <Icon as={Receipt} size={19} strokeWidth={2.2} /> Nouvelle facture
      </button>
    );
    // Import groupé : administrateurs seulement. Sans la table en base, le
    // bouton ouvre l'onglet « À attribuer », qui le dit.
    const boutonImportGroupe = estAdmin && (
      <button onClick={() => {
        setOngletAccueil(ONGLET_A_ATTRIBUER);
        if (aAttribuer.disponible && !aAttribuer.imp.enCours) importGroupeRef.current?.click();
      }} data-rappro-import-groupe style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
        padding: "0 16px", minHeight: 48, borderRadius: 13, flexShrink: 0,
        background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.22)", color: "#fff",
        fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
        width: isMobile ? "100%" : undefined,
      }}>
        <Icon as={Inbox} size={17} /> Importer plusieurs factures
      </button>
    );
    const champImportGroupe = estAdmin && (
      <input ref={importGroupeRef} type="file" accept="application/pdf,.pdf" multiple hidden
        onChange={e => { aAttribuer.importer(e.target.files); e.target.value = ""; }} />
    );
    // Renvoi vers « Scanner un document » (BL, tickets) : seulement si la page est autorisée pour ce rôle.
    const peutScanner = !!onOuvrirPage && (!pageAutorisee || pageAutorisee("capture-cmd"));
    const boutonScanner = peutScanner && (
      <button onClick={() => onOuvrirPage("capture-cmd")} data-rappro-renvoi-scanner style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
        padding: "0 16px", minHeight: 48, borderRadius: 13, flexShrink: 0,
        background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.22)", color: "#fff",
        fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
        width: isMobile ? "100%" : undefined,
      }}>
        <Icon as={Camera} size={17} /> Scanner un document
      </button>
    );
    const hero = (
      <div style={{ marginBottom: 16 }}>
        {champImportGroupe}
        <MobileHero accent={acc.accent}
          eyebrow={<span style={{ textTransform: "none" }}>Factures fournisseurs et leurs BL, frais généraux, tickets de caisse</span>}
          title="Rapprochement factures"
          right={isMobile ? null : <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>{boutonScanner}{boutonImportGroupe}{boutonNouvelle}</div>}>
          <div className="rappro-tuiles" data-rappro-chiffres style={{ marginTop: 16, display: "grid", gridTemplateColumns: `repeat(${tuiles.length}, minmax(0, 1fr))`, gap: 10 }}>
            {tuiles}
          </div>
          {isMobile && <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 8 }}>{boutonNouvelle}{boutonImportGroupe}{boutonScanner}</div>}
        </MobileHero>
      </div>
    );

    // ── Onglets (pastilles du kit) ──
    const onglets = [
      { id: NATURE_CHANTIER, label: "Factures de chantier", icon: Receipt, count: lectureOk ? compte.total : null },
      { id: NATURE_FRAIS_GENERAUX, label: "Frais généraux", icon: Building2, count: fgChargement || fgErreur ? null : facturesFg.length },
      { id: ONGLET_TICKETS, label: "Tickets de caisse", icon: ShoppingCart },
      ...(estAdmin ? [{ id: ONGLET_A_ATTRIBUER, label: "À attribuer", icon: Inbox, count: aAttribuer.disponible ? aAttribuer.lignes.length : null }] : []),
    ];

    // ── Barre d'outils de l'onglet « Factures de chantier » ──
    const hauteur = isMobile ? 44 : 40;
    const boutonOutil = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: hauteur, padding: "0 14px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 13.5, fontWeight: 700, cursor: "pointer", boxShadow: CARD_SHADOW, whiteSpace: "nowrap" };
    const champRecherche = (
      <div style={{ position: "relative", flex: 1, minWidth: isMobile ? 0 : 260 }}>
        <Icon as={Search} size={16} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textSub, pointerEvents: "none" }} />
        <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Rechercher (fournisseur, n°…)"
          style={{ ...inputStyle, height: hauteur, padding: "0 12px", paddingLeft: 36, paddingRight: recherche ? 40 : 12, fontSize: isMobile ? 16 : 14, borderRadius: 12, background: T.surface, boxShadow: CARD_SHADOW }} />
        {recherche && (
          <button onClick={() => setRecherche("")} aria-label="Effacer la recherche" style={{ position: "absolute", right: 2, top: "50%", transform: "translateY(-50%)", width: 40, height: 40, background: "transparent", border: "none", color: T.textSub, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon as={X} size={16} />
          </button>
        )}
      </div>
    );
    const boutonAvoir = (
      <button onClick={() => setAvoirFormVisible(v => !v)} aria-expanded={avoirFormVisible} style={{ ...boutonOutil, width: isMobile ? "100%" : undefined }}>
        <Icon as={avoirFormVisible ? X : Undo2} size={15} /> {avoirFormVisible ? "Fermer" : "Créer un avoir fournisseur"}
      </button>
    );
    const NB_FILTRE = {
      [FILTRES_RAPPROCHEMENT.TOUS]: compte.total, [FILTRES_RAPPROCHEMENT.A_RAPPROCHER]: compte.aRapprocher,
      [FILTRES_RAPPROCHEMENT.RAPPROCHEES]: compte.rapprochees, [FILTRES_RAPPROCHEMENT.ARCHIVEES]: compte.archivees,
      [FILTRES_RAPPROCHEMENT.RECUS]: compte.recus, [FILTRES_RAPPROCHEMENT.CE_MOIS]: compte.ceMois,
      [FILTRES_RAPPROCHEMENT.ECART_BL]: compte.ecartBl,
    };
    // Compte d'une pastille : « … » pendant la lecture, « — » si la lecture
    // des liaisons BL a échoué (pastille « Écart ou BL manquant »), jamais 0.
    const nbPastille = (f) => {
      if (!lectureOk) return "…";
      if (f === FILTRES_RAPPROCHEMENT.ECART_BL && NB_FILTRE[f] == null) return liaisonsBl.erreur ? "—" : "…";
      return NB_FILTRE[f];
    };
    const pastilleFiltre = (f) => {
      const sel = filtreRapide === f;
      return (
        <button key={f} onClick={() => setFiltreRapide(f)} aria-pressed={sel} data-rappro-filtre={f} style={{
          flex: "0 0 auto", display: "inline-flex", alignItems: "center", gap: 6, minHeight: hauteur,
          padding: "0 14px", borderRadius: 12, cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap",
          background: sel ? `linear-gradient(135deg, ${acc.accent}, ${acc.accent}cc)` : T.surface,
          color: sel ? acc.onAccent : T.textSub, border: `1px solid ${sel ? "transparent" : T.border}`,
          boxShadow: sel ? `0 5px 14px ${acc.accent}55` : CARD_SHADOW,
        }}>{LIBELLES_FILTRES_RAPPROCHEMENT[f]}<span style={{ fontSize: 11, fontWeight: 800, opacity: 0.85 }}>· {nbPastille(f)}</span></button>
      );
    };
    const filtresRapides = (
      <div style={{ display: "flex", gap: 6, flexWrap: isMobile ? "nowrap" : "wrap", overflowX: isMobile ? "auto" : "visible", WebkitOverflowScrolling: "touch", paddingBottom: 2 }}>
        {Object.values(FILTRES_RAPPROCHEMENT).map(pastilleFiltre)}
        {filtresActifs && (
          <button onClick={effacerFiltres} style={{ flex: "0 0 auto", minHeight: hauteur, padding: "0 12px", borderRadius: 12, border: "none", background: "transparent", color: SEMANTIC.info.color, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", textDecoration: "underline", whiteSpace: "nowrap" }}>
            Effacer les filtres
          </button>
        )}
      </div>
    );
    const barreOutils = (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: SPACING.md }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexDirection: isMobile ? "column" : "row" }}>
          {isMobile ? <div style={{ width: "100%" }}>{champRecherche}</div> : champRecherche}
          {boutonAvoir}
        </div>
        {filtresRapides}
      </div>
    );

    // ── Formulaire « Nouvel avoir fournisseur » (mêmes champs, même enregistrement) ──
    const formulaireAvoir = avoirFormVisible && (
      <div style={{ ...card, borderRadius: 16, boxShadow: CARD_SHADOW, borderLeft: `3px solid ${acc.accent}`, marginBottom: SPACING.md }}>
        <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>Nouvel avoir fournisseur</div>
        <p style={{ fontSize: FONT.sm.size, color: T.textSub, margin: "4px 0 12px" }}>Saisir le montant HT en négatif. Aucun coût chantier ne change avant ventilation et clôture de l'avoir.</p>
        <div className="responsive-grid-2" style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10 }}>
          <div>
            <label style={labelStyle}>Fournisseur</label>
            <select value={avoirForm.fournisseur_id} onChange={e=>setAvoirForm(f=>({...f,fournisseur_id:e.target.value,origine:""}))} style={inputStyle}>
              <option value="">Choisir le fournisseur</option>
              {fournisseurs.map(f=><option key={f.id} value={f.id}>{f.nom}</option>)}
            </select>
          </div>
          <div><label style={labelStyle}>Numéro de l'avoir</label><input style={inputStyle} placeholder="Numéro de l'avoir" value={avoirForm.numero} onChange={e=>setAvoirForm(f=>({...f,numero:e.target.value}))}/></div>
          <div><label style={labelStyle}>Date</label><input type="date" style={inputStyle} value={avoirForm.date} onChange={e=>setAvoirForm(f=>({...f,date:e.target.value}))}/></div>
          <div><label style={labelStyle}>Montant HT (négatif)</label><input type="number" step="0.01" max="-0.01" style={inputStyle} placeholder="Montant HT négatif" value={avoirForm.montant} onChange={e=>setAvoirForm(f=>({...f,montant:e.target.value}))}/></div>
        </div>
        <label style={{ ...labelStyle, marginTop: 10 }}>Facture d'origine</label>
        <select style={inputStyle} value={avoirForm.origine} onChange={e=>setAvoirForm(f=>({...f,origine:e.target.value}))}>
          <option value="">Facture d'origine (facultative)</option>
          {historique.filter(it=>it.kind==="facture"&&it.raw?.fournisseur_id===avoirForm.fournisseur_id&&it.raw?.type_document!=="avoir").map(it=><option key={it.raw.id} value={it.raw.id}>{it.raw.numero} — {it.raw.date_facture}</option>)}
        </select>
        <button disabled={avoirFormSaving||!avoirForm.fournisseur_id||!avoirForm.numero.trim()||!avoirForm.date||!(Number(avoirForm.montant)<0)} onClick={creerAvoir}
          style={{...btnPrimary(avoirFormSaving||!avoirForm.fournisseur_id||!avoirForm.numero.trim()||!avoirForm.date||!(Number(avoirForm.montant)<0)), marginTop: 12}}>
          {avoirFormSaving ? <Icon as={Loader2} size={18} className="spin" /> : <Icon as={Check} size={18} strokeWidth={2.5} />} Enregistrer l'avoir
        </button>
        {avoirFormError&&<p style={{color:SEMANTIC.danger.color, fontSize: FONT.sm.size, fontWeight: 600}}>{avoirFormError}</p>}
      </div>
    );

    // ── États : chargement, erreur, vide, aucun résultat (distincts) ──
    const carteEtat = (contenu, sem, data) => (
      <div {...data} style={{ ...card, borderRadius: 16, boxShadow: sem ? "none" : CARD_SHADOW, textAlign: "center", padding: "32px 20px", color: T.textSub, ...(sem ? { borderColor: sem.border, borderLeft: `3px solid ${sem.color}`, background: sem.bg, textAlign: "left", padding: "16px 18px" } : {}) }}>{contenu}</div>
    );
    const iconeVide = (ic) => (
      <div style={{ width: 52, height: 52, borderRadius: 16, margin: "0 auto 12px", background: T.card || T.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Icon as={ic} size={24} style={{ opacity: 0.55 }} />
      </div>
    );
    const etatListe = loadingHist ? carteEtat(
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Icon as={Loader2} size={20} className="spin" /> Chargement des factures et reçus…</span>,
      null, { "data-rappro-chargement": true }
    ) : erreurListe && historique.length === 0 ? carteEtat(
      <div role="alert">
        <div style={{ fontWeight: 800, color: SEMANTIC.danger.color, marginBottom: 4 }}>Les factures et reçus n'ont pas pu être lus.</div>
        <div style={{ fontSize: FONT.sm.size, color: T.text, marginBottom: 12 }}>Ce n'est pas une liste vide : la lecture a échoué ({erreurListe}).</div>
        <button onClick={loadHistorique} style={boutonOutil}><Icon as={RefreshCw} size={15} /> Réessayer</button>
      </div>, SEMANTIC.danger, { "data-rappro-erreur": true }
    ) : historique.length === 0 ? carteEtat(
      <div>
        {iconeVide(Inbox)}
        <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.textSub }}>Aucune facture ni reçu pour l'instant.</div>
        <div style={{ fontSize: FONT.sm.size, marginTop: 6 }}>Touchez « Nouvelle facture » pour photographier ou déposer la première.</div>
      </div>, null, { "data-rappro-vide": true }
    ) : histFiltre.length === 0 ? carteEtat(
      <div>
        {iconeVide(Search)}
        <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.textSub }}>
          {q ? `Aucun résultat pour « ${q} »` : "Aucun document ne correspond à ce filtre"}{q && filtreRapide !== FILTRES_RAPPROCHEMENT.TOUS ? " avec ce filtre" : ""}.
        </div>
        {erreurListe && <div style={{ fontSize: FONT.sm.size, marginTop: 6, color: SEMANTIC.warning.color }}>Attention : la liste est incomplète (lecture en échec), ce résultat peut être faux.</div>}
        {filtreRapide === FILTRES_RAPPROCHEMENT.ECART_BL && liaisonsBl.erreur && <div data-rappro-bl-illisible style={{ fontSize: FONT.sm.size, marginTop: 6, color: SEMANTIC.danger.color }}>Les BL liés n'ont pas pu être lus : ce filtre ne peut pas être calculé (ce n'est pas « aucun écart »). <button onClick={() => loadLiaisonsBl(historique)} style={{ ...boutonOutil, minHeight: 32, marginLeft: 6 }}><Icon as={RefreshCw} size={14} /> Réessayer</button></div>}
        {filtreRapide === FILTRES_RAPPROCHEMENT.ECART_BL && !liaisonsBl.erreur && liaisonsBl.chargement && <div style={{ fontSize: FONT.sm.size, marginTop: 6 }}>Lecture des BL liés en cours…</div>}
        <button onClick={effacerFiltres} style={{ ...boutonOutil, marginTop: 14 }}>Effacer les filtres</button>
      </div>, null, { "data-rappro-aucun-resultat": true }
    ) : null;

    // ── Historique : tableau (ordinateur) ou cartes compactes (téléphone) ──
    const libelleDoc = (it) => (it.kind === "facture" ? "Facture" : it.statut === "facture30j" ? "Facture (30j)" : "Reçu comptant");
    const pastilleType = (it) => (
      <span title={libelleDoc(it)} style={{
        display: "inline-flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size, fontWeight: 700,
        padding: "3px 8px", borderRadius: RADIUS.pill, background: T.card || T.bg, border: `1px solid ${T.border}`,
        color: T.textSub, whiteSpace: "nowrap",
      }}>
        <Icon as={it.kind === "facture" ? Receipt : FileText} size={12} style={{ color: acc.accent }} />
        {libelleDoc(it)}
      </span>
    );
    const badge = (it) => {
      const b = badgeInfo(it);
      return <span style={{ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 9px", borderRadius: RADIUS.pill, color: b.sem.color, background: b.sem.bg, border: `1px solid ${b.sem.border}`, whiteSpace: "nowrap", flexShrink: 0 }}>{b.label}</span>;
    };
    // Date du document ; à défaut, date de saisie, dite comme telle.
    const dateTexte = (it) => {
      const dateDoc = it.kind === "facture" ? it.raw?.date_facture : it.raw?.date_doc;
      const d = dateCourte(it.dateISO);
      if (!d) return <span style={{ fontStyle: "italic", color: T.textSub }}>sans date</span>;
      return dateDoc ? d : <span title="Date du document non renseignée : date de saisie">{d} <span style={{ color: T.textSub, fontSize: FONT.xs.size }}>(saisie)</span></span>;
    };
    const montantTexte = (it) => (it.montant != null
      ? `${fmtEur(it.montant)} € HT`
      : <span style={{ color: T.textSub, fontWeight: 500, fontStyle: "italic" }}>non renseigné</span>);
    // BL liés (demande du 04/12/2026) : même règle que la fiche (liaisonsBlFacture.mjs).
    const blLies = (it) => {
      const r = resumeBlFacture(it, liaisonsBl);
      if (r.etat === "sans_objet") return <span title="Pas de BL pour un reçu, un ticket ou un avoir" data-rappro-bl={r.etat} style={{ color: T.textMuted }}>—</span>;
      if (r.etat === "lecture_impossible") return (
        <span data-rappro-bl={r.etat} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, fontWeight: 700, color: SEMANTIC.danger.color, whiteSpace: "nowrap" }}>
          {r.texte}
          <button onClick={e => { e.stopPropagation(); loadLiaisonsBl(historique); }} title={`Réessayer (${liaisonsBl.erreur})`} aria-label="Réessayer la lecture des BL" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, borderRadius: 8, border: `1px solid ${T.border}`, background: T.surface, color: T.text, cursor: "pointer" }}><Icon as={RefreshCw} size={13} /></button>
        </span>
      );
      if (r.etat === "chargement") return <span data-rappro-bl={r.etat} style={{ color: T.textSub }}>…</span>;
      const sem = r.ton ? SEMANTIC[r.ton] : null;
      return <span data-rappro-bl={r.etat} style={{ fontSize: FONT.xs.size, fontWeight: 700, whiteSpace: "nowrap", color: sem ? sem.color : T.textSub, fontStyle: sem ? "normal" : "italic" }}>{r.texte}</span>;
    };
    // Paiement bancaire (tâche 8 banque-et-factures) : factures et tickets seulement.
    const paiementDe = (it) => ((it.kind === "facture" || it.raw?.doc_type === "ticket")
      ? <MentionPaiement T={T} paiements={paiements} type={it.kind === "facture" ? "facture" : "commande"} id={it.raw?.id} />
      : <span title="Le suivi bancaire porte sur les factures et les tickets" style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>sans objet</span>);
    const enTeteMois = (g) => (
      <>
        <span style={{ textTransform: "capitalize" }}>{moisLabel(g.mois)}</span>
        <span style={{ color: T.textSub, fontWeight: 600 }}> · {g.nbLignes ?? g.items.length} doc · {fmtEur(g.total)} € HT{g.sansMontant ? ` · ${g.sansMontant} sans montant, non compté${g.sansMontant > 1 ? "s" : ""}` : ""}</span>
        {g.coupe && <span data-rappro-mois-coupe style={{ color: T.textSub, fontWeight: 600, fontStyle: "italic" }}> · {g.items.length} affiché{g.items.length > 1 ? "s" : ""} sur {g.nbLignes}, suite avec « Afficher les suivants »</span>}
      </>
    );
    const carteMobile = (it, i) => (
      <div key={it.key} role="button" tabIndex={0} data-rappro-document data-kind={it.kind}
        onClick={() => ouvrir(it)} onKeyDown={e => { if (e.key === "Enter") ouvrir(it); }}
        style={{ display: "flex", flexDirection: "column", gap: 4, padding: "11px 14px", minHeight: 56, borderTop: i ? `1px solid ${T.border}` : "none", cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, minWidth: 0 }}>
          <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 15, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.fournisseur || "Fournisseur ?"}</span>
          <span style={{ fontWeight: 800, fontSize: 14, color: T.text, whiteSpace: "nowrap", flexShrink: 0 }}>{montantTexte(it)}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: FONT.xs.size + 1, color: T.textSub }}>
          {pastilleType(it)}
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.numero ? `N° ${it.numero}` : "sans n°"} · {dateTexte(it)}</span>
        </div>
        {!blSansObjet(it) && <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, display: "flex", alignItems: "center", gap: 6 }}>BL liés : {blLies(it)}</div>}
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}>{paiementDe(it)}</div>
          {badge(it)}
        </div>
      </div>
    );
    const enTetes = ["Type", "Fournisseur · n°", "Date", "Montant HT", "BL liés", "Paiement banque", "État"];
    const tableau = (
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size + 1, minWidth: 980 }}>
          <thead>
            <tr style={{ textAlign: "left", color: T.textSub, background: T.card || T.bg }}>
              {enTetes.map((h, k) => (
                <th key={h} style={{ padding: "10px 14px", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", borderBottom: `1px solid ${T.border}`, textAlign: k === 3 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tranche.groupes.map(g => (
              <React.Fragment key={g.mois}>
                <tr>
                  <td colSpan={enTetes.length} style={{ padding: "14px 14px 6px", fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, borderBottom: `1px solid ${T.border}` }}>{enTeteMois(g)}</td>
                </tr>
                {g.items.map(it => (
                  <tr key={it.key} className="rappro-ligne" tabIndex={0} data-rappro-document data-kind={it.kind}
                    onClick={() => ouvrir(it)} onKeyDown={e => { if (e.key === "Enter") ouvrir(it); }}
                    style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
                    <td style={{ padding: "9px 14px", whiteSpace: "nowrap" }}>{pastilleType(it)}</td>
                    <td style={{ padding: "9px 14px", minWidth: 220 }}>
                      <div style={{ fontWeight: 700, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>{it.fournisseur || "Fournisseur ?"}</div>
                      <div style={{ fontSize: FONT.xs.size, color: T.textSub, whiteSpace: "nowrap" }}>{it.numero ? `N° ${it.numero}` : "sans n°"}</div>
                    </td>
                    <td style={{ padding: "9px 14px", whiteSpace: "nowrap", color: T.text }}>{dateTexte(it)}</td>
                    <td style={{ padding: "9px 14px", textAlign: "right", whiteSpace: "nowrap", fontWeight: 700, color: T.text }}>{montantTexte(it)}</td>
                    <td style={{ padding: "9px 14px" }}>{blLies(it)}</td>
                    <td style={{ padding: "9px 14px", maxWidth: 280 }}>{paiementDe(it)}</td>
                    <td style={{ padding: "9px 14px" }}>{badge(it)}</td>
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    );
    const listeHistorique = (
      <div data-rappro-historique>
        {isMobile ? tranche.groupes.map(g => (
          <div key={g.mois} style={{ marginBottom: SPACING.md }}>
            <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, margin: "4px 2px 8px" }}>{enTeteMois(g)}</div>
            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: CARD_SHADOW, overflow: "hidden" }}>
              {g.items.map(carteMobile)}
            </div>
          </div>
        )) : (
          <div style={{ ...card, borderRadius: 16, boxShadow: CARD_SHADOW, padding: 0, overflow: "hidden" }}>{tableau}</div>
        )}
        <div style={{ padding: "4px 4px 10px", fontSize: FONT.xs.size + 1, color: T.textSub }}>
          {tranche.restants > 0
            ? `${tranche.affiches} document${tranche.affiches > 1 ? "s" : ""} affiché${tranche.affiches > 1 ? "s" : ""} sur ${histFiltre.length}${filtresActifs ? ` (filtrés parmi ${historique.length})` : ""}`
            : `${histFiltre.length} document${histFiltre.length > 1 ? "s" : ""} affiché${histFiltre.length > 1 ? "s" : ""}${filtresActifs ? ` sur ${historique.length}` : ""}`}
        </div>
        <BoutonAfficherSuivants T={T} restants={tranche.restants} onClick={() => setNbAffiches(n => n + TAILLE_TRANCHE)} />
      </div>
    );

    return (
      <div className="rappro-accueil rappro-page" style={{ ...page, maxWidth: 1240, width: "100%", padding: isMobile ? "14px 12px" : "28px 32px", paddingBottom: isMobile ? 150 : 96 }}>
        {styleMobile}
        {hero}
        <div style={{ marginBottom: SPACING.md }}>
          <MobileTabs tabs={onglets} value={ongletAccueil} onChange={setOngletAccueil} accent={acc.accent} onAccent={acc.onAccent} T={T} />
        </div>
        {estAdmin && paiementAttribution && (
          <div data-rappro-attribution-paiement style={{ ...card, padding: "10px 16px" }}>
            <div style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text }}>Facture attribuée{paiementAttribution.nom ? ` : ${paiementAttribution.nom}` : ""}</div>
            <PropositionPaiementScan T={T} acc={acc} estAdmin={estAdmin} piece={paiementAttribution.piece} />
          </div>
        )}
        {ongletAccueil === ONGLET_A_ATTRIBUER && estAdmin ? (
          <ListeAAttribuer T={T} acc={acc} isMobile={isMobile} aa={aAttribuer} fournisseurs={fournisseurs} chantiersMap={chantiersMap} onAttribuer={ouvrirAttribution} onFraisGenerauxEnregistres={loadFacturesFg} estAdmin={estAdmin} />
        ) : ongletAccueil === ONGLET_TICKETS ? (
          <OngletTicketsCaisse T={T} acc={acc} chantiers={chantiers} paiements={paiements} />
        ) : ongletAccueil === NATURE_FRAIS_GENERAUX ? (
          <ListeFacturesFraisGeneraux T={T} acc={acc} factures={facturesFg} chargement={fgChargement} erreur={fgErreur}
            onNouvelle={() => nouvelleFacture(NATURE_FRAIS_GENERAUX)} onRecharger={loadFacturesFg} paiements={paiements}
            filtreStatut={filtreStatutFg} onFiltreStatut={setFiltreStatutFg} />
        ) : (<>
          {barreOutils}
          {formulaireAvoir}
          {/* Lecture partielle : la liste affichée est incomplète — dit, jamais tu. */}
          {!loadingHist && erreurListe && historique.length > 0 && (
            <div role="alert" data-rappro-liste-incomplete style={{ ...card, boxShadow: "none", padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", borderColor: SEMANTIC.warning.border, borderLeft: `3px solid ${SEMANTIC.warning.color}`, background: SEMANTIC.warning.bg }}>
              <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 200, fontSize: FONT.sm.size, color: T.text }}>
                Liste incomplète : {erreurHist.factures ? `factures non lues (${erreurHist.factures})` : `reçus et factures 30j non lus (${erreurHist.recus})`}. Les chiffres concernés sont remplacés par « — ».
              </span>
              <button onClick={loadHistorique} style={boutonOutil}><Icon as={RefreshCw} size={15} /> Réessayer</button>
            </div>
          )}
          {etatListe || listeHistorique}
        </>)}
        {detail && <HistoDetail item={detail} chantiersMap={chantiersMap} fournisseur={detail.kind === "facture" ? fournisseurs.find(f => f.id === detail.raw?.fournisseur_id) || null : null} T={T} acc={acc} onClose={() => setDetail(null)} onValidated={loadHistorique} />}
        <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}
          .rappro-ligne:hover > td{background:${T.card || T.bg}}
          @media (max-width: 1000px) { .rappro-tuiles { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }`}</style>
      </div>
    );
  }

  // ════════════ CAPTURE (multi-pages) ════════════
  if (step === "capture") {
    return (
      <div className="rappro-page" style={page}>
        {styleMobile}
        <Header titre="Nouvelle facture" onBack={() => setStep("home")} />

        {/* Choix au début : facture de chantier (BL, coûts chantier) ou frais généraux (ni BL ni chantier). */}
        <div style={card}>
          <label style={labelStyle}>Type de facture</label>
          <div className="responsive-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[[NATURE_CHANTIER, "Facture de chantier", "Matériaux livrés : BL rapprochés, coût des chantiers"],
              [NATURE_FRAIS_GENERAUX, "Frais généraux", "Loyer, assurance, téléphone, carburant… : ni BL ni chantier"]].map(([id, titre, sous]) => {
              const actif = nature === id;
              return (
                <button key={id} onClick={() => setNature(id)} aria-pressed={actif} style={{
                  textAlign: "left", padding: "12px", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit",
                  border: `2px solid ${actif ? acc.accent : T.border}`, background: actif ? acc.bg10 : T.bg, color: T.text,
                }}>
                  <div style={{ fontWeight: 800, fontSize: FONT.base.size, display: "flex", alignItems: "center", gap: 6 }}>
                    {actif && <Icon as={CheckCircle2} size={16} color={acc.accent} />}{titre}
                  </div>
                  <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 2 }}>{sous}</div>
                </button>
              );
            })}
          </div>
        </div>

        <input ref={fileCam} type="file" accept="image/*" capture="environment" hidden
          onChange={e => { addPhotos(e.target.files); e.target.value = ""; }} />
        <input ref={fileGal} type="file" accept="image/*,application/pdf" multiple hidden
          onChange={e => { addPhotos(e.target.files); e.target.value = ""; }} />

        {photos.length > 0 && (
          <div style={card}>
            <label style={labelStyle}>{photos.length} page{photos.length > 1 ? "s" : ""} capturée{photos.length > 1 ? "s" : ""}</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {photos.map((ph, i) => (
                <div key={i} style={{ position: "relative", width: 72, height: 72 }}>
                  {ph.mediaType === "application/pdf"
                    ? <div style={{ width: 72, height: 72, borderRadius: RADIUS.md, background: T.bg, border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon as={FileText} size={22} color={T.textSub} /></div>
                    : <img src={ph.preview} alt="" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: RADIUS.md, border: `1px solid ${T.border}` }} />}
                  <button onClick={() => removePhoto(i)} aria-label="Retirer" style={{ position: "absolute", top: -7, right: -7, width: 22, height: 22, borderRadius: "50%", background: SEMANTIC.danger.color, color: "#fff", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, lineHeight: 1 }}>×</button>
                  <span style={{ position: "absolute", bottom: -6, left: -6, minWidth: 18, height: 18, padding: "0 4px", borderRadius: 9, background: acc.accent, color: acc.onAccent, fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <button onClick={() => fileCam.current?.click()} style={{
          width: "100%", padding: "13px", borderRadius: RADIUS.md, cursor: "pointer",
          border: `1px solid ${T.border}`, background: T.surface, color: T.text,
          fontFamily: "inherit", fontWeight: 600, fontSize: 15, marginBottom: SPACING.sm,
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        }}>
          <Icon as={Camera} size={18} /> {photos.length ? "Ajouter une page (photo)" : "Prendre une photo"}
        </button>
        <button onClick={() => fileGal.current?.click()} style={{
          width: "100%", padding: "13px", borderRadius: RADIUS.md, cursor: "pointer",
          border: `1px solid ${T.border}`, background: T.surface, color: T.text,
          fontFamily: "inherit", fontWeight: 600, fontSize: 15, marginBottom: SPACING.lg,
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        }}>
          <Icon as={ImageIcon} size={18} /> Galerie / PDF
        </button>

        {propImportGroupe.proposer && (
          <div role="alert" data-rappro-proposition-import-groupe style={{ ...card, boxShadow: "none", borderColor: SEMANTIC.warning.border, borderLeft: `3px solid ${SEMANTIC.warning.color}`, background: SEMANTIC.warning.bg }}>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ flex: 1, fontSize: FONT.sm.size, color: T.text, fontWeight: 700 }}>{texteProposition(propImportGroupe.nbPdf)}</div>
            </div>
            <button data-rappro-importer-separement onClick={importerSeparement} disabled={!aAttribuer.disponible || aAttribuer.imp.enCours}
              style={{ ...btnPrimary(!aAttribuer.disponible || aAttribuer.imp.enCours), marginTop: SPACING.sm }}>
              <Icon as={Inbox} size={19} strokeWidth={2.2} /> Importer ces {propImportGroupe.nbPdf} factures séparément
            </button>
            {!aAttribuer.disponible && (
              <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 4 }}>
                {aAttribuer.absente ? "Import groupé indisponible : la base n'est pas encore à jour." : aAttribuer.chargement ? "Import groupé en préparation, patientez un instant…" : "Import groupé indisponible pour le moment (la liste « À attribuer » n'a pas pu être lue)."}
              </div>
            )}
            {aAttribuer.imp.enCours && <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 4 }}>Un import groupé est déjà en cours : attendez qu'il se termine.</div>}
            <button data-rappro-une-seule-facture onClick={() => setNbPdfUneFacture(propImportGroupe.nbPdf)}
              style={{ background: "transparent", border: "none", padding: "8px 0 0", color: T.textSub, textDecoration: "underline", fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer" }}>
              Non, c'est une seule facture en plusieurs PDF
            </button>
          </div>
        )}

        <button onClick={lancerAnalyse} disabled={!photos.length || propImportGroupe.proposer} style={btnPrimary(!photos.length || propImportGroupe.proposer)}>
          <Icon as={Search} size={20} strokeWidth={2.2} />
          {photos.length ? `Analyser (${photos.length} page${photos.length > 1 ? "s" : ""})` : "Analyser"}
        </button>
      </div>
    );
  }

  // ════════════ ANALYSE ════════════
  if (step === "analyzing") {
    return (
      <div className="rappro-page" style={{ ...page, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "70vh" }}>
        {styleMobile}
        {photos[0]?.preview && photos[0]?.mediaType !== "application/pdf" && <img src={photos[0].preview} alt="" style={{ width: 160, height: 160, objectFit: "cover", borderRadius: RADIUS.lg, marginBottom: SPACING.lg, opacity: 0.5 }} />}
        <Icon as={Loader2} size={34} color={acc.accent} className="spin" />
        <div style={{ marginTop: SPACING.md, fontSize: FONT.md.size, fontWeight: 600 }}>Analyse de la facture…</div>
        <div style={{ marginTop: 4, fontSize: FONT.sm.size, color: T.textSub }}>
          {photos.length > 1 ? `${photos.length} pages` : "1 page"} · {nature === NATURE_FRAIS_GENERAUX ? "lecture du fournisseur et des montants" : "lecture des numéros de BL référencés"}
        </div>
        <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
      </div>
    );
  }

  // ════════════ REVUE — FACTURE DE FRAIS GÉNÉRAUX (sans BL) ════════════
  if (nature === NATURE_FRAIS_GENERAUX) {
    return (
      <div className="rappro-page" style={page}>
        {styleMobile}
        <Header titre="Facture de frais généraux" onBack={retourAccueil} />
        {bandeauAttribution}
        <RevueFactureFraisGeneraux T={T} acc={acc} encadreAvoir={encadreAvoir} avoirBloque={avoirBloque}
          encadreDevise={encadreDevise} deviseBloque={deviseBloque}
          valeurs={fgValeurs}
          onChange={(v) => { if (v.categorie_fg !== fgValeurs.categorie_fg) setFgCategorieChoisie(true); setFgValeurs(v); }}
          proposition={categorieProposee({ fournisseurId: fournId, factures: facturesFg })}
          fournisseurs={fournisseurs} fournSel={fournSel} fournLecture={fournLecture}
          onChoisirFournisseur={(id) => choisirFournisseur(id)} onCreerFournisseur={creerFournisseurLu} creationFourn={creationFourn}
          iaErr={iaErr} archivageErr={archivageErr} archivageEnCours={archivageEnCours} onReessayerArchivage={reessayerArchivage}
          pretArchive={fichiers.length === photos.length} saving={saving} saveErr={saveErr} onEnregistrer={enregistrerFg} />
        <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
      </div>
    );
  }

  // ════════════ REVUE / RAPPROCHEMENT ════════════
  const nbManquants = bls.filter(b => blStatut(b) === "manquant").length;
  const nbARegrouper = bls.filter(b => blStatut(b) === "manquant" && regroupementOuvert(b)).length;

  return (
    <div className="rappro-page" style={page}>
      {styleMobile}
      <Header titre="Rapprocher la facture" onBack={retourAccueil} />
      {encadreAvoir}
      {encadreDevise}
      {bandeauAttribution}

      {iaErr && (
        <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}` }}>
          <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ fontSize: FONT.sm.size }}>{iaErr}</span>
        </div>
      )}

      {/* En-tête facture */}
      <div style={card}>
        <div className="responsive-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          <div>
            <label style={labelStyle}>Fournisseur</label>
            <div style={{ position: "relative" }}>
              <select value={fournId} onChange={e => choisirFournisseur(e.target.value)}
                style={{ ...inputStyle, appearance: "none", WebkitAppearance: "none", MozAppearance: "none", paddingRight: 36, cursor: "pointer",
                  borderColor: fournSel ? T.border : SEMANTIC.warning.border }}>
                <option value="">Choisir le fournisseur…</option>
                {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
              </select>
              <Icon as={ChevronDown} size={18} color={T.textSub} style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
            </div>
          </div>
          <div><label style={labelStyle}>N° facture</label><input value={fact.numero} onChange={e => setFact(f => ({ ...f, numero: e.target.value }))} style={inputStyle} /></div>
        </div>
        {fournSel && fournLecture.par === "tva" && (
          <div style={{ marginBottom: 10, fontSize: FONT.sm.size, color: T.textSub, display: "flex", gap: 6, alignItems: "flex-start" }}>
            <Icon as={CheckCircle2} size={16} color={SEMANTIC.success.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Reconnu par son n° de TVA ({normTva(fournLecture.tva)}) : <strong style={{ color: T.text }}>{fournSel.nom}</strong>.
              {fournLecture.nom && normFournisseur(fournLecture.nom) !== normFournisseur(fournSel.nom) && <> Nom imprimé sur la facture : « {fournLecture.nom} ».</>}
            </span>
          </div>
        )}
        {factureUnitaire && (
          <div style={{ marginBottom: 10, fontSize: FONT.sm.size, color: T.textSub, display: "flex", gap: 6, alignItems: "flex-start" }}>
            <Icon as={CheckCircle2} size={16} color={SEMANTIC.info.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{libelleFactureUnitaire(factureUnitaire)}{bls.some(b => blStatut(b) === "manquant") && <> Aucun BL papier n’est remis pour ces achats : saisis le BL depuis la facture.</>}</span>
          </div>
        )}
        {extraction?.lu_sans_ia && (
          <div style={{ marginBottom: 10, fontSize: FONT.xs.size, color: T.textSub }}>
            Lu sans IA, depuis le texte du PDF : totaux de la facture recalculés et concordants.
          </div>
        )}
        {fournSel && fournLecture.par === "nom" && (
          <div style={{ marginBottom: 10, fontSize: FONT.sm.size, color: T.textSub, display: "flex", gap: 6, alignItems: "flex-start" }}>
            <Icon as={CheckCircle2} size={16} color={SEMANTIC.success.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>Reconnu par son nom : <strong style={{ color: T.text }}>{fournSel.nom}</strong>{fournLecture.nom && normFournisseur(fournLecture.nom) !== normFournisseur(fournSel.nom) && <> (imprimé « {fournLecture.nom} »)</>}. Vérifie qu'il s'agit bien du bon fournisseur.</span>
          </div>
        )}
        {fournSel && fournLecture.par === "choix" && fournSel.consignes_lecture && photos.length > 0 && (
          <div style={{ marginBottom: 10, fontSize: FONT.sm.size, color: T.textSub }}>
            {relecture.faitePour === fournSel.id ? (
              <span style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                <Icon as={CheckCircle2} size={16} color={SEMANTIC.success.color} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>Facture relue avec les consignes de lecture de <strong style={{ color: T.text }}>{fournSel.nom}</strong>.</span>
              </span>
            ) : (
              <>
                <div>La facture a été lue sans connaître le fournisseur. <strong style={{ color: T.text }}>{fournSel.nom}</strong> a des consignes de lecture : la relire avec elles remplace la lecture actuelle.</div>
                <button onClick={relireAvecConsignes} disabled={relecture.enCours} style={{
                  marginTop: SPACING.sm, padding: "8px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${T.border}`, background: "transparent", color: T.text,
                  fontFamily: "inherit", fontWeight: 600, fontSize: 14, cursor: relecture.enCours ? "not-allowed" : "pointer",
                  display: "inline-flex", alignItems: "center", gap: 6,
                }}>
                  <Icon as={relecture.enCours ? Loader2 : FileText} size={16} className={relecture.enCours ? "spin" : undefined} />
                  {relecture.enCours ? "Relecture en cours…" : `Relire la facture avec les consignes de ${fournSel.nom}`}
                </button>
              </>
            )}
          </div>
        )}
        {!fournSel && (
          <div style={{ marginBottom: 10, padding: "10px 12px", borderRadius: RADIUS.md, background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}`, fontSize: FONT.sm.size }}>
            <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
              <Icon as={AlertTriangle} size={16} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                {fournLecture.nom
                  ? <>Fournisseur « {fournLecture.nom} »{fournLecture.tva ? <> (TVA {normTva(fournLecture.tva)})</> : null} non reconnu.</>
                  : <>Fournisseur non lu sur la facture.</>}
                {" "}Choisis-le dans la liste{fournLecture.nom ? ", ou crée-le s'il est vraiment nouveau" : ""}. La facture ne peut pas être enregistrée sans fournisseur.
              </span>
            </div>
            {fournLecture.nom && (
              <button onClick={creerFournisseurLu} disabled={creationFourn.enCours} style={{
                marginTop: SPACING.sm, padding: "8px 12px", borderRadius: RADIUS.md,
                border: `1px solid ${SEMANTIC.warning.border}`, background: "transparent", color: T.text,
                fontFamily: "inherit", fontWeight: 600, fontSize: 14, cursor: creationFourn.enCours ? "not-allowed" : "pointer",
                display: "inline-flex", alignItems: "center", gap: 6,
              }}>
                <Icon as={creationFourn.enCours ? Loader2 : Plus} size={16} className={creationFourn.enCours ? "spin" : undefined} />
                Créer le fournisseur « {fournLecture.nom.trim()} »
              </button>
            )}
            {creationFourn.erreur && <div style={{ marginTop: 6, color: SEMANTIC.danger.color }}>{creationFourn.erreur}</div>}
          </div>
        )}
        <div className="responsive-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <div><label style={labelStyle}>Date</label><input type="date" value={fact.date_facture} onChange={e => setFact(f => ({ ...f, date_facture: e.target.value }))} style={inputStyle} /></div>
          <div><label style={labelStyle}>Période</label><input value={fact.periode} onChange={e => setFact(f => ({ ...f, periode: e.target.value }))} placeholder="2026-06" style={inputStyle} /></div>
          <div><label style={labelStyle}>Montant HT (€)</label><input inputMode="decimal" value={fact.montant_ht} onChange={e => setFact(f => ({ ...f, montant_ht: e.target.value }))} style={inputStyle} /></div>
        </div>
        {/* Sous-traitant en franchise ou autoliquidation : facture sans TVA, aucun écart de TVA signalé. */}
        {mentionTvaFacture(fournSel) && (
          <div data-rappro-mention-tva style={{ marginTop: 10, display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: RADIUS.pill, fontSize: FONT.sm.size, fontWeight: 700, color: SEMANTIC.info.color, background: SEMANTIC.info.bg, border: `1px solid ${SEMANTIC.info.border}` }}>
            {mentionTvaFacture(fournSel)} — TVA attendue : 0 €
          </div>
        )}
      </div>

      {/* Liste des BL */}
      <div style={labelStyle}>Bons de livraison référencés ({bls.length})</div>
      {bls.length === 0 && (
        <div style={{ ...card, color: T.textSub, fontSize: FONT.sm.size }}>Aucun BL détecté sur la facture. Vérifie le document ou saisis manuellement les commandes.</div>
      )}
      {bls.map((b, i) => {
        const st = blStatut(b);
        // BL sans achat mais avec un regroupement via n° de commande proposé :
        // ce n'est pas un « BL manquant », c'est une liaison à confirmer.
        const regroup = st === "manquant" ? regroupementOuvert(b) : null;
        const sem = st === "rapproche" ? SEMANTIC.success : st === "ecart" ? SEMANTIC.warning : regroup ? SEMANTIC.info : SEMANTIC.danger;
        const icon = st === "rapproche" ? CheckCircle2 : st === "ecart" ? AlertTriangle : regroup ? Link2 : X;
        const label = st === "rapproche" ? "Apparié" : st === "ecart" ? "Écart de montant" : regroup ? "Regroupement proposé" : b.prestation_sous_traitee ? "À imputer au chantier" : "BL manquant";
        const premierDuGroupe = regroup && regroup.indices[0] === i;
        return (
          <div key={i} style={{ ...card, marginBottom: SPACING.sm, borderLeft: `3px solid ${sem.color}` }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Icon as={icon} size={20} color={sem.color} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: FONT.base.size }}>{b.prestation_sous_traitee ? <>Prestation sous-traitée{b.bl_numero ? ` — facture n° ${b.bl_numero}` : ""}</> : <>BL n° {b.bl_numero || "?"}</>}</div>
                <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
                  Facture : {toNum(b.montant_ht) != null ? `${toNum(b.montant_ht)} € HT` : "—"}
                  {b.commande_id && b.commandeMontant != null ? ` · Commande : ${b.commandeMontant} € HT` : ""}
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
                <span style={{ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 8px", borderRadius: RADIUS.pill, color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, whiteSpace: "nowrap" }}>{label}</span>
                {b.commande_id && MODES_APPARIEMENT[b.mode_rapprochement] && (
                  <span style={{ fontSize: FONT.xs.size, color: T.textSub, whiteSpace: "nowrap" }}>{MODES_APPARIEMENT[b.mode_rapprochement]}</span>
                )}
              </div>
            </div>
            {regroup && (
              <div style={{ marginTop: 10, padding: 10, borderRadius: RADIUS.md, fontSize: 13,
                background: SEMANTIC.info.bg, border: `1px solid ${SEMANTIC.info.border}` }}>
                <div style={{ fontWeight: 700, color: SEMANTIC.info.color }}>
                  Commande {regroup.document.doc_numero || regroup.document.numero_commande_fournisseur || "sans numéro"} livrée en {regroup.indices.length} BL
                </div>
                <div style={{ color: T.text, marginTop: 2 }}>
                  {premierDuGroupe
                    ? <>Cet achat a été saisi en une fois sous son n° de commande ({(regroup.montantCentimes / 100).toFixed(2)} € HT). Sur la facture, {regroup.indices.length} BL portent ce n° de commande : {regroup.indices.map(j => bls[j]?.bl_numero || "?").join(", ")}. Leur somme ({(regroup.sommeCentimes / 100).toFixed(2)} € HT) est égale au montant saisi.</>
                    : <>Ce BL fait partie des {regroup.indices.length} BL de cette commande (somme {(regroup.sommeCentimes / 100).toFixed(2)} € HT = montant saisi {(regroup.montantCentimes / 100).toFixed(2)} € HT).</>}
                </div>
                <button onClick={() => confirmerRegroupement(regroup)} style={{
                  marginTop: 8, width: "100%", padding: "10px", borderRadius: RADIUS.md, cursor: "pointer",
                  border: `1px solid ${SEMANTIC.info.border}`, background: "transparent", color: SEMANTIC.info.color,
                  fontFamily: "inherit", fontWeight: 700, fontSize: 14,
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                }}>
                  <Icon as={Link2} size={16} /> Regrouper ces {regroup.indices.length} BL sur cet achat
                </button>
              </div>
            )}
            {b.mode_rapprochement === "regroupement_commande" && b.avantRegroupement && bls.findIndex(x => x.commande_id === b.commande_id) === i && (
              <button onClick={() => annulerRegroupement(b.commande_id)} style={{
                marginTop: 8, background: "transparent", border: "none", padding: 0, color: T.textSub,
                fontFamily: "inherit", fontSize: 12, cursor: "pointer", textDecoration: "underline",
              }}>
                Défaire ce regroupement ({bls.filter(x => x.commande_id === b.commande_id).length} BL)
              </button>
            )}
            {st === "manquant" && b.propositions?.length > 0 && (
              <div style={{ marginTop: 10, fontSize: 13 }}>
                <label style={{ display: "block", marginBottom: 5 }}>Correspondances possibles — confirmation nécessaire</label>
                <select value="" onChange={e => {
                  const p = b.propositions.find(x => x.document.id === e.target.value);
                  if (!p) return;
                  if (p.mode === "regroupement_commande") { confirmerRegroupement(p); return; }
                  setBls(prev => prev.map((x, j) => (j === i || (p.mode === "regroupement" && p.bls?.includes(x.bl_numero))) ? {
                    ...x, commande_id: p.document.id, commandeMontant: p.document.montant_ht,
                    mode_rapprochement: p.mode, propositions: [], statut: null,
                  } : x));
                }} style={inputStyle}>
                  <option value="">Choisir un document…</option>
                  {b.propositions.map(p => <option key={p.document.id} value={p.document.id}>
                    {p.document.doc_numero || "Sans numéro"} — {p.document.montant_ht ?? "?"} € HT ({p.mode === "regroupement_commande" ? `regroupement de ${p.indices.length} BL via n° de commande` : p.mode})
                  </option>)}
                </select>
                <p style={{ fontSize: 12, color: T.textSub }}>La liaison est enregistrée pour examen. Une correspondance proposée n'est jamais validée automatiquement.</p>
              </div>
            )}
            {st === "manquant" && b.reliquats?.map(rq => (
              <div key={rq.bon.id} style={{ marginTop: 10, padding: 10, borderRadius: RADIUS.md, fontSize: 13,
                background: SEMANTIC.info.bg, border: `1px solid ${SEMANTIC.info.border}` }}>
                <div style={{ fontWeight: 700, color: SEMANTIC.info.color }}>Reliquat de la commande {numeroBon(rq.bon) || "sans numéro"}</div>
                <div style={{ color: T.text, marginTop: 2 }}>
                  Ce BL a le n° de commande d'un {libelleBon(rq.bon)} encore ouvert, et son montant est égal à ce qu'il restait à livrer ({texteReste(rq)}).
                  Le saisir comme reliquat le rattache à la commande, qui est alors soldée.
                </div>
                <button onClick={() => saisirBl(i, rq)} style={{
                  marginTop: 8, width: "100%", padding: "10px", borderRadius: RADIUS.md, cursor: "pointer",
                  border: `1px solid ${SEMANTIC.info.border}`, background: "transparent", color: SEMANTIC.info.color,
                  fontFamily: "inherit", fontWeight: 700, fontSize: 14,
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                }}>
                  <Icon as={Link2} size={16} /> Saisir ce BL comme reliquat de cette commande
                </button>
              </div>
            ))}
            {st === "manquant" && (
              <button onClick={() => saisirBl(i)} style={{
                marginTop: 10, width: "100%", padding: "10px", borderRadius: RADIUS.md, cursor: "pointer",
                border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent,
                fontFamily: "inherit", fontWeight: 700, fontSize: 14,
                display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              }}>
                <Icon as={Plus} size={16} /> {b.prestation_sous_traitee ? "Imputer au chantier (sous-traitance)" : "Saisir ce BL depuis la facture"}
              </button>
            )}
          </div>
        );
      })}

      {frais.length > 0 && <div style={card}><strong style={titreCarte}>Frais de facture</strong>{frais.map((x, i) => {
        const classe = classerFrais(x.libelle, fournSel?.regles_numero?.regles_frais || {});
        const lib = classe === "frais_generaux" ? "→ frais généraux (automatique)" : classe === "chantier_bl" ? "→ chantier du BL s’il est unique (automatique)" : "→ à affecter dans la fiche";
        return <div key={i} style={{ fontSize: FONT.sm.size, padding: "5px 0", borderBottom: `1px solid ${T.border}` }}>{x.libelle} : {toNum(x.montant_ht)?.toFixed(2) || "—"} € HT <span style={{ color: T.textSub, fontSize: FONT.xs.size }}>{lib}</span></div>;
      })}<small style={{ display: "block", marginTop: 6, color: T.textSub }}>Affectation faite à l’enregistrement ; modifiable dans la fiche tant que la facture est à rapprocher.</small></div>}
      {incertitudesVues.visibles.length > 0 && <div style={{ ...card, borderLeft: `3px solid ${SEMANTIC.warning.color}` }}><strong style={titreCarte}>Points à vérifier</strong>{incertitudesVues.visibles.map((x, i) => <div key={i} style={{ fontSize: FONT.sm.size, padding: "3px 0" }}>{x}</div>)}</div>}
      {incertitudesVues.masquees > 0 && <div data-rappro-tva-sans-ecart style={{ fontSize: FONT.xs.size, color: T.textSub, margin: "-4px 0 10px" }}>{incertitudesVues.masquees} remarque(s) de la lecture sur la TVA non affichée(s) : {mentionTvaFacture(fournSel)}, la facture est sans TVA.</div>}
      {absentsFacture.length > 0 && <div style={card}>
        <strong style={titreCarte}>Achats saisis mais absents de cette facture ({absentsFacture.length})</strong>
        <p style={{ fontSize: 12, color: T.textSub }}>À vérifier : certains documents peuvent relever de la facture du mois précédent ou suivant. Aucun rapprochement automatique.</p>
        {absentsFacture.map(d => <div key={d.id} style={{ padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
          {d.doc_numero || "Sans numéro"} — {d.date_doc || "Date inconnue"} — {toNum(d.montant_ht)?.toFixed(2) || "—"} € HT
        </div>)}
      </div>}
      {/* Bloc comparaison */}
      <div style={{ ...card, marginTop: SPACING.md }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: FONT.sm.size, color: T.textSub, marginBottom: 4 }}>
          <span>Total des BL</span><span>{totalBl.toFixed(2)} € HT</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: FONT.sm.size, color: T.textSub, marginBottom: 4 }}>
          <span>Montant facture</span><span>{montantFacture != null ? `${montantFacture.toFixed(2)} € HT` : "—"}</span>
        </div>
        {ecartTotal != null && (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: FONT.base.size, fontWeight: 700, marginTop: 6, color: Math.abs(ecartTotal) > TOLERANCE_ECART ? SEMANTIC.warning.color : SEMANTIC.success.color }}>
            <span>Écart (remises comprises)</span><span>{ecartTotal.toFixed(2)} €</span>
          </div>
        )}
      </div>

      {archivageErr && (
        <div style={{ ...card, background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>
          <div>{archivageErr}</div>
          <button onClick={reessayerArchivage} disabled={archivageEnCours} style={{
            marginTop: SPACING.sm, padding: "8px 12px", borderRadius: RADIUS.md,
            border: `1px solid ${SEMANTIC.danger.border}`, background: "transparent", color: SEMANTIC.danger.color,
            fontFamily: "inherit", fontWeight: 600, fontSize: 14, cursor: archivageEnCours ? "not-allowed" : "pointer",
            display: "inline-flex", alignItems: "center", gap: 6,
          }}>
            {archivageEnCours && <Icon as={Loader2} size={16} className="spin" />}
            {archivageEnCours ? "Archivage en cours…" : "Réessayer l’archivage"}
          </button>
        </div>
      )}

      {saveErr && (
        <div style={{ ...card, background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>{saveErr}</div>
      )}

      <div style={{ marginBottom: 8, fontSize: FONT.sm.size, color: T.textSub, textAlign: "center" }}>
        {nbManquants > 0
          ? <span style={{ color: SEMANTIC.danger.color, fontWeight: 600 }}>
              {nbManquants - nbARegrouper > 0 ? `${nbManquants - nbARegrouper} BL manquant(s)` : ""}
              {nbManquants - nbARegrouper > 0 && nbARegrouper > 0 ? " et " : ""}
              {nbARegrouper > 0 ? `${nbARegrouper} BL à regrouper (à confirmer ci-dessus)` : ""} — facture enregistrable, sans validation comptable.
            </span>
          : <span style={{ color: SEMANTIC.success.color, fontWeight: 600 }}>Tous les BL sont identifiés — validation comptable encore nécessaire.</span>}
      </div>

      <button onClick={confirmer} disabled={saving || !fournSel || fichiers.length !== photos.length || enregistrementBloque} style={btnPrimary(saving || !fournSel || fichiers.length !== photos.length || enregistrementBloque)}>
        {saving ? <Icon as={Loader2} size={20} className="spin" /> : <Icon as={Check} size={20} strokeWidth={2.5} />}
        {saving ? "Enregistrement…" : aucunManquant ? "Enregistrer le rapprochement" : "Enregistrer avec anomalies à traiter"}
      </button>

      <button onClick={archiverSansRapprocher} disabled={saving || !fournSel || enregistrementBloque} style={{
        width: "100%", marginTop: SPACING.sm, padding: "12px", borderRadius: RADIUS.md,
        border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, opacity: fournSel && !enregistrementBloque ? 1 : 0.5,
        fontFamily: "inherit", fontWeight: 600, fontSize: 14, cursor: saving || !fournSel || enregistrementBloque ? "not-allowed" : "pointer",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
      }}>
        Archiver sans rapprocher
      </button>
      <div style={{ marginTop: 6, fontSize: FONT.xs.size, color: T.textSub, textAlign: "center" }}>
        Pour une facture d'avant la saisie des BL, ou un fournisseur sans BL (coûts déjà saisis autrement).
      </div>

      {saisieBl && (
        <ConfirmationLignesBl
          key={saisieBl.etat} toleranceHt={toleranceFournisseur}
          titre={saisieBl.prestation ? "Imputer la prestation sous-traitée" : `Saisir le BL ${bls[saisieBl.index]?.bl_numero || ""}${saisieBl.reliquat ? ` (reliquat de la ${libelleBon(saisieBl.reliquat.bon)})` : ""}`}
          etat={saisieBl.etat} erreur={saisieBl.erreur} lecture={saisieBl.lecture} controle={saisieBl.controle}
          montantBl={saisieBl.prestation ? saisieBl.montant : toNum(bls[saisieBl.index]?.montant_ht)} chantiers={listeChantiers} lots={lots}
          propositions={saisieBl.propositions} enregistrement={saisieBl.enregistrement}
          libelleValider="Créer la commande" T={T} acc={acc}
          natureDefaut={natureParDefautLignes(fournSel)}
          texteProposition={estFournisseurSousTraitant(fournSel) ? texteMotifProposition(saisieBl.propositions, chantiersMap[String(saisieBl.propositions?.propose)]?.nom, saisieBl.lecture?.reference_client) : null}
          onConfirmer={creerCommandeBl} onAnnuler={() => { if (!saisieBl.enregistrement) setSaisieBl(null); }}
        />
      )}

      <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
    </div>
  );
}
