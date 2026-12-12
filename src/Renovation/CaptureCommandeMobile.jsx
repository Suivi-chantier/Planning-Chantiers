import React, { useState, useEffect, useRef, useCallback } from "react";
import { supabase, photoTransform, estUrlPdf, invoquerFonction } from "../supabase";
import { useDraft, useDirtyGuard, useIsMobile } from "../hooks";
import { pdfFileToImages } from "../pdfToImages";
import { FONT, RADIUS, SPACING, SEMANTIC, getBranchAccent, PHASES_DEFAUT, LOTS_DEFAUT, loadLots, guessLotId, matchFournisseur, reconnaitreFournisseur } from "../constants";
import { Icon } from "../ui";
import { MobileHero, MobileTabs, CARD_SHADOW, HeroTuile } from "../mobileUI";
import {
  etatCommande, fusionnerHistorique, filtrerHistorique, compterHistorique, typesPresents, regrouperParChantier,
  libelleType, FILTRES,
  ONGLETS, LIBELLES_ONGLETS, ongletsDisponibles, ongletEffectif, elementsDeLOnglet, compterOnglets,
  moisDisponiblesOnglet, categoriesDisponiblesOnglet, filtrerFraisGeneraux,
} from "./accueilScanDocument.js";
import { lireFacturesHistorique } from "./rapprochementDonnees";
import { documentDePiece, aUnDocument, libelleBoutonDocument } from "./documentPiece.js";
import { ouvrirDocumentPiece } from "./documentPieceDonnees";
import { repartirRemiseGlobale, ecartLignesDocument } from "./prixLignesAchat.js";
import { NATURES_COUT, lignesChantierSansLot, messageLotObligatoire, natureSaisie } from "./saisieLotNature.js";
import { preparerLignesBl, proposerChantiers, noteReferenceClient, memeNumeroBl, reporterPrix } from "./saisieBlFacture.js";
import ConfirmationLignesBl from "./ConfirmationLignesBl.jsx";
import { numeroNormalise } from "./rapprochementFactures.mjs";
import { ACCUSE_RECEPTION, LIBELLES_TYPE_DOCUMENT, LIBELLE_BL_A_VENIR, classerDocumentScanne, estAccuseReception, memeNumeroCommande, noteAccuse, messageFactureAdmin } from "./documentAchatScanne.js";
import { analyserFactureAvecRepli, lireFacture, deposerFichierFacture, enregistrerFactureARapprocher } from "./factureScanneeDonnees";
import {
  peutScannerFacture, tvaFournisseurLue, valeursFactureLue, champsIllisibles, controlerFactureScannee, toNum as montantLu, MESSAGE_FACTURE_ENREGISTREE,
  circuitScan, champsIllisiblesFactureFg, DESTINATION_CHANTIER, DESTINATION_FRAIS_GENERAUX,
  CIRCUIT_ACHAT, CIRCUIT_FACTURE_CHANTIER, CIRCUIT_TICKET_FG, CIRCUIT_FACTURE_FG,
} from "./factureScannee.js";
import { categorieProposee, valeursFactureFgDepuisLecture, libelleCategorieFg } from "./facturesFraisGeneraux.js";
import { lireFacturesFraisGeneraux, enregistrerFactureFraisGeneraux } from "./facturesFraisGenerauxDonnees";
import { RevueFactureFraisGeneraux } from "./OngletFacturesFraisGeneraux.jsx";
import { detecterAvoirSaisie, texteBlocageAvoir } from "./detectionAvoir.js";
import EncadreAvoir from "./EncadreAvoir.jsx";
import { detecterDevise, texteRefusDevise, COMPLEMENT_DEVISE_CHANTIER } from "./detectionDevise.js";
import EncadreDevise from "./EncadreDevise.jsx";
import { libelleMoisFg } from "./OngletFacturesFraisGeneraux.jsx";
import SaisieTicketFraisGeneraux from "./SaisieTicketFraisGeneraux.jsx";
import PropositionPaiementScan from "./PropositionPaiementScan.jsx";
import CreationFournisseurScan from "./CreationFournisseurScan.jsx";
import { chercherBonsPourBl, libelleBon, numeroBon, texteReste, TYPES_BON_COMMANDE } from "./bonsCommandeConsommes.js";
import {
  Camera, Image as ImageIcon, Plus, Trash2, Check, X, Loader2,
  ChevronLeft, ChevronDown, AlertTriangle, FileText, ShoppingCart, Truck, Search, Split,
  Building2, Package, ExternalLink, Pencil,
  ClipboardList, CalendarDays, Receipt, RefreshCw, Inbox, ArrowRight, HardHat,
} from "lucide-react";

const LS_DERNIER_CHANTIER = "capture_cmd_dernier_chantier";
// Onglet choisi dans l'historique (« Chantiers » / « Frais généraux »), mémorisé sur l'appareil.
const LS_ONGLET_ACCUEIL = "capture_cmd_onglet_accueil";

// id de phase -> libellé lisible (ex: "demolition" -> "Démolition")
const PHASE_LABEL = Object.fromEntries(PHASES_DEFAUT.map(p => [p.id, p.label]));

const TYPES_EVENEMENT = [
  { id: "comptoir",  label: "Comptoir",  icon: ShoppingCart },
  { id: "commande",  label: "Commande",  icon: FileText },
  { id: "livraison", label: "Livraison", icon: Truck },
];

const DOC_TYPE_LABEL = LIBELLES_TYPE_DOCUMENT;
const TYPE_EVT_LABEL = Object.fromEntries(TYPES_EVENEMENT.map(t => [t.id, t.label]));

// Statut d'affichage d'un document : règle unique dans accueilScanDocument.mjs
// (etatCommande — accusé de réception « BL à venir », « N° manquant »,
// « Complète », « À compléter »), partagée par les cartes, la modale et les
// chiffres du bandeau.
function statutInfo(c) {
  const e = etatCommande(c);
  return { label: e.label, sem: SEMANTIC[e.ton] };
}

// Parse souple : "12,5 m²" -> 12.5 ; "" / non numérique -> null
function toNum(v) {
  if (v == null || v === "") return null;
  const n = parseFloat(String(v).replace(",", ".").replace(/[^0-9.]/g, ""));
  return isNaN(n) ? null : n;
}

// Numéro de document normalisé pour comparaison (sans espaces, casse, ponctuation).
// "BL-1234 / A" et "bl1234a" deviennent identiques.
// Colonnes des fournisseurs lues par la page (liste, et fournisseur créé
// depuis « Créer ce fournisseur »).
const COLONNES_FOURNISSEURS_SCAN = "id, nom, mode_paiement, regles_numero, tolerance_ht, tva_intracom";

// Nombre maximum de saisies chargées sur l'écran d'accueil (383 en base au 30/09/2026).
const LIMITE_RECENTS = 1000;

// Documents affichés d'un coup dans l'historique (« Afficher les suivants » ensuite ;
// la recherche et les filtres portent toujours sur toute la liste chargée).
const TAILLE_PAGE_ACCUEIL = 100;
// Filtres d'un onglet de l'historique : chaque onglet garde les siens
// (filtre rapide, type, recherche, mois et catégorie des frais généraux,
// nombre de lignes affichées).
const FILTRES_ONGLET_VIDES = Object.freeze({ rapide: FILTRES.TOUS, type: "", recherche: "", mois: "", categorie: "", nbVisibles: TAILLE_PAGE_ACCUEIL });

const normDocNum = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Deux noms de fournisseur désignent-ils la même enseigne ? (réutilise la
// logique tolérante de matchFournisseur : casse/accents/tokens/inclusion).
function memeFournisseur(a, b) {
  if (!a || !b) return false;
  return matchFournisseur(a, [{ id: "_", nom: b }]).score >= 0.8;
}

// Upload vers le bucket "photos" (réutilise le pattern de RapportMobile)
async function uploadPhoto(file, pathPrefix) {
  try {
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const safe = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const path = `${pathPrefix}/${safe}`;
    const { error } = await supabase.storage.from("photos").upload(path, file, { upsert: false });
    if (error) { console.error("upload photo:", error); return { error: error.message || "Erreur upload" }; }
    const { data } = supabase.storage.from("photos").getPublicUrl(path);
    if (!data?.publicUrl) return { error: "URL publique introuvable" };
    return { url: data.publicUrl };
  } catch (e) {
    console.error("upload photo (catch):", e);
    return { error: e.message || "Erreur réseau" };
  }
}

// Lit un fichier en base64 (sans le préfixe data:)
function fileToBase64(file) {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(String(reader.result).split(",")[1]);
    reader.onerror = rej;
    reader.readAsDataURL(file);
  });
}

// Appel IA — `images` = [{ base64, mediaType }] (BL pouvant tenir sur
// plusieurs pages/photos). Renvoie l'objet JSON extrait (ou jette une erreur).
async function analyseCommande(images) {
  // Appel AVEC la session : functions.invoke joint le jeton de l'utilisateur,
  // sans URL ni en-tête d'autorisation écrits à la main. Sans session,
  // invoquerFonction lève avant tout appel réseau.
  const data = await invoquerFonction("analyse-commande", { images });
  const anthropic = data.content ? data : (data.data || data);
  // L'API peut renvoyer un objet d'erreur (ex. PDF illisible) sans "content" :
  // on remonte son message plutôt que de laisser JSON.parse("") échouer.
  if (!anthropic.content && anthropic.error) {
    throw new Error(anthropic.error.message || "Document illisible par l'IA.");
  }
  const textContent = anthropic.content?.find(c => c.type === "text")?.text || "";
  let clean = textContent.replace(/```json|```/g, "").trim();
  if (clean[0] !== "{") {
    const match = clean.match(/\{[\s\S]*\}/);
    if (match) clean = match[0];
  }
  if (!clean) throw new Error("L'IA n'a rien renvoyé (document illisible ?).");
  return JSON.parse(clean);
}

// Relit la facture archivée (bucket privé) en ne demandant que le BL `blNumero`.
// Même repli que Rapprochement factures : PDF refusé par l'IA → pages en images.
// `fournisseurId` (celui de la commande) : ses consignes de lecture sont
// ajoutées à la consigne de l'IA.
async function lireBlSurFacture(fichiers, blNumero, fournisseurId) {
  const docs = [];
  for (const chemin of fichiers || []) {
    const { data: blob, error } = await supabase.storage.from("factures-privees").download(chemin);
    if (error || !blob) throw new Error("Facture archivée illisible : " + (error?.message || "fichier absent"));
    const type = /\.pdf$/i.test(chemin) ? "application/pdf" : (blob.type || "image/jpeg");
    docs.push(new File([blob], chemin.split("/").pop() || "facture", { type }));
  }
  if (!docs.length) throw new Error("Aucun fichier archivé pour cette facture.");
  return analyserFactureAvecRepli(docs, blNumero, { fournisseurId: fournisseurId || "" });
}

// Une commande « à compléter » : statut, ou ligne provisoire créée depuis une facture.
const aCompleter = (c) => c.statut_completude === "a_completer"
  || (c.lignes || []).some(l => String(l.libelle || "").startsWith("(à détailler"));

const ligneVide = () => ({ libelle: "", reference: "", quantite: "", unite: "U", prix_unitaire: "", prix_total: "", chantier_id: "", lot_id: "", nature: "materiaux" });

// ── Modale de détail d'un document — consultation ET correction ──
function DetailModale({ commande: c, chantiers, lots, T, acc, onClose, onSaved }) {
  // Téléphone : boutons d'en-tête (corriger, supprimer, fermer) portés à 44 px.
  const isMobile = useIsMobile();
  const tailleBoutonEntete = isMobile ? 44 : 34;
  const nomChantier = (id) => chantiers.find(ch => String(ch.id) === String(id))?.nom || "Sans chantier";
  const couleurChantier = (id) => chantiers.find(ch => String(ch.id) === String(id))?.couleur || T.textSub;
  const lotLabel = (id) => lots.find(l => l.id === id)?.label || "";
  const num = (v) => { if (v == null || v === "") return null; const n = parseFloat(String(v).replace(",", ".").replace(/[^0-9.]/g, "")); return isNaN(n) ? null : n; };

  const [edit, setEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dejaPaye, setDejaPaye] = useState(c.statut_facturation === "facture");
  // Rattachée à une facture : le statut vient du rapprochement, pas de la case « déjà payé ».
  const factureLiee = !!c.facture_id;
  const [lignesE, setLignesE] = useState(() => (c.lignes || []).map(l => ({ ...l })));
  const setLigne = (i, patch) => setLignesE(prev => prev.map((l, j) => j === i ? { ...l, ...patch } : l));

  // Suppression d'une saisie (cas typique : doublon). Les lignes d'articles
  // partent avec (cascade en base) ; le tout reste restaurable via
  // Admin → Historique (filet data_history).
  const supprimer = async () => {
    const nbLignes = (c.lignes || []).length;
    const ok = window.confirm(
      "Supprimer cette saisie ?\n\n"
      + `${DOC_TYPE_LABEL[c.doc_type] || "Document"}${c.doc_numero ? " n° " + c.doc_numero : ""} — ${c.fournisseur_nom || "fournisseur ?"}`
      + `${c.montant_ht != null ? ` (${c.montant_ht} € HT)` : ""}\n`
      + (nbLignes ? `Ses ${nbLignes} ligne${nbLignes > 1 ? "s" : ""} d'articles seront supprimées avec.\n` : "")
      + "\nÀ utiliser pour retirer un doublon ou une erreur de saisie.\n"
      + "Récupérable ensuite depuis Admin → Historique."
    );
    if (!ok) return;
    setDeleting(true);
    const { error } = await supabase.from("commandes").delete().eq("id", c.id);
    setDeleting(false);
    if (error) { alert("Erreur suppression : " + error.message); return; }
    onSaved?.();
    onClose();
  };

  const lignes = edit ? lignesE : (c.lignes || []);
  const totalLignes = lignes.reduce((s, l) => s + (num(l.prix_total) || 0), 0);
  const { label: statutLabel, sem } = statutInfo(c);
  const dateDoc = c.date_doc ? new Date(c.date_doc).toLocaleDateString("fr-FR") : "—";
  const dateScan = c.created_at ? new Date(c.created_at).toLocaleDateString("fr-FR") : "";

  const infoStyle = { fontSize: FONT.xs.size, color: T.textSub, textTransform: "uppercase", letterSpacing: 0.5, fontWeight: 700, marginBottom: 2 };
  const valStyle = { fontSize: FONT.base.size, color: T.text, fontWeight: 600 };
  const inp = { width: "100%", boxSizing: "border-box", padding: "8px 10px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.sm, color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none" };

  const [erreurLot, setErreurLot] = useState("");
  const enregistrer = async () => {
    // Lot obligatoire pour une ligne rattachée à un chantier (enveloppe matériaux).
    const sansLot = lignesChantierSansLot(lignesE);
    if (sansLot.length > 0) { setErreurLot(messageLotObligatoire(sansLot.length)); return; }
    setErreurLot("");
    setSaving(true);
    if (!factureLiee) {
      await supabase.from("commandes").update({
        statut_facturation: dejaPaye ? "facture" : "en_attente_facture",
      }).eq("id", c.id);
    }
    for (const l of lignesE) {
      await supabase.from("commande_lignes").update({
        chantier_id: l.chantier_id || null,
        lot_id: l.lot_id || null,
        nature: natureSaisie(l.nature),
        quantite: num(l.quantite),
        prix_total: num(l.prix_total),
        prix_verrouille: factureLiee ? true : dejaPaye,
      }).eq("id", l.id);
    }
    setSaving(false);
    onSaved?.();
    onClose();
  };

  // ── Compléter la commande : PDF/photo du BL, ou relecture de la facture ──
  // Les lignes lues REMPLACENT celles de CETTE commande : jamais de nouvelle
  // commande, donc pas de doublon. Les anciennes lignes restent récupérables
  // (Admin → Historique).
  const filePdfBl = useRef(null);
  const [completion, setCompletion] = useState(null); // { etat, lecture, controle, propositions, alertes, photoUrl, erreur, enregistrement }
  // Facture du BL : rattachée et validée (c.facture) ou seulement liée au
  // rapprochement en cours (facture_bl) — sert aux prix d'un BL qui n'en porte pas.
  const [factureDuBl, setFactureDuBl] = useState(c.facture || null);
  useEffect(() => {
    if (c.facture || !c.id) return;
    let actif = true;
    supabase.from("facture_bl").select("facture:factures(id, numero, date_facture, fournisseur_nom, fichiers)")
      .eq("commande_id", c.id).limit(1).maybeSingle()
      .then(({ data }) => { if (actif && data?.facture) setFactureDuBl(data.facture); });
    return () => { actif = false; };
  }, [c.id, c.facture]);

  const ouvrirCompletion = async (luBrut, photoUrl, { depuisFacture = false } = {}) => {
    // BL sans prix (Wurth) : prix repris des lignes déjà connues de la commande,
    // puis de la facture du BL si elle est connue (même référence article).
    let lu = luBrut;
    let lignesLues = Array.isArray(lu?.lignes) ? lu.lignes : [];
    const sansPrix = (ls) => ls.some(l => l.prix_total == null || l.prix_total === "");
    let infoPrix = "";
    if (lignesLues.length && sansPrix(lignesLues)) {
      let r = reporterPrix(lignesLues, c.lignes || []);
      if (r.sansPrix && !depuisFacture && factureDuBl?.fichiers?.length && c.doc_numero) {
        setCompletion({ etat: "lecture", message: `Prix absents du BL : lecture des prix sur la facture n° ${factureDuBl.numero || ""}…` });
        try {
          const surFacture = await lireBlSurFacture(factureDuBl.fichiers, c.doc_numero, c.fournisseur_id);
          r = reporterPrix(r.lignes, surFacture?.lignes || []);
          infoPrix = r.sansPrix ? "" : `Prix repris de la facture n° ${factureDuBl.numero || ""} (le BL n'en porte pas).`;
        } catch { /* on garde ce qu'on a : les prix manquants restent à saisir */ }
      } else if (!r.sansPrix) {
        infoPrix = "Prix repris des lignes déjà saisies sur cette commande (le BL n'en porte pas).";
      }
      lignesLues = r.lignes;
      if (r.sansPrix) infoPrix = `${r.sansPrix} ligne${r.sansPrix > 1 ? "s" : ""} sans prix : le BL n'en porte pas${factureDuBl ? "" : " et aucune facture n'est encore rattachée"}. Saisis le prix unitaire, le total se calcule.`;
      lu = { ...lu, lignes: lignesLues };
    }
    const controle = preparerLignesBl(lu?.lignes, c.montant_ht);
    const lecture = {
      bl_numero: lu?.bl_numero || lu?.doc_numero || "",
      date_bl: lu?.date_bl || lu?.date_doc || null,
      commande_numero: lu?.commande_numero || c.numero_commande_fournisseur || null,
      reference_client: lu?.reference_client || null,
    };
    const alertes = infoPrix ? [infoPrix] : [];
    if (lecture.bl_numero && c.doc_numero && !memeNumeroBl(lecture.bl_numero, c.doc_numero)) {
      alertes.push(`Le document lu porte le n° ${lecture.bl_numero}, différent de cette commande (${c.doc_numero}). Vérifie que c'est le bon BL avant de confirmer.`);
    } else if (!lecture.bl_numero && c.doc_numero) {
      alertes.push(`Numéro de BL non lu sur le document : impossible de vérifier qu'il s'agit du BL ${c.doc_numero}.`);
    }
    if (!controle.lignes.length) {
      setCompletion({ etat: "erreur", erreur: "Aucune ligne lue sur ce document." + (lu?.incertitudes?.length ? " " + lu.incertitudes.join(" ") : "") });
      return;
    }
    setCompletion({ etat: "verif", lecture, controle, alertes, photoUrl,
      propositions: proposerChantiers(lecture.reference_client, chantiers) });
  };
  const completerAvecPdf = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setCompletion({ etat: "lecture" });
    try {
      const [ups, lu] = await Promise.all([
        Promise.all(files.map(f => uploadPhoto(f, "commandes"))),
        (async () => {
          const parPage = await Promise.all(files.map(async f => {
            if (f.type === "application/pdf") {
              try { return await pdfFileToImages(f); }
              catch { return [{ base64: await fileToBase64(f), mediaType: "application/pdf" }]; }
            }
            return [{ base64: await fileToBase64(f), mediaType: f.type || "image/jpeg" }];
          }));
          return analyseCommande(parPage.flat());
        })(),
      ]);
      await ouvrirCompletion(lu, ups.find(u => u?.url)?.url || null);
    } catch (e) {
      setCompletion({ etat: "erreur", erreur: e?.message || "Lecture impossible." });
    }
  };
  const completerDepuisFacture = async () => {
    setCompletion({ etat: "lecture" });
    try {
      await ouvrirCompletion(await lireBlSurFacture(factureDuBl?.fichiers, c.doc_numero, c.fournisseur_id), null, { depuisFacture: true });
    } catch (e) {
      setCompletion({ etat: "erreur", erreur: e?.message || "Lecture impossible." });
    }
  };
  const remplacerLignes = async (lignesFinales) => {
    const cp = completion; if (!cp?.controle) return;
    setCompletion({ ...cp, enregistrement: true, erreur: "" });
    const verrou = factureLiee || c.statut_facturation === "facture";
    const { error: eIns } = await supabase.from("commande_lignes").insert(lignesFinales.map(l => ({
      ...l, commande_id: c.id, prix_verrouille: verrou,
    })));
    if (eIns) { setCompletion({ ...cp, enregistrement: false, erreur: "Lignes non enregistrées : " + eIns.message }); return; }
    const anciennes = (c.lignes || []).map(l => l.id).filter(Boolean);
    if (anciennes.length) {
      const { error: eDel } = await supabase.from("commande_lignes").delete().in("id", anciennes);
      if (eDel) { setCompletion({ ...cp, enregistrement: false, erreur: "Nouvelles lignes ajoutées, mais les anciennes n'ont pas pu être retirées : " + eDel.message }); return; }
    }
    await supabase.from("commandes").update({
      date_doc: cp.lecture.date_bl || c.date_doc || null,
      numero_commande_fournisseur: cp.lecture.commande_numero || c.numero_commande_fournisseur || null,
      notes: noteReferenceClient(cp.lecture.reference_client, c.notes || ""),
      ...(cp.photoUrl ? { photo_url: cp.photoUrl } : {}),
    }).eq("id", c.id);
    setCompletion(null);
    onSaved?.();
    onClose();
  };

  const annuler = () => {
    setEdit(false);
    setDejaPaye(c.statut_facturation === "facture");
    setLignesE((c.lignes || []).map(l => ({ ...l })));
  };

  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 1000 }} />
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 1001, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        <div onClick={e => e.stopPropagation()} style={{
          background: T.surface, width: "100%", maxWidth: 620, maxHeight: "92vh",
          borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl,
          display: "flex", flexDirection: "column", overflow: "hidden",
          boxShadow: "0 -8px 40px rgba(0,0,0,0.4)",
        }}>
          {/* Header */}
          <div style={{ padding: "16px 18px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "flex-start", gap: 10, flexShrink: 0 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.fournisseur_nom || "Document"}</div>
              <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 2 }}>
                {DOC_TYPE_LABEL[c.doc_type] || "Document"} · {TYPE_EVT_LABEL[c.type_evenement] || c.type_evenement}
              </div>
            </div>
            {!edit && <span style={{ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 8px", borderRadius: RADIUS.pill, color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, whiteSpace: "nowrap" }}>{statutLabel}</span>}
            {!edit && (
              <button onClick={() => setEdit(true)} title="Corriger cette saisie" style={{ background: acc.bg10, border: `1px solid ${acc.border}`, borderRadius: RADIUS.md, width: tailleBoutonEntete, height: tailleBoutonEntete, display: "flex", alignItems: "center", justifyContent: "center", color: acc.accent, cursor: "pointer", flexShrink: 0 }}>
                <Icon as={Pencil} size={16} />
              </button>
            )}
            {!edit && (
              <button onClick={supprimer} disabled={deleting} title="Supprimer cette saisie (doublon)" style={{ background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, borderRadius: RADIUS.md, width: tailleBoutonEntete, height: tailleBoutonEntete, display: "flex", alignItems: "center", justifyContent: "center", color: SEMANTIC.danger.color, cursor: deleting ? "wait" : "pointer", flexShrink: 0 }}>
                <Icon as={deleting ? Loader2 : Trash2} size={16} className={deleting ? "spin" : undefined} />
              </button>
            )}
            <button onClick={onClose} aria-label="Fermer" style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, width: tailleBoutonEntete, height: tailleBoutonEntete, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer", flexShrink: 0 }}>
              <Icon as={X} size={18} />
            </button>
          </div>

          {/* Corps défilant */}
          <div style={{ flex: 1, overflowY: "auto", padding: 18 }}>
            {c.photo_url && (
              <a href={c.photo_url} target="_blank" rel="noopener noreferrer" style={{ display: "block", position: "relative", marginBottom: SPACING.md }}>
                {estUrlPdf(c.photo_url)
                  ? <div style={{ width: "100%", height: 120, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: RADIUS.md, background: T.bg, border: `1px solid ${T.border}`, color: T.textSub, fontSize: FONT.sm.size }}>
                      <Icon as={FileText} size={32} color={T.textSub} /> Document PDF
                    </div>
                  : <img src={photoTransform(c.photo_url, { width: 900, quality: 75 })} alt="Document scanné"
                      style={{ width: "100%", maxHeight: 320, objectFit: "contain", borderRadius: RADIUS.md, background: T.bg, border: `1px solid ${T.border}` }} />}
                <span style={{ position: "absolute", bottom: 8, right: 8, background: "rgba(0,0,0,0.6)", color: "#fff", borderRadius: RADIUS.md, padding: "4px 8px", fontSize: FONT.xs.size, display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Icon as={ExternalLink} size={12} /> Agrandir
                </span>
              </a>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: SPACING.md }}>
              <div><div style={infoStyle}>Numéro</div><div style={valStyle}>{c.doc_numero || (estAccuseReception(c) ? LIBELLE_BL_A_VENIR : c.numero_en_attente ? "En attente" : "—")}</div></div>
              <div><div style={infoStyle}>Date doc.</div><div style={valStyle}>{dateDoc}</div></div>
              <div><div style={infoStyle}>Montant HT</div><div style={valStyle}>{c.montant_ht != null ? `${c.montant_ht} €` : "—"}</div></div>
              {!edit && !factureLiee && <div><div style={infoStyle}>Facturation</div><div style={valStyle}>{c.statut_facturation === "facture" ? "Payé / facturé" : "En attente facture"}</div></div>}
              {c.numero_commande_fournisseur && <div><div style={infoStyle}>N° cde fournisseur</div><div style={valStyle}>{c.numero_commande_fournisseur}</div></div>}
              {c.saisi_par && <div><div style={infoStyle}>Saisi par</div><div style={valStyle}>{c.saisi_par}</div></div>}
              {dateScan && <div><div style={infoStyle}>Scanné le</div><div style={valStyle}>{dateScan}</div></div>}
            </div>

            {/* Rattachée à une facture : information en lecture seule */}
            {factureLiee && <FactureLiee facture={c.facture} fournisseur={c.fournisseur_nom} T={T} acc={acc} />}

            {/* Compléter une commande « à détailler » */}
            {/* Pas pour un accusé de réception : ses lignes seraient comptées en coût (tâche 8 : BL qui consomme la commande). */}
            {edit && aCompleter(c) && !estAccuseReception(c) && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: SPACING.md }}>
                <input ref={filePdfBl} type="file" accept="application/pdf,image/*" multiple style={{ display: "none" }}
                  onChange={e => { completerAvecPdf(e.target.files); e.target.value = ""; }} />
                <button onClick={() => filePdfBl.current?.click()} style={{ padding: "10px", borderRadius: RADIUS.md, border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent, fontFamily: "inherit", fontWeight: 700, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                  <Icon as={FileText} size={16} /> Compléter avec le PDF du BL
                </button>
                {factureDuBl?.fichiers?.length > 0 && c.doc_numero && (
                  <button onClick={completerDepuisFacture} style={{ padding: "10px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: "transparent", color: T.text, fontFamily: "inherit", fontWeight: 600, fontSize: 14, cursor: "pointer" }}>
                    Compléter depuis la facture {factureDuBl?.numero ? `n° ${factureDuBl.numero}` : ""}
                  </button>
                )}
                <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>Les lignes lues remplacent celles de cette commande (aucune nouvelle commande n'est créée).</div>
              </div>
            )}

            {/* Correction : bascule "déjà payé" — seulement sans facture rattachée */}
            {edit && !factureLiee && !estAccuseReception(c) && (
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "10px 12px", marginBottom: SPACING.md }}>
                <input type="checkbox" checked={dejaPaye} onChange={e => setDejaPaye(e.target.checked)} style={{ width: 18, height: 18, accentColor: acc.accent }} />
                <span style={{ fontSize: FONT.sm.size, color: T.text, fontWeight: 600 }}>
                  Déjà payé / pas de facture à venir
                  <span style={{ display: "block", fontSize: FONT.xs.size, fontWeight: 400, color: T.textSub }}>
                    {dejaPaye ? "Coût figé (comptant)." : "En attente : le coût sera confirmé au rapprochement de la facture."}
                  </span>
                </span>
              </label>
            )}

            {c.notes && !edit && (
              <div style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "10px 12px", marginBottom: SPACING.md, fontSize: FONT.sm.size, color: T.text }}>{c.notes}</div>
            )}

            <div style={{ fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 8 }}>
              Articles ({lignes.length})
            </div>

            {lignes.length === 0 ? (
              <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>Aucune ligne enregistrée.</div>
            ) : edit ? (
              lignesE.map((l, i) => (
                <div key={l.id} style={{ padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
                  <div style={{ fontSize: FONT.base.size, fontWeight: 600, color: T.text, marginBottom: 6 }}>{l.libelle || "—"}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input inputMode="decimal" value={l.quantite ?? ""} onChange={e => setLigne(i, { quantite: e.target.value })} placeholder="Qté" style={inp} />
                    <input inputMode="decimal" value={l.prix_total ?? ""} onChange={e => setLigne(i, { prix_total: e.target.value })} placeholder="Total €" style={inp} />
                  </div>
                  <select value={l.chantier_id || ""} onChange={e => setLigne(i, { chantier_id: e.target.value })} style={{ ...inp, marginBottom: 8 }}>
                    <option value="">— Chantier —</option>
                    {chantiers.map(ch => <option key={ch.id} value={ch.id}>{ch.nom || ch.id}</option>)}
                  </select>
                  <select value={l.lot_id || ""} onChange={e => setLigne(i, { lot_id: e.target.value })}
                    style={{ ...inp, marginBottom: 8, borderColor: l.chantier_id && !l.lot_id ? SEMANTIC.danger.color : T.border }}>
                    <option value="">{l.chantier_id ? "— Lot (obligatoire) —" : "— Lot —"}</option>
                    {lots.map(lo => <option key={lo.id} value={lo.id}>{lo.label}</option>)}
                  </select>
                  <select value={natureSaisie(l.nature)} onChange={e => setLigne(i, { nature: e.target.value })} style={inp}>
                    {NATURES_COUT.map(n => <option key={n.id} value={n.id}>{n.label}</option>)}
                  </select>
                </div>
              ))
            ) : lignes.map(l => (
              <div key={l.id} style={{ padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ fontSize: FONT.base.size, fontWeight: 600, color: T.text }}>{l.libelle || "—"}</div>
                  {l.prix_total != null && <div style={{ fontSize: FONT.base.size, fontWeight: 700, color: SEMANTIC.success.color, whiteSpace: "nowrap" }}>{Number(l.prix_total).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €</div>}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 3, fontSize: FONT.xs.size, color: T.textSub }}>
                  {l.reference && <span style={{ fontFamily: "monospace" }}>{l.reference}</span>}
                  {l.quantite != null && <span>{l.quantite} {l.unite || "U"}{l.prix_unitaire != null ? ` × ${l.prix_unitaire} €` : ""}</span>}
                  {l.chantier_id && <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><span style={{ width: 7, height: 7, borderRadius: 2, background: couleurChantier(l.chantier_id) }} />{nomChantier(l.chantier_id)}</span>}
                  {l.lot_id && lotLabel(l.lot_id) && <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Icon as={Package} size={11} />{lotLabel(l.lot_id)}</span>}
                </div>
              </div>
            ))}

            {totalLignes > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, paddingTop: 10, borderTop: `2px solid ${T.border}`, fontSize: FONT.base.size, fontWeight: 800, color: T.text }}>
                <span>Total lignes</span>
                <span style={{ color: SEMANTIC.success.color }}>{totalLignes.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €</span>
              </div>
            )}
          </div>

          {/* Pied : actions d'édition */}
          {edit && erreurLot && (
            <div style={{ padding: "10px 18px 0", fontSize: FONT.sm.size, color: SEMANTIC.danger.color, fontWeight: 600 }}>{erreurLot}</div>
          )}
          {edit && (
            <div style={{ padding: "12px 18px", borderTop: `1px solid ${T.border}`, display: "flex", gap: 10, flexShrink: 0 }}>
              <button onClick={annuler} disabled={saving} style={{ flex: 1, padding: "12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, fontFamily: "inherit", fontWeight: 600, fontSize: 14, cursor: "pointer" }}>Annuler</button>
              <button onClick={enregistrer} disabled={saving} style={{ flex: 2, padding: "12px", borderRadius: RADIUS.md, border: "none", background: acc.accent, color: acc.onAccent, fontFamily: "inherit", fontWeight: 800, fontSize: 15, cursor: saving ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                {saving ? <Icon as={Loader2} size={18} className="spin" /> : <Icon as={Check} size={18} strokeWidth={2.5} />}
                {saving ? "Enregistrement…" : "Enregistrer les corrections"}
              </button>
            </div>
          )}
        </div>
      </div>
      {completion && (
        <ConfirmationLignesBl
          key={completion.etat}
          titre={`Compléter le BL ${c.doc_numero || ""}`}
          etat={completion.etat} message={completion.message} erreur={completion.erreur} lecture={completion.lecture} controle={completion.controle}
          montantBl={c.montant_ht} chantiers={chantiers} lots={lots} propositions={completion.propositions}
          alertes={completion.alertes || []} enregistrement={completion.enregistrement}
          libelleValider={completion.alertes?.length ? "Confirmer et remplacer les lignes" : "Remplacer les lignes"}
          T={T} acc={acc} onConfirmer={remplacerLignes}
          onAnnuler={() => { if (!completion.enregistrement) setCompletion(null); }}
        />
      )}
    </>
  );
}

// « Facturé — facture REXEL n° 961106792 du 31/10/2026 », avec lien vers le PDF
// archivé (lien signé, bucket privé). Remplace la case « Déjà payé ».
function FactureLiee({ facture, fournisseur, T, acc }) {
  const [ouverture, setOuverture] = useState(false);
  const date = facture?.date_facture ? new Date(facture.date_facture + "T00:00:00").toLocaleDateString("fr-FR") : null;
  // Même ouverture que la page Banque (documentPiece.mjs / documentPieceDonnees.js).
  const doc = documentDePiece(facture || {});
  const ouvrir = async () => {
    if (!aUnDocument(doc)) return;
    setOuverture(true);
    const r = await ouvrirDocumentPiece(doc, 0);
    setOuverture(false);
    if (r.erreur) alert(r.erreur);
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, background: SEMANTIC.success.bg, border: `1px solid ${SEMANTIC.success.border}`, borderRadius: RADIUS.md, padding: "10px 12px", marginBottom: SPACING.md, fontSize: FONT.sm.size, color: T.text }}>
      <Icon as={Check} size={16} color={SEMANTIC.success.color} />
      <span style={{ flex: 1 }}>
        Facturé — facture {facture?.fournisseur_nom || fournisseur || ""}{facture?.numero ? ` n° ${facture.numero}` : ""}{date ? ` du ${date}` : ""}
        {!facture && " (facture non lisible)"}
      </span>
      {aUnDocument(doc) && (
        <button onClick={ouvrir} disabled={ouverture} style={{ background: "transparent", border: `1px solid ${acc.border}`, color: acc.accent, borderRadius: RADIUS.md, padding: "5px 10px", fontFamily: "inherit", fontWeight: 700, fontSize: FONT.xs.size, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Icon as={ExternalLink} size={12} /> {ouverture ? "…" : "Voir"}
        </button>
      )}
    </div>
  );
}

// ── Détail d'une facture ou d'un ticket / facture de frais généraux (administrateurs) ──
// LECTURE SEULE (tâche 4) : valeurs déjà écrites dans `factures`, état
// d'origine (Rapprochement factures / Frais généraux), document archivé.
// Rapprochement, catégorie, validation : dans Rapprochement factures.
function DetailFactureModale({ element: it, T, acc, onClose, onOuvrirPage }) {
  const f = it.raw || {};
  const [ouverture, setOuverture] = useState(null);
  // Document archivé : même règle et même ouverture que la page Banque
  // (documentPiece.mjs / documentPieceDonnees.js).
  const doc = documentDePiece(f);
  const fg = it.type === "facture_fg" || it.type === "ticket_fg";
  const ouvrir = async (i) => {
    setOuverture(i);
    const r = await ouvrirDocumentPiece(doc, i);
    setOuverture(null);
    if (r.erreur) alert(r.erreur);
  };
  const eur = (v) => (v == null || v === "" || !Number.isFinite(Number(v))
    ? "non renseigné"
    : `${Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
  const dateFr = (iso) => (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "non renseignée");
  const sem = SEMANTIC[it.etat.ton] || { color: T.textSub, bg: T.card || T.bg, border: T.border };
  const infoStyle = { fontSize: FONT.xs.size, color: T.textSub, textTransform: "uppercase", letterSpacing: 0.5, fontWeight: 700, marginBottom: 2 };
  const valStyle = { fontSize: FONT.base.size, color: T.text, fontWeight: 600 };
  const champs = [
    ["Numéro", f.numero || "sans n°"],
    ["Date", dateFr(f.date_facture)],
    ["Montant HT", eur(f.montant_ht)],
    ...("montant_tva" in f ? [["TVA", eur(f.montant_tva)]] : []),
    ...("montant_ttc" in f ? [["Montant TTC", eur(f.montant_ttc)]] : []),
    ...(fg ? [["Catégorie", it.categorie || "Sans catégorie"]] : []),
    ...(f.date_echeance ? [["Échéance", dateFr(f.date_echeance)]] : []),
    ...(f.saisi_par ? [["Saisi par", f.saisi_par]] : []),
    ...(f.created_at ? [["Enregistrée le", new Date(f.created_at).toLocaleDateString("fr-FR")]] : []),
  ];
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 1000 }} />
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 1001, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
        <div onClick={e => e.stopPropagation()} data-scan-detail-facture style={{
          background: T.surface, width: "100%", maxWidth: 620, maxHeight: "92vh",
          borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl,
          display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 -8px 40px rgba(0,0,0,0.4)",
        }}>
          <div style={{ padding: "16px 18px", borderBottom: `1px solid ${T.border}`, display: "flex", alignItems: "flex-start", gap: 10, flexShrink: 0 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.fournisseur || "Fournisseur ?"}</div>
              <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 2 }}>{libelleType(it.type)} · consultation</div>
            </div>
            <span style={{ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 8px", borderRadius: RADIUS.pill, color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, whiteSpace: "nowrap" }}>{it.etat.label}</span>
            <button onClick={onClose} aria-label="Fermer" style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer", flexShrink: 0 }}>
              <Icon as={X} size={18} />
            </button>
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: 18 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: SPACING.md }}>
              {champs.map(([k, v]) => <div key={k}><div style={infoStyle}>{k}</div><div style={valStyle}>{v}</div></div>)}
            </div>
            {f.notes && <div style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "10px 12px", marginBottom: SPACING.md, fontSize: FONT.sm.size, color: T.text }}>{f.notes}</div>}
            {aUnDocument(doc) ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: SPACING.md }}>
                {doc.pages.map((pageDoc, i) => (
                  <button key={pageDoc.chemin || pageDoc.url || i} onClick={() => ouvrir(i)} disabled={ouverture === i} style={{ minHeight: 44, padding: "0 14px", borderRadius: RADIUS.md, border: `1px solid ${acc.border}`, background: acc.bg10, color: acc.accent, fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Icon as={ouverture === i ? Loader2 : ExternalLink} size={14} className={ouverture === i ? "spin" : undefined} />
                    {libelleBoutonDocument(doc, i)}
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: SPACING.md }}>Aucun document archivé pour cette pièce.</div>
            )}
            <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.5 }}>
              {fg
                ? `Catégorie et validation : onglet « ${it.type === "ticket_fg" ? "Tickets de caisse" : "Frais généraux"} » de Rapprochement factures. Aucun coût chantier, jamais dans l'encours fournisseurs.`
                : "Rapprochement avec les BL, écarts et validation : dans Rapprochement factures."}
            </div>
          </div>
          {onOuvrirPage && (
            <div style={{ padding: "12px 18px", borderTop: `1px solid ${T.border}`, flexShrink: 0 }}>
              <button onClick={() => { onClose(); onOuvrirPage("rapprochement"); }} data-scan-ouvrir-rapprochement style={{ width: "100%", minHeight: 48, borderRadius: RADIUS.md, border: "none", background: acc.accent, color: acc.onAccent, fontFamily: "inherit", fontWeight: 800, fontSize: 15, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                Ouvrir Rapprochement factures <Icon as={ArrowRight} size={17} />
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export default function CaptureCommandeMobile({ chantiers = [], T, branch = "renovation", profil = null, onOuvrirPage = null }) {
  const acc = getBranchAccent(branch);
  // step / form / options persistés en localStorage (useDraft) : une saisie en
  // cours survit à tout rechargement (MAJ PWA, refresh, app tuée par Android…).
  // Les photos (objets File) ne sont pas sérialisables et ne sont donc PAS
  // restaurées — mais elles sont déjà uploadées (photoUrl), qui lui est persisté.
  const [step, setStep, clearStep] = useDraft("capture-cmd-step", "home"); // home | setup | analyzing | verify
  const [recents, setRecents] = useState([]);
  const [loadingRecents, setLoadingRecents] = useState(true);
  const [phasages, setPhasages] = useState([]);
  const [lots, setLots] = useState(LOTS_DEFAUT);
  const [fournisseurs, setFournisseurs] = useState([]); // référentiel Admin → Fournisseurs

  // Consultation de l'historique des documents scannés (écran d'accueil)
  const [vueHome, setVueHome] = useState("recentes"); // recentes | chantier
  const [groupesOuverts, setGroupesOuverts] = useState({}); // { [chantierKey]: true }
  const [detail, setDetail] = useState(null); // commande affichée dans la modale
  // Nouvelle présentation (tâche 4) : erreur de lecture distincte d'une liste
  // vide, filtres rapides, type, factures et frais généraux (administrateurs,
  // lecture seule), pagination de l'affichage, bouton flottant sur téléphone.
  const [erreurRecents, setErreurRecents] = useState("");
  // chargement : lecture des factures en cours (administrateurs) — l'onglet
  // Frais généraux affiche « Chargement », jamais une liste vide.
  const [facturesHisto, setFacturesHisto] = useState({ chantier: [], fg: [], erreur: "", erreurChantier: "", erreurFg: "", chargement: true });
  // Onglets « Chantiers » / « Frais généraux » : onglet mémorisé et filtres propres à chacun.
  const [ongletMemo, setOngletMemo] = useState(() => {
    try { return localStorage.getItem(LS_ONGLET_ACCUEIL) || ONGLETS.CHANTIERS; } catch { return ONGLETS.CHANTIERS; }
  });
  const [filtresOnglets, setFiltresOnglets] = useState(() => ({ [ONGLETS.CHANTIERS]: { ...FILTRES_ONGLET_VIDES }, [ONGLETS.FRAIS_GENERAUX]: { ...FILTRES_ONGLET_VIDES } }));
  const [detailFacture, setDetailFacture] = useState(null); // élément facture / frais généraux (lecture seule)
  const isMobile = useIsMobile();
  const refBoutonScan = useRef(null);
  const [boutonScanVisible, setBoutonScanVisible] = useState(true);

  const lotLabel = useCallback((id) => lots.find(l => l.id === id)?.label || id || "", [lots]);

  // Brouillon de saisie
  const [chantierDefaut, setChantierDefaut] = useState(() => localStorage.getItem(LS_DERNIER_CHANTIER) || "");
  const [typeEvenement, setTypeEvenement, clearTypeEvenement] = useDraft("capture-cmd-type", "comptoir");
  const [photoUrl, setPhotoUrl, clearPhotoUrl] = useDraft("capture-cmd-photourl", "");
  const [photos, setPhotos] = useState([]); // [{ file, preview, mediaType }] — BL multi-pages (non persisté)
  const [repartir, setRepartir, clearRepartir] = useDraft("capture-cmd-repartir", false);
  const [dejaPaye, setDejaPaye, clearDejaPaye] = useDraft("capture-cmd-dejapaye", false); // payé direct / pas de facture à venir
  // Alertes du scan : accusé de réception reconnu, document qui ressemble à une facture.
  const [alertesScan, setAlertesScan, clearAlertesScan] = useDraft("capture-cmd-alertes", []);
  const [form, setForm, clearForm] = useDraft("capture-cmd-form", {
    fournisseur: "", doc_type: "bl", doc_numero: "", numero_en_attente: false,
    numero_commande_fournisseur: "",
    date_doc: "", montant_ht: "", montant_ttc: "", lignes: [ligneVide()],
  });

  // L'analyse IA ne peut pas reprendre après un reload (photos perdues) :
  // si un brouillon restauré était bloqué en "analyzing", on revient à "setup".
  // Même chose pour une facture en cours de lecture ou de vérification (non persistée).
  useEffect(() => { if (step === "analyzing" || step === "facture" || step === "ticket-fg") setStep("setup"); /* eslint-disable-next-line */ }, []);

  // Bloque l'auto-reload tant qu'une capture est en cours.
  useDirtyGuard("capture-cmd", step !== "home");

  // Efface tous les brouillons (après enregistrement réussi ou abandon explicite).
  const clearDrafts = useCallback(() => {
    clearForm(); clearStep(); clearTypeEvenement();
    clearPhotoUrl(); clearRepartir(); clearDejaPaye(); clearAlertesScan();
  }, [clearForm, clearStep, clearTypeEvenement, clearPhotoUrl, clearRepartir, clearDejaPaye, clearAlertesScan]);
  const [iaErr, setIaErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");

  // Facture de chantier (administrateurs seulement, projet « Scanner un
  // document » tâche 2) : même circuit que Rapprochement factures
  // (factureScanneeDonnees.js) — bucket privé, lecture, refus du doublon,
  // facture « à rapprocher ». Les liens BL et frais se font ensuite dans
  // Rapprochement factures.
  const estAdmin = peutScannerFacture(profil);
  const [typeScan, setTypeScan] = useState("achat"); // achat | facture (admin)
  // Tâche 3 : « Chantier » ou « Frais généraux » (administrateurs). Le circuit
  // suivi vient du module pur (circuitScan) : non-admin → toujours « achat ».
  const [destination, setDestination] = useState(DESTINATION_CHANTIER);
  const circuit = circuitScan({ profil, typeScan, destination });
  // Factures et tickets de frais généraux déjà saisis : catégorie proposée.
  const [facturesFg, setFacturesFg] = useState([]);
  // { etat: lecture|revue|faite, valeurs, fournId, fournLecture, extraction,
  //   fichiers, archives, archivageErr, iaErr, erreur, enregistrement, resume }
  const [facture, setFacture] = useState(null);

  const fileCam = useRef(null);
  const fileGal = useRef(null);

  const nomChantier = useCallback(
    (id) => chantiers.find(c => String(c.id) === String(id))?.nom || id || "",
    [chantiers]
  );
  const couleurChantier = useCallback(
    (id) => chantiers.find(c => String(c.id) === String(id))?.couleur || null,
    [chantiers]
  );

  const loadRecents = useCallback(async () => {
    setLoadingRecents(true);
    setErreurRecents("");
    // Administrateurs : factures de chantier (même lecture que Rapprochement
    // factures) et factures / tickets de frais généraux (même lecture que
    // l'onglet Frais généraux), en lecture seule. Une lecture échouée est
    // signalée, jamais affichée comme une liste vide.
    if (estAdmin) setFacturesHisto(h => ({ ...h, chargement: true }));
    if (estAdmin) {
      Promise.all([lireFacturesHistorique(), lireFacturesFraisGeneraux()].map(q => Promise.resolve(q).catch(e => ({ error: e }))))
        .then(([fc, ffg]) => {
          const err = fc?.error || ffg?.error;
          setFacturesHisto({
            chantier: fc?.error ? [] : (fc?.data || []),
            fg: ffg?.error ? [] : (ffg?.data || []),
            erreur: err ? (err.message || String(err)) : "",
            // Erreurs séparées : chaque onglet ne signale que la lecture qui le concerne.
            erreurChantier: fc?.error ? (fc.error.message || String(fc.error)) : "",
            erreurFg: ffg?.error ? (ffg.error.message || String(ffg.error)) : "",
            chargement: false,
          });
        });
    }
    // On charge aussi les lignes : elles portent le chantier (regroupement) et
    // alimentent la modale de détail. Plafonné pour éviter un payload énorme
    // (un bandeau prévient quand le plafond est atteint : la recherche ne
    // porte alors pas sur les saisies les plus anciennes).
    const { data, error } = await supabase
      .from("commandes")
      .select("id, type_evenement, doc_type, doc_numero, numero_en_attente, fournisseur_id, fournisseur_nom, montant_ht, date_doc, statut_completude, statut_facturation, facture_id, numero_commande_fournisseur, notes, saisi_par, photo_url, created_at, facture:factures(id, numero, date_facture, fournisseur_nom, fichiers), lignes:commande_lignes(id, libelle, reference, quantite, unite, prix_unitaire, prix_total, chantier_id, lot_id, nature)")
      .order("created_at", { ascending: false })
      .limit(LIMITE_RECENTS)
      .then(r => r, e => ({ data: null, error: e }));
    if (error) setErreurRecents(error.message || String(error));
    else setRecents(data || []);
    setLoadingRecents(false);
  }, [estAdmin]);

  // Téléphone : bouton flottant « Scanner » dès que le bouton du bandeau sort de l'écran.
  useEffect(() => {
    if (step !== "home" || !isMobile) return undefined;
    const el = refBoutonScan.current;
    if (!el || typeof IntersectionObserver === "undefined") { setBoutonScanVisible(false); return undefined; }
    const obs = new IntersectionObserver(([e]) => setBoutonScanVisible(!!e?.isIntersecting));
    obs.observe(el);
    return () => obs.disconnect();
  }, [step, isMobile]);

  useEffect(() => { loadRecents(); }, [loadRecents]);

  // Phasages (1 par chantier) — pour le sélecteur de phase par ligne
  useEffect(() => {
    supabase.from("phasages").select("id, chantier_id, plan_travaux")
      .then(({ data }) => setPhasages(data || []));
    loadLots().then(setLots);
    supabase.from("fournisseurs").select(COLONNES_FOURNISSEURS_SCAN).order("nom").then(({ data }) => setFournisseurs(data || []));
  }, []);

  const phasageForChantier = useCallback(
    (cid) => phasages.find(p => String(p.chantier_id) === String(cid)) || null,
    [phasages]
  );
  // Liste des phases (id + libellé) définies dans le plan de travaux du chantier
  const phasesForChantier = useCallback((cid) => {
    const ph = phasageForChantier(cid);
    if (!ph?.plan_travaux) return [];
    return Object.entries(ph.plan_travaux)
      .filter(([k, v]) => k !== "meta" && !k.includes("__") && Array.isArray(v) && v.length > 0)
      .map(([id]) => ({ id, label: PHASE_LABEL[id] || id }));
  }, [phasageForChantier]);

  // ── Démarrer une nouvelle saisie ──
  const nouvelleCommande = () => {
    setForm({
      fournisseur: "", doc_type: "bl", doc_numero: "", numero_en_attente: false,
      numero_commande_fournisseur: "",
      date_doc: "", montant_ht: "", montant_ttc: "", lignes: [ligneVide()],
    });
    setAlertesScan([]); setBonLivre(null); setBonsEcartes([]);
    setPhotoUrl(""); setPhotos([]); setRepartir(false);
    setIaErr(""); setSaveErr("");
    setTypeEvenement("comptoir");
    setTypeScan("achat"); setDestination(DESTINATION_CHANTIER); setFacture(null);
    setStep("setup");
  };

  // ── Capture multi-photos ──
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

  // ── Analyse de toutes les pages capturées ──
  const lancerAnalyse = async () => {
    if (!photos.length) return;
    setIaErr(""); setAlertesScan([]);
    setDejaPaye(typeEvenement === "comptoir"); // pré-coché pour les achats comptoir
    setStep("analyzing");

    const [ups, ia] = await Promise.allSettled([
      Promise.all(photos.map(p => uploadPhoto(p.file, "commandes"))),
      (async () => {
        // Les PDF sont convertis en images (pages PNG) : l'API rejette certains
        // PDF « exotiques », mais lit toujours les images. Fallback = PDF brut.
        const parPage = await Promise.all(photos.map(async p => {
          if (p.mediaType === "application/pdf") {
            try { return await pdfFileToImages(p.file); }
            catch { return [{ base64: await fileToBase64(p.file), mediaType: "application/pdf" }]; }
          }
          return [{ base64: await fileToBase64(p.file), mediaType: p.mediaType }];
        }));
        return analyseCommande(parPage.flat());
      })(),
    ]);

    // photo_url = 1re page réussie (vignette dans la liste)
    if (ups.status === "fulfilled") {
      const firstUrl = ups.value.find(u => u?.url)?.url;
      if (firstUrl) setPhotoUrl(firstUrl);
    }

    if (ia.status === "fulfilled" && ia.value) {
      const p = ia.value;
      const fMatch = matchFournisseur(p.fournisseur || "", fournisseurs).fournisseur;
      // Mode de facturation du fournisseur -> coche/décoche automatiquement "déjà payé"
      // (comptant = payé ; tout autre mode défini = paiement/facture à venir).
      if (fMatch?.mode_paiement === "comptant") setDejaPaye(true);
      else if (fMatch?.mode_paiement) setDejaPaye(false);
      // Remise globale (fidélité…) non déduite des lignes : répartie ici, pas par l'IA.
      const lignesHT = Array.isArray(p.lignes) ? repartirRemiseGlobale(p.lignes, p.montant_ht).lignes : [];
      const lignes = lignesHT.length
        ? lignesHT.map(l => {
            const lib = l.designation || l.libelle || "";
            const g = guessLotId(lib); // pré-sélection du lot par mots-clés
            return {
              libelle: lib,
              reference: l.reference || "",
              quantite: l.quantite != null ? String(l.quantite) : "",
              unite: "U",
              prix_unitaire: l.prix_unitaire != null ? String(l.prix_unitaire) : "",
              prix_total: l.prix_total != null ? String(l.prix_total) : "",
              chantier_id: "",
              lot_id: (g && lots.some(x => x.id === g)) ? g : "",
              nature: "materiaux",
            };
          })
        : [ligneVide()];
      // Type du document : accusé de réception (→ commande « BL à venir »),
      // alerte si le document ressemble à une facture. Règles dans documentAchatScanne.mjs.
      const classe = classerDocumentScanne({ lecture: p, nomsFichiers: photos.map(x => x.file?.name) });
      if (classe.accuse) { setTypeEvenement(classe.type_evenement); setDejaPaye(false); }
      setAlertesScan(classe.alertes);
      setForm({
        fournisseur: fMatch?.nom || p.fournisseur || "",
        doc_type: classe.doc_type,
        doc_numero: classe.doc_numero,
        numero_en_attente: classe.numero_en_attente,
        numero_commande_fournisseur: classe.numero_commande_fournisseur,
        date_doc: p.date_doc || "",
        montant_ht: p.montant_ht != null ? String(p.montant_ht) : "",
        // TTC imprimé (ticket : montant payé, rapproché de la banque). Jamais 0.
        montant_ttc: p.montant_ttc != null && Number(p.montant_ttc) > 0 ? String(p.montant_ttc) : "",
        lignes,
      });
    } else {
      const err = ia.status === "rejected" ? (ia.reason?.message || "Analyse impossible") : "Analyse impossible";
      setIaErr(err + " — tu peux saisir manuellement.");
    }
    setStep("verify");
  };

  // ── Facture de chantier (admin) : lecture des pages capturées ──
  const appliquerArchivesFacture = (resultats) => {
    const chemins = resultats.map(r => r?.path || null);
    const echecs = resultats.filter(r => !r?.path);
    const messages = [...new Set(echecs.map(r => r?.error || "Erreur inconnue"))].join(" · ");
    return {
      archives: chemins,
      fichiers: echecs.length ? [] : chemins,
      archivageErr: echecs.length ? `${echecs.length} page${echecs.length > 1 ? "s" : ""} sur ${resultats.length} non archivée${echecs.length > 1 ? "s" : ""}. Erreur renvoyée : ${messages}` : "",
    };
  };

  // `fg` : facture de frais généraux (tâche 3) — même lecture et mêmes
  // fichiers, enregistrée par enregistrerFactureFraisGeneraux (onglet « Frais
  // généraux » de Rapprochement factures), jamais « à rapprocher ».
  const lancerFacture = async ({ fg = false } = {}) => {
    if (!estAdmin || !photos.length) return;
    setTypeScan("facture"); setAlertesScan([]); setIaErr(""); setSaveErr("");
    setFacture({ etat: "lecture", fg });
    setStep("facture");
    const [ups, ia, lus] = await Promise.allSettled([
      Promise.all(photos.map(p => deposerFichierFacture(p.file, "factures"))),
      lireFacture(photos.map(p => p.file), fournisseurs),
      fg ? lireFacturesFraisGeneraux() : Promise.resolve({ data: facturesFg }),
    ]);
    const dejaFg = lus.status === "fulfilled" ? (lus.value?.data || []) : [];
    if (fg) setFacturesFg(dejaFg);
    const arch = appliquerArchivesFacture(ups.status === "fulfilled" ? ups.value : photos.map(() => ({ error: ups.reason?.message || "Erreur réseau" })));
    // Catégorie proposée : celle de la dernière facture de frais généraux du fournisseur.
    const valeursFg = (p, fournId) => {
      const v = valeursFactureFgDepuisLecture(p);
      return { ...v, categorie_fg: categorieProposee({ fournisseurId: fournId, factures: dejaFg })?.categorie || "" };
    };
    if (ia.status === "fulfilled" && ia.value?.p) {
      const { p, texte } = ia.value;
      const tvaLue = tvaFournisseurLue(p, texte);
      const reco = reconnaitreFournisseur({ tva: tvaLue, nom: p.fournisseur || "" }, fournisseurs);
      setFacture({ etat: "revue", fg, ...arch, extraction: p, valeurs: valeursFactureLue(p),
        fgValeurs: fg ? valeursFg(p, reco.fournisseur?.id || "") : null, fgCategorieChoisie: false,
        fournId: reco.fournisseur?.id || "", fournLecture: { nom: p.fournisseur || "", tva: tvaLue, par: reco.par } });
    } else {
      setFacture({ etat: "revue", fg, ...arch, extraction: null, valeurs: valeursFactureLue({}),
        fgValeurs: fg ? valeursFg({}, "") : null, fgCategorieChoisie: false, fournId: "", fournLecture: { nom: "", tva: "", par: null },
        iaErr: (ia.status === "rejected" ? (ia.reason?.message || "Lecture impossible") : "Lecture impossible") + " — complète les champs à la main." });
    }
  };

  // Facture de frais généraux : choix manuel du fournisseur → catégorie
  // re-proposée tant qu'elle n'a pas été choisie à la main (comme Rapprochement factures).
  const choisirFournisseurFg = (id) => setFacture(f => ({
    ...f, fournId: id, erreur: "", fournLecture: { ...f.fournLecture, par: id ? "choix" : null },
    fgValeurs: f.fgCategorieChoisie ? f.fgValeurs : { ...f.fgValeurs, categorie_fg: categorieProposee({ fournisseurId: id, factures: facturesFg })?.categorie || "" },
  }));

  // Fournisseur créé (ou existant choisi) depuis « Créer ce fournisseur »
  // (CreationFournisseurScan, même création que Rapprochement factures) :
  // ajouté à la liste de la page, puis choisi dans l'écran en cours.
  const ajouterFournisseur = (fr) => setFournisseurs(l => (l.some(x => x.id === fr.id) ? l
    : [...l, fr].sort((a, b) => String(a.nom).localeCompare(String(b.nom)))));
  const fournisseurCreeFacture = (fr) => {
    ajouterFournisseur(fr);
    if (facture?.fg) { choisirFournisseurFg(fr.id); return; }
    setFacture(f => ({ ...f, fournId: fr.id, erreur: "", fournLecture: { ...f.fournLecture, par: "choix" } }));
  };

  // Avoir lu comme une facture (tâche 4 import-factures-groupe) : même
  // détection que Rapprochement factures et l'import groupé
  // (detectionAvoir.mjs). Enregistrement bloqué ; « Ce n'est pas un avoir »
  // (fx.pasUnAvoir, propre à CETTE lecture) ne débloque que si le seul signe
  // est une remarque de la lecture — jamais un montant négatif.
  const nomsFichiersScan = () => photos.map(p => p.file?.name || "");
  const avoirFacture = (fx) => {
    const av = detecterAvoirSaisie({
      valeurs: fx?.fg ? (fx.fgValeurs || {}) : { ...(fx?.valeurs || {}), montant_ttc: fx?.extraction?.montant_ttc },
      extraction: fx?.extraction || null, nomsFichiers: nomsFichiersScan(),
    });
    const pasUnAvoir = !!fx?.pasUnAvoir && av.debloquable;
    return { av, pasUnAvoir, bloque: av.avoir && !pasUnAvoir };
  };
  const refuserFactureSiAvoir = () => {
    const { av, bloque } = avoirFacture(facture);
    if (bloque) setFacture(f => ({ ...f, erreur: texteBlocageAvoir(av, { contexte: "saisie" }) }));
    return bloque;
  };
  // Facture en devise étrangère (tâche 6 import-factures-groupe) : même
  // détection que Rapprochement factures (detectionDevise.mjs). NON bloquant :
  // enregistrement possible une fois « J'ai saisi les montants en euros »
  // coché (fx.eurosConfirmes, propre à CETTE lecture). Aucune conversion.
  const deviseFacture = (fx) => {
    const dev = detecterDevise({ extraction: fx?.extraction || null, nomsFichiers: nomsFichiersScan() });
    const eurosConfirmes = !!fx?.eurosConfirmes;
    return { dev, eurosConfirmes, bloque: dev.etrangere && !eurosConfirmes };
  };
  const refuserFactureSiDevise = () => {
    const { dev, bloque } = deviseFacture(facture);
    if (bloque) setFacture(f => ({ ...f, erreur: texteRefusDevise(dev) }));
    return bloque;
  };

  // Enregistre une facture de frais généraux : même fonction que Rapprochement
  // factures (contrôle, refus du doublon même fournisseur + même n°).
  const enregistrerFactureFg = async ({ valider }) => {
    if (!facture || facture.enregistrement || !facture.fichiers?.length || facture.fichiers.length !== photos.length) return;
    if (refuserFactureSiAvoir() || refuserFactureSiDevise()) return;
    const fr = fournisseurs.find(x => x.id === facture.fournId);
    setFacture(f => ({ ...f, enregistrement: true, erreur: "" }));
    const r = await enregistrerFactureFraisGeneraux({
      ...facture.fgValeurs, fournisseur_id: fr?.id || "", fournisseur_nom: fr?.nom || null,
      fichiers: facture.fichiers, extraction: facture.extraction,
    }, { saisiPar: profil?.nom || profil?.email || null, valider, nomsFichiers: nomsFichiersScan(), pasUnAvoir: avoirFacture(facture).pasUnAvoir, montantsEnEuros: deviseFacture(facture).eurosConfirmes });
    if (r.erreur) {
      setFacture(f => ({ ...f, enregistrement: false, erreur: /existe déjà/.test(r.erreur) ? `${r.erreur} Rien n'a été créé.` : r.erreur }));
      return;
    }
    setFacture(f => ({ ...f, etat: "faite", enregistrement: false, resume: {
      id: r.id, fournisseur: fr?.nom, numero: f.fgValeurs.numero, montant_ht: montantLu(f.fgValeurs.montant_ht),
      categorie: libelleCategorieFg(f.fgValeurs.categorie_fg), valide: valider,
    } }));
  };

  // Relance l'envoi des seules pages en échec (pas de nouvelle lecture).
  const reessayerArchivageFacture = async () => {
    if (!facture || facture.archivageEnCours) return;
    setFacture(f => ({ ...f, archivageEnCours: true }));
    const resultats = await Promise.all(photos.map((p, i) =>
      facture.archives?.[i] ? { path: facture.archives[i] } : deposerFichierFacture(p.file, "factures")));
    setFacture(f => ({ ...f, ...appliquerArchivesFacture(resultats), archivageEnCours: false }));
  };

  const enregistrerFacture = async () => {
    if (!facture || facture.enregistrement || !facture.fichiers?.length || facture.fichiers.length !== photos.length) return;
    const fr = fournisseurs.find(x => x.id === facture.fournId);
    if (refuserFactureSiAvoir() || refuserFactureSiDevise()) return;
    const erreur = controlerFactureScannee({ fournisseurId: fr?.id, numero: facture.valeurs.numero });
    if (erreur) { setFacture(f => ({ ...f, erreur })); return; }
    setFacture(f => ({ ...f, enregistrement: true, erreur: "" }));
    const r = await enregistrerFactureARapprocher({
      fournisseur: { id: fr.id, nom: fr.nom }, valeurs: facture.valeurs, fichiers: facture.fichiers,
      extraction: facture.extraction, fraisHt: 0, saisiPar: profil?.nom || profil?.email || null,
      nomsFichiers: nomsFichiersScan(), pasUnAvoir: avoirFacture(facture).pasUnAvoir,
      montantsEnEuros: deviseFacture(facture).eurosConfirmes,
    });
    if (r.erreur) {
      setFacture(f => ({ ...f, enregistrement: false, erreur: r.doublon ? `${r.erreur} Rien n'a été créé.` : r.erreur }));
      return;
    }
    setFacture(f => ({ ...f, etat: "faite", enregistrement: false, resume: { id: r.id, fournisseur: fr.nom, numero: f.valeurs.numero, montant_ht: montantLu(f.valeurs.montant_ht) } }));
  };

  const terminerFacture = () => {
    clearDrafts(); setFacture(null); setTypeScan("achat"); setDestination(DESTINATION_CHANTIER); setPhotos([]);
    setStep("home");
  };

  // Lancement selon le circuit (module pur circuitScan).
  const lancerScan = () => {
    if (circuit === CIRCUIT_FACTURE_CHANTIER) return lancerFacture();
    if (circuit === CIRCUIT_FACTURE_FG) return lancerFacture({ fg: true });
    if (circuit === CIRCUIT_TICKET_FG) { setAlertesScan([]); setIaErr(""); setSaveErr(""); setStep("ticket-fg"); return; }
    return lancerAnalyse();
  };

  // ── Validation & enregistrement ──
  // Accusé de réception : pas de n° de BL (il viendra avec la livraison), mais
  // son n° de commande est indispensable pour le retrouver.
  const estAccuse = form.doc_type === ACCUSE_RECEPTION;
  const numCommande = String(form.numero_commande_fournisseur || "").trim();
  const docMissing = estAccuse ? !numCommande : (!form.doc_numero.trim() && !form.numero_en_attente);

  const lignesCompletes = form.lignes.length > 0 && form.lignes.every(l => {
    const ch = repartir ? l.chantier_id : chantierDefaut;
    const prix = toNum(l.prix_total) ?? toNum(l.prix_unitaire);
    return ch && prix != null;
  });
  const estComplete = estAccuse ? !!numCommande : (!!form.doc_numero.trim() && lignesCompletes);

  // ── Détection de doublon (comparaison locale avec l'historique déjà chargé) ──
  // exact     : même fournisseur + même n° de document (doublon quasi certain)
  // probables : même fournisseur + même montant HT + date à ±3 j (sans n° identique),
  //             pour rattraper les tickets/achats comptoir sans numéro fiable.
  const detectDoublons = useCallback(() => {
    const numNorm = normDocNum(form.doc_numero);
    const mont = toNum(form.montant_ht);
    const dDoc = form.date_doc ? new Date(form.date_doc) : null;
    let exact = null;
    const probables = [];
    for (const c of recents) {
      if (!memeFournisseur(form.fournisseur, c.fournisseur_nom)) continue;
      // Accusé : même n° de commande, qu'il ait été saisi en n° de commande ou en n° de document.
      if (estAccuse && numCommande
        && (memeNumeroCommande(numCommande, c.numero_commande_fournisseur) || memeNumeroCommande(numCommande, c.doc_numero))) {
        if (!exact) exact = c;
        continue;
      }
      if (numNorm && normDocNum(c.doc_numero) === numNorm) {
        if (!exact) exact = c;
        continue;
      }
      if (mont != null && c.montant_ht != null && Math.abs(Number(c.montant_ht) - mont) < 0.01) {
        let proche = true;
        if (dDoc && c.date_doc) proche = Math.abs((dDoc - new Date(c.date_doc)) / 86400000) <= 3;
        if (proche) probables.push(c);
      }
    }
    return { exact, probables };
  }, [form.doc_numero, form.montant_ht, form.date_doc, form.fournisseur, recents, estAccuse, numCommande]);

  // ── Ce BL livre-t-il un bon de commande ouvert ? (cahier §6 cas 5.1–5.2) ──
  // Bons de commande / accusés OUVERTS du même fournisseur, cherchés par le
  // même n° de commande, à défaut par les mêmes articles. Proposition
  // seulement : rien n'est rattaché sans « Oui » de l'utilisateur.
  const [bonsFourn, setBonsFourn] = useState({ bons: [], lignesParBon: {}, blsParBon: {} });
  const [bonLivre, setBonLivre] = useState(null);       // id du bon confirmé
  const [bonsEcartes, setBonsEcartes] = useState([]);   // bons refusés (« Non »)
  const fournForm = form.fournisseur ? matchFournisseur(form.fournisseur, fournisseurs).fournisseur : null;
  const fournFormId = fournForm?.id || null;
  const estLivraison = step === "verify" && !estAccuse && form.doc_type !== "bon_commande";
  useEffect(() => {
    if (!estLivraison || !fournFormId) { setBonsFourn({ bons: [], lignesParBon: {}, blsParBon: {} }); return undefined; }
    let annule = false;
    const champsLignes = "reference, libelle, quantite, prix_unitaire, prix_total";
    (async () => {
      const { data: bons, error } = await supabase.from("commandes")
        .select(`id, doc_type, doc_numero, numero_commande_fournisseur, fournisseur_id, fournisseur_nom, montant_ht, date_doc, statut_facturation, remplace_par_id, lignes:commande_lignes(${champsLignes})`)
        .eq("fournisseur_id", fournFormId).in("doc_type", TYPES_BON_COMMANDE)
        .eq("statut_facturation", "en_attente_facture").is("remplace_par_id", null).limit(200);
      if (error || !bons?.length) { if (!annule) setBonsFourn({ bons: [], lignesParBon: {}, blsParBon: {} }); return; }
      const { data: livres, error: e2 } = await supabase.from("commandes")
        .select(`id, montant_ht, livre_bon_commande_id, lignes:commande_lignes(${champsLignes})`)
        .in("livre_bon_commande_id", bons.map(b => b.id));
      if (annule || e2) return; // BL rattachés illisibles : pas de reste faux, pas de proposition
      const blsParBon = {};
      for (const l of livres || []) (blsParBon[l.livre_bon_commande_id] ||= []).push(l);
      setBonsFourn({ bons, lignesParBon: Object.fromEntries(bons.map(b => [b.id, b.lignes || []])), blsParBon });
    })().catch(() => {});
    return () => { annule = true; };
  }, [estLivraison, fournFormId]);
  const candidatsBon = estLivraison ? chercherBonsPourBl({
    bl: {
      fournisseur_id: fournFormId,
      numero_commande_fournisseur: form.numero_commande_fournisseur,
      montant_ht: toNum(form.montant_ht),
      lignes: form.lignes.filter(l => String(l.reference || "").trim() || String(l.libelle || "").trim())
        .map(l => ({ reference: l.reference, libelle: l.libelle, quantite: toNum(l.quantite), prix_unitaire: toNum(l.prix_unitaire), prix_total: toNum(l.prix_total) })),
    },
    bons: bonsFourn.bons, lignesParBon: bonsFourn.lignesParBon, blsParBon: bonsFourn.blsParBon,
    regles: fournForm?.regles_numero || {},
  }) : [];
  const bonChoisi = candidatsBon.find(c => c.bon.id === bonLivre) || null;
  const bonsProposes = bonChoisi ? [] : candidatsBon.filter(c => !bonsEcartes.includes(c.bon.id));
  // Dernier ticket de chantier enregistré (administrateurs) : proposition de
  // paiement bancaire affichée sur l'accueil, retirée dès qu'on en sort.
  const [ticketScanne, setTicketScanne] = useState(null);
  useEffect(() => { if (step !== "home") setTicketScanne(null); }, [step]);

  const enregistrer = async () => {
    if (docMissing) return;
    // Doublon quasi certain (même n° + même fournisseur) → on avertit et on
    // laisse enregistrer après confirmation explicite.
    const { exact } = detectDoublons();
    if (exact) {
      const dSaisi = exact.created_at ? new Date(exact.created_at).toLocaleDateString("fr-FR") : "";
      const ok = window.confirm(
        "⚠️ Doublon possible\n\n"
        + `Un document ${exact.doc_numero ? "n° " + exact.doc_numero + " " : ""}de `
        + `${exact.fournisseur_nom || "ce fournisseur"}${estAccuse ? ` avec le n° de commande ${numCommande}` : ""} a déjà été saisi`
        + `${dSaisi ? " le " + dSaisi : ""}${exact.saisi_par ? " par " + exact.saisi_par : ""}.\n\n`
        + "Enregistrer quand même ?"
      );
      if (!ok) return;
    }
    // Lot obligatoire pour toute ligne rattachée à un chantier (enveloppe matériaux).
    const lignesASauver = form.lignes.filter(l => l.libelle.trim() || toNum(l.quantite) != null || toNum(l.prix_total) != null);
    const sansLot = estAccuse ? [] : lignesChantierSansLot(lignesASauver, (l) => (repartir ? l.chantier_id : chantierDefaut) || null);
    if (sansLot.length > 0) { setSaveErr(messageLotObligatoire(sansLot.length)); return; }
    setSaving(true); setSaveErr("");
    // mémorise le dernier chantier choisi
    if (chantierDefaut) localStorage.setItem(LS_DERNIER_CHANTIER, chantierDefaut);

    // Uniformise le fournisseur : rattache à l'existant le plus proche, sinon le crée.
    let fournId = null;
    let fournNom = form.fournisseur.trim() || null;
    let reglesFourn = {}; // règles de n° du fournisseur (n° normalisé ci-dessous)
    if (fournNom) {
      const { fournisseur: f } = matchFournisseur(fournNom, fournisseurs);
      if (f) { fournId = f.id; fournNom = f.nom; reglesFourn = f.regles_numero || {}; }
      else {
        const { data: nf } = await supabase.from("fournisseurs").insert({ nom: fournNom }).select("id, nom").single();
        if (nf) { fournId = nf.id; fournNom = nf.nom; setFournisseurs(prev => [...prev, nf]); }
      }
    }

    const { data: cmd, error: e1 } = await supabase
      .from("commandes")
      .insert({
        // Accusé de réception : commande « BL à venir », sans n° de BL, jamais
        // « déjà payé », et SANS lignes d'articles (voir plus bas).
        type_evenement: estAccuse ? "commande" : typeEvenement,
        doc_type: form.doc_type,
        doc_numero: estAccuse ? null : (form.doc_numero.trim() || null),
        // Même calcul que le rapprochement (rapprochementFactures.mjs).
        numero_normalise: estAccuse ? null : numeroNormalise(form.doc_numero, reglesFourn),
        numero_en_attente: estAccuse ? true : !!form.numero_en_attente,
        numero_commande_fournisseur: numCommande || null,
        // BL confirmé comme livraison d'un bon de commande ouvert.
        livre_bon_commande_id: (!estAccuse && bonChoisi && bonChoisi.bon.fournisseur_id === fournId) ? bonChoisi.bon.id : null,
        fournisseur_id: fournId,
        fournisseur_nom: fournNom,
        date_doc: form.date_doc || null,
        montant_ht: toNum(form.montant_ht),
        // Ticket seulement : TTC payé, pour la liaison au paiement de la page
        // Banque. Le coût chantier ne le lit pas (il vient des lignes HT).
        montant_ttc: form.doc_type === "ticket" && toNum(form.montant_ttc) > 0 ? toNum(form.montant_ttc) : null,
        photo_url: photoUrl || null,
        saisi_par: profil?.nom || profil?.email || null,
        statut_completude: estComplete ? "complete" : "a_completer",
        statut_facturation: (dejaPaye && !estAccuse) ? "facture" : "en_attente_facture",
        notes: estAccuse ? noteAccuse(nomChantier(chantierDefaut)) : null,
        source: "mobile",
      })
      .select("id")
      .single();

    if (e1 || !cmd) { setSaveErr("Erreur enregistrement : " + (e1?.message || "inconnue")); setSaving(false); return; }

    // Un accusé de réception n'entre jamais dans le coût chantier (décision du
    // 28/11/2026) : ses articles ne sont pas enregistrés en lignes de coût. Le
    // document scanné reste consultable ; le coût viendra du BL ou de la facture.
    const lignesPayload = estAccuse ? [] : form.lignes
      .filter(l => l.libelle.trim() || toNum(l.quantite) != null || toNum(l.prix_total) != null)
      .map(l => {
        const pu = toNum(l.prix_unitaire);
        const pt = toNum(l.prix_total);
        const q = toNum(l.quantite);
        const effCh = (repartir ? l.chantier_id : chantierDefaut) || null;
        const lotId = l.lot_id || null;
        const phRow = effCh ? phasageForChantier(effCh) : null;
        return {
          commande_id: cmd.id,
          libelle: l.libelle.trim() || "",
          reference: l.reference.trim() || null,
          quantite: q,
          unite: l.unite || "U",
          prix_unitaire: pu,
          prix_total: pt != null ? pt : (pu != null && q != null ? pu * q : null),
          prix_verrouille: dejaPaye, // coût définitif si payé direct
          chantier_id: effCh,
          phasage_id: phRow ? phRow.id : null,
          lot_id: lotId,
          nature: natureSaisie(l.nature),
        };
      });

    if (lignesPayload.length) {
      const { error: e2 } = await supabase.from("commande_lignes").insert(lignesPayload);
      if (e2) { setSaveErr("Commande créée mais erreur sur les lignes : " + e2.message); setSaving(false); return; }
    }

    // Bon de commande soldé par ce BL : il est marqué remplacé par ce BL.
    // Livraison partielle : rien à écrire, le reste à livrer se recalcule à
    // partir des BL rattachés.
    if (!estAccuse && bonChoisi && bonChoisi.bon.fournisseur_id === fournId && bonChoisi.apres.solde) {
      const { error: eS } = await supabase.from("commandes").update({ remplace_par_id: cmd.id })
        .eq("id", bonChoisi.bon.id).is("remplace_par_id", null);
      if (eS) window.alert(`BL enregistré et rattaché à la commande, mais la commande n'a pas pu être marquée soldée : ${eS.message}`);
    }

    setSaving(false);
    // Ticket de chantier (administrateurs) : proposition de le lier au
    // paiement bancaire correspondant, sur l'accueil (rien sans clic).
    setTicketScanne(estAdmin && form.doc_type === "ticket" ? { type: "commande", id: cmd.id } : null);
    await loadRecents();
    setStep("home");
    clearDrafts(); // saisie enregistrée : on efface le brouillon local
  };

  // ── Styles partagés ──
  const inputStyle = {
    width: "100%", boxSizing: "border-box", padding: "11px 12px",
    background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
    color: T.text, fontSize: 16, fontFamily: "inherit", outline: "none",
  };
  const labelStyle = {
    display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6,
    textTransform: "uppercase", color: T.textSub, marginBottom: 6,
  };
  // Cartes du kit partagé (src/mobileUI.jsx) : coins 16 px, ombre douce —
  // mêmes cartes que Banque et le Tableau de bord, sur tous les écrans de la page.
  const card = {
    background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16,
    boxShadow: CARD_SHADOW, padding: SPACING.lg, marginBottom: SPACING.md,
  };
  const btnPrimary = (disabled) => ({
    width: "100%", padding: "15px", border: "none", borderRadius: RADIUS.md,
    background: disabled ? T.border : acc.accent, color: disabled ? T.textSub : acc.onAccent,
    fontSize: 16, fontWeight: 800, cursor: disabled ? "not-allowed" : "pointer",
    fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
  });

  const page = {
    flex: 1, minHeight: 0, overflowY: "auto",
    background: T.bg, color: T.text,
    fontFamily: "inherit", padding: SPACING.lg, paddingBottom: 96,
    maxWidth: 620, margin: "0 auto", boxSizing: "border-box",
  };

  // ── EN-TÊTE ──
  const Header = ({ titre, onBack }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.lg }}>
      {onBack && (
        <button onClick={onBack} style={{
          background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
          width: isMobile ? 44 : 38, height: isMobile ? 44 : 38, display: "flex", alignItems: "center", justifyContent: "center",
          color: T.text, cursor: "pointer", flexShrink: 0,
        }} aria-label="Retour" data-scan-retour>
          <Icon as={ChevronLeft} size={20} />
        </button>
      )}
      <h1 style={{ margin: 0, fontSize: FONT.xl.size, fontWeight: 800, color: T.text }}>{titre}</h1>
    </div>
  );

  // ════════════ ÉCRAN ACCUEIL ════════════
  // Présentation (tâche 4, demande de François du 04/12/2026) : bandeau du
  // Tableau de bord / Banque (MobileHero) avec le bouton « Scanner un
  // document » et les chiffres utiles ; historique en tableau sur ordinateur,
  // en cartes compactes sur téléphone ; filtres rapides, type, recherche.
  // Listes, états, filtres et chiffres : accueilScanDocument.mjs (module pur).
  if (step === "home") {
    const maintenant = new Date();
    const moisCourant = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}`;
    const libelleMois = maintenant.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    const tousLesElements = fusionnerHistorique({
      commandes: recents,
      facturesChantier: estAdmin ? facturesHisto.chantier : [],
      facturesFg: estAdmin ? facturesHisto.fg : [],
    });
    // Onglet choisi (« Frais généraux » : administrateurs seulement). Tout ce
    // qui suit — chiffres du bandeau, pastilles, types, vue « Par chantier » —
    // porte sur les lignes de cet onglet (accueilScanDocument.mjs).
    const onglet = ongletEffectif(ongletMemo, { estAdmin });
    const ongletFg = onglet === ONGLETS.FRAIS_GENERAUX;
    const items = elementsDeLOnglet(tousLesElements, onglet);
    const nbParOnglet = compterOnglets(tousLesElements);
    const fo = filtresOnglets[onglet] || FILTRES_ONGLET_VIDES;
    const majFiltres = (maj) => setFiltresOnglets(s => {
      const actuel = s[onglet] || FILTRES_ONGLET_VIDES;
      return { ...s, [onglet]: { ...actuel, ...(typeof maj === "function" ? maj(actuel) : maj) } };
    });
    const { recherche, rapide: filtreRapide, type: filtreType, nbVisibles } = fo;
    const setRecherche = (v) => majFiltres({ recherche: v });
    const setFiltreType = (v) => majFiltres({ type: v });
    const setNbVisibles = (v) => majFiltres(a => ({ nbVisibles: typeof v === "function" ? v(a.nbVisibles) : v }));
    const changerOnglet = (o) => {
      setOngletMemo(o);
      try { localStorage.setItem(LS_ONGLET_ACCUEIL, o); } catch { /* stockage indisponible : choix non mémorisé */ }
    };
    // Lecture de l'onglet : documents scannés (Chantiers) ou factures de frais généraux.
    const chargementOnglet = ongletFg ? facturesHisto.chargement : loadingRecents;
    const erreurOnglet = ongletFg ? facturesHisto.erreurFg : erreurRecents;
    const compte = compterHistorique(items, { mois: moisCourant });
    const filtresCommuns = filtrerHistorique(items, { filtre: filtreRapide, type: filtreType, texte: recherche, mois: moisCourant });
    const filtres = ongletFg ? filtrerFraisGeneraux(filtresCommuns, { mois: fo.mois, categorie: fo.categorie }) : filtresCommuns;
    const visibles = filtres.slice(0, nbVisibles);
    const types = typesPresents(items);
    const moisFg = ongletFg ? moisDisponiblesOnglet(items) : [];
    const categoriesFg = ongletFg ? categoriesDisponiblesOnglet(items) : [];
    const q = recherche.trim();
    const filtresActifs = filtreRapide !== FILTRES.TOUS || !!filtreType || !!q || (ongletFg && (!!fo.mois || !!fo.categorie));
    const changerFiltre = (f) => majFiltres({ rapide: f, nbVisibles: TAILLE_PAGE_ACCUEIL });
    const effacerFiltres = () => majFiltres({ ...FILTRES_ONGLET_VIDES });
    const ouvrir = (it) => (it.source === "commande" ? setDetail(it.raw) : setDetailFacture(it));
    const lectureOk = !chargementOnglet && !erreurOnglet;

    // Vérif rapide : le texte recherché correspond-il exactement à un n° déjà saisi ?
    const rechNum = normDocNum(recherche);
    const numExactMatches = rechNum.length >= 2
      ? recents.filter(c => { const n = normDocNum(c.doc_numero); return n && n === rechNum; })
      : [];

    // Vue « Par chantier » : documents de chantier (une facture ne porte pas de
    // chantier) ; onglet Frais généraux : historique seulement.
    const groupes = ongletFg ? [] : regrouperParChantier(filtres, nomChantier);
    const vueAffichee = ongletFg ? "recentes" : vueHome;

    // ── Petits éléments d'affichage ──
    const neutre = { color: T.textSub, bg: T.card || T.bg, border: T.border };
    const semDe = (ton) => SEMANTIC[ton] || neutre;
    const badgeEtat = (it) => {
      const sem = semDe(it.etat.ton);
      return (
        <span data-scan-etat={it.etat.code} style={{
          fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 9px", borderRadius: RADIUS.pill,
          color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, whiteSpace: "nowrap", flexShrink: 0,
        }}>{it.etat.label}</span>
      );
    };
    const ICONE_TYPE = { bl: Truck, ticket: ShoppingCart, bon_commande: FileText, accuse_reception: ClipboardList, facture: Receipt, avoir: Receipt, facture_fg: Building2, ticket_fg: Building2 };
    const pastilleType = (it) => (
      <span data-scan-type={it.type} title={libelleType(it.type)} style={{
        display: "inline-flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size, fontWeight: 700,
        padding: "3px 8px", borderRadius: RADIUS.pill, background: T.card || T.bg, border: `1px solid ${T.border}`,
        color: T.textSub, whiteSpace: "nowrap",
      }}>
        <Icon as={ICONE_TYPE[it.type] || FileText} size={12} style={{ color: acc.accent }} />
        {libelleType(it.type, { court: true })}
      </span>
    );
    const dateTexte = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "sans date");
    const montantTexte = (m) => (m.valeur == null
      ? <span style={{ color: T.textSub, fontWeight: 500, fontStyle: "italic" }}>non renseigné</span>
      : `${m.valeur.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € ${m.base}`);
    const chantierTexte = (it) => {
      if (it.type === "facture_fg" || it.type === "ticket_fg") {
        return <span style={{ color: T.textSub }}>Frais généraux{it.categorie ? ` · ${it.categorie}` : ""}</span>;
      }
      if (it.source === "facture") return <span style={{ color: T.textSub, fontStyle: "italic" }}>selon ses BL (Rapprochement)</span>;
      if (!it.chantiers.length) return <span style={{ color: T.textSub, fontStyle: "italic" }}>Sans chantier</span>;
      const premier = it.chantiers[0];
      const autres = it.chantiers.length - 1;
      return (
        <span title={it.chantiers.map(nomChantier).join(", ")} style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, maxWidth: "100%" }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: couleurChantier(premier) || T.textSub, flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomChantier(premier)}</span>
          {autres > 0 && <span style={{ color: T.textSub, flexShrink: 0 }}>+{autres}</span>}
        </span>
      );
    };
    const vignette = (it, taille) => (it.source === "commande" && it.raw.photo_url && !estUrlPdf(it.raw.photo_url)
      ? <img src={photoTransform(it.raw.photo_url, { width: taille * 2, height: taille * 2, quality: 60 })} alt="" loading="lazy" decoding="async"
          style={{ width: taille, height: taille, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />
      : <div style={{ width: taille, height: taille, borderRadius: 10, background: T.card || T.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon as={ICONE_TYPE[it.type] || FileText} size={Math.round(taille * 0.42)} color={T.textSub} />
        </div>);

    // ── Bandeau ──
    const boutonScan = (
      <button ref={isMobile ? refBoutonScan : undefined} onClick={nouvelleCommande} data-scan-bouton-principal style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
        padding: "12px 20px", minHeight: 48, borderRadius: 13, border: "none", flexShrink: 0,
        background: acc.accent, color: acc.onAccent, fontFamily: "inherit", fontSize: 15, fontWeight: 800,
        cursor: "pointer", boxShadow: `0 6px 18px ${acc.accent}55`, whiteSpace: "nowrap",
        width: isMobile ? "100%" : undefined,
      }}>
        <Icon as={Camera} size={19} strokeWidth={2.2} /> Scanner un document
      </button>
    );
    const valeurTuile = (n, erreur, chargement = loadingRecents) => (chargement ? "…" : erreur ? "—" : String(n));
    const tuile = ({ filtre, icon, couleur, label, valeur, sous }) => {
      const actif = filtreRapide === filtre;
      // Case commune des bandeaux (src/mobileUI.jsx, tâche 14 : contraste relevé).
      return (
        <HeroTuile key={filtre} actif={actif} data-scan-tuile={filtre}
          onClick={() => changerFiltre(actif ? FILTRES.TOUS : filtre)} className="scan-tuile"
          icone={icon} couleurIcone={couleur} libelle={label} valeur={valeur} sous={sous || null}
          style={{ gap: 4, minHeight: 44 }} valeurStyle={{ fontSize: 22, lineHeight: 1.1 }}/>
      );
    };
    const erreurLecture = !!erreurRecents;
    const erreurFg = !!facturesHisto.erreurFg;
    const tuiles = ongletFg ? [
      tuile({ filtre: FILTRES.FG_ENREGISTREE, icon: ClipboardList, couleur: "#8ab0ff", label: "Enregistrées",
        valeur: valeurTuile(compte.fgEnregistrees, erreurFg, facturesHisto.chargement), sous: erreurFg ? "lecture impossible" : "pas encore validées" }),
      tuile({ filtre: FILTRES.FG_VALIDEE, icon: Check, couleur: "#4ade80", label: "Validées",
        valeur: valeurTuile(compte.fgValidees, erreurFg, facturesHisto.chargement), sous: erreurFg ? "lecture impossible" : "dans Rapprochement factures" }),
      tuile({ filtre: FILTRES.CE_MOIS, icon: CalendarDays, couleur: "#c4b5fd", label: "Saisis ce mois-ci",
        valeur: valeurTuile(compte.saisisCeMois, erreurFg, facturesHisto.chargement), sous: erreurFg ? "lecture impossible" : libelleMois }),
    ] : [
      tuile({ filtre: FILTRES.A_COMPLETER, icon: ClipboardList, couleur: "#fbbf24", label: "À compléter",
        valeur: valeurTuile(compte.aCompleter, erreurLecture), sous: erreurLecture ? "lecture impossible" : "lignes ou prix à finir" }),
      tuile({ filtre: FILTRES.NUMERO_MANQUANT, icon: AlertTriangle, couleur: "#f87171", label: "N° manquant",
        valeur: valeurTuile(compte.numeroManquant, erreurLecture), sous: erreurLecture ? "lecture impossible" : "sans n° de document" }),
      tuile({ filtre: FILTRES.CE_MOIS, icon: CalendarDays, couleur: "#8ab0ff", label: "Saisis ce mois-ci",
        valeur: valeurTuile(compte.saisisCeMois, erreurLecture), sous: erreurLecture ? "lecture impossible" : libelleMois }),
      ...(estAdmin ? [tuile({ filtre: FILTRES.A_RAPPROCHER, icon: Receipt, couleur: "#c4b5fd", label: "Factures à rapprocher",
        valeur: valeurTuile(compte.facturesARapprocher, !!facturesHisto.erreurChantier || erreurLecture, loadingRecents || facturesHisto.chargement),
        sous: facturesHisto.erreurChantier ? "factures non lues" : "dans Rapprochement factures" })] : []),
    ];
    const hero = (
      <div style={{ marginBottom: 18 }}>
        <MobileHero accent={acc.accent}
          eyebrow={<span style={{ textTransform: "none" }}>{ongletFg ? "Factures et tickets de frais généraux" : estAdmin ? "BL, tickets, commandes et factures de chantier" : "Bons de livraison, tickets et commandes"}</span>}
          title="Scanner un document" right={isMobile ? null : boutonScan}>
          <div className="scan-tuiles" data-scan-chiffres style={{ marginTop: 16, display: "grid", gridTemplateColumns: `repeat(${tuiles.length}, minmax(0, 1fr))`, gap: 10 }}>
            {tuiles}
          </div>
          {isMobile && <div style={{ marginTop: 14 }}>{boutonScan}</div>}
        </MobileHero>
      </div>
    );

    // ── Onglets « Chantiers » / « Frais généraux » (administrateurs) ──
    const nbOnglet = (o) => {
      if (o === ONGLETS.FRAIS_GENERAUX) return facturesHisto.chargement ? "…" : facturesHisto.erreurFg ? "—" : nbParOnglet[o];
      return loadingRecents || (estAdmin && facturesHisto.chargement) ? "…" : erreurRecents || (estAdmin && facturesHisto.erreurChantier) ? "—" : nbParOnglet[o];
    };
    const listeOnglets = ongletsDisponibles({ estAdmin });
    const ongletsHistorique = listeOnglets.length > 1 ? (
      <div data-scan-onglets style={{ marginBottom: SPACING.md }}>
        <MobileTabs T={T} accent={acc.accent} onAccent={acc.onAccent} value={onglet} onChange={changerOnglet}
          tabs={listeOnglets.map(o => ({ id: o, label: LIBELLES_ONGLETS[o], icon: o === ONGLETS.FRAIS_GENERAUX ? Building2 : HardHat, count: nbOnglet(o) }))} />
      </div>
    ) : null;

    // ── Barre d'outils : vue, recherche, type, filtres rapides ──
    const hauteur = isMobile ? 44 : 38;
    const vues = [{ id: "recentes", label: "Historique", n: filtres.length }, { id: "chantier", label: "Par chantier", n: groupes.length }];
    const selecteurVue = (
      <div role="tablist" aria-label="Vue" style={{ display: "flex", background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12, padding: 3, boxShadow: CARD_SHADOW, flexShrink: 0 }}>
        {vues.map(v => {
          const on = vueAffichee === v.id;
          return (
            <button key={v.id} role="tab" aria-selected={on} onClick={() => setVueHome(v.id)} style={{
              flex: 1, minHeight: hauteur - 6, padding: "0 14px", borderRadius: 9, border: "none", cursor: "pointer",
              background: on ? acc.accent : "transparent", color: on ? acc.onAccent : T.textSub,
              fontFamily: "inherit", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap",
            }}>{v.label} <span style={{ fontSize: 11, fontWeight: 800, opacity: 0.8 }}>· {lectureOk ? v.n : "…"}</span></button>
          );
        })}
      </div>
    );
    const champRecherche = (
      <div style={{ position: "relative", flex: 1, minWidth: isMobile ? 0 : 240 }}>
        <Icon as={Search} size={16} color={T.textSub} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
        <input value={recherche} onChange={e => { setRecherche(e.target.value); setNbVisibles(TAILLE_PAGE_ACCUEIL); }}
          placeholder={ongletFg ? "Rechercher (fournisseur, commerçant, n°, catégorie)…" : "Rechercher (fournisseur, n°, article)…"}
          style={{ ...inputStyle, height: hauteur, padding: "0 12px", paddingLeft: 36, paddingRight: recherche ? 40 : 12, fontSize: isMobile ? 16 : 14, borderRadius: 12, background: T.surface, boxShadow: CARD_SHADOW }} />
        {recherche && (
          <button onClick={() => setRecherche("")} aria-label="Effacer" style={{ position: "absolute", right: 2, top: "50%", transform: "translateY(-50%)", width: 40, height: 40, background: "transparent", border: "none", color: T.textSub, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon as={X} size={16} />
          </button>
        )}
      </div>
    );
    const choixType = (
      <select value={filtreType} onChange={e => { setFiltreType(e.target.value); setNbVisibles(TAILLE_PAGE_ACCUEIL); }} aria-label="Type de document"
        style={{ ...inputStyle, height: hauteur, padding: "0 10px", width: isMobile ? "100%" : 210, fontSize: isMobile ? 16 : 14, borderRadius: 12, background: T.surface, boxShadow: CARD_SHADOW, flexShrink: 0 }}>
        <option value="">Tous les types</option>
        {types.map(t => <option key={t} value={t}>{libelleType(t)}</option>)}
      </select>
    );
    // Onglet Frais généraux : mois du document et catégorie (mêmes repères que l'onglet Frais généraux de Rapprochement factures).
    const styleSelect = { ...inputStyle, height: hauteur, padding: "0 10px", width: isMobile ? "100%" : 190, fontSize: isMobile ? 16 : 14, borderRadius: 12, background: T.surface, boxShadow: CARD_SHADOW, flexShrink: 0 };
    const choixMois = (
      <select value={fo.mois} onChange={e => majFiltres({ mois: e.target.value, nbVisibles: TAILLE_PAGE_ACCUEIL })} aria-label="Mois du document" data-scan-fg-mois style={styleSelect}>
        <option value="">Tous les mois</option>
        {moisFg.map(m => <option key={m} value={m}>{libelleMoisFg(m)}</option>)}
      </select>
    );
    const choixCategorie = (
      <select value={fo.categorie} onChange={e => majFiltres({ categorie: e.target.value, nbVisibles: TAILLE_PAGE_ACCUEIL })} aria-label="Catégorie" data-scan-fg-categorie style={styleSelect}>
        <option value="">Toutes les catégories</option>
        {categoriesFg.map(c => <option key={c} value={c}>{c === "sans_categorie" ? "Sans catégorie" : libelleCategorieFg(c)}</option>)}
      </select>
    );
    const pastilleFiltre = (f, label, n) => {
      const sel = filtreRapide === f;
      return (
        <button key={f} onClick={() => changerFiltre(f)} aria-pressed={sel} data-scan-filtre={f} style={{
          flex: "0 0 auto", display: "inline-flex", alignItems: "center", gap: 6, minHeight: hauteur,
          padding: "0 14px", borderRadius: 12, cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap",
          background: sel ? `linear-gradient(135deg, ${acc.accent}, ${acc.accent}cc)` : T.surface,
          color: sel ? acc.onAccent : T.textSub, border: `1px solid ${sel ? "transparent" : T.border}`,
          boxShadow: sel ? `0 5px 14px ${acc.accent}55` : CARD_SHADOW,
        }}>{label}{n != null && <span style={{ fontSize: 11, fontWeight: 800, opacity: 0.85 }}>· {lectureOk ? n : "…"}</span>}</button>
      );
    };
    const filtresRapides = (
      <div className="scan-filtres" style={{ display: "flex", gap: 6, flexWrap: isMobile ? "nowrap" : "wrap", overflowX: isMobile ? "auto" : "visible", WebkitOverflowScrolling: "touch", paddingBottom: 2 }}>
        {pastilleFiltre(FILTRES.TOUS, "Tous", compte.total)}
        {ongletFg ? (
          <>
            {pastilleFiltre(FILTRES.FG_ENREGISTREE, "Enregistrées", compte.fgEnregistrees)}
            {pastilleFiltre(FILTRES.FG_VALIDEE, "Validées", compte.fgValidees)}
            {pastilleFiltre(FILTRES.CE_MOIS, "Ce mois-ci", compte.saisisCeMois)}
          </>
        ) : (
          <>
            {pastilleFiltre(FILTRES.A_COMPLETER, "À compléter", compte.aCompleter)}
            {pastilleFiltre(FILTRES.NUMERO_MANQUANT, "N° manquant", compte.numeroManquant)}
            {pastilleFiltre(FILTRES.CE_MOIS, "Ce mois-ci", compte.saisisCeMois)}
            {estAdmin && pastilleFiltre(FILTRES.A_RAPPROCHER, "Factures à rapprocher", facturesHisto.erreurChantier || facturesHisto.chargement ? null : compte.facturesARapprocher)}
          </>
        )}
        {filtresActifs && (
          <button onClick={effacerFiltres} style={{ flex: "0 0 auto", minHeight: hauteur, padding: "0 12px", borderRadius: 12, border: "none", background: "transparent", color: SEMANTIC.info.color, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", textDecoration: "underline", whiteSpace: "nowrap" }}>
            Effacer les filtres
          </button>
        )}
      </div>
    );
    const barreOutils = ongletFg ? (
      isMobile ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: SPACING.md }}>
          {champRecherche}
          {filtresRapides}
          {choixMois}
          {choixCategorie}
          {types.length > 1 && choixType}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: SPACING.md }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            {champRecherche}
            {choixMois}
            {choixCategorie}
            {choixType}
          </div>
          {filtresRapides}
        </div>
      )
    ) : isMobile ? (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: SPACING.md }}>
        {selecteurVue}
        {champRecherche}
        {filtresRapides}
        {types.length > 1 && choixType}
      </div>
    ) : (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: SPACING.md }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {selecteurVue}
          {champRecherche}
          {choixType}
        </div>
        {filtresRapides}
      </div>
    );

    // ── États : chargement, erreur, vide, aucun résultat ──
    const carteEtat = (contenu, sem) => (
      <div style={{ ...card, textAlign: "center", padding: "32px 20px", color: T.textSub, ...(sem ? { borderColor: sem.border, borderLeft: `3px solid ${sem.color}`, background: sem.bg, textAlign: "left", padding: "16px 18px" } : {}) }}>{contenu}</div>
    );
    const iconeVide = (ic) => (
      <div style={{ width: 52, height: 52, borderRadius: 16, margin: "0 auto 12px", background: T.card || T.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Icon as={ic} size={24} style={{ opacity: 0.55 }} />
      </div>
    );
    const boutonSecondaire = { display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0 16px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer" };
    const etatListe = chargementOnglet ? carteEtat(
      <span data-scan-chargement style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Icon as={Loader2} size={20} className="spin" /> Chargement des documents…</span>
    ) : erreurOnglet ? carteEtat(
      <div data-scan-erreur role="alert">
        <div style={{ fontWeight: 800, color: SEMANTIC.danger.color, marginBottom: 4 }}>{ongletFg ? "Les frais généraux n'ont pas pu être lus." : "Les documents n'ont pas pu être lus."}</div>
        <div style={{ fontSize: FONT.sm.size, color: T.text, marginBottom: 12 }}>Ce n'est pas une liste vide : la lecture a échoué ({erreurOnglet}).</div>
        <button onClick={loadRecents} style={boutonSecondaire}><Icon as={RefreshCw} size={15} /> Réessayer</button>
      </div>, SEMANTIC.danger
    ) : items.length === 0 ? carteEtat(
      ongletFg ? (
        <div data-scan-vide>
          {iconeVide(Building2)}
          <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.textSub }}>Aucune facture ni aucun ticket de frais généraux pour l'instant.</div>
          <div style={{ fontSize: FONT.sm.size, marginTop: 6 }}>Touchez « Scanner un document », puis « Frais généraux », pour en enregistrer un.</div>
        </div>
      ) : (
        <div data-scan-vide>
          {iconeVide(Inbox)}
          <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.textSub }}>Aucun document scanné pour l'instant.</div>
          <div style={{ fontSize: FONT.sm.size, marginTop: 6 }}>Touchez « Scanner un document » pour photographier un BL, un ticket ou une commande.</div>
        </div>
      )
    ) : filtres.length === 0 ? carteEtat(
      <div data-scan-aucun-resultat>
        {iconeVide(Search)}
        <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.textSub }}>
          {q ? `Aucun document ne correspond à « ${q} »` : "Aucun document ne correspond à ces filtres"}{q && (filtreRapide !== FILTRES.TOUS || filtreType || (ongletFg && (fo.mois || fo.categorie))) ? " avec ces filtres" : ""}.
        </div>
        <button onClick={effacerFiltres} style={{ ...boutonSecondaire, marginTop: 14 }}>Effacer les filtres</button>
      </div>
    ) : null;

    // ── Historique : tableau (ordinateur) ou cartes compactes (téléphone) ──
    const carteMobile = (it, dansGroupe = false) => (
      <div key={it.cle} role="button" tabIndex={0} data-scan-document data-source={it.source}
        onClick={() => ouvrir(it)} onKeyDown={e => { if (e.key === "Enter") ouvrir(it); }}
        style={{ display: "flex", gap: 12, alignItems: "center", padding: "11px 14px", minHeight: 56, borderTop: dansGroupe ? `1px solid ${T.border}` : "none", borderBottom: dansGroupe ? "none" : `1px solid ${T.border}`, cursor: "pointer" }}>
        {vignette(it, 40)}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, minWidth: 0 }}>
            <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 15, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.fournisseur || "Fournisseur ?"}</span>
            <span style={{ fontWeight: 800, fontSize: 14, color: T.text, whiteSpace: "nowrap", flexShrink: 0 }}>{montantTexte(it.montant)}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: FONT.xs.size + 1, color: T.textSub }}>
            {pastilleType(it)}
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.numeroTexte} · {dateTexte(it.date)}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, fontSize: FONT.xs.size + 1, color: T.text }}>
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>{chantierTexte(it)}</span>
            {badgeEtat(it)}
          </div>
        </div>
      </div>
    );
    const enTetes = ongletFg
      ? ["Type", "Fournisseur / commerçant · n°", "Date", "Catégorie", "Montant", "Statut"]
      : ["Type", "Fournisseur · n°", "Date", "Chantier", "Montant", "État"];
    const tableau = (liste) => (
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size + 1, minWidth: 820 }}>
          <thead>
            <tr style={{ textAlign: "left", color: T.textSub, background: T.card || T.bg }}>
              {enTetes.map((h, k) => (
                <th key={h} style={{ padding: "10px 14px", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", borderBottom: `1px solid ${T.border}`, textAlign: k === 4 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {liste.map(it => (
              <tr key={it.cle} className="scan-ligne" tabIndex={0} data-scan-document data-source={it.source}
                onClick={() => ouvrir(it)} onKeyDown={e => { if (e.key === "Enter") ouvrir(it); }}
                style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
                <td style={{ padding: "9px 14px", whiteSpace: "nowrap" }}>{pastilleType(it)}</td>
                <td style={{ padding: "9px 14px", minWidth: 220 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    {vignette(it, 32)}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 300 }}>{it.fournisseur || "Fournisseur ?"}</div>
                      <div style={{ fontSize: FONT.xs.size, color: T.textSub, whiteSpace: "nowrap" }}>{it.numeroTexte}</div>
                    </div>
                  </div>
                </td>
                <td style={{ padding: "9px 14px", whiteSpace: "nowrap", color: T.text }}>{dateTexte(it.date)}</td>
                <td style={{ padding: "9px 14px", maxWidth: 240, overflow: "hidden", color: T.text }}>
                  {ongletFg ? <span data-scan-fg-categorie-ligne>{it.categorie || "Sans catégorie"}</span> : chantierTexte(it)}
                </td>
                <td style={{ padding: "9px 14px", textAlign: "right", whiteSpace: "nowrap", fontWeight: 700, color: T.text }}>{montantTexte(it.montant)}</td>
                <td style={{ padding: "9px 14px" }}>{badgeEtat(it)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    const listeHistorique = (
      <div data-scan-historique style={{ ...card, padding: 0, overflow: "hidden" }}>
        {isMobile ? <div>{visibles.map(it => carteMobile(it))}</div> : tableau(visibles)}
        <div style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: FONT.xs.size + 1, color: T.textSub, borderTop: isMobile ? "none" : `1px solid ${T.border}` }}>
          <span>{visibles.length} affiché{visibles.length > 1 ? "s" : ""} sur {filtres.length} document{filtres.length > 1 ? "s" : ""}</span>
          {visibles.length < filtres.length && (
            <button onClick={() => setNbVisibles(n => n + TAILLE_PAGE_ACCUEIL)} style={boutonSecondaire}>
              Afficher les {Math.min(TAILLE_PAGE_ACCUEIL, filtres.length - visibles.length)} suivants
            </button>
          )}
        </div>
      </div>
    );
    const vueChantiers = groupes.length === 0 ? carteEtat(
      <div data-scan-aucun-resultat>
        {iconeVide(Building2)}
        <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.textSub }}>Aucun BL, ticket ni commande dans cette sélection.</div>
        <div style={{ fontSize: FONT.sm.size, marginTop: 6 }}>Les factures n'ont pas de chantier ici : il vient de leurs BL, dans Rapprochement factures.</div>
      </div>
    ) : (
      <div className="scan-groupes" style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(420px, 1fr))", gap: SPACING.sm, alignItems: "start" }}>
        {groupes.map(g => {
          const ouvert = q ? true : !!groupesOuverts[g.key];
          const coul = g.key === "_sans" ? null : couleurChantier(g.key);
          const nom = g.key === "_sans" ? "Sans chantier" : nomChantier(g.key);
          return (
            <div key={g.key} style={{
              borderRadius: 16, background: T.surface, boxShadow: CARD_SHADOW,
              border: `1px solid ${T.border}`, borderLeft: coul ? `4px solid ${coul}` : `1px solid ${T.border}`,
              overflow: "hidden",
            }}>
              <div role="button" tabIndex={0} aria-expanded={ouvert}
                onClick={() => setGroupesOuverts(s => ({ ...s, [g.key]: !ouvert }))}
                onKeyDown={e => { if (e.key === "Enter") setGroupesOuverts(s => ({ ...s, [g.key]: !ouvert })); }}
                style={{ padding: "12px 14px", minHeight: 44, display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                {coul
                  ? <span style={{ width: 12, height: 12, borderRadius: 3, background: coul, flexShrink: 0 }} />
                  : <Icon as={Building2} size={16} color={T.textSub} />}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nom}</div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 1 }}>
                    {g.docs.length} document{g.docs.length > 1 ? "s" : ""}
                    {g.total > 0 ? ` · ${g.total.toLocaleString("fr-FR", { minimumFractionDigits: 0 })} € HT` : ""}
                  </div>
                </div>
                <Icon as={ChevronDown} size={18} color={T.textSub} style={{ transform: ouvert ? "rotate(180deg)" : "none", transition: "transform .15s", flexShrink: 0 }} />
              </div>
              {ouvert && <div>{g.docs.map(it => carteMobile(it, true))}</div>}
            </div>
          );
        })}
      </div>
    );

    return (
      <div className="scan-accueil" style={{ ...page, maxWidth: 1240, width: "100%", padding: isMobile ? "14px 12px" : "28px 32px", paddingBottom: isMobile ? 150 : 96 }}>
        {ticketScanne && <PropositionPaiementScan T={T} acc={acc} estAdmin={estAdmin} piece={ticketScanne} />}
        {hero}
        {ongletsHistorique}
        {barreOutils}

        {!ongletFg && lectureOk && recents.length >= LIMITE_RECENTS && (
          <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginBottom: SPACING.sm }}>
            Seules les {LIMITE_RECENTS} dernières saisies sont affichées et cherchées ; les plus anciennes n'apparaissent pas ici.
          </div>
        )}

        {/* Administrateurs : factures et frais généraux non lus — signalé, jamais une liste vide. */}
        {estAdmin && !ongletFg && facturesHisto.erreurChantier && (
          <div role="alert" data-scan-factures-erreur style={{ ...card, boxShadow: "none", padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", borderColor: SEMANTIC.warning.border, borderLeft: `3px solid ${SEMANTIC.warning.color}`, background: SEMANTIC.warning.bg }}>
            <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 200, fontSize: FONT.sm.size, color: T.text }}>
              Factures non lues ({facturesHisto.erreurChantier}) : les factures de chantier manquent dans la liste ci-dessous, les BL, tickets et commandes sont complets.
            </span>
            <button onClick={loadRecents} style={boutonSecondaire}><Icon as={RefreshCw} size={15} /> Réessayer</button>
          </div>
        )}

        {/* Vérif rapide « déjà saisi ? » sur un n° de document */}
        {!ongletFg && numExactMatches.length > 0 && (
          <div style={{ ...card, display: "flex", gap: 10, alignItems: "center", background: SEMANTIC.success.bg, border: `1px solid ${SEMANTIC.success.border}`, boxShadow: "none", marginBottom: SPACING.sm }}>
            <Icon as={Check} size={18} color={SEMANTIC.success.color} strokeWidth={2.5} style={{ flexShrink: 0 }} />
            <span style={{ fontSize: FONT.sm.size, color: T.text }}>
              <strong style={{ color: SEMANTIC.success.color }}>Déjà saisi</strong> — ce numéro existe déjà
              ({numExactMatches.length} document{numExactMatches.length > 1 ? "s" : ""}).
            </span>
          </div>
        )}

        {etatListe || (vueAffichee === "recentes" ? listeHistorique : vueChantiers)}

        {/* Téléphone : bouton flottant à gauche (la bulle « Mes tâches » est à droite), au-dessus de la barre du bas. */}
        {isMobile && !boutonScanVisible && !detail && !detailFacture && (
          <button onClick={nouvelleCommande} aria-label="Scanner un document" data-scan-bouton-flottant style={{
            position: "fixed", left: 16, bottom: "calc(env(safe-area-inset-bottom) + 76px)", zIndex: 150,
            display: "inline-flex", alignItems: "center", gap: 8, minHeight: 48, padding: "0 18px", borderRadius: 999,
            border: "none", background: acc.accent, color: acc.onAccent, fontFamily: "inherit", fontSize: 14, fontWeight: 800,
            boxShadow: `0 12px 28px rgba(0,0,0,0.30), 0 0 0 2px ${acc.bg20 || "transparent"}`, cursor: "pointer",
          }}>
            <Icon as={Camera} size={18} strokeWidth={2.3} /> Scanner
          </button>
        )}

        {detail && <DetailModale commande={detail} chantiers={chantiers} lots={lots} T={T} acc={acc} onClose={() => setDetail(null)} onSaved={loadRecents} />}
        {detailFacture && <DetailFactureModale element={detailFacture} T={T} acc={acc} onClose={() => setDetailFacture(null)} onOuvrirPage={onOuvrirPage} />}
        <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}
          .scan-ligne:hover > td{background:${T.card || T.bg}}
          @media (max-width: 1000px) { .scan-tuiles { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }`}</style>
      </div>
    );
  }

  // ════════════ ÉCRAN SETUP (chantier + type + capture) ════════════
  if (step === "setup") {
    return (
      <div style={page}>
        <Header titre={{ [CIRCUIT_FACTURE_CHANTIER]: "Nouvelle facture", [CIRCUIT_FACTURE_FG]: "Facture de frais généraux", [CIRCUIT_TICKET_FG]: "Ticket de frais généraux" }[circuit] || "Nouvelle commande"} onBack={() => setStep("home")} />

        {/* Administrateurs : choix explicite « Facture » (sans attendre la détection). */}
        {estAdmin && (
          <div style={card}>
            <label style={labelStyle}>Document</label>
            <div style={{ display: "flex", gap: 8 }}>
              {[{ id: "achat", label: "BL, ticket, commande", icon: Truck }, { id: "facture", label: "Facture", icon: FileText }].map(t => {
                const on = typeScan === t.id;
                return (
                  <button key={t.id} onClick={() => setTypeScan(t.id)} style={{
                    flex: 1, padding: "12px 4px", borderRadius: RADIUS.md, cursor: "pointer",
                    border: `1px solid ${on ? acc.accent : T.border}`,
                    background: on ? acc.bg10 : T.bg, color: on ? acc.accent : T.textSub,
                    fontFamily: "inherit", fontWeight: on ? 700 : 500, fontSize: FONT.sm.size,
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 5,
                  }}>
                    <Icon as={t.icon} size={18} strokeWidth={on ? 2.2 : 1.75} />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Tâche 3 : chantier ou frais généraux, pour un ticket ou une facture. */}
            <label style={{ ...labelStyle, marginTop: SPACING.md }}>Concerne</label>
            <div style={{ display: "flex", gap: 8 }}>
              {[{ id: DESTINATION_CHANTIER, label: "Chantier", icon: Package }, { id: DESTINATION_FRAIS_GENERAUX, label: "Frais généraux", icon: Building2 }].map(t => {
                const on = destination === t.id;
                return (
                  <button key={t.id} onClick={() => setDestination(t.id)} aria-pressed={on} style={{
                    flex: 1, padding: "12px 4px", borderRadius: RADIUS.md, cursor: "pointer",
                    border: `1px solid ${on ? acc.accent : T.border}`,
                    background: on ? acc.bg10 : T.bg, color: on ? acc.accent : T.textSub,
                    fontFamily: "inherit", fontWeight: on ? 700 : 500, fontSize: FONT.sm.size,
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 5,
                  }}>
                    <Icon as={t.icon} size={18} strokeWidth={on ? 2.2 : 1.75} />
                    {t.label}
                  </button>
                );
              })}
            </div>
            <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 6 }}>
              {circuit === CIRCUIT_FACTURE_CHANTIER && "Facture de chantier : elle sera enregistrée « à rapprocher » dans Rapprochement factures, comme une facture reçue par mail."}
              {circuit === CIRCUIT_FACTURE_FG && "Facture de frais généraux (loyer, assurance, téléphone…) : enregistrée dans l'onglet « Frais généraux » de Rapprochement factures. Aucun coût chantier, jamais dans l'encours fournisseurs."}
              {circuit === CIRCUIT_TICKET_FG && "Ticket de frais généraux (carburant, repas, fournitures…) : visible ensuite dans l'onglet « Tickets de caisse » de Rapprochement factures. Aucun coût chantier, jamais dans l'encours fournisseurs. Un BL ou une commande concerne toujours un chantier."}
              {circuit === CIRCUIT_ACHAT && "BL, ticket ou commande de chantier : enregistrement habituel, compté dans le coût du chantier."}
            </div>
          </div>
        )}

        {circuit === CIRCUIT_ACHAT && (<>
        <div style={card}>
          <label style={labelStyle}>Chantier par défaut</label>
          <select value={chantierDefaut} onChange={e => setChantierDefaut(e.target.value)} style={inputStyle}>
            <option value="">— Choisir un chantier —</option>
            {chantiers.map(c => <option key={c.id} value={c.id}>{c.nom || c.id}</option>)}
          </select>
          <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 6 }}>
            Appliqué à toutes les lignes (modifiable ensuite).
          </div>
        </div>

        <div style={card}>
          <label style={labelStyle}>Type</label>
          <div style={{ display: "flex", gap: 8 }}>
            {TYPES_EVENEMENT.map(t => {
              const on = typeEvenement === t.id;
              return (
                <button key={t.id} onClick={() => setTypeEvenement(t.id)} style={{
                  flex: 1, padding: "12px 4px", borderRadius: RADIUS.md, cursor: "pointer",
                  border: `1px solid ${on ? acc.accent : T.border}`,
                  background: on ? acc.bg10 : T.bg, color: on ? acc.accent : T.textSub,
                  fontFamily: "inherit", fontWeight: on ? 700 : 500, fontSize: FONT.sm.size,
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 5,
                }}>
                  <Icon as={t.icon} size={18} strokeWidth={on ? 2.2 : 1.75} />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
        </>)}

        <input ref={fileCam} type="file" accept="image/*" capture="environment" hidden
          onChange={e => { addPhotos(e.target.files); e.target.value = ""; }} />
        <input ref={fileGal} type="file" accept="image/*,application/pdf" multiple hidden
          onChange={e => { addPhotos(e.target.files); e.target.value = ""; }} />

        {/* Pages capturées (un BL peut tenir sur plusieurs pages) */}
        {photos.length > 0 && (
          <div style={card}>
            <label style={labelStyle}>{photos.length} page{photos.length > 1 ? "s" : ""} capturée{photos.length > 1 ? "s" : ""}</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: isMobile ? 16 : 10 }}>
              {photos.map((ph, i) => (
                <div key={i} style={{ position: "relative", width: 72, height: 72 }}>
                  {ph.mediaType === "application/pdf"
                    ? <div style={{ width: 72, height: 72, borderRadius: RADIUS.md, background: T.bg, border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon as={FileText} size={22} color={T.textSub} /></div>
                    : <img src={ph.preview} alt="" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: RADIUS.md, border: `1px solid ${T.border}` }} />}
                  {/* Téléphone : zone de 40 px autour de la croix (pastille visible 26 px),
                      pour retirer une page au doigt sans viser. */}
                  {isMobile ? (
                    <button onClick={() => removePhoto(i)} aria-label="Retirer" data-scan-retirer-page style={{ position: "absolute", top: -14, right: -14, width: 40, height: 40, padding: 0, background: "transparent", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1 }}>
                      <span style={{ width: 26, height: 26, borderRadius: "50%", background: SEMANTIC.danger.color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, lineHeight: 1 }}>×</span>
                    </button>
                  ) : (
                  <button onClick={() => removePhoto(i)} aria-label="Retirer" style={{ position: "absolute", top: -7, right: -7, width: 22, height: 22, borderRadius: "50%", background: SEMANTIC.danger.color, color: "#fff", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, lineHeight: 1 }}>×</button>
                  )}
                  <span style={{ position: "absolute", bottom: -6, left: -6, minWidth: 18, height: 18, padding: "0 4px", borderRadius: 9, background: acc.accent, color: acc.onAccent, fontSize: isMobile ? 12 : 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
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

        <button onClick={lancerScan} disabled={!photos.length} style={btnPrimary(!photos.length)}>
          <Icon as={Search} size={20} strokeWidth={2.2} />
          {photos.length ? `Analyser (${photos.length} page${photos.length > 1 ? "s" : ""})` : "Analyser"}
        </button>
      </div>
    );
  }

  // ════════════ TICKET DE FRAIS GÉNÉRAUX (administrateurs, tâche 3) ════════════
  // Circuit de l'onglet « Tickets de caisse » (SaisieTicketFraisGeneraux).
  if (step === "ticket-fg" && estAdmin) {
    return (
      <div style={page}>
        <SaisieTicketFraisGeneraux T={T} acc={acc} profil={profil} photos={photos} fournisseurs={fournisseurs}
          colonnesFournisseur={COLONNES_FOURNISSEURS_SCAN} onFournisseurCree={ajouterFournisseur} estAdmin={estAdmin}
          onRetour={() => setStep("setup")} onTermine={terminerFacture} />
      </div>
    );
  }

  // ════════════ ÉCRAN FACTURE (administrateurs) ════════════
  // Lecture → vérification → « Enregistrer comme facture ». Même enregistrement
  // que Rapprochement factures (factureScanneeDonnees.js) ; une valeur non lue
  // reste vide et signalée « illisible », jamais 0.
  if (step === "facture" && estAdmin) {
    const fx = facture || { etat: "lecture" };
    if (fx.etat === "lecture") {
      return (
        <div style={{ ...page, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "70vh" }}>
          <Icon as={Loader2} size={34} color={acc.accent} className="spin" />
          <div style={{ marginTop: SPACING.md, fontSize: FONT.md.size, fontWeight: 600, color: T.text }}>Lecture de la facture…</div>
          <div style={{ marginTop: 4, fontSize: FONT.sm.size, color: T.textSub }}>
            {photos.length > 1 ? `${photos.length} pages` : "1 page"} · fournisseur, n°, date et montants
          </div>
          <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
        </div>
      );
    }
    if (fx.etat === "faite" && fx.fg) {
      const r = fx.resume || {};
      return (
        <div style={page}>
          <Header titre="Facture enregistrée" />
          <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.success.bg, border: `1px solid ${SEMANTIC.success.border}` }}>
            <Icon as={Check} size={20} color={SEMANTIC.success.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ flex: 1, minWidth: 0, fontSize: FONT.sm.size, color: T.text }}>
              <div style={{ fontWeight: 800, color: SEMANTIC.success.color }}>Facture de frais généraux enregistrée{r.valide ? " et validée" : " (à valider)"}.</div>
              <div style={{ marginTop: 4 }}>
                {r.fournisseur} · n° {r.numero} · {r.montant_ht != null ? `${r.montant_ht.toFixed(2)} € HT` : "montant HT illisible"} · {r.categorie}
              </div>
              <div style={{ marginTop: 4, color: T.textSub }}>
                Visible dans Rapprochement factures, onglet « Frais généraux »{r.valide ? "" : ", où tu pourras la valider"}. Aucun coût chantier, jamais dans l'encours fournisseurs.
              </div>
            </div>
          </div>
          {/* Administrateurs : proposition de lier la facture à un paiement bancaire (rien sans clic). */}
          <PropositionPaiementScan T={T} acc={acc} estAdmin={estAdmin} piece={r.id ? { type: "facture", id: r.id } : null} />
          <button onClick={terminerFacture} style={btnPrimary(false)}>Terminer</button>
        </div>
      );
    }
    // Encadré « avoir » (même composant que Rapprochement factures). Pas de
    // bouton vers le formulaire d'avoir ici : il est dans Rapprochement factures.
    const avFx = avoirFacture(fx);
    const encadreAvoirFx = (
      <EncadreAvoir T={T} av={avFx.pasUnAvoir ? null : avFx.av}
        montantHt={fx.fg ? fx.fgValeurs?.montant_ht : fx.valeurs?.montant_ht}
        onPasUnAvoir={() => setFacture(f => ({ ...f, pasUnAvoir: true, erreur: "" }))} />
    );
    // Encadré « devise étrangère » (même composant que Rapprochement factures).
    const devFx = deviseFacture(fx);
    const encadreDeviseFx = (
      <EncadreDevise T={T} dev={devFx.dev} confirme={devFx.eurosConfirmes}
        complement={fx.fg ? "" : COMPLEMENT_DEVISE_CHANTIER}
        onConfirmer={(oui) => setFacture(f => ({ ...f, eurosConfirmes: oui, erreur: "" }))} />
    );
    if (fx.fg) {
      const fournSel = fournisseurs.find(x => x.id === fx.fournId) || null;
      const illisiblesFg = champsIllisiblesFactureFg(fx.fgValeurs || {});
      return (
        <div style={page}>
          <Header titre="Facture de frais généraux" onBack={() => setStep("setup")} />
          {illisiblesFg.length > 0 && (
            <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}` }}>
              <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
              <span style={{ fontSize: FONT.sm.size, color: T.text }}>
                Illisible sur le document : {illisiblesFg.join(", ")}. Ces valeurs restent vides tant qu'elles ne sont pas saisies (jamais 0) ; n°, date et montant HT sont obligatoires.
              </span>
            </div>
          )}
          <RevueFactureFraisGeneraux T={T} acc={acc} encadreAvoir={encadreAvoirFx} avoirBloque={avFx.bloque}
            encadreDevise={encadreDeviseFx} deviseBloque={devFx.bloque}
            valeurs={fx.fgValeurs}
            onChange={(v) => setFacture(f => ({ ...f, erreur: "", fgCategorieChoisie: f.fgCategorieChoisie || v.categorie_fg !== f.fgValeurs.categorie_fg, fgValeurs: v }))}
            proposition={categorieProposee({ fournisseurId: fx.fournId, factures: facturesFg })}
            fournisseurs={fournisseurs} fournSel={fournSel} fournLecture={fx.fournLecture || { nom: "", tva: "", par: null }}
            onChoisirFournisseur={choisirFournisseurFg} onCreerFournisseur={null} creationFourn={{ enCours: false, erreur: "" }}
            blocCreationFournisseur={<CreationFournisseurScan T={T} acc={acc} lecture={fx.fournLecture || {}} fournisseurs={fournisseurs}
              colonnes={COLONNES_FOURNISSEURS_SCAN} onChoisi={fournisseurCreeFacture} />}
            iaErr={fx.iaErr} archivageErr={fx.archivageErr} archivageEnCours={!!fx.archivageEnCours} onReessayerArchivage={reessayerArchivageFacture}
            pretArchive={(fx.fichiers?.length || 0) === photos.length && photos.length > 0} saving={!!fx.enregistrement} saveErr={fx.erreur} onEnregistrer={enregistrerFactureFg} />
          <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
        </div>
      );
    }
    if (fx.etat === "faite") {
      const r = fx.resume || {};
      return (
        <div style={page}>
          <Header titre="Facture enregistrée" />
          <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.success.bg, border: `1px solid ${SEMANTIC.success.border}` }}>
            <Icon as={Check} size={20} color={SEMANTIC.success.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ flex: 1, minWidth: 0, fontSize: FONT.sm.size, color: T.text }}>
              <div style={{ fontWeight: 800, color: SEMANTIC.success.color }}>{MESSAGE_FACTURE_ENREGISTREE}</div>
              <div style={{ marginTop: 4 }}>
                {r.fournisseur} · n° {r.numero} · {r.montant_ht != null ? `${r.montant_ht.toFixed(2)} € HT` : "montant HT illisible (à compléter)"}
              </div>
              <div style={{ marginTop: 4, color: T.textSub }}>
                Les BL et les frais se rattachent ensuite dans Rapprochement factures, sur ordinateur. Aucun coût chantier ne change tant que la facture n'est pas rapprochée.
              </div>
            </div>
          </div>
          {/* Administrateurs : proposition de lier la facture à un paiement bancaire (rien sans clic). */}
          <PropositionPaiementScan T={T} acc={acc} estAdmin={estAdmin} piece={r.id ? { type: "facture", id: r.id } : null} />
          <button onClick={terminerFacture} style={btnPrimary(false)}>Terminer</button>
        </div>
      );
    }
    const v = fx.valeurs || {};
    const setV = (patch) => setFacture(f => ({ ...f, valeurs: { ...f.valeurs, ...patch }, erreur: "" }));
    const illisibles = champsIllisibles(v, fx.extraction);
    const archive = (fx.fichiers?.length || 0) === photos.length && photos.length > 0;
    const pret = archive && !!fx.fournId && !!String(v.numero || "").trim() && !fx.enregistrement && !avFx.bloque && !devFx.bloque;
    const montantAffiche = (x) => (montantLu(x) != null ? `${montantLu(x).toFixed(2)} €` : "illisible");
    return (
      <div style={page}>
        <Header titre="Vérifier la facture" onBack={() => setStep("setup")} />
        {encadreAvoirFx}
        {encadreDeviseFx}

        {fx.iaErr && (
          <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}` }}>
            <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <span style={{ fontSize: FONT.sm.size, color: T.text }}>{fx.iaErr}</span>
          </div>
        )}
        {illisibles.length > 0 && (
          <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}` }}>
            <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <span style={{ fontSize: FONT.sm.size, color: T.text }}>
              Illisible sur le document : {illisibles.join(", ")}. Complète si tu le peux ; un montant laissé vide reste « illisible » (jamais 0) et se complète dans Rapprochement factures.
            </span>
          </div>
        )}
        {fx.archivageErr && (
          <div style={{ ...card, background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}` }}>
            <div style={{ fontSize: FONT.sm.size, color: T.text }}>{fx.archivageErr}</div>
            <button onClick={reessayerArchivageFacture} disabled={fx.archivageEnCours} style={{ marginTop: 8, padding: "8px 12px", borderRadius: RADIUS.md, border: `1px solid ${SEMANTIC.danger.border}`, background: "transparent", color: SEMANTIC.danger.color, fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer" }}>
              {fx.archivageEnCours ? "Envoi…" : "Réessayer l'envoi des pages"}
            </button>
          </div>
        )}

        <div style={card}>
          <label style={labelStyle}>Fournisseur</label>
          <select value={fx.fournId || ""} onChange={e => setFacture(f => ({ ...f, fournId: e.target.value, erreur: "" }))} style={inputStyle}>
            <option value="">— Choisir le fournisseur —</option>
            {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
          </select>
          {!fx.fournId && (
            <div style={{ fontSize: FONT.xs.size, color: SEMANTIC.warning.color, marginTop: 6 }}>
              {fx.fournLecture?.nom ? `« ${fx.fournLecture.nom} » non reconnu. ` : "Fournisseur non lu. "}
              Choisis-le dans la liste ; s'il n'y est pas, crée-le ici.
            </div>
          )}
          {!fx.fournId && (
            <CreationFournisseurScan T={T} acc={acc} lecture={fx.fournLecture || {}} fournisseurs={fournisseurs}
              colonnes={COLONNES_FOURNISSEURS_SCAN} onChoisi={fournisseurCreeFacture} />
          )}
          {fx.fournId && fx.fournLecture?.par === "tva" && (
            <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 6 }}>Reconnu par son n° de TVA.</div>
          )}

          <label style={{ ...labelStyle, marginTop: SPACING.md }}>N° de facture</label>
          <input value={v.numero || ""} onChange={e => setV({ numero: e.target.value })} placeholder="illisible — à saisir" style={inputStyle} />

          <label style={{ ...labelStyle, marginTop: SPACING.md }}>Date de facture</label>
          <input type="date" value={v.date_facture || ""} onChange={e => setV({ date_facture: e.target.value })} style={inputStyle} />

          <label style={{ ...labelStyle, marginTop: SPACING.md }}>Montant HT (€)</label>
          <input inputMode="decimal" value={v.montant_ht || ""} onChange={e => setV({ montant_ht: e.target.value })} placeholder="illisible" style={inputStyle} />

          <div style={{ display: "flex", gap: 16, marginTop: SPACING.md, fontSize: FONT.sm.size, color: T.textSub }}>
            <span>TVA : <strong style={{ color: T.text }}>{montantAffiche(fx.extraction?.montant_tva)}</strong></span>
            <span>TTC : <strong style={{ color: T.text }}>{montantAffiche(fx.extraction?.montant_ttc)}</strong></span>
          </div>
          {Array.isArray(fx.extraction?.bls) && fx.extraction.bls.length > 0 && (
            <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 6 }}>
              {fx.extraction.bls.length} BL lu{fx.extraction.bls.length > 1 ? "s" : ""} sur la facture : rattachement dans Rapprochement factures.
            </div>
          )}
        </div>

        {fx.erreur && (
          <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}` }}>
            <Icon as={AlertTriangle} size={18} color={SEMANTIC.danger.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <span style={{ fontSize: FONT.sm.size, color: T.text }}>{fx.erreur}</span>
          </div>
        )}

        <button onClick={enregistrerFacture} disabled={!pret} style={btnPrimary(!pret)}>
          {fx.enregistrement ? <Icon as={Loader2} size={20} className="spin" /> : <Icon as={Check} size={20} strokeWidth={2.2} />}
          Enregistrer comme facture
        </button>
        <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
      </div>
    );
  }

  // ════════════ ÉCRAN ANALYSE EN COURS ════════════
  if (step === "analyzing") {
    return (
      <div style={{ ...page, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "70vh" }}>
        {photos[0]?.preview && photos[0]?.mediaType !== "application/pdf" && (
          <img src={photos[0].preview} alt="" style={{ width: 160, height: 160, objectFit: "cover", borderRadius: RADIUS.lg, marginBottom: SPACING.lg, opacity: 0.5 }} />
        )}
        <Icon as={Loader2} size={34} color={acc.accent} className="spin" />
        <div style={{ marginTop: SPACING.md, fontSize: FONT.md.size, fontWeight: 600, color: T.text }}>Analyse du document…</div>
        <div style={{ marginTop: 4, fontSize: FONT.sm.size, color: T.textSub }}>
          {photos.length > 1 ? `${photos.length} pages` : "1 page"} · lecture du numéro, fournisseur et lignes
        </div>
        <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
      </div>
    );
  }

  // ════════════ ÉCRAN VÉRIFICATION ════════════
  // Passage manuel à « Accusé de réception » : le n° lu devient le n° de
  // commande (pas un n° de BL) ; retour à un autre type : rien n'est perdu.
  const changerTypeDoc = (t) => setForm(f => {
    if (t === ACCUSE_RECEPTION && f.doc_type !== ACCUSE_RECEPTION) {
      return { ...f, doc_type: t, numero_commande_fournisseur: f.numero_commande_fournisseur || f.doc_numero, doc_numero: "", numero_en_attente: true };
    }
    if (t !== ACCUSE_RECEPTION && f.doc_type === ACCUSE_RECEPTION) {
      return { ...f, doc_type: t, numero_en_attente: false };
    }
    return { ...f, doc_type: t };
  });
  const setLigne = (i, patch) => setForm(f => ({ ...f, lignes: f.lignes.map((l, j) => j === i ? { ...l, ...patch } : l) }));
  const addLigne = () => setForm(f => ({ ...f, lignes: [...f.lignes, ligneVide()] }));
  const delLigne = (i) => setForm(f => ({ ...f, lignes: f.lignes.filter((_, j) => j !== i) }));
  // Scinde une ligne en deux (quantité + prix répartis), pour affecter chaque
  // moitié à un chantier différent. Active le mode "Répartir".
  const splitLigne = (i) => {
    setForm(f => {
      const l = f.lignes[i];
      const q = toNum(l.quantite);
      const pt = toNum(l.prix_total);
      const q1 = q != null ? Math.ceil(q / 2) : null;
      const q2 = q != null ? q - q1 : null;
      const pt1 = (pt != null && q && q > 0) ? +(pt * q1 / q).toFixed(2) : null;
      const pt2 = (pt != null && q && q > 0) ? +(pt - pt1).toFixed(2) : null;
      const a = { ...l, quantite: q1 != null ? String(q1) : l.quantite, prix_total: pt1 != null ? String(pt1) : l.prix_total };
      const b = { ...l, quantite: q2 != null ? String(q2) : "", prix_total: pt2 != null ? String(pt2) : "", chantier_id: "", lot_id: "" };
      const lignes = [...f.lignes];
      lignes.splice(i, 1, a, b);
      return { ...f, lignes };
    });
    setRepartir(true);
  };

  const doublon = detectDoublons();

  return (
    <div style={page}>
      <Header titre="Vérifier & enregistrer" onBack={() => setStep("setup")} />

      {/* Doublon quasi certain : même n° + même fournisseur */}
      {doublon.exact && (
        <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}` }}>
          <Icon as={AlertTriangle} size={18} color={SEMANTIC.danger.color} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: SEMANTIC.danger.color }}>Déjà saisi</div>
            <div style={{ fontSize: FONT.sm.size, color: T.text, marginTop: 2 }}>
              {doublon.exact.doc_numero ? `N° ${doublon.exact.doc_numero} · ` : ""}{doublon.exact.fournisseur_nom || "Fournisseur ?"}
              {doublon.exact.created_at ? ` — saisi le ${new Date(doublon.exact.created_at).toLocaleDateString("fr-FR")}` : ""}
              {doublon.exact.saisi_par ? ` par ${doublon.exact.saisi_par}` : ""}.
            </div>
            <button onClick={() => setDetail(doublon.exact)} style={{ marginTop: 8, background: "transparent", border: `1px solid ${SEMANTIC.danger.border}`, color: SEMANTIC.danger.color, borderRadius: RADIUS.md, padding: "6px 12px", fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer" }}>
              Voir le document existant
            </button>
          </div>
        </div>
      )}

      {/* Doublon probable : même fournisseur + même montant (n° différent/absent) */}
      {!doublon.exact && doublon.probables.length > 0 && (
        <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}` }}>
          <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: SEMANTIC.warning.color }}>
              Doublon possible ({doublon.probables.length})
            </div>
            <div style={{ fontSize: FONT.sm.size, color: T.text, marginTop: 2 }}>
              Même fournisseur et même montant qu'un document déjà saisi.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
              {doublon.probables.slice(0, 3).map(c => (
                <button key={c.id} onClick={() => setDetail(c)} style={{ background: "transparent", border: `1px solid ${SEMANTIC.warning.border}`, color: SEMANTIC.warning.color, borderRadius: RADIUS.md, padding: "5px 10px", fontFamily: "inherit", fontWeight: 700, fontSize: FONT.xs.size, cursor: "pointer" }}>
                  {c.doc_numero ? `N° ${c.doc_numero}` : (c.date_doc ? new Date(c.date_doc).toLocaleDateString("fr-FR") : "Voir")}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {bonsProposes.map(c => (
        <div key={c.bon.id} style={{ ...card, background: SEMANTIC.info.bg, border: `1px solid ${SEMANTIC.info.border}` }}>
          <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: SEMANTIC.info.color }}>
            Ce BL livre la commande {numeroBon(c.bon) || "sans numéro"} ?
          </div>
          <div style={{ fontSize: FONT.sm.size, color: T.text, marginTop: 2 }}>
            {libelleBon(c.bon)}{c.bon.date_doc ? ` du ${new Date(c.bon.date_doc).toLocaleDateString("fr-FR")}` : ""}
            {c.bon.montant_ht != null ? ` — ${Number(c.bon.montant_ht).toFixed(2)} € HT` : ""}
            {c.raison === "numero" ? ", même n° de commande." : ", mêmes articles."}
            {" "}Reste à livrer : {texteReste(c.avant)} ; après ce BL : {c.apres.solde ? "rien, la commande sera soldée" : texteReste(c.apres)}.
          </div>
          {c.depasse && (
            <div style={{ fontSize: FONT.sm.size, color: SEMANTIC.warning.color, marginTop: 4 }}>
              Attention : ce BL dépasse ce qu'il restait à livrer sur cette commande.
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button onClick={() => setBonLivre(c.bon.id)} style={{ flex: 1, padding: "9px 10px", borderRadius: RADIUS.md, border: "none", background: SEMANTIC.info.color, color: "#fff", fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer" }}>
              Oui, ce BL livre cette commande
            </button>
            <button onClick={() => setBonsEcartes(prev => [...prev, c.bon.id])} style={{ padding: "9px 14px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: "transparent", color: T.text, fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer" }}>
              Non
            </button>
          </div>
        </div>
      ))}
      {bonChoisi && (
        <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.success.bg, border: `1px solid ${SEMANTIC.success.border}` }}>
          <Icon as={Check} size={18} color={SEMANTIC.success.color} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1, minWidth: 0, fontSize: FONT.sm.size, color: T.text }}>
            <div style={{ fontWeight: 800, color: SEMANTIC.success.color }}>Livre la commande {numeroBon(bonChoisi.bon) || "sans numéro"}</div>
            {bonChoisi.apres.solde
              ? "À l'enregistrement, la commande sera marquée soldée."
              : `Livraison partielle : la commande restera ouverte, reste à livrer après ce BL : ${texteReste(bonChoisi.apres)}.`}
          </div>
          <button onClick={() => setBonLivre(null)} style={{ background: "transparent", border: "none", color: T.textSub, fontFamily: "inherit", fontWeight: 700, fontSize: FONT.xs.size, cursor: "pointer" }}>Annuler</button>
        </div>
      )}

      {(alertesScan || []).map(a => {
        const sm = a.code === "accuse_reception" ? SEMANTIC.info : SEMANTIC.warning;
        return (
          <div key={a.code} style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: sm.bg, border: `1px solid ${sm.border}` }}>
            <Icon as={AlertTriangle} size={18} color={sm.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: sm.color }}>{a.titre}</div>
              <div style={{ fontSize: FONT.sm.size, color: T.text, marginTop: 2 }}>{a.code === "ressemble_facture" && estAdmin ? messageFactureAdmin(a) : a.message}</div>
              {a.code === "ressemble_facture" && estAdmin && (
                photos.length ? (
                  <button onClick={() => lancerFacture()} style={{ marginTop: 8, padding: "9px 12px", borderRadius: RADIUS.md, border: "none", background: sm.color, color: "#fff", fontFamily: "inherit", fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer" }}>
                    Enregistrer comme facture
                  </button>
                ) : (
                  <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 6 }}>
                    Les pages ne sont plus en mémoire : pour l'enregistrer comme facture, recommence avec le choix « Facture ».
                  </div>
                )
              )}
            </div>
          </div>
        );
      })}

      {iaErr && (
        <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}` }}>
          <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ fontSize: FONT.sm.size, color: T.text }}>{iaErr}</span>
        </div>
      )}

      {/* En-tête document */}
      <div style={card}>
        {estAccuse ? (
        <div style={{ marginBottom: SPACING.md }}>
          <label style={labelStyle}>N° de commande fournisseur {docMissing && <span style={{ color: SEMANTIC.danger.color }}>· obligatoire</span>}</label>
          <input
            value={form.numero_commande_fournisseur || ""}
            onChange={e => setForm(f => ({ ...f, numero_commande_fournisseur: e.target.value }))}
            placeholder="N° de l'accusé de réception (ex. 4900-000917429)"
            style={{ ...inputStyle, borderColor: docMissing ? SEMANTIC.danger.color : T.border }}
          />
          <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 6 }}>
            Le n° de BL viendra avec la livraison : la commande reste « {LIBELLE_BL_A_VENIR} ».
          </div>
        </div>
        ) : (
        <div style={{ marginBottom: SPACING.md }}>
          <label style={labelStyle}>Numéro du document {docMissing && <span style={{ color: SEMANTIC.danger.color }}>· obligatoire</span>}</label>
          <input
            value={form.doc_numero}
            onChange={e => setForm(f => ({ ...f, doc_numero: e.target.value }))}
            placeholder="N° de BL / ticket / commande"
            style={{ ...inputStyle, borderColor: docMissing ? SEMANTIC.danger.color : T.border }}
          />
          {docMissing && (
            <div style={{ fontSize: FONT.xs.size, color: SEMANTIC.danger.color, marginTop: 6 }}>
              Numéro introuvable. Saisis-le, ou active « Numéro en attente » si tu l'auras plus tard.
            </div>
          )}
          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={form.numero_en_attente}
              onChange={e => setForm(f => ({ ...f, numero_en_attente: e.target.checked }))}
              style={{ width: 18, height: 18, accentColor: acc.accent }} />
            <span style={{ fontSize: FONT.base.size, color: T.text }}>Numéro en attente (fourni plus tard)</span>
          </label>
          <label style={{ ...labelStyle, marginTop: SPACING.md }}>N° de commande fournisseur (facultatif)</label>
          <input
            value={form.numero_commande_fournisseur || ""}
            onChange={e => setForm(f => ({ ...f, numero_commande_fournisseur: e.target.value }))}
            placeholder="Ex. « Commande N° » imprimé sur le BL"
            style={inputStyle}
          />
        </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: SPACING.md }}>
          <div>
            <label style={labelStyle}>Type doc.</label>
            <select value={form.doc_type} onChange={e => changerTypeDoc(e.target.value)} style={inputStyle}>
              <option value="bl">Bon de livraison</option>
              <option value="ticket">Ticket</option>
              <option value="bon_commande">Bon de commande</option>
              <option value={ACCUSE_RECEPTION}>Accusé de réception</option>
            </select>
          </div>
          <div>
            <label style={labelStyle}>Date</label>
            <input type="date" value={form.date_doc} onChange={e => setForm(f => ({ ...f, date_doc: e.target.value }))} style={inputStyle} />
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <label style={labelStyle}>Fournisseur</label>
            <input value={form.fournisseur} onChange={e => setForm(f => ({ ...f, fournisseur: e.target.value }))} placeholder="Nom" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Montant HT (€)</label>
            <input inputMode="decimal" value={form.montant_ht} onChange={e => setForm(f => ({ ...f, montant_ht: e.target.value }))} placeholder="0.00" style={inputStyle} />
          </div>
        </div>
        {form.doc_type === "ticket" && (
          <div style={{ marginTop: 10 }}>
            <label style={labelStyle}>TTC payé (€)</label>
            <input inputMode="decimal" value={form.montant_ttc || ""} onChange={e => setForm(f => ({ ...f, montant_ttc: e.target.value }))} placeholder="illisible : laisser vide" style={inputStyle} data-saisie-ttc />
            <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 4 }}>
              Montant payé, pour retrouver le ticket sur le relevé bancaire. Le coût du chantier reste calculé en HT sur les articles.
            </div>
          </div>
        )}
        {(() => {
          const e = ecartLignesDocument(form.lignes, form.montant_ht);
          if (e.statut !== "lignes_au_dessus" && e.statut !== "lignes_en_dessous") return null;
          return (
            <div style={{ marginTop: 10, padding: "8px 10px", borderRadius: RADIUS.md, background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}`, color: SEMANTIC.warning.color, fontSize: FONT.sm.size, display: "flex", gap: 8, alignItems: "flex-start" }}>
              <Icon as={AlertTriangle} size={16} />
              <span>
                Les articles font {e.somme.toFixed(2)} € HT, le document {e.total.toFixed(2)} € HT
                {e.statut === "lignes_en_dessous" ? " : vérifie qu'il ne manque pas un article." : " : vérifie les prix des articles."}
              </span>
            </div>
          );
        })()}
      </div>

      {estAccuse ? (
        <div style={{ ...card, background: SEMANTIC.info.bg, border: `1px solid ${SEMANTIC.info.border}` }}>
          <div style={{ fontSize: FONT.base.size, fontWeight: 700, color: T.text }}>Aucun coût sur le chantier</div>
          <div style={{ fontSize: FONT.sm.size, color: T.text, marginTop: 6 }}>
            Un accusé de réception annonce une commande : ses articles ne sont pas enregistrés en coût
            {chantierDefaut ? <> (chantier prévu : <strong style={{ color: acc.accent }}>{nomChantier(chantierDefaut)}</strong>, noté sur la commande)</> : null}.
            Le coût arrivera avec le bon de livraison ou la facture. Le document scanné reste consultable.
          </div>
        </div>
      ) : (<>
      {/* Facturation */}
      <div style={card}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
          <input type="checkbox" checked={dejaPaye} onChange={e => setDejaPaye(e.target.checked)}
            style={{ width: 18, height: 18, accentColor: acc.accent }} />
          <span style={{ fontSize: FONT.base.size, fontWeight: 600, color: T.text }}>Déjà payé / pas de facture à venir</span>
        </label>
        <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 8 }}>
          {dejaPaye
            ? "Coût définitif (prix verrouillés) — n'apparaîtra pas dans le rapprochement de factures."
            : "En attente d'une facture fournisseur — le coût sera confirmé au rapprochement."}
        </div>
      </div>

      {/* Ventilation chantier */}
      <div style={card}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
          <input type="checkbox" checked={repartir} onChange={e => setRepartir(e.target.checked)}
            style={{ width: 18, height: 18, accentColor: acc.accent }} />
          <span style={{ fontSize: FONT.base.size, fontWeight: 600, color: T.text }}>Répartir sur plusieurs chantiers</span>
        </label>
        {!repartir && (
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 8 }}>
            Toutes les lignes → <strong style={{ color: acc.accent }}>{nomChantier(chantierDefaut) || "aucun chantier"}</strong>
          </div>
        )}
      </div>

      {/* Lignes */}
      <div style={labelStyle}>Articles ({form.lignes.length})</div>
      {form.lignes.map((l, i) => {
        const effCh = repartir ? l.chantier_id : chantierDefaut;
        return (
        <div key={i} style={card}>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input value={l.libelle} onChange={e => setLigne(i, { libelle: e.target.value })} placeholder="Désignation" style={{ ...inputStyle, flex: 1 }} />
            <button onClick={() => splitLigne(i)} title="Diviser pour répartir sur 2 chantiers" style={{ background: acc.bg10, border: `1px solid ${acc.border}`, borderRadius: RADIUS.md, width: 44, flexShrink: 0, color: acc.accent, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon as={Split} size={18} />
            </button>
            <button onClick={() => delLigne(i)} style={{ background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, borderRadius: RADIUS.md, width: 44, flexShrink: 0, color: SEMANTIC.danger.color, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon as={Trash2} size={18} />
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
            <input inputMode="decimal" value={l.quantite} onChange={e => setLigne(i, { quantite: e.target.value })} placeholder="Qté" style={inputStyle} />
            <input inputMode="decimal" value={l.prix_unitaire} onChange={e => setLigne(i, { prix_unitaire: e.target.value })} placeholder="PU €" style={inputStyle} />
            <input inputMode="decimal" value={l.prix_total} onChange={e => setLigne(i, { prix_total: e.target.value })} placeholder="Total €" style={inputStyle} />
          </div>
          {repartir && (
            <select value={l.chantier_id} onChange={e => setLigne(i, { chantier_id: e.target.value })} style={inputStyle}>
              <option value="">— Chantier de cette ligne —</option>
              {chantiers.map(c => <option key={c.id} value={c.id}>{c.nom || c.id}</option>)}
            </select>
          )}
          {lots.length > 0 && (() => {
            // Lot obligatoire dès que la ligne est rattachée à un chantier.
            const avecChantier = !!((repartir ? l.chantier_id : chantierDefaut) || null);
            return (
              <select value={l.lot_id} onChange={e => setLigne(i, { lot_id: e.target.value })}
                style={{ ...inputStyle, marginTop: repartir ? 8 : 0, borderColor: avecChantier && !l.lot_id ? SEMANTIC.danger.color : T.border }}>
                <option value="">{avecChantier ? "— Lot (obligatoire) —" : "— Lot —"}</option>
                {lots.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            );
          })()}
          <select value={natureSaisie(l.nature)} onChange={e => setLigne(i, { nature: e.target.value })} style={{ ...inputStyle, marginTop: 8 }}>
            {NATURES_COUT.map(n => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </div>
        );
      })}

      <button onClick={addLigne} style={{
        width: "100%", padding: "12px", borderRadius: RADIUS.md, cursor: "pointer",
        border: `1px dashed ${T.border}`, background: "transparent", color: T.textSub,
        fontFamily: "inherit", fontWeight: 600, fontSize: 14, marginBottom: SPACING.lg,
        display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
      }}>
        <Icon as={Plus} size={16} /> Ajouter une ligne
      </button>
      </>)}

      {saveErr && (
        <div style={{ ...card, background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>
          {saveErr}
        </div>
      )}

      <div style={{ marginBottom: 8, fontSize: FONT.sm.size, color: T.textSub, textAlign: "center" }}>
        {estAccuse
          ? (numCommande ? `Sera enregistrée comme commande « ${LIBELLE_BL_A_VENIR} »` : "Saisis le n° de commande de l'accusé")
          : estComplete
          ? <span style={{ color: SEMANTIC.success.color, fontWeight: 600 }}>✓ Commande complète</span>
          : "Sera enregistrée « à compléter » (chantier/prix/numéro manquants)"}
      </div>

      <button onClick={enregistrer} disabled={docMissing || saving} style={btnPrimary(docMissing || saving)}>
        {saving ? <Icon as={Loader2} size={20} className="spin" /> : <Icon as={Check} size={20} strokeWidth={2.5} />}
        {saving ? "Enregistrement…" : "Enregistrer"}
      </button>

      {detail && <DetailModale commande={detail} chantiers={chantiers} lots={lots} T={T} acc={acc} onClose={() => setDetail(null)} onSaved={loadRecents} />}
      <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
    </div>
  );
}
