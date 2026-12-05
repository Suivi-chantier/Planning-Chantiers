import React, { useState, useEffect, useMemo, useCallback } from "react";
import { FONT, SPACING, SEMANTIC, getBranchAccent } from "../constants";
import { Icon, Badge } from "../ui";
import { MobileHero, StatusDot, CARD_SHADOW } from "../mobileUI";
import { useIsMobile } from "../hooks";
import {
  Landmark, Loader2, RefreshCw, AlertTriangle, Paperclip, CircleAlert, CircleHelp, CircleCheck, ArrowDownLeft,
  ArrowUpRight, Check, X, Ban, Undo2, ListFilter, ChevronDown, ChevronUp, Plus, Settings2, History, Link2, Sparkles, EyeOff,
  Wallet, Search, Inbox, Info, ArrowRightLeft,
} from "lucide-react";
import { chargerBanque, chargerJustificatifs, chargerDebutSuivi } from "./banqueDonnees";
import { enregistrerDecision, annulerDecision, modifierRegle, ajouterRegle } from "./banqueJustificatifDonnees";
import { chargerLiens, chargerPieces, ajouterLien, supprimerLien, accepterEcartLien } from "./banqueLiaisonDonnees";
import { piecesDepuisDonnees, indexerLiens } from "./banqueLiaison.js";
import PanneauLiaisonBanque from "./PanneauLiaisonBanque.jsx";
import JustificatifsQonto from "./JustificatifsQonto.jsx";
import { nbPiecesQonto } from "../../supabase/functions/qonto-justificatif/qontoJustificatif.js";
import { chargerRefus, chargerFournisseursNoms, ignorerProposition } from "./banquePropositionsDonnees";
import {
  proposerLiaisons, lignesPourProposition, refusPourProposition, indexerRefus, texteResultat,
  NIVEAUX, debitsProposables,
} from "./banquePropositions.js";
import { appelerFonction } from "./ProfilNotifications";
import {
  enteteCompte, comptesEtMouvementsAffiches, filtrerMouvements, totauxSelection, comptesNonCouverts, libelleCategorie,
  periodeParDefaut, messageSynchro, dateMouvement, montantCts, euros, dateHeureLisible, jourParis,
  ETATS_SYNCHRO, MENTION_LIAISON, TAILLE_PAGE, tresorerieTotale, synchroGlobale, libellePeriode, eurosSigne,
} from "./banquePage.js";
import {
  classerMouvements, decisionAEnregistrer, regleAEnregistrer, lireDebutSuivi, dateSuiviLisible,
  ETATS, SOURCES, LIBELLES_ETATS, LIBELLES_CRITERES, CRITERES,
} from "./classementMouvements.js";

// « Banque » (projet banque-et-factures, tâches 4, 5, 8 et 9) — administrateurs
// seulement (décision de François du 02/12/2026). Comptes Qonto et Crédit
// Agricole relié à Qonto, état de leur synchronisation, mouvements filtrables,
// justificatif attendu ou non, liaison manuelle d'un débit à ses factures et
// tickets (tâche 8), propositions automatiques de liaison (tâche 9 :
// banquePropositions.mjs ; « Lier » passe par le circuit de la tâche 8,
// « Ignorer » écrit dans banque_propositions_ignorees ; rien n'est lié sans clic).
// Lecture : banqueDonnees.js ; écritures (décisions et règles SEULEMENT) :
// banqueJustificatifDonnees.js ; liens débit ↔ pièces : banqueLiaisonDonnees.js
// (jamais d'écriture sur une pièce ni un mouvement) ; règles : banquePage.mjs,
// classementMouvements.mjs et banqueLiaison.mjs (modules purs).
// « Voir le justificatif (Qonto) » (tâche 10, JustificatifsQonto.jsx) : pièces
// déjà déposées dans Qonto, lues à la demande par la fonction serveur
// qonto-justificatif (admins actifs), rien d'enregistré.
// Le bouton « Synchroniser maintenant » appelle la fonction serveur
// qonto-synchro avec la session (elle refuse tout appelant qui n'est pas admin actif).
// Aucun paiement, aucun virement, aucune écriture sur les mouvements.
//
// Mise en page (refonte du 04/12/2026, demande de François) : hero du
// Tableau de bord (MobileHero, kit partagé src/mobileUI.jsx) avec la
// trésorerie totale, l'état de synchro global et les chiffres clés de la
// période ; comptes en cartes compactes ; onglets en pastilles (style
// MobileTabs) ; actions de ligne compactes, le reste dans « Détails » ;
// mouvements en cartes sur téléphone (useIsMobile). Aucun calcul dans la
// page : tout vient de banquePage.mjs, classementMouvements.mjs et
// banquePropositions.mjs.

const dateFR = (iso) => { const j = jourParis(iso); return j ? `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}` : "date inconnue"; };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const FILTRES_VIDES = { compteId: "all", sens: "all", etat: "all", texte: "", montantMin: "", montantMax: "" };

// Aspect de chaque état du justificatif (badge partagé ../ui : Badge).
const ASPECT_ETAT = {
  [ETATS.A_JUSTIFIER]: { variant: "warning", icon: CircleAlert },
  [ETATS.A_CONFIRMER]: { variant: "info", icon: CircleHelp },
  [ETATS.NON_REQUIS]: { variant: "success", icon: Ban },
  [ETATS.JUSTIFIE_QONTO]: { variant: "success", icon: Paperclip },
  [ETATS.SANS_OBJET]: { variant: "neutral", icon: null },
  // Avant le début du suivi : gris neutre, ni « justifié » ni « rien à fournir ».
  [ETATS.AVANT_SUIVI]: { variant: "neutral", icon: History },
  // Pièces liées (tâche 8) : justifié au centime ou écart accepté ; partiel = reste affiché.
  [ETATS.JUSTIFIE]: { variant: "success", icon: Link2 },
  [ETATS.PARTIEL]: { variant: "warning", icon: Link2 },
};
// Onglet « Avec proposition » (tâche 9) : débits à justifier ou partiels pour
// lesquels une pièce est proposée. Ce n'est pas un état du justificatif.
const AVEC_PROPOSITION = "avec_proposition";
// Débits proposables (à justifier ou partiels) : debitsProposables de
// banquePropositions.mjs, la même sélection que Scanner un document.
const ASPECT_NIVEAU = { [NIVEAUX.SUR]: "success", [NIVEAUX.PROBABLE]: "info", [NIVEAUX.POSSIBLE]: "neutral" };
// Bouton « Proposition sûre / probable / possible » (accord au féminin).
const LIBELLES_NIVEAU = { [NIVEAUX.SUR]: "sûre", [NIVEAUX.PROBABLE]: "probable", [NIVEAUX.POSSIBLE]: "possible" };
const ONGLETS_ETAT = [
  ["all", "Tous les débits"],
  [ETATS.A_JUSTIFIER, "À justifier"],
  [ETATS.A_CONFIRMER, "À confirmer"],
  [AVEC_PROPOSITION, "Avec proposition"],
  [ETATS.PARTIEL, "Partiellement justifiés"],
  [ETATS.JUSTIFIE, "Justifiés"],
  [ETATS.NON_REQUIS, "Pas de justificatif attendu"],
  [ETATS.JUSTIFIE_QONTO, "Justifiés dans Qonto"],
  [ETATS.AVANT_SUIVI, "Avant le suivi"],
];


export default function PageBanque({ T, branch = "renovation" }) {
  const acc = getBranchAccent(branch);
  const [loading, setLoading] = useState(true);
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [justif, setJustif] = useState({ regles: [], decisions: [], erreur: null });
  const [suivi, setSuivi] = useState({ valeur: null, erreur: null, charge: false });
  const [essai, setEssai] = useState(0);
  const [maintenant, setMaintenant] = useState(() => new Date().toISOString());
  const aujourdhui = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const defaut = periodeParDefaut(aujourdhui);
  const [filtres, setFiltres] = useState({ du: defaut.du, au: defaut.au, ...FILTRES_VIDES });
  const [nbVisibles, setNbVisibles] = useState(TAILLE_PAGE);
  const [synchro, setSynchro] = useState({ enCours: false, message: null, ok: true });
  const [action, setAction] = useState({ enCours: null, message: null, ok: true });
  const [saisieMotif, setSaisieMotif] = useState({ id: null, texte: "" });
  const [reglesOuvertes, setReglesOuvertes] = useState(false);
  const [nouvelleRegle, setNouvelleRegle] = useState({ critere: "texte", valeur: "", motif: "", application: "proposition" });
  // Liaison aux pièces (tâche 8) : liens, pièces liables, débit ouvert dans le panneau.
  const [liaison, setLiaison] = useState({ liens: [], erreur: null, charge: false });
  const [piecesLues, setPiecesLues] = useState({ factures: [], commandes: [], erreur: null });
  const [panneauId, setPanneauId] = useState(null);
  // Mouvements dont les détails (motif, propositions, autres actions) sont ouverts.
  const [ouverts, setOuverts] = useState(() => new Set());
  const isMobile = useIsMobile();
  // Propositions (tâche 9) : refus enregistrés et noms des fournisseurs (autres noms compris).
  const [propLues, setPropLues] = useState({ refus: [], refusErreur: null, fournisseurs: [], fournisseursErreur: null, charge: false });

  const chargerJustif = useCallback(async () => {
    let j, s, l, p, r, f;
    try { j = await chargerJustificatifs(); } catch (e) { j = { regles: [], decisions: [], erreur: e?.message || String(e) }; }
    try { s = await chargerDebutSuivi(); } catch (e) { s = { valeur: null, erreur: e?.message || String(e) }; }
    try { l = await chargerLiens(); } catch (e) { l = { liens: [], erreur: e?.message || String(e) }; }
    try { p = await chargerPieces(); } catch (e) { p = { factures: [], commandes: [], erreur: e?.message || String(e) }; }
    try { r = await chargerRefus(); } catch (e) { r = { refus: [], erreur: e?.message || String(e) }; }
    try { f = await chargerFournisseursNoms(); } catch (e) { f = { fournisseurs: [], erreur: e?.message || String(e) }; }
    setJustif(j);
    setSuivi({ ...s, charge: true });
    setLiaison({ ...l, charge: true });
    setPiecesLues(p);
    setPropLues({ refus: r.refus, refusErreur: r.erreur, fournisseurs: f.fournisseurs, fournisseursErreur: f.erreur, charge: true });
  }, []);

  const charger = useCallback(async () => {
    setLoading(true); setErreur(null);
    let d;
    try { d = await chargerBanque(); } catch (e) { d = { erreur: e?.message || String(e) }; }
    if (d?.erreur) { setDonnees(null); setErreur(d.erreur); } else setDonnees(d);
    await chargerJustif();
    setMaintenant(new Date().toISOString());
    setLoading(false);
  }, [chargerJustif]);

  useEffect(() => { charger(); }, [charger, essai]);
  // L'état « à jour (il y a X min) » vieillit : on rafraîchit l'heure chaque minute.
  useEffect(() => {
    const t = setInterval(() => setMaintenant(new Date().toISOString()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { setNbVisibles(TAILLE_PAGE); }, [filtres]);

  // Comptes clôturés masqués à l'affichage seulement : le classement
  // ci-dessous reçoit toujours TOUS les comptes et TOUS les mouvements.
  const affiches = useMemo(() => comptesEtMouvementsAffiches(donnees?.comptes, donnees?.mouvements), [donnees]);
  const comptes = useMemo(() => (donnees ? affiches.comptes.map((c) => enteteCompte(c, maintenant)) : []), [donnees, affiches, maintenant]);
  const nomCompte = useMemo(() => Object.fromEntries((donnees?.comptes || []).map((c) => [c.id, c.nom])), [donnees]);
  // Classement sur TOUS les mouvements (les paires de virements internes se
  // cherchent hors de la période filtrée).
  // Début du suivi des justificatifs (planning_config) : illisible → aucun
  // débit n'est « avant le suivi », et un bandeau le dit.
  const debutSuivi = useMemo(() => {
    if (suivi.erreur) return { date: null, erreur: `lecture impossible (${suivi.erreur})` };
    return lireDebutSuivi(suivi.valeur);
  }, [suivi]);
  const debutSuiviTexte = dateSuiviLisible(debutSuivi.date);
  const classements = useMemo(() => classerMouvements({
    mouvements: donnees?.mouvements || [], comptes: donnees?.comptes || [],
    regles: justif.erreur ? [] : justif.regles, decisions: justif.erreur ? [] : justif.decisions,
    debutSuivi: debutSuivi.date,
    liens: liaison.erreur ? [] : liaison.liens,
  }), [donnees, justif, debutSuivi, liaison]);
  const pieces = useMemo(() => piecesDepuisDonnees(piecesLues), [piecesLues]);
  const index = useMemo(() => indexerLiens(liaison.erreur ? [] : liaison.liens), [liaison]);
  // Propositions de liaison (tâche 9) : seulement si liens et pièces sont lus
  // (sinon une pièce déjà payée pourrait être reproposée) ; débits « à
  // justifier » ou « partiellement justifiés » seulement.
  const propositionsDispo = liaison.charge && !liaison.erreur && !piecesLues.erreur;
  const propositions = useMemo(() => {
    if (!propositionsDispo || !donnees) return { parId: new Map(), compteurs: { total: 0, sur: 0, probable: 0, possible: 0, plusieurs: 0 } };
    const debits = debitsProposables(affiches.mouvements, classements.parId);
    return proposerLiaisons(debits, {
      pieces, liensParMouvement: index.parMouvement, liensParPiece: index.parPiece,
      fournisseursParId: new Map((propLues.fournisseurs || []).map((x) => [x.id, x])),
      refus: indexerRefus(propLues.refusErreur ? [] : propLues.refus),
    });
  }, [propositionsDispo, donnees, affiches, classements, pieces, index, propLues]);
  const mouvementPanneau = panneauId ? (donnees?.mouvements || []).find((m) => m.id === panneauId) || null : null;
  const selection = useMemo(() => {
    if (!donnees) return [];
    if (filtres.etat !== AVEC_PROPOSITION) return filtrerMouvements(affiches.mouvements, filtres, classements.parId);
    return filtrerMouvements(affiches.mouvements, { ...filtres, etat: "all" }, classements.parId).filter((m) => propositions.parId.has(m.id));
  }, [donnees, affiches, filtres, classements, propositions]);
  // Indicateurs : même sélection, tous états confondus (sinon le compteur « à justifier » disparaît quand on filtre un autre état).
  const selectionTousEtats = useMemo(() => (donnees ? filtrerMouvements(affiches.mouvements, { ...filtres, etat: "all" }, classements.parId) : []), [donnees, affiches, filtres, classements]);
  const totaux = useMemo(() => totauxSelection(selectionTousEtats, classements.parId), [selectionTousEtats, classements]);
  // Compteur « Avec proposition » : même sélection que les autres onglets, par niveau.
  const nbPropositions = useMemo(() => {
    const n = { total: 0, sur: 0, probable: 0, possible: 0 };
    for (const m of selectionTousEtats) { const r = propositions.parId.get(m.id); if (r) { n.total++; n[r.niveau]++; } }
    return n;
  }, [selectionTousEtats, propositions]);
  const nonCouverts = useMemo(() => (donnees ? comptesNonCouverts(affiches.comptes, filtres, maintenant) : []), [donnees, affiches, filtres, maintenant]);

  const synchroniser = async () => {
    setSynchro({ enCours: true, message: null, ok: true });
    let msg;
    try {
      const rep = await appelerFonction("qonto-synchro", { body: { action: "synchroniser" } });
      msg = messageSynchro(rep);
    } catch (e) {
      msg = { ok: false, texte: `Synchronisation impossible : ${e?.message || "erreur inconnue"}.` };
    }
    setSynchro({ enCours: false, message: msg.texte, ok: msg.ok });
    await charger();
  };

  // Écritures : décisions et règles. Après chaque écriture, relecture des
  // règles et décisions (jamais d'état local « supposé » enregistré).
  const ecrire = async (cle, fn, succes) => {
    setAction({ enCours: cle, message: null, ok: true });
    try {
      await fn();
      setAction({ enCours: null, message: succes, ok: true });
      setSaisieMotif({ id: null, texte: "" });
    } catch (e) {
      setAction({ enCours: null, message: `Non enregistré : ${e?.message || "erreur inconnue"}.`, ok: false });
    }
    await chargerJustif();
  };
  const decider = (m, typeAction, motif) => {
    const prep = decisionAEnregistrer(m, classements.parId.get(m.id), typeAction, motif);
    if (!prep.ok) { setAction({ enCours: null, message: prep.raison, ok: false }); return; }
    const succes = { confirmer: "Proposition confirmée : pas de justificatif attendu.", refuser: "Proposition refusée : le mouvement reste à justifier.", non_requis: "Enregistré : pas de justificatif attendu." }[typeAction];
    ecrire(m.id, () => enregistrerDecision(prep.ligne), succes);
  };
  const annuler = (m) => ecrire(m.id, () => annulerDecision(m.qonto_transaction_id), "Décision annulée : le classement automatique s'applique de nouveau.");
  // Liens débit ↔ pièces : `apres` remet le panneau à zéro si l'écriture a réussi.
  const ecrireLien = async (m, fn, succes, apres) => {
    setAction({ enCours: m.id, message: null, ok: true });
    let ok = true;
    try { await fn(); setAction({ enCours: null, message: succes, ok: true }); } catch (e) {
      ok = false;
      setAction({ enCours: null, message: `Non enregistré : ${e?.message || "erreur inconnue"}.`, ok: false });
    }
    await chargerJustif();
    if (ok && apres) apres();
  };

  // Propositions : « Lier » = mêmes lignes et mêmes contrôles que la liaison
  // manuelle (controlerLien), écrites une à une par ajouterLien ; « Ignorer »
  // = refus enregistré pour ce débit. Jamais de liaison sans ce clic.
  const confirmerProposition = (m, prop) => {
    const prep = lignesPourProposition(prop, m, index.parMouvement.get(m.qonto_transaction_id) || [], index.parPiece);
    if (!prep.ok) { setAction({ enCours: null, message: `Non lié : ${prep.raison}`, ok: false }); return; }
    const n = prep.lignes.length;
    ecrireLien(m, async () => { for (const l of prep.lignes) await ajouterLien(l); },
      n > 1 ? `Proposition confirmée : ${n} pièces liées au débit.` : "Proposition confirmée : pièce liée au débit.");
  };
  const ignorer = (m, prop) => ecrireLien(m, () => ignorerProposition(refusPourProposition(prop)), "Proposition ignorée : elle ne reviendra pas pour ce débit.");

  const pe = totaux.parEtat || {};
  const nbE = (e) => pe[e]?.nb || 0;
  const ctsE = (e) => pe[e]?.cts || 0;

  const page = {
    flex: 1, minHeight: 0, overflowY: "auto", background: T.bg, color: T.text,
    fontFamily: "inherit", padding: "28px 32px", paddingBottom: 96, maxWidth: 1240, margin: "0 auto", boxSizing: "border-box", width: "100%",
  };
  const card = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: CARD_SHADOW, marginBottom: SPACING.md };
  const labelStyle = { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: T.textMuted, marginBottom: 6 };
  const inputStyle = { width: "100%", boxSizing: "border-box", padding: "9px 12px", background: T.card, border: `1px solid ${T.border}`, borderRadius: 11, color: T.text, fontSize: 14, fontFamily: "inherit", outline: "none" };
  const bouton = {
    display: "inline-flex", alignItems: "center", gap: 6, background: T.surface, border: `1px solid ${T.border}`, borderRadius: 11,
    padding: "8px 14px", color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size + 1, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
  };
  const petitBouton = (sem) => ({
    ...bouton, padding: "5px 10px", fontSize: FONT.xs.size + 1, gap: 5, borderRadius: 9,
    ...(sem ? { color: sem.color, background: sem.bg, borderColor: sem.border } : { color: T.textSub, background: "transparent" }),
  });
  const mono = { fontFamily: "'DM Mono', monospace", whiteSpace: "nowrap" };
  const danger = SEMANTIC.danger, success = SEMANTIC.success, warning = SEMANTIC.warning, info = SEMANTIC.info;
  const setF = (k) => (e) => setFiltres((f) => ({ ...f, [k]: e.target.value }));
  const choisirEtat = (etat) => setFiltres((f) => ({ ...f, etat, sens: etat === "all" ? f.sens : "all" }));
  const basculerDetails = (id) => setOuverts((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const styles = (
    <style>{`
      @keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}
      .bq-ligne:hover > td{background:${T.card}}
      .bq-tuile{transition:background .15s, box-shadow .15s}
      .bq-tuile:hover{background:rgba(255,255,255,0.13)!important}
      .bq-compte{transition:box-shadow .15s, border-color .15s}
      @media (max-width: 1100px) { .bq-tuiles { grid-template-columns: 1fr 1fr !important; } }
      @media (max-width: 900px) { .bq-hero-corps { grid-template-columns: 1fr !important; } }
      @media (max-width: 1300px) {
        .bq-filtres { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
        .bq-filtre-recherche { grid-column: 1 / -1 !important; }
      }
      .bq-explication > summary { list-style: none; cursor: pointer; }
      .bq-explication > summary::-webkit-details-marker { display: none; }
      .bq-explication[open] .bq-plus-ferme, .bq-explication:not([open]) .bq-plus-ouvert { display: none; }
      @media (max-width: 767px) {
        .bq-wrap { padding: 14px 12px 96px !important; }
        .bq-hero-corps { grid-template-columns: 1fr !important; }
        .bq-tuiles { grid-template-columns: 1fr 1fr !important; }
        .bq-comptes { grid-template-columns: 1fr !important; }
        .bq-filtres { grid-template-columns: 1fr 1fr !important; }
        .bq-filtre-recherche { grid-column: 1 / -1 !important; }
        .bq-onglets { flex-wrap: nowrap !important; overflow-x: auto; -webkit-overflow-scrolling: touch; padding-bottom: 2px; }
        .bq-onglets button { flex: 0 0 auto !important; }
        .bq-tresorerie-valeur { font-size: 28px !important; }
      }
    `}</style>
  );

  // ── Hero : même bandeau que le Tableau de bord (MobileHero, kit partagé) ──
  // Trésorerie (tresorerieTotale) et état de synchro global (synchroGlobale)
  // calculés dans banquePage.mjs ; chiffres clés = mêmes totaux que les
  // onglets (totauxSelection sur la sélection filtrée).
  const statutSynchro = !donnees
    ? { etat: null, texte: loading ? "Lecture en cours…" : "Lecture impossible" }
    : synchroGlobale(comptes, maintenant);
  const couleurStatut = statutSynchro.etat === ETATS_SYNCHRO.A_JOUR ? "#4ade80" : statutSynchro.etat ? "#f87171" : "#fbbf24";
  const heroDroite = (
    <div data-banque-synchro-globale data-etat-synchro={statutSynchro.etat || "inconnu"} style={{
      display: "flex", alignItems: "center", gap: 8, flexShrink: 0, maxWidth: "55%",
      background: "rgba(255,255,255,0.10)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 13, padding: "8px 12px",
    }}>
      <StatusDot color={couleurStatut} />
      <span style={{ fontSize: 12.5, fontWeight: 700, color: "#fff", lineHeight: 1.3 }}>{statutSynchro.texte}</span>
    </div>
  );
  const tuileHero = ({ icon, couleur, label, valeur, sous, actif, onClick, data }) => {
    const Tag = onClick ? "button" : "div";
    return (
      <Tag type={onClick ? "button" : undefined} onClick={onClick} aria-pressed={onClick ? actif : undefined} className="bq-tuile" {...data}
        style={{
          display: "flex", flexDirection: "column", gap: 5, minWidth: 0, textAlign: "left", fontFamily: "inherit",
          background: actif ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.07)",
          border: `1px solid ${actif ? couleur : "rgba(255,255,255,0.12)"}`, borderRadius: 13, padding: "10px 12px",
          cursor: onClick ? "pointer" : "default", boxShadow: actif ? `0 0 0 1px ${couleur}` : "none",
        }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Icon as={icon} size={14} style={{ color: couleur, flexShrink: 0 }} />
          <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: "rgba(255,255,255,0.65)" }}>{label}</span>
        </div>
        <div style={{ fontSize: 19, fontWeight: 800, color: "#fff", letterSpacing: -0.3, fontFamily: mono.fontFamily, lineHeight: 1.2 }}>{valeur}</div>
        {sous && <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.6)", lineHeight: 1.35 }}>{sous}</div>}
      </Tag>
    );
  };
  const tresorerie = donnees ? tresorerieTotale(comptes) : null;
  const pastilleHero = (icon, couleur, valeur, texte, data, onClick, actif) => {
    const Tag = onClick ? "button" : "div";
    return (
      <Tag type={onClick ? "button" : undefined} onClick={onClick} aria-pressed={onClick ? actif : undefined} {...data} style={{
        display: "flex", alignItems: "center", gap: 7, background: actif ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.08)",
        border: `1px solid ${actif ? couleur : "rgba(255,255,255,0.12)"}`, borderRadius: 11, padding: "7px 11px", fontFamily: "inherit",
        cursor: onClick ? "pointer" : "default", textAlign: "left", minWidth: 0,
      }}>
        <Icon as={icon} size={14} style={{ color: couleur, flexShrink: 0 }} />
        <span style={{ color: "#fff", fontWeight: 800, fontSize: 14 }}>{valeur}</span>
        <span style={{ color: "rgba(255,255,255,0.65)", fontSize: 12, lineHeight: 1.3 }}>{texte}</span>
      </Tag>
    );
  };

  const hero = (
    <div style={{ marginBottom: 18 }}>
      <MobileHero accent={acc.accent} eyebrow={<span style={{ textTransform: "none" }}>Comptes Qonto et Crédit Agricole · mise à jour toutes les 15 min</span>} title="Banque" right={heroDroite}>
        <div className="bq-hero-corps" style={{ marginTop: 16, display: "grid", gridTemplateColumns: "minmax(250px, 0.9fr) 2fr", gap: 18, alignItems: "start" }}>
          {/* Trésorerie totale des comptes affichés */}
          <div data-banque-tresorerie data-complet={tresorerie ? String(tresorerie.complet) : "inconnu"} style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", color: "rgba(255,255,255,0.6)" }}>
              <Icon as={Wallet} size={13} style={{ color: acc.accent }} /> Trésorerie totale{tresorerie && !tresorerie.complet && tresorerie.totalCts != null ? " (incomplète)" : ""}
            </div>
            <div className="bq-tresorerie-valeur" style={{ fontSize: 34, fontWeight: 800, letterSpacing: -0.8, marginTop: 4, lineHeight: 1.1, ...mono,
              color: !tresorerie || tresorerie.totalCts == null ? "#fbbf24" : tresorerie.totalCts < 0 ? "#f87171" : "#fff" }}>
              {!tresorerie ? (loading ? "…" : "illisible") : tresorerie.totalCts == null ? "inconnue" : eurosSigne(tresorerie.totalCts)}
            </div>
            {tresorerie && tresorerie.totalCts != null && (
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.65)", marginTop: 4 }}>
                {tresorerie.nbSoldesConnus === tresorerie.nbComptes ? `Somme des ${pluriel(tresorerie.nbComptes, "compte")}` : `Somme de ${tresorerie.nbSoldesConnus} compte${tresorerie.nbSoldesConnus > 1 ? "s" : ""} sur ${tresorerie.nbComptes}`}
                {tresorerie.soldeLe ? ` · solde le plus ancien au ${dateHeureLisible(tresorerie.soldeLe)}` : ""}
              </div>
            )}
            {!tresorerie && (
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.65)", marginTop: 4 }}>
                {loading ? "Lecture des comptes en cours." : "Les comptes n'ont pas pu être lus : aucun total affiché."}
              </div>
            )}
            {tresorerie && tresorerie.alertes.length > 0 && (
              <div data-banque-tresorerie-alertes style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 8 }}>
                {tresorerie.alertes.map((a) => (
                  <div key={a} style={{ fontSize: 12, color: "#fbbf24", lineHeight: 1.35, display: "flex", gap: 6 }}>
                    <Icon as={AlertTriangle} size={13} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{a}</span>
                  </div>
                ))}
              </div>
            )}
            <button data-banque-synchroniser onClick={synchroniser} disabled={synchro.enCours} style={{
              ...bouton, marginTop: 14, background: acc.accent, borderColor: acc.accent, color: acc.onAccent,
              boxShadow: `0 5px 14px ${acc.accent}44`, opacity: synchro.enCours ? 0.7 : 1, cursor: synchro.enCours ? "wait" : "pointer",
            }}>
              <Icon as={RefreshCw} size={14} className={synchro.enCours ? "spin" : undefined} />
              {synchro.enCours ? "Synchronisation…" : "Synchroniser maintenant"}
            </button>
          </div>

          {/* Chiffres clés de la période filtrée (mêmes totaux que les onglets) */}
          {donnees ? (
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", color: "rgba(255,255,255,0.6)", marginBottom: 8 }}>
                {libellePeriode(filtres.du, filtres.au, aujourdhui)}{filtres.compteId !== "all" ? ` · ${nomCompte[filtres.compteId] || "compte choisi"}` : ""}
              </div>
              <div className="bq-tuiles" data-banque-totaux style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
                {tuileHero({ icon: CircleAlert, couleur: "#fbbf24", label: "À justifier", data: { "data-banque-compteur-a-justifier": true },
                  valeur: String(totaux.nbAJustifier),
                  sous: `${euros(ctsE(ETATS.A_JUSTIFIER))}${debutSuivi.date ? ` · depuis le ${debutSuiviTexte}` : ""}${nbE(ETATS.PARTIEL) ? ` · + ${pluriel(nbE(ETATS.PARTIEL), "partiel")}` : ""}`,
                  actif: filtres.etat === ETATS.A_JUSTIFIER, onClick: () => choisirEtat(filtres.etat === ETATS.A_JUSTIFIER ? "all" : ETATS.A_JUSTIFIER) })}
                {tuileHero({ icon: CircleHelp, couleur: "#8ab0ff", label: "À confirmer", valeur: String(nbE(ETATS.A_CONFIRMER)), sous: euros(ctsE(ETATS.A_CONFIRMER)),
                  actif: filtres.etat === ETATS.A_CONFIRMER, onClick: () => choisirEtat(filtres.etat === ETATS.A_CONFIRMER ? "all" : ETATS.A_CONFIRMER) })}
                {tuileHero({ icon: ArrowDownLeft, couleur: "#4ade80", label: "Entrées", valeur: `+ ${euros(totaux.creditsCts)}`, sous: pluriel(totaux.nbCredits, "crédit") })}
                {tuileHero({ icon: ArrowUpRight, couleur: "#f87171", label: "Sorties", valeur: `− ${euros(totaux.debitsCts)}`,
                  sous: `${pluriel(totaux.nbDebits, "débit")} · net de la période ${totaux.soldeCts < 0 ? "− " : "+ "}${euros(Math.abs(totaux.soldeCts))}` })}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                {pastilleHero(CircleCheck, "#4ade80", String(nbE(ETATS.JUSTIFIE) + nbE(ETATS.NON_REQUIS) + nbE(ETATS.JUSTIFIE_QONTO)),
                  `justifiés ou rien à fournir (${nbE(ETATS.JUSTIFIE)} par pièce liée · ${nbE(ETATS.JUSTIFIE_QONTO)} dans Qonto · ${nbE(ETATS.NON_REQUIS)} sans justificatif attendu)`,
                  { "data-banque-compteur-justifies": true })}
                {pastilleHero(History, "rgba(255,255,255,0.7)", String(nbE(ETATS.AVANT_SUIVI)),
                  debutSuivi.date ? `avant le suivi (débits avant le ${debutSuiviTexte} · aucun justificatif exigé)` : "avant le suivi (date de début illisible)",
                  { "data-banque-compteur-avant-suivi": true },
                  () => choisirEtat(filtres.etat === ETATS.AVANT_SUIVI ? "all" : ETATS.AVANT_SUIVI), filtres.etat === ETATS.AVANT_SUIVI)}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", alignSelf: "center" }}>
              {loading ? <><Icon as={Loader2} size={14} className="spin" style={{ verticalAlign: -2, marginRight: 6 }} />Lecture des mouvements…</> : "Chiffres du mois indisponibles tant que la lecture échoue."}
            </div>
          )}
        </div>
      </MobileHero>
    </div>
  );

  const bandeau = (msg, ok, data) => msg && (
    <div role="status" {...data} style={{ ...card, boxShadow: "none", padding: "10px 14px", fontSize: FONT.sm.size + 1, color: ok ? T.text : danger.color, borderColor: ok ? success.border : danger.border, borderLeft: `3px solid ${ok ? success.color : danger.color}`, background: ok ? success.bg : danger.bg }}>
      {msg}
    </div>
  );
  const alerte = (data, titre, texte, sem = warning) => (
    <div role="alert" {...data} style={{ ...card, boxShadow: "none", padding: "12px 16px", borderColor: sem.border, borderLeft: `3px solid ${sem.color}`, background: sem.bg }}>
      <div style={{ fontWeight: 800, color: sem.color, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
        <Icon as={AlertTriangle} size={14} style={{ flexShrink: 0 }} /> {titre}
      </div>
      <div style={{ fontSize: FONT.sm.size + 1, color: T.textSub, lineHeight: 1.45 }}>{texte}</div>
    </div>
  );

  if (!loading && erreur) {
    return (
      <div className="bq-wrap" style={page}>
        {hero}
        {bandeau(synchro.message, synchro.ok, { "data-banque-synchro-message": true })}
        <div role="alert" data-banque-erreur style={{ ...card, padding: "28px 24px", borderColor: danger.border, textAlign: "center" }}>
          <div style={{ width: 52, height: 52, borderRadius: 16, margin: "0 auto 12px", background: danger.bg, color: danger.color, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon as={AlertTriangle} size={24} />
          </div>
          <div style={{ fontWeight: 800, fontSize: FONT.md.size, color: danger.color, marginBottom: 6 }}>Les comptes et mouvements bancaires n'ont pas pu être lus.</div>
          <div style={{ fontSize: FONT.sm.size + 1, color: T.textSub, marginBottom: 14, maxWidth: 560, marginLeft: "auto", marginRight: "auto", lineHeight: 1.5 }}>
            Rien n'est affiché tant que la lecture n'a pas réussi, pour ne pas laisser croire qu'il n'y a eu aucun mouvement. Détail : {erreur}
          </div>
          <button onClick={() => setEssai((n) => n + 1)} style={bouton}><Icon as={RefreshCw} size={14} /> Réessayer</button>
        </div>
        {styles}
      </div>
    );
  }

  if (loading && !donnees) {
    return (
      <div className="bq-wrap" style={page}>
        {hero}
        <div style={{ ...card, textAlign: "center", padding: "40px 20px", color: T.textSub }}>
          <Icon as={Loader2} size={26} className="spin" style={{ color: acc.accent }} />
          <div style={{ marginTop: 10, fontWeight: 700 }}>Chargement des comptes et mouvements…</div>
        </div>
        {styles}
      </div>
    );
  }

  const visibles = selection.slice(0, nbVisibles);

  // ── Proposition de liaison (tâche 9) : badge, confiance, Lier / Ignorer ──
  const peutIgnorer = propLues.charge && !propLues.refusErreur;
  const ligneProposition = (m, p, seule) => (
    <div key={p.cle} data-banque-proposition data-niveau={p.niveau} style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flex: "1 1 260px", maxWidth: 420 }}>
      {seule
        ? <Badge variant={ASPECT_NIVEAU[p.niveau]} icon={Sparkles} style={{ whiteSpace: "normal", lineHeight: 1.3 }}>{p.texte}</Badge>
        : <div style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: T.text }}>{p.texte.replace(/^Proposition : /, "")}</div>}
      <div style={{ fontSize: FONT.xs.size, color: T.textSub, lineHeight: 1.35 }}>
        {p.confiance}{p.ttcInconnu ? " : vérifiez le montant après liaison" : ""}
        {p.autresDebits > 0 ? ` · aussi proposée pour ${pluriel(p.autresDebits, "autre débit")}` : ""}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button data-banque-proposition-lier onClick={() => confirmerProposition(m, p)} style={petitBouton(success)}><Icon as={Link2} size={12} /> Lier</button>
        {peutIgnorer && <button data-banque-proposition-ignorer onClick={() => ignorer(m, p)} style={petitBouton(null)}><Icon as={EyeOff} size={12} /> Ignorer</button>}
      </div>
    </div>
  );
  const blocProposition = (m, r) => (
    <div data-banque-propositions style={{ display: "flex", flexDirection: "column", gap: 8, padding: "10px 12px", border: `1px dashed ${T.border}`, borderRadius: 12, background: T.surface, width: "100%", boxSizing: "border-box" }}>
      {r.unique ? ligneProposition(m, r.propositions[0], true) : (
        <>
          <Badge variant={ASPECT_NIVEAU[r.niveau]} icon={Sparkles} style={{ whiteSpace: "normal", lineHeight: 1.3, alignSelf: "flex-start" }}>{texteResultat(r)}</Badge>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>{r.propositions.slice(0, 3).map((p) => ligneProposition(m, p, false))}</div>
          {r.propositions.length > 3 && <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>et {r.propositions.length - 3} autre{r.propositions.length - 3 > 1 ? "s" : ""} : voir « Lier… »</div>}
        </>
      )}
    </div>
  );

  // ── Par mouvement : état (badge + motif), actions compactes, détails ──────
  // Les actions principales restent sur la ligne (Confirmer / Refuser, Lier,
  // justificatif Qonto, proposition) ; le reste (motif complet, propositions,
  // « Pas de justificatif attendu… », « Annuler la décision ») s'ouvre avec
  // « Détails ».
  const infosLigne = (m) => {
    const c = classements.parId.get(m.id) || { etat: ETATS.SANS_OBJET };
    const decisionHumaine = c.source === SOURCES.DECISION;
    const prop = propositions.parId.get(m.id) || null;
    const saisie = saisieMotif.id === m.id;
    const peutDispenser = !justif.erreur && c.etat === ETATS.A_JUSTIFIER && !decisionHumaine;
    const peutAnnuler = !justif.erreur && decisionHumaine;
    const aDetails = Boolean(prop || peutDispenser || peutAnnuler || c.motif || (c.etat === ETATS.JUSTIFIE_QONTO && c.liaison));
    return { c, decisionHumaine, prop, saisie, peutDispenser, peutAnnuler, aDetails, ouvert: saisie || ouverts.has(m.id), occupe: action.enCours === m.id };
  };
  const motifTexte = (c, decisionHumaine) => `${c.motif}${decisionHumaine && c.etat === ETATS.NON_REQUIS ? " (décision enregistrée)" : ""}`;
  const etatLigne = (m, i) => {
    const asp = ASPECT_ETAT[i.c.etat] || ASPECT_ETAT[ETATS.SANS_OBJET];
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start", minWidth: 0 }}>
        {i.c.etat === ETATS.SANS_OBJET
          ? <span style={{ color: T.textMuted }}>—</span>
          : <Badge variant={asp.variant} icon={asp.icon}>{i.c.etat === ETATS.AVANT_SUIVI ? `avant le suivi (${debutSuiviTexte})` : LIBELLES_ETATS[i.c.etat]}</Badge>}
        {i.c.motif && !i.ouvert && (
          <div title={motifTexte(i.c, i.decisionHumaine)} style={{ fontSize: FONT.xs.size, color: T.textSub, lineHeight: 1.35, maxWidth: 280, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            {motifTexte(i.c, i.decisionHumaine)}
          </div>
        )}
      </div>
    );
  };
  const actionsLigne = (m, i) => {
    const { c } = i;
    return (
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "flex-start" }}>
        <JustificatifsQonto key={`jq-${m.id}`} T={T} mouvement={m} petitBouton={petitBouton} />
        {i.occupe && <span style={{ fontSize: FONT.xs.size + 1, color: T.textSub, whiteSpace: "nowrap", padding: "5px 0" }}><Icon as={Loader2} size={12} className="spin" /> enregistrement…</span>}
        {!i.occupe && c.etat === ETATS.A_CONFIRMER && !justif.erreur && (
          <>
            <button data-banque-confirmer onClick={() => decider(m, "confirmer")} style={petitBouton(success)}><Icon as={Check} size={12} /> Confirmer</button>
            <button data-banque-refuser onClick={() => decider(m, "refuser")} style={petitBouton(null)}><Icon as={X} size={12} /> Refuser</button>
          </>
        )}
        {!i.occupe && i.prop && (
          <button data-banque-voir-proposition aria-expanded={i.ouvert} onClick={() => basculerDetails(m.id)} style={petitBouton(SEMANTIC[ASPECT_NIVEAU[i.prop.niveau]] || null)}>
            <Icon as={Sparkles} size={12} /> {i.prop.unique ? `Proposition ${LIBELLES_NIVEAU[i.prop.niveau] || i.prop.niveau}` : pluriel(i.prop.propositions.length, "proposition")}
          </button>
        )}
        {!i.occupe && m.sens === "debit" && !liaison.erreur && liaison.charge && (
          <button data-banque-lier onClick={() => setPanneauId(m.id)} title="Lier une facture / un ticket…" style={petitBouton(c.liaison ? null : info)}>
            <Icon as={Link2} size={12} /> {c.liaison ? `${c.liaison.nbPieces} pièce${c.liaison.nbPieces > 1 ? "s" : ""} liée${c.liaison.nbPieces > 1 ? "s" : ""}…` : "Lier…"}
          </button>
        )}
        {!i.occupe && i.aDetails && (
          <button data-banque-details aria-expanded={i.ouvert} onClick={() => {
            if (!i.ouvert) { basculerDetails(m.id); return; }
            if (i.saisie) setSaisieMotif({ id: null, texte: "" });
            setOuverts((o) => { const n = new Set(o); n.delete(m.id); return n; });
          }} title={i.ouvert ? "Masquer les détails" : "Détails et autres actions"} style={{ ...petitBouton(null), padding: "5px 7px" }}>
            <Icon as={i.ouvert ? ChevronUp : ChevronDown} size={14} />
          </button>
        )}
      </div>
    );
  };
  const detailsLigne = (m, i) => {
    const { c } = i;
    return (
      <div data-banque-details-ligne style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px 14px", background: T.card, borderRadius: 12, border: `1px solid ${T.border}` }}>
        {c.motif && <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.45 }}><strong style={{ color: T.text }}>Motif : </strong>{motifTexte(c, i.decisionHumaine)}</div>}
        {c.etat === ETATS.JUSTIFIE_QONTO && c.liaison && <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>Pièces liées : {c.liaison.texte}</div>}
        {!i.occupe && i.prop && blocProposition(m, i.prop)}
        {!i.occupe && (i.peutDispenser || i.peutAnnuler) && !i.saisie && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {i.peutDispenser && (
              <button data-banque-pas-de-justificatif onClick={() => setSaisieMotif({ id: m.id, texte: "" })} style={petitBouton(null)}>
                <Icon as={Ban} size={12} /> Pas de justificatif attendu…
              </button>
            )}
            {i.peutAnnuler && (
              <button data-banque-annuler-decision onClick={() => annuler(m)} style={petitBouton(null)}><Icon as={Undo2} size={12} /> Annuler la décision</button>
            )}
          </div>
        )}
        {i.saisie && (
          <form onSubmit={(e) => { e.preventDefault(); decider(m, "non_requis", saisieMotif.texte); }} style={{ display: "flex", gap: 6, flexWrap: "wrap", width: "100%" }}>
            <input autoFocus value={saisieMotif.texte} onChange={(e) => setSaisieMotif({ id: m.id, texte: e.target.value })}
              placeholder="Motif (ex. remboursement de frais)" maxLength={300} style={{ ...inputStyle, padding: "6px 10px", fontSize: FONT.sm.size + 1, flex: "1 1 200px", width: "auto", background: T.surface }} />
            <button type="submit" style={petitBouton(success)}><Icon as={Check} size={12} /> Valider</button>
            <button type="button" onClick={() => setSaisieMotif({ id: null, texte: "" })} style={petitBouton(null)}>Annuler</button>
          </form>
        )}
      </div>
    );
  };
  const montantLigne = (m) => (
    <span style={{ fontWeight: 800, ...mono, color: m.sens === "debit" ? danger.color : success.color }}>
      {m.sens === "debit" ? "− " : "+ "}{euros(Math.abs(montantCts(m)))}
    </span>
  );
  const sousTitreLigne = (m) => {
    const libelleDifferent = m.libelle && m.libelle !== m.contrepartie;
    return [libelleDifferent ? m.libelle : null, m.reference, libelleCategorie(m.categorie_qonto)].filter(Boolean).join(" · ");
  };

  // ── Règles de classement ───────────────────────────────────────────────────
  const panneauRegles = (
    <div data-banque-regles style={{ ...card, marginTop: SPACING.lg, borderLeft: `3px solid ${acc.accent}`, overflow: "hidden" }}>
      <button onClick={() => setReglesOuvertes((o) => !o)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
        <div style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, background: `linear-gradient(135deg, ${acc.accent}2e, ${acc.accent}14)`, color: acc.accent, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon as={Settings2} size={17} strokeWidth={2.2} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>Règles « pas de justificatif attendu »</div>
          <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, lineHeight: 1.4 }}>
            Un virement vers l'un de nos comptes (IBAN reconnu) est toujours classé sans confirmation. Les autres règles proposent ou classent selon leur réglage.
          </div>
        </div>
        {!justif.erreur && <Badge variant="neutral">{pluriel(justif.regles.filter((r) => r.actif !== false).length, "règle active")}</Badge>}
        <Icon as={ChevronDown} size={18} style={{ color: T.textMuted, transform: reglesOuvertes ? "rotate(180deg)" : "none", transition: "transform .25s ease", flexShrink: 0 }} />
      </button>
      {reglesOuvertes && (
        <div style={{ borderTop: `1px solid ${T.border}`, padding: "8px 16px 14px" }}>
          {justif.erreur ? (
            <div style={{ fontSize: FONT.sm.size, color: danger.color, padding: "8px 0" }}>Règles illisibles : {justif.erreur}</div>
          ) : (
            <>
              {justif.regles.map((r) => {
                const occupe = action.enCours === `regle-${r.id}`;
                return (
                  <div key={r.id} data-banque-regle style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: `1px dashed ${T.border}`, flexWrap: "wrap", opacity: r.actif === false ? 0.55 : 1 }}>
                    <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                      <div style={{ fontSize: FONT.sm.size + 1, fontWeight: 700, color: T.text }}>{r.motif}</div>
                      <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>
                        {LIBELLES_CRITERES[r.critere] || r.critere} : <span style={mono}>{r.critere === "categorie_qonto" ? `${libelleCategorie(r.valeur)} (${r.valeur})` : r.valeur}</span>
                        {r.seulement_type_operation ? ` · seulement « ${r.seulement_type_operation} »` : ""}
                      </div>
                    </div>
                    <Badge variant={r.application === "automatique" ? "success" : "info"}>{r.application === "automatique" ? "automatique" : "proposition"}</Badge>
                    {r.actif === false && <Badge variant="neutral">désactivée</Badge>}
                    {occupe ? <Icon as={Loader2} size={14} className="spin" /> : (
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={() => ecrire(`regle-${r.id}`, () => modifierRegle(r.id, { application: r.application === "automatique" ? "proposition" : "automatique" }), "Règle modifiée.")} style={petitBouton(null)}>
                          {r.application === "automatique" ? "Passer en proposition" : "Rendre automatique"}
                        </button>
                        <button onClick={() => ecrire(`regle-${r.id}`, () => modifierRegle(r.id, { actif: r.actif === false }), r.actif === false ? "Règle activée." : "Règle désactivée.")} style={petitBouton(null)}>
                          {r.actif === false ? "Activer" : "Désactiver"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {classements.reglesIgnorees.length > 0 && (
                <div role="alert" style={{ fontSize: FONT.sm.size, color: warning.color, padding: "8px 0" }}>
                  {classements.reglesIgnorees.map((r) => <div key={r.id || r.motif}>Règle non appliquée « {r.motif} » : {r.raison}.</div>)}
                </div>
              )}
              <form data-banque-nouvelle-regle onSubmit={(e) => {
                e.preventDefault();
                const prep = regleAEnregistrer(nouvelleRegle);
                if (!prep.ok) { setAction({ enCours: null, message: prep.raison, ok: false }); return; }
                ecrire("regle-nouvelle", () => ajouterRegle(prep.regle), "Règle ajoutée.").then(() => setNouvelleRegle((n) => ({ ...n, valeur: "", motif: "" })));
              }} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: SPACING.sm, marginTop: SPACING.md, alignItems: "end" }}>
                <div>
                  <label style={labelStyle}>Critère</label>
                  <select value={nouvelleRegle.critere} onChange={(e) => setNouvelleRegle((n) => ({ ...n, critere: e.target.value }))} style={inputStyle}>
                    {CRITERES.map((c) => <option key={c} value={c}>{LIBELLES_CRITERES[c]}</option>)}
                  </select>
                </div>
                <div><label style={labelStyle}>Valeur</label><input value={nouvelleRegle.valeur} onChange={(e) => setNouvelleRegle((n) => ({ ...n, valeur: e.target.value }))} placeholder="ex. mot du libellé" style={inputStyle} /></div>
                <div><label style={labelStyle}>Motif affiché</label><input value={nouvelleRegle.motif} onChange={(e) => setNouvelleRegle((n) => ({ ...n, motif: e.target.value }))} placeholder="ex. Cotisation" style={inputStyle} /></div>
                <div>
                  <label style={labelStyle}>Application</label>
                  <select value={nouvelleRegle.application} onChange={(e) => setNouvelleRegle((n) => ({ ...n, application: e.target.value }))} style={inputStyle}>
                    <option value="proposition">Proposer (à confirmer)</option>
                    <option value="automatique">Automatique</option>
                  </select>
                </div>
                <button type="submit" disabled={action.enCours === "regle-nouvelle"} style={{ ...bouton, justifyContent: "center", background: acc.bg10, borderColor: acc.border, color: acc.accent }}>
                  <Icon as={Plus} size={14} /> Ajouter la règle
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );

  const titreSection = (icon, texte, droite) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 2px 10px", flexWrap: "wrap" }}>
      <Icon as={icon} size={15} style={{ color: acc.accent }} />
      <span style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text, letterSpacing: -0.2 }}>{texte}</span>
      {droite && <span style={{ marginLeft: "auto" }}>{droite}</span>}
    </div>
  );
  const filtresParDefaut = filtres.du === defaut.du && filtres.au === defaut.au
    && Object.keys(FILTRES_VIDES).every((k) => filtres[k] === FILTRES_VIDES[k]);

  return (
    <div className="bq-wrap" style={page}>
      {hero}
      {bandeau(synchro.message, synchro.ok, { "data-banque-synchro-message": true })}
      {bandeau(action.message, action.ok, { "data-banque-action-message": true })}

      {justif.erreur && alerte({ "data-banque-regles-erreur": true }, "Règles et décisions « pas de justificatif attendu » illisibles.",
        <>Seuls les justificatifs déposés dans Qonto et les virements vers nos comptes (IBAN reconnu) sont classés ; les autres débits apparaissent « à justifier » sans que ce soit vérifié. Détail : {justif.erreur}</>)}

      {liaison.charge && liaison.erreur && alerte({ "data-banque-liaison-erreur": true }, "Liaisons aux factures et tickets illisibles.",
        <>Aucun débit n'est donc affiché « justifié » par une pièce, même s'il a été lié : ce n'est pas vérifié. La liaison est indisponible tant que la lecture échoue. Détail : {liaison.erreur}</>)}

      {propositionsDispo && propLues.charge && propLues.refusErreur && alerte({ "data-banque-propositions-refus-erreur": true }, "Propositions ignorées illisibles : « Ignorer » est indisponible.",
        <>Les propositions de liaison s'affichent, mais une proposition déjà ignorée pourrait réapparaître, et aucune ne peut être ignorée tant que la lecture échoue. « Lier » fonctionne. Détail : {propLues.refusErreur}</>)}

      {suivi.charge && debutSuivi.erreur && alerte({ "data-banque-debut-suivi-erreur": true }, "Date de début du suivi des justificatifs illisible.",
        <>Tous les débits sont donc comptés comme s'ils étaient suivis, y compris les plus anciens. Détail : {debutSuivi.erreur}</>)}

      {/* ── Comptes : cartes compactes, clic = filtre du compte ──────────── */}
      {titreSection(Landmark, "Comptes", affiches.masques.length > 0 && (
        <span data-banque-comptes-clotures-masques style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}
          title={affiches.masques.map((c) => `${c.nom} (${c.nbMouvements} mouvement${c.nbMouvements > 1 ? "s" : ""})`).join(" · ")}>
          {affiches.masques.length} compte{affiches.masques.length > 1 ? "s" : ""} clôturé{affiches.masques.length > 1 ? "s" : ""} masqué{affiches.masques.length > 1 ? "s" : ""} : {affiches.masques.map((c) => c.nom).join(", ")} — leurs mouvements ne sont ni listés ni comptés ici.
        </span>
      ))}
      {comptes.length === 0 ? (
        <div role="alert" data-banque-aucun-compte style={{ ...card, padding: "16px 18px", borderColor: warning.border, borderLeft: `3px solid ${warning.color}` }}>
          <div style={{ fontWeight: 800, color: warning.color, marginBottom: 4 }}>Aucun compte bancaire lisible.</div>
          <div style={{ fontSize: FONT.sm.size + 1, color: T.textSub }}>
            Soit la synchronisation n'a encore rien importé, soit votre compte utilisateur n'a pas le droit de lire la banque (administrateurs actifs seulement). Ce n'est pas une absence de mouvement.
          </div>
        </div>
      ) : (
        <div className="bq-comptes" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10, marginBottom: SPACING.xl }}>
          {comptes.map((c) => {
            const aJour = c.synchro.etat === ETATS_SYNCHRO.A_JOUR;
            const actif = filtres.compteId === c.id;
            return (
              <button key={c.id} type="button" className="bq-compte" data-banque-compte data-etat-synchro={c.synchro.etat} aria-pressed={actif}
                onClick={() => setFiltres((f) => ({ ...f, compteId: actif ? "all" : c.id }))}
                title={actif ? "Afficher tous les comptes" : "Afficher seulement ce compte"}
                style={{
                  background: actif ? `linear-gradient(155deg, ${acc.accent}1a, ${T.surface} 65%)` : T.surface,
                  border: `1px solid ${!aJour ? danger.border : actif ? acc.accent : T.border}`, borderRadius: 14,
                  padding: "10px 12px", textAlign: "left", fontFamily: "inherit", cursor: "pointer", color: T.text,
                  display: "flex", flexDirection: "column", gap: 3, minWidth: 0,
                  boxShadow: actif ? `0 0 0 2px ${acc.border}, ${CARD_SHADOW}` : CARD_SHADOW,
                }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <span style={{ display: "inline-flex", marginTop: 6, flexShrink: 0 }}><StatusDot color={aJour ? success.color : danger.color} size={7} /></span>
                  <span title={c.nom} style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 800, lineHeight: 1.3, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflowWrap: "anywhere" }}>{c.nom}</span>
                  {actif && <Badge variant="branch" branch={branch} icon={ListFilter}>filtre</Badge>}
                </div>
                <div style={{ fontSize: FONT.xs.size, color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.banque} · <span style={mono}>{c.iban}</span>{c.cloture ? " · clôturé" : ""}</div>
                <div style={{ fontSize: 17, fontWeight: 800, marginTop: 3, ...mono, color: c.solde == null ? warning.color : (c.solde < 0 ? danger.color : T.text) }}>
                  {c.solde == null ? "solde non fourni" : `${c.solde < 0 ? "− " : ""}${euros(Math.abs(Math.round(c.solde * 100)))}`}
                </div>
                <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>{c.solde == null ? "" : `solde au ${dateHeureLisible(c.soldeLe)}`}</div>
                <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: aJour ? success.color : danger.color, display: "flex", alignItems: "flex-start", gap: 4, lineHeight: 1.35 }}>
                  <Icon as={aJour ? CircleCheck : AlertTriangle} size={12} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{c.synchro.texte}</span>
                </div>
                {c.synchro.raison && <div style={{ fontSize: FONT.xs.size, color: T.textSub, lineHeight: 1.35 }}>{c.synchro.raison}</div>}
              </button>
            );
          })}
        </div>
      )}

      {/* ── Filtres ───────────────────────────────────────────────────────── */}
      {titreSection(ArrowRightLeft, "Mouvements", (
        <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button onClick={() => setFiltres({ du: defaut.du, au: defaut.au, ...FILTRES_VIDES })} style={{ ...petitBouton(filtresParDefaut ? null : info), padding: "6px 11px" }}>Mois en cours</button>
          <button onClick={() => setFiltres((f) => ({ ...f, du: "", au: "" }))} style={{ ...petitBouton(null), padding: "6px 11px" }}>Toute la période</button>
        </span>
      ))}
      <div style={{ ...card, padding: "14px 16px", marginBottom: SPACING.md }}>
        <div className="bq-filtres" style={{ display: "grid", gridTemplateColumns: "minmax(180px, 1.6fr) repeat(6, minmax(0, 1fr))", gap: 12 }}>
          <div className="bq-filtre-recherche" style={{ minWidth: 0 }}>
            <label style={labelStyle}>Recherche</label>
            <div style={{ position: "relative" }}>
              <Icon as={Search} size={15} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: T.textMuted, pointerEvents: "none" }} />
              <input value={filtres.texte} onChange={setF("texte")} placeholder="Contrepartie, libellé, référence, catégorie…" style={{ ...inputStyle, paddingLeft: 34 }} />
            </div>
          </div>
          <div><label style={labelStyle}>Du</label><input type="date" value={filtres.du} onChange={setF("du")} style={inputStyle} /></div>
          <div><label style={labelStyle}>Au</label><input type="date" value={filtres.au} onChange={setF("au")} style={inputStyle} /></div>
          <div>
            <label style={labelStyle}>Compte</label>
            <select value={filtres.compteId} onChange={setF("compteId")} style={inputStyle}>
              <option value="all">Tous les comptes</option>
              {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Sens</label>
            <select value={filtres.sens} onChange={setF("sens")} style={inputStyle}>
              <option value="all">Débits et crédits</option>
              <option value="debit">Débits</option>
              <option value="credit">Crédits</option>
            </select>
          </div>
          <div><label style={labelStyle}>Montant min. (€)</label><input inputMode="decimal" value={filtres.montantMin} onChange={setF("montantMin")} placeholder="ex. 100" style={inputStyle} /></div>
          <div><label style={labelStyle}>Montant max. (€)</label><input inputMode="decimal" value={filtres.montantMax} onChange={setF("montantMax")} placeholder="ex. 5000" style={inputStyle} /></div>
        </div>
      </div>

      {nonCouverts.length > 0 && alerte({ "data-banque-non-couverts": true }, "Des mouvements peuvent manquer sur cette période :",
        nonCouverts.map((c) => <div key={c.id}>{c.nom} — {c.texte}. {c.raison}</div>), danger)}

      {/* ── Onglets par état du justificatif ─────────────────────────────── */}
      <div role="tablist" aria-label="Justificatif" className="bq-onglets" data-banque-filtre-etat style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: SPACING.sm }}>
        {ONGLETS_ETAT.map(([v, lib]) => {
          const n = v === "all" ? totaux.nbDebits : v === AVEC_PROPOSITION ? nbPropositions.total : nbE(v);
          const sel = filtres.etat === v;
          return (
            <button key={v} role="tab" aria-selected={sel} onClick={() => choisirEtat(v)} style={{
              display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 13px", borderRadius: 12, cursor: "pointer", fontFamily: "inherit",
              fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", transition: "all .15s",
              background: sel ? `linear-gradient(135deg, ${acc.accent}, ${acc.accent}cc)` : T.surface,
              color: sel ? acc.onAccent : n === 0 ? T.textMuted : T.textSub,
              border: `1px solid ${sel ? "transparent" : T.border}`, boxShadow: sel ? `0 5px 14px ${acc.accent}55` : CARD_SHADOW,
            }}>{lib} <span style={{ fontSize: 11, fontWeight: 800, opacity: 0.85 }}>· {n}</span></button>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: FONT.xs.size + 1, color: T.textMuted, margin: "10px 2px 14px", lineHeight: 1.5 }}>
        <Icon as={Info} size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        {/* Version courte sur une ligne ; le détail complet (inchangé) derrière « En savoir plus ». */}
        <details className="bq-explication" data-banque-explication style={{ minWidth: 0, flex: 1 }}>
          <summary>
            {filtres.etat === "all" ? "Crédits sans objet (—). " : "Débits seulement. "}
            Rien n'est classé ni lié sans votre accord.{" "}
            <span style={{ color: info.color, fontWeight: 700, textDecoration: "underline", whiteSpace: "nowrap" }}>
              <span className="bq-plus-ferme">En savoir plus</span><span className="bq-plus-ouvert">Masquer le détail</span>
            </span>
          </summary>
          <div data-banque-explication-detail style={{ marginTop: 6 }}>
          « À confirmer » : proposition d'une règle, rien n'est classé sans votre accord.
          {propositionsDispo ? ` « Avec proposition » : ${pluriel(nbPropositions.total, "débit")} (${nbPropositions.sur} sûr${nbPropositions.sur > 1 ? "s" : ""}, ${nbPropositions.probable} probable${nbPropositions.probable > 1 ? "s" : ""}, ${nbPropositions.possible} possible${nbPropositions.possible > 1 ? "s" : ""}) pour lesquels une pièce est proposée ; rien n'est lié sans votre clic sur « Lier ».` : ""}
          {debutSuivi.date ? ` Justificatifs exigés à partir du ${debutSuiviTexte} : les débits antérieurs sont « avant le suivi » (ni justifiés, ni dispensés), sauf s'ils sont liés à leurs pièces.` : ""} {MENTION_LIAISON}
          </div>
        </details>
      </div>

      {/* ── Mouvements ────────────────────────────────────────────────────── */}
      {selection.length === 0 ? (
        <div data-banque-selection-vide style={{ ...card, textAlign: "center", color: T.textSub, padding: "36px 24px" }}>
          <div style={{ width: 52, height: 52, borderRadius: 16, margin: "0 auto 12px", background: T.card, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon as={affiches.mouvements.length === 0 ? Landmark : Inbox} size={24} style={{ opacity: 0.55 }} />
          </div>
          <div style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.textSub }}>
            {affiches.mouvements.length === 0
              ? "Aucun mouvement importé pour l'instant (voir l'état de chaque compte ci-dessus)."
              : "Aucun mouvement ne correspond à ces filtres."}
          </div>
          {affiches.mouvements.length > 0 && !filtresParDefaut && (
            <button onClick={() => setFiltres({ du: defaut.du, au: defaut.au, ...FILTRES_VIDES })} style={{ ...bouton, marginTop: 14 }}>Revenir au mois en cours, sans filtre</button>
          )}
        </div>
      ) : (
        <div style={{ ...card, padding: 0, overflow: "hidden" }}>
          {isMobile ? (
            <div data-banque-liste-cartes>
              {visibles.map((m) => {
                const i = infosLigne(m);
                return (
                  <div key={m.id} data-banque-mouvement data-etat-justificatif={i.c.etat} style={{ padding: "12px 14px", borderBottom: `1px solid ${T.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 14.5, color: T.text, overflowWrap: "anywhere" }}>{m.contrepartie || m.libelle || "sans libellé"}</div>
                        <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 2 }}>
                          <span style={mono}>{dateFR(dateMouvement(m))}</span> · {nomCompte[m.compte_id] || "compte inconnu"}
                        </div>
                        {sousTitreLigne(m) && <div style={{ fontSize: FONT.xs.size, color: T.textMuted, overflowWrap: "anywhere" }}>{sousTitreLigne(m)}</div>}
                      </div>
                      <div style={{ fontSize: 15, flexShrink: 0 }}>{montantLigne(m)}</div>
                    </div>
                    {etatLigne(m, i)}
                    {actionsLigne(m, i)}
                    {i.ouvert && detailsLigne(m, i)}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size + 1, minWidth: 880 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: T.textMuted, background: T.card }}>
                    {["Date", "Compte", "Contrepartie / libellé", "Justificatif", "Montant", "Actions"].map((h, k) => (
                      <th key={h} style={{ padding: "11px 14px", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", borderBottom: `1px solid ${T.border}`, textAlign: k === 4 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((m) => {
                    const i = infosLigne(m);
                    return (
                      <React.Fragment key={m.id}>
                        <tr className="bq-ligne" data-banque-mouvement data-etat-justificatif={i.c.etat} style={{ borderBottom: i.ouvert ? "none" : `1px solid ${T.border}`, verticalAlign: "top" }}>
                          <td style={{ padding: "12px 14px", whiteSpace: "nowrap", color: T.text, ...mono, fontSize: FONT.sm.size }}>{dateFR(dateMouvement(m))}</td>
                          <td style={{ padding: "12px 14px", color: T.textSub, maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={nomCompte[m.compte_id] || "compte inconnu"}>{nomCompte[m.compte_id] || "compte inconnu"}</td>
                          <td style={{ padding: "12px 14px", color: T.text, minWidth: 200 }}>
                            <div style={{ fontWeight: 700 }}>{m.contrepartie || m.libelle || "sans libellé"}</div>
                            <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 2 }}>{sousTitreLigne(m)}</div>
                          </td>
                          <td style={{ padding: "12px 14px", minWidth: 170 }}>{etatLigne(m, i)}</td>
                          <td style={{ padding: "12px 14px", textAlign: "right" }}>{montantLigne(m)}</td>
                          <td style={{ padding: "10px 14px", minWidth: 200 }}>{actionsLigne(m, i)}</td>
                        </tr>
                        {i.ouvert && (
                          <tr style={{ borderBottom: `1px solid ${T.border}` }}>
                            <td colSpan={6} style={{ padding: "0 14px 12px" }}>{detailsLigne(m, i)}</td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: FONT.xs.size + 1, color: T.textSub, borderTop: isMobile ? "none" : `1px solid ${T.border}` }}>
            <span>{visibles.length} affiché{visibles.length > 1 ? "s" : ""} sur {pluriel(selection.length, "mouvement")}</span>
            {visibles.length < selection.length && (
              <button onClick={() => setNbVisibles((n) => n + TAILLE_PAGE)} style={bouton}>Afficher les {Math.min(TAILLE_PAGE, selection.length - visibles.length)} suivants</button>
            )}
          </div>
        </div>
      )}

      {panneauRegles}
      {mouvementPanneau && (
        <PanneauLiaisonBanque T={T} acc={acc} mouvement={mouvementPanneau} nomCompte={nomCompte[mouvementPanneau.compte_id]}
          liensMouvement={index.parMouvement.get(mouvementPanneau.qonto_transaction_id) || []}
          pieces={pieces} piecesErreur={piecesLues.erreur} liensParPiece={index.parPiece} debutSuivi={debutSuivi}
          occupe={action.enCours === mouvementPanneau.id}
          nbPiecesQonto={nbPiecesQonto(mouvementPanneau)}
          onFermer={() => setPanneauId(null)}
          onLier={(ligne, apres) => ecrireLien(mouvementPanneau, () => ajouterLien(ligne), "Pièce liée au débit.", apres)}
          onSupprimer={(l) => ecrireLien(mouvementPanneau, () => supprimerLien(l.id), "Lien supprimé : la pièce et le débit retrouvent leur état sans ce paiement.")}
          onAccepterEcart={(l, champs, apres) => ecrireLien(mouvementPanneau, () => accepterEcartLien(l.id, champs), "Écart accepté : le débit est justifié.", apres)} />
      )}
      {styles}
    </div>
  );
}
