import React, { useState, useEffect } from "react";
import { FONT, SPACING, SEMANTIC, getBranchAccent, LOGO_RENO_H } from "../constants";
import { buildEncoursDocHTML } from "./encoursDoc";
import { Icon } from "../ui";
import {
  Loader2, ChevronDown, ChevronRight, Printer, Landmark, Users, CalendarClock, CalendarDays, CalendarRange,
  AlertTriangle, RefreshCw, Search, X, Inbox, HelpCircle, ShoppingCart,
} from "lucide-react";
import VueAchatsParMois from "./VueAchatsParMois";
import BoutonAfficherSuivants from "./BoutonAfficherSuivants";
import { MobileHero, MobileTabs, MobileEmptyState, Pill, CARD_SHADOW } from "../mobileUI";
import { useIsMobile } from "../hooks";
import { chargerDonneesEncoursFournisseurs } from "./encoursFournisseursDonnees";
import {
  moisLabel, eur, EXPLICATION_ENCOURS, itemsEncoursFournisseurs, aPayerOf, regrouperEncoursParMois,
  fournisseursTriesDuMois, cleMoisCourant, chiffresMoisCourant, payeBanqueOf, noteBanqueEncours, EXPLICATION_BANQUE_ENCOURS,
  suiviBancaireEncours, repartirEncoursSuivi, moisAffichesEncours, estAnterieurAuSuivi, MENTION_ANTERIEUR_SUIVI,
} from "./encoursFournisseursPageV1.js";
import {
  syntheseEncours, fournisseursEncours, filtrerFournisseursEncours, compterFiltresEncours, trierFournisseursEncours,
  totalSelectionEncours, trancherListe, libelleSelectionPDF, positionMois,
  FILTRES_ENCOURS, LIBELLES_FILTRES_ENCOURS, TRIS_ENCOURS, LIBELLES_TRIS_ENCOURS, POSITIONS_MOIS, TAILLE_TRANCHE_ENCOURS,
} from "./encoursFournisseursAccueil.js";
import { STATUTS_PAIEMENT } from "./facturesPayees.js";

// Trois lectures des mêmes achats : par fournisseur (tous mois d'échéance
// confondus), par échéance de paiement (trésorerie) ou par mois d'achat
// (coûts et marges). Le dernier choix est mémorisé sur l'appareil.
const CLE_VUE = "encours.vue";
const VUES = ["fournisseur", "echeance", "achat"];
const lireVue = () => { try { const v = localStorage.getItem(CLE_VUE); return VUES.includes(v) ? v : "fournisseur"; } catch { return "fournisseur"; } };

const dateFR = (iso) => { const d = iso ? new Date(iso + "T00:00:00") : null; return d && !isNaN(d.getTime()) ? d.toLocaleDateString("fr-FR") : ""; };
const docLabel = (d) => {
  if (d.kind === "fact") return `Facture${d.numero ? " n° " + d.numero : ""}`;
  const type = d.type === "bl" ? "BL" : d.type === "ticket" ? "Ticket" : "Bon de commande";
  return `${type}${d.numero ? " n° " + d.numero : ""}`;
};
const s = (n) => (n > 1 ? "s" : "");

// Lecture et calcul : encoursFournisseursDonnees.js et encoursFournisseursPageV1.mjs
// (partagés avec le bloc du jour « Administratif fournisseurs », le PDF et le
// mail du vendredi). Présentation (bandeau, vue par fournisseur, filtres, tri,
// tranches) : encoursFournisseursAccueil.mjs, qui ne fait que ranger et
// additionner les « À payer » déjà calculés.

// Suivi des dépenses par fournisseur et par mois.
// Sources (sans double comptage) :
//  - factures (facture fournisseur mensuelle) — considérées "à payer"
//  - commandes NON rattachées à une facture (facture_id vide) : comptant/30j/BL
//    en attente. Celles rattachées à une facture sont comptées via la facture.
// "Payé" = commande réglée comptant (statut_facturation='facture'). Le reste = à payer.
// Tâche 11 banque-et-factures : facture de chantier liée à des débits (page
// Banque) = « payée par la banque » (facturesPayees.mjs, même statut et même
// texte que Rapprochement factures et la page Banque) ; la part payée sort du
// « à payer ».
//
// Présentation (demande de François du 05/12/2026) : bandeau MobileHero avec
// l'encours total et ses parts (un clic = le filtre du même nom), vues en
// pastilles, fournisseurs en tableau sur ordinateur et en cartes sur
// téléphone, détail dépliable avec les documents. Mêmes données, mêmes
// calculs, même PDF.
//
// Échéances antérieures au suivi bancaire (décision de François du
// 05/12/2026) : les « à payer » dont l'échéance est entièrement avant le début
// du suivi bancaire et sans paiement bancaire lié ne sont pas comptés dans
// l'encours (règle unique : estAnterieurAuSuivi / repartirEncoursSuivi,
// partagée avec le PDF et le mail). Ils restent visibles : case grise
// « Avant le <date> — paiement non vérifié » avec leur montant ; un clic les
// affiche (en gris, « antérieur au suivi bancaire — non vérifié ») ou les
// masque dans la liste. Masqués par défaut.
export default function PageEncoursFournisseurs({ T, branch = "renovation" }) {
  const acc = getBranchAccent(branch);
  const isMobile = useIsMobile();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);        // { mois, fournisseur, montant, paye }
  // Lecture en échec : message explicite, jamais « 0 € » ni « Aucune dépense »
  // (une impossibilité doit rester visible — CLAUDE.md).
  const [erreur, setErreur] = useState(null);
  const [noteBanque, setNoteBanque] = useState(null); // paiements bancaires non pris en compte
  const [debutSuivi, setDebutSuivi] = useState(null); // date de début du suivi bancaire (lecture brute)
  const [afficherAnterieurs, setAfficherAnterieurs] = useState(false); // échéances antérieures au suivi : masquées par défaut
  const [essai, setEssai] = useState(0);
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState(FILTRES_ENCOURS.A_PAYER);
  const [tri, setTri] = useState(TRIS_ENCOURS.MONTANT);
  const [nbAffiches, setNbAffiches] = useState(TAILLE_TRANCHE_ENCOURS);
  const [ouverts, setOuverts] = useState({});     // { [mois]: true } — mois déplié
  const [fournOuverts, setFournOuverts] = useState({}); // { [fournisseur]: true }
  const [vue, setVue] = useState(lireVue);         // "fournisseur" | "echeance" | "achat"
  const choisirVue = (v) => { setVue(v); try { localStorage.setItem(CLE_VUE, v); } catch { /* navigation privée */ } };

  useEffect(() => {
    (async () => {
      setLoading(true);
      setErreur(null);
      let donnees;
      try {
        donnees = await chargerDonneesEncoursFournisseurs();
      } catch (e) {
        donnees = { erreur: e?.message || String(e) };
      }
      if (donnees?.erreur) {
        setItems([]);
        setErreur(donnees.erreur);
      } else {
        setItems(itemsEncoursFournisseurs(donnees));
        setNoteBanque(noteBanqueEncours(donnees.banque));
        setDebutSuivi(donnees.debutSuivi ?? { valeur: null, erreur: "date de début du suivi bancaire non lue" });
      }
      setLoading(false);
    })();
  }, [essai]);

  // Nouvelle recherche ou nouveau filtre : on repart de la première tranche.
  useEffect(() => { setNbAffiches(TAILLE_TRANCHE_ENCOURS); }, [recherche, filtre, tri, vue]);

  const cleMois = cleMoisCourant(new Date());
  // Bandeau : TOUS les fournisseurs (jamais une tranche ni un filtre).
  const tout = regrouperEncoursParMois(items);
  const ceMoisTout = chiffresMoisCourant(tout.moisMap, cleMois);
  // Échéances antérieures au suivi bancaire : non comptées (règle partagée).
  const suivi = suiviBancaireEncours(debutSuivi);
  const synthese = syntheseEncours({ moisList: tout.moisList, moisCourant: cleMois, suivi });
  const fournisseursTous = fournisseursEncours(tout.moisList, cleMois, suivi);

  // Sélection : recherche (+ filtre rapide dans la vue « Par fournisseur »).
  const parFournisseur = vue === "fournisseur";
  const fournSelection = trierFournisseursEncours(
    filtrerFournisseursEncours(fournisseursTous, { filtre: parFournisseur ? filtre : FILTRES_ENCOURS.TOUS, texte: recherche }), tri);
  const comptes = compterFiltresEncours(fournisseursTous, recherche);
  // PDF et vue par échéance : le filtre « À payer » (par défaut) ne retire que
  // des fournisseurs sans montant à payer ; il n'est pas appliqué, pour que le
  // PDF par défaut reste celui de tous les fournisseurs, comme avant.
  const filtreSelection = parFournisseur && filtre !== FILTRES_ENCOURS.A_PAYER ? filtre : FILTRES_ENCOURS.TOUS;
  const nomsSelection = new Set(filtrerFournisseursEncours(fournisseursTous, { filtre: filtreSelection, texte: recherche }).map(f => f.nom));
  const selectionActive = nomsSelection.size !== fournisseursTous.length;
  const filtered = selectionActive ? items.filter(i => nomsSelection.has(i.fournisseur)) : items;

  // Agrégation mois -> fournisseur de la sélection (encoursFournisseursPageV1.mjs) : vue par échéance et PDF.
  const { moisMap, moisList } = regrouperEncoursParMois(filtered);
  // Même répartition « comptée / antérieure au suivi » que le bandeau et le mail ;
  // mois entièrement antérieurs masqués tant qu'on ne demande pas à les voir.
  const repSel = repartirEncoursSuivi(moisList, suivi);
  const moisVisibles = moisAffichesEncours(moisList, repSel, { afficherAnterieurs });
  // Carte « ce mois » du PDF : l'échéance / le paiement du mois calendaire en cours, pour la sélection.
  const ceMois = chiffresMoisCourant(moisMap, cleMoisCourant(new Date()));
  const moisCourantLabel = ceMois.libelle;
  const aPayerMoisCourant = ceMois.aPayer;
  const payeMoisCourant = ceMois.paye;

  const page = {
    flex: 1, minHeight: 0, overflowY: "auto", background: T.bg, color: T.text,
    fontFamily: "inherit", boxSizing: "border-box", margin: "0 auto", maxWidth: 1240, width: "100%",
    padding: isMobile ? "14px 12px" : "28px 32px", paddingBottom: isMobile ? 150 : 96,
  };
  const card = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: CARD_SHADOW, marginBottom: SPACING.sm };
  const mono = { fontFamily: "'DM Mono', monospace" };
  const boutonOutil = {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, padding: "0 14px",
    borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text,
    fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", boxShadow: CARD_SHADOW,
  };

  const toggle = (m) => setOuverts(o => ({ ...o, [m]: !o[m] }));
  const toggleFourn = (n) => setFournOuverts(o => ({ ...o, [n]: !o[n] }));

  // PDF au gabarit Profero (encoursDoc.js) : mêmes montants qu'à l'écran,
  // le module ne fait que la mise en page. Exporte la sélection affichée.
  const exporterPDF = async () => {
    // Fenêtre ouverte SYNCHRONEMENT dans le geste du clic : après un await,
    // Safari (et Chrome en mode strict) la bloquerait.
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) { alert("La fenêtre d'impression a été bloquée. Autorise les popups pour ce site."); return; }
    // Échéances antérieures au suivi bancaire : comme à l'écran (masquées par
    // défaut ; affichées, elles sont marquées et non comptées).
    const mois = moisVisibles.map(g => {
      const r = repSel.parMois.get(g.mois);
      const fourns = [...g.parFourn.values()]
        .filter(pf => afficherAnterieurs || !estAnterieurAuSuivi(g.mois, pf, suivi))
        .sort((a, b) => aPayerOf(b) - aPayerOf(a));
      return {
      label: moisLabel(g.mois),
      nbFournisseurs: fourns.length,
      aPayer: r.aPayerCompte, paye: g.paye, total: g.total - r.aPayerAnterieur,
      mention: r.aPayerAnterieur > 0 ? `dont ${eur(r.aPayerAnterieur)} € ${MENTION_ANTERIEUR_SUIVI}, non comptés` : "",
      fournisseurs: fourns
        .map(pf => {
          const ant = estAnterieurAuSuivi(g.mois, pf, suivi);
          const aP = ant ? 0 : aPayerOf(pf);
          return ({
          nom: pf.nom, saisi: pf.saisi, facture: pf.facture, paye: pf.paye, payeBanque: payeBanqueOf(pf), aPayer: aP, total: aP + pf.paye + payeBanqueOf(pf),
          mention: ant ? `${MENTION_ANTERIEUR_SUIVI} : ${eur(aPayerOf(pf))} € non comptés` : "",
          // Documents dans le même ordre et avec les mêmes libellés qu'à l'écran.
          docs: [...pf.docs].sort((a, b) => (a.date || "").localeCompare(b.date || "")).map(d => ({
            libelle: docLabel(d), date: dateFR(d.date), montant: d.montant,
            payeComptant: d.kind === "cmd" && !!d.paye,
            paiementBanque: d.kind === "fact" && d.paiementBanque ? d.paiementBanque.texte : "",
            bls: d.kind === "fact" ? (d.bls || []).map(b => ({ numero: b.bl_numero || "?", montant: b.montant_ht, ecart: b.statut === "ecart" })) : [],
          })),
          });
        }),
      };
    });
    const html = buildEncoursDocHTML({
      mois,
      moisCourant: { label: moisCourantLabel, aPayer: aPayerMoisCourant, paye: payeMoisCourant, total: aPayerMoisCourant + payeMoisCourant },
      noteAnterieurs: repSel.explication || repSel.note || "",
      filtreFournisseur: selectionActive ? libelleSelectionPDF([...nomsSelection].sort((a, b) => a.localeCompare(b)), fournisseursTous.length) : "",
      logoUrl: `${window.location.origin}${LOGO_RENO_H}`,
      dateGen: new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })
        + " à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    });
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.document.title = `EncoursFournisseurs-${new Date().toLocaleDateString("sv-SE")}`;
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
  };

  // ── Bandeau ──
  // Valeur d'une tuile : « … » pendant le chargement, « — » si la lecture a
  // échoué, jamais 0 € à la place d'un montant inconnu.
  const valeur = (montant, { nombre = false } = {}) => (loading ? "…" : erreur ? "—" : nombre ? String(montant) : `${eur(montant)} €`);
  const allerAuFiltre = (f) => {
    const actif = parFournisseur && filtre === f;
    choisirVue("fournisseur");
    setFiltre(actif ? FILTRES_ENCOURS.A_PAYER : f);
  };
  // Échéances antérieures au suivi : un clic les affiche ou les masque dans la liste.
  const basculerAnterieurs = () => {
    if (afficherAnterieurs) {
      setAfficherAnterieurs(false);
      if (filtre === FILTRES_ENCOURS.ANTERIEUR_SUIVI) setFiltre(FILTRES_ENCOURS.A_PAYER);
    } else {
      setAfficherAnterieurs(true);
      if (parFournisseur) setFiltre(FILTRES_ENCOURS.ANTERIEUR_SUIVI);
    }
  };
  const tuile = ({ cle, icon, couleur, label, montant, sous, filtreCible, nombre, action, actifForce, gris }) => {
    const actif = actifForce ?? (!!filtreCible && parFournisseur && filtre === filtreCible);
    const cliquable = (!!filtreCible || !!action) && !loading && !erreur;
    const Balise = cliquable ? "button" : "div";
    return (
      <Balise key={cle} type={cliquable ? "button" : undefined} aria-pressed={cliquable ? actif : undefined} data-encours-tuile={cle}
        onClick={cliquable ? (action || (() => allerAuFiltre(filtreCible))) : undefined}
        title={gris ? label : undefined}
        style={{
          display: "flex", flexDirection: "column", gap: 4, minWidth: 0, textAlign: "left", fontFamily: "inherit",
          background: gris ? (actif ? "rgba(160,166,180,0.28)" : "rgba(160,166,180,0.16)") : actif ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
          border: `1px solid ${actif ? couleur : "rgba(255,255,255,0.12)"}`, borderRadius: 13, padding: "10px 12px",
          minHeight: 44, cursor: cliquable ? "pointer" : "default", boxShadow: actif ? `0 0 0 1px ${couleur}` : "none",
        }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          <Icon as={icon} size={14} style={{ color: couleur, flexShrink: 0 }} />
          <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: "rgba(255,255,255,0.65)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: gris ? "normal" : "nowrap", lineHeight: 1.25 }}>{label}</span>
        </div>
        <div style={{ fontSize: 20, fontWeight: 800, color: gris ? "rgba(255,255,255,0.6)" : "#fff", letterSpacing: -0.4, lineHeight: 1.1, whiteSpace: "nowrap" }}>{valeur(montant, { nombre })}</div>
        {sous && <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.6)", lineHeight: 1.3 }}>{loading ? "chargement…" : erreur ? "lecture impossible" : sous}</div>}
      </Balise>
    );
  };
  const tuiles = [
    // Même chiffre que la carte « À payer · <mois> » d'avant, le bloc du jour et le mail du vendredi.
    tuile({ cle: "ce_mois", icon: CalendarDays, couleur: "#fbbf24", label: `À payer · ${ceMoisTout.libelle}`, montant: ceMoisTout.aPayer,
      sous: "échéance ce mois-ci, comme le mail du vendredi", filtreCible: FILTRES_ENCOURS.CE_MOIS }),
    // Suivi bancaire lisible : la case grise des échéances antérieures (non
    // comptées) remplace « Échéance passée », qui ne revient que s'il y a un
    // retard depuis le début du suivi.
    ...(!loading && !erreur && suivi.mois && synthese.anterieurSuivi > 0 ? [tuile({ cle: "anterieur_suivi", icon: CalendarClock, couleur: "#a0a6b4", gris: true,
      label: synthese.libelleAnterieur, montant: synthese.anterieurSuivi, action: basculerAnterieurs, actifForce: afficherAnterieurs,
      sous: `non compté dans l'encours · ${afficherAnterieurs ? "affiché en gris dans la liste, toucher pour masquer" : "toucher pour l'afficher dans la liste"}` })] : []),
    ...(loading || erreur || !suivi.mois || synthese.echeancePassee > 0 ? [tuile({ cle: "echeance_passee", icon: CalendarClock, couleur: "#f87171", label: "Échéance passée", montant: synthese.echeancePassee,
      sous: suivi.mois ? `depuis le ${suivi.dateLisible}, aucun paiement bancaire lié` : noteBanque ? "mois précédents ; paiements bancaires non pris en compte" : "mois précédents, aucun paiement bancaire lié", filtreCible: FILTRES_ENCOURS.ECHEANCE_PASSEE })] : []),
    tuile({ cle: "a_venir", icon: CalendarRange, couleur: "#8ab0ff", label: "À venir", montant: synthese.aVenir,
      sous: "échéance les mois suivants", filtreCible: FILTRES_ENCOURS.A_VENIR }),
    ...(synthese.sansDate > 0 && !loading && !erreur ? [tuile({ cle: "sans_date", icon: HelpCircle, couleur: "#fda4af", label: "Sans date d'échéance", montant: synthese.sansDate,
      sous: "documents sans date : échéance inconnue", filtreCible: FILTRES_ENCOURS.SANS_DATE })] : []),
    tuile({ cle: "fournisseurs", icon: Users, couleur: "#c4b5fd", label: "Fournisseurs à payer", montant: synthese.nbFournisseursAPayer, nombre: true,
      sous: `${synthese.nbFacturesAPayer} facture${s(synthese.nbFacturesAPayer)} · ${synthese.nbBonsAPayer} BL ou bon${s(synthese.nbBonsAPayer)} non facturé${s(synthese.nbBonsAPayer)}`, filtreCible: FILTRES_ENCOURS.A_PAYER }),
    // Carte existante « Payé comptant · <mois> » (même chiffre).
    tuile({ cle: "paye_comptant", icon: ShoppingCart, couleur: "#4ade80", label: `Payé comptant · ${ceMoisTout.libelle}`, montant: ceMoisTout.paye,
      sous: "tickets et achats réglés sur place" }),
  ];
  const boutonPDF = (onPDF) => onPDF && (
    <button onClick={onPDF} title="Exporter en PDF" data-encours-pdf style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, padding: "0 16px",
      borderRadius: 13, flexShrink: 0, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.22)", color: "#fff",
      fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", width: isMobile ? "100%" : undefined,
    }}>
      <Icon as={Printer} size={16} /> Exporter en PDF
    </button>
  );
  const onglets = [
    { id: "fournisseur", label: "Par fournisseur", icon: Users, count: loading || erreur ? null : synthese.nbFournisseurs },
    { id: "echeance", label: "Par échéance de paiement", icon: CalendarDays, count: loading || erreur ? null : synthese.nbMois - (afficherAnterieurs ? 0 : synthese.nbMoisAnterieurs) },
    { id: "achat", label: "Par mois d'achat", icon: ShoppingCart },
  ];
  const ongletsVues = (
    <div data-encours-vues aria-label="Regroupement" style={{ marginBottom: SPACING.md }}>
      <MobileTabs tabs={onglets} value={vue} onChange={choisirVue} accent={acc.accent} onAccent={acc.onAccent} T={T} />
    </div>
  );

  // En-tête commun aux trois vues : bandeau (titre, sous-titre, PDF) puis
  // pastilles de regroupement. `chiffres` : bandeau de l'encours (vues par
  // fournisseur et par échéance) ; la vue par mois d'achat garde ses cartes.
  const entete = ({ sousTitre, onPDF, chiffres = false }) => (
    <>
      <div style={{ marginBottom: 16 }}>
        <MobileHero accent={acc.accent}
          eyebrow={<span style={{ textTransform: "none" }}>Ce que l'entreprise doit à ses fournisseurs de chantier · montants HT</span>}
          title="Encours fournisseurs"
          right={isMobile ? null : boutonPDF(onPDF)}>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", marginTop: 4, lineHeight: 1.4 }}>{sousTitre}</div>
          {chiffres && (
            <>
              <div data-encours-total style={{ marginTop: 16, display: "flex", alignItems: isMobile ? "flex-start" : "baseline", flexDirection: isMobile ? "column" : "row", gap: isMobile ? 2 : 12 }}>
                <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: "rgba(255,255,255,0.65)" }}>Encours total à payer</span>
                <span style={{ fontSize: isMobile ? 30 : 34, fontWeight: 800, color: "#fff", letterSpacing: -0.6, lineHeight: 1.1, whiteSpace: "nowrap" }}>
                  {loading ? "…" : erreur ? "—" : `${eur(synthese.aPayer)} € HT`}
                </span>
                {!loading && !erreur && <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.6)" }}>
                  somme des « À payer » de tous les mois d'échéance{synthese.explicationAnterieur ? `, ${synthese.explicationAnterieur}` : ""}{noteBanque ? ", sans déduire les paiements bancaires" : ""}
                </span>}
                {erreur && <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.75)" }}>lecture impossible, montant inconnu</span>}
              </div>
              <div data-encours-chiffres style={{ marginTop: 14, display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : `repeat(${tuiles.length}, minmax(0, 1fr))`, gap: 10 }}>
                {tuiles}
              </div>
              {!loading && !erreur && (
                <div data-encours-banque={noteBanque ? "non-prise-en-compte" : "prise-en-compte"} style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, lineHeight: 1.4, color: noteBanque ? "#fcd34d" : "rgba(255,255,255,0.6)" }}>
                  <Icon as={Landmark} size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{noteBanque || EXPLICATION_BANQUE_ENCOURS}</span>
                </div>
              )}
              {!loading && !erreur && synthese.noteSuivi && (
                <div data-encours-suivi-illisible style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, lineHeight: 1.4, color: "#fcd34d" }}>
                  <Icon as={AlertTriangle} size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{synthese.noteSuivi}</span>
                </div>
              )}
            </>
          )}
          {isMobile && onPDF && <div style={{ marginTop: 14 }}>{boutonPDF(onPDF)}</div>}
        </MobileHero>
      </div>
      {ongletsVues}
    </>
  );

  if (vue === "achat") {
    return (
      <div style={page}>
        <VueAchatsParMois T={T} acc={acc} entete={entete} />
        <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
      </div>
    );
  }

  const sousTitreVue = parFournisseur
    ? "Chaque fournisseur avec son « à payer », tous mois d'échéance confondus (échéance selon le mode de paiement de chaque fournisseur)"
    : EXPLICATION_ENCOURS;

  // Lecture en échec : bandeau à « — », ni liste, ni PDF — un état inconnu ne
  // doit pas ressembler à « 0 € à payer » ou à « Aucune dépense enregistrée ».
  if (!loading && erreur) {
    return (
      <div style={page}>
        {entete({ sousTitre: EXPLICATION_ENCOURS, onPDF: null, chiffres: true })}
        <div role="alert" data-encours-erreur style={{ ...card, padding: "18px 20px", borderColor: SEMANTIC.danger.border, borderLeft: `3px solid ${SEMANTIC.danger.color}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, color: SEMANTIC.danger.color, marginBottom: 6 }}>
            <Icon as={AlertTriangle} size={18} /> L'encours fournisseurs n'a pas pu être lu.
          </div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: 12 }}>
            Ce n'est pas un encours vide : les montants ne sont pas affichés tant que la lecture n'a pas réussi, pour ne pas montrer de chiffre faux. Détail : {erreur}
          </div>
          <button onClick={() => setEssai(n => n + 1)} style={boutonOutil}><Icon as={RefreshCw} size={15} /> Réessayer</button>
        </div>
      </div>
    );
  }

  // ── Barre d'outils : recherche, filtres rapides, tri ──
  const q = recherche.trim();
  const filtresActifs = !!q || (parFournisseur && filtre !== FILTRES_ENCOURS.TOUS && filtre !== FILTRES_ENCOURS.A_PAYER);
  const effacerFiltres = () => { setRecherche(""); setFiltre(FILTRES_ENCOURS.TOUS); };
  const champRecherche = (
    <div style={{ position: "relative", flex: 1, minWidth: isMobile ? 0 : 260 }}>
      <Icon as={Search} size={16} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textMuted, pointerEvents: "none" }} />
      <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Rechercher un fournisseur" aria-label="Rechercher un fournisseur" data-encours-recherche
        style={{ width: "100%", boxSizing: "border-box", height: 44, padding: "0 12px", paddingLeft: 36, paddingRight: recherche ? 44 : 12,
          fontSize: isMobile ? 16 : 14, borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text,
          fontFamily: "inherit", outline: "none", boxShadow: CARD_SHADOW }} />
      {recherche && (
        <button onClick={() => setRecherche("")} aria-label="Effacer la recherche" style={{ position: "absolute", right: 2, top: 0, width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: "none", color: T.textSub, cursor: "pointer" }}>
          <Icon as={X} size={16} />
        </button>
      )}
    </div>
  );
  const choixTri = parFournisseur && (
    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: FONT.sm.size, color: T.textSub, fontWeight: 700, flexShrink: 0, width: isMobile ? "100%" : undefined }}>
      Trier par
      <select value={tri} onChange={e => setTri(e.target.value)} aria-label="Trier les fournisseurs" data-encours-tri
        style={{ flex: isMobile ? 1 : undefined, height: 44, padding: "0 10px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: isMobile ? 16 : 14, boxShadow: CARD_SHADOW }}>
        {Object.values(TRIS_ENCOURS).map(t => <option key={t} value={t}>{LIBELLES_TRIS_ENCOURS[t]}</option>)}
      </select>
    </label>
  );
  const libelleFiltre = (f) => (f === FILTRES_ENCOURS.CE_MOIS ? `À payer en ${ceMoisTout.libelle}`
    : f === FILTRES_ENCOURS.ANTERIEUR_SUIVI && synthese.libelleAnterieur ? synthese.libelleAnterieur : LIBELLES_FILTRES_ENCOURS[f]);
  // Pastilles affichées seulement quand elles ont un sens : « Sans date » et
  // « Avant le … — paiement non vérifié » s'il y a des montants ; « Échéance
  // passée » s'il y a un retard depuis le début du suivi (ou suivi illisible).
  const pastilleVisible = (f) => {
    if (filtre === f) return true;
    if (f === FILTRES_ENCOURS.SANS_DATE || f === FILTRES_ENCOURS.ANTERIEUR_SUIVI) return comptes[f] > 0;
    if (f === FILTRES_ENCOURS.ECHEANCE_PASSEE) return !suivi.mois || comptes[f] > 0;
    return true;
  };
  const choisirFiltre = (f) => {
    setFiltre(f);
    if (f === FILTRES_ENCOURS.ANTERIEUR_SUIVI) setAfficherAnterieurs(true);
  };
  const pastillesFiltres = parFournisseur && (
    <div data-encours-filtres style={{ display: "flex", gap: 6, flexWrap: isMobile ? "nowrap" : "wrap", overflowX: isMobile ? "auto" : "visible", WebkitOverflowScrolling: "touch", paddingBottom: 2 }}>
      {Object.values(FILTRES_ENCOURS).filter(pastilleVisible).map(f => {
        const sel = filtre === f;
        return (
          <button key={f} type="button" aria-pressed={sel} data-encours-filtre={f} onClick={() => choisirFiltre(f)} style={{
            flex: "0 0 auto", display: "inline-flex", alignItems: "center", gap: 6, minHeight: 40, padding: "0 13px", borderRadius: 999,
            fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
            background: sel ? acc.bg10 : T.surface, color: sel ? acc.accent : T.textSub,
            border: `1px solid ${sel ? acc.accent : T.border}`,
          }}>
            {libelleFiltre(f)}{!loading && <span style={{ fontSize: 11.5, fontWeight: 800, opacity: 0.85 }}>· {comptes[f]}</span>}
          </button>
        );
      })}
    </div>
  );
  const barreOutils = (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: SPACING.md }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexDirection: isMobile ? "column" : "row" }}>
        {isMobile ? <div style={{ width: "100%" }}>{champRecherche}</div> : champRecherche}
        {choixTri}
      </div>
      {pastillesFiltres}
    </div>
  );

  // ── Détail d'un fournisseur pour un mois : documents (mêmes libellés et mentions qu'avant) ──
  const etatDocument = (d, aFacture, anterieur = false) => {
    if (anterieur && !(d.kind === "cmd" && d.paye)) return <span style={{ fontSize: 11, fontWeight: 700, color: T.textMuted }}>paiement non vérifié</span>;
    if (d.kind === "cmd" && d.paye) return <span style={{ fontSize: 11, fontWeight: 800, color: SEMANTIC.success.color }}>payé comptant</span>;
    if (d.kind === "cmd") return <span style={{ fontSize: 11, fontWeight: 700, color: T.textSub }} title={aFacture ? "La facture du mois fait foi pour le montant à payer" : undefined}>{aFacture ? "en attente de facture · la facture du mois fait foi" : "en attente de facture"}</span>;
    if (!d.paiementBanque) return <span style={{ fontSize: 11, fontWeight: 800, color: SEMANTIC.warning.color }}>à payer</span>;
    return null;
  };
  const listeDocuments = (docs, aFacture, anterieur = false) => (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {[...docs].sort((a, b) => (a.date || "").localeCompare(b.date || "")).map((d, i) => (
        <div key={i} data-encours-document={d.kind} style={{ padding: "6px 0", borderTop: i ? `1px dashed ${T.border}` : "none" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text }}>{docLabel(d)}</span>
            {d.date ? <span style={{ fontSize: FONT.xs.size, color: T.textMuted }}>du {dateFR(d.date)}</span> : <span style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>sans date</span>}
            {etatDocument(d, aFacture, anterieur)}
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: FONT.sm.size, fontWeight: 700, ...mono, color: T.text, whiteSpace: "nowrap" }}>{eur(d.montant)} €</span>
          </div>
          {d.kind === "fact" && d.paiementBanque && (
            <div data-paiement-banque={d.paiementBanque.statut} title={EXPLICATION_BANQUE_ENCOURS} style={{ paddingLeft: 2, marginTop: 2, fontSize: FONT.xs.size, lineHeight: 1.35,
              color: d.paiementBanque.statut === STATUTS_PAIEMENT.PAYEE ? SEMANTIC.success.color : SEMANTIC.warning.color }}>
              <Icon as={Landmark} size={11} style={{ marginRight: 4, verticalAlign: -1 }} />{d.paiementBanque.texte}
              {d.paiementBanque.statut === STATUTS_PAIEMENT.PARTIELLE && d.paiementBanque.resteHt > 0 ? ` — reste dans l'encours : ${eur(d.paiementBanque.resteHt)} € HT` : ""}
            </div>
          )}
          {d.kind === "fact" && (d.bls || []).length > 0 && (
            <div style={{ paddingLeft: 12, marginTop: 2, borderLeft: `2px solid ${T.border}` }}>
              {d.bls.map((b, j) => (
                <div key={j} style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "1px 0" }}>
                  <span style={{ fontSize: FONT.xs.size, color: T.textMuted }}>BL n° {b.bl_numero || "?"}</span>
                  {b.statut === "ecart" && <span style={{ fontSize: 10, fontWeight: 800, color: SEMANTIC.warning.color }}>écart</span>}
                  <span style={{ flex: 1 }} />
                  <span style={{ fontSize: FONT.xs.size, ...mono, color: T.textMuted }}>{b.montant_ht != null ? `${eur(b.montant_ht)} €` : "—"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
  // Ligne « Saisi · Facturé · Payé · Payé par la banque » + écart facture − saisi (mentions existantes).
  const lignesMontants = (pf, pb) => {
    const parts = [];
    if (pf.saisi > 0) parts.push(`Saisi ${eur(pf.saisi)} €`);
    if (pf.facture > 0) parts.push(`Facturé ${eur(pf.facture)} €`);
    if (pf.paye > 0) parts.push(`Payé ${eur(pf.paye)} €`);
    if (pb > 0) parts.push(`Payé par la banque ${eur(pb)} €`);
    const ecart = (pf.facture > 0 && pf.saisi > 0) ? (pf.facture - pf.saisi) : null;
    return (
      <>
        {parts.length > 0 && <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>{parts.join("  ·  ")}</div>}
        {ecart != null && (
          <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: Math.abs(ecart) < 1 ? SEMANTIC.success.color : SEMANTIC.warning.color }}>
            écart facture − saisi : {ecart > 0 ? "+" : ""}{eur(ecart)} €
          </div>
        )}
      </>
    );
  };
  const tonPosition = (p) => (p === POSITIONS_MOIS.ANTERIEUR_SUIVI ? T.textMuted : p === POSITIONS_MOIS.PASSEE ? SEMANTIC.danger.color : p === POSITIONS_MOIS.COURANT ? SEMANTIC.warning.color : p === POSITIONS_MOIS.A_VENIR ? SEMANTIC.info.color : T.textSub);
  const libellePosition = (p) => (p === POSITIONS_MOIS.ANTERIEUR_SUIVI ? MENTION_ANTERIEUR_SUIVI : p === POSITIONS_MOIS.PASSEE ? "échéance passée" : p === POSITIONS_MOIS.COURANT ? "ce mois-ci" : p === POSITIONS_MOIS.A_VENIR ? "à venir" : "échéance inconnue");
  // Montant antérieur au suivi bancaire affiché : gris, jamais présenté « à payer ».
  const montantAnterieur = (v) => (
    <span data-encours-montant-anterieur style={{ fontWeight: 700, ...mono, whiteSpace: "nowrap", color: T.textMuted }}>{eur(v)} € · non compté</span>
  );
  // Rappel (et bouton) des échéances antérieures au suivi, au-dessus des listes.
  const rappelAnterieurs = (montant, nbMois = 0) => (!suivi.mois || !(montant > 0) ? null : (
    <div data-encours-anterieurs={afficherAnterieurs ? "affiches" : "masques"} style={{ ...card, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 14px", borderLeft: `3px solid ${T.textMuted}`, color: T.textSub, fontSize: FONT.sm.size }}>
      <Icon as={CalendarClock} size={16} color={T.textMuted} />
      <span style={{ flex: "1 1 260px", lineHeight: 1.4 }}>
        <b>{synthese.libelleAnterieur}</b> : {eur(montant)} €{nbMois > 0 && !afficherAnterieurs ? ` (${nbMois} mois d'échéance)` : ""}, non comptés dans l'encours.{" "}
        {afficherAnterieurs ? `Affichés en gris, marqués « ${MENTION_ANTERIEUR_SUIVI} » ; les totaux ne les incluent pas.` : "Masqués dans la liste."}
      </span>
      <button type="button" onClick={basculerAnterieurs} aria-pressed={afficherAnterieurs} data-encours-bascule-anterieurs style={{ ...boutonOutil, minHeight: 40 }}>
        {afficherAnterieurs ? "Masquer" : "Afficher"}
      </button>
    </div>
  ));
  const montantAPayer = (aP, paye) => (
    <span style={{ fontWeight: 800, ...mono, whiteSpace: "nowrap", color: aP > 0 ? SEMANTIC.warning.color : paye > 0 ? SEMANTIC.success.color : T.textSub }}>
      {aP > 0 ? `${eur(aP)} €` : paye > 0 ? "payé" : "—"}
    </span>
  );

  // Détail déplié d'un fournisseur : ses mois d'échéance, du plus récent au plus ancien.
  // Échéances antérieures au suivi bancaire : masquées par défaut (montant rappelé), en gris une fois affichées.
  const detailFournisseur = (f) => {
    const anterieurs = f.mois.filter(m => m.position === POSITIONS_MOIS.ANTERIEUR_SUIVI);
    const moisDetail = afficherAnterieurs ? f.mois : f.mois.filter(m => m.position !== POSITIONS_MOIS.ANTERIEUR_SUIVI);
    return (
    <div data-encours-detail style={{ display: "flex", flexDirection: "column", gap: 10, padding: isMobile ? "4px 14px 14px" : "4px 18px 16px 52px" }}>
      {moisDetail.map(m => {
        const ant = m.position === POSITIONS_MOIS.ANTERIEUR_SUIVI;
        return (
        <div key={m.mois} data-encours-mois-anterieur={ant ? "" : undefined} style={{ background: T.card || T.bg, border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", opacity: ant ? 0.75 : 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
            <span style={{ fontSize: FONT.sm.size, fontWeight: 800, color: ant ? T.textSub : T.text }}>Échéance : <span style={{ textTransform: "capitalize" }}>{m.libelle}</span></span>
            <Pill color={tonPosition(m.position)} style={{ fontSize: 11, padding: "3px 8px" }}>{libellePosition(m.position)}</Pill>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: FONT.xs.size, color: T.textSub, fontWeight: 700 }}>{ant ? "Non vérifié" : "À payer"}</span>
            {ant ? montantAnterieur(m.aPayer) : montantAPayer(m.aPayer, m.paye + m.payeBanque)}
          </div>
          {lignesMontants(m, m.payeBanque)}
          <div style={{ marginTop: 6 }}>{listeDocuments(m.docs, m.facture > 0, ant)}</div>
        </div>
        );
      })}
      {!afficherAnterieurs && anterieurs.length > 0 && (
        <div data-encours-anterieurs-masques style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: FONT.xs.size + 1, color: T.textMuted }}>
          <span style={{ flex: 1 }}>
            {anterieurs.length} mois d'échéance avant le {suivi.dateLisible} masqué{s(anterieurs.length)} : {eur(f.anterieurSuivi)} € (paiement non vérifié, non compté dans l'encours)
          </span>
          <button type="button" onClick={basculerAnterieurs} style={{ ...boutonOutil, minHeight: 36, fontSize: 13 }}>Afficher</button>
        </div>
      )}
    </div>
    );
  };

  // ── Vue « Par fournisseur » ──
  const trancheF = trancherListe(fournSelection, nbAffiches);
  const totalSel = totalSelectionEncours(fournSelection);
  const resumeDocs = (f) => {
    const parts = [];
    if (f.nbFacturesAPayer) parts.push(`${f.nbFacturesAPayer} facture${s(f.nbFacturesAPayer)} à payer`);
    if (f.nbBonsAPayer) parts.push(`${f.nbBonsAPayer} BL ou bon${s(f.nbBonsAPayer)} non facturé${s(f.nbBonsAPayer)}`);
    if (!parts.length && f.nbDocumentsAnterieurs) parts.push(`${f.nbDocumentsAnterieurs} document${s(f.nbDocumentsAnterieurs)} avant le ${suivi.dateLisible} (non vérifié${s(f.nbDocumentsAnterieurs)})`);
    if (!parts.length) parts.push(`${f.nbDocuments} document${s(f.nbDocuments)}`);
    return parts.join(" · ");
  };
  const echeanceTexte = (f) => (f.plusAncienneEcheance ? `depuis ${moisLabel(f.plusAncienneEcheance)}` : f.prochaineEcheance ? moisLabel(f.prochaineEcheance) : f.sansDate > 0 ? "inconnue" : f.anterieurSuivi > 0 ? `avant le ${suivi.dateLisible}` : "—");
  const cellMontant = (v, couleur) => (v > 0
    ? <span style={{ ...mono, fontWeight: 700, color: couleur, whiteSpace: "nowrap" }}>{eur(v)} €</span>
    : <span style={{ color: T.textMuted }}>—</span>);
  // Colonnes de montants : « Échéance passée » seulement s'il y a un retard
  // depuis le début du suivi (ou suivi illisible) ; la colonne grise des
  // échéances antérieures seulement quand on les affiche.
  const colonnesMontants = [
    { cle: "a_payer", titre: "À payer", rendu: (f) => montantAPayer(f.aPayer, f.paye + f.payeBanque) },
    afficherAnterieurs && suivi.mois && synthese.anterieurSuivi > 0 && { cle: "anterieur_suivi", titre: synthese.libelleAnterieur, gris: true,
      rendu: (f) => (f.anterieurSuivi > 0 ? montantAnterieur(f.anterieurSuivi) : <span style={{ color: T.textMuted }}>—</span>) },
    (!suivi.mois || synthese.echeancePassee > 0) && { cle: "echeance_passee", titre: "Échéance passée", rendu: (f) => cellMontant(f.echeancePassee, SEMANTIC.danger.color) },
    { cle: "ce_mois", titre: `${ceMoisTout.libelle}`, rendu: (f) => cellMontant(f.echeanceMois, SEMANTIC.warning.color) },
    { cle: "a_venir", titre: "À venir", rendu: (f) => cellMontant(f.aVenir, SEMANTIC.info.color) },
  ].filter(Boolean);
  const enTetes = ["", "Fournisseur", ...colonnesMontants.map(c => c.titre), "Échéance", "Payé", ""];
  const nbCol = colonnesMontants.length;
  const tableauFournisseurs = (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size + 1, minWidth: 640 + 100 * nbCol }}>
        <thead>
          <tr style={{ textAlign: "left", color: T.textSub, background: T.card || T.bg }}>
            {enTetes.map((h, k) => (
              <th key={k} data-encours-colonne={k >= 2 && k < 2 + nbCol ? colonnesMontants[k - 2].cle : undefined} style={{ padding: "10px 12px", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", borderBottom: `1px solid ${T.border}`, textAlign: (k >= 2 && k < 2 + nbCol) || k === 3 + nbCol ? "right" : "left",
                whiteSpace: k >= 2 && k < 2 + nbCol && colonnesMontants[k - 2].gris ? "normal" : "nowrap", maxWidth: k >= 2 && k < 2 + nbCol && colonnesMontants[k - 2].gris ? 170 : undefined, color: k >= 2 && k < 2 + nbCol && colonnesMontants[k - 2].gris ? T.textMuted : undefined }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {trancheF.visibles.map(f => {
            const ouvert = !!fournOuverts[f.nom];
            const paye = f.paye + f.payeBanque;
            return (
              <React.Fragment key={f.nom}>
                <tr data-encours-fournisseur tabIndex={0} aria-expanded={ouvert} onClick={() => toggleFourn(f.nom)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleFourn(f.nom); } }}
                  style={{ borderBottom: ouvert ? "none" : `1px solid ${T.border}`, cursor: "pointer", background: ouvert ? acc.bg10 : "transparent" }}>
                  <td style={{ padding: "10px 4px 10px 14px", width: 24 }}><Icon as={ouvert ? ChevronDown : ChevronRight} size={16} color={T.textSub} /></td>
                  <td style={{ padding: "10px 12px", minWidth: 220 }}>
                    <div style={{ fontWeight: 700, color: T.text }}>{f.nom}</div>
                    <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>{resumeDocs(f)}</div>
                  </td>
                  {colonnesMontants.map(c => <td key={c.cle} style={{ padding: "10px 12px", textAlign: "right" }}>{c.rendu(f)}</td>)}
                  <td style={{ padding: "10px 12px", whiteSpace: "nowrap", color: f.plusAncienneEcheance ? SEMANTIC.danger.color : T.text, textTransform: "capitalize" }}>{echeanceTexte(f)}</td>
                  <td style={{ padding: "10px 12px", textAlign: "right" }}>{cellMontant(paye, SEMANTIC.success.color)}</td>
                  <td style={{ padding: "10px 14px 10px 4px", whiteSpace: "nowrap" }}>
                    {f.sansDate > 0 && <Pill color={T.textSub} style={{ fontSize: 11, padding: "3px 8px" }}>sans date : {eur(f.sansDate)} €</Pill>}
                  </td>
                </tr>
                {ouvert && (
                  <tr style={{ borderBottom: `1px solid ${T.border}`, background: acc.bg10 }}>
                    <td colSpan={enTetes.length} style={{ padding: 0 }}>{detailFournisseur(f)}</td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  const carteFournisseur = (f, i) => {
    const ouvert = !!fournOuverts[f.nom];
    const paye = f.paye + f.payeBanque;
    const parts = [
      afficherAnterieurs && f.anterieurSuivi > 0 && { t: `avant le ${suivi.dateLisible} (non vérifié, non compté) ${eur(f.anterieurSuivi)} €`, c: T.textMuted },
      f.echeancePassee > 0 && { t: `échéance passée ${eur(f.echeancePassee)} €`, c: SEMANTIC.danger.color },
      f.echeanceMois > 0 && { t: `${ceMoisTout.libelle} ${eur(f.echeanceMois)} €`, c: SEMANTIC.warning.color },
      f.aVenir > 0 && { t: `à venir ${eur(f.aVenir)} €`, c: SEMANTIC.info.color },
      f.sansDate > 0 && { t: `sans date ${eur(f.sansDate)} €`, c: T.textSub },
      paye > 0 && { t: `payé ${eur(paye)} €`, c: SEMANTIC.success.color },
    ].filter(Boolean);
    return (
      <div key={f.nom} style={{ borderTop: i ? `1px solid ${T.border}` : "none" }}>
        <div role="button" tabIndex={0} aria-expanded={ouvert} data-encours-fournisseur onClick={() => toggleFourn(f.nom)} onKeyDown={e => { if (e.key === "Enter") toggleFourn(f.nom); }}
          style={{ display: "flex", flexDirection: "column", gap: 4, padding: "12px 14px", minHeight: 56, cursor: "pointer", background: ouvert ? acc.bg10 : "transparent" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, minWidth: 0 }}>
            <Icon as={ouvert ? ChevronDown : ChevronRight} size={15} color={T.textSub} style={{ flexShrink: 0, alignSelf: "center" }} />
            <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 15, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.nom}</span>
            <span style={{ fontSize: 15, flexShrink: 0 }}>{montantAPayer(f.aPayer, paye)}</span>
          </div>
          <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, paddingLeft: 23 }}>{resumeDocs(f)}</div>
          {parts.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px", paddingLeft: 23, fontSize: FONT.xs.size + 1, fontWeight: 700 }}>
              {parts.map(p => <span key={p.t} style={{ color: p.c }}>{p.t}</span>)}
            </div>
          )}
        </div>
        {ouvert && detailFournisseur(f)}
      </div>
    );
  };

  // ── Vue « Par échéance de paiement » (lignes de mois de la page, restylées) ──
  const trancheM = trancherListe(moisVisibles, 12 * Math.max(1, Math.round(nbAffiches / TAILLE_TRANCHE_ENCOURS)));
  const vueEcheance = (
    <div data-encours-mois>
      {trancheM.visibles.map(g => {
        // Fournisseurs antérieurs au suivi : masqués par défaut, en gris une fois affichés.
        const r = repSel.parMois.get(g.mois);
        const fournTries = fournisseursTriesDuMois(g).filter(pf => afficherAnterieurs || !estAnterieurAuSuivi(g.mois, pf, suivi));
        const position = r.entierementAnterieur ? POSITIONS_MOIS.ANTERIEUR_SUIVI : positionMois(g.mois, cleMois);
        const ouvert = ouverts[g.mois] ?? (selectionActive && !!q); // déplié d'office si on cherche un fournisseur
        return (
          <div key={g.mois} style={{ ...card, overflow: "hidden", borderLeft: `3px solid ${tonPosition(position)}` }}>
            <button onClick={() => toggle(g.mois)} aria-expanded={ouvert} style={{
              width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", minHeight: 56,
              background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left",
            }}>
              <Icon as={ouvert ? ChevronDown : ChevronRight} size={16} color={T.textSub} />
              <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "8px 16px", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 160px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text, textTransform: "capitalize" }}>{moisLabel(g.mois)}</span>
                    <Pill color={tonPosition(position)} style={{ fontSize: 11, padding: "3px 8px" }}>{libellePosition(position)}</Pill>
                  </div>
                  <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, marginTop: 2 }}>
                    {fournTries.length} fournisseur{fournTries.length > 1 ? "s" : ""}
                  </div>
                </div>
                {/* À payer · Payé (comptant) · Total du mois = à payer + payé */}
                <div style={{ display: "flex", gap: isMobile ? 12 : 18, marginLeft: "auto", flexWrap: "wrap" }}>
                  {[
                    // À payer compté (hors antérieurs au suivi) ; antérieurs à part, en gris, non comptés.
                    { label: "À payer", val: r.aPayerCompte, color: SEMANTIC.warning.color },
                    ...(r.aPayerAnterieur > 0 ? [{ label: "Non vérifié (non compté)", val: r.aPayerAnterieur, color: T.textMuted }] : []),
                    { label: "Payé", val: g.paye, color: SEMANTIC.success.color },
                    // Payé par la banque : affiché seulement s'il y en a (tâche 11).
                    ...(g.payeBanque > 0 ? [{ label: "Payé banque", val: g.payeBanque, color: SEMANTIC.success.color }] : []),
                    { label: "Total", val: g.total - r.aPayerAnterieur, color: T.text },
                  ].map(st => (
                    <div key={st.label} style={{ textAlign: "right", minWidth: 70 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub }}>{st.label}</div>
                      <div style={{ fontSize: FONT.md.size, fontWeight: 800, whiteSpace: "nowrap", color: st.val > 0 ? st.color : T.textMuted }}>{eur(st.val)} €</div>
                    </div>
                  ))}
                </div>
              </div>
            </button>

            {ouvert && (
              <div style={{ borderTop: `1px solid ${T.border}` }}>
                {fournTries.map(pf => {
                  const pb = payeBanqueOf(pf);
                  const ant = estAnterieurAuSuivi(g.mois, pf, suivi);
                  return (
                    <div key={pf.nom} style={{ padding: isMobile ? "10px 14px" : "10px 16px 10px 42px", borderBottom: `1px solid ${T.border}`, opacity: ant ? 0.75 : 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: FONT.base.size, fontWeight: 700, color: ant ? T.textSub : T.text }}>{pf.nom}</div>
                          {ant && <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: T.textMuted }}>{MENTION_ANTERIEUR_SUIVI}</div>}
                          {lignesMontants(pf, pb)}
                        </div>
                        <div style={{ fontSize: FONT.base.size, minWidth: 96, textAlign: "right" }}>{ant ? montantAnterieur(aPayerOf(pf)) : montantAPayer(aPayerOf(pf), pf.paye + pb)}</div>
                      </div>
                      {pf.docs.length > 0 && (
                        <div style={{ marginTop: 6, paddingLeft: 12, borderLeft: `2px solid ${T.border}` }}>
                          {listeDocuments(pf.docs, pf.facture > 0, ant)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      <BoutonAfficherSuivants T={T} restants={trancheM.restants} onClick={() => setNbAffiches(n => n + TAILLE_TRANCHE_ENCOURS)} />
    </div>
  );

  // ── États de la liste : chargement, vide, aucun résultat ──
  const etatListe = loading ? (
    <div data-encours-chargement style={{ ...card, textAlign: "center", padding: 40, color: T.textSub }}>
      <Icon as={Loader2} size={24} className="spin" /> Chargement de l'encours…
    </div>
  ) : items.length === 0 ? (
    <div data-encours-vide style={card}>
      <MobileEmptyState icon={Inbox} title="Aucune dépense enregistrée." T={T}
        hint="Aucune facture de chantier ni commande fournisseur n'est enregistrée : il n'y a rien à payer ni rien de payé." />
    </div>
  ) : fournSelection.length === 0 ? (
    <div data-encours-aucun-resultat style={card}>
      <MobileEmptyState icon={Search} title={!q && filtre === FILTRES_ENCOURS.A_PAYER ? "Aucun fournisseur à payer." : "Aucun fournisseur ne correspond à ces filtres."} T={T}
        hint={!q && filtre === FILTRES_ENCOURS.A_PAYER ? "Tout l'encours est réglé. Les fournisseurs déjà payés restent visibles avec « Tous les fournisseurs »." : "L'encours total du bandeau, lui, compte tous les fournisseurs."} />
      <div style={{ display: "flex", justifyContent: "center", paddingBottom: 18 }}>
        <button onClick={effacerFiltres} style={boutonOutil}><Icon as={X} size={15} /> Afficher tous les fournisseurs</button>
      </div>
    </div>
  ) : null;

  return (
    <div style={page}>
      {entete({ sousTitre: sousTitreVue, onPDF: loading ? null : exporterPDF, chiffres: true })}
      {barreOutils}
      {!loading && items.length > 0 && (parFournisseur
        ? rappelAnterieurs(totalSelectionEncours(filtrerFournisseursEncours(fournisseursTous, { filtre: FILTRES_ENCOURS.TOUS, texte: recherche })).anterieur)
        : rappelAnterieurs(repSel.anterieur, repSel.nbMoisAnterieurs))}
      {etatListe || (
        <>
          {filtresActifs && (
            <div data-encours-selection style={{ fontSize: FONT.xs.size + 1, color: T.textSub, margin: "0 2px 8px" }}>
              Sélection : {totalSel.nb} fournisseur{s(totalSel.nb)} sur {fournisseursTous.length} · {eur(totalSel.aPayer)} € à payer
              {totalSel.anterieur > 0 ? `, hors ${eur(totalSel.anterieur)} € d'échéances avant le ${suivi.dateLisible} (paiement non vérifié${afficherAnterieurs ? ", affichés en gris" : ""})` : ""}
            </div>
          )}
          {parFournisseur ? (
            <div data-encours-liste-fournisseurs>
              {isMobile
                ? <div style={{ ...card, overflow: "hidden" }}>{trancheF.visibles.map(carteFournisseur)}</div>
                : <div style={{ ...card, overflow: "hidden", padding: 0 }}>{tableauFournisseurs}</div>}
              <div style={{ padding: "4px 4px 10px", fontSize: FONT.xs.size + 1, color: T.textSub }}>
                {trancheF.restants > 0
                  ? `${trancheF.visibles.length} fournisseurs affichés sur ${trancheF.total}`
                  : `${trancheF.total} fournisseur${s(trancheF.total)} affiché${s(trancheF.total)}`}
              </div>
              <BoutonAfficherSuivants T={T} restants={trancheF.restants} onClick={() => setNbAffiches(n => n + TAILLE_TRANCHE_ENCOURS)} />
            </div>
          ) : vueEcheance}
        </>
      )}
      <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
    </div>
  );
}
