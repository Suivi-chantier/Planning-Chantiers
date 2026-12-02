import React, { useState, useEffect, useMemo, useCallback } from "react";
import { FONT, RADIUS, SPACING, SEMANTIC, getBranchAccent } from "../constants";
import { Icon, Badge } from "../ui";
import {
  Landmark, Loader2, RefreshCw, AlertTriangle, Paperclip, CircleAlert, CircleHelp, CircleCheck, ArrowDownLeft,
  ArrowUpRight, Check, X, Ban, Undo2, ListFilter, ChevronDown, ChevronRight, Plus, Settings2, History, Link2, Sparkles, EyeOff,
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
  NIVEAUX,
} from "./banquePropositions.js";
import { appelerFonction } from "./ProfilNotifications";
import {
  enteteCompte, comptesEtMouvementsAffiches, filtrerMouvements, totauxSelection, comptesNonCouverts, libelleCategorie,
  periodeParDefaut, messageSynchro, dateMouvement, montantCts, euros, dateHeureLisible, jourParis,
  ETATS_SYNCHRO, MENTION_LIAISON, TAILLE_PAGE,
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
// Mise en page reprise des pages Encours fournisseurs / BL en attente
// (en-tête, cartes, onglets segmentés, messages d'erreur) et des États
// financiers (cartes indicateurs à pastille d'icône, passage en une colonne
// sur téléphone).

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
const ETATS_PROPOSABLES = new Set([ETATS.A_JUSTIFIER, ETATS.PARTIEL]);
const ASPECT_NIVEAU = { [NIVEAUX.SUR]: "success", [NIVEAUX.PROBABLE]: "info", [NIVEAUX.POSSIBLE]: "neutral" };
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

// Carte indicateur : même dessin que KpiCard des États financiers.
function KpiCard({ T, icon, iconColor, label, value, sous, highlight = false, actif = false, onClick, data }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick ? actif : undefined}
      {...data}
      style={{
        background: T.surface, border: `1px solid ${actif || highlight ? iconColor + "55" : T.border}`, borderRadius: 16,
        padding: "16px 18px", display: "flex", flexDirection: "column", gap: 8, textAlign: "left", fontFamily: "inherit",
        cursor: onClick ? "pointer" : "default", minWidth: 0,
        boxShadow: actif
          ? `0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06), 0 0 0 2px ${iconColor}55`
          : "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: iconColor + "1a", display: "flex", alignItems: "center", justifyContent: "center", color: iconColor, flexShrink: 0 }}>
          <Icon as={icon} size={15} />
        </div>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", color: T.textSub }}>{label}</div>
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, color: highlight ? iconColor : T.text, letterSpacing: 0.3, fontFamily: "'DM Mono', monospace", whiteSpace: "nowrap" }}>{value}</div>
      {sous && <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub }}>{sous}</div>}
    </Tag>
  );
}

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
    const debits = affiches.mouvements.filter((m) => m.sens === "debit" && ETATS_PROPOSABLES.has(classements.parId.get(m.id)?.etat));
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

  const page = {
    flex: 1, minHeight: 0, overflowY: "auto", background: T.bg, color: T.text,
    fontFamily: "inherit", padding: SPACING.lg, paddingBottom: 96, maxWidth: 1180, margin: "0 auto", boxSizing: "border-box", width: "100%",
  };
  const card = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, marginBottom: SPACING.sm };
  const labelStyle = { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6 };
  const inputStyle = { width: "100%", boxSizing: "border-box", padding: "8px 10px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 14, fontFamily: "inherit", outline: "none" };
  const bouton = {
    display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
    padding: "8px 14px", color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
  };
  const petitBouton = (sem) => ({
    ...bouton, padding: "4px 9px", fontSize: FONT.xs.size, gap: 4,
    ...(sem ? { color: sem.color, background: sem.bg, borderColor: sem.border } : { color: T.textSub }),
  });
  const mono = { fontFamily: "'DM Mono', monospace", whiteSpace: "nowrap" };
  const danger = SEMANTIC.danger, success = SEMANTIC.success, warning = SEMANTIC.warning, info = SEMANTIC.info;
  const setF = (k) => (e) => setFiltres((f) => ({ ...f, [k]: e.target.value }));
  const choisirEtat = (etat) => setFiltres((f) => ({ ...f, etat, sens: etat === "all" ? f.sens : "all" }));

  const styles = (
    <style>{`
      @keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}
      .bq-ligne:hover td{background:${T.card}}
      @media (max-width: 767px) {
        .bq-wrap { padding: 14px 12px !important; }
        .bq-kpis { grid-template-columns: 1fr 1fr !important; }
        .bq-onglets { overflow-x: auto; }
        .bq-onglets button { flex: 0 0 auto !important; white-space: nowrap; }
        .bq-entete-actions { width: 100%; }
      }
      @media (max-width: 420px) { .bq-kpis { grid-template-columns: 1fr !important; } }
    `}</style>
  );

  const entete = (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.lg, flexWrap: "wrap" }}>
      <div style={{ width: 36, height: 36, borderRadius: RADIUS.md, background: acc.bg10, color: acc.accent, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon as={Landmark} size={20} strokeWidth={2} />
      </div>
      <div style={{ flex: 1, minWidth: 200 }}>
        <h1 style={{ margin: 0, fontSize: FONT.xl.size, fontWeight: 800, color: T.text }}>Banque</h1>
        <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}>
          Comptes Qonto et Crédit Agricole relié à Qonto, mis à jour toutes les 15 minutes. Aucun paiement ni virement possible d'ici.
        </div>
      </div>
      <div className="bq-entete-actions" style={{ display: "flex", gap: SPACING.sm }}>
        <button data-banque-synchroniser onClick={synchroniser} disabled={synchro.enCours} style={{ ...bouton, opacity: synchro.enCours ? 0.6 : 1, cursor: synchro.enCours ? "wait" : "pointer" }}>
          <Icon as={RefreshCw} size={14} className={synchro.enCours ? "spin" : undefined} />
          {synchro.enCours ? "Synchronisation…" : "Synchroniser maintenant"}
        </button>
      </div>
    </div>
  );
  const bandeau = (msg, ok, data) => msg && (
    <div role="status" {...data} style={{ ...card, padding: "10px 14px", fontSize: FONT.sm.size, color: ok ? T.text : danger.color, borderColor: ok ? success.border : danger.border, background: ok ? success.bg : danger.bg }}>
      {msg}
    </div>
  );

  if (!loading && erreur) {
    return (
      <div className="bq-wrap" style={page}>
        {entete}
        {bandeau(synchro.message, synchro.ok, { "data-banque-synchro-message": true })}
        <div role="alert" data-banque-erreur style={{ ...card, padding: "18px 20px", borderColor: danger.border }}>
          <div style={{ fontWeight: 800, color: danger.color, marginBottom: 6 }}>Les comptes et mouvements bancaires n'ont pas pu être lus.</div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: 12 }}>
            Rien n'est affiché tant que la lecture n'a pas réussi, pour ne pas laisser croire qu'il n'y a eu aucun mouvement. Détail : {erreur}
          </div>
          <button onClick={() => setEssai((n) => n + 1)} style={bouton}>Réessayer</button>
        </div>
        {styles}
      </div>
    );
  }

  if (loading && !donnees) {
    return (
      <div className="bq-wrap" style={page}>
        {entete}
        <div style={{ textAlign: "center", padding: 40, color: T.textSub }}><Icon as={Loader2} size={24} className="spin" /> Chargement…</div>
        {styles}
      </div>
    );
  }

  const visibles = selection.slice(0, nbVisibles);
  const pe = totaux.parEtat || {};
  const nbE = (e) => pe[e]?.nb || 0;
  const ctsE = (e) => pe[e]?.cts || 0;

  // ── Proposition de liaison (tâche 9) : badge, confiance, Lier / Ignorer ──
  const peutIgnorer = propLues.charge && !propLues.refusErreur;
  const ligneProposition = (m, p, seule) => (
    <div key={p.cle} data-banque-proposition data-niveau={p.niveau} style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%", maxWidth: 320 }}>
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
    <div data-banque-propositions style={{ display: "flex", flexDirection: "column", gap: 8, padding: "8px 10px", border: `1px dashed ${T.border}`, borderRadius: RADIUS.md, width: "100%", boxSizing: "border-box" }}>
      {r.unique ? ligneProposition(m, r.propositions[0], true) : (
        <>
          <Badge variant={ASPECT_NIVEAU[r.niveau]} icon={Sparkles} style={{ whiteSpace: "normal", lineHeight: 1.3 }}>{texteResultat(r)}</Badge>
          {r.propositions.slice(0, 3).map((p) => ligneProposition(m, p, false))}
          {r.propositions.length > 3 && <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>et {r.propositions.length - 3} autre{r.propositions.length - 3 > 1 ? "s" : ""} : voir « Lier une facture / un ticket… »</div>}
        </>
      )}
    </div>
  );

  // ── Cellule « Justificatif » : badge d'état, motif, actions ───────────────
  const celluleJustificatif = (m) => {
    const c = classements.parId.get(m.id) || { etat: ETATS.SANS_OBJET };
    const asp = ASPECT_ETAT[c.etat] || ASPECT_ETAT[ETATS.SANS_OBJET];
    const occupe = action.enCours === m.id;
    const decisionHumaine = c.source === SOURCES.DECISION;
    const saisie = saisieMotif.id === m.id;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start", minWidth: 190 }}>
        {c.etat === ETATS.SANS_OBJET
          ? <span style={{ color: T.textMuted }}>—</span>
          : <Badge variant={asp.variant} icon={asp.icon}>{c.etat === ETATS.AVANT_SUIVI ? `avant le suivi (${debutSuiviTexte})` : LIBELLES_ETATS[c.etat]}</Badge>}
        {c.motif && <div style={{ fontSize: FONT.xs.size, color: T.textSub, maxWidth: 280, lineHeight: 1.35 }}>{c.motif}{decisionHumaine && c.etat === ETATS.NON_REQUIS ? " (décision enregistrée)" : ""}</div>}
        {c.etat === ETATS.JUSTIFIE_QONTO && c.liaison && <div style={{ fontSize: FONT.xs.size, color: T.textSub, maxWidth: 280, lineHeight: 1.35 }}>Pièces liées : {c.liaison.texte}</div>}
        <JustificatifsQonto key={`jq-${m.id}`} T={T} mouvement={m} petitBouton={petitBouton} />
        {occupe && <span style={{ fontSize: FONT.xs.size, color: T.textSub }}><Icon as={Loader2} size={12} className="spin" /> enregistrement…</span>}
        {!occupe && propositions.parId.has(m.id) && blocProposition(m, propositions.parId.get(m.id))}
        {!occupe && m.sens === "debit" && !liaison.erreur && liaison.charge && (
          <button data-banque-lier onClick={() => setPanneauId(m.id)} style={petitBouton(c.liaison ? null : info)}>
            <Icon as={Link2} size={12} /> {c.liaison ? `${c.liaison.nbPieces} pièce${c.liaison.nbPieces > 1 ? "s" : ""} liée${c.liaison.nbPieces > 1 ? "s" : ""}…` : "Lier une facture / un ticket…"}
          </button>
        )}
        {!occupe && !justif.erreur && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {c.etat === ETATS.A_CONFIRMER && (
              <>
                <button data-banque-confirmer onClick={() => decider(m, "confirmer")} style={petitBouton(success)}><Icon as={Check} size={12} /> Confirmer</button>
                <button data-banque-refuser onClick={() => decider(m, "refuser")} style={petitBouton(null)}><Icon as={X} size={12} /> Refuser</button>
              </>
            )}
            {c.etat === ETATS.A_JUSTIFIER && !decisionHumaine && !saisie && (
              <button data-banque-pas-de-justificatif onClick={() => setSaisieMotif({ id: m.id, texte: "" })} style={petitBouton(null)}>
                <Icon as={Ban} size={12} /> Pas de justificatif attendu…
              </button>
            )}
            {decisionHumaine && (
              <button data-banque-annuler-decision onClick={() => annuler(m)} style={petitBouton(null)}><Icon as={Undo2} size={12} /> Annuler la décision</button>
            )}
          </div>
        )}
        {saisie && (
          <form onSubmit={(e) => { e.preventDefault(); decider(m, "non_requis", saisieMotif.texte); }} style={{ display: "flex", gap: 6, flexWrap: "wrap", width: "100%" }}>
            <input autoFocus value={saisieMotif.texte} onChange={(e) => setSaisieMotif({ id: m.id, texte: e.target.value })}
              placeholder="Motif (ex. remboursement de frais)" maxLength={300} style={{ ...inputStyle, padding: "5px 8px", fontSize: FONT.sm.size, flex: "1 1 160px", width: "auto" }} />
            <button type="submit" style={petitBouton(success)}><Icon as={Check} size={12} /> Valider</button>
            <button type="button" onClick={() => setSaisieMotif({ id: null, texte: "" })} style={petitBouton(null)}>Annuler</button>
          </form>
        )}
      </div>
    );
  };

  // ── Règles de classement ───────────────────────────────────────────────────
  const panneauRegles = (
    <div data-banque-regles style={{ ...card, marginTop: SPACING.md }}>
      <button onClick={() => setReglesOuvertes((o) => !o)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
        <Icon as={reglesOuvertes ? ChevronDown : ChevronRight} size={16} color={T.textSub} />
        <Icon as={Settings2} size={16} color={acc.accent} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>Règles « pas de justificatif attendu »</div>
          <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub }}>
            Un virement vers l'un de nos comptes (IBAN reconnu) est toujours classé sans confirmation. Les autres règles proposent ou classent selon leur réglage.
          </div>
        </div>
        {!justif.erreur && <Badge variant="neutral">{pluriel(justif.regles.filter((r) => r.actif !== false).length, "règle active")}</Badge>}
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
                  <div key={r.id} data-banque-regle style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px dashed ${T.border}`, flexWrap: "wrap", opacity: r.actif === false ? 0.55 : 1 }}>
                    <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                      <div style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text }}>{r.motif}</div>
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

  return (
    <div className="bq-wrap" style={page}>
      {entete}
      {bandeau(synchro.message, synchro.ok, { "data-banque-synchro-message": true })}
      {bandeau(action.message, action.ok, { "data-banque-action-message": true })}

      {justif.erreur && (
        <div role="alert" data-banque-regles-erreur style={{ ...card, padding: "12px 16px", borderColor: warning.border, background: warning.bg }}>
          <div style={{ fontWeight: 800, color: warning.color, marginBottom: 4 }}>
            <Icon as={AlertTriangle} size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            Règles et décisions « pas de justificatif attendu » illisibles.
          </div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
            Seuls les justificatifs déposés dans Qonto et les virements vers nos comptes (IBAN reconnu) sont classés ; les autres débits apparaissent « à justifier » sans que ce soit vérifié. Détail : {justif.erreur}
          </div>
        </div>
      )}

      {liaison.charge && liaison.erreur && (
        <div role="alert" data-banque-liaison-erreur style={{ ...card, padding: "12px 16px", borderColor: warning.border, background: warning.bg }}>
          <div style={{ fontWeight: 800, color: warning.color, marginBottom: 4 }}>
            <Icon as={AlertTriangle} size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            Liaisons aux factures et tickets illisibles.
          </div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
            Aucun débit n'est donc affiché « justifié » par une pièce, même s'il a été lié : ce n'est pas vérifié. La liaison est indisponible tant que la lecture échoue. Détail : {liaison.erreur}
          </div>
        </div>
      )}

      {propositionsDispo && propLues.charge && propLues.refusErreur && (
        <div role="alert" data-banque-propositions-refus-erreur style={{ ...card, padding: "12px 16px", borderColor: warning.border, background: warning.bg }}>
          <div style={{ fontWeight: 800, color: warning.color, marginBottom: 4 }}>
            <Icon as={AlertTriangle} size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            Propositions ignorées illisibles : « Ignorer » est indisponible.
          </div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
            Les propositions de liaison s'affichent, mais une proposition déjà ignorée pourrait réapparaître, et aucune ne peut être ignorée tant que la lecture échoue. « Lier » fonctionne. Détail : {propLues.refusErreur}
          </div>
        </div>
      )}

      {suivi.charge && debutSuivi.erreur && (
        <div role="alert" data-banque-debut-suivi-erreur style={{ ...card, padding: "12px 16px", borderColor: warning.border, background: warning.bg }}>
          <div style={{ fontWeight: 800, color: warning.color, marginBottom: 4 }}>
            <Icon as={AlertTriangle} size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            Date de début du suivi des justificatifs illisible.
          </div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
            Tous les débits sont donc comptés comme s'ils étaient suivis, y compris les plus anciens. Détail : {debutSuivi.erreur}
          </div>
        </div>
      )}

      {/* ── Comptes ───────────────────────────────────────────────────────── */}
      {comptes.length === 0 ? (
        <div role="alert" data-banque-aucun-compte style={{ ...card, padding: "16px 18px", borderColor: warning.border }}>
          <div style={{ fontWeight: 800, color: warning.color, marginBottom: 4 }}>Aucun compte bancaire lisible.</div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
            Soit la synchronisation n'a encore rien importé, soit votre compte utilisateur n'a pas le droit de lire la banque (administrateurs actifs seulement). Ce n'est pas une absence de mouvement.
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: SPACING.sm, marginBottom: SPACING.lg }}>
          {comptes.map((c) => {
            const aJour = c.synchro.etat === ETATS_SYNCHRO.A_JOUR;
            const actif = filtres.compteId === c.id;
            return (
              <button key={c.id} type="button" data-banque-compte data-etat-synchro={c.synchro.etat} aria-pressed={actif}
                onClick={() => setFiltres((f) => ({ ...f, compteId: actif ? "all" : c.id }))}
                title={actif ? "Afficher tous les comptes" : "Afficher seulement ce compte"}
                style={{
                  ...card, marginBottom: 0, padding: "14px 16px", textAlign: "left", fontFamily: "inherit", cursor: "pointer", borderRadius: 16,
                  display: "flex", flexDirection: "column", gap: 6, minWidth: 0,
                  borderColor: !aJour ? danger.border : actif ? acc.border : T.border,
                  boxShadow: actif ? `0 0 0 2px ${acc.border}` : "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)",
                }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text, overflowWrap: "anywhere" }}>{c.nom}</div>
                    <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub }}>{c.banque} · <span style={mono}>{c.iban}</span>{c.cloture ? " · clôturé" : ""}</div>
                  </div>
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, ...mono, color: c.solde == null ? warning.color : (c.solde < 0 ? danger.color : T.text) }}>
                  {c.solde == null ? "solde non fourni" : `${c.solde < 0 ? "− " : ""}${euros(Math.abs(Math.round(c.solde * 100)))}`}
                </div>
                <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>{c.solde == null ? "" : `solde au ${dateHeureLisible(c.soldeLe)}`}</div>
                <div>
                  <Badge variant={aJour ? "success" : "danger"} icon={aJour ? CircleCheck : AlertTriangle} style={{ lineHeight: 1.3, whiteSpace: "normal" }}>{c.synchro.texte}</Badge>
                </div>
                {c.synchro.raison && <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>{c.synchro.raison}</div>}
              </button>
            );
          })}
        </div>
      )}
      {affiches.masques.length > 0 && (
        <div data-banque-comptes-clotures-masques style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, marginTop: -SPACING.sm, marginBottom: SPACING.lg }}
          title={affiches.masques.map((c) => `${c.nom} (${c.nbMouvements} mouvement${c.nbMouvements > 1 ? "s" : ""})`).join(" · ")}>
          {affiches.masques.length} compte{affiches.masques.length > 1 ? "s" : ""} clôturé{affiches.masques.length > 1 ? "s" : ""} masqué{affiches.masques.length > 1 ? "s" : ""} : {affiches.masques.map((c) => c.nom).join(", ")} — leurs mouvements ne sont ni listés ni comptés ici.
        </div>
      )}

      {/* ── Indicateurs de la période ─────────────────────────────────────── */}
      <div className="bq-kpis" data-banque-totaux style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 14, marginBottom: SPACING.lg }}>
        <KpiCard T={T} icon={CircleAlert} iconColor={warning.color} label="À justifier" highlight data={{ "data-banque-compteur-a-justifier": true }}
          value={String(totaux.nbAJustifier)}
          sous={`${euros(ctsE(ETATS.A_JUSTIFIER))}${debutSuivi.date ? ` · depuis le ${debutSuiviTexte}` : ""}${nbE(ETATS.PARTIEL) ? ` · + ${pluriel(nbE(ETATS.PARTIEL), "partiel")}` : ""}`}
          actif={filtres.etat === ETATS.A_JUSTIFIER} onClick={() => choisirEtat(filtres.etat === ETATS.A_JUSTIFIER ? "all" : ETATS.A_JUSTIFIER)} />
        <KpiCard T={T} icon={CircleHelp} iconColor={info.color} label="À confirmer"
          value={String(nbE(ETATS.A_CONFIRMER))} sous={euros(ctsE(ETATS.A_CONFIRMER))}
          actif={filtres.etat === ETATS.A_CONFIRMER} onClick={() => choisirEtat(filtres.etat === ETATS.A_CONFIRMER ? "all" : ETATS.A_CONFIRMER)} />
        <KpiCard T={T} icon={CircleCheck} iconColor={success.color} label="Justifiés ou rien à fournir" data={{ "data-banque-compteur-justifies": true }}
          value={String(nbE(ETATS.JUSTIFIE) + nbE(ETATS.NON_REQUIS) + nbE(ETATS.JUSTIFIE_QONTO))}
          sous={`${nbE(ETATS.JUSTIFIE)} par pièce liée · ${nbE(ETATS.JUSTIFIE_QONTO)} dans Qonto · ${nbE(ETATS.NON_REQUIS)} sans justificatif attendu`} />
        <KpiCard T={T} icon={History} iconColor={T.textSub} label="Avant le suivi" data={{ "data-banque-compteur-avant-suivi": true }}
          value={String(nbE(ETATS.AVANT_SUIVI))}
          sous={debutSuivi.date ? `débits avant le ${debutSuiviTexte} · aucun justificatif exigé` : "date de début illisible"}
          actif={filtres.etat === ETATS.AVANT_SUIVI} onClick={() => choisirEtat(filtres.etat === ETATS.AVANT_SUIVI ? "all" : ETATS.AVANT_SUIVI)} />
        <KpiCard T={T} icon={ArrowDownLeft} iconColor={success.color} label="Entrées" value={`+ ${euros(totaux.creditsCts)}`} sous={pluriel(totaux.nbCredits, "crédit")} />
        <KpiCard T={T} icon={ArrowUpRight} iconColor={danger.color} label="Sorties" value={`− ${euros(totaux.debitsCts)}`}
          sous={`${pluriel(totaux.nbDebits, "débit")} · solde ${totaux.soldeCts < 0 ? "− " : "+ "}${euros(Math.abs(totaux.soldeCts))}`} />
      </div>

      {/* ── Filtres ───────────────────────────────────────────────────────── */}
      <div style={{ ...card, padding: "12px 14px", marginBottom: SPACING.md }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub }}>
          <Icon as={ListFilter} size={13} /> Filtres
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: SPACING.sm }}>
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
        <div style={{ display: "flex", gap: SPACING.sm, marginTop: SPACING.sm, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 240px" }}>
            <label style={labelStyle}>Recherche</label>
            <input value={filtres.texte} onChange={setF("texte")} placeholder="Contrepartie, libellé, référence, catégorie…" style={inputStyle} />
          </div>
          <button onClick={() => setFiltres({ du: defaut.du, au: defaut.au, ...FILTRES_VIDES })} style={bouton}>Mois en cours</button>
          <button onClick={() => setFiltres((f) => ({ ...f, du: "", au: "" }))} style={bouton}>Toute la période</button>
        </div>
      </div>

      {nonCouverts.length > 0 && (
        <div role="alert" data-banque-non-couverts style={{ ...card, padding: "10px 14px", borderColor: danger.border, background: danger.bg, fontSize: FONT.sm.size }}>
          <div style={{ fontWeight: 800, color: danger.color, marginBottom: 4 }}>
            <Icon as={AlertTriangle} size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            Des mouvements peuvent manquer sur cette période :
          </div>
          {nonCouverts.map((c) => (
            <div key={c.id} style={{ color: T.textSub }}>{c.nom} — {c.texte}. {c.raison}</div>
          ))}
        </div>
      )}

      {/* ── Onglets par état du justificatif ─────────────────────────────── */}
      <div role="tablist" aria-label="Justificatif" className="bq-onglets" data-banque-filtre-etat style={{ display: "flex", gap: 4, padding: 4, marginBottom: SPACING.sm, background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md }}>
        {ONGLETS_ETAT.map(([v, lib]) => {
          const n = v === "all" ? totaux.nbDebits : v === AVEC_PROPOSITION ? nbPropositions.total : nbE(v);
          return (
            <button key={v} role="tab" aria-selected={filtres.etat === v} onClick={() => choisirEtat(v)} style={{
              flex: 1, padding: "8px 10px", borderRadius: RADIUS.sm, border: "none", cursor: "pointer", fontFamily: "inherit",
              fontSize: FONT.sm.size, fontWeight: 700, background: filtres.etat === v ? acc.bg10 : "transparent", color: filtres.etat === v ? acc.accent : T.textSub,
            }}>{lib} <span style={{ opacity: 0.7 }}>· {n}</span></button>
          );
        })}
      </div>
      <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, marginBottom: SPACING.sm }}>
        {filtres.etat === "all" ? "Crédits sans objet (—). " : "Débits seulement. "}
        « À confirmer » : proposition d'une règle, rien n'est classé sans votre accord.
        {propositionsDispo ? ` « Avec proposition » : ${pluriel(nbPropositions.total, "débit")} (${nbPropositions.sur} sûr${nbPropositions.sur > 1 ? "s" : ""}, ${nbPropositions.probable} probable${nbPropositions.probable > 1 ? "s" : ""}, ${nbPropositions.possible} possible${nbPropositions.possible > 1 ? "s" : ""}) pour lesquels une pièce est proposée ; rien n'est lié sans votre clic sur « Lier ».` : ""}
        {debutSuivi.date ? ` Justificatifs exigés à partir du ${debutSuiviTexte} : les débits antérieurs sont « avant le suivi » (ni justifiés, ni dispensés), sauf s'ils sont liés à leurs pièces.` : ""} {MENTION_LIAISON}
      </div>

      {/* ── Mouvements ────────────────────────────────────────────────────── */}
      {selection.length === 0 ? (
        <div data-banque-selection-vide style={{ ...card, textAlign: "center", color: T.textSub, padding: 30 }}>
          {affiches.mouvements.length === 0
            ? "Aucun mouvement importé pour l'instant (voir l'état de chaque compte ci-dessus)."
            : "Aucun mouvement ne correspond à ces filtres."}
        </div>
      ) : (
        <div style={{ ...card, padding: 0, overflowX: "auto", borderRadius: 16 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size, minWidth: 760 }}>
            <thead>
              <tr style={{ textAlign: "left", color: T.textSub, background: T.card }}>
                {["Date", "Compte", "Contrepartie / libellé", "Justificatif", "Montant"].map((h, i) => (
                  <th key={h} style={{ padding: "10px 12px", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", borderBottom: `1px solid ${T.border}`, textAlign: i === 4 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.map((m) => {
                const cts = montantCts(m);
                const libelleDifferent = m.libelle && m.libelle !== m.contrepartie;
                const etat = classements.parId.get(m.id)?.etat || ETATS.SANS_OBJET;
                return (
                  <tr key={m.id} className="bq-ligne" data-banque-mouvement data-etat-justificatif={etat} style={{ borderBottom: `1px solid ${T.border}`, verticalAlign: "top" }}>
                    <td style={{ padding: "10px 12px", whiteSpace: "nowrap", color: T.text, ...mono, fontSize: FONT.sm.size }}>{dateFR(dateMouvement(m))}</td>
                    <td style={{ padding: "10px 12px", color: T.textSub, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomCompte[m.compte_id] || "compte inconnu"}</td>
                    <td style={{ padding: "10px 12px", color: T.text, minWidth: 200 }}>
                      <div style={{ fontWeight: 700 }}>{m.contrepartie || m.libelle || "sans libellé"}</div>
                      <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>
                        {[libelleDifferent ? m.libelle : null, m.reference, libelleCategorie(m.categorie_qonto)].filter(Boolean).join(" · ")}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px" }}>{celluleJustificatif(m)}</td>
                    <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 800, ...mono, color: m.sens === "debit" ? danger.color : success.color }}>
                      {m.sens === "debit" ? "− " : "+ "}{euros(Math.abs(cts))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: FONT.xs.size + 1, color: T.textSub }}>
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
